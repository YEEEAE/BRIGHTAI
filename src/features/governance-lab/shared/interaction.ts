type RequestFailureKind = 'http' | 'network' | 'timeout' | 'cancelled' | 'session' | 'invalid-response' | 'cooldown';

export class LabRequestError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly unknownOutcome: boolean;
  readonly kind: RequestFailureKind;
  readonly retryAt?: number;

  constructor(
    message: string,
    status?: number,
    code?: string,
    unknownOutcome = false,
    kind: RequestFailureKind = 'http',
    retryAt?: number,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.unknownOutcome = unknownOutcome;
    this.kind = kind;
    this.retryAt = retryAt;
  }
}

const domainMessages: Readonly<Record<string, string>> = {
  INFERENCE_QUOTA_NOT_APPROVED: 'تعذر تأكيد حصة الاستدلال المعتمدة.',
  NO_APPROVED_MODEL: 'لا يوجد نموذج معتمد لهذا الطلب.',
  PROVIDER_UNAVAILABLE: 'مزوّد الاستدلال غير متاح حاليًا.',
  PROVIDER_NOT_CONFIGURED: 'مزوّد الاستدلال غير مهيأ لهذه المساحة.',
  GROQ_CONCURRENCY_LIMIT: 'بلغ مزوّد الاستدلال حد الطلبات المتزامنة.',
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
  const retryAt = status === 429 || status === 503 ? parseRetryAfter(retryAfter) : undefined;
  const message = code && Object.hasOwn(domainMessages, code) ? domainMessages[code] : undefined;
  const deadline = retryAt && retryAt > Date.now() && !blockedRetryCodes.has(code ?? '')
    ? ` المحاولة التالية متاحة بعد ${new Date(retryAt).toLocaleTimeString('ar-SA', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' })} بتوقيت الرياض.` : '';
  return new LabRequestError((message ?? messages[status] ?? 'تعذر إكمال الطلب.') + deadline, status, code, false, 'http', retryAt);
}

function parseRetryAfter(value?: string | null): number | undefined {
  const raw = value?.trim() ?? '';
  const now = Date.now();
  if (/^\d+$/.test(raw)) {
    const at = now + Number(raw) * 1000;
    return Number.isSafeInteger(at) && at <= 8.64e15 ? at : undefined;
  }
  if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(raw)) return undefined;
  const at = Date.parse(raw);
  return Number.isFinite(at) && new Date(at).toUTCString() === raw ? at : undefined;
}

const blockedRetryCodes = new Set([
  'INFERENCE_QUOTA_EXCEEDED', 'INFERENCE_QUOTA_NOT_APPROVED', 'BUDGET_CAP_REACHED',
  'PROCESSING_ENVELOPE_NOT_APPROVED', 'TRIAL_READ_ONLY', 'NO_APPROVED_MODEL',
  'PROVIDER_NOT_CONFIGURED', 'REQUEST_LIMIT_REACHED', 'CHAT_ALREADY_DISPATCHED',
]);

export function canRetryRead(error: unknown) {
  return error instanceof LabRequestError && !error.unknownOutcome
    && !blockedRetryCodes.has(error.code ?? '')
    && (error.kind === 'network' || error.kind === 'timeout' || error.kind === 'cooldown'
      || [408, 429, 500, 502, 503, 504].includes(error.status ?? 0));
}

export function canRetryInference(error: unknown) {
  return canRetryRead(error) && (!(error instanceof LabRequestError) || (error.retryAt ?? 0) <= Date.now());
}

