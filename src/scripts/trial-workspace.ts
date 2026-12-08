import { trialClockText, trialCountdown, trialDate, trialStateLabel } from '../features/trial/lifecycle/presentation';
import type { TrialLifecycle } from '../features/trial/lifecycle/presentation';
import { appFetch, createWorkspaceAuth, notifyWorkspaceSignOut } from './workspace-context';

type Summary = {
  configured: boolean;
  purge_confirmed?: boolean;
  state: string;
  role: string | null;
  tenant_id: string | null;
  consent: { version: string; accepted_at: string | null; text: { version: string; title: string; body: string[] } };
  lifecycle?: TrialLifecycle;
  counts?: Record<string, number>;
  limits: { activeHours: number; expiringHours: number; readOnlyDays: number };
};

const root = document.querySelector<HTMLElement>('[data-trial-workspace]')!;
const configured = root.dataset.authConfigured === 'true';
const status = root.querySelector<HTMLElement>('[data-trial-status]')!;
const retryLoad = root.querySelector<HTMLButtonElement>('[data-trial-retry]')!;
const consentCard = root.querySelector<HTMLElement>('[data-consent-card]')!;
const consentCheck = root.querySelector<HTMLInputElement>('[data-consent-check]')!;
const consentAccept = root.querySelector<HTMLButtonElement>('[data-consent-accept]')!;
const content = root.querySelector<HTMLElement>('[data-trial-content]')!;
const clock = root.querySelector<HTMLElement>('[data-trial-clock]')!;
const stateText = root.querySelector<HTMLElement>('[data-trial-state]')!;
const accessBadge = document.getElementById('trial-access-status');
const roleBadge = root.querySelector<HTMLElement>('[data-trial-role]')!;
const assetSelect = root.querySelector<HTMLSelectElement>('[data-asset-select]')!;
const assetList = root.querySelector<HTMLElement>('[data-asset-list]')!;
const approvalsList = root.querySelector<HTMLElement>('[data-approvals]')!;
const ledgerList = root.querySelector<HTMLElement>('[data-ledger-list]')!;
const firewallHistory = root.querySelector<HTMLUListElement>('[data-firewall-history-list]')!;
const chatAssessment = root.querySelector<HTMLSelectElement>('[data-chat-assessment]')!;
const approvalAsset = root.querySelector<HTMLSelectElement>('[data-approval-asset]')!;
const approvalAssessment = root.querySelector<HTMLSelectElement>('[data-approval-assessment]')!;
const riskCells = root.querySelectorAll<HTMLElement>('[data-risk-cell]');
const assessmentHistory = root.querySelector<HTMLUListElement>('[data-assessment-history]')!;
const assessResult = root.querySelector<HTMLElement>('[data-assess-result]')!;
const checkResult = root.querySelector<HTMLElement>('[data-check-result]')!;
const chainResult = root.querySelector<HTMLElement>('[data-chain-result]')!;
const assetResult = root.querySelector<HTMLElement>('[data-asset-result]')!;
const sessionResult = root.querySelector<HTMLElement>('[data-session-result]')!;
const auth = configured ? createWorkspaceAuth() : null;
let latest: Summary | null = null;
const productLinks = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-lab-product]'));
const productPanels = root.querySelectorAll<HTMLElement>('[data-lab-panel]');

function activateProduct(focus = false) {
  const slug = location.hash.slice(1);
  const link = productLinks.find(item => item.dataset.labProduct === slug)
    ?? productLinks.find(item => item.dataset.labProduct === root.dataset.product)
    ?? productLinks[0];
  if (!link) return;
  for (const item of productLinks) {
    if (item === link) item.setAttribute('aria-current', 'location');
    else item.removeAttribute('aria-current');
  }
  for (const panel of productPanels) {
    panel.hidden = panel.id !== link.dataset.labProduct;
    if (!panel.hidden && focus && !content.hidden) panel.focus({ preventScroll: true });
  }
}

activateProduct();
window.addEventListener('hashchange', () => activateProduct(true));
let tick: ReturnType<typeof setInterval> | undefined;

