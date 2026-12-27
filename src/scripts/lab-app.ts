import { canRetryRead, captureRecoveryFocus, captureResourceView, commandOperation, LabRequestError, mayHaveRecordedWrite, recordsOperation, responseFailure } from '../features/governance-lab/shared/interaction';
import { cancelAigasReveal, revealAigasSurface } from './aigas-motion';
import { loadSelection, MAX_PENDING_WRITES, saveSelection, setSelectionNamespace } from '../features/governance-lab/shared/selection-store';
import type { ResourceState } from '../features/governance-lab/risk-engine/types';
import { restoreWorkspacePreferences, toggleWorkspaceTheme } from './workspace-preferences';
import { labRouteForSlug } from '../shared/lab-routes.mjs';
import { mountFirewall } from '../features/governance-lab/firewall/controller';
import { mountHumanGate } from '../features/governance-lab/human-gate/controller';
import { mountKernel } from '../features/governance-lab/kernel/controller';
import { mountCapabilities } from '../features/governance-lab/capabilities/controller';
import { mountInformationRequest } from '../features/governance-lab/human-gate/information-request';
import { mountLedger } from '../features/governance-lab/ledger/controller';
import type { LedgerEntry } from '../features/governance-lab/ledger/types';
import { ledgerEventDisplay } from '../features/governance-lab/ledger/event-labels';
import { mountRisk } from '../features/governance-lab/risk-engine/controller';
import type { Assessment, Asset } from '../features/governance-lab/risk-engine/types';
import { mountSecureChat } from '../features/governance-lab/secure-chat/controller';
import { contextualLink, hasContextParam, readContextParam } from '../features/governance-lab/shared/contextual-navigation';
import type { Approval } from '../features/governance-lab/human-gate/types';
import { trialClockText, trialCountdown, trialDate, trialStateLabel } from '../features/trial/lifecycle/presentation';
import type { TrialLifecycle } from '../features/trial/lifecycle/presentation';
import { appFetch, createWorkspaceAuth, notifyWorkspaceSignOut, workspaceSelectionNamespace } from './workspace-context';

type Summary = {
  configured: boolean;
  purge_confirmed?: boolean;
  state: string;
  role: string | null;
  tenant_id: string | null;
  tenant_name?: string;
  consent: { version: string; accepted_at: string | null };
  lifecycle?: TrialLifecycle | null;
  access?: { mode: string; source: string | null; can_read: boolean; can_write: boolean; can_export: boolean };
  products?: Record<string, { state: string; source: string | null; reason: string | null; enabled: boolean }>;
  counts?: Record<string, number>;
  limits: { activeHours: number; expiringHours: number; readOnlyDays: number };
  inference?: { approved?: boolean; perProductLimit?: number | null; code?: string };
};

type Models = { available: boolean; mode: string | null; availabilityCode: string | null; dependencyStatus: string };

restoreWorkspacePreferences();
const root = document.querySelector<HTMLElement>('[data-lab-app]');
if (root) start(root);

