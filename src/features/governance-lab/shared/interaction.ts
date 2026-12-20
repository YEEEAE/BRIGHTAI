export class LabRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly unknownOutcome = false,
  ) {
    super(message);
  }
}

const domainMessages: Readonly<Record<string, string>> = {
  INFERENCE_QUOTA_EXCEEDED: 'انتهت حصة الاستدلال لهذا المنتج خلال التجربة.',
  BUDGET_CAP_REACHED: 'بلغ الاستدلال حد الميزانية المعتمدة.',
  PROCESSING_ENVELOPE_NOT_APPROVED: 'تحتاج معالجة البيانات إلى اعتماد السياسة قبل إرسالها للنموذج.',
  TRIAL_READ_ONLY: 'انتهت نافذة الكتابة. يمكنك القراءة والتصدير.',
  GROQ_RATE_LIMIT: 'مزوّد الاستدلال يقيّد الطلبات مؤقتًا.',
  PROVIDER_TIMEOUT: 'انتهت مهلة الاستجابة من مزوّد الاستدلال.',
  INVALID_PROVIDER_REPLY: 'تعذر استخدام الرد الوارد من مزوّد الاستدلال.',
  REQUEST_LIMIT_REACHED: 'اختصر النص قبل إرسال طلب جديد.',
  CHAT_ALREADY_DISPATCHED: 'سبق إرسال هذه العملية. راجع سياق المحادثة قبل إرسال طلب جديد.',
};

export function responseFailure(status: number, code?: string, retryAfter?: string | null) {
  const messages: Record<number, string> = {
    400: 'راجع بيانات الطلب وعدّل الحقول المطلوبة.',
    401: 'انتهت جلسة الدخول. سجّل الدخول للمتابعة.',
    403: 'الإجراء غير متاح لصلاحياتك أو لاستحقاق المساحة الحالي.',
    404: 'المورد غير متاح في سياق المساحة الحالية.',
    409: 'تغيّرت حالة المورد. حدّث السجل وراجع الحالة قبل المتابعة.',
    410: 'انتهت إتاحة المورد أو مساحة التجربة.',
    422: 'راجع بيانات الطلب وعدّل الحقول المطلوبة.',
    429: 'بلغت حد الطلبات المؤقت.',
    503: 'الخدمة اللازمة للطلب غير متاحة حاليًا.',
    504: 'انتهت مهلة استجابة الخادم.',
  };
  const delay = retryAfter && /^\d+$/.test(retryAfter)
    ? ` أعد المحاولة بعد ${retryAfter} ثانية حسب مهلة الخادم.` : '';
  const message = code && Object.hasOwn(domainMessages, code) ? domainMessages[code] : undefined;
  return new LabRequestError(message ?? ((messages[status] ?? 'تعذر إكمال الطلب.') + (status === 429 ? delay : '')), status, code);
}

export function canRetryRead(error: unknown) {
  return error instanceof LabRequestError &&
    (error.status === undefined || [408, 429, 500, 502, 503, 504].includes(error.status));
}

// Each route below can record a new operation. Readback alone does not prove
// that an absent record was never written, so it cannot unlock submission.
export function recordsOperation(path: string) {
  return ['assets', 'assessments', 'approvals', 'firewall-checks', 'consent', 'workflows', 'sessions/revoke-all'].includes(path)
    || /^workflows\/[^/]+\/cancel$/.test(path)
    || /^approvals\/[^/]+\/(?:decision|information-requests(?:\/[^/]+\/response)?)$/.test(path);
}

// Restore focus only if the same control is still present after reconciliation.
export function captureResourceView(region: HTMLElement, key: string) {
  const focus = document.activeElement;
  const identity = focus instanceof HTMLElement && region.contains(focus) ? focus.getAttribute(key) : null;
  const top = region.scrollTop;
  const left = region.scrollLeft;
  return () => {
    if (identity && (!focus?.isConnected || document.activeElement === document.body)) {
      const control = Array.from(region.querySelectorAll<HTMLElement>(`[${key}]`))
        .find(item => item.getAttribute(key) === identity);
      control?.focus({ preventScroll: true });
    }
    region.scrollTop = top;
    region.scrollLeft = left;
  };
}