const labels: Record<string, string> = {
  active: 'نشطة', expiring: 'تنتهي قريبًا', read_only_export: 'للقراءة والتصدير فقط',
  purged: 'محذوفة', pending_consent: 'بانتظار الموافقة', pending_verification: 'بانتظار التحقق',
  ADMIN: 'مدير المساحة', APPROVER: 'مراجع الالتزام', ANALYST: 'محلل', VIEWER: 'مشاهد',
  PENDING: 'بانتظار القرار', APPROVED: 'موافَق عليه', REJECTED: 'مرفوض', EXPIRED: 'منتهٍ', CANCELLED: 'ملغى', EXECUTED: 'منفّذ',
};

function setStatus(text: string) { status.textContent = text; }
function setResult(node: HTMLElement, text: string) { node.textContent = text; }

class TrialRequestError extends Error {
  constructor(message: string, readonly status?: number, readonly code?: string) {
    super(message);
  }
}

const trialErrorStates: Record<string, string> = {
  NETWORK: 'network',
  PROVIDER_TIMEOUT: 'timeout',
  PROVIDER_UNAVAILABLE: 'model-unavailable',
  NO_APPROVED_MODEL: 'model-unavailable',
  PROVIDER_NOT_CONFIGURED: 'model-unavailable',
  PROVIDER_CIRCUIT_OPEN: 'model-unavailable',
  PROCESSING_ENVELOPE_NOT_APPROVED: 'model-unavailable',
  TRIAL_READ_ONLY: 'read-only',
};

function showRequestError(feedback: HTMLElement, error: unknown) {
  const request = error instanceof TrialRequestError ? error : undefined;
  feedback.dataset.operationState = (request?.code && trialErrorStates[request.code])
    || (request?.status === 429 ? 'rate-limited' : request?.status === 401 ? 'authentication' : 'error');
  setResult(feedback, error instanceof Error ? error.message : 'تعذر إكمال الطلب.');
}

const pendingForms = new Set<HTMLFormElement>();

function onWrite(selector: string, feedback: HTMLElement, run: (form: HTMLFormElement) => Promise<void>) {
  const form = root.querySelector<HTMLFormElement>(selector);
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    if (pendingForms.has(form) || latest?.lifecycle?.can_write !== true) return;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])')!;
    pendingForms.add(form);
    form.setAttribute('aria-busy', 'true');
    feedback.dataset.operationState = 'pending';
    submit.disabled = true;
    setResult(feedback, 'جارٍ تنفيذ الطلب…');
    try {
      await run(form);
      feedback.dataset.operationState = 'complete';
    } catch (error) {
      showRequestError(feedback, error);
    } finally {
      pendingForms.delete(form);
      form.removeAttribute('aria-busy');
      submit.disabled = latest?.lifecycle?.can_write !== true;
    }
  });
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!auth) throw new Error('خدمة الدخول غير مهيأة.');
  const normalized = path.replace(/\/+$/, '');
  let response: Response;
  try {
    response = await appFetch(auth, `/app/api/trial/workspace/${normalized}/`, { cache: 'no-store', ...init });
  } catch (error) {
    if (error instanceof Error && 'unauthorized' in error && error.unauthorized === true) {
      throw new TrialRequestError(error.message, 401);
    }
    if (!(error instanceof TypeError)) throw error;
    throw new TrialRequestError(
      init.method === 'POST'
        ? 'انقطع الاتصال قبل تأكيد الطلب. بقيت مدخلاتك في الحقول. تحقق من النتيجة قبل إعادة الإرسال.'
        : 'تعذر الاتصال بالخادم. أعد تحميل بيانات المساحة بعد عودة الاتصال.',
      undefined, 'NETWORK',
    );
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = response.status === 429 ? 'وصلت إلى حد الطلبات. انتظر قليلًا ثم حاول مرة أخرى.'
      : data.code === 'PROCESSING_ENVELOPE_NOT_APPROVED' ? 'المعالجة بالنموذج المحلي تنتظر اعتماد سياسة البيانات. بقيت الرسالة في حقل الإدخال.'
      : data.message ?? 'تعذر إكمال الطلب.';
    throw new TrialRequestError(message, response.status, data.code);
  }
  return data as T;
}

