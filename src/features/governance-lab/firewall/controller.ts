import { bindAnalyticalNavigation, canRetryRead, captureRecoveryFocus, captureResourceView, LabRequestError } from '../shared/interaction';
import { loadSelection, saveSelection } from '../shared/selection-store';
import { cancelAigasReveal, revealAigasSurface } from '../../../scripts/aigas-motion';
// R12.8.2-G-D03 — AI Firewall investigation workspace controller.
// Coordinates state, API adapters and the presentation sections. Server
// responses are the only source of truth; AI never runs automatically and
// stale responses never replace a newer event selection.
import { createFirewallApi, type FirewallApi } from './api';
import { badge, clear, node, setState } from './dom';
import {
  CAPABILITY_ACTIONS, buildEvents, linkedApprovals, linkedAssessments, requestFailure, relatedEvidence,
  shortHash, workflowLedger,
} from './model';
import { renderQueue, type QueueFilter } from './sections/queue';
import {
  applyActiveFinding, applyComparisonMode, renderDecision, setTechDrawer, type DecisionAttempt,
  type LiveInspection,
} from './sections/decision';
import {
  renderAdvisoryOutput, renderCapabilityOutput, renderSimulationOutput, syncCapabilityControls,
} from './sections/capabilities';
import { renderEvidence, type ChainState } from './sections/evidence';
import { renderContext } from './sections/context';
import { renderInspector } from './sections/inspector';
import { hasContextParam, readContextParam } from '../shared/contextual-navigation';
import {
  scenarios, type Advisory, type CapabilityInfo, type CapabilityResult, type FirewallCheckRow,
  type Inspection, type LedgerEntry, type Scenario, type WorkflowDetail, type WorkspaceServices,
} from './types';

type WorkflowRecord = { detail?: WorkflowDetail; loading?: boolean; error?: string; retryable?: boolean };
type RequestError = { code: string; message: string };

