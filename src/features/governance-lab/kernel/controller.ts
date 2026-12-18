import { renderGenerativeUI, renderRichResponse, type RichOutput } from '../../../scripts/ai-response-renderer';

type WorkflowSummary = {
  id: string;
  kind: string;
  state: string;
  terminal: boolean;
  created_at?: string | null;
  updated_at?: string | null;
  steps?: number;
  links?: {
    assessment_ids?: string[];
    approval_ids?: string[];
    check_ids?: string[];
    inference_ids?: string[];
    correlation_ids?: string[];
  };
};

type WorkflowStep = {
  state?: string | null;
  from?: string | null;
  step?: string | null;
  product?: string | null;
  reason_code?: string | null;
  sequence_no?: number | null;
  hash?: string | null;
  created_at?: string | null;
};

type WorkflowDetail = {
  workflow: WorkflowSummary & { steps?: WorkflowStep[] };
  approvals?: unknown[];
  assessments?: unknown[];
};

type SummaryResult = {
  summary: string;
  authority: 'ADVISORY_ONLY';
  workflow_id: string;
  workflow_state: string;
  workflow_kind: string;
  workflow_revision: string;
  cached: boolean;
  inference_id: string;
  model: string;
  evidence_hash: string;
  intelligence?: {
    rich_output?: RichOutput;
    inference?: { provider?: string; model?: string };
    evidence?: { ledger_reference?: string };
  };
  generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi;
};

type Services = {
  call: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: object, signal?: AbortSignal) => Promise<T>;
  openEvidence: (reference: string) => void;
  refresh?: () => Promise<void> | void;
};

const kindLabels: Record<string, string> = {
  'governed-chat': 'محادثة محكومة',
  'firewall-risk-review': 'فحص جدار ومخاطر',
  'risk-approval': 'مراجعة مخاطر وموافقة',
  'ledger-investigation': 'تحقيق في دليل',
};

const stateLabels: Record<string, string> = {
  CREATED: 'منشأ',
  VALIDATING: 'قيد التحقق',
  INSPECTING: 'قيد الفحص',
  ASSESSING_RISK: 'تقييم المخاطر',
  WAITING_FOR_APPROVAL: 'بانتظار المراجعة',
  AUTHORIZED: 'مصرّح',
  INFERENCING: 'قيد الاستدلال',
  VALIDATING_OUTPUT: 'التحقق من المخرج',
  RECORDING_EVIDENCE: 'تسجيل الدليل',
  COMPLETED: 'مكتمل',
  BLOCKED: 'محجوب',
  REJECTED: 'مرفوض',
  EXPIRED: 'منتهي',
  FAILED: 'فشل',
  CANCELLED: 'ملغى',
};

const productLabels: Record<string, string> = {
  firewall: 'Firewall',
  'risk-engine': 'Risk Engine',
  'human-gate': 'Human Gate',
  ledger: 'Ledger',
  'secure-chat': 'Secure Chat',
  kernel: 'Kernel',
  inference: 'Inference',
};

const blockedCodes = new Set(['PROCESSING_ENVELOPE_NOT_APPROVED', 'FORBIDDEN', 'TRIAL_READ_ONLY']);
const unavailableCodes = new Set([
  'NO_APPROVED_MODEL', 'PROVIDER_NOT_CONFIGURED', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT',
  'PROVIDER_REJECTED', 'GROQ_RATE_LIMIT', 'GROQ_CIRCUIT_OPEN', 'BUDGET_CAP_REACHED',
  'INFERENCE_QUOTA_EXCEEDED', 'PROCESSING_ENVELOPE_NOT_APPROVED',
]);

const kindText = (kind: unknown) => kindLabels[String(kind)] ?? String(kind ?? 'غير محدد');
const stateText = (state: unknown) => stateLabels[String(state)] ?? String(state ?? 'غير محدد');
const productText = (product: unknown) => productLabels[String(product)] ?? String(product ?? '—');

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-SA', {
    timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short',
  }).format(date);
}

function errorCode(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
}

function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return 'انتهت مهلة طلب التحليل. لم يُعرض نجاح؛ أعد المحاولة عند الحاجة.';
  }
  if (error instanceof TypeError) return 'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.';
  if (error instanceof Error && error.message.trim()) return error.message;
  return 'تعذر إكمال التحليل الاستشاري. أعد المحاولة.';
}

