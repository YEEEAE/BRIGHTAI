const defaultEndpoint = '/api/enterprise-inquiry/';

// The form is prerendered on a static origin. A native submit with no action
// would post back to the page and receive 200 HTML, silently losing the
// inquiry. The endpoint is therefore always an absolute URL (resolved against
// the current origin, or supplied by the deployment through data-endpoint) and
// the form is only revealed after that endpoint proves it is open.
function resolveEndpoint(form: HTMLFormElement): string | null {
  const configured = form.dataset.endpoint?.trim();
  try {
    const url = new URL(configured || defaultEndpoint, location.origin);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function fallbackFor(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#inquiry-fallback');
}

// A failed send keeps the form available for a retry but reveals the email
// fallback next to it. Only a closed channel hides the form entirely.
function revealFallback() {
  const fallback = fallbackFor();
  if (fallback) fallback.hidden = false;
}

function markUnavailable(form: HTMLFormElement) {
  form.hidden = true;
  revealFallback();
}

export async function enableEnterpriseInquiry(draft: HTMLTextAreaElement): Promise<boolean> {
  const form = document.querySelector<HTMLFormElement>('#enterprise-inquiry');
  const email = document.querySelector<HTMLInputElement>('#inquiry-email');
  const submit = document.querySelector<HTMLButtonElement>('#inquiry-submit');
  const feedback = document.querySelector<HTMLElement>('#inquiry-feedback');
  if (!form || !email || !submit || !feedback || !crypto.randomUUID) return false;

  const endpoint = resolveEndpoint(form);
  if (!endpoint) {
    markUnavailable(form);
    return false;
  }

  try {
    const response = await fetch(endpoint, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4000) });
    if (!response.ok) {
      markUnavailable(form);
      return false;
    }
    const availability = await response.json();
    if (availability?.available !== true) {
      markUnavailable(form);
      return false;
    }
  } catch {
    markUnavailable(form);
    return false;
  }

  // Bind the absolute endpoint even if some path submits natively: the request
  // then reaches a server that validates it instead of the static page.
  form.action = endpoint;
  form.method = 'post';

  // A retry must not attach a second submit listener to the same form.
  if (form.dataset.inquiryBound === 'true') {
    form.hidden = false;
    return true;
  }

  let attempt: { submissionId: string; email: string; message: string } | undefined;
  const announce = (state: string, message: string) => {
    feedback.dataset.state = state;
    feedback.textContent = message;
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;

    const trap = form.querySelector<HTMLInputElement>('input[name="website"]');
    if (trap && trap.value.trim().length > 0) {
      // Honeypot: abort locally and never claim a delivery.
      announce('error', 'تعذر إرسال النموذج. استخدم البريد الاحتياطي أدناه.');
      return;
    }

    const message = draft.value.trim();
    const address = email.value.trim();
    if (!message) {
      announce('error', 'اكتب استفسارك في المسودة أولًا.');
      draft.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      announce('error', 'أدخل بريدًا إلكترونيًا صالحًا للرد.');
      email.focus();
      return;
    }
    if (attempt?.message !== message || attempt.email !== address) {
      attempt = { submissionId: crypto.randomUUID(), email: address, message };
    }
    submit.disabled = true;
    email.readOnly = true;
    draft.readOnly = true;
    announce('loading', 'جارٍ إرسال الاستفسار إلى القناة المعتمدة…');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attempt),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        attempt = undefined;
        announce('error', Number.isFinite(retryAfter) && retryAfter > 0
          ? `تم إرسال عدد كبير من المحاولات. أعد المحاولة بعد ${Math.ceil(retryAfter / 60)} دقيقة.`
          : 'تم إرسال عدد كبير من المحاولات. أعد المحاولة لاحقًا.');
        submit.textContent = 'أعد المحاولة';
        return;
      }
      if (response.status === 503) {
        // Storage or relay failure: no receipt is shown. Keep the submission id
        // so a retry is idempotent even when the relay wrote before failing.
        announce('error', 'تعذر حفظ الاستفسار في القناة المعتمدة، ولم يُسجَّل الطلب. أعد المحاولة أو استخدم البريد الاحتياطي.');
        revealFallback();
        submit.textContent = 'أعد المحاولة';
        return;
      }
      const receipt = await response.json();
      if (response.status !== 201 || receipt.status !== 'received' || receipt.submissionId !== attempt.submissionId || typeof receipt.receiptId !== 'string') {
        if (response.status === 409 || response.status === 400) {
          attempt = undefined;
          announce('error', response.status === 409
            ? 'تعذر مطابقة محاولة الإرسال. راجع المسودة ثم أعد المحاولة.'
            : 'بيانات الطلب غير صالحة. تحقق من البريد والرسالة ثم أعد المحاولة.');
          submit.textContent = 'أعد المحاولة';
          return;
        }
        throw new Error();
      }
      attempt = undefined;
      form.reset();
      draft.value = '';
      submit.textContent = 'أرسل الاستفسار';
      announce('success', `وصل استفسارك إلى القناة المعتمدة. رقم الإيصال: ${receipt.receiptId}. سيستخدم الفريق بريدك للرد.`);
    } catch {
      announce('error', 'تعذر تأكيد وصول الاستفسار، ولم يُسجَّل الطلب. أعد المحاولة أو استخدم البريد الاحتياطي.');
      revealFallback();
      submit.textContent = 'أعد المحاولة';
    } finally {
      submit.disabled = false;
      email.readOnly = false;
      draft.readOnly = false;
    }
  });
  form.dataset.inquiryBound = 'true';
  form.hidden = false;
  return true;
}
