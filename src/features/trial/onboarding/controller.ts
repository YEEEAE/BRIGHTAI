import { appFetch, createWorkspaceAuth, getWorkspaceSession } from '../../../scripts/workspace-context';
import type { ProvisioningResponse } from './types';

const requestForm = document.getElementById('trial-request-form') as HTMLFormElement | null;
const verifyForm = document.getElementById('trial-verify-form') as HTMLFormElement | null;
const email = document.getElementById('trial-email') as HTMLInputElement | null;
const code = document.getElementById('trial-code') as HTMLInputElement | null;
const trap = document.getElementById('trial-trap') as HTMLInputElement | null;
const digits = Array.from(document.querySelectorAll<HTMLInputElement>('[data-otp-digit]'));
function updateCode() { if (code) code.value = digits.map(input => input.value).join(''); }
digits.forEach((input, index) => {
  input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(-1); updateCode(); if (input.value) digits[index + 1]?.focus(); });
  input.addEventListener('keydown', event => { if (event.key === 'Backspace' && !input.value) digits[index - 1]?.focus(); });
  input.addEventListener('paste', event => {
    const value = event.clipboardData?.getData('text').replace(/\D/g, '').slice(0, digits.length) ?? '';
    if (!value) return; event.preventDefault(); digits.forEach((digit, i) => { digit.value = value[i] ?? ''; }); updateCode(); digits[Math.min(value.length, digits.length - 1)]?.focus();
  });
});
const status = document.getElementById('trial-auth-status');
const consentCheck = document.querySelector<HTMLInputElement>('[data-consent-check]');
const consentAccept = document.querySelector<HTMLButtonElement>('[data-consent-accept]');
const welcomeButton = document.querySelector<HTMLButtonElement>('[data-welcome]');
const stepList = document.querySelector<HTMLOListElement>('[data-provision-steps]');
const auth = document.body.dataset.authConfigured === 'true' ? createWorkspaceAuth() : null;
let requestedEmail = '';
let consentVersion = '';
let busy = false;
let latest: ProvisioningResponse | null = null;