function start(root: HTMLElement) {
  const section = root.dataset.section ?? '';
  const assetId = root.dataset.assetId ?? '';
  const signIn = root.dataset.signIn || '/auth/sign-in/?returnTo=%2Fapp%2Flab%2F';
  const consentVersion = root.dataset.consentVersion ?? 'trial-consent-v1';
  const status = root.querySelector<HTMLElement>('[data-lab-status]')!;
  const retry = root.querySelector<HTMLButtonElement>('[data-lab-retry]')!;
  const consent = root.querySelector<HTMLElement>('[data-lab-consent]')!;
  const consentCheck = root.querySelector<HTMLInputElement>('[data-lab-consent-check]')!;
  const consentAccept = root.querySelector<HTMLButtonElement>('[data-lab-consent-accept]')!;
  const blocked = root.querySelector<HTMLElement>('[data-lab-blocked]')!;
  const blockedMessage = root.querySelector<HTMLElement>('[data-lab-blocked-message]')!;
  const errorPanel = root.querySelector<HTMLElement>('[data-lab-error]')!;
  const errorMessage = root.querySelector<HTMLElement>('[data-lab-error-message]')!;
  const errorRetry = root.querySelector<HTMLButtonElement>('[data-lab-error-retry]')!;
  const workspace = root.querySelector<HTMLElement>('[data-lab-workspace]')!;
  const connection = root.querySelector<HTMLElement>('[data-lab-connection]')!;
  const provider = root.querySelector<HTMLElement>('[data-lab-provider]')!;
  const providerManage = root.querySelector<HTMLElement>('[data-lab-manage-provider]')!;
  const inferenceQuota = root.querySelector<HTMLElement>('[data-lab-inference]');
  const trialBadge = root.querySelector<HTMLElement>('[data-lab-trial-badge]')!;
  const roleBadge = root.querySelector<HTMLElement>('[data-lab-role-badge]')!;
  const workspaceBadge = root.querySelector<HTMLElement>('[data-lab-workspace-badge]')!;
  const sideState = root.querySelector<HTMLElement>('[data-lab-side-state]')!;
  const sideClock = root.querySelector<HTMLElement>('[data-lab-side-clock]')!;
  const sideProgress = root.querySelector<HTMLProgressElement>('[data-lab-side-progress]')!;
  const stateText = root.querySelector<HTMLElement>('[data-lab-state]')!;
  const clockText = root.querySelector<HTMLElement>('[data-lab-clock]')!;
  const period = root.querySelector<HTMLElement>('[data-lab-period]')!;
  const retention = root.querySelector<HTMLElement>('[data-lab-retention]')!;
  const progress = root.querySelector<HTMLProgressElement>('[data-lab-progress]')!;
  const tenantField = root.querySelector<HTMLElement>('[data-lab-tenant]')!;
  const roleField = root.querySelector<HTMLElement>('[data-lab-role]')!;
  const sessionResult = root.querySelector<HTMLElement>('[data-lab-session-result]')!;
  const revoke = root.querySelector<HTMLButtonElement>('[data-lab-revoke]')!;
  const refresh = root.querySelector<HTMLButtonElement>('[data-lab-refresh]')!;

  const auth = createWorkspaceAuth();
  const themeToggle = root.querySelector<HTMLButtonElement>('[data-lab-theme-toggle]');
  if (themeToggle) {
    const syncTheme = () => {
      const dark = document.body.dataset.aigasTheme === 'dark';
      themeToggle.setAttribute('aria-pressed', String(dark));
      themeToggle.textContent = dark ? 'النمط الفاتح' : 'النمط الداكن';
      themeToggle.setAttribute('aria-label', dark ? 'التبديل إلى النمط الفاتح' : 'التبديل إلى النمط الداكن');
    };
    syncTheme();
    themeToggle.addEventListener('click', () => {
      toggleWorkspaceTheme();
      syncTheme();
    });
  }
  let tick: ReturnType<typeof setInterval> | undefined;
  let requestVersion = 0;
  let expiredHandled = false;
  const labels: Record<string, string> = {
    active: 'نشطة', expiring: 'تنتهي قريبًا', read_only_export: 'للقراءة والتصدير فقط',
    purged: 'محذوفة', pending_consent: 'بانتظار الموافقة', pending_verification: 'بانتظار التحقق',
    ADMIN: 'مدير المساحة', APPROVER: 'مراجع الالتزام', ANALYST: 'محلل', VIEWER: 'مشاهد',
  };
  const trialLabels: Record<string, string> = { active: 'التجربة نشطة', expiring: 'التجربة تنتهي قريبًا', read_only_export: 'التجربة للقراءة والتصدير', licensed: 'وصول مؤسسي' };

  const writeRecovery = root.querySelector<HTMLElement>('[data-lab-write-recovery]')!;
  let recordedOutcomes: string[] = [];
  const pendingOperations = new Map<string, symbol>();
  const writeOwners = new Map<string, symbol>();
  const cooldowns = new Map<string, LabRequestError>();
  const requestScope = new AbortController();
  const panelReads = new Map<string, Promise<unknown>>();
  const unknownMessage = 'تعذر تأكيد نتيجة العملية. راجع السجل المحفوظ قبل تقديم طلب آخر.';
  const skeleton = root.querySelector<HTMLElement>('[data-lab-loading]');
  let activeLoad: Promise<void> | undefined;
  let scopeEnded = false;
  let previousRole: Summary['role'] | undefined;
  let lastEvidence: LedgerEntry[] | undefined;
  let supportingAssets: Asset[] | undefined;
  let supportingAssessments: Assessment[] | undefined;
  let kernelApprovals: Approval[] | undefined;
  let kernelAssessments: Assessment[] | undefined;

  const busyRegions = new WeakMap<HTMLElement, number>();

  async function resourceRead<T>(selector: string, request: () => Promise<T>): Promise<T> {
    const region = root.querySelector<HTMLElement>(selector);
    if (region) {
      busyRegions.set(region, (busyRegions.get(region) ?? 0) + 1);
      region.setAttribute('aria-busy', 'true');
      region.setAttribute('data-resource-reading', '');
    }
    try {
      return await request();
    } finally {
      if (region) {
        const remaining = (busyRegions.get(region) ?? 1) - 1;
        if (remaining) busyRegions.set(region, remaining);
        else {
          busyRegions.delete(region);
          region.removeAttribute('aria-busy');
          region.removeAttribute('data-resource-reading');
        }
      }
    }
  }
  let riskData = { assets: [] as Asset[], assessments: [] as Assessment[], approvals: [] as Approval[], ledger: [] as LedgerEntry[] };
  const riskKnown = new Set<keyof typeof riskData>();

  function setStatus(text: string, state: 'pending' | 'complete' | 'error' = 'complete') {
    status.textContent = text;
    status.dataset.operationState = state;
    status.dataset.presentationState = state === 'pending' ? 'loading' : state === 'error' ? 'failed' : 'ready';
  }

  function setConnection(text: string, state: 'online' | 'offline' = 'online') {
    connection.textContent = text;
    connection.dataset.state = state;
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (scopeEnded) throw new LabRequestError('تغير نطاق مساحة العمل.', 401, undefined, false, 'session');
    const normalized = path.replace(/\/+$/, '');
    const key = `${init.method ?? 'GET'}:${normalized}`;
    const cooldown = cooldowns.get(key);
    if (cooldown && (cooldown.retryAt ?? 0) > Date.now()) {
      throw new LabRequestError(cooldown.message, cooldown.status, cooldown.code, false, 'cooldown', cooldown.retryAt);
    }
    cooldowns.delete(key);
    const signal = init.signal ? AbortSignal.any([init.signal, requestScope.signal]) : requestScope.signal;
    let response: Response;
    try {
      response = await appFetch(auth, `/app/api/trial/workspace/${normalized}/`, { cache: 'no-store', ...init, signal });
    } catch (error) {
      if (error instanceof Error && 'unauthorized' in error && error.unauthorized === true) {
        throw new LabRequestError('انتهت جلسة الدخول. سجّل الدخول مرة ثانية.', 401, undefined, false, 'session');
      }
      if (scopeEnded) throw new LabRequestError('تغير نطاق مساحة العمل.', 401, undefined, false, 'session');
      const timedOut = signal.reason?.name === 'TimeoutError';
      if (signal.aborted && !timedOut) {
        throw new LabRequestError('أُلغي انتظار الاستجابة.', undefined, undefined, false, 'cancelled');
      }
      if (error instanceof TypeError || timedOut) {
        throw new LabRequestError(timedOut ? 'انتهت مهلة انتظار الخادم.' : 'تعذر الاتصال بالخادم.',
          undefined, timedOut ? 'TIMEOUT' : 'NETWORK', false, timedOut ? 'timeout' : 'network');
      }
      throw new LabRequestError('تعذر تجهيز الطلب أو التحقق من الجلسة.', undefined, undefined, false, 'session');
    }
    const data = await response.json().catch(() => null);
    if (scopeEnded) throw new LabRequestError('انتهت جلسة الدخول. سجّل الدخول للمتابعة.', 401, undefined, false, 'session');
    if (response.status === 401) document.dispatchEvent(new Event('workspace-session-ended'));
    if (!response.ok) {
      const failure = responseFailure(response.status, typeof data?.code === 'string' ? data.code : undefined, response.headers.get('Retry-After'));
      if (failure.retryAt && canRetryRead(failure)) cooldowns.set(key, failure);
      throw failure;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new LabRequestError('تعذر قراءة الاستجابة الواردة من الخادم.', undefined, 'INVALID_RESPONSE', false, 'invalid-response');
    }
    return data as T;
  }

  function readResource<T>(path: string): Promise<T> {
    const active = panelReads.get(path);
    if (active) return active as Promise<T>;
    const request = call<T>(path).finally(() => {
      if (panelReads.get(path) === request) panelReads.delete(path);
    });
    panelReads.set(path, request);
    return request;
  }

  async function readPanel<T>(path: string, label: string): Promise<{ data: T | null; issue: string; retain: boolean }> {
    try {
      return { data: await readResource<T>(path), issue: '', retain: false };
    } catch (error) {
      if (error instanceof LabRequestError && error.status === 401) throw error;
      return {
        data: null,
        retain: canRetryRead(error),
        issue: error instanceof LabRequestError && error.status === 403
          ? `صلاحية القراءة غير متاحة · ${label}`
          : `تعذر تحميل البيانات · ${label}`,
      };
    }
  }

  function updateWriteRecovery() {
    const writes = loadSelection('writes') ?? {};
    const count = Object.keys(writes).filter(path => !pendingOperations.has(path)).length;
    const message = count
      ? `توجد ${count} عملية بنتيجة غير مؤكدة في هذا التبويب. حدّث بيانات المساحة لمراجعة السجلات المتاحة. إعادة الإرسال موقوفة للمسارات المعنية.`
      : '';
    writeRecovery.textContent = [...recordedOutcomes, message].filter(Boolean).join(' ');
    writeRecovery.hidden = !writeRecovery.textContent;
    writeRecovery.dataset.presentationState = count ? 'unknown-outcome' : 'ready';
    firewall?.setRecoveryLock(Object.hasOwn(writes, 'firewall-checks') && !pendingOperations.has('firewall-checks'));
  }

  function clearPendingWrite(path: string) {
    const writes = loadSelection('writes') ?? {};
    delete writes[path];
    saveSelection('writes', writes);
  }

  async function post<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
    const normalized = path.replace(/\/+$/, '').toLowerCase();
    const capability = 'capability_id' in body && typeof body.capability_id === 'string' ? body.capability_id : undefined;
    const governed = recordsOperation(normalized, capability);
    const owner = Symbol(normalized);
    let commandKey: string | undefined;
    if (pendingOperations.has(normalized)) throw new LabRequestError('الطلب قيد التنفيذ.');
    if (governed) {
      const writes = loadSelection('writes') ?? {};
      if (Object.hasOwn(writes, normalized)) throw new LabRequestError(unknownMessage, undefined, undefined, true);
      if (Object.keys(writes).length >= MAX_PENDING_WRITES) {
        throw new LabRequestError('توجد عمليات سابقة تحتاج مراجعة سجلاتها قبل إرسال عملية جديدة.');
      }
      const requestId = commandOperation(normalized) ? crypto.randomUUID()
        : normalized === 'firewall-checks' && 'request_id' in body && typeof body.request_id === 'string'
          ? body.request_id : '';
      // Write before dispatch: navigation can stop the client before a response or catch handler runs.
      if (commandOperation(normalized)) commandKey = requestId;
      saveSelection('writes', { ...writes, [normalized]: requestId });
      pendingOperations.set(normalized, owner);
      writeOwners.set(normalized, owner);
    }
    try {
      const result = await call<T>(normalized, { signal, method: 'POST', headers: { 'Content-Type': 'application/json', ...(commandKey ? { 'Idempotency-Key': commandKey } : {}) }, body: JSON.stringify(body) });
      if (pendingOperations.get(normalized) === owner && !scopeEnded) clearPendingWrite(normalized);
      return result;
    } catch (error) {
      // Revocation performs several provider writes. An upstream rejection can
      // follow a successful earlier step, so its HTTP error alone proves less.
      const partialRevocation = normalized === 'sessions/revoke-all' && error instanceof LabRequestError
        && error.kind === 'http' && error.status !== undefined && error.status !== 401 && error.status !== 429;
      if (governed && (mayHaveRecordedWrite(error) || partialRevocation)) {
        throw new LabRequestError(unknownMessage, undefined, undefined, true);
      }
      if (pendingOperations.get(normalized) === owner && !scopeEnded) clearPendingWrite(normalized);
      throw error;
    } finally {
      if (pendingOperations.get(normalized) === owner) {
        pendingOperations.delete(normalized);
        if (!scopeEnded) updateWriteRecovery();
      }
    }
  }

  async function reconcileWrites(summary: Summary, version: number) {
    const pending = Object.entries(loadSelection('writes') ?? {}).filter(([path]) => !pendingOperations.has(path));
    const owners = new Map(pending.map(([path]) => [path, writeOwners.get(path)]));
    if (!pending.length) return;
    writeRecovery.dataset.presentationState = 'recovering';
    const approvalsNeeded = pending.some(([path]) => /^approvals\/[^/]+\/(?:decision|information-requests\/[^/]+\/response)$/.test(path));
    const needsWorkflows = pending.some(([path]) => /^workflows\/[^/]+\/cancel$/.test(path));
    const [evidence, approvals, workflows] = await Promise.all([
      pending.some(([path, id]) => path === 'firewall-checks' && id)
        ? readPanel<{ entries: LedgerEntry[] }>('ledger', 'سجل الأدلة') : null,
      approvalsNeeded ? readPanel<{ approvals: Approval[] }>('approvals', 'طلبات المراجعة') : null,
      needsWorkflows ? readPanel<{ workflows: Array<{ id: string; state: string }> }>('workflows', 'مسارات العمل') : null,
    ]);
    if (version !== requestVersion) return;
    for (const [path, reference] of pending) {
      if (pendingOperations.has(path) || writeOwners.get(path) !== owners.get(path) || (loadSelection('writes') ?? {})[path] !== reference) continue;
      let outcome = '';
      if (path === 'firewall-checks' && reference && Array.isArray(evidence?.data?.entries)) {
        const recorded = evidence.data.entries.find(entry => entry.event_type === 'firewall.checked'
          && entry.payload?.request_id === reference && typeof entry.payload?.operation_id === 'string');
        if (recorded) {
          const action = recorded.payload?.action;
          outcome = typeof action === 'string' && ['ALLOW', 'REDACT', 'BLOCK', 'WARN', 'ESCALATE'].includes(action)
            ? `نتيجة الفحص المسجلة والمطابقة لمعرّف الطلب هي ${action}.`
            : 'عُثر على نتيجة الفحص المطابقة لمعرّف الطلب في سجل الأدلة.';
        }
      } else if (commandOperation(path) && reference) {
        const receipt = await readPanel<{ state: string; operation?: string }>(`receipts/${reference}`, 'إيصال العملية');
        const expected = commandOperation(path);
        if (version !== requestVersion || pendingOperations.has(path) || writeOwners.get(path) !== owners.get(path)
          || (loadSelection('writes') ?? {})[path] !== reference) continue;
        if (receipt.data?.state === 'COMMITTED' && receipt.data.operation === expected) {
          outcome = 'أكد الخادم حفظ العملية المطابقة لإيصال الطلب.';
        }
      } else if (path === 'consent' && summary.consent?.accepted_at && summary.consent.version === consentVersion) {
        outcome = 'تُظهر حالة المساحة أن الموافقة المطلوبة مسجلة.';
      } else if (path.startsWith('workflows/') && path.endsWith('/cancel')) {
        const id = path.split('/')[1];
        if (Array.isArray(workflows?.data?.workflows) && workflows.data.workflows.some(item => item.id === id && item.state === 'CANCELLED')) {
          outcome = 'تُظهر حالة مسار العمل الحالية أنه أُلغي.';
        }
      } else {
        const match = /^approvals\/([^/]+)\/(decision|information-requests\/([^/]+)\/response)$/.exec(path);
        const approval = match && Array.isArray(approvals?.data?.approvals)
          ? approvals.data.approvals.find(item => item.id === match[1]) : undefined;
        if (approval && match?.[2] === 'decision' && approval.decided_at && (approval.decision === 'APPROVE' || approval.decision === 'REJECT')) {
          outcome = approval.decision === 'APPROVE'
            ? 'القرار المسجل حاليًا لطلب المراجعة هو الاعتماد.'
            : 'القرار المسجل حاليًا لطلب المراجعة هو الرفض.';
        } else if (approval && match?.[3] && approval.events?.some(event => event.event_type === 'human_gate.information_responded'
          && event.payload?.request_id === match[3])) {
          outcome = 'تُظهر أحداث طلب المراجعة أن الرد على طلب المعلومات مسجل.';
        }
      }
      if (!outcome) continue;
      clearPendingWrite(path);
      document.dispatchEvent(new CustomEvent('workspace-write-reconciled', { detail: { path } }));
      if (!recordedOutcomes.includes(outcome)) recordedOutcomes.push(outcome);
    }
    updateWriteRecovery();
  }

  function showWorkspace(show: boolean) {
    workspace.hidden = !show;
    consent.hidden = true;
    blocked.hidden = true;
    errorPanel.hidden = true;
  }

  function showBlocked(message: string) {
    risk?.setWritable(false);
    risk?.setUnavailable(true);
    workspace.hidden = true;
    consent.hidden = true;
    errorPanel.hidden = true;
    blockedMessage.textContent = message;
    blocked.hidden = false;
  }

  function showError(message: string) {
    workspace.hidden = true;
    consent.hidden = true;
    blocked.hidden = true;
    errorMessage.textContent = message;
    errorPanel.hidden = false;
  }

  // Product controllers share one request contract, exactly as they do inside
  // the workspace. They are mounted lazily on their own route only.
  let ledger: ReturnType<typeof mountLedger> | null = null;
  let firewall: ReturnType<typeof mountFirewall> | null = null;
  let humanGate: ReturnType<typeof mountHumanGate> | null = null;
  let informationRequest: ReturnType<typeof mountInformationRequest>;
  let capabilityControls: ReturnType<typeof mountCapabilities>;
  let risk: ReturnType<typeof mountRisk> | null = null;
  let chat: ReturnType<typeof mountSecureChat> | null = null;
  let kernel: ReturnType<typeof mountKernel> | null = null;
  let providerLabel = 'غير متحقق';
  let mounted = false;

  function openEvidence(reference: string) {
    const href = contextualLink('ledger', 'event', reference);
    if (href) location.assign(href);
  }

  function prepareReview(assessment: Assessment) {
    const href = contextualLink('human-gate', 'review-assessment', assessment.id);
    if (href) location.assign(href);
  }

  function mountProduct() {
    if (mounted) return;
    mounted = true;
    // The route decides which product panel is active. The panel ships hidden so
    // no product renders before the server has answered; the shell reveals the
    // one panel that belongs to this route.
    for (const panel of root.querySelectorAll<HTMLElement>('[data-lab-panel], [data-chat-workspace]')) {
      panel.removeAttribute('hidden');
    }
    if (section === 'firewall') {
      const element = root.querySelector<HTMLElement>('#firewall');
      if (element) firewall = mountFirewall(element, { call, post, openEvidence, refresh: load });
    } else if (section === 'risk-engine') {
      const element = root.querySelector<HTMLElement>('#risk-engine');
      if (element) risk = mountRisk(element, { post, openEvidence, refresh: load, prepareReview, expireSession: expireRiskSession,
        openScenarioCapability: (id, scenario) => capabilityControls?.openRiskScenarioCapability(id, scenario)
          ?? 'لوحة القدرات غير متاحة حاليًا.',
        executeCapabilityAction: action => capabilityControls?.executeGovernedAction(action)
          ?? Promise.resolve({ ok: false, message: 'لوحة القدرات غير متاحة حاليًا.' }),
        setCapabilityContext: assessment => capabilityControls?.setRiskContext(assessment && { id: assessment.id, description: assessment.details?.description }),
      });
    } else if (section === 'human-gate') {
      const element = root.querySelector<HTMLElement>('#human-gate');
      if (element) humanGate = mountHumanGate(element, { post, openEvidence, refresh: load, read: call });
    } else if (section === 'ledger') {
      const element = root.querySelector<HTMLElement>('#ledger');
      if (element) ledger = mountLedger(element, { call, post });
    } else if (section === 'secure-chat') {
      const element = root.querySelector<HTMLElement>('[data-chat-workspace]');
      if (element) chat = mountSecureChat(element, { post, call, openEvidence });
    } else if (section === 'kernel') {
      const element = root.querySelector<HTMLElement>('[data-kernel]');
      if (element) kernel = mountKernel(element, { call, post, openEvidence, refresh: load });
    }
    const capabilityPanel = root.querySelector<HTMLElement>('[data-capability-panel]');
    if (capabilityPanel) capabilityControls = mountCapabilities(capabilityPanel, { call, post });
    const infoRequestPanel = root.querySelector<HTMLElement>('[data-info-request-panel]');
    if (infoRequestPanel) informationRequest = mountInformationRequest(infoRequestPanel, { call: readResource, post, refresh: load });
  }

  function renderClock(summary: Summary) {
    clearInterval(tick);
    const lifecycle = summary.lifecycle;
    if (!lifecycle) return;
    const enterprise = summary.access?.mode === 'ENTERPRISE';
    const duration = enterprise ? 0
      : Date.parse(lifecycle.expires_at ?? '') - Date.parse(lifecycle.started_at ?? '');
    const left = trialCountdown(lifecycle.remaining_ms ?? 0);
    stateText.textContent = trialStateLabel(summary.state, summary.purge_confirmed);
    period.textContent = enterprise
      ? `وصول مؤسسي عبر عضويتك${summary.tenant_name ? ` في ${summary.tenant_name}` : ''}`
      : `البداية ${trialDate(lifecycle.started_at)} · انتهاء الكتابة ${trialDate(lifecycle.expires_at)} (الرياض)`;
    retention.textContent = enterprise
      ? (lifecycle.can_export ? 'التصدير متاح وفق صلاحية دورك' : 'التصدير غير متاح لهذا الدور')
      : lifecycle.can_export
        ? `التصدير متاح حتى ${trialDate(lifecycle.read_only_until)} (الرياض)`
        : 'التصدير غير متاح';
    sideState.textContent = enterprise ? 'وصول مؤسسي' : (trialLabels[summary.state] ?? 'التجربة');
    trialBadge.textContent = enterprise ? 'وصول مؤسسي' : (trialLabels[summary.state] ?? 'دورة حياة التجربة');
    roleBadge.hidden = !summary.role;
    roleBadge.textContent = labels[summary.role ?? ''] ?? 'دور غير محدد';
    workspaceBadge.hidden = !summary.tenant_name;
    workspaceBadge.textContent = summary.tenant_name ?? '';
    tenantField.textContent = summary.tenant_name ?? '—';
    roleField.textContent = labels[summary.role ?? ''] ?? '—';
    if (inferenceQuota) {
      inferenceQuota.textContent = summary.inference?.approved === true && Number.isSafeInteger(summary.inference.perProductLimit)
        ? `${summary.inference.perProductLimit} محاولة لكل منتج (سيناريوهات اصطناعية فقط)`
        : 'غير مفعّلة — يلزم اعتماد حصة الاستدلال من المشغّل';
    }

    function renderRemaining() {
      const remaining = left();
      const text = enterprise ? 'لا توجد نافذة تجربة على هذا الوصول.'
        : remaining > 0 ? `المتبقي: ${trialClockText(remaining)}` : 'انتهت نافذة الكتابة.';
      clockText.textContent = text;
      sideClock.hidden = false;
      sideClock.textContent = text;
      sideProgress.hidden = !(duration > 0);
      progress.hidden = !(duration > 0);
      if (duration > 0) {
        const value = Math.max(0, 100 * (1 - remaining / duration));
        progress.value = value;
        sideProgress.value = value;
      }
      return remaining;
    }
    if (!enterprise && renderRemaining() > 0 && lifecycle.can_write) {
      tick = setInterval(() => {
        if (renderRemaining() > 0) return;
        clearInterval(tick);
        if (expiredHandled) return;
        expiredHandled = true;
        setStatus('انتهت نافذة الكتابة. جارٍ تحديث الحالة من الخادم…', 'pending');
        void load();
      }, 1000);
    }
  }

  function renderCounts(summary: Summary) {
    const counts = summary.counts ?? {};
    for (const key of ['assets', 'assessments', 'checks', 'approvals', 'ledger']) {
      const node = root.querySelector<HTMLElement>(`[data-lab-count="${key}"]`);
      if (node) node.textContent = typeof counts[key] === 'number' ? String(counts[key]) : '—';
    }
  }

  async function loadProvider() {
    try {
      const response = await appFetch(auth, '/app/api/secure-chat/models/', { cache: 'no-store' });
      if (!response.ok) return;
      const models = await response.json() as Models;
      const text = models.available
        ? (models.mode === 'SYNTHETIC_LOCAL' ? 'المزوّد المحلي جاهز' : 'المزوّد المعتمد جاهز')
        : models.dependencyStatus === 'temporarily unavailable' ? 'المزوّد غير متاح مؤقتًا' : 'المزوّد غير مهيأ';
      provider.hidden = false;
      provider.textContent = text;
      providerManage.textContent = text;
      providerLabel = text;
      chat?.setProvider(text);
    } catch {
      /* Provider state is advisory; the product call itself fails closed. */
    }
  }

  // Include session restoration and response parsing in the deadline.
  async function loadSummary() {
    const controller = new AbortController();
    let timer: number | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        reject(new LabRequestError('استغرق تحميل المساحة وقتًا أطول من المتوقع.', undefined, 'TIMEOUT', false, 'timeout'));
        controller.abort();
      }, 20000);
    });
    try {
      return await Promise.race([call<Summary>('summary', { signal: controller.signal }), deadline]);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function expireRiskSession() {
    delete document.documentElement.dataset.labAuthorizedWorkspace;
    document.dispatchEvent(new Event('workspace-session-ended'));
  }

  let riskResourcesLoaded = false;
  let viewRestored = false;
  function restoreView() {
    if (viewRestored || !section) return;
    viewRestored = true;
    const saved = loadSelection('view')?.[section];
    if (!saved) {
      firewall?.finishContextRestore(false);
      return;
    }
    const toggle = root.querySelector<HTMLButtonElement>('[data-risk-inspector-toggle]');
    const explicitContext = ['workflow', 'check', 'assessment', 'approval', 'event'].some(key => new URLSearchParams(location.search).has(key));
    if (explicitContext) return;
    firewall?.finishContextRestore(saved.inspector);
    const disclosure = root.querySelector<HTMLDetailsElement>('[data-hg-evidence], [data-ledger-context]:not([hidden]) .ledger-context__more');
    if (disclosure) disclosure.open = saved.inspector;
    if (saved.inspector && toggle && !toggle.hidden && toggle.getClientRects().length && toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
    requestAnimationFrame(() => window.scrollTo({ top: saved.scroll, behavior: 'instant' }));
  }
  window.addEventListener('pagehide', () => {
    if (!section || workspace.hidden) return;
    const inspector = root.querySelector<HTMLDialogElement>('#fwi-inspector-dialog, [data-risk-drawer]');
    const disclosure = root.querySelector<HTMLDetailsElement>('[data-hg-evidence], [data-ledger-context]:not([hidden]) .ledger-context__more');
    saveSelection('view', {
      ...loadSelection('view'),
      [section]: { scroll: window.scrollY, inspector: Boolean(inspector?.open || disclosure?.open) },
    });
  });

  function load() {
    if (scopeEnded) return Promise.resolve();
    if (activeLoad) return activeLoad;
    const refreshing = !workspace.hidden;
    if (skeleton) skeleton.hidden = refreshing;
    refresh.disabled = true;
    retry.disabled = true;
    errorRetry.disabled = true;
    activeLoad = loadWorkspace(refreshing).finally(() => {
      activeLoad = undefined;
      if (skeleton) skeleton.hidden = true;
      refresh.disabled = false;
      retry.disabled = false;
      errorRetry.disabled = false;
    });
    return activeLoad;
  }

  async function loadWorkspace(refreshing: boolean) {
    const version = ++requestVersion;
    retry.hidden = true;
    errorPanel.hidden = true;
    setStatus(refreshing ? 'جارٍ تحديث بيانات المساحة…' : 'جارٍ تحميل مساحة العمل من الخادم…', 'pending');
    status.dataset.presentationState = refreshing ? 'refreshing' : 'loading';
    setConnection('جارٍ التحقق من الاتصال', 'online');
    clearInterval(tick);
    try {
      const summary = await loadSummary();
      if (version !== requestVersion) return;
      const scope = document.documentElement.dataset;
      if (scope.labAuthorizedWorkspace && scope.labAuthorizedWorkspace !== summary.tenant_id) {
        document.dispatchEvent(new Event('workspace-session-ended'));
        return;
      }
      const selectionNamespace = summary.tenant_id ? await workspaceSelectionNamespace(summary.tenant_id) : null;
      if (version !== requestVersion) return;
      setSelectionNamespace(selectionNamespace);
      updateWriteRecovery();
      void reconcileWrites(summary, version).catch(() => {
        if (version === requestVersion) updateWriteRecovery();
      });
      if (summary.tenant_id) scope.labAuthorizedWorkspace = summary.tenant_id;
      if (previousRole !== undefined && previousRole !== summary.role) {
        window.location.reload();
        workspace.hidden = true;
        return;
      }
      previousRole = summary.role;
      expiredHandled = false;
      setConnection('متصل بالخادم');
      void loadProvider();
      if (summary.state === 'pending_consent') {
        workspace.hidden = true;
        blocked.hidden = true;
        errorPanel.hidden = true;
        consent.hidden = false;
        consentCheck.checked = false;
        consentAccept.disabled = true;
        consent.querySelector<HTMLElement>('#lab-consent-title')?.focus();
        consentAccept.dataset.version = consentVersion;
        setStatus('راجع الموافقة ثم ابدأ مساحة التجربة.');
        return;
      }
      if (summary.state === 'purged') {
        setStatus('انتهت إتاحة مساحة التجربة.');
        showBlocked(summary.purge_confirmed
          ? 'انتهت فترة الاحتفاظ وحُذفت محتويات المساحة. اطلب تشغيلًا مؤسسيًا للمتابعة.'
          : 'انتهت فترة إتاحة مساحة التجربة. اطلب تشغيلًا مؤسسيًا للمتابعة.');
        return;
      }
      const lifecycle = summary.lifecycle;
      if (!lifecycle) {
        setStatus('حالة مساحة التجربة غير متاحة.');
        showError('لم يُعد الخادم دورة حياة صالحة لهذه المساحة. أعد المحاولة أو تواصل مع الفريق.');
        return;
      }
      if (!lifecycle.can_read && summary.state !== 'read_only_export') {
        setStatus('مساحة التجربة غير متاحة للقراءة.');
        showBlocked('لا يمكن قراءة هذه المساحة حاليًا. راجع مسار الترقية أو تواصل مع الفريق.');
        return;
      }
      // A workspace is not a product grant. The server decides each product; the
      // shell only reflects that decision and never opens an unentitled panel.
      const productMap = summary.products ?? {};
      for (const label of root.querySelectorAll<HTMLElement>('[data-product-state]')) {
        const enabled = productMap[label.dataset.productState ?? '']?.enabled;
        label.textContent = enabled === true ? 'متاح · فتح ←' : enabled === false ? 'غير متاح' : 'فتح ←';
        label.dataset.enabled = String(enabled);
      }
      for (const link of root.querySelectorAll<HTMLElement>('[data-lab-nav]')) {
        const slug = link.dataset.labNav ?? '';
        const decision = productMap[slug];
        const locked = decision ? decision.enabled === false : false;
        if (locked && link.hasAttribute('href')) {
          link.dataset.labDestination = link.getAttribute('href') ?? '';
          link.removeAttribute('href');
          link.setAttribute('role', 'link');
        } else if (!locked && link.dataset.labDestination) {
          link.setAttribute('href', link.dataset.labDestination);
          link.removeAttribute('role');
          delete link.dataset.labDestination;
        }
        link.setAttribute('aria-disabled', String(locked));
        if (!locked) link.removeAttribute('title');
        link.classList.toggle('is-locked', locked);
        if (locked) link.setAttribute('title', 'هذا المنتج غير مستحق لهذه المساحة');
      }
      if (section && productMap[section] && productMap[section].enabled === false) {
        setStatus('هذا المنتج غير مشمول باستحقاق المساحة.');
        showBlocked('ترخيص هذه المساحة لا يشمل هذا المنتج. لا تُفتح واجهة غير مستحقة؛ اطلب استحقاقًا مستقلًا من مسؤول المؤسسة.');
        return;
      }
      showWorkspace(true);
      if (skeleton) skeleton.hidden = true;
      if (!refreshing) revealAigasSurface(workspace);
      renderClock(summary);
      renderCounts(summary);
      setStatus(lifecycle.can_write ? 'مساحة العمل جاهزة.' : 'انتهت نافذة الكتابة. يمكنك القراءة والتصدير فقط.');
      if (!refreshing && consentCheck.disabled) status.focus();
      mountProduct();
      updateWriteRecovery();
      if (chat) {
        chat.setAccess(summary.tenant_id, lifecycle.can_write, trialStateLabel(summary.state, summary.purge_confirmed));
        chat.setProvider(providerLabel);
        chat.setContext({
          workspace: summary.tenant_name ?? null,
          role: summary.role ?? null,
          inference: summary.inference ?? null,
        });
      }
      if (firewall) firewall.setWritable(lifecycle.can_write);
      if (risk) risk.setWritable(lifecycle.can_write);
      if (humanGate) humanGate.setWritable(lifecycle.can_write);
      if (kernel) {
        kernel.setWritable(lifecycle.can_write);
        kernel.setWorkspace({ summary });
      }

      if (risk) {
        const target = risk;
        const data = { ...riskData };
        const pendingState = (key: keyof typeof data): ResourceState =>
          riskKnown.has(key) ? (data[key].length ? 'available' : 'empty') : 'loading';
        const states: Record<keyof typeof data, ResourceState> = {
          assets: pendingState('assets'), assessments: pendingState('assessments'),
          approvals: pendingState('approvals'), ledger: pendingState('ledger'),
        };
        const publish = () => {
          riskData = data;
          target.update(data.assets, data.assessments, data.approvals, data.ledger, states);
        };
        const recoveries = root.querySelector<HTMLElement>('[data-risk-resource-recovery]');
        recoveries?.replaceChildren();
        const read = async <K extends keyof typeof data>(
          key: K, selector: string, label: string, request: () => Promise<(typeof data)[K]>,
        ) => {
          const row = document.createElement('div');
          const message = document.createElement('span');
          message.setAttribute('role', 'status');
          const placeholder = document.createElement('div');
          placeholder.className = 'aigas-skeleton-group';
          placeholder.dataset.skeletonVariant = key === 'ledger' ? 'timeline' : key === 'assessments' ? 'matrix' : 'queue';
          placeholder.setAttribute('aria-hidden', 'true');
          for (const width of ['100', '72', '48']) {
            const line = document.createElement('span');
            line.className = 'aigas-skeleton';
            line.dataset.width = width;
            placeholder.append(line);
          }
          placeholder.hidden = true;
          const reread = document.createElement('button');
          reread.type = 'button';
          reread.className = 'btn-secondary';
          reread.textContent = `أعد قراءة ${label}`;
          reread.hidden = true;
          row.append(message, placeholder, reread);
          recoveries?.append(row);
          let retryAt = 0;
          let reading = false;
          async function run(recovering = false) {
            if (reading || version !== requestVersion || scopeEnded) return;
            reading = true;
            placeholder.hidden = recovering || riskKnown.has(key);
            // Keep the activated control focused while a local read is in flight.
            reread.setAttribute('aria-disabled', 'true');
            message.dataset.presentationState = recovering ? 'recovering' : data[key].length ? 'refreshing' : 'loading';
            message.textContent = `جارٍ ${recovering ? 'إعادة قراءة' : 'قراءة'} ${label}…`;
            await resourceRead(selector, async () => {
              try {
                const rows = await request();
                if (version !== requestVersion || scopeEnded) return;
                if (!Array.isArray(rows)) throw new LabRequestError('تعذر قراءة قائمة المورد من الاستجابة.', undefined, 'INVALID_RESPONSE', false, 'invalid-response');
                data[key] = rows;
                riskKnown.add(key);
                states[key] = rows.length ? 'available' : 'empty';
                message.dataset.presentationState = 'ready';
                message.textContent = recovering ? `اكتملت إعادة قراءة ${label}.` : '';
                reread.hidden = true;
              } catch (error) {
                if (version !== requestVersion || scopeEnded) return;
                const statusCode = error instanceof LabRequestError ? error.status : undefined;
                if (statusCode === 401) {
                  expireRiskSession();
                  return;
                }
                const retryable = canRetryRead(error);
                retryAt = error instanceof LabRequestError ? error.retryAt ?? 0 : 0;
                if (retryable && riskKnown.has(key)) {
                  states[key] = 'stale';
                } else {
                  riskKnown.delete(key);
                  data[key] = [] as (typeof data)[K];
                  states[key] = statusCode === 403 ? 'restricted' : statusCode === 404 ? 'unavailable' : 'failed';
                }
                const restricted = states[key] === 'restricted';
                message.dataset.presentationState = restricted ? 'restricted' : states[key] === 'stale' ? 'partial' : 'failed';
                message.textContent = restricted ? `صلاحية قراءة ${label} غير متاحة.`
                  : states[key] === 'stale' ? `تعذر تحديث ${label}. تظهر آخر قراءة متاحة.`
                  : error instanceof Error ? `${label} · ${error.message}` : `تعذر تحميل ${label}.`;
                reread.hidden = !retryable;
              } finally {
                reading = false;
                placeholder.hidden = true;
                reread.removeAttribute('aria-disabled');
              }
              if (version === requestVersion && !scopeEnded) publish();
            });
          }
          reread.addEventListener('click', async () => {
            if (reading || Date.now() < retryAt) return;
            const restore = captureRecoveryFocus(reread);
            try {
              await run(true);
            } finally {
              message.tabIndex = -1;
              if (version === requestVersion && !scopeEnded) restore(reread, message);
              else restore();
            }
          });
          return run();
        };
        if (!riskResourcesLoaded) publish();
        await Promise.all([
          read('assets', '#assess-asset', 'الأصول', () => readResource<{ assets: Asset[] }>('assets').then(value => value.assets)),
          read('assessments', '[data-risk-register]', 'التقييمات', () => readResource<{ assessments: Assessment[] }>('assessments').then(value => value.assessments)),
          read('approvals', '#risk-review-status', 'طلبات المراجعة', () => readResource<{ approvals: Approval[] }>('approvals').then(value => value.approvals)),
          read('ledger', '#risk-evidence', 'الأدلة', () => readResource<{ entries: LedgerEntry[] }>('ledger').then(value => value.entries)),
        ]);
        if (version !== requestVersion) return;
        const firstRiskLoad = !riskResourcesLoaded;
        restoreView();
        riskResourcesLoaded = true;
        if (firstRiskLoad && assetId) {
          const select = root.querySelector<HTMLSelectElement>('#assess-asset');
          if (select && data.assets.some(asset => asset.id === assetId)) {
            select.value = assetId;
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        return;
      }

      if (ledger || firewall) {
        const checks = firewall && (refreshing ? firewall.refreshChecks() : firewall.initialChecks);
        const evidence = await resourceRead('[data-ledger-list], [data-fwi-evidence-list]',
          () => readPanel<{ entries: LedgerEntry[] }>('ledger', 'سجل الأدلة'));
        if (version !== requestVersion) return;
        if (evidence.data) lastEvidence = evidence.data.entries;
        else if (!evidence.retain) lastEvidence = undefined;
        const retained = !evidence.data && lastEvidence !== undefined;
        if (evidence.data) ledger?.update(evidence.data.entries, lifecycle.can_write);
        else if (!retained) ledger?.setUnavailable(evidence.issue);
        firewall?.setHistory(lastEvidence ?? [], retained ? 'تعذر تحديث الأدلة. تظهر آخر قراءة متاحة.' : evidence.issue || null, retained);
        await checks;
        if (version !== requestVersion) return;
        if (!evidence.issue) restoreView();
        if (evidence.issue) {
          setStatus(retained ? 'تعذر تحديث سجل الأدلة. تظهر آخر قراءة متاحة.' : evidence.issue, 'error');
          retry.hidden = !evidence.retain;
        }
        return;
      }

      if (kernel) {
        const target = kernel;
        const issues = { approvals: '', ledger: '', assessments: '' };
        const stale = { approvals: false, ledger: false, assessments: false };
        let recoverable = false;
        const publish = (data: Parameters<typeof target.setWorkspace>[0]) =>
          target.setWorkspace({ ...data, resourceIssues: { ...issues }, staleResources: { ...stale } });
        const workflows = refreshing ? target.reload() : target.initialDetails;
        await Promise.all([
          resourceRead('[data-ops-pending-state]', async () => {
            const result = await readPanel<{ approvals: Approval[] }>('approvals', 'طلبات المراجعة');
            if (version !== requestVersion) return;
            if (result.data || !result.retain) kernelApprovals = result.data?.approvals;
            issues.approvals = result.issue;
            recoverable ||= result.retain;
            stale.approvals = Boolean(result.issue && kernelApprovals);
            publish({ approvals: kernelApprovals ?? [] });
          }),
          resourceRead('[data-ops-activity-state]', async () => {
            const result = await readPanel<{ entries: LedgerEntry[] }>('ledger', 'سجل الأدلة');
            if (version !== requestVersion) return;
            if (result.data || !result.retain) lastEvidence = result.data?.entries;
            issues.ledger = result.issue;
            recoverable ||= result.retain;
            stale.ledger = Boolean(result.issue && lastEvidence);
            publish({ ledger: lastEvidence ?? [] });
          }),
          resourceRead('[data-ops-viz="risk_distribution"]', async () => {
            const result = await readPanel<{ assessments: Assessment[] }>('assessments', 'تقييمات المخاطر');
            if (version !== requestVersion) return;
            if (result.data || !result.retain) kernelAssessments = result.data?.assessments;
            issues.assessments = result.issue;
            recoverable ||= result.retain;
            stale.assessments = Boolean(result.issue && kernelAssessments);
            publish({ assessments: kernelAssessments ?? [] });
          }),
          workflows,
        ]);
        if (version === requestVersion) {
          restoreView();
          const failures = Object.values(issues).filter(Boolean);
          if (failures.length) setStatus(failures.join(' · '), 'error');
          retry.hidden = !recoverable;
        }
        return;
      }

      if (!humanGate && !chat) {
        if (!section) {
          const readRecent = (): Promise<void> => resourceRead('[data-recent-events]', async () => {
            const result = await readPanel<{ entries: LedgerEntry[] }>('ledger', 'أحدث الأدلة');
            if (version !== requestVersion) return;
            if (result.data || !result.retain) lastEvidence = result.data?.entries;
            renderActivity(root, 'ledger', lastEvidence ?? [], result.issue, result.retain ? readRecent : undefined);
          });
          const readReviews = (): Promise<void> => resourceRead('[data-pending-reviews]', async () => {
            const result = await readPanel<{ approvals: Approval[] }>('approvals', 'طلبات المراجعة');
            if (version !== requestVersion) return;
            if (result.data || !result.retain) kernelApprovals = result.data?.approvals;
            renderActivity(root, 'approvals', kernelApprovals ?? [], result.issue, result.retain ? readReviews : undefined);
          });
          await Promise.all([readRecent(), readReviews()]);
        }
        return;
      }

      if (refreshing) void informationRequest?.refresh();
      const gate = humanGate;
      const queue = gate ? resourceRead('[data-approvals]', async () => {
        const result = await readPanel<{ approvals: Approval[] }>('approvals', 'طلبات المراجعة');
        if (version !== requestVersion) return result;
        if (result.data) gate.update(result.data.approvals, supportingAssets ?? [], supportingAssessments ?? [], summary.role);
        else if (refreshing && result.retain) gate.showStaleQueue();
        else gate.setUnavailable(result.issue);
        return result;
      }).catch(error => ({ data: null, issue: (error as Error).message, retain: false })) : Promise.resolve(null);

      const supporting = { assets: 'جارٍ تحميل الأصول…', assessments: 'جارٍ تحميل التقييمات…' };
      let assessmentUnavailable = false;
      let assessmentsSettled = false;
      const publishSupporting = () => {
        gate?.updateSupporting(supportingAssets ?? [], supportingAssessments ?? [],
          [supporting.assets, supporting.assessments].filter(Boolean).join(' · '));
        if (assessmentsSettled) chat?.updateAssessments(
          supportingAssets ?? [], supportingAssessments ?? [], supporting.assessments, assessmentUnavailable);
      };
      gate?.setSupportingDataIssue([supporting.assets, supporting.assessments].join(' · '));
      const assetsRead = resourceRead('[data-approval-asset]', async () => {
        const result = await readPanel<{ assets: Asset[] }>('assets', 'الأصول');
        if (version !== requestVersion) return result;
        if (result.data || !result.retain) supportingAssets = result.data?.assets;
        supporting.assets = result.retain && supportingAssets ? 'تعذر تحديث الأصول. تظهر آخر قراءة متاحة.' : result.issue;
        publishSupporting();
        return result;
      });
      const assessmentsRead = resourceRead('#chatAssessment, [data-approval-assessment]', async () => {
        const result = await readPanel<{ assessments: Assessment[] }>('assessments', 'تقييمات المخاطر');
        if (version !== requestVersion) return result;
        if (result.data || !result.retain) supportingAssessments = result.data?.assessments;
        supporting.assessments = result.retain && supportingAssessments
          ? 'تعذر تحديث التقييمات. تظهر آخر قراءة متاحة.' : result.issue;
        assessmentsSettled = true;
        assessmentUnavailable = Boolean(result.issue);
        publishSupporting();
        return result;
      });
      const [assets, assessments] = await Promise.all([assetsRead, assessmentsRead]);
      if (version !== requestVersion) return;
      const supportingIssue = [supporting.assets, supporting.assessments].filter(Boolean).join(' · ');
      const approvals = await queue;
      if (version !== requestVersion) return;
      if (!assets.issue && !assessments.issue && !approvals?.issue) restoreView();
      if (assets.issue || assessments.issue || approvals?.issue) {
        setStatus([supportingIssue, approvals?.issue].filter(Boolean).join(' · '), 'error');
        retry.hidden = !(assets.retain || assessments.retain || approvals?.retain);
        return;
      }
      if (section === 'human-gate' && humanGate && hasContextParam('review-assessment')) {
        const pending = readContextParam('human-gate', 'review-assessment');
        const assessment = assessments.data?.assessments.find(item => item.id === pending);
        const url = new URL(location.href);
        url.searchParams.delete('review-assessment');
        history.replaceState(history.state, '', url);
        if (assessment) humanGate.prepareReview(assessment);
        else {
          setStatus('التقييم المطلوب للمراجعة غير متاح ضمن بيانات هذه المساحة.', 'error');
          return;
        }
      }
      setStatus(lifecycle.can_write ? 'مساحة العمل جاهزة.' : 'نافذة الكتابة انتهت. يمكنك القراءة والتصدير فقط.');
    } catch (error) {
      if (version !== requestVersion) return;
      if (refreshing && !workspace.hidden && canRetryRead(error)) {
        setConnection('تعذر تحديث الاتصال', 'offline');
        setStatus('تعذر التحديث. البيانات المعروضة من آخر قراءة ناجحة.', 'error');
        retry.hidden = false;
        return;
      }
      if (error instanceof LabRequestError && [403, 410].includes(error.status ?? 0)) {
        showBlocked(error.message);
        return;
      }
      if (risk) risk.setUnavailable(false);
      setConnection('تعذر الاتصال بالخادم', 'offline');
      if (risk && error instanceof LabRequestError && error.status === 401) {
        expireRiskSession();
        return;
      }
      if (error instanceof LabRequestError && error.status === 401) {
        setStatus('انتهت الجلسة. جارٍ فتح صفحة الدخول…', 'error');
        setTimeout(() => location.assign(signIn), 900);
        return;
      }
      if (error instanceof LabRequestError && error.code === 'TIMEOUT') {
        sideState.textContent = 'تعذر تحميل الحالة';
        setStatus(error.message, 'error');
        kernel?.setUnavailable(error.message);
        showError('أعد المحاولة. إذا استمرت المشكلة، أعد تحميل الصفحة.');
        return;
      }
      if (error instanceof LabRequestError && error.code === 'NETWORK') {
        setStatus('تعذر الاتصال بالخادم.', 'error');
        kernel?.setUnavailable('تعذر الاتصال بالخادم.');
        showError('تعذر الاتصال بالخادم. لا تُعرض أي بيانات محلية بديلة. أعد المحاولة بعد عودة الاتصال.');
        return;
      }
      setStatus((error as Error).message, 'error');
      kernel?.setUnavailable((error as Error).message);
      showError((error as Error).message);
      retry.hidden = false;
    }
  }

  consentCheck.addEventListener('change', () => { consentAccept.disabled = !consentCheck.checked; });
  consentAccept.addEventListener('click', async () => {
    if (!consentCheck.checked || consentCheck.disabled) return;
    consentCheck.disabled = true;
    const feedback = consent.querySelector<HTMLElement>('[data-review-status]')!;
    feedback.textContent = 'جارٍ حفظ الموافقة وتجهيز المساحة…';
    consentAccept.disabled = true;
    setStatus('جارٍ حفظ الموافقة وبدء مساحة التجربة…', 'pending');
    try {
      await post('consent', { version: consentAccept.dataset.version ?? consentVersion });
      consentCheck.checked = false;
      await load();
    } catch (error) {
      setStatus((error as Error).message, 'error');
      showError('لم نتأكد من تفعيل المساحة. أعد تحميل الحالة قبل تقديم طلب آخر.');
      errorRetry.focus({ preventScroll: true });
    } finally {
      feedback.textContent = '';
      consentCheck.disabled = false;
    }
  });
  for (const trigger of [retry, errorRetry, refresh]) {
    trigger.addEventListener('click', async () => {
      const restore = captureRecoveryFocus(trigger);
      try {
        await load();
      } finally {
        const destination = blocked.hidden ? status : blocked;
        if (!destination.hasAttribute('tabindex')) destination.tabIndex = -1;
        restore(trigger, errorRetry, retry, destination);
      }
    });
  }
  let signedOut = false;
  revoke.addEventListener('click', () => {
    void (async () => {
      revoke.disabled = true;
      sessionResult.textContent = 'جارٍ إلغاء الجلسات…';
      try {
        const result = await post<{ revoked: number }>('sessions/revoke-all', {});
        sessionResult.textContent = `أُلغيت ${result.revoked} جلسة. جارٍ الخروج…`;
        signedOut = true;
        notifyWorkspaceSignOut();
      } catch (error) {
        sessionResult.textContent = (error as Error).message;
        revoke.disabled = false;
      }
    })();
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) workspace.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  function retireWorkspace() {
    if (scopeEnded) return;
    scopeEnded = true;
    requestScope.abort();
    pendingOperations.clear();
    writeOwners.clear();
    cooldowns.clear();
    panelReads.clear();
    recordedOutcomes = [];
    writeRecovery.hidden = true;
    writeRecovery.textContent = '';
    lastEvidence = undefined;
    supportingAssets = undefined;
    supportingAssessments = undefined;
    kernelApprovals = undefined;
    kernelAssessments = undefined;
    riskData = { assets: [], assessments: [], approvals: [], ledger: [] };
    riskKnown.clear();
    delete document.documentElement.dataset.labAuthorizedWorkspace;
    requestVersion += 1;
    clearInterval(tick);
    chat?.setAccess(null, false, 'انتهت الجلسة');
    cancelAigasReveal(workspace);
    workspace.hidden = true;
    workspace.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => dialog.close());
    workspace.replaceChildren();
    consent.hidden = true;
  }

  document.addEventListener('workspace-selection-scope-changed', retireWorkspace);
  document.addEventListener('workspace-session-ended', () => {
    if (scopeEnded) return;
    retireWorkspace();
    // The account menu owns its own post-sign-out destination; navigating here
    // would race that redirect and could bounce a signed-out visitor back into
    // the Google sign-in route.
    if (document.documentElement.dataset.signingOut === 'true') return;
    showError('انتهت جلسة الدخول. أعد تسجيل الدخول للمتابعة.');
    status.dataset.presentationState = 'session-expired';
    location.replace(signedOut ? location.pathname : signIn);
  });

  void load();
}

// Keep a single navigation tree so live entitlements survive viewport changes.
// Below 600px the rail lives in the drawer, 600-999px uses a drawer trigger in
// the sticky topbar, 1000-1199px keeps a compact icon rail that can expand into
// the same accessible drawer, and 1200px+ keeps the expanded sidebar.
function mountNavigation(shell: HTMLElement) {
  const rail = shell.querySelector<HTMLElement>('#lab-navigation')!;
  const toggle = shell.querySelector<HTMLButtonElement>('.lab-toggle')!;
  const drawer = shell.querySelector<HTMLDialogElement>('#lab-drawer')!;
  const close = rail.querySelector<HTMLButtonElement>('.lab-close')!;
  const narrow = matchMedia('(max-width: 999px)');
  const railMode = matchMedia('(min-width: 1000px) and (max-width: 1199px)');
  const stickyBar = matchMedia('(min-width: 600px)');
  const topbar = shell.querySelector<HTMLElement>('.lab-app-top')!;
  const measureTopbar = () => {
    const height = stickyBar.matches ? Math.ceil(topbar.getBoundingClientRect().height) : 0;
    shell.style.setProperty('--lab-topbar-height', `${height}px`);
  };
  const topbarObserver = new ResizeObserver(measureTopbar);
  topbarObserver.observe(topbar);
  window.addEventListener('pagehide', () => topbarObserver.disconnect());
  window.addEventListener('pageshow', () => topbarObserver.observe(topbar));
  let collapsed = false;
  function sync() {
    const mobile = narrow.matches;
    const railCompact = !mobile && railMode.matches;
    const overlay = mobile || railCompact;
    const focus = document.activeElement;
    const focusInRail = focus instanceof HTMLElement && rail.contains(focus);
    const wasOpen = drawer.open;

    if (!overlay && wasOpen) drawer.close();
    if (mobile) {
      if (rail.parentElement !== drawer) drawer.append(rail);
    } else if (railCompact) {
      if (wasOpen && rail.parentElement !== drawer) drawer.append(rail);
      if (!wasOpen && rail.parentElement === drawer) drawer.after(rail);
    } else if (rail.parentElement === drawer) {
      drawer.after(rail);
    }

    rail.hidden = !mobile && !railCompact && collapsed;
    shell.classList.toggle('rail-closed', !overlay && collapsed);
    close.hidden = !(mobile || (railCompact && drawer.open));
    toggle.hidden = false;
    toggle.setAttribute('aria-expanded', String(overlay ? drawer.open : !collapsed));
    toggle.setAttribute('aria-controls', overlay ? drawer.id : rail.id);
    if (overlay) toggle.setAttribute('aria-haspopup', 'dialog');
    else toggle.removeAttribute('aria-haspopup');
    measureTopbar();

    if (focusInRail) {
      const target = overlay ? (drawer.open ? focus : toggle)
        : rail.hidden ? toggle
        : focus === close ? (rail.querySelector<HTMLElement>('[aria-current="page"]') ?? rail.querySelector<HTMLElement>('.lab-app-brand')) : focus;
      target?.focus({ preventScroll: true });
    }
  }
  toggle.onclick = () => {
    if (narrow.matches || railMode.matches) {
      if (drawer.open) return;
      if (railMode.matches) drawer.append(rail);
      drawer.showModal();
      close.hidden = false;
      close.focus({ preventScroll: true });
      toggle.setAttribute('aria-expanded', 'true');
    } else {
      collapsed = !collapsed;
      sync();
    }
  };
  close.onclick = () => drawer.close();
  drawer.onclose = () => {
    sync();
    if (narrow.matches || railMode.matches) {
      toggle.setAttribute('aria-expanded', 'false');
      if (document.activeElement === document.body || drawer.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    }
  };
  // The panel fills its dialog box. Only a gesture starting and ending
  // on the native backdrop dismisses it.
  let backdropPress = false;
  drawer.onpointerdown = event => { backdropPress = event.target === drawer; };
  drawer.onclick = event => {
    if (backdropPress && event.target === drawer) drawer.close();
    backdropPress = false;
  };
  narrow.addEventListener('change', sync);
  railMode.addEventListener('change', sync);
  stickyBar.addEventListener('change', sync);
  sync();
}
if (root) mountNavigation(root);

function renderActivity(shell: HTMLElement, resource: 'ledger' | 'approvals', rows: LedgerEntry[] | Approval[], issue: string, retry?: () => Promise<void>) {
  const list = shell.querySelector<HTMLElement>(resource === 'ledger' ? '[data-recent-events]' : '[data-pending-reviews]');
  if (!list) return;
  const restore = captureResourceView(list, ['data-view-key', 'href']);
  list.replaceChildren();
  const appendText = (text: string) => {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
  };
  if (issue) appendText(rows.length ? `${issue}. تظهر آخر قراءة متاحة.` : issue);
  if (retry) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn-secondary';
    button.dataset.viewKey = 'retry';
    button.textContent = resource === 'ledger' ? 'أعد قراءة الأدلة' : 'أعد قراءة طلبات المراجعة';
    button.addEventListener('click', async () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      const restoreFocus = captureRecoveryFocus(button);
      button.setAttribute('aria-disabled', 'true');
      try {
        await retry();
      } catch {
        // Session invalidation is handled by the shared request path.
      } finally {
        button.removeAttribute('aria-disabled');
        list.tabIndex = -1;
        restoreFocus(button, list.querySelector<HTMLElement>('[data-view-key="retry"]'), list);
      }
    });
    row.append(button);
    list.append(row);
  }
  if (resource === 'ledger') {
    for (const entry of (rows as LedgerEntry[]).slice().sort((a, b) => b.sequence_no - a.sequence_no).slice(0, 5)) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = labRouteForSlug('ledger') + '?event=' + encodeURIComponent(entry.id);
      link.dir = 'ltr';
      link.textContent = '#' + entry.sequence_no + ' · ' + ledgerEventDisplay(entry.event_type);
      const time = document.createElement('time');
      time.dateTime = entry.created_at;
      time.textContent = trialDate(entry.created_at);
      item.append(link, time);
      list.append(item);
    }
    if (!issue && !rows.length) appendText('لا توجد أدلة مسجّلة بعد.');
  } else {
    const pending = (rows as Approval[]).filter(item => item.derived_status === 'PENDING');
    for (const request of pending.slice(0, 5)) appendText(request.title);
    if (!issue && !pending.length) appendText('لا توجد طلبات بانتظار المراجعة.');
  }
  restore();
}