function post<T>(path: string, body: object): Promise<T> {
  return call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function item(primary: string, meta: string) {
  const li = document.createElement('li');
  const strong = document.createElement('b');
  strong.textContent = primary;
  const small = document.createElement('span');
  small.className = 'meta';
  small.textContent = meta;
  li.append(strong, small);
  return li;
}

function renderClock(summary: Summary) {
  clearInterval(tick);
  const lifecycle = summary.lifecycle;
  if (!lifecycle) return;
  const period = root.querySelector<HTMLElement>('[data-trial-period]')!;
  const retention = root.querySelector<HTMLElement>('[data-trial-retention]')!;
  const progress = root.querySelector<HTMLProgressElement>('[data-trial-progress]')!;
  const duration = Date.parse(lifecycle.expires_at) - Date.parse(lifecycle.started_at);
  const left = trialCountdown(lifecycle.remaining_ms);
  stateText.textContent = trialStateLabel(summary.state, summary.purge_confirmed);
  period.textContent = `البداية ${trialDate(lifecycle.started_at)} · انتهاء الكتابة ${trialDate(lifecycle.expires_at)} (الرياض)`;
  retention.textContent = lifecycle.can_export
    ? `التصدير متاح حتى ${trialDate(lifecycle.read_only_until)} (الرياض)`
    : 'التصدير غير متاح';
  roleBadge.hidden = false;
  roleBadge.textContent = labels[summary.role ?? ''] ?? 'دور غير محدد';
  function renderRemaining() {
    const remaining = left();
    clock.textContent = remaining > 0 ? `المتبقي: ${trialClockText(remaining)}` : 'انتهت نافذة الكتابة.';
    progress.hidden = !(duration > 0);
    if (duration > 0) progress.value = Math.max(0, 100 * (1 - remaining / duration));
    return remaining;
  }
  if (renderRemaining() > 0 && lifecycle.can_write) {
    tick = setInterval(() => {
      if (renderRemaining() > 0) return;
      clearInterval(tick);
      void load();
    }, 1000);
  }
}

retryLoad.addEventListener('click', () => {
  status.focus({ preventScroll: true });
  void load();
});

async function load() {
  if (!auth) return;
  retryLoad.hidden = true;
  status.dataset.operationState = 'pending';
  setStatus('جارٍ تحميل مساحة التجربة…');
  clearInterval(tick);
  try {
    const summary = await call<Summary>('summary');
    latest = summary;
    if (accessBadge) accessBadge.hidden = true;
    status.dataset.operationState = 'complete';
    if (summary.state === 'pending_consent' || !summary.tenant_id) {
      content.hidden = true;
      consentCard.hidden = false;
      setStatus('اقرأ الموافقة ثم أنشئ مساحة التجربة.');
      return;
    }
    consentCard.hidden = true;
    content.hidden = false;
    renderClock(summary);
    if (summary.state === 'purged') {
      content.hidden = true;
      setStatus(summary.purge_confirmed
        ? 'انتهت فترة الاحتفاظ وحُذفت محتويات المساحة.'
        : 'انتهت فترة إتاحة مساحة التجربة.');
      return;
    }
    for (const control of root.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      '[data-trial-content] form button, [data-trial-content] form input, [data-trial-content] form textarea, [data-trial-content] form select',
    )) control.disabled = summary.lifecycle?.can_write !== true
      || (control instanceof HTMLButtonElement && !!control.form && pendingForms.has(control.form));
    for (const button of riskChoices) button.disabled = summary.lifecycle?.can_write !== true;
    setStatus('جارٍ تحميل نتائج المنتجات…');
    const [assets, assessments, approvals, ledger] = await Promise.all([
      call<{ assets: any[] }>('assets'),
      call<{ assessments: any[] }>('assessments'),
      call<{ approvals: any[] }>('approvals'),
      call<{ entries: any[] }>('ledger'),
    ]);
    renderAssets(assets.assets, assessments.assessments);
    renderApprovals(approvals.approvals, assessments.assessments);
    renderLedger(ledger.entries);
    setStatus(summary.lifecycle?.can_write ? 'مساحة التجربة جاهزة.' : 'نافذة الكتابة انتهت. يمكنك القراءة والتصدير فقط.');
  } catch (error) {
    showRequestError(status, error);
    if (error instanceof TrialRequestError && error.status === 401) {
      status.textContent = 'انتهت الجلسة. جارٍ فتح صفحة الدخول…';
      setTimeout(() => location.assign(root.dataset.signIn ?? '/auth/trial/'), 1200);
      return;
    }
    retryLoad.hidden = false;
  }
}