export function mountKernel(root: HTMLElement, services: Services) {
  const refreshButton = root.querySelector<HTMLButtonElement>('[data-workflow-refresh]')!;
  const listState = root.querySelector<HTMLElement>('[data-workflow-list-state]')!;
  const list = root.querySelector<HTMLElement>('[data-workflow-list]')!;
  const detailPanel = root.querySelector<HTMLElement>('[data-workflow-detail]')!;
  const heading = root.querySelector<HTMLElement>('[data-workflow-heading]')!;
  const meta = root.querySelector<HTMLElement>('[data-workflow-meta]')!;
  const facts = root.querySelector<HTMLElement>('[data-workflow-facts]')!;
  const stepsHost = root.querySelector<HTMLElement>('[data-workflow-steps]')!;
  const summaryButton = root.querySelector<HTMLButtonElement>('[data-workflow-summary]')!;
  const writableHint = root.querySelector<HTMLElement>('[data-workflow-writable]')!;
  const summaryState = root.querySelector<HTMLElement>('[data-workflow-summary-state]')!;
  const summaryResult = root.querySelector<HTMLElement>('[data-workflow-summary-result]')!;

  let workflows: WorkflowSummary[] = [];
  let selectedId: string | null = null;
  let detail: WorkflowDetail | null = null;
  let writable = false;
  let loadingList = false;
  let loadingDetail = false;
  let busy = false;
  let detailRequest = 0;
  let summaryRequest = 0;

  function setListState(state: string, text: string) {
    listState.dataset.state = state;
    listState.textContent = text;
  }

  function setSummaryState(state: string, text: string) {
    summaryState.dataset.state = state;
    summaryState.textContent = text;
  }

  function setFact(label: string, value: string, ltr = false) {
    const row = node('div');
    const term = node('dt', '', label);
    const description = node('dd', '', value);
    if (ltr) description.dir = 'ltr';
    row.append(term, description);
    facts.append(row);
  }

  function currentSummary(): WorkflowSummary | null {
    return workflows.find(item => item.id === selectedId) ?? null;
  }

  function syncControls() {
    refreshButton.disabled = loadingList || busy;
    summaryButton.disabled = !writable || !selectedId || !detail || loadingDetail || busy;
    root.setAttribute('aria-busy', String(loadingList || loadingDetail || busy));
    for (const button of list.querySelectorAll<HTMLButtonElement>('button[data-workflow-id]')) {
      button.disabled = busy || loadingList;
    }
    writableHint.textContent = writable ? 'المساحة قابلة للكتابة: التحليل متاح عند الطلب.' : 'المساحة للقراءة فقط: التحليل غير متاح.';
  }

  function syncSelection() {
    for (const button of list.querySelectorAll<HTMLButtonElement>('button[data-workflow-id]')) {
      button.setAttribute('aria-pressed', String(button.dataset.workflowId === selectedId));
    }
  }

  function renderList() {
    list.replaceChildren();
    for (const workflow of workflows) {
      const item = node('li');
      const button = node('button');
      button.type = 'button';
      button.dataset.workflowId = workflow.id;
      button.setAttribute('aria-pressed', String(workflow.id === selectedId));
      const top = node('span', 'workflow-item-head');
      top.append(node('strong', '', kindText(workflow.kind)));
      const chip = node('span', 'workflow-state-chip', String(workflow.state ?? 'UNKNOWN'));
      chip.title = stateText(workflow.state);
      top.append(chip);
      const stepCount = typeof workflow.steps === 'number' ? workflow.steps : (workflow.links ? 0 : 0);
      const detailsText = [
        `${stepCount} خطوة`,
        workflow.terminal ? 'منتهٍ' : 'غير منتهٍ',
        formatDate(workflow.updated_at),
      ].join(' · ');
      button.append(top, node('span', 'workflow-item-meta', detailsText));
      button.addEventListener('click', () => void selectWorkflow(workflow.id, true));
      item.append(button);
      list.append(item);
    }
    syncSelection();
  }

  function renderDetail() {
    detailPanel.hidden = !selectedId;
    facts.replaceChildren();
    stepsHost.replaceChildren();
    if (!selectedId) {
      heading.textContent = 'تفاصيل مسار العمل';
      meta.textContent = 'اختر مسار عمل من القائمة.';
      return;
    }
    const summary = currentSummary();
    const workflow = detail?.workflow ?? summary;
    if (!workflow) {
      heading.textContent = 'تفاصيل مسار العمل';
      meta.textContent = 'مسار العمل غير متاح في القائمة الحالية.';
      return;
    }
    heading.textContent = `${kindText(workflow.kind)} · ${stateText(workflow.state)}`;
    const workflowIdNode = node('code', '', workflow.id);
    meta.replaceChildren(document.createTextNode('المعرّف: '), workflowIdNode);
    setFact('الحالة الحتمية', `${stateText(workflow.state)} (${workflow.state ?? '—'})`);
    setFact('نوع مسار العمل', `${kindText(workflow.kind)} (${workflow.kind ?? '—'})`);
    setFact('منتهٍ', workflow.terminal ? 'نعم' : 'لا');
    setFact('عدد الخطوات', String(detail?.workflow?.steps?.length ?? workflow.steps ?? '—'));
    if (detail) {
      setFact('تقييمات مرتبطة', String(detail.assessments?.length ?? 0));
      setFact('طلبات مراجعة مرتبطة', String(detail.approvals?.length ?? 0));
    }
    setFact('آخر تحديث', formatDate(workflow.updated_at));

    if (detail?.workflow?.steps?.length) {
      stepsHost.append(node('h4', '', 'الانتقالات المسجلة'));
      const ordered = node('ol', 'workflow-step-list');
      for (const step of detail.workflow.steps) {
        const item = node('li');
        const parts = [
          `${step.from ?? '—'} → ${step.state ?? '—'}`,
          step.product ? productText(step.product) : null,
          step.step ?? null,
          step.reason_code ? `السبب: ${step.reason_code}` : null,
        ].filter(Boolean);
        item.append(node('span', '', parts.join(' · ')));
        if (step.created_at) item.append(document.createTextNode(` · ${formatDate(step.created_at)}`));
        if (step.hash) {
          item.append(document.createTextNode(' · '));
          item.append(node('code', '', step.hash.slice(0, 16) + '…'));
        }
        ordered.append(item);
      }
      stepsHost.append(ordered);
    } else if (loadingDetail) {
      stepsHost.append(node('p', 'workflow-meta', 'جارٍ تحميل الانتقالات المسجلة…'));
    } else {
      stepsHost.append(node('p', 'workflow-meta', 'لا توجد انتقالات مسجلة لهذا المسار بعد.'));
    }
  }

  function clearSummaryOutput() {
    summaryRequest += 1;
    summaryResult.replaceChildren();
    summaryResult.dataset.state = 'idle';
  }

  async function selectWorkflow(id: string, focusHeading = false) {
    if (busy) return;
    if (selectedId !== id) {
      selectedId = id;
      detail = null;
      clearSummaryOutput();
      setSummaryState(writable ? 'idle' : 'blocked', writable
        ? 'جارٍ تحميل تفاصيل مسار العمل…'
        : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
    }
    const request = ++detailRequest;
    loadingDetail = true;
    renderDetail();
    syncSelection();
    syncControls();
    try {
      const data = await services.call<WorkflowDetail>(`workflows/${id}`);
      if (request !== detailRequest || selectedId !== id) return;
      detail = data;
      loadingDetail = false;
      renderDetail();
      if (focusHeading) heading.focus?.();
      if (summaryState.dataset.state === 'loading') {
        setSummaryState(writable ? 'idle' : 'blocked', writable
          ? 'جاهز لطلب التحليل الاستشاري عند الحاجة.'
          : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
      } else if (summaryState.dataset.state === 'idle' || summaryState.dataset.state === 'blocked') {
        setSummaryState(writable ? 'idle' : 'blocked', writable
          ? 'جاهز لطلب التحليل الاستشاري عند الحاجة.'
          : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
      }
    } catch (error) {
      if (request !== detailRequest || selectedId !== id) return;
      detail = null;
      loadingDetail = false;
      renderDetail();
      const code = errorCode(error);
      setSummaryState(blockedCodes.has(code) ? 'blocked' : code && unavailableCodes.has(code) ? 'unavailable' : 'error', errorMessage(error));
    } finally {
      if (request === detailRequest) {
        loadingDetail = false;
        syncControls();
      }
    }
  }

  async function loadWorkflows() {
    if (loadingList || busy) return;
    loadingList = true;
    syncControls();
    setListState('loading', 'جارٍ تحميل مسارات العمل…');
    try {
      const data = await services.call<{ workflows?: WorkflowSummary[] }>('workflows');
      workflows = Array.isArray(data?.workflows) ? data.workflows : [];
      if (!workflows.length) {
        selectedId = null;
        detail = null;
        clearSummaryOutput();
        renderList();
        renderDetail();
        setListState('ready', 'لا توجد مسارات عمل مسجلة بعد. أنشئ مسار عمل من العمليات المتاحة ثم أعد التحديث.');
        setSummaryState(writable ? 'idle' : 'blocked', writable
          ? 'لا يوجد مسار عمل محدد للتحليل.'
          : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
        return;
      }
      renderList();
      setListState('ready', `${workflows.length} مسار عمل مسجل في هذه المساحة.`);
      const next = selectedId && workflows.some(item => item.id === selectedId) ? selectedId : workflows[0].id;
      detail = null;
      clearSummaryOutput();
      setSummaryState(writable ? 'idle' : 'blocked', writable
        ? 'جارٍ تحميل تفاصيل مسار العمل…'
        : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
      await selectWorkflow(next, false);
    } catch (error) {
      workflows = [];
      selectedId = null;
      detail = null;
      clearSummaryOutput();
      renderList();
      renderDetail();
      const code = errorCode(error);
      setListState(blockedCodes.has(code) ? 'blocked' : 'error', errorMessage(error));
      setSummaryState(blockedCodes.has(code) ? 'blocked' : 'error', errorMessage(error));
    } finally {
      loadingList = false;
      syncControls();
    }
  }

  function renderSuccess(result: SummaryResult) {
    summaryResult.replaceChildren();
    summaryResult.dataset.state = 'success';
    if (result.generative_ui) {
      renderGenerativeUI(summaryResult, result.generative_ui);
    } else if (result.intelligence?.rich_output) {
      renderRichResponse(summaryResult, result.intelligence.rich_output);
    } else {
      summaryResult.append(node('p', '', result.summary));
    }
    const evidence = node('button', 'workflow-evidence-link', 'عرض دليل التحليل في Ledger');
    evidence.type = 'button';
    evidence.addEventListener('click', () => services.openEvidence(result.evidence_hash));
    summaryResult.append(evidence);

    const resultMeta = node('dl', 'workflow-result-meta');
    const addMeta = (label: string, value: string, ltr = false) => {
      const row = node('div');
      const dt = node('dt', '', label);
      const dd = node('dd', '', value);
      if (ltr) dd.dir = 'ltr';
      row.append(dt, dd);
      resultMeta.append(row);
    };
    addMeta('النموذج', result.model, true);
    addMeta('مرجع الاستدلال', result.inference_id, true);
    addMeta('بصمة الدليل', result.evidence_hash, true);
    addMeta('حالة النتيجة', result.cached ? 'نتيجة محفوظة لنفس مراجعة المسار' : 'نتيجة جديدة لهذه المراجعة');
    summaryResult.append(resultMeta);
    setSummaryState('success', result.cached
      ? 'استُرجعت نتيجة محفوظة لنفس مراجعة مسار العمل دون استدعاء جديد.'
      : 'استُلم تحليل استشاري موثّق من النموذج. الحالة والقرارات والأدلة الحتمية لم تتغير.');
  }

  async function requestSummary() {
    if (!selectedId || !writable || !detail || busy || loadingDetail) return;
    const id = selectedId;
    const request = ++summaryRequest;
    busy = true;
    summaryResult.replaceChildren();
    summaryResult.dataset.state = 'loading';
    setSummaryState('loading', 'جارٍ تحليل مسار العمل بالذكاء الاصطناعي…');
    syncControls();
    try {
      const result = await services.post<SummaryResult>(`workflows/${id}/summary`, {}, AbortSignal.timeout(90_000));
      if (request !== summaryRequest || selectedId !== id) return;
      renderSuccess(result);
      void Promise.resolve(services.refresh?.()).catch(() => {});
    } catch (error) {
      if (request !== summaryRequest || selectedId !== id) return;
      const code = errorCode(error);
      summaryResult.replaceChildren();
      summaryResult.dataset.state = blockedCodes.has(code) ? 'blocked' : unavailableCodes.has(code) ? 'unavailable' : 'error';
      setSummaryState(summaryResult.dataset.state, errorMessage(error));
      if (code === 'TRIAL_READ_ONLY') {
        writable = false;
      }
    } finally {
      if (request === summaryRequest) {
        busy = false;
        syncControls();
      }
    }
  }

  refreshButton.addEventListener('click', () => void loadWorkflows());
  summaryButton.addEventListener('click', () => void requestSummary());

  function setWritable(value: boolean) {
    writable = value === true;
    const state = summaryState.dataset.state;
    if (!writable && ['idle', 'loading'].includes(state ?? '')) {
      setSummaryState('blocked', 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
    } else if (writable && state === 'blocked' && !busy) {
      setSummaryState('idle', detail ? 'جاهز لطلب التحليل الاستشاري عند الحاجة.' : 'اختر مسار عمل ثم اطلب التحليل عند الحاجة.');
    }
    syncControls();
  }

  renderDetail();
  syncControls();
  void loadWorkflows();

  return { setWritable, reload: loadWorkflows };
}