export function mountFirewall(root: HTMLElement, services: WorkspaceServices) {
  const q = <T extends Element>(selector: string) => root.querySelector<T>(selector) as T;
  const api: FirewallApi = createFirewallApi(services);

  const editor = q<HTMLTextAreaElement>('#check-text');
  const inspectButton = q<HTMLButtonElement>('#inspectBtn');
  const resetButton = q<HTMLButtonElement>('#resetBtn');
  const senderInput = q<HTMLInputElement>('#senderInput');
  const subjectInput = q<HTMLInputElement>('#subjectInput');
  const counter = q<HTMLElement>('#charCounter');
  const editorStateLabel = q<HTMLElement>('#editorStateLabel');
  const historySearch = q<HTMLInputElement>('#historySearch');
  const chips = [...root.querySelectorAll<HTMLButtonElement>('[data-scenario]')];
  const aiOutput = q<HTMLElement>('#localExplanation');
  const findings = q<HTMLElement>('[data-fwi-findings]');
  bindAnalyticalNavigation(findings, '[data-fwi-finding]', 'both');
  const modelStatus = q<HTMLElement>('#modelStatusCode');
  const aiState = q<HTMLElement>('[data-fwi-ai-state]');
  const policyForm = q<HTMLFormElement>('[data-fwi-policy-form]');
  const policyOutput = q<HTMLElement>('[data-fwi-policy-output]');
  const policyState = q<HTMLElement>('[data-fwi-policy-state]');
  const simulationForm = q<HTMLFormElement>('[data-fwi-simulation-form]');
  const simulationOutput = q<HTMLElement>('[data-fwi-simulation-output]');
  const simulationState = q<HTMLElement>('[data-fwi-simulation-state]');
  const inspectorSlot = q<HTMLElement>('[data-fwi-inspector-slot]');
  const inspector = q<HTMLElement>('[data-fwi-inspector]');
  const inspectorDialog = q<HTMLDialogElement>('#fwi-inspector-dialog');
  const inspectorOpen = q<HTMLButtonElement>('[data-fwi-inspector-open]');
  const inspectorClose = q<HTMLButtonElement>('[data-fwi-inspector-close]');

  const state = {
    checks: [] as FirewallCheckRow[],
    ledger: [] as LedgerEntry[],
    events: buildEvents([], []),
    selectedId: null as string | null,
    attempt: { state: 'idle' } as DecisionAttempt,
    live: null as LiveInspection | null,
    filter: 'ALL' as QueueFilter,
    loadingQueue: true,
    queueError: null as string | null,
    writable: false,
    capabilities: [] as CapabilityInfo[],
    capabilitiesLoaded: false,
    checkPending: false,
    advisoryBusy: false,
    capabilityBusy: null as string | null,
    policyBusy: false,
    simulationBusy: false,
    chain: { state: 'idle' } as ChainState,
    workflows: new Map<string, WorkflowRecord>(),
    activeFinding: null as number | null,
    compareMode: 'side' as 'side' | 'unified',
    techOpen: false,
    query: '',
  };
  let scenario: Scenario = 'normal';
  let checkOutcomeUnknown = false;
  let queueGeneration = 0;
  let queueStale = false;
  let retry: { request_id: string; text: string; scenario: Scenario } | null = null;
  let initialSelectionDone = false;

  const selectedEvent = () => state.events.find(event => event.id === state.selectedId) ?? null;

  // ── Editor ───────────────────────────────────────────────────────────────
  function updateCounter() {
    const max = editor.maxLength > 0 ? editor.maxLength : 4000;
    counter.textContent = `${editor.value.length} / ${max}`;
  }

  function updateEditorState(text: string) {
    editorStateLabel.textContent = text;
  }

  function clearAiFeedback() {
    clear(aiOutput);
    aiOutput.dataset.state = 'idle';
    setState(aiState, 'idle', 'لم يُطلب تحليل بعد.');
    modelStatus.hidden = true;
    modelStatus.textContent = '';
    modelStatus.dataset.state = '';
  }

  // ── Selection and events ─────────────────────────────────────────────────
  let linkedCheck = readContextParam('firewall', 'check');
  let pendingCheckContext = hasContextParam('check');
  let savedInspection = pendingCheckContext ? null : loadSelection('firewall');
  let restoredEvidence = false;
  let storedCheck = savedInspection?.checkId;
  let storedEvent = savedInspection?.eventId;
  let evidenceLoading = true;
  let evidenceError: string | null = null;
  let evidenceStale = false;
  function rebuildEvents(preferred?: string | null) {
    const previous = state.selectedId;
    state.events = buildEvents(state.checks, state.ledger);
    const linked = state.events.find(event => event.id === linkedCheck);
    if (linked || preferred) { linkedCheck = null; pendingCheckContext = false; }
    const restored = state.events.find(event => event.id === storedEvent || event.checkId === storedCheck);
    if (restored || preferred) { storedCheck = undefined; storedEvent = undefined; }
    const wanted = preferred ?? linked?.id ?? restored?.id ?? previous;
    const exists = Boolean(wanted && state.events.some(event => event.id === wanted));
    state.selectedId = exists ? wanted : null;

    if (!exists) {
      state.live = null;
      state.activeFinding = null;
    }
  }

  function selectEvent(id: string | null) {
    pendingCheckContext = false;
    linkedCheck = null;
    storedCheck = undefined;
    storedEvent = undefined;
    savedInspection = null;
    const next = state.events.find(event => event.id === id);
    saveSelection('firewall', next ? { checkId: next.checkId ?? '', eventId: next.id } : null);
    if (id === state.selectedId) return;
    state.selectedId = id;
    state.attempt = { state: 'idle' };
    state.activeFinding = null;
    clearAiFeedback();
    renderAll();
    const event = selectedEvent();
    if (event?.workflowId) void loadWorkflow(event.workflowId);
  }

  function loadScenario(key: Scenario, resetContext = true) {
    scenario = key;
    const fixture = scenarios[key];
    senderInput.value = fixture.sender;
    subjectInput.value = fixture.subject;
    editor.value = fixture.text;
    for (const chip of chips) {
      const active = chip.dataset.scenario === key;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
    retry = null;
    state.live = null;
    state.selectedId = null;
    if (resetContext) {
      storedCheck = undefined;
      storedEvent = undefined;
      savedInspection = null;
      linkedCheck = null;
      pendingCheckContext = false;
      saveSelection('firewall', null);
    }
    state.attempt = { state: 'idle' };
    state.activeFinding = null;
    updateCounter();
    updateEditorState(state.writable ? 'الحالة: جاهز للتحرير' : 'الحالة: قراءة فقط');
    clearAiFeedback();
    renderAll();
  }

  // ── Checks ───────────────────────────────────────────────────────────────
  async function loadChecks(options: { silent?: boolean } = {}) {
    const generation = ++queueGeneration;
    if (!options.silent) {
      state.loadingQueue = !state.checks.length;
      state.queueError = null;
      renderAll();
    }
    try {
      const checks = await api.listChecks();
      if (generation !== queueGeneration) return;
      state.checks = checks;
      queueStale = false;
      state.queueError = null;
      state.loadingQueue = false;
      rebuildEvents();
      if (!initialSelectionDone && !options.silent && state.events.length && !state.selectedId && !pendingCheckContext && !storedCheck && !storedEvent) {
        state.selectedId = state.events[0].id;
        initialSelectionDone = true;
      }
      renderAll();
      const event = selectedEvent();
      if (event?.workflowId) void loadWorkflow(event.workflowId);
    } catch (error) {
      if (generation !== queueGeneration) return;
      state.loadingQueue = false;
      const retained = canRetryRead(error) && state.checks.length > 0;
      queueStale = retained;
      if (!retained) {
        state.checks = [];
        state.live = null;
        rebuildEvents();
      }
      state.queueError = retained
        ? 'تعذر تحديث الفحوص. تظهر آخر قائمة مقروءة.'
        : requestFailure(error).message;
      renderAll();
    }
  }

  function optimisticCheck(result: Inspection): FirewallCheckRow {
    return {
      id: result.operation_id,
      action: result.check.action,
      rule_id: result.check.rule_id,
      rule_version: result.check.rule_version,
      reason: result.check.reason,
      created_at: result.checked_at,
    };
  }

  async function runCheck() {
    if (!state.writable || state.checkPending || checkOutcomeUnknown) return;
    const text = editor.value;
    if (!text.trim()) {
      state.attempt = { state: 'empty', message: 'أدخل نصًا في المحرر لبدء الفحص.' };
      state.selectedId = null;
      state.live = null;
      state.activeFinding = null;
      renderAll();
      editor.focus();
      return;
    }
    if (!retry || retry.text !== text || retry.scenario !== scenario) {
      retry = { request_id: crypto.randomUUID(), text, scenario };
    }
    const request = retry;
    const publishStoryUpdate = (phase: 'pending' | 'result' | 'error', result?: Inspection) => {
      if (text !== scenarios[request.scenario].text) return;
      root.dispatchEvent(new CustomEvent('governance:inspection', {
        detail: { scenario: request.scenario, requestId: request.request_id, phase, action: result?.check.action, checkId: result?.operation_id },
      }));
    };
    state.checkPending = true;
    state.attempt = { state: 'pending' };
    state.selectedId = null;
    state.live = null;
    state.activeFinding = null;
    updateEditorState('الحالة: جارٍ الفحص');
    renderAll();
    publishStoryUpdate('pending');
    try {
      const result = await api.createCheck(
        { text, request_id: request.request_id, workflow_id: undefined, scenario },
        AbortSignal.timeout(15_000),
      );
      retry = null;
      state.checkPending = false;
      state.attempt = { state: 'idle' };
      state.live = { operationId: result.operation_id, original: text, inspection: result };
      state.selectedId = result.operation_id;
      state.checks = [optimisticCheck(result), ...state.checks.filter(check => check.id !== result.operation_id)];
      rebuildEvents(result.operation_id);
      updateEditorState('الحالة: اكتمل الفحص');
      renderAll();
      publishStoryUpdate('result', result);
      try { await services.refresh(); } catch { /* parent refresh is best-effort */ }
    } catch (error) {
      const failure = requestFailure(error);
      state.checkPending = false;
      checkOutcomeUnknown = error instanceof LabRequestError && error.unknownOutcome;
      if (checkOutcomeUnknown) void services.refresh().catch(() => {});
      const isNetwork = !checkOutcomeUnknown && failure.code === 'NETWORK';
      state.attempt = isNetwork
        ? { state: 'network', code: failure.code, message: failure.message }
        : { state: 'error', code: failure.code, message: failure.message };
      if (failure.code === 'TRIAL_READ_ONLY') applyWritable(false);
      if (!checkOutcomeUnknown && !['NETWORK', 'TIMEOUT', 'ERROR', 'RATE_LIMITED'].includes(failure.code)) retry = null;
      updateEditorState('الحالة: بقي النص في المحرر');
      renderAll();
      publishStoryUpdate('error');
    }
  }

  async function copyRedacted() {
    const text = state.live?.inspection.redacted_text;
    const button = q<HTMLButtonElement>('#copySanitizedBtn');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'تم النسخ';
    } catch {
      button.textContent = 'تعذّر النسخ';
    }
    window.setTimeout(() => { button.textContent = 'نسخ النص المنقح'; }, 1400);
  }

  // ── Governed AI capabilities ─────────────────────────────────────────────
  async function runAdvisory() {
    const event = selectedEvent();
    const checkId = event?.checkId;
    if (!checkId || !state.writable || state.advisoryBusy || state.capabilityBusy) return;
    state.advisoryBusy = true;
    modelStatus.hidden = true;
    setState(aiState, 'loading', 'جارٍ طلب شرح استشاري محكوم…');
    clear(aiOutput);
    aiOutput.dataset.state = 'loading';
    aiOutput.append(node('p', 'fwi-empty-note', 'جارٍ انتظار استجابة النموذج عبر بوابة الذكاء…'));
    renderAll();
    try {
      const result = await services.post<Advisory>('firewall-advisory', { operation_id: checkId }, AbortSignal.timeout(45_000));
      if (selectedEvent()?.checkId !== checkId) return;
      const provider = result.intelligence?.inference?.provider ?? 'groq';
      modelStatus.hidden = false;
      modelStatus.textContent = provider.toUpperCase();
      modelStatus.dataset.state = 'ready';
      renderAdvisoryOutput(aiOutput, result, services.openEvidence);
      setState(aiState, 'complete', 'استُلم شرح استشاري موثّق. القرار الحتمي أعلاه لم يتغير.');
      try { await services.refresh(); } catch { /* best effort */ }
    } catch (error) {
      if (selectedEvent()?.checkId !== checkId) return;
      const failure = requestFailure(error);
      modelStatus.hidden = false;
      modelStatus.textContent = failure.code;
      modelStatus.dataset.state = 'error';
      clear(aiOutput);
      aiOutput.dataset.state = 'error';
      aiOutput.append(node('p', 'fwi-empty-note', failure.code === 'PROCESSING_ENVELOPE_NOT_APPROVED'
        ? 'المعالجة بالنموذج تنتظر اعتماد سياسة البيانات. لم تُرسل أي بيانات.'
        : failure.message));
      setState(aiState, 'error', 'التحليل الاستشاري غير متاح. القرار الحتمي أعلاه لم يتغير.');
      if (failure.code === 'TRIAL_READ_ONLY') applyWritable(false);
    } finally {
      state.advisoryBusy = false;
      renderAll();
    }
  }

  async function runCapability(capabilityId: string) {
    const event = selectedEvent();
    const checkId = event?.checkId;
    if (!checkId || !state.writable || state.advisoryBusy || state.capabilityBusy) return;
    state.capabilityBusy = capabilityId;
    modelStatus.hidden = true;
    const label = CAPABILITY_ACTIONS[capabilityId]?.action ?? capabilityId;
    setState(aiState, 'loading', `جارٍ تنفيذ: ${label}…`);
    clear(aiOutput);
    aiOutput.dataset.state = 'loading';
    aiOutput.append(node('p', 'fwi-empty-note', 'جارٍ انتظار استجابة القدرة عبر البوابة المحكومة…'));
    renderAll();
    try {
      const result = await api.runCapability(
        { capability_id: capabilityId, resource_id: checkId },
        AbortSignal.timeout(45_000),
      );
      if (selectedEvent()?.checkId !== checkId) return;
      const provider = result.intelligence?.inference?.provider ?? (result.mode === 'DETERMINISTIC' ? 'deterministic' : 'groq');
      if (result.model || result.mode === 'DETERMINISTIC') {
        modelStatus.hidden = false;
        modelStatus.textContent = result.mode === 'DETERMINISTIC' ? 'DETERMINISTIC' : provider.toUpperCase();
        modelStatus.dataset.state = 'ready';
      }
      renderCapabilityOutput(aiOutput, capabilityId, result, services.openEvidence);
      setState(aiState, 'complete', 'نتيجة استشارية موثّقة. القرار الحتمي لم يتغير.');
      try { await services.refresh(); } catch { /* best effort */ }
    } catch (error) {
      if (selectedEvent()?.checkId !== checkId) return;
      const failure = requestFailure(error);
      modelStatus.hidden = false;
      modelStatus.textContent = failure.code;
      modelStatus.dataset.state = 'error';
      clear(aiOutput);
      aiOutput.dataset.state = 'error';
      const head = node('div', 'fwi-ai-result__head');
      head.append(node('strong', '', label), badge('تعذّر التنفيذ', 'danger'));
      aiOutput.append(head, node('p', 'fwi-empty-note', failure.message));
      setState(aiState, 'error', 'تعذّر تنفيذ القدرة. القرار الحتمي لم يتغير.');
      if (failure.code === 'TRIAL_READ_ONLY') applyWritable(false);
    } finally {
      state.capabilityBusy = null;
      renderAll();
    }
  }

  function setFormDisabled(form: HTMLFormElement, disabled: boolean): void {
    for (const control of form.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('button, input, textarea, select')) {
      control.disabled = disabled;
    }
  }

  policyForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (state.policyBusy) return;
    const data = new FormData(policyForm);
    const description = String(data.get('description') ?? '').trim();
    const strictness = String(data.get('strictness') ?? 'MEDIUM');
    const field = policyForm.elements.namedItem('description') as HTMLTextAreaElement | null;
    field?.removeAttribute('aria-invalid');
    if (description.length < 2 || description.length > 600) {
      field?.setAttribute('aria-invalid', 'true');
      setState(policyState, 'error', 'وصف المتطلب من 2 إلى 600 حرفًا.');
      field?.focus();
      return;
    }
    state.policyBusy = true;
    setFormDisabled(policyForm, true);
    setState(policyState, 'loading', 'جارٍ توليد مسودة استشارية…');
    clear(policyOutput);
    try {
      const result = await api.runCapability({ capability_id: 'E-FW-02', description, strictness }, AbortSignal.timeout(45_000));
      renderCapabilityOutput(policyOutput, 'E-FW-02', result, services.openEvidence);
      setState(policyState, 'complete', 'استُلمت مسودة استشارية. لم تُنشر ولم تُفعّل.');
      try { await services.refresh(); } catch { /* best effort */ }
    } catch (error) {
      const failure = requestFailure(error);
      setState(policyState, 'error', failure.message);
      clear(policyOutput);
      policyOutput.dataset.state = 'error';
      if (failure.code === 'TRIAL_READ_ONLY') applyWritable(false);
    } finally {
      state.policyBusy = false;
      setFormDisabled(policyForm, false);
      renderAll();
    }
  });

  simulationForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (state.simulationBusy) return;
    const data = new FormData(simulationForm);
    const name = String(data.get('name') ?? '').trim();
    const effect = String(data.get('effect') ?? '');
    const rawTerms = String(data.get('match_terms') ?? '');
    const terms = rawTerms.split(/[,،\n]/).map(term => term.trim()).filter(Boolean);
    const nameField = simulationForm.elements.namedItem('name') as HTMLInputElement | null;
    const termsField = simulationForm.elements.namedItem('match_terms') as HTMLTextAreaElement | null;
    nameField?.removeAttribute('aria-invalid');
    termsField?.removeAttribute('aria-invalid');
    if (!/^[a-z0-9][a-z0-9-]{2,59}$/.test(name)) {
      nameField?.setAttribute('aria-invalid', 'true');
      setState(simulationState, 'error', 'اسم مسودة القاعدة يجب أن يكون slug صغيرًا (3–60).');
      nameField?.focus();
      return;
    }
    if (!terms.length) {
      termsField?.setAttribute('aria-invalid', 'true');
      setState(simulationState, 'error', 'أدخل عبارة مطابقة واحدة على الأقل.');
      termsField?.focus();
      return;
    }
    if (terms.length > 5 || terms.some(term => term.length < 2 || term.length > 60)) {
      termsField?.setAttribute('aria-invalid', 'true');
      setState(simulationState, 'error', 'المسموح من 1 إلى 5 عبارات، وكل عبارة بين 2 و60 حرفًا.');
      termsField?.focus();
      return;
    }
    state.simulationBusy = true;
    setFormDisabled(simulationForm, true);
    setState(simulationState, 'loading', 'جارٍ تشغيل المحاكاة الحتمية…');
    clear(simulationOutput);
    try {
      const result = await api.runCapability(
        { capability_id: 'E-FW-05', draft_policy: { name, effect, match_terms: terms } },
        AbortSignal.timeout(30_000),
      );
      renderSimulationOutput(simulationOutput, result as CapabilityResult, services.openEvidence);
      setState(simulationState, 'complete', 'اكتملت المحاكاة الحتمية. السياسة النشطة لم تتغير.');
      try { await services.refresh(); } catch { /* best effort */ }
    } catch (error) {
      const failure = requestFailure(error);
      setState(simulationState, 'error', failure.message);
      clear(simulationOutput);
      simulationOutput.dataset.state = 'error';
    } finally {
      state.simulationBusy = false;
      setFormDisabled(simulationForm, false);
      renderAll();
    }
  });

  // ── Evidence verification + workflow context ─────────────────────────────
  async function verifyChain() {
    if (state.chain.state === 'loading') return;
    state.chain = { state: 'loading' };
    renderAll();
    try {
      const result = await api.verifyLedger();
      state.chain = { state: 'done', result };
    } catch (error) {
      state.chain = { state: 'error', message: requestFailure(error).message };
    }
    renderAll();
  }

  async function loadWorkflow(workflowId: string, force = false) {
    const record = state.workflows.get(workflowId);
    if (record?.loading || (!force && record?.detail && !record.error)) return;
    const pending = { detail: record?.detail, loading: true };
    state.workflows.set(workflowId, pending);
    const isSelected = () => selectedEvent()?.workflowId === workflowId;
    if (isSelected()) renderAll();
    try {
      const detail = await api.workflow(workflowId);
      if (state.workflows.get(workflowId) !== pending) return;
      state.workflows.set(workflowId, { detail });
    } catch (error) {
      if (state.workflows.get(workflowId) !== pending) return;
      state.workflows.set(workflowId, {
        detail: canRetryRead(error) ? record?.detail : undefined,
        error: requestFailure(error).message,
        retryable: canRetryRead(error),
      });
    }
    if (isSelected()) renderAll();
  }

  // ── Inspector drawer ─────────────────────────────────────────────────────
  const narrowQuery = window.matchMedia('(max-width: 1239px)');
  let restoreInspectorOnNarrow = false;

  function syncInspectorMode() {
    const open = narrowQuery.matches;
    inspectorOpen.hidden = !open;
    if (open && !inspectorDialog.open && inspector.contains(document.activeElement)) {
      inspectorOpen.focus({ preventScroll: true });
    }
    if (!open && inspectorDialog.open) {
      const active = document.activeElement;
      const scroll = inspectorDialog.scrollTop;
      inspectorDialog.close();
      inspectorSlot.append(inspector);
      inspector.scrollTop = scroll;
      const target = active instanceof HTMLElement && inspector.contains(active) && active !== inspectorClose
        ? active : inspector.querySelector<HTMLElement>('[data-fwi-inspector-focus]');
      if (target?.getClientRects().length) target.focus({ preventScroll: true });
    } else if (!open && inspector.parentElement !== inspectorSlot) {
      inspectorSlot.append(inspector);
    }
    if (open && restoreInspectorOnNarrow && !inspectorDialog.open) {
      openInspector();
      return;
    }
    inspectorOpen.setAttribute('aria-expanded', String(inspectorDialog.open));
    inspectorClose.hidden = !inspectorDialog.open;
  }

  function openInspector() {
    if (!narrowQuery.matches || inspectorDialog.open) return;
    restoreInspectorOnNarrow = true;
    const scroll = inspector.scrollTop;
    if (inspector.parentElement !== inspectorDialog) inspectorDialog.append(inspector);
    if (!inspectorDialog.open) inspectorDialog.showModal();
    inspectorDialog.scrollTop = scroll;
    inspector.querySelector<HTMLElement>('[data-fwi-inspector-focus]')?.focus({ preventScroll: true });
    syncInspectorMode();
  }

  function closeInspector() {
    restoreInspectorOnNarrow = false;
    if (inspectorDialog.open) inspectorDialog.close();
    syncInspectorMode();
  }

  inspectorDialog.addEventListener('cancel', () => { restoreInspectorOnNarrow = false; });
  inspectorDialog.addEventListener('close', () => {
    if (inspectorDialog.open) return;
    if (narrowQuery.matches) restoreInspectorOnNarrow = false;
    if (inspector.parentElement !== inspectorSlot) {
      const scroll = inspectorDialog.scrollTop;
      inspectorSlot.append(inspector);
      inspector.scrollTop = scroll;
    }
    syncInspectorMode();
    if (document.activeElement === document.body || document.activeElement === inspectorClose) {
      const fallback = inspectorOpen.hidden ? editor : inspectorOpen;
      fallback.focus({ preventScroll: true });
    }
  });
  narrowQuery.addEventListener('change', () => syncInspectorMode());

  // ── Rendering ────────────────────────────────────────────────────────────
  function renderAll(): void {
    const restoreInspector = captureResourceView(inspector, 'data-fwi-inspector-action');
    const dialogScroll = inspectorDialog.scrollTop;
    const queueRoot = root.querySelector<HTMLElement>('[data-fwi-queue]');
    const decisionRoot = root.querySelector<HTMLElement>('[data-fwi-decision]');
    const aiRoot = root.querySelector<HTMLElement>('[data-fwi-ai]');
    const evidenceRoot = root.querySelector<HTMLElement>('#fwi-evidence-panel');
    const contextRoot = root.querySelector<HTMLElement>('#fwi-context-panel');
    const toolbarStatus = root.querySelector<HTMLElement>('[data-fwi-status]');
    const modeChip = root.querySelector<HTMLElement>('[data-fwi-mode]');

    const event = selectedEvent();
    const workflowRecord = event?.workflowId ? state.workflows.get(event.workflowId) : undefined;
    const workflowDetail = workflowRecord?.detail ?? null;

    if (queueRoot) {
      renderQueue(queueRoot, {
        events: state.events,
        selectedId: state.selectedId,
        filter: state.filter,
        query: state.query,
        loading: state.loadingQueue,
        error: state.queueError,
        stale: queueStale,
      });
    }
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-fwi-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.fwiFilter === state.filter));
    }

    if (decisionRoot) {
      renderDecision(decisionRoot, {
        event: state.attempt.state === 'idle' ? event : null,
        live: state.live,
        attempt: state.attempt,
        compareMode: state.compareMode,
        activeFinding: state.activeFinding,
      });
      setTechDrawer(decisionRoot, state.techOpen);
      applyActiveFinding(decisionRoot, state.activeFinding);
      applyComparisonMode(decisionRoot, state.compareMode);
    }

    if (aiRoot) {
      syncCapabilityControls(aiRoot, {
        hasEvent: Boolean(event?.checkId),
        writable: state.writable,
        capabilityBusy: state.capabilityBusy,
        advisoryBusy: state.advisoryBusy,
        capabilities: state.capabilities,
      });
    }

    if (evidenceRoot) {
      const restoreEvidence = !restoredEvidence && !evidenceLoading && !evidenceError && event && savedInspection
        && (event.id === savedInspection.eventId || event.checkId === savedInspection.checkId);
      renderEvidence(evidenceRoot, {
        event,
        records: event ? relatedEvidence(event, state.ledger) : [],
        loading: evidenceLoading,
        error: evidenceError,
        stale: evidenceStale,
        restoredEvidenceIds: restoreEvidence ? savedInspection?.evidenceIds : undefined,
        chain: state.chain,
      });
      if (restoreEvidence) restoredEvidence = true;
    }

    if (contextRoot && event) {
      const risk = linkedAssessments(event, state.ledger);
      const approvals = linkedApprovals(event, state.ledger);
      const chronologyMap = new Map<string, LedgerEntry>();
      for (const entry of [...relatedEvidence(event, state.ledger), ...workflowLedger(event, state.ledger)]) {
        chronologyMap.set(entry.id ?? `${entry.sequence_no ?? 0}:${entry.hash}`, entry);
      }
      const chronology = [...chronologyMap.values()].sort((left, right) => (left.sequence_no ?? 0) - (right.sequence_no ?? 0));
      renderContext(contextRoot, {
        event,
        workflow: workflowDetail,
        workflowLoading: workflowRecord?.loading === true,
        workflowError: workflowRecord?.error ?? null,
        workflowRetryable: workflowRecord?.retryable ?? false,
        risk,
        approvals,
        ledger: chronology,
        loading: state.loadingQueue,
        error: state.queueError,
      });
    } else if (contextRoot) {
      renderContext(contextRoot, {
        event: null,
        workflow: null,
        workflowLoading: false,
        workflowError: null,
        risk: [],
        approvals: [],
        ledger: [],
        loading: state.loadingQueue,
        error: state.queueError,
      });
    }

    const directRisk = event ? linkedAssessments(event, state.ledger)[0] : null;
    const directApproval = event ? linkedApprovals(event, state.ledger)[0] : null;
    const workflowAssessment = workflowDetail?.assessments?.[0] ?? null;
    const riskLevel = directRisk?.riskLevel ?? workflowAssessment?.risk_level ?? null;
    const riskScore = directRisk?.score ?? (typeof workflowAssessment?.score === 'number' ? workflowAssessment.score : null);
    renderInspector(root, {
      event: state.attempt.state === 'idle' ? event : null,
      writable: state.writable,
      busy: state.advisoryBusy ? 'advisory' : state.capabilityBusy,
      capabilitiesLoaded: state.capabilitiesLoaded,
      relatedCount: event ? relatedEvidence(event, state.ledger).length : 0,
      riskLevel,
      riskScore,
      approvalStatus: approvalSummary(event, state.ledger),
      workflowState: workflowDetail?.workflow.state ?? null,
      assessmentId: directRisk?.assessmentId ?? workflowAssessment?.id ?? null,
      approvalId: directApproval?.approvalId ?? workflowDetail?.approvals?.[0]?.id ?? null,
    });

    if (modeChip) modeChip.textContent = state.writable ? 'مساحة قابلة للكتابة' : 'قراءة فقط';

    if (toolbarStatus) {
      if (state.loadingQueue) setState(toolbarStatus, 'loading', 'جارٍ قراءة بيانات جدار الحماية…');
      else if (state.queueError) setState(toolbarStatus, 'error', 'تعذّرت قراءة أحداث جدار الحماية من الخادم.');
      else if (pendingCheckContext) setState(toolbarStatus, 'empty', 'الفحص المحدد في الرابط غير متاح ضمن البيانات المحمّلة.');
      else if (event) setState(toolbarStatus, 'complete', `الحدث المحدد: ${event.action} · ${shortHash(event.checkId ?? event.id, 8)}`);
      else setState(toolbarStatus, 'idle', state.events.length ? `${state.events.length} حدثًا محمّلًا · لم يُحدَّد حدث` : 'لا توجد أحداث أمنية مسجلة بعد');
    }

    editor.readOnly = !state.writable || state.checkPending;
    inspectButton.disabled = !state.writable || state.checkPending || checkOutcomeUnknown;
    resetButton.disabled = state.checkPending;
    for (const chip of chips) chip.disabled = state.checkPending;

    syncInspectorMode();
    restoreInspector();
    inspectorDialog.scrollTop = dialogScroll;
  }

  function approvalSummary(event: ReturnType<typeof selectedEvent>, ledger: LedgerEntry[]): string | null {
    if (!event) return null;
    const approvals = linkedApprovals(event, ledger);
    const first = approvals[0];
    const payload = first?.entry.payload as Record<string, unknown> | undefined;
    const status = payload && typeof payload.status === 'string' ? payload.status : null;
    if (status) return approvalStatusTextLabel(status);
    const record = event.workflowId ? state.workflows.get(event.workflowId) : undefined;
    const workflowApproval = record?.detail?.approvals?.[0];
    if (workflowApproval) {
      return approvalStatusTextLabel(String(workflowApproval.derived_status ?? workflowApproval.status ?? 'PENDING'));
    }
    return null;
  }

  function approvalStatusTextLabel(status: string): string {
    if (status === 'PENDING') return 'بانتظار المراجعة';
    if (status === 'APPROVED') return 'معتمد';
    if (status === 'REJECTED') return 'مرفوض';
    if (status === 'EXPIRED') return 'منتهي الصلاحية';
    if (status === 'CANCELLED') return 'ملغى';
    if (status === 'EXECUTED') return 'منفَّذ';
    return status;
  }

  // ── Events: wiring ───────────────────────────────────────────────────────
  inspectButton.addEventListener('click', () => { void runCheck(); });
  resetButton.addEventListener('click', () => { loadScenario('normal'); state.compareMode = 'side'; renderAll(); });
  for (const chip of chips) {
    chip.addEventListener('click', () => loadScenario(chip.dataset.scenario as Scenario));
  }
  editor.addEventListener('input', () => {
    retry = null;
    updateCounter();
    updateEditorState('الحالة: قيد التحرير');
    if (state.live || state.selectedId) {
      state.live = null;
      state.selectedId = null;
      saveSelection('firewall', null);
      state.activeFinding = null;
      state.attempt = { state: 'idle' };
      clearAiFeedback();
      renderAll();
    }
  });
  historySearch.addEventListener('input', () => {
    state.query = historySearch.value;
    const queueRoot = root.querySelector<HTMLElement>('[data-fwi-queue]');
    if (queueRoot) {
      renderQueue(queueRoot, {
        events: state.events,
        selectedId: state.selectedId,
        filter: state.filter,
        query: state.query,
        loading: state.loadingQueue,
        error: state.queueError,
        stale: queueStale,
      });
    }
  });

  root.addEventListener('click', event => {
    const target = event.target as Element | null;
    if (!target) return;

    const evidenceTarget = target.closest<HTMLElement>('[data-fwi-evidence]');
    if (evidenceTarget) {
      event.preventDefault();
      const hash = evidenceTarget.dataset.fwiEvidence;
      if (hash) services.openEvidence(hash);
      return;
    }
    const select = target.closest<HTMLElement>('[data-fwi-select]');
    if (select) {
      selectEvent(select.dataset.fwiSelect ?? null);
      return;
    }
    const filterButton = target.closest<HTMLButtonElement>('[data-fwi-filter]');
    if (filterButton) {
      state.filter = (filterButton.dataset.fwiFilter ?? 'ALL') as QueueFilter;
      renderAll();
      return;
    }
    const findingButton = target.closest<HTMLButtonElement>('[data-fwi-finding]');
    if (findingButton) {
      const index = Number(findingButton.dataset.fwiFinding);
      const next = state.activeFinding === index ? null : index;
      state.activeFinding = Number.isFinite(next) ? next : null;
      applyActiveFinding(root, state.activeFinding);
      return;
    }
    if (target.closest('[data-fwi-refresh]')) {
      void services.refresh().catch(() => {});
      return;
    }
    const evidenceToggle = target.closest<HTMLButtonElement>('[data-fwi-evidence-toggle]');
    if (evidenceToggle) {
      const expanded = evidenceToggle.getAttribute('aria-expanded') === 'true';
      evidenceToggle.setAttribute('aria-expanded', String(!expanded));
      const detailId = evidenceToggle.getAttribute('aria-controls');
      const detail = detailId ? root.querySelector<HTMLElement>(`#${detailId}`) : null;
      if (detail) {
        detail.hidden = expanded;
        if (expanded) cancelAigasReveal(detail);
        else revealAigasSurface(detail);
      }
      return;
    }
    if (target.closest('[data-fwi-verify]')) {
      void verifyChain();
      return;
    }
    const advisoryButton = target.closest<HTMLButtonElement>('[data-fwi-advisory]');
    if (advisoryButton) {
      void runAdvisory();
      return;
    }
    const capabilityButton = target.closest<HTMLButtonElement>('[data-fwi-capability]');
    if (capabilityButton) {
      void runCapability(capabilityButton.dataset.fwiCapability ?? '');
      return;
    }
    const inspectorAction = target.closest<HTMLButtonElement>('[data-fwi-inspector-action]');
    if (inspectorAction) {
      handleInspectorAction(inspectorAction.dataset.fwiInspectorAction ?? '');
      return;
    }
    const prefill = target.closest<HTMLElement>('[data-fwi-sim-prefill]');
    if (prefill) {
      prefillSimulation(prefill.dataset.fwiSimPrefill ?? '');
      return;
    }
    if (target.closest('#toggleTechMetaBtn')) {
      state.techOpen = !state.techOpen;
      setTechDrawer(root, state.techOpen);
      return;
    }
    const workflowRetry = target.closest<HTMLElement>('[data-fwi-workflow-retry]');
    if (workflowRetry) {
      void loadWorkflow(workflowRetry.dataset.fwiWorkflowRetry ?? '', true);
      return;
    }
    if (target.closest('#viewSideBtn')) {
      state.compareMode = 'side';
      applyComparisonMode(root, 'side');
      return;
    }
    if (target.closest('#viewUnifiedBtn')) {
      state.compareMode = 'unified';
      applyComparisonMode(root, 'unified');
      return;
    }
    if (target.closest('#copySanitizedBtn')) {
      void copyRedacted();
      return;
    }
    if (target.closest('[data-fwi-inspector-open]')) {
      openInspector();
      return;
    }
    if (target.closest('[data-fwi-inspector-close]')) {
      closeInspector();
      return;
    }
  });

  function focusField(form: HTMLFormElement, name: string): void {
    const field = form.elements.namedItem(name);
    if (field && 'focus' in field && typeof (field as HTMLElement).focus === 'function') {
      (field as HTMLElement).focus();
    }
  }

  function handleInspectorAction(action: string): void {
    if (action === 'advisory') { void runAdvisory(); return; }
    if (action === 'E-FW-01' || action === 'E-FW-03' || action === 'E-FW-04') { void runCapability(action); return; }
    closeInspector();
    if (action === 'policy-focus') {
      setState(policyState, 'idle', 'أكمل وصف المتطلب ثم اطلب المسودة الاستشارية.');
      focusField(policyForm, 'description');
      return;
    }
    if (action === 'simulation-focus') {
      setState(simulationState, 'idle', 'أدخل مسودة القاعدة وعبارات المطابقة ثم شغّل المحاكاة الحتمية.');
      focusField(simulationForm, 'name');
    }
  }

  function prefillSimulation(raw: string): void {
    try {
      const data = JSON.parse(raw) as { name?: unknown; effect?: unknown };
      if (typeof data.name === 'string') {
        const nameField = simulationForm.elements.namedItem('name') as HTMLInputElement | null;
        if (nameField) nameField.value = data.name;
      }
      if (typeof data.effect === 'string') {
        const effectField = simulationForm.elements.namedItem('effect') as HTMLSelectElement | null;
        if (effectField) effectField.value = data.effect;
      }
      setState(simulationState, 'idle', 'عُبّئ اسم المسودة وأثرها من المسودة الاستشارية. أكمل عبارات المطابقة ثم شغّل المحاكاة.');
      focusField(simulationForm, 'match_terms');
    } catch {
      setState(simulationState, 'error', 'تعذّرت قراءة بيانات المسودة لتعمئتها في المحاكاة.');
    }
  }

  // ── Public API used by LabApp ────────────────────────────────────────────
  function applyWritable(value: boolean) {
    state.writable = value;
    if (!state.checkPending) updateEditorState(value ? 'الحالة: جاهز للتحرير' : 'الحالة: قراءة فقط');
    renderAll();
  }

  const catalogStatus = q<HTMLElement>('[data-fwi-catalog-state]');
  const catalogRetry = q<HTMLButtonElement>('[data-fwi-catalog-retry]');
  let catalogLoading = false;
  let catalogRetryAt = 0;
  async function loadCapabilities(recovering = false) {
    if (catalogLoading) return;
    catalogLoading = true;
    catalogRetry.setAttribute('aria-disabled', 'true');
    setState(catalogStatus, recovering ? 'recovering' : 'loading', 'جارٍ قراءة كتالوج قدرات جدار الحماية…');
    try {
      const catalog = await api.listCapabilities();
      const list = Array.isArray(catalog?.capabilities) ? catalog.capabilities : [];
      state.capabilities = list.filter(item => item.product === 'firewall');
      state.capabilitiesLoaded = true;
      setState(catalogStatus, 'ready', recovering ? 'اكتملت إعادة قراءة كتالوج القدرات.' : '');
      catalogRetry.hidden = true;
    } catch (error) {
      state.capabilitiesLoaded = false;
      catalogRetryAt = error instanceof LabRequestError ? error.retryAt ?? 0 : 0;
      catalogRetry.hidden = !canRetryRead(error);
      const failure = requestFailure(error);
      setState(catalogStatus, error instanceof LabRequestError && [401, 403].includes(error.status ?? 0)
        ? 'restricted' : 'error', failure.message);
    } finally {
      catalogLoading = false;
      catalogRetry.removeAttribute('aria-disabled');
    }
    renderAll();
  }

  window.addEventListener('pagehide', () => {
    const event = selectedEvent();
    if (!event || root.closest('[hidden]')) return;
    const evidenceIds = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-evidence-id][aria-expanded="true"]'),
      toggle => toggle.dataset.evidenceId ?? '');
    saveSelection('firewall', { checkId: event.checkId ?? '', eventId: event.id, evidenceIds,
      inspectorScroll: inspectorDialog.open ? inspectorDialog.scrollTop : inspector.scrollTop });
  });

  catalogRetry.addEventListener('click', async () => {
    if (catalogLoading || Date.now() < catalogRetryAt) return;
    const restore = captureRecoveryFocus(catalogRetry);
    try {
      await loadCapabilities(true);
    } finally {
      catalogStatus.tabIndex = -1;
      restore(catalogRetry, catalogStatus);
    }
  });

  // Initial paint
  loadScenario('normal', false);
  void loadCapabilities();
  const initialChecks = loadChecks();
  root.dataset.firewallReady = 'ready';

  return {
    initialChecks,
    finishContextRestore(inspectorWasOpen: boolean) {
      const event = selectedEvent();
      if (pendingCheckContext) return;
      if (!event) {
        if (savedInspection && !state.queueError && !evidenceError) {
          setState(root.querySelector<HTMLElement>('[data-fwi-status]'), 'empty', 'الفحص المحفوظ غير متاح ضمن السجلات الحالية.');
        }
        return;
      }
      if (inspectorWasOpen && savedInspection && (event.id === savedInspection.eventId || event.checkId === savedInspection.checkId)) openInspector();
      if (savedInspection && (event.id === savedInspection.eventId || event.checkId === savedInspection.checkId)) {
        if (inspectorDialog.open) inspectorDialog.scrollTop = savedInspection.inspectorScroll ?? 0;
        else inspector.scrollTop = savedInspection.inspectorScroll ?? 0;
        savedInspection = null;
      }
    },
    setRecoveryLock(locked: boolean) {
      if (checkOutcomeUnknown === locked) return;
      checkOutcomeUnknown = locked;
      if (!locked && state.attempt.state === 'error') {
        state.attempt = { state: 'idle' };
        retry = null;
      }
      renderAll();
    },
    async refreshChecks() {
      const queue = root.querySelector<HTMLElement>('#historyList');
      queue?.setAttribute('aria-busy', 'true');
      if (queue) queue.dataset.presentationState = 'refreshing';
      try {
        await loadChecks({ silent: true });
      } finally {
        queue?.removeAttribute('aria-busy');
        if (queue) delete queue.dataset.presentationState;
      }
    },
    setWritable: applyWritable,
    setHistory(entries: LedgerEntry[], error: string | null = null, stale = false) {
      evidenceStale = stale;
      evidenceLoading = false;
      evidenceError = error;
      state.ledger = entries.slice().reverse();
      rebuildEvents();
      renderAll();
      const event = selectedEvent();
      if (event?.workflowId) void loadWorkflow(event.workflowId);
    },
  };
}
