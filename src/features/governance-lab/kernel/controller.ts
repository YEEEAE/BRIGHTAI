import { bindAnalyticalNavigation, canRetryRead, captureRecoveryFocus, captureResourceView, LabRequestError } from '../shared/interaction';
import { loadSelection, saveSelection } from '../shared/selection-store';
import { revealAigasSurface } from '../../../scripts/aigas-motion';
import { renderGenerativeUI, renderRichResponse, type GenerativeUi, type RichOutput } from '../../../scripts/ai-response-renderer';
import { ledgerEventLabel } from '../ledger/event-labels';
import {
  assessmentLink, firewallCheckLink, humanGateApprovalLink, ledgerEventLink,
  hasContextParam, payloadResourceLinks, productWorkspaceLink, readContextParam, type ProductSlug,
} from '../shared/contextual-navigation';
import {
  AI_ACTIONS, activityCategory, approvalStatusCounts, approvalStatusText, blockedCodes,
  errorCode, errorMessage, errorStatus, firewallActionLabels, formatDate, isProductEnabled,
  kindText, productArabicText, productText, riskExposure, riskLevelCounts, riskText,
  shortHash, stateText, unavailableCodes, workflowStateCounts,
  type ActivityCategory, type KernelApproval, type KernelAssessment, type KernelCheck,
  type KernelLedgerEntry, type KernelSummary, type KernelVerify, type KernelWorkspaceData,
  type MetricView, type WorkflowDetail, type WorkflowSummary,
} from './model';
import { renderDistribution, renderWorkflowFlow } from './visuals';

type TimelineSelection = {
  source: 'workflow' | 'activity';
  created_by?: string | null;
  id: string;
  sequence_no: number;
  event_type: string;
  hash?: string | null;
  created_at: string;
  payload?: Record<string, unknown>;
  product?: string | null;
  state?: string | null;
};

const PRODUCT_SLUGS: readonly ProductSlug[] = ['kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];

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
  generative_ui?: GenerativeUi;
};

type CapabilityResult = {
  capability_id?: string;
  mode?: string;
  authority?: string;
  inference_id?: string;
  model?: string;
  evidence_hash?: string;
  workflow_id?: string;
  intelligence?: { rich_output?: RichOutput };
  generative_ui?: GenerativeUi;
  deterministic?: Record<string, unknown>;
  [key: string]: unknown;
};

type Services = {
  call: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: object, signal?: AbortSignal) => Promise<T>;
  openEvidence: (reference: string) => void;
  refresh?: () => Promise<void> | void;
};

const TEXT_FIELDS = ['summary', 'explanation', 'finding', 'recommendation', 'assessment', 'interpretation', 'answer', 'analysis'];

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function factRow(host: HTMLElement, label: string, value: string, ltr = false) {
  const row = node('div');
  const term = node('dt', '', label);
  const description = node('dd', '', value);
  if (ltr) description.dir = 'ltr';
  row.append(term, description);
  host.append(row);
}