export function mayHaveRecordedWrite(error: unknown) {
  return error instanceof LabRequestError && error.kind !== 'cooldown' && (error.kind === 'network' || error.kind === 'timeout'
    || error.kind === 'cancelled' || error.kind === 'invalid-response'
    || error.status === 408 || (error.status ?? 0) >= 500);
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const approvalWrite = new RegExp(`^approvals/${UUID}/(decision|information-requests(?:/${UUID}/response)?)$`, 'i');
const workflowWrite = new RegExp(`^workflows/${UUID}/cancel$`, 'i');
const createRoutes = new Set(['assets', 'assessments', 'approvals', 'workflows', 'sessions/revoke-all']);

export function operationClass(path: string, method: 'read' | 'post', capabilityId?: string) {
  if (method === 'read' || path === 'ledger/search') return 'read';
  if (path === 'firewall-checks' || path === 'consent') return 'idempotent-write';
  if (workflowWrite.test(path)) return 'governed-workflow';
  const approvalAction = approvalWrite.exec(path)?.[1];
  if (approvalAction === 'decision') return 'human-decision';
  if (approvalAction || createRoutes.has(path)) return 'write';
  // Capability contracts can be deterministic, advisory or workflow-backed.
  // None gets automatic replay through the shared client.
  if (path === 'capabilities') {
    if (capabilityId && ['E-FW-05', 'E-RE-03', 'E-HG-04', 'E-LG-04'].includes(capabilityId)) return 'deterministic';
    if (capabilityId === 'E-HG-07') return 'dedicated-workflow';
    return 'capability';
  }
  return 'inference';
}

export function recordsOperation(path: string, capabilityId?: string) {
  return ['idempotent-write', 'governed-workflow', 'human-decision', 'write'].includes(operationClass(path, 'post', capabilityId));
}

export function commandOperation(path: string): string | undefined {
  if (path === 'assets') return 'trial.asset.create';
  if (path === 'assessments') return 'trial.assessment.create';
  if (path === 'approvals') return 'trial.approval.create';
  if (path === 'workflows') return 'trial.workflow.create';
  if (new RegExp(`^approvals/${UUID}/information-requests$`, 'i').test(path)) return 'trial.information-request.create';
  return undefined;
}

// Recovery owns focus only while the user stays with its initiating control.
export function captureRecoveryFocus(trigger: HTMLElement) {
  const startedFocused = document.activeElement === trigger;
  let moved = false;
  const track = (event: FocusEvent) => {
    if (event.target !== trigger && event.target !== document.body) moved = true;
  };
  if (startedFocused) document.addEventListener('focusin', track, true);
  return (...targets: (HTMLElement | null | undefined)[]) => {
    document.removeEventListener('focusin', track, true);
    if (!startedFocused || moved || (document.activeElement !== trigger && document.activeElement !== document.body)) return;
    const target = targets.find(item => item?.isConnected && item.getClientRects().length &&
      !item.matches(':disabled, [aria-disabled="true"]') && !item.closest('[hidden], [inert]') &&
      getComputedStyle(item).visibility === 'visible');
    if (target && target !== document.activeElement) target.focus({ preventScroll: true });
  };
}

// Restore focus only if the same control is still present after reconciliation.
export function captureResourceView(region: HTMLElement, key: string | string[]) {
  const focus = document.activeElement;
  const attributes = Array.isArray(key) ? key : [key];
  const identity = focus instanceof HTMLElement && region.contains(focus)
    ? attributes.map(attribute => [attribute, focus.getAttribute(attribute)] as const).find(([, value]) => value)
    : undefined;
  const top = region.scrollTop;
  const left = region.scrollLeft;
  const snapshots = new Map(Array.from(region.querySelectorAll<HTMLElement>('[data-view-key]'), item => [
    item.dataset.viewKey,
    { top: item.scrollTop, left: item.scrollLeft, open: item instanceof HTMLDetailsElement ? item.open : undefined },
  ] as const));
  return () => {
    for (const item of region.querySelectorAll<HTMLElement>('[data-view-key]')) {
      const saved = snapshots.get(item.dataset.viewKey);
      if (!saved) continue;
      if (item instanceof HTMLDetailsElement && saved.open !== undefined) item.open = saved.open;
      item.scrollTop = saved.top;
      item.scrollLeft = saved.left;
    }
    if (identity && (!focus?.isConnected || document.activeElement === document.body)) {
      const [attribute, value] = identity;
      const controls = Array.from(region.querySelectorAll<HTMLElement>(`[${attribute}]`))
        .filter(item => item.getAttribute(attribute) === value &&
          item.getClientRects().length > 0 && !item.matches(':disabled, [aria-disabled="true"]') &&
          !item.closest('[inert]') && getComputedStyle(item).visibility === 'visible');
      if (controls.length === 1) controls[0].focus({ preventScroll: true });
    }
    region.scrollTop = top;
    region.scrollLeft = left;
  };
}

export function bindAnalyticalNavigation(group: HTMLElement, selector: string, axis: 'horizontal' | 'vertical' | 'both' = 'horizontal') {
  group.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const active = event.target;
    if (!(active instanceof HTMLElement || active instanceof SVGElement) || !active.matches(selector)) return;
    const items = [...group.querySelectorAll<HTMLElement | SVGElement>(selector)]
      .filter(item => !item.matches(':disabled, [aria-disabled="true"]') && !item.closest('[hidden]'));
    const index = items.indexOf(active);
    if (index < 0) return;
    const direction = getComputedStyle(group).direction === 'rtl' ? -1 : 1;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : axis !== 'vertical' && event.key === 'ArrowLeft' ? index - direction
        : axis !== 'vertical' && event.key === 'ArrowRight' ? index + direction
        : axis !== 'horizontal' && event.key === 'ArrowUp' ? index - 1
        : axis !== 'horizontal' && event.key === 'ArrowDown' ? index + 1 : null;
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus({ preventScroll: true });
  });
}