function renderAssets(assets: any[], assessments: any[]) {
  const selected = assetSelect.value;
  assetSelect.replaceChildren(...assets.map(asset => new Option(asset.name, asset.id)));
  if (assets.some(asset => asset.id === selected)) assetSelect.value = selected;
  assetList.replaceChildren(...assets.map(asset => item(asset.name, `${asset.purpose} · ${asset.data_class} · النسخة ${asset.version}`)));
  const previousChatAssessment = chatAssessment.value;
  const names = new Map(assets.map(asset => [asset.id, asset.name]));
  chatAssessment.replaceChildren(
    new Option('اختر تقييمًا محفوظًا', ''),
    ...assessments.map(assessment => new Option(
      `${names.get(assessment.asset_id) ?? 'أصل التجربة'} · ${assessment.risk_level} · ${assessment.score}/9`,
      assessment.id,
    )),
  );
  if (assessments.some(assessment => assessment.id === previousChatAssessment)) chatAssessment.value = previousChatAssessment;
  const selectedApprovalAsset = approvalAsset.value;
  approvalAsset.replaceChildren(new Option('بدون أصل مرتبط', ''), ...assets.map(asset => new Option(asset.name, asset.id)));
  if (names.has(selectedApprovalAsset)) approvalAsset.value = selectedApprovalAsset;
  const renderApprovalAssessments = () => {
    const selected = approvalAssessment.value;
    const options = assessments.filter(assessment => approvalAsset.value === assessment.asset_id);
    approvalAssessment.replaceChildren(new Option('بدون تقييم مرتبط', ''), ...options.map(assessment =>
      new Option(`${assessment.risk_level} · ${assessment.score}/9`, assessment.id),
    ));
    if (options.some(assessment => assessment.id === selected)) approvalAssessment.value = selected;
  };
  approvalAsset.onchange = renderApprovalAssessments;
  renderApprovalAssessments();
  function showAssessmentHistory() {
    const [current, previous] = assessments.filter(assessment => assessment.asset_id === assetSelect.value);
    assessmentHistory.replaceChildren();
    for (const cell of riskCells) {
      if (current && cell.dataset.riskCell === `${current.likelihood}-${current.impact}`) cell.setAttribute('aria-current', 'true');
      else cell.removeAttribute('aria-current');
    }
    if (!current) {
      setResult(assessResult, 'ستظهر النتيجة بعد تنفيذ تقييم لهذا الأصل.');
      return;
    }
    setResult(assessResult, `آخر تقييم: ${current.risk_level} · ${current.score}/9 · ${current.method_version}`);
    if (previous) assessmentHistory.append(item(
      `التقييم السابق: ${previous.risk_level} · ${previous.score}/9`,
      `الاحتمال: ${previous.likelihood} ← ${current.likelihood} · الأثر: ${previous.impact} ← ${current.impact} · ${previous.method_version}`,
    ));
  }
  assetSelect.onchange = showAssessmentHistory;
  showAssessmentHistory();
}

type Approval = {
  id: string; title: string; status: string; seeded: boolean; created_at: string;
  assessment_id: string | null; reason: string | null; decided_at: string | null;
};

const pendingDecisions = new Set<string>();
const reviewTime = new Intl.DateTimeFormat('ar-SA', {
  timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short',
});