function safeText(value: unknown, fallback = '—') {
  return typeof value === 'string' && value.trim() ? value : fallback;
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

  // G-D02 operational experience hooks (optional, present on /app/lab/kernel/).
  const filterInput = root.querySelector<HTMLInputElement>('[data-workflow-filter]');
  const visualFigure = root.querySelector<HTMLElement>('[data-workflow-visual]');
  const opsStatus = root.querySelector<HTMLElement>('[data-ops-status]');
  const opsRefresh = root.querySelector<HTMLButtonElement>('[data-ops-refresh]');
  const opsVerify = root.querySelector<HTMLButtonElement>('[data-ops-verify]');
  const opsExport = root.querySelector<HTMLButtonElement>('[data-ops-export]');
  const activitySection = root.querySelector<HTMLElement>('[data-ops-activity-list]');
  if (activitySection) bindAnalyticalNavigation(activitySection, '[data-timeline-event]', 'both');
  const stageList = root.querySelector<HTMLElement>('[data-workflow-stages]');
  if (stageList) bindAnalyticalNavigation(stageList, '[data-flow-step]', 'both');
  const activityState = root.querySelector<HTMLElement>('[data-ops-activity-state]');
  const pendingHost = root.querySelector<HTMLElement>('[data-ops-pending-list]');
  const pendingState = root.querySelector<HTMLElement>('[data-ops-pending-state]');
  const checksBody = root.querySelector<HTMLElement>('[data-ops-checks-list]');
  const checksRetry = root.querySelector<HTMLButtonElement>('[data-ops-checks-retry]');
  let checksRetryAt = 0;
  const checksStateNode = root.querySelector<HTMLElement>('[data-ops-checks-state]');
  const inspector = root.querySelector<HTMLElement>('[data-kernel-inspector]');
  const inspectorEmpty = root.querySelector<HTMLElement>('[data-inspector-empty]');
  const inspectorBody = root.querySelector<HTMLElement>('[data-inspector-body]');
  const inspectorTitle = root.querySelector<HTMLElement>('[data-inspector-title]');
  const inspectorKind = root.querySelector<HTMLElement>('[data-inspector-kind]');
  const inspectorId = root.querySelector<HTMLElement>('[data-inspector-id]');
  const inspectorFacts = root.querySelector<HTMLElement>('[data-inspector-facts]');
  const inspectorTransition = root.querySelector<HTMLElement>('[data-inspector-transition]');
  const inspectorRelations = root.querySelector<HTMLElement>('[data-inspector-relations]');
  const inspectorEvidence = root.querySelector<HTMLElement>('[data-inspector-evidence]');
  if (inspectorEvidence) bindAnalyticalNavigation(inspectorEvidence, '[data-timeline-event]', 'both');
  const inspectorEvidenceState = root.querySelector<HTMLElement>('[data-inspector-evidence-state]');
  const inspectorEvent = root.querySelector<HTMLElement>('[data-inspector-event]');
  const inspectorEventFacts = root.querySelector<HTMLElement>('[data-inspector-event-facts]');
  const inspectorEventLinks = root.querySelector<HTMLElement>('[data-inspector-event-links]');
  const aiResult = root.querySelector<HTMLElement>('[data-kernel-ai-result]');
  const aiState = root.querySelector<HTMLElement>('[data-kernel-ai-state]');
  const palette = root.querySelector<HTMLDialogElement>('[data-ops-palette]');
  const paletteTrigger = root.querySelector<HTMLButtonElement>('[data-ops-palette-open]');
  const paletteClose = root.querySelector<HTMLButtonElement>('[data-ops-palette-close]');

  let workflows: WorkflowSummary[] = [];
  let workflowsLoaded = false;
  let workflowsError = '';
  let filterQuery = '';
  let requestedWorkflow = hasContextParam('workflow');
  const storedSelection = requestedWorkflow ? null : loadSelection('kernel');
  let selectedId = readContextParam('kernel', 'workflow') ?? (storedSelection?.workflowId || null);
  let pendingEvent = storedSelection?.eventId ? storedSelection : null;
  let detail: WorkflowDetail | null = null;
  let selectedStep: number | null = null;
  let selectedTimelineEvent: TimelineSelection | null = null;
  let timelineNotice = '';
  let writable = false;
  let loadingList = false;
  let loadingDetail = false;
  let detailIssue = '';
  let busy = false;
  let detailRequest = 0;
  let summaryRequest = 0;

  // Operational state fed by the lab shell and by tenant-scoped read endpoints.
  let summary: KernelSummary | null = null;
  let summaryLoaded = false;
  let approvals: KernelApproval[] | null = null;
  let ledger: KernelLedgerEntry[] | null = null;
  let assessments: KernelAssessment[] | null = null;
  let checks: KernelCheck[] | null = null;
  let checksStatus: 'loading' | 'ready' | 'restricted' | 'error' = 'loading';
  let checksMessage = '';
  let verify: KernelVerify | null = null;
  let verifyState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  let verifyMessage = '';
  let verifiedAt: string | null = null;
  const storedFilter = storedSelection?.filter;
  let activityFilter: ActivityCategory = storedFilter === 'security' || storedFilter === 'approval'
    || storedFilter === 'evidence' || storedFilter === 'workflow' ? storedFilter : 'ALL';

  function persistContext() {
    if (pendingEvent) return;
    saveSelection('kernel', {
      workflowId: selectedId ?? '',
      eventId: selectedTimelineEvent?.id ?? '',
      source: selectedTimelineEvent?.source ?? 'activity',
      filter: activityFilter,
    });
  }
  let loadError = '';
  let staleResources = { approvals: false, ledger: false, assessments: false };
  let resourceIssues = { approvals: '', ledger: '', assessments: '' };
  let aiBusy = false;
  let aiRequest = 0;
  let aiAbort: AbortController | null = null;
  let opsLoading = false;

  // ── Shared status helpers ───────────────────────────────────────────────
  function setOpsStatus(state: string, text: string) {
    if (!opsStatus) return;
    opsStatus.dataset.state = state;
    opsStatus.textContent = text;
  }

  function setMetric(id: string, view: MetricView) {
    const host = root.querySelector<HTMLElement>(`[data-ops-metric="${id}"]`);
    if (!host) return;
    host.dataset.state = view.state;
    host.dataset.tone = view.tone;
    const value = host.querySelector<HTMLElement>('[data-metric-value]');
    const note = host.querySelector<HTMLElement>('[data-metric-note]');
    if (value) value.textContent = view.value;
    if (note) note.textContent = view.note;
  }

  function statusLabel(status: number, code: string) {
    if (status === 403 || blockedCodes.has(code)) return 'blocked';
    if (status === 401) return 'auth';
    return 'error';
  }

  // ── Existing workflow explorer behavior (kept contract-compatible) ───────
  function setListState(state: string, text: string) {
    listState.dataset.state = state;
    listState.textContent = text;
  }

  function setSummaryState(state: string, text: string) {
    summaryState.dataset.state = state;
    summaryState.textContent = text;
  }

  function currentSummary() {
    return workflows.find(item => item.id === selectedId) ?? null;
  }

  function syncControls() {
    refreshButton.disabled = loadingList || busy;
    summaryButton.disabled = !writable || !selectedId || !detail || loadingDetail || busy;
    if (opsRefresh) opsRefresh.disabled = loadingList || opsLoading || busy;
    if (opsVerify) opsVerify.disabled = loadingList || busy;
    if (opsExport) opsExport.disabled = !writable || busy;
    (root.querySelector<HTMLElement>('[data-kernel-ops]') ?? root).setAttribute('aria-busy', String(loadingList || loadingDetail || busy));
    for (const button of list.querySelectorAll<HTMLButtonElement>('button[data-workflow-id]')) {
      button.disabled = busy || loadingList;
    }
    writableHint.textContent = writable ? 'المساحة قابلة للكتابة: التحليل متاح عند الطلب.' : 'المساحة للقراءة فقط: التحليل غير متاح.';
    syncAiButtons();
  }

  function syncSelection() {
    for (const button of list.querySelectorAll<HTMLButtonElement>('button[data-workflow-id]')) {
      button.setAttribute('aria-pressed', String(button.dataset.workflowId === selectedId));
    }
  }

  function filteredWorkflows() {
    const query = filterQuery.trim().toLowerCase();
    if (!query) return workflows;
    return workflows.filter(workflow => [
      workflow.id, workflow.kind, kindText(workflow.kind), workflow.state, stateText(workflow.state),
      workflow.terminal ? 'منتهٍ' : 'غير منتهٍ',
    ].join(' ').toLowerCase().includes(query));
  }

  function syncFilterState() {
    if (!filterInput) return;
    if (!workflowsLoaded && loadingList) return;
    if (requestedWorkflow && !selectedId && !workflowsError) {
      setListState('empty', 'مسار العمل المحدد في الرابط غير متاح ضمن هذه المساحة.');
      return;
    }
    const query = filterQuery.trim();
    if (!workflows.length) return;
    const visible = filteredWorkflows().length;
    if (query) {
      setListState(visible ? 'ready' : 'empty', visible
        ? `${visible} من ${workflows.length} مسار عمل مطابق للتصفية المحلية.`
        : `لا مسار عمل مطابق لـ «${query}». التصفية محلية داخل المسارات المحمّلة فقط.`);
    } else {
      setListState('ready', `${workflows.length} مسار عمل مسجل في هذه المساحة.`);
    }
  }

  function renderList() {
    const restoreView = captureResourceView(list, 'data-workflow-id');
    list.replaceChildren();
    const visible = filteredWorkflows();
    for (const workflow of visible) {
      const item = node('li');
      const button = node('button', 'kops-workflow-item');
      button.type = 'button';
      button.dataset.workflowId = workflow.id;
      button.setAttribute('aria-pressed', String(workflow.id === selectedId));
      const top = node('span', 'workflow-item-head');
      top.append(node('strong', '', kindText(workflow.kind)));
      const chip = node('span', 'workflow-state-chip', String(workflow.state ?? 'UNKNOWN'));
      chip.title = stateText(workflow.state);
      top.append(chip);
      const stepCount = typeof workflow.steps === 'number' ? workflow.steps : 0;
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
    if (!visible.length && workflowsLoaded && workflows.length) {
      const item = node('li', 'kops-empty-line', 'لا مسار عمل مطابق للتصفية الحالية.');
      list.append(item);
    }
    syncSelection();
    restoreView();
  }

  function renderDetail() {
    stepsHost.dataset.state = !detail && loadingDetail ? 'loading' : detailIssue ? 'error' : 'ready';
    stepsHost.setAttribute('aria-busy', String(loadingDetail));
    detailPanel.hidden = !selectedId;
    facts.replaceChildren();
    stepsHost.replaceChildren();
    if (!selectedId) {
      heading.textContent = 'تفاصيل مسار العمل';
      meta.textContent = 'اختر مسار عمل من القائمة.';
      renderFlow();
      renderInspector();
      return;
    }
    const summaryEntry = currentSummary();
    const workflow = detail?.workflow ?? summaryEntry;
    if (!workflow) {
      heading.textContent = 'تفاصيل مسار العمل';
      meta.textContent = 'مسار العمل غير متاح في القائمة الحالية.';
      renderFlow();
      renderInspector();
      return;
    }
    heading.textContent = `${kindText(workflow.kind)} · ${stateText(workflow.state)}`;
    const workflowIdNode = node('code', '', workflow.id);
    meta.replaceChildren(document.createTextNode('المعرّف: '), workflowIdNode);
    factRow(facts, 'الحالة الحتمية', `${stateText(workflow.state)} (${workflow.state ?? '—'})`);
    factRow(facts, 'نوع مسار العمل', `${kindText(workflow.kind)} (${workflow.kind ?? '—'})`);
    factRow(facts, 'منتهٍ', workflow.terminal ? 'نعم' : 'لا');
    factRow(facts, 'عدد الخطوات', String(detail?.workflow?.steps?.length ?? workflow.steps ?? '—'));
    if (detail) {
      factRow(facts, 'تقييمات مرتبطة', String(detail.assessments?.length ?? 0));
      factRow(facts, 'طلبات مراجعة مرتبطة', String(detail.approvals?.length ?? 0));
    }
    factRow(facts, 'آخر تحديث', formatDate(workflow.updated_at));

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
    } else if (detailIssue) {
      stepsHost.append(node('p', 'workflow-meta', detailIssue));
    } else if (loadingDetail) {
      stepsHost.append(node('p', 'workflow-meta', 'جارٍ تحميل الانتقالات المسجلة…'));
    } else {
      stepsHost.append(node('p', 'workflow-meta', 'لا توجد انتقالات مسجلة لهذا المسار بعد.'));
    }
    renderFlow();
    renderInspector();
  }

  function clearSummaryOutput() {
    summaryRequest += 1;
    summaryResult.replaceChildren();
    summaryResult.dataset.state = 'idle';
  }

  function clearAiOutput() {
    aiRequest += 1;
    if (aiAbort) {
      aiAbort.abort();
      aiAbort = null;
    }
    aiBusy = false;
    if (aiResult) {
      aiResult.replaceChildren();
      aiResult.dataset.state = 'idle';
    }
    setAiState('idle', 'المساعد السياقي لا يعمل تلقائيًا. اختر إجراءً عند الحاجة.');
    syncAiButtons();
  }

  async function selectWorkflow(id: string, focusHeading = false) {
    if (busy) return;
    const selectionChanged = selectedId !== id;
    if (focusHeading && !selectionChanged && (loadingDetail || (detail && !detailIssue))) return;
    if (selectionChanged) {
      if (focusHeading || pendingEvent?.source === 'workflow') pendingEvent = null;
      requestedWorkflow = false;
      timelineNotice = '';
      selectedId = id;
      detail = null;
      selectedStep = null;
      selectedTimelineEvent = null;
      clearSummaryOutput();
      clearAiOutput();
      setSummaryState(writable ? 'idle' : 'blocked', writable
        ? 'جارٍ تحميل تفاصيل مسار العمل…'
        : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
    }
    const firstDetail = !detail;
    const request = ++detailRequest;
    detailIssue = '';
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
      persistContext();
      if (focusHeading) heading.focus({ preventScroll: true });
      if (firstDetail) revealAigasSurface(stepsHost);
      if (summaryState.dataset.state === 'loading' || summaryState.dataset.state === 'idle' || summaryState.dataset.state === 'blocked') {
        setSummaryState(writable ? 'idle' : 'blocked', writable
          ? 'جاهز لطلب التحليل الاستشاري عند الحاجة.'
          : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
      }
    } catch (error) {
      if (request !== detailRequest || selectedId !== id) return;
      if (!canRetryRead(error)) detail = null;
      detailIssue = detail ? 'تعذر تحديث تفاصيل المسار. تظهر آخر قراءة متاحة.' : errorMessage(error);
      loadingDetail = false;
      renderDetail();
      if (detail) stepsHost.prepend(node('p', 'workflow-meta', detailIssue));
      const code = errorCode(error);
      if (!detail || !summaryResult.childElementCount) setSummaryState(blockedCodes.has(code) ? 'blocked' : code && unavailableCodes.has(code) ? 'unavailable' : 'error', errorMessage(error));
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
    setListState(workflowsLoaded ? 'refreshing' : 'loading', workflowsLoaded ? 'جارٍ تحديث مسارات العمل…' : 'جارٍ تحميل مسارات العمل…');
    renderOverview();
    renderBreakdowns();
    try {
      const data = await services.call<{ workflows?: WorkflowSummary[] }>('workflows');
      workflows = Array.isArray(data?.workflows) ? data.workflows : [];
      workflowsLoaded = true;
      workflowsError = '';
      if (!workflows.length) {
        selectedId = null;
        detail = null;
        selectedStep = null;
        selectedTimelineEvent = null;
        clearSummaryOutput();
        clearAiOutput();
        renderList();
        renderDetail();
        setListState('ready', 'لا توجد مسارات عمل مسجلة بعد. أنشئ مسار عمل من العمليات المتاحة ثم أعد التحديث.');
        setSummaryState(writable ? 'idle' : 'blocked', writable
          ? 'لا يوجد مسار عمل محدد للتحليل.'
          : 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
        return;
      }
      renderList();
      syncFilterState();
      const available = selectedId && workflows.some(item => item.id === selectedId);
      if (requestedWorkflow && !available) {
        selectedId = null;
        detail = null;
        selectedStep = null;
        selectedTimelineEvent = null;
        renderDetail();
        setListState('ready', 'مسار العمل المحدد في الرابط غير متاح ضمن هذه المساحة.');
        return;
      }
      requestedWorkflow = false;
      const next = available ? selectedId! : workflows[0].id;
      await selectWorkflow(next, false);
    } catch (error) {
      if (workflowsLoaded && canRetryRead(error)) {
        setListState('error', 'تعذر التحديث. تظهر آخر قائمة مقروءة.');
        return;
      }
      workflows = [];
      workflowsLoaded = true;
      workflowsError = errorMessage(error);
      selectedId = null;
      detail = null;
      selectedStep = null;
      clearSummaryOutput();
      clearAiOutput();
      renderList();
      renderDetail();
      const code = errorCode(error);
      setListState(blockedCodes.has(code) ? 'blocked' : 'error', workflowsError);
      setSummaryState(blockedCodes.has(code) ? 'blocked' : 'error', workflowsError);
    } finally {
      loadingList = false;
      syncControls();
      renderOverview();
      renderBreakdowns();
    }
  }

  function renderSuccess(result: SummaryResult) {
    summaryResult.replaceChildren();
    summaryResult.dataset.state = 'success';
    if (result.generative_ui) {
      renderGenerativeUI(summaryResult, result.generative_ui, { reveal: true, richFallback: result.intelligence?.rich_output });
    } else if (result.intelligence?.rich_output) {
      renderRichResponse(summaryResult, result.intelligence.rich_output, { reveal: true });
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
    setSummaryState(result.cached ? 'success' : 'success', result.cached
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
      void loadOperational();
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

  // ── Workflow visualization + contextual inspector ───────────────────────
  function renderFlow() {
    if (!visualFigure) return;
    renderWorkflowFlow(visualFigure, detail, selectedStep, index => selectStep(index));
  }

  function selectStep(index: number | null) {
    if (selectedStep === index) return;
    const restore = stageList ? captureResourceView(stageList, 'data-flow-step') : null;
    selectedStep = index;
    renderFlow();
    restore?.();
    renderInspector();
  }

  function reconcileTimelineSelection() {
    if (pendingEvent) {
      const available = pendingEvent.source === 'workflow' ? detail?.workflow.evidence_events ?? (detail ? [] : null) : (resourceIssues.ledger && !staleResources.ledger) ? null : ledger;
      if (available) {
        const record = available.find(entry => entry.id === pendingEvent?.eventId);
        selectedTimelineEvent = record ? { ...record, source: pendingEvent.source } : null;
        if (!record) timelineNotice = 'الحدث المحفوظ غير متاح ضمن البيانات الحالية.';
        pendingEvent = null;
        persistContext();
      }
    }
    const selected = selectedTimelineEvent;
    if (!selected) return;
    if (selected.source === 'workflow' && loadingDetail) return;
    if (selected.source === 'activity' && staleResources.ledger) {
      timelineNotice = resourceIssues.ledger;
      return;
    }
    if (selected.source === 'activity' && resourceIssues.ledger) {
      timelineNotice = resourceIssues.ledger;
      selectedTimelineEvent = null;
      pendingEvent = { workflowId: selectedId ?? '', eventId: selected.id, source: 'activity', filter: activityFilter };
      return;
    }
    const records = selected.source === 'workflow' ? detail?.workflow.evidence_events : ledger;
    const current = records?.find(event => event.id === selected.id);
    const ledgerRecord = current && selected.source === 'workflow' ? ledger?.find(entry => entry.id === current.id) : undefined;
    selectedTimelineEvent = current ? { ...ledgerRecord, ...current, source: selected.source } : null;
    if (!current) {
      timelineNotice = (selected.source === 'activity' && resourceIssues.ledger) || (selected.source === 'workflow' && !detail
        ? 'تعذر عرض تفاصيل الحدث من بيانات المسار الحالية.'
        : 'الحدث المحدد لم يعد موجودًا ضمن البيانات الحالية.');
      if (selected.source === 'activity' ? ledger !== null && !resourceIssues.ledger : detail !== null) persistContext();
    }
  }

  function renderInspectorEvent() {
    if (!inspectorEvent || !inspectorEventFacts) return;
    reconcileTimelineSelection();
    const event = selectedTimelineEvent;
    if (event?.source === 'workflow' && loadingDetail) {
      inspectorEvent.hidden = false;
      inspectorEventFacts.replaceChildren();
      inspectorEventLinks?.replaceChildren();
      factRow(inspectorEventFacts, 'التحديد', 'جارٍ تحديث تفاصيل الحدث…');
      return;
    }
    if (!event) {
      inspectorEvent.hidden = !timelineNotice;
      inspectorEventFacts.replaceChildren();
      if (timelineNotice) factRow(inspectorEventFacts, 'التحديد', timelineNotice);
      inspectorEventLinks?.replaceChildren();
      return;
    }
    inspectorEvent.hidden = false;
    inspectorEventFacts.replaceChildren();
    factRow(inspectorEventFacts, 'نوع الحدث', `${ledgerEventLabel(event.event_type)} · ${event.event_type}`, true);
    factRow(inspectorEventFacts, 'معرّف الحدث', event.id, true);
    factRow(inspectorEventFacts, 'التسلسل', `#${event.sequence_no}`);
    factRow(inspectorEventFacts, 'الوقت', formatDate(event.created_at));
    if (event.hash) factRow(inspectorEventFacts, 'البصمة', shortHash(event.hash, 20), true);
    if (event.created_by) factRow(inspectorEventFacts, 'معرف الفاعل المسجل', event.created_by, true);
    if (event.product) factRow(inspectorEventFacts, 'المنتج', productArabicText(event.product));
    const recordedState = event.state ?? event.payload?.status ?? event.payload?.state;
    if (typeof recordedState === 'string') factRow(inspectorEventFacts, 'الحالة المسجلة', stateText(recordedState));
    if (!inspectorEventLinks) return;
    inspectorEventLinks.replaceChildren();
    const enabled = (slug: string) => (summaryLoaded ? isProductEnabled(summary, slug) : true);
    const eventHref = ledgerEventLink(event.id);
    if (eventHref) {
      if (enabled('ledger')) {
        const link = node('a', 'kops-relation__link', 'عرض الحدث في سجل الأدلة');
        link.href = eventHref;
        inspectorEventLinks.append(link);
      } else {
        inspectorEventLinks.append(node('span', 'kops-badge', 'سجل الأدلة غير مشمول'));
      }
    }
    for (const related of payloadResourceLinks(event.payload, event.event_type)) {
      const slug = related.kind === 'assessment' ? 'risk-engine'
        : related.kind === 'approval' ? 'human-gate'
          : related.kind === 'check' ? 'firewall' : 'kernel';
      if (!enabled(slug)) continue;
      const link = node('a', 'kops-relation__link', related.label);
      link.href = related.href;
      inspectorEventLinks.append(link);
    }
    if (event.source === 'activity' && activityFilter !== 'ALL' && activityCategory(event.event_type) !== activityFilter) {
      inspectorEventLinks.append(node('span', 'kops-hint', 'الحدث المحدد خارج تصفية النشاط الحالية.'));
    }
  }

  function focusTimelineButton(eventId: string) {
    root.querySelector<HTMLButtonElement>(`[data-timeline-event="${CSS.escape(eventId)}"]`)?.focus({ preventScroll: true });
  }

  function selectTimelineEvent(event: TimelineSelection, focus = true) {
    if (selectedTimelineEvent?.id === event.id && selectedTimelineEvent.source === event.source) return;
    timelineNotice = '';
    pendingEvent = null;
    selectedTimelineEvent = event;
    persistContext();
    renderActivity();
    renderInspector();
    revealAigasSurface(inspectorEvent);
    if (focus) focusTimelineButton(event.id);
  }

  function renderInspector() {
    if (!inspector) return;
    reconcileTimelineSelection();
    const key = JSON.stringify([selectedId, selectedStep, selectedTimelineEvent?.id]);
    const restore = inspector.dataset.viewContext === key
      ? captureResourceView(inspector, ['data-timeline-event', 'data-view-key', 'href']) : null;
    inspector.dataset.viewContext = key;
    try {
      renderInspectorContent();
    } finally {
      restore?.();
    }
  }

  function renderInspectorContent() {
    if (!inspector) return;
    const summaryEntry = currentSummary();
    const workflow = detail?.workflow ?? summaryEntry;
    if (!selectedId || !workflow) {
      if (selectedTimelineEvent) {
        if (inspectorEmpty) inspectorEmpty.hidden = true;
        if (inspectorBody) inspectorBody.hidden = false;
        if (inspectorKind) inspectorKind.textContent = 'حدث من الخط الزمني';
        if (inspectorTitle) inspectorTitle.textContent = 'حدث محدد من نشاط المساحة';
        if (inspectorId) inspectorId.textContent = selectedTimelineEvent.id;
        if (inspectorFacts) inspectorFacts.replaceChildren();
        if (inspectorTransition) { inspectorTransition.replaceChildren(); inspectorTransition.hidden = true; }
        if (inspectorRelations) inspectorRelations.replaceChildren();
        if (inspectorEvidence) inspectorEvidence.replaceChildren();
        if (inspectorEvidenceState) {
          inspectorEvidenceState.dataset.state = 'idle';
          inspectorEvidenceState.textContent = 'اختر مسار عمل لعرض أحداث دليله المرتبطة.';
        }
        renderInspectorEvent();
        syncAiButtons();
        return;
      }
      if (inspectorEmpty) inspectorEmpty.hidden = false;
      if (inspectorBody) inspectorBody.hidden = true;
      if (inspectorTitle) inspectorTitle.textContent = 'لم يُحدد عنصر';
      renderInspectorEvent();
      syncAiButtons();
      return;
    }
    if (inspectorEmpty) inspectorEmpty.hidden = true;
    if (inspectorBody) inspectorBody.hidden = false;
    if (inspectorKind) inspectorKind.textContent = `مسار عمل · ${kindText(workflow.kind)}`;
    if (inspectorTitle) inspectorTitle.textContent = workflow.state ? `الحالة: ${stateText(workflow.state)}` : 'مسار عمل';
    if (inspectorId) inspectorId.textContent = workflow.id;
    if (inspectorFacts) {
      inspectorFacts.replaceChildren();
      factRow(inspectorFacts, 'الحالة الحتمية', `${stateText(workflow.state)} (${workflow.state ?? '—'})`);
      factRow(inspectorFacts, 'النوع', `${kindText(workflow.kind)} · ${workflow.kind ?? '—'}`);
      factRow(inspectorFacts, 'منتهٍ', workflow.terminal ? 'نعم' : 'لا');
      factRow(inspectorFacts, 'عدد الانتقالات', String(detail?.workflow?.steps?.length ?? workflow.steps ?? '—'));
      factRow(inspectorFacts, 'آخر تحديث', formatDate(workflow.updated_at));
      if (!detail && loadingDetail) factRow(inspectorFacts, 'التفاصيل', 'جارٍ تحميل علاقات المسار…');
    }
    const steps = detail?.workflow?.steps ?? [];
    const step = selectedStep !== null ? steps[selectedStep] : null;
    if (inspectorTransition) {
      inspectorTransition.replaceChildren();
      inspectorTransition.hidden = !step;
      if (step) {
        const section = node('div', 'kops-inspector__transition');
        section.append(node('h3', 'kops-subhead', `الانتقال المحدد · ${selectedStep! + 1} من ${steps.length}`));
        const list = node('dl', 'kops-facts');
        factRow(list, 'من', stateText(step.from));
        factRow(list, 'إلى', stateText(step.state));
        factRow(list, 'المنتج', `${productArabicText(step.product)} (${productText(step.product)})`);
        factRow(list, 'الخطوة', safeText(step.step));
        if (step.reason_code) factRow(list, 'رمز السبب', stateText(step.reason_code));
        factRow(list, 'الوقت', formatDate(step.created_at));
        if (step.hash) factRow(list, 'بصمة الانتقال', shortHash(step.hash, 20), true);
        section.append(list);
        const ledgerEnabled = summaryLoaded ? isProductEnabled(summary, 'ledger') : true;
        const stepEventHref = step.event_id ? ledgerEventLink(step.event_id) : null;
        if (stepEventHref) {
          if (ledgerEnabled) {
            const link = node('a', 'kops-relation__link', 'عرض حدث الدليل المرتبط بالانتقال');
            link.href = stepEventHref;
            section.append(link);
          } else {
            section.append(node('span', 'kops-badge', 'سجل الأدلة غير مشمول'));
          }
        }
        if (step.product && (PRODUCT_SLUGS as readonly string[]).includes(step.product)) {
          const slug = step.product as ProductSlug;
          if (!summaryLoaded || isProductEnabled(summary, slug)) {
            const link = node('a', 'kops-relation__link', 'فتح مساحة المنتج للانتقال');
            link.href = productWorkspaceLink(slug);
            section.append(link);
          }
        }
        inspectorTransition.append(section);
      }
    }
    renderRelations(workflow);
    renderEvidenceTimeline();
    renderInspectorEvent();
    syncAiButtons();
  }

  function relationLink(label: string, href: string | null, note?: string) {
    const item = node('li', 'kops-relation');
    const main = node('span', 'kops-relation__main', label);
    item.append(main);
    if (note) item.append(node('span', 'kops-relation__note', note));
    if (href) {
      const link = node('a', 'kops-relation__link', 'فتح المورد');
      link.href = href;
      item.append(link);
    } else {
      item.append(node('span', 'kops-badge', 'غير مشمول'));
    }
    return item;
  }

  function renderRelations(workflow: WorkflowSummary) {
    if (!inspectorRelations) return;
    inspectorRelations.replaceChildren();
    const group = node('ul', 'kops-relations');
    let count = 0;
    const enabled = (slug: string) => (summaryLoaded ? isProductEnabled(summary, slug) : true);
    for (const assessment of detail?.assessments ?? []) {
      count += 1;
      const label = `تقييم مخاطر · ${riskText(assessment.risk_level)} · الدرجة ${Number(assessment.score ?? 0)}/9`;
      group.append(relationLink(label,
        enabled('risk-engine') ? assessmentLink(assessment.id) : null,
        `${assessment.id.slice(0, 8)}… · ${formatDate(assessment.created_at)}`));
    }
    for (const approval of detail?.approvals ?? []) {
      count += 1;
      group.append(relationLink(
        `طلب مراجعة بشرية · ${approvalStatusText(approval.status ?? approval.derived_status ?? 'PENDING')}`,
        enabled('human-gate') ? humanGateApprovalLink(approval.id) : null,
        `${approval.id.slice(0, 8)}… · ${formatDate(approval.created_at)}`));
    }
    const checkIds = workflow.links?.check_ids ?? [];
    for (const checkId of checkIds.slice(0, 6)) {
      count += 1;
      group.append(relationLink('فحص جدار حماية مرتبط', enabled('firewall') ? firewallCheckLink(checkId) : null, `${checkId.slice(0, 8)}…`));
    }
    const evidenceEvents = detail?.workflow.evidence_events ?? [];
    if (evidenceEvents.length) {
      const latest = evidenceEvents[evidenceEvents.length - 1];
      count += 1;
      group.append(relationLink(`${evidenceEvents.length} حدث دليل مرتبط`, enabled('ledger') ? ledgerEventLink(latest?.id) : null,
        `أحدث بصمة ${shortHash(latest?.hash, 12)}`));
    }
    if (!count) {
      group.append(node('li', 'kops-empty-line', detail ? 'لا توجد موارد مرتبطة مسجلة لهذا المسار بعد.' : 'جارٍ تحميل العلاقات…'));
    }
    inspectorRelations.append(group);
  }

  function renderEvidenceTimeline() {
    if (!inspectorEvidence) return;
    inspectorEvidence.replaceChildren();
    const events = detail?.workflow.evidence_events ?? [];
    if (!detail) {
      if (inspectorEvidenceState) {
        inspectorEvidenceState.dataset.state = loadingDetail ? 'loading' : 'empty';
        inspectorEvidenceState.textContent = loadingDetail ? 'جارٍ تحميل أحداث الدليل…' : 'لا توجد أحداث دليل محمّلة.';
      }
      return;
    }
    if (!events.length) {
      if (inspectorEvidenceState) {
        inspectorEvidenceState.dataset.state = 'empty';
        inspectorEvidenceState.textContent = 'لا توجد أحداث دليل مرتبطة بهذا المسار في الاستجابة الحالية.';
      }
      return;
    }
    if (inspectorEvidenceState) {
      inspectorEvidenceState.dataset.state = 'ready';
      inspectorEvidenceState.textContent = `${events.length} حدث دليل مرتبط.`;
    }
    const ledgerEnabled = summaryLoaded ? isProductEnabled(summary, 'ledger') : true;
    for (const event of events.slice().sort((left, right) => left.sequence_no - right.sequence_no)) {
      const item = node('li', 'aigas-timeline__item kops-evidence-item');
      item.dataset.tone = event.event_type.includes('blocked') || event.event_type.includes('failed') ? 'danger' : 'neutral';
      const isSelected = selectedTimelineEvent?.source === 'workflow' && selectedTimelineEvent.id === event.id;
      if (isSelected) item.dataset.selected = 'true';
      item.append(node('span', 'aigas-timeline__time', formatDate(event.created_at)));
      item.append(node('span', 'aigas-timeline__title', `${ledgerEventLabel(event.event_type)} · ${event.event_type}`));
      const metaBits = [`تسلسل ${event.sequence_no}`, event.product ? productArabicText(event.product) : null,
        event.state ? stateText(event.state) : null, `بصمة ${shortHash(event.hash, 12)}`].filter(Boolean);
      item.append(node('span', 'aigas-timeline__note', metaBits.join(' · ')));
      const selectButton = node('button', 'kops-activity-select', isSelected ? 'الحدث محدد' : 'فحص سياق الحدث');
      selectButton.type = 'button';
      selectButton.setAttribute('aria-pressed', String(isSelected));
      selectButton.dataset.timelineEvent = event.id;
      selectButton.addEventListener('click', () => selectTimelineEvent({
        source: 'workflow', id: event.id, sequence_no: event.sequence_no, event_type: event.event_type,
        hash: event.hash, created_at: event.created_at,
        product: event.product ?? null, state: event.state ?? null,
      }));
      item.append(selectButton);
      if (ledgerEnabled) {
        const link = node('a', 'kops-evidence-link', 'فتح الحدث في سجل الأدلة');
        link.href = ledgerEventLink(event.id) ?? `/app/lab/ledger/`;
        item.append(link);
      } else {
        item.append(node('span', 'kops-badge', 'سجل الأدلة غير مشمول'));
      }
      inspectorEvidence.append(item);
    }
  }

  // ── Operational overview, breakdowns, activity, queue, checks ───────────
  function renderOverview() {
    // Active workflows
    if (workflowsError) setMetric('active_workflows', { value: '—', note: workflowsError, tone: 'danger', state: 'error' });
    else if (!workflowsLoaded) setMetric('active_workflows', { value: '…', note: 'جارٍ تحميل مسارات العمل…', tone: 'neutral', state: 'loading' });
    else {
      const active = workflows.filter(item => !item.terminal).length;
      setMetric('active_workflows', {
        value: String(active), tone: active ? 'neutral' : 'success',
        note: `${workflows.length} مسارًا إجمالًا · ${workflows.length - active} منتهٍ.`, state: 'ready',
      });
    }

    // Pending human reviews
    if (loadError || resourceIssues.approvals) setMetric('pending_approvals', { value: '—', note: loadError || resourceIssues.approvals, tone: 'danger', state: 'error' });
    else if (approvals === null) setMetric('pending_approvals', { value: '…', note: 'جارٍ تحميل طلبات المراجعة…', tone: 'neutral', state: 'loading' });
    else {
      const pending = approvals.filter(item => (item.derived_status ?? item.status) === 'PENDING').length;
      setMetric('pending_approvals', {
        value: String(pending), tone: pending ? 'warning' : 'neutral',
        note: `${approvals.length} طلب مراجعة مسجل.`, state: 'ready',
      });
    }

    // Risk exposure
    if (loadError || resourceIssues.assessments) setMetric('risk_exposure', { value: '—', note: loadError || resourceIssues.assessments, tone: 'danger', state: 'error' });
    else setMetric('risk_exposure', riskExposure(assessments));

    // Security findings
    if (checksStatus === 'loading') setMetric('security_findings', { value: '…', note: 'جارٍ قراءة فحوص جدار الحماية…', tone: 'neutral', state: 'loading' });
    else if (checksStatus === 'restricted') setMetric('security_findings', { value: 'غير متاح', note: checksMessage || 'الدور الحالي لا يملك قراءة فحوص الجدار.', tone: 'restricted', state: 'restricted' });
    else if (checksStatus === 'error') setMetric('security_findings', { value: '—', note: checksMessage, tone: 'danger', state: 'error' });
    else {
      const nonAllow = (checks ?? []).filter(item => item.action !== 'ALLOW').length;
      setMetric('security_findings', {
        value: String(nonAllow), tone: nonAllow ? 'warning' : 'success',
        note: checksMessage || `${checks?.length ?? 0} فحصًا مسجلًا · ${nonAllow} قرارًا غير تمرير.`, state: 'ready',
      });
    }

    // Evidence integrity — value comes only from the server verification result.
    if (verifyState === 'idle') setMetric('evidence_integrity', { value: '—', note: 'لم يُطلب التحقق من سلسلة الأدلة.', tone: 'neutral', state: 'unavailable' });
    else if (verifyState === 'loading') setMetric('evidence_integrity', { value: '…', note: 'جارٍ التحقق من سلسلة الأدلة…', tone: 'neutral', state: 'loading' });
    else if (verifyState === 'error') setMetric('evidence_integrity', { value: '—', note: verifyMessage, tone: 'danger', state: 'error' });
    else if (!verify) setMetric('evidence_integrity', { value: '—', note: 'لا نتيجة تحقق متاحة.', tone: 'neutral', state: 'unavailable' });
    else if (verify.state === 'VERIFIED') setMetric('evidence_integrity', {
      value: 'سليمة', tone: 'success',
      note: `آخر تحقق مسجّل في الصفحة · ${verify.checked ?? 0} حدثًا · ${shortHash(verify.head, 14)}${verifiedAt ? ` · ${formatDate(verifiedAt)}` : ''}`, state: 'ready',
    });
    else if (verify.state === 'BLOCKED') setMetric('evidence_integrity', {
      value: 'خلل في السلسلة', tone: 'danger',
      note: verify.reason ?? `فشل التحقق عند التسلسل ${verify.index ?? '—'}.`, state: 'ready',
    });
    else setMetric('evidence_integrity', {
      value: 'غير متحقق', tone: 'warning',
      note: verify.reason ?? 'لا توجد أحداث كافية للتحقق من السلسلة.', state: 'ready',
    });

    // Product availability
    if (loadError) setMetric('product_availability', { value: '—', note: loadError, tone: 'danger', state: 'error' });
    else if (!summaryLoaded) setMetric('product_availability', { value: '…', note: 'جارٍ تحميل حالة المنتجات…', tone: 'neutral', state: 'loading' });
    else {
      const entries = Object.values(summary?.products ?? {});
      const enabledCount = entries.filter(item => item.enabled !== false).length;
      setMetric('product_availability', {
        value: entries.length ? `${enabledCount} من ${entries.length}` : 'غير متاح', tone: 'neutral',
        note: entries.length ? 'منتجات مفعّلة في مساحة العمل الحالية.' : 'لا تفاصيل منتجات في استجابة الملخص.', state: entries.length ? 'ready' : 'unavailable',
      });
    }

    // Inference usage / quota (workspace-level, no per-product breakdown invented)
    if (loadError) setMetric('usage_quota', { value: '—', note: loadError, tone: 'danger', state: 'error' });
    else if (!summaryLoaded) setMetric('usage_quota', { value: '…', note: 'جارٍ تحميل حالة الحصة…', tone: 'neutral', state: 'loading' });
    else {
      const inference = summary?.inference;
      if (inference?.approved) {
        const limit = typeof inference.perProductLimit === 'number' ? inference.perProductLimit : null;
        setMetric('usage_quota', {
          value: limit !== null ? `${limit}` : 'مفعّل', tone: 'neutral',
          note: limit !== null ? 'محاولة استدلال لكل منتج (الحصة محددة من الخادم).' : 'المعالجة الخارجية مفعّلة والحصة محددة من الخادم.', state: 'ready',
        });
      } else {
        setMetric('usage_quota', {
          value: 'غير مفعّل', tone: 'restricted',
          note: 'المعالجة الخارجية للبيانات الاصطناعية غير مفعّلة في هذه المساحة.', state: 'ready',
        });
      }
    }
  }

  function setVizState(host: HTMLElement | null, state: string, text: string) {
    if (!host) return;
    host.dataset.state = state;
    const stateNode = host.querySelector<HTMLElement>('[data-viz-state]');
    const list = host.querySelector<HTMLElement>('[data-viz-list]');
    if (list) list.replaceChildren();
    if (stateNode) stateNode.textContent = text;
  }

  function renderBreakdowns() {
    const workflowHost = root.querySelector<HTMLElement>('[data-ops-viz="workflow_states"]');
    if (workflowHost) {
      if (workflowsError) setVizState(workflowHost, 'error', workflowsError);
      else if (!workflowsLoaded) setVizState(workflowHost, 'loading', 'جارٍ تحميل توزيع حالات المسارات…');
      else renderDistribution(workflowHost, workflowStateCounts(workflows), {
        emptyText: 'لا توجد مسارات عمل مسجلة لعرض توزيع الحالات.',
      });
    }
    const riskHost = root.querySelector<HTMLElement>('[data-ops-viz="risk_distribution"]');
    if (riskHost) {
      if (loadError || resourceIssues.assessments) setVizState(riskHost, 'error', loadError || resourceIssues.assessments);
      else if (assessments === null) setVizState(riskHost, 'loading', 'جارٍ تحميل توزيع مستويات المخاطر…');
      else {
        const counts = riskLevelCounts(assessments);
        renderDistribution(riskHost, counts.some(row => row.count > 0) ? counts : [], {
          emptyText: 'لا توجد تقييمات مخاطر مسجلة لعرض التوزيع.',
        });
      }
    }
    const approvalHost = root.querySelector<HTMLElement>('[data-ops-viz="approval_status"]');
    if (approvalHost) {
      if (loadError || resourceIssues.approvals) setVizState(approvalHost, 'error', loadError || resourceIssues.approvals);
      else if (approvals === null) setVizState(approvalHost, 'loading', 'جارٍ تحميل توزيع طلبات المراجعة…');
      else renderDistribution(approvalHost, approvalStatusCounts(approvals), {
        emptyText: 'لا توجد طلبات مراجعة مسجلة لعرض التوزيع.',
      });
    }
  }

  function renderActivity() {
    if (!activitySection) return;
    activitySection.replaceChildren();
    if (loadError || (resourceIssues.ledger && !staleResources.ledger)) {
      if (activityState) {
        activityState.dataset.state = 'error';
        activityState.textContent = loadError || resourceIssues.ledger;
      }
      return;
    }
    if (ledger === null) {
      if (activityState) {
        activityState.dataset.state = 'loading';
        activityState.textContent = 'جارٍ تحميل النشاط التشغيلي…';
      }
      return;
    }
    const sorted = ledger.slice().sort((left, right) => right.sequence_no - left.sequence_no);
    const filtered = sorted.filter(entry => activityFilter === 'ALL' || activityCategory(entry.event_type) === activityFilter);
    if (activityState) {
      activityState.dataset.state = staleResources.ledger ? 'error' : filtered.length ? 'ready' : 'empty';
      activityState.textContent = staleResources.ledger ? 'تعذر تحديث النشاط. تظهر آخر قراءة ناجحة.' : filtered.length
        ? `${filtered.length} حدثًا مطابقًا${activityFilter === 'ALL' ? '' : ' لتصفية النشاط'} · أحدث ${Math.min(filtered.length, 20)} معروضة.`
        : (ledger.length ? 'لا أحداث مطابقة للتصفية المختارة.' : 'لا توجد أحداث تشغيل مسجلة بعد.');
    }
    if (!filtered.length) return;
    const ledgerEnabled = summaryLoaded ? isProductEnabled(summary, 'ledger') : true;
    for (const entry of filtered.slice(0, 20)) {
      const item = node('li', 'aigas-timeline__item kops-activity-item');
      item.dataset.tone = entry.event_type.includes('blocked') || entry.event_type.includes('failed') ? 'danger' : 'neutral';
      const isSelected = selectedTimelineEvent?.source === 'activity' && selectedTimelineEvent.id === entry.id;
      if (isSelected) item.dataset.selected = 'true';
      item.append(node('span', 'aigas-timeline__time', formatDate(entry.created_at)));
      item.append(node('span', 'aigas-timeline__title', ledgerEventLabel(entry.event_type)));
      const code = node('code', 'kops-event-code', entry.event_type);
      code.dir = 'ltr';
      item.append(code);
      const bits = [`تسلسل ${entry.sequence_no}`, `بصمة ${shortHash(entry.hash, 12)}`];
      item.append(node('span', 'aigas-timeline__note', bits.join(' · ')));
      const selectButton = node('button', 'kops-activity-select', isSelected ? 'الحدث محدد' : 'فحص سياق الحدث');
      selectButton.type = 'button';
      selectButton.setAttribute('aria-pressed', String(isSelected));
      selectButton.dataset.timelineEvent = entry.id;
      selectButton.addEventListener('click', () => selectTimelineEvent({
        source: 'activity', id: entry.id, sequence_no: entry.sequence_no, event_type: entry.event_type,
        hash: entry.hash ?? null, created_at: entry.created_at, payload: entry.payload,
      }));
      item.append(selectButton);
      if (ledgerEnabled) {
        const link = node('a', 'kops-evidence-link', 'فتح في سجل الأدلة');
        link.href = ledgerEventLink(entry.id) ?? `/app/lab/ledger/`;
        item.append(link);
      }
      activitySection.append(item);
    }
  }

  function syncActivityFilters() {
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-ops-activity-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.opsActivityFilter === activityFilter));
    }
  }

  function renderPending() {
    if (!pendingHost) return;
    pendingHost.replaceChildren();
    if (loadError || (resourceIssues.approvals && !staleResources.approvals)) {
      if (pendingState) {
        pendingState.dataset.state = 'error';
        pendingState.textContent = loadError || resourceIssues.approvals;
      }
      return;
    }
    if (approvals === null) {
      if (pendingState) {
        pendingState.dataset.state = 'loading';
        pendingState.textContent = 'جارٍ تحميل طلبات المراجعة…';
      }
      return;
    }
    const pending = approvals
      .filter(item => (item.derived_status ?? item.status) === 'PENDING')
      .sort((left, right) => String(right.created_at ?? '').localeCompare(String(left.created_at ?? '')));
    if (pendingState) {
      pendingState.dataset.state = staleResources.approvals ? 'error' : pending.length ? 'ready' : 'empty';
      pendingState.textContent = staleResources.approvals ? 'تعذر تحديث طلبات المراجعة. تظهر آخر قراءة ناجحة.' : pending.length
        ? `${pending.length} طلب مراجعة بانتظار قرار بشري.`
        : 'لا توجد طلبات مراجعة معلقة حاليًا.';
    }
    const humanGateEnabled = summaryLoaded ? isProductEnabled(summary, 'human-gate') : true;
    for (const approval of pending.slice(0, 6)) {
      const item = node('li', 'kops-queue-item');
      const head = node('div', 'kops-queue-item__head');
      head.append(node('strong', '', approval.title));
      const status = node('span', 'aigas-badge');
      status.dataset.tone = 'warning';
      status.textContent = approvalStatusText(approval.derived_status ?? approval.status);
      head.append(status);
      item.append(head);
      const metaBits = [formatDate(approval.created_at)];
      if (approval.assessment?.risk_level) metaBits.push(`مخاطر ${riskText(approval.assessment.risk_level)} · ${Number(approval.assessment.score ?? 0)}/9`);
      if (approval.review_reasons?.length) metaBits.push(approval.review_reasons.slice(0, 2).join('، '));
      item.append(node('p', 'kops-queue-item__meta', metaBits.join(' · ')));
      if (humanGateEnabled) {
        const link = node('a', 'kops-evidence-link', 'فتح البوابة البشرية');
        link.href = '/app/lab/human-gate/';
        item.append(link);
      } else {
        item.append(node('span', 'kops-badge', 'البوابة البشرية غير مشمولة'));
      }
      pendingHost.append(item);
    }
  }

  function renderChecks() {
    if (!checksBody) return;
    checksBody.replaceChildren();
    if (checksStatus === 'loading') {
      if (checksStateNode) {
        checksStateNode.dataset.state = 'loading';
        checksStateNode.textContent = 'جارٍ قراءة فحوص جدار الحماية…';
      }
      return;
    }
    if (checksStateNode) {
      if (checksStatus === 'restricted') {
        checksStateNode.dataset.state = 'restricted';
        checksStateNode.textContent = checksMessage || 'الدور الحالي لا يملك قراءة فحوص جدار الحماية.';
      } else if (checksStatus === 'error') {
        checksStateNode.dataset.state = 'error';
        checksStateNode.textContent = checksMessage;
      } else if (checksMessage) {
        checksStateNode.dataset.state = 'partial';
        checksStateNode.textContent = checksMessage;
      } else if (!(checks ?? []).length) {
        checksStateNode.dataset.state = 'empty';
        checksStateNode.textContent = 'لا توجد فحوص جدار حماية مسجلة بعد.';
      } else {
        checksStateNode.dataset.state = 'ready';
        checksStateNode.textContent = `${checks!.length} فحصًا مسجلًا · أحدث ${Math.min(checks!.length, 6)} معروضة.`;
      }
    }
    const firewallEnabled = summaryLoaded ? isProductEnabled(summary, 'firewall') : true;
    for (const check of (checks ?? []).slice(0, 6)) {
      const row = node('tr');
      const actionCell = node('td');
      const badge = node('span', 'aigas-badge');
      badge.dataset.tone = check.action === 'ALLOW' ? 'success' : check.action === 'BLOCK' ? 'danger' : 'warning';
      badge.textContent = firewallActionLabels[check.action] ?? check.action;
      actionCell.append(badge);
      const ruleCell = node('td');
      const ruleCode = node('code', '', `${check.rule_id}@${check.rule_version ?? '—'}`);
      ruleCode.dir = 'ltr';
      ruleCell.append(ruleCode);
      const reasonCell = node('td', '', check.reason ?? '—');
      const timeCell = node('td', '', formatDate(check.created_at));
      row.append(actionCell, ruleCell, reasonCell, timeCell);
      const linkCell = node('td');
      if (firewallEnabled) {
        const link = node('a', 'kops-evidence-link', 'جدار الحماية');
        link.href = '/app/lab/firewall/';
        linkCell.append(link);
      } else {
        linkCell.append(node('span', 'kops-badge', 'غير مشمول'));
      }
      row.append(linkCell);
      checksBody.append(row);
    }
  }

  // The controller scalar `checksStatus` tracks load state; the DOM node
  // `checksStateNode` carries the visible state text.

  function renderAllOperational() {
    renderOverview();
    renderBreakdowns();
    renderActivity();
    syncActivityFilters();
    renderPending();
    renderChecks();
    renderInspector();
  }

  // ── Read endpoints: firewall checks + ledger verification ───────────────
  async function loadOperational(recovering = false) {
    if (opsLoading) return;
    opsLoading = true;
    checksRetry?.setAttribute('aria-disabled', 'true');
    if (checksStateNode) {
      checksStateNode.dataset.presentationState = recovering ? 'recovering' : checks === null ? 'loading' : 'refreshing';
      checksStateNode.textContent = recovering ? 'جارٍ إعادة قراءة فحوص جدار الحماية…' : 'جارٍ تحديث فحوص جدار الحماية…';
    }
    checksBody?.setAttribute('aria-busy', 'true');
    syncControls();
    if (checks === null) checksStatus = 'loading';
    renderOverview();
    try {
      const data = await services.call<{ checks?: KernelCheck[] }>('firewall-checks');
      checks = Array.isArray(data?.checks) ? data.checks : [];
      checksStatus = 'ready';
      checksMessage = '';
      if (checksRetry) checksRetry.hidden = true;
    } catch (error) {
      const retryable = canRetryRead(error);
      if (checksRetry) checksRetry.hidden = !retryable;
      checksRetryAt = error instanceof LabRequestError ? error.retryAt ?? 0 : 0;
      const retained = checks !== null && retryable;
      if (!retained) checks = null;
      const status = errorStatus(error);
      const code = errorCode(error);
      checksStatus = retained ? 'ready'
        : status === 403 || status === 401 || blockedCodes.has(code) ? 'restricted' : 'error';
      checksMessage = retained ? 'تعذر تحديث الفحوص. تظهر آخر قراءة متاحة.' : errorMessage(error);
    } finally {
      opsLoading = false;
      checksRetry?.removeAttribute('aria-disabled');
      checksBody?.removeAttribute('aria-busy');
      if (checksStateNode) delete checksStateNode.dataset.presentationState;
      syncControls();
      renderAllOperational();
    }
  }

  checksRetry?.addEventListener('click', async () => {
    if (opsLoading || Date.now() < checksRetryAt) return;
    const restore = captureRecoveryFocus(checksRetry);
    try {
      await loadOperational(true);
    } finally {
      if (checksStateNode) checksStateNode.tabIndex = -1;
      restore(checksRetry, checksStateNode);
    }
  });

  async function verifyNow() {
    if (busy) return;
    busy = true;
    verifyState = 'loading';
    renderOverview();
    syncControls();
    setOpsStatus('loading', 'جارٍ التحقق من سلسلة الأدلة على الخادم…');
    try {
      verify = await services.call<KernelVerify>('ledger/verify');
      verifyState = 'ready';
      verifyMessage = '';
      verifiedAt = new Date().toISOString();
      if (verify.state === 'VERIFIED') {
        setOpsStatus('success', `سلسلة الأدلة متسقة: ${verify.checked ?? 0} حدثًا.`);
      } else if (verify.state === 'BLOCKED') {
        setOpsStatus('error', verify.reason ?? 'فشل التحقق من سلسلة الأدلة.');
      } else {
        setOpsStatus('warning', verify.reason ?? 'لا توجد أحداث كافية للتحقق.');
      }
    } catch (error) {
      verify = null;
      verifyState = 'error';
      verifyMessage = errorMessage(error);
      setOpsStatus(statusLabel(errorStatus(error), errorCode(error)), verifyMessage);
    } finally {
      busy = false;
      syncControls();
      renderAllOperational();
    }
  }

  async function exportReport() {
    if (busy) return;
    if (!writable) {
      setOpsStatus('blocked', 'التصدير غير متاح في وضع القراءة فقط.');
      return;
    }
    busy = true;
    syncControls();
    setOpsStatus('loading', 'جارٍ تجهيز تقرير مساحة التجربة…');
    try {
      const result = await services.call<{ report?: unknown; digest?: string }>('report');
      const payload = JSON.stringify(result ?? {}, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `brightai-kernel-workspace-report-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setOpsStatus('success', `تم تجهيز التقرير محليًا${result?.digest ? ` · بصمة ${String(result.digest).slice(0, 12)}…` : ''}.`);
    } catch (error) {
      const status = statusLabel(errorStatus(error), errorCode(error));
      setOpsStatus(status === 'blocked' ? 'blocked' : status === 'auth' ? 'auth' : 'error', errorMessage(error));
    } finally {
      busy = false;
      syncControls();
    }
  }

  async function refreshAll() {
    if (busy) return;
    setOpsStatus('loading', 'جارٍ تحديث مساحة العمل…');
    try {
      await Promise.all([services.refresh ? services.refresh() : loadWorkflows(), loadOperational()]);
      setOpsStatus('idle', 'انتهت طلبات التحديث. تظهر نتيجة كل قراءة في قسمها.');
    } catch (error) {
      setOpsStatus(statusLabel(errorStatus(error), errorCode(error)), errorMessage(error));
    }
  }

  // ── Contextual AI copilot (explicit requests only) ──────────────────────
  function setAiState(state: string, text: string) {
    if (!aiState) return;
    aiState.dataset.state = state;
    aiState.dataset.presentationState = ({ loading: 'loading', blocked: 'restricted', error: 'failed', unavailable: 'failed', auth: 'restricted' } as Record<string, string>)[state] ?? 'ready';
    aiState.textContent = text;
  }

  function syncAiButtons() {
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-ai-capability]')) {
      const capability = button.dataset.aiCapability ?? '';
      const action = AI_ACTIONS.find(item => item.capability === capability);
      const needsWorkflow = action ? action.needsWorkflow : true;
      button.disabled = !writable || aiBusy || busy || (needsWorkflow && (!selectedId || !detail || loadingDetail));
      button.title = !writable
        ? 'المساحة للقراءة فقط؛ الاستدلال غير متاح.'
        : needsWorkflow && (!selectedId || !detail || loadingDetail)
          ? 'اختر مسار عمل وانتظر تحميل تفاصيله.'
          : 'استدعاء استشاري صريح عند الطلب.';
    }
  }

  function renderCapabilitySuccess(capability: string, result: CapabilityResult) {
    if (!aiResult) return;
    aiResult.replaceChildren();
    aiResult.dataset.state = 'success';
    const wrapper = node('div', 'kops-ai-result');
    const head = node('div', 'kops-ai-result__head');
    const action = AI_ACTIONS.find(item => item.capability === capability);
    head.append(node('strong', '', action?.label ?? capability));
    const badge = node('span', 'aigas-badge');
    badge.dataset.tone = 'info';
    badge.textContent = 'استشاري فقط' + (result.mode ? ` · ${result.mode}` : '');
    head.append(badge);
    wrapper.append(head);
    const metaBits = [capability, result.model, result.inference_id ? `استدلال ${String(result.inference_id).slice(0, 8)}…` : null].filter(Boolean);
    const meta = node('p', 'kops-ai-result__meta', metaBits.join(' · '));
    meta.dir = 'ltr';
    wrapper.append(meta);
    const target = node('div', 'kops-ai-result__body');
    if (result.generative_ui) {
      renderGenerativeUI(target, result.generative_ui, {
        richFallback: result.intelligence?.rich_output,
        executeAction: async () => ({
          ok: false,
          message: 'الإجراءات المقترحة استشارية هنا؛ نفّذها من المنتج المختص ضمن صلاحياتك.',
        }),
      });
      wrapper.append(target);
    } else if (result.intelligence?.rich_output) {
      renderRichResponse(target, result.intelligence.rich_output);
      wrapper.append(target);
    } else {
      let wrote = false;
      for (const field of TEXT_FIELDS) {
        const value = result[field];
        if (typeof value === 'string' && value.trim()) {
          const paragraph = node('p', '', value);
          paragraph.dir = 'auto';
          target.append(paragraph);
          wrote = true;
        }
      }
      if (!wrote) target.append(node('p', '', 'وصلت استجابة استشارية دون عقد عرض موثّق؛ لم يُعرض نص غير متحقق منه.'));
      wrapper.append(target);
    }
    if (typeof result.evidence_hash === 'string' && result.evidence_hash) {
      const evidence = node('button', 'workflow-evidence-link', 'عرض دليل الاستدعاء في Ledger');
      evidence.type = 'button';
      evidence.addEventListener('click', () => services.openEvidence(result.evidence_hash!));
      wrapper.append(evidence);
      const hash = node('code', 'kops-ai-result__hash', result.evidence_hash);
      hash.dir = 'ltr';
      wrapper.append(hash);
    }
    const note = node('p', 'kops-ai-note', 'مخرج استشاري لا يغيّر القرارات أو الحالات أو الأدلة الحتمية. الحالة المعروضة من الخادم.');
    wrapper.append(note);
    aiResult.append(wrapper);
    revealAigasSurface(wrapper);
    setAiState('success', 'استُلم تحليل استشاري موثّق من النموذج.');
  }

  async function runCapability(button: HTMLButtonElement) {
    const capability = button.dataset.aiCapability ?? '';
    const action = AI_ACTIONS.find(item => item.capability === capability);
    if (!action || !aiResult || !aiState) return;
    if (aiBusy || busy) return;
    if (!writable) {
      setAiState('blocked', 'المساحة للقراءة فقط؛ الاستدلال غير متاح.');
      return;
    }
    const workflowId = action.needsWorkflow ? selectedId : null;
    if (action.needsWorkflow && (!workflowId || !detail)) {
      setAiState('blocked', 'اختر مسار عمل وانتظر تحميل تفاصيله أولًا.');
      return;
    }
    const request = ++aiRequest;
    const requestWorkflow = workflowId;
    aiBusy = true;
    if (aiAbort) aiAbort.abort();
    aiAbort = new AbortController();
    const timeout = AbortSignal.timeout(90_000);
    const signal = typeof AbortSignal.any === 'function' ? AbortSignal.any([aiAbort.signal, timeout]) : timeout;
    aiResult.replaceChildren();
    aiResult.dataset.state = 'loading';
    setAiState('loading', `جارٍ تشغيل «${action.label}» باستدعاء استشاري صريح…`);
    syncControls();
    syncAiButtons();
    try {
      const body: Record<string, unknown> = { capability_id: capability };
      if (workflowId) body.workflow_id = workflowId;
      const result = await services.post<CapabilityResult>('capabilities', body, signal);
      if (request !== aiRequest) return;
      if (action.needsWorkflow && selectedId !== requestWorkflow) return;
      renderCapabilitySuccess(capability, result);
      void Promise.resolve(services.refresh?.()).catch(() => {});
    } catch (error) {
      if (request !== aiRequest) return;
      if (error instanceof DOMException && error.name === 'AbortError') return;
      const code = errorCode(error);
      const status = errorStatus(error);
      const state = blockedCodes.has(code) || status === 403 ? 'blocked' : unavailableCodes.has(code) ? 'unavailable' : status === 401 ? 'auth' : 'error';
      if (state === 'auth') {
        setAiState(state, 'انتهت الجلسة. أعد تحميل الصفحة لتسجيل الدخول من جديد.');
      } else {
        setAiState(state, errorMessage(error));
      }
      aiResult.dataset.state = state;
      if (code === 'TRIAL_READ_ONLY') writable = false;
    } finally {
      if (request === aiRequest) {
        aiBusy = false;
        aiAbort = null;
        syncControls();
        syncAiButtons();
      }
    }
  }

  // ── Command palette ─────────────────────────────────────────────────────
  function openPalette() {
    if (!palette || palette.open) return;
    palette.showModal();
    const first = palette.querySelector<HTMLElement>('button:not([disabled]), a[href]');
    first?.focus({ preventScroll: true });
  }

  function closePalette() {
    if (palette?.open) palette.close();
  }

  // ── Public data setters ─────────────────────────────────────────────────
  function setWorkspace(data: KernelWorkspaceData) {
    loadError = '';
    if (data.summary !== undefined) {
      summary = data.summary ?? null;
      summaryLoaded = true;
    }
    if (data.ledger !== undefined && staleResources.ledger && !data.staleResources?.ledger) timelineNotice = '';
    if (data.resourceIssues) resourceIssues = data.resourceIssues;
    if (data.staleResources) staleResources = data.staleResources;
    if (data.approvals !== undefined) approvals = Array.isArray(data.approvals) ? data.approvals : [];
    if (data.ledger !== undefined) ledger = Array.isArray(data.ledger) ? data.ledger : [];
    if (data.assessments !== undefined) assessments = Array.isArray(data.assessments) ? data.assessments : [];
    reconcileTimelineSelection();
    renderAllOperational();
  }

  function setUnavailable(reason: string) {
    loadError = reason || 'تعذر تحميل بيانات مساحة العمل.';
    renderAllOperational();
  }

  // ── Event wiring ────────────────────────────────────────────────────────
  refreshButton.addEventListener('click', () => void loadWorkflows());
  summaryButton.addEventListener('click', () => void requestSummary());
  if (filterInput) {
    filterInput.addEventListener('input', () => {
      filterQuery = filterInput.value ?? '';
      renderList();
      syncFilterState();
      syncSelection();
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-ops-activity-filter]')) {
    button.addEventListener('click', () => {
      const value = button.dataset.opsActivityFilter;
      if (value === 'ALL' || value === 'security' || value === 'approval' || value === 'evidence' || value === 'workflow') {
        activityFilter = value;
        persistContext();
        renderActivity();
        renderInspectorEvent();
        syncActivityFilters();
      }
    });
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-ai-capability]')) {
    button.addEventListener('click', () => void runCapability(button));
  }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-open-inspector]')) {
    button.addEventListener('click', () => {
      if (!inspector) return;
      inspector.scrollIntoView({ behavior: 'instant', block: 'nearest' });
      const focusTarget = inspector.querySelector<HTMLElement>('[data-inspector-focus]') ?? inspector;
      focusTarget.focus({ preventScroll: true });
    });
  }
  opsRefresh?.addEventListener('click', () => void refreshAll());
  opsVerify?.addEventListener('click', () => void verifyNow());
  opsExport?.addEventListener('click', () => void exportReport());
  palette?.addEventListener('close', () => {
    if (palette.open) return;
    paletteTrigger?.setAttribute('aria-expanded', 'false');
    if (document.activeElement === document.body && paletteTrigger?.getClientRects().length) {
      paletteTrigger.focus({ preventScroll: true });
    }
  });
  paletteTrigger?.setAttribute('aria-expanded', 'false');
  paletteTrigger?.addEventListener('click', () => {
    openPalette();
    paletteTrigger.setAttribute('aria-expanded', String(Boolean(palette?.open)));
  });
  paletteClose?.addEventListener('click', closePalette);
  palette?.addEventListener('click', event => {
    if (event.target === palette) closePalette();
  });
  palette?.addEventListener('click', event => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-palette-command]');
    if (!target) return;
    const command = target.dataset.paletteCommand;
    closePalette();
    if (command === 'refresh') void refreshAll();
    else if (command === 'verify') void verifyNow();
    else if (command === 'export') void exportReport();
    else if (command === 'workflows') root.querySelector<HTMLElement>('[data-kernel-workflows]')?.scrollIntoView({ block: 'start' });
    else if (command === 'inspector') inspector?.scrollIntoView({ block: 'start' });
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (palette?.open) closePalette();
      else openPalette();
    }
  });
  palette?.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || !palette) return;
    const focusable = [...palette.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function setWritable(value: boolean) {
    writable = value === true;
    const state = summaryState.dataset.state;
    if (!writable && ['idle', 'loading'].includes(state ?? '')) {
      setSummaryState('blocked', 'المساحة للقراءة فقط؛ التحليل الاستشاري غير متاح.');
    } else if (writable && state === 'blocked' && !busy) {
      setSummaryState('idle', detail ? 'جاهز لطلب التحليل الاستشاري عند الحاجة.' : 'اختر مسار عمل ثم اطلب التحليل عند الحاجة.');
    }
    syncControls();
    syncAiButtons();
  }

  renderDetail();
  syncControls();
  syncActivityFilters();
  renderOverview();
  renderBreakdowns();
  const initialDetails = loadWorkflows();
  void loadOperational();

  return { initialDetails, setWritable, reload: loadWorkflows, setWorkspace, setUnavailable, refreshOperational: loadOperational };
}
