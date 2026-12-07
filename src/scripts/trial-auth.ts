const requestForm = document.getElementById('trial-request-form') as HTMLFormElement | null;
const verifyForm = document.getElementById('trial-verify-form') as HTMLFormElement | null;
const status = document.getElementById('trial-auth-status');
const email = document.getElementById('trial-email') as HTMLInputElement | null;
const code = document.getElementById('trial-code') as HTMLInputElement | null;
const trap = document.getElementById('trial-trap') as HTMLInputElement | null;
const emailDisplay = document.querySelector('[data-email-display]');
let requestedEmail = '';
let busy = false;

const messages: Record<string, string> = {
  INVALID_EMAIL: 'اكتب بريدًا إلكترونيًا صالحًا.',
  DISPOSABLE_EMAIL: 'هذا النطاق غير مقبول للتجربة. استخدم بريد عمل.',
  WORK_EMAIL_REQUIRED: 'استخدم بريد عمل؛ البريد الشخصي غير مفعّل لهذه التجربة.',
  BOT_REJECTED: 'تعذر إكمال الطلب.',
  CHALLENGE_REQUIRED: 'أعد تحميل الصفحة ثم حاول مرة ثانية.',
  RATE_LIMITED: 'تجاوزت المحاولات المسموحة. انتظر ثم أعد المحاولة.',
  CODE_REJECTED: 'تعذر التحقق من الرمز. راجع الرمز أو اطلب رمزًا جديدًا.',
  FLOW_EXPIRED: 'انتهت صلاحية المحاولة. ابدأ مرة ثانية.',
  INVALID_CODE: 'اكتب الرمز المكوّن من أرقام.',
  TRIAL_AUTH_SETUP_REQUIRED: 'خدمة الدخول إلى التجربة غير مهيأة في هذا التشغيل.',
  TRIAL_AUTH_UNAVAILABLE: 'تعذر الاتصال. حاول مرة ثانية.',
};

function setStatus(text: string) {
  if (status) (status as HTMLElement).textContent = text;
}

async function post(path: string, body: object) {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(messages[data.code] ?? data.message ?? 'تعذر إكمال الطلب.') as Error & { code?: string };
    error.code = data.code;
    throw error;
  }
  return data;
}

async function withBusy(work: () => Promise<void>, text: string) {
  if (busy) return;
  busy = true;
  requestForm?.querySelectorAll('button').forEach(button => { (button as HTMLButtonElement).disabled = true; });
  verifyForm?.querySelectorAll('button').forEach(button => { (button as HTMLButtonElement).disabled = true; });
  setStatus(text);
  try {
    await work();
  } catch (error) {
    const known = error as Error & { code?: string };
    setStatus(messages[known.code ?? ''] ?? known.message ?? 'تعذر إكمال الطلب.');
  } finally {
    busy = false;
    requestForm?.querySelectorAll('button').forEach(button => { (button as HTMLButtonElement).disabled = false; });
    verifyForm?.querySelectorAll('button').forEach(button => { (button as HTMLButtonElement).disabled = false; });
  }
}

requestForm?.addEventListener('submit', event => {
  event.preventDefault();
  void withBusy(async () => {
    const value = email?.value.trim() ?? '';
    if (trap && trap.value.trim() !== '') throw new Error('تعذر إكمال الطلب.');
    await post('/auth/trial/api/request/', { email: value, trap: trap?.value ?? '' });
    requestedEmail = value;
    if (emailDisplay) emailDisplay.textContent = value;
    requestForm.hidden = true;
    document.querySelector('[data-trial-entry]')?.removeAttribute('aria-current');
    document.querySelector('[data-trial-verification]')?.setAttribute('aria-current', 'step');
    if (verifyForm) verifyForm.hidden = false;
    code?.focus();
    setStatus('أُرسل الرمز. أدخله لفتح المساحة.');
  }, 'جارٍ إرسال الرمز…');
});

verifyForm?.addEventListener('submit', event => {
  event.preventDefault();
  void withBusy(async () => {
    await post('/auth/trial/api/verify/', { otp: code?.value.trim() ?? '' });
    setStatus('تم التحقق. جارٍ فتح مساحة التجربة…');
    location.assign(requestForm?.dataset.destination ?? '/app/trial/workspace/');
  }, 'جارٍ التحقق من الرمز…');
});

verifyForm?.querySelector('[data-resend]')?.addEventListener('click', () => {
  void withBusy(async () => {
    await post('/auth/trial/api/request/', { email: requestedEmail, trap: '' });
    setStatus('أُرسل رمز جديد.');
  }, 'جارٍ إرسال رمز جديد…');
});

setStatus('أدخل بريدك لإرسال رمز لمرة واحدة.');