function renderApprovals(approvals: Approval[], assessments: { id: string; risk_level: string; score: number }[]) {
  const assessmentsById = new Map(assessments.map(assessment => [assessment.id, assessment]));
  approvalsList.replaceChildren();
  if (!approvals.length) { approvalsList.append(item('لا توجد طلبات', 'أنشئ طلبًا للمراجعة.')); return; }
  for (const approval of approvals) {
    const assessment = approval.assessment_id ? assessmentsById.get(approval.assessment_id) : undefined;
    const context = assessment ? ` · تقييم مرتبط: ${assessment.risk_level} (${assessment.score}/9)` : '';
    const li = item(`${approval.title} · ${labels[approval.status] ?? approval.status}`, `طلب ${approval.seeded ? 'اصطناعي مبدئي' : 'من عضو'}${context}`);
    const timeline = document.createElement('ol');
    timeline.className = 'lab-review-timeline';
    timeline.setAttribute('aria-label', 'مراحل الطلب المسجلة');
    const created = document.createElement('li');
    created.textContent = `أُنشئ الطلب · ${reviewTime.format(new Date(approval.created_at))}`;
    timeline.append(created);
    if (approval.decided_at) {
      const decision = document.createElement('li');
      decision.textContent = `قرار بشري: ${labels[approval.status] ?? approval.status} · ${reviewTime.format(new Date(approval.decided_at))}`;
      if (approval.reason) {
        const reason = document.createElement('p');
        reason.textContent = approval.reason;
        decision.append(reason);
      }
      timeline.append(decision);
    }
    li.append(timeline);
    const history = document.createElement('a');
    history.href = '#ledger';
    history.className = 'lab-inline-link';
    history.textContent = 'أحداث الطلب';
    history.addEventListener('click', () => filterLedger(approval.id));
    li.append(history);
    if (latest?.lifecycle?.can_write && approval.status === 'PENDING' && ['ADMIN', 'APPROVER'].includes(latest?.role ?? '')) {
      const reason = document.createElement('input');
      reason.setAttribute('aria-label', 'سبب القرار');
      reason.placeholder = 'سبب القرار (حرفان على الأقل)';
      reason.maxLength = 500;
      const approve = document.createElement('button');
      approve.type = 'button'; approve.textContent = 'اعتماد'; approve.className = 'ds-button';
      const reject = document.createElement('button');
      reject.type = 'button'; reject.textContent = 'رفض'; reject.className = 'ds-button'; reject.dataset.variant = 'quiet';
      const controls = [approve, reject];
      for (const [button, decision] of [[approve, 'APPROVE'], [reject, 'REJECT']] as const) {
        button.disabled = pendingDecisions.has(approval.id);
        button.addEventListener('click', () => void decide(approval.id, decision, reason.value, controls));
      }
      const row = document.createElement('div');
      row.className = 'trial-actions';
      row.dataset.decisionControls = approval.id;
      row.append(reason, approve, reject);
      li.append(row);
    }
    approvalsList.append(li);
  }
}

async function decide(id: string, decision: string, reason: string, controls: HTMLButtonElement[]) {
  if (pendingDecisions.has(id)) return;
  const feedback = root.querySelector<HTMLElement>('[data-approval-result]')!;
  if (reason.trim().length < 2) {
    setResult(feedback, 'اكتب سبب القرار بحرفين على الأقل.');
    return;
  }
  pendingDecisions.add(id);
  for (const button of controls) button.disabled = true;
  setResult(feedback, 'جارٍ تسجيل القرار…');
  try {
    const result = await post<{ approval: { scenario?: { decision: string; reply: string } } }>(
      `approvals/${id}/decision`, { decision, reason },
    );
    const scenario = result.approval.scenario;
    setResult(feedback, scenario ? `Secure Chat · محاكاة محلية · ${scenario.decision}. ${scenario.reply}` : 'حُفظ القرار.');
    await load();
  } catch (error) {
    setResult(feedback, (error as Error).message);
  } finally {
    pendingDecisions.delete(id);
    for (const button of approvalsList.querySelectorAll<HTMLButtonElement>(
      `[data-decision-controls="${CSS.escape(id)}"] button`,
    )) button.disabled = latest?.lifecycle?.can_write !== true;
  }
}

type LedgerEntry = {
  id: string; sequence_no: number; event_type: string; hash: string;
  hash_profile: string; previous_hash: string | null; created_at: string;
  payload?: Record<string, unknown>;
};
const ledgerSearch = root.querySelector<HTMLInputElement>('[data-ledger-search]');
const ledgerType = root.querySelector<HTMLSelectElement>('[data-ledger-type]');
const ledgerClear = root.querySelector<HTMLButtonElement>('[data-ledger-clear]')!;
const ledgerPage = root.querySelector<HTMLElement>('[data-ledger-page]');
const ledgerPrev = root.querySelector<HTMLButtonElement>('[data-ledger-prev]');
const ledgerNext = root.querySelector<HTMLButtonElement>('[data-ledger-next]');
let ledgerEntries: LedgerEntry[] = [];
let ledgerPageIndex = 0;