const messages: Record<string, string> = {
  INVALID_EMAIL: 'اكتب بريدًا إلكترونيًا صالحًا.', DISPOSABLE_EMAIL: 'هذا النطاق غير مقبول للتجربة.',
  WORK_EMAIL_REQUIRED: 'استخدم بريد عمل؛ البريد الشخصي غير مفعّل لهذه التجربة.', BOT_REJECTED: 'تعذر إكمال الطلب.',
  CHALLENGE_REQUIRED: 'أعد تحميل الصفحة ثم حاول مرة ثانية.', RATE_LIMITED: 'تجاوزت المحاولات المسموحة. انتظر ثم أعد المحاولة.',
  CODE_REJECTED: 'الرمز غير صحيح أو انتهت صلاحيته. راجع الرمز أو اطلب رمزًا جديدًا.',
  FLOW_EXPIRED: 'انتهت صلاحية المحاولة. اطلب رمزًا جديدًا.', INVALID_CODE: 'اكتب الرمز المكوّن من أرقام.',
  TRIAL_AUTH_SETUP_REQUIRED: 'خدمة الدخول غير مهيأة.', TRIAL_AUTH_UNAVAILABLE: 'تعذر الاتصال. حاول مرة ثانية.',
};
function setStatus(text = '') { if (status) { status.hidden = !text; const content = status.querySelector('span'); if (content) content.textContent = text; } }
function show(name: string) {
  document.querySelectorAll<HTMLElement>('[data-screen]').forEach(el => { el.hidden = el.dataset.screen !== name; });
  const active = name === 'consent' ? 1 : ['provisioning', 'welcome'].includes(name) ? 2 : 0;
  document.querySelectorAll<HTMLElement>('.ob-stepper [data-step]').forEach((el, index) => {
    el.classList.toggle('is-active', index === active && name !== 'welcome');
    el.classList.toggle('is-done', index < active || name === 'welcome');
    if (index === active && name !== 'welcome') el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
  });
}
async function postAuth(path: string, body: object) {
  const response = await fetch(path, { method: 'POST', credentials: 'same-origin', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(messages[data.code] ?? data.message ?? 'تعذر إكمال الطلب.'), { code: data.code });
  return data;
}
async function workspace(path: string, init: RequestInit = {}) {
  if (!auth) throw new Error('خدمة الدخول غير مهيأة.');
  const response = await appFetch(auth, `/app/api/trial/workspace/${path}/`, init, { useSelectedWorkspace: false });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.message ?? 'تعذر تأكيد حالة التجربة.'), { status: response.status });
  return data;
}
async function run(work: () => Promise<void>, pending: string) {
  if (busy) return;
  busy = true;
  document.querySelectorAll<HTMLButtonElement>('[data-submit], [data-verify], [data-resend], [data-retry]').forEach(button => { button.disabled = true; });
  setStatus(pending);
  try { await work(); } catch (error) { setStatus(error instanceof Error ? error.message : 'تعذر الاتصال. حاول مرة ثانية.'); }
  finally { busy = false; document.querySelectorAll<HTMLButtonElement>('[data-submit], [data-verify], [data-resend], [data-retry]').forEach(button => { button.disabled = false; }); }
}
function render(state: ProvisioningResponse, afterConsent = false) {
  latest = state; consentVersion = state.consent.version;
  const version = document.querySelector('[data-consent-version]'); if (version) version.textContent = `الإصدار ${consentVersion}`;
  if (stepList) stepList.replaceChildren(...state.steps.map(step => {
    const row = document.createElement('li'); row.className = 'ob-prov-row'; row.dataset.status = step.status;
    const title = document.createElement('span'); title.className = 'ob-prov-title'; title.textContent = step.title;
    const value = document.createElement('span'); value.className = 'ob-prov-status'; value.textContent = step.status === 'done' ? 'تم التأكيد' : 'في الانتظار';
    row.title = step.detail; row.append(title, value); return row;
  }));
  const lifecycle = document.querySelector('[data-lifecycle]');
  if (lifecycle) lifecycle.textContent = state.lifecycle?.expires_at ? `تنتهي نافذة الكتابة في ${new Date(state.lifecycle.expires_at).toLocaleString('ar-SA')}` : '';
  const welcomeState = document.querySelector('[data-welcome-state]');
  if (welcomeState) welcomeState.textContent = state.state === 'read_only_export' ? 'انتهت نافذة الكتابة. المساحة متاحة للقراءة والتصدير.' : 'مساحتك جاهزة، ويمكنك متابعة التجربة.';
  document.querySelectorAll<HTMLElement>('.ob-product').forEach((card, index) => {
    const product = state.products[index]; const badge = card.querySelector('.ob-product-badge');
    if (badge) badge.textContent = product?.enabled ? 'متاح' : 'غير متاح';
    const link = card.querySelector<HTMLAnchorElement>('[data-product-link]');
    if (link) link.hidden = !(product?.enabled && link.dataset.productLink === product.slug);
  });
  const destination = document.body.dataset.destination;
  const selectedProduct = document.body.dataset.selectedProduct;
  const readyProduct = state.products.find(product =>
    product.slug === selectedProduct && product.enabled && product.href === destination);
  if (state.complete && readyProduct) {
    location.replace(readyProduct.href);
    return;
  }
  if (welcomeButton) welcomeButton.disabled = !state.complete;
  if (state.state === 'pending_consent') { if (consentCheck) consentCheck.checked = false; if (consentAccept) consentAccept.disabled = true; show('consent'); }
  else if (state.complete && !afterConsent) show('welcome');
  else { show('provisioning'); if (!state.complete) setStatus(state.state === 'purged' ? 'حُذفت مساحة التجربة بعد انتهاء فترة الاحتفاظ.' : 'لم تكتمل التهيئة بعد. حدّث الحالة أو سجّل الدخول مجددًا.'); }
}
async function load(afterConsent = false) { const state = await workspace('provisioning') as ProvisioningResponse; setStatus(''); render(state, afterConsent); }
document.querySelector<HTMLButtonElement>('[data-otp-open]')?.addEventListener('click', event => {
  if (!requestForm) return;
  requestForm.hidden = !requestForm.hidden;
  (event.currentTarget as HTMLButtonElement).setAttribute('aria-expanded', String(!requestForm.hidden));
  if (!requestForm.hidden) email?.focus();
});
requestForm?.addEventListener('submit', event => { event.preventDefault(); void run(async () => {
  const value = email?.value.trim() ?? ''; if (trap?.value.trim()) throw new Error('تعذر إكمال الطلب.');
  await postAuth('/auth/trial/api/request/', { email: value, trap: trap?.value ?? '' }); requestedEmail = value;
  const display = document.querySelector('[data-email-display]'); if (display) display.textContent = value;
  show('verify'); digits[0]?.focus(); setStatus('أُرسل الرمز.');
}, 'جارٍ إرسال الرمز…'); });
verifyForm?.addEventListener('submit', event => { event.preventDefault(); void run(async () => {
  if ((code?.value.length ?? 0) !== digits.length) throw new Error('أدخل أرقام الرمز الستة.');
  await postAuth('/auth/trial/api/verify/', { otp: code?.value.trim() ?? '' });
  show('provisioning'); await load();
}, 'جارٍ التحقق من الرمز…'); });
verifyForm?.querySelector('[data-resend]')?.addEventListener('click', () => { void run(async () => { await postAuth('/auth/trial/api/request/', { email: requestedEmail, trap: '' }); setStatus('أُرسل رمز جديد.'); }, 'جارٍ إرسال رمز جديد…'); });
verifyForm?.querySelector('[data-change-email]')?.addEventListener('click', () => { show('entry'); digits.forEach(input => { input.value = ''; }); updateCode(); setStatus(''); email?.focus(); });
consentCheck?.addEventListener('change', () => { if (consentAccept) consentAccept.disabled = !consentCheck.checked; });
consentAccept?.addEventListener('click', () => { if (!consentCheck?.checked || !consentVersion || !consentAccept) return; consentAccept.disabled = true; show('provisioning'); void run(async () => {
  try { await workspace('consent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: consentVersion }) }); }
  catch (error) { setStatus('لم يؤكد الخادم نتيجة الطلب. حدّث الحالة قبل إعادة المحاولة.'); throw error; }
  await load(true);
}, 'جارٍ إنشاء مساحة التجربة…'); });
document.querySelector('[data-retry]')?.addEventListener('click', () => { void run(() => load(true), 'جارٍ تحديث حالة التجربة…'); });
welcomeButton?.addEventListener('click', () => { if (latest?.complete) { show('welcome'); setStatus(''); } });
document.addEventListener('workspace-session-ended', () => { show('entry'); setStatus('انتهت الجلسة. سجّل الدخول مجددًا.'); });
if (auth) void getWorkspaceSession(auth, true).then(result => { if (!result.error && result.data?.session && result.data.user) void run(() => load(), 'جارٍ التحقق من حالة التجربة…'); }).catch(() => setStatus('تعذر التحقق من الجلسة. يمكنك المحاولة مجددًا.'));
