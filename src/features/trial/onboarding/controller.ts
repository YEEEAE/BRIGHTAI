import { appFetch, createWorkspaceAuth, getWorkspaceSession } from '../../../scripts/workspace-context';
import { startGoogleOAuth } from '../../../scripts/google-start';
import type { ProvisioningResponse } from './types';

const status = document.getElementById('trial-auth-status');
const consentCheck = document.querySelector<HTMLInputElement>('[data-consent-check]');
const consentAccept = document.querySelector<HTMLButtonElement>('[data-consent-accept]');
const welcomeButton = document.querySelector<HTMLButtonElement>('[data-welcome]');
const stepList = document.querySelector<HTMLOListElement>('[data-provision-steps]');
const auth = document.body.dataset.authConfigured === 'true' ? createWorkspaceAuth() : null;
let consentVersion = '';
let busy = false;
let latest: ProvisioningResponse | null = null;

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
  document.querySelectorAll<HTMLButtonElement>('[data-retry]').forEach(button => { button.disabled = true; });
  setStatus(pending);
  try { await work(); } catch (error) { setStatus(error instanceof Error ? error.message : 'تعذر الاتصال. حاول مرة ثانية.'); }
  finally { busy = false; document.querySelectorAll<HTMLButtonElement>('[data-retry]').forEach(button => { button.disabled = false; }); }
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
const googleStart = document.querySelector<HTMLButtonElement>('[data-google-start]');
googleStart?.addEventListener('click', () => { void run(async () => {
  googleStart.disabled = true;
  try { await startGoogleOAuth(googleStart.dataset.googleDestination ?? '', googleStart.dataset.googleTarget); }
  finally { googleStart.disabled = false; }
}, 'جارٍ الانتقال إلى Google…'); });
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