function renderLedger(entries: LedgerEntry[]) {
  ledgerEntries = entries.slice().reverse();
  const checks = ledgerEntries.filter(entry => entry.event_type === 'firewall.checked').slice(0, 5);
  firewallHistory.replaceChildren(...checks.map(entry => {
    const action = typeof entry.payload?.action === 'string' ? entry.payload.action : 'فحص مسجّل';
    const policy = [entry.payload?.rule_id, entry.payload?.rule_version]
      .filter(value => typeof value === 'string' || typeof value === 'number').join(' · ');
    const row = item(action, policy);
    const evidence = document.createElement('a');
    evidence.className = 'lab-inline-link';
    evidence.href = '#ledger';
    evidence.textContent = 'افتح دليل الفحص';
    evidence.addEventListener('click', () => filterLedger(entry.hash));
    row.append(evidence);
    return row;
  }));
  if (!checks.length) {
    const empty = document.createElement('li');
    empty.textContent = 'لا توجد فحوص مسجلة بعد.';
    firewallHistory.append(empty);
  }
  if (!ledgerType) return;
  const type = ledgerType.value;
  const types = Array.from(new Set(entries.map(entry => entry.event_type))).sort();
  ledgerType.replaceChildren(new Option('كل الأحداث', ''), ...types.map(value => new Option(value, value)));
  if (types.includes(type)) ledgerType.value = type;
  refreshLedgerPage();
}

function refreshLedgerPage() {
  if (!ledgerSearch || !ledgerType || !ledgerPrev || !ledgerNext || !ledgerPage) return;
  const query = ledgerSearch.value.trim().toLowerCase();
  ledgerClear.hidden = !query && !ledgerType.value;
  const entries = ledgerEntries.filter(entry =>
    (!ledgerType.value || entry.event_type === ledgerType.value) &&
    [entry.id, entry.event_type, entry.hash, entry.sequence_no, entry.payload?.correlation_id, entry.payload?.approval_id]
      .some(value => String(value ?? '').toLowerCase().includes(query)));
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(entries.length / pageSize));
  ledgerPageIndex = Math.min(Math.max(0, ledgerPageIndex), pages - 1);
  ledgerPrev.disabled = ledgerPageIndex === 0;
  ledgerNext.disabled = ledgerPageIndex >= pages - 1;
  ledgerPage.textContent = entries.length ? `${ledgerPageIndex + 1} / ${pages} · ${entries.length} حدث` : 'لا توجد أحداث مطابقة.';
  ledgerList.replaceChildren(...entries.slice(ledgerPageIndex * pageSize, (ledgerPageIndex + 1) * pageSize).map(entry => {
    const row = item(`#${entry.sequence_no} · ${entry.event_type}`,
      new Date(entry.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' }));
    const details = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = 'تفاصيل الدليل';
    details.append(title);
    const fields = document.createElement('dl');
    for (const [key, value] of Object.entries({
      'معرّف الحدث': entry.id,
      'بصمة الحدث': entry.hash,
      'البصمة السابقة': entry.previous_hash,
      'خوارزمية السلسلة': entry.hash_profile,
      'معرّف الربط': entry.payload?.correlation_id,
      'طلب المراجعة': entry.payload?.approval_id,
      'تقييم المخاطر': entry.payload?.risk_level,
      'معرّف القاعدة': entry.payload?.rule,
      'المزوّد': entry.payload?.provider,
      'النموذج': entry.payload?.model,
      'الكمون بالمللي ثانية': entry.payload?.latency_ms,
      'نتيجة التحقق من المخطط': entry.payload?.schema,
      'القرار': entry.payload?.decision,
      'السياسة': entry.payload?.policy,
    })) {
      if (typeof value !== 'string' && typeof value !== 'number') continue;
      const label = document.createElement('dt');
      const field = document.createElement('dd');
      label.textContent = key;
      field.textContent = String(value);
      field.dir = 'auto';
      fields.append(label, field);
    }
    details.append(fields);
    row.append(details);
    return row;
  }));
}
function resetLedgerPage() { ledgerPageIndex = 0; refreshLedgerPage(); }
function filterLedger(reference: string) {
  if (!ledgerSearch || !ledgerType) return;
  ledgerSearch.value = reference;
  ledgerType.value = '';
  resetLedgerPage();
}
ledgerClear.addEventListener('click', () => {
  filterLedger('');
  ledgerSearch?.focus();
});
ledgerSearch?.addEventListener('input', resetLedgerPage);
ledgerType?.addEventListener('change', resetLedgerPage);
ledgerPrev?.addEventListener('click', () => { ledgerPageIndex--; refreshLedgerPage(); });
ledgerNext?.addEventListener('click', () => { ledgerPageIndex++; refreshLedgerPage(); });

consentCheck?.addEventListener('change', () => { consentAccept.disabled = !consentCheck.checked; });
consentAccept?.addEventListener('click', async () => {
  consentAccept.disabled = true;
  setStatus('جارٍ إنشاء مساحة التجربة…');
  try {
    await post('consent', { version: latest?.consent.version ?? 'trial-consent-v1' });
    await load();
  } catch (error) {
    setStatus((error as Error).message);
    consentAccept.disabled = false;
  }
});

onWrite('[data-asset-form]', assetResult, async form => {
  const data = new FormData(form);
  const result = await post<{ blocked: boolean; check: { reason: string } }>('assets', {
    name: data.get('name'), purpose: data.get('purpose'),
  });
  setResult(assetResult, result.blocked ? `حجب Firewall: ${result.check.reason}` : 'أُضيف الأصل وسُجّل في Ledger.');
  if (!result.blocked) form.reset();
  await load();
});

const likelihoodSelect = root.querySelector<HTMLSelectElement>('#assess-likelihood')!;
const impactSelect = root.querySelector<HTMLSelectElement>('#assess-impact')!;
const riskChoices = root.querySelectorAll<HTMLButtonElement>('[data-risk-choice]');
function updateRiskChoice() {
  const selected = `${likelihoodSelect.value}-${impactSelect.value}`;
  for (const button of riskChoices) button.setAttribute('aria-pressed', String(button.dataset.riskChoice === selected));
}
for (const button of riskChoices) {
  button.addEventListener('click', () => {
    const [likelihood, impact] = button.dataset.riskChoice!.split('-');
    likelihoodSelect.value = likelihood;
    impactSelect.value = impact;
    updateRiskChoice();
  });
}
likelihoodSelect.addEventListener('change', updateRiskChoice);
impactSelect.addEventListener('change', updateRiskChoice);

onWrite('[data-assess-form]', assessResult, async form => {
  const data = new FormData(form);
  await post('assessments', {
    asset_id: data.get('asset_id'), likelihood: Number(data.get('likelihood')), impact: Number(data.get('impact')),
  });
  setResult(assessResult, 'حُفظ التقييم.');
  await load();
});

const checkScenario = root.querySelector<HTMLSelectElement>('[data-check-scenario]');
checkScenario?.addEventListener('change', () => {
  const input = root.querySelector<HTMLTextAreaElement>('#check-text');
  if (input && checkScenario.value) input.value = checkScenario.value;
});

onWrite('[data-check-form]', checkResult, async form => {
  const comparison = root.querySelector<HTMLElement>('[data-firewall-redaction]')!;
  const redacted = root.querySelector<HTMLElement>('[data-firewall-redacted-text]')!;
  const evidence = root.querySelector<HTMLDetailsElement>('[data-firewall-evidence]')!;
  comparison.hidden = evidence.hidden = true;
  const data = new FormData(form);
  const result = await post<{
    check: { action: string; reason: string; rule_id: string; rule_version: string };
    redacted_text: string | null;
    evidence_hash: string;
  }>('firewall-checks', { text: data.get('text') });
  setResult(checkResult, `${result.check.action} · ${result.check.reason}`);
  evidence.querySelector('[data-firewall-policy]')!.textContent = `القاعدة: ${result.check.rule_id} · النسخة ${result.check.rule_version}`;
  evidence.querySelector('[data-firewall-hash]')!.textContent = result.evidence_hash;
  evidence.hidden = false;
  comparison.hidden = result.redacted_text === null;
  const sanitizedText = result.redacted_text ?? '';
  const marker = '[بيانات منقحة]';
  const fragments = sanitizedText.split(marker);
  redacted.replaceChildren();
  for (const [index, fragment] of fragments.entries()) {
    if (index > 0) {
      const highlight = document.createElement('mark');
      highlight.textContent = marker;
      redacted.append(highlight);
    }
    redacted.append(fragment);
  }
  await load();
});

const approvalResult = root.querySelector<HTMLElement>('[data-approval-result]')!;
onWrite('[data-approval-form]', approvalResult, async form => {
  const data = new FormData(form);
  await post('approvals', {
    title: data.get('title'), asset_id: data.get('asset_id') || null, assessment_id: data.get('assessment_id') || null,
  });
  form.reset();
  setResult(approvalResult, 'أُرسل الطلب للمراجعة.');
  await load();
});

root.querySelector<HTMLButtonElement>('[data-verify-chain]')?.addEventListener('click', () => {
  void (async () => {
    try {
      const result = await call<any>('ledger/verify');
      setResult(chainResult, `${result.state} · ${result.reason}${result.head ? ` · ${result.head.slice(0, 16)}…` : ''}`);
    } catch (error) { setResult(chainResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLButtonElement>('[data-export-report]')?.addEventListener('click', () => {
  void (async () => {
    try {
      const result = await call<{ report: any; digest: string }>('report');
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'brightai-trial-report.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setResult(chainResult, `نُزّل التقرير · ${result.digest.slice(0, 16)}…`);
    } catch (error) { setResult(chainResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLButtonElement>('[data-revoke-sessions]')?.addEventListener('click', () => {
  void (async () => {
    try {
      const result = await post<{ revoked: number }>('sessions/revoke-all', {});
      setResult(sessionResult, `أُلغيت ${result.revoked} جلسة. جارٍ الخروج…`);
      notifyWorkspaceSignOut();
      location.assign(root.dataset.signIn ?? '/auth/trial/');
    } catch (error) { setResult(sessionResult, (error as Error).message); }
  })();
});

const chatFeedback = root.querySelector<HTMLElement>('[data-secure-chat-result]')!;
const chatDecision = root.querySelector<HTMLElement>('[data-secure-chat-decision]')!;
const chatEvidence = root.querySelector<HTMLDetailsElement>('[data-secure-chat-evidence]')!;
const chatReference = root.querySelector<HTMLElement>('[data-chat-correlation]')!;
const chatActions = root.querySelector<HTMLElement>('[data-chat-actions]')!;
const chatActionStatus = root.querySelector<HTMLElement>('[data-chat-action-status]')!;
const copyChat = root.querySelector<HTMLButtonElement>('[data-chat-copy]')!;
copyChat.hidden = !navigator.clipboard?.writeText;
copyChat.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(chatFeedback.textContent ?? '');
    setResult(chatActionStatus, 'نُسخ الرد.');
  } catch {
    setResult(chatActionStatus, 'تعذر نسخ الرد.');
  }
});
root.querySelector('[data-chat-ledger]')!.addEventListener('click', event => {
  if (event instanceof MouseEvent && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
  filterLedger(chatReference.textContent ?? '');
});

onWrite('[data-secure-chat-form]', chatFeedback, async form => {
  const data = new FormData(form);
  chatEvidence.hidden = chatActions.hidden = true;
  setResult(chatDecision, '');
  setResult(chatActionStatus, '');
  try {
    const result = await post<{
      decision: string; mode: string; reply: string; evidence_hash: string; correlation_id: string;
    }>('secure-chat', { text: data.get('text'), mode: 'live', assessment_id: data.get('assessment_id') });
    const source = result.mode === 'OLLAMA' ? 'Ollama' : 'قرار الحوكمة';
    setResult(chatDecision, `${source} · ${result.decision}`);
    chatReference.textContent = result.correlation_id;
    chatEvidence.querySelector('[data-chat-hash]')!.textContent = result.evidence_hash;
    setResult(chatFeedback, result.reply);
    await load();
    chatEvidence.hidden = chatActions.hidden = false;
    copyChat.disabled = result.mode !== 'OLLAMA' || result.decision === 'BLOCK';
  } catch (error) {
    // The server can record preflight even when inference fails.
    await load();
    throw error;
  }
});

document.addEventListener('workspace-session-ended', () => {
  if (!configured) return;
  if (accessBadge) accessBadge.hidden = false;
  roleBadge.hidden = true;
  content.hidden = true;
  consentCard.hidden = true;
  retryLoad.hidden = true;
  setStatus('انتهت جلسة الدخول.');
});
if (auth) void load();
