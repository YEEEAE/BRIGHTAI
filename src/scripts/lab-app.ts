import { loadSelection, saveSelection, setSelectionNamespace } from '../features/governance-lab/shared/selection-store';
import type { ResourceState } from '../features/governance-lab/risk-engine/types';
import { restoreWorkspacePreferences } from './workspace-preferences';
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
  let tick: ReturnType<typeof setInterval> | undefined;
  let requestVersion = 0;
  let expiredHandled = false;
  const labels: Record<string, string> = {
    active: 'نشطة', expiring: 'تنتهي قريبًا', read_only_export: 'للقراءة والتصدير فقط',
    purged: 'محذوفة', pending_consent: 'بانتظار الموافقة', pending_verification: 'بانتظار التحقق',
    ADMIN: 'مدير المساحة', APPROVER: 'مراجع الالتزام', ANALYST: 'محلل', VIEWER: 'مشاهد',
  };
  const trialLabels: Record<string, string> = { active: 'التجربة نشطة', expiring: 'التجربة تنتهي قريبًا', read_only_export: 'التجربة للقراءة والتصدير', licensed: 'وصول مؤسسي' };

  class LabRequestError extends Error {
    constructor(message: string, readonly status?: number, readonly code?: string) {
      super(message);
    }
  }

  function setStatus(text: string, state: 'pending' | 'complete' | 'error' = 'complete') {
    status.textContent = text;
    status.dataset.operationState = state;
  }

  function setConnection(text: string, state: 'online' | 'offline' = 'online') {
    connection.textContent = text;
    connection.dataset.state = state;
  }

  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const normalized = path.replace(/\/+$/, '');
    let response: Response;
    try {
      response = await appFetch(auth, `/app/api/trial/workspace/${normalized}/`, { cache: 'no-store', ...init });
    } catch (error) {
      if (error instanceof Error && 'unauthorized' in error && error.unauthorized === true) {
        throw new LabRequestError('انتهت جلسة الدخول. سجّل الدخول مرة ثانية.', 401);
      }
      throw new LabRequestError('تعذر الاتصال بالخادم. تعرض هذه المساحة بيانات الخادم فقط؛ لا توجد نتائج محلية بديلة.', undefined, 'NETWORK');
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = response.status === 429 ? 'وصلت إلى حد الطلبات. انتظر قليلًا ثم حاول مرة أخرى.'
        : data.code === 'PROCESSING_ENVELOPE_NOT_APPROVED' ? 'المعالجة بالنموذج تنتظر اعتماد سياسة البيانات. لم تُرسل أي بيانات.'
        : data.message ?? 'تعذر إكمال الطلب.';
      throw new LabRequestError(message, response.status, data.code);
    }
    return data as T;
  }

  async function readPanel<T>(path: string, label: string): Promise<{ data: T | null; issue: string }> {
    try {
      return { data: await call<T>(path), issue: '' };
    } catch (error) {
      if (error instanceof LabRequestError && error.status === 401) throw error;
      return {
        data: null,
        issue: error instanceof LabRequestError && error.status === 403
          ? `صلاحية القراءة غير متاحة · ${label}`
          : `تعذر تحميل البيانات · ${label}`,
      };
    }
  }

  function post<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
    return call<T>(path, { signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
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
      if (element) humanGate = mountHumanGate(element, { post, openEvidence, refresh: load });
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
    if (infoRequestPanel) mountInformationRequest(infoRequestPanel, { call, post, refresh: load });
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
        reject(new LabRequestError('استغرق تحميل المساحة وقتًا أطول من المتوقع.', undefined, 'TIMEOUT'));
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
    document.dispatchEvent(new Event('workspace-selection-scope-changed'));
    requestVersion++;
    showBlocked('انتهت الجلسة. جارٍ فتح صفحة الدخول…');
    setStatus('انتهت الجلسة. جارٍ فتح صفحة الدخول…', 'error');
    window.setTimeout(() => location.assign(signIn), 900);
  }

  let riskResourcesLoaded = false;
  let viewRestored = false;
  function restoreView() {
    if (viewRestored || !section) return;
    viewRestored = true;
    const saved = loadSelection('view')?.[section];
    if (!saved) return;
    const toggle = root.querySelector<HTMLButtonElement>('[data-fwi-inspector-open], [data-risk-inspector-toggle]');
    const explicitContext = ['workflow', 'check', 'assessment', 'approval', 'event'].some(key => new URLSearchParams(location.search).has(key));
    if (explicitContext) return;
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

  async function load() {
    const version = ++requestVersion;
    retry.hidden = true;
    errorPanel.hidden = true;
    setStatus('جارٍ تحميل مساحة العمل من الخادم…', 'pending');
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
      if (summary.tenant_id) scope.labAuthorizedWorkspace = summary.tenant_id;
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
      renderClock(summary);
      renderCounts(summary);
      setStatus(lifecycle.can_write ? 'مساحة العمل جاهزة.' : 'انتهت نافذة الكتابة. يمكنك القراءة والتصدير فقط.');
      if (consentCheck.disabled) status.focus();
      mountProduct();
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
        const data = { assets: [] as Asset[], assessments: [] as Assessment[], approvals: [] as Approval[], ledger: [] as LedgerEntry[] };
        const states: Record<keyof typeof data, ResourceState> = {
          assets: 'loading', assessments: 'loading', approvals: 'loading', ledger: 'loading',
        };
        const publish = () => target.update(data.assets, data.assessments, data.approvals, data.ledger, states);
        const read = async <K extends keyof typeof data>(
          key: K, request: Promise<(typeof data)[K]>,
        ) => {
          try {
            const rows = await request;
            if (version !== requestVersion) return;
            data[key] = rows;
            states[key] = rows.length ? 'available' : 'empty';
          } catch (error) {
            if (version !== requestVersion) return;
            const status = error instanceof LabRequestError ? error.status : undefined;
            if (status === 401) {
              expireRiskSession();
              return;
            }
            states[key] = status === 403 ? 'restricted' : status === 404 ? 'unavailable' : 'failed';
          }
          if (!riskResourcesLoaded) publish();
        };
        if (!riskResourcesLoaded) publish();
        await Promise.all([
          read('assets', call<{ assets: Asset[] }>('assets').then(value => value.assets)),
          read('assessments', call<{ assessments: Assessment[] }>('assessments').then(value => value.assessments)),
          read('approvals', call<{ approvals: Approval[] }>('approvals').then(value => value.approvals)),
          read('ledger', call<{ entries: LedgerEntry[] }>('ledger').then(value => value.entries)),
        ]);
        if (version !== requestVersion) return;
        publish();
        restoreView();
        riskResourcesLoaded = true;
        if (assetId) {
          const select = root.querySelector<HTMLSelectElement>('#assess-asset');
          if (select && data.assets.some(asset => asset.id === assetId)) {
            select.value = assetId;
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        return;
      }

      if (ledger || firewall) {
        const evidence = await readPanel<{ entries: LedgerEntry[] }>('ledger', 'سجل الأدلة');
        if (version !== requestVersion) return;
        if (evidence.data) ledger?.update(evidence.data.entries, lifecycle.can_write);
        else ledger?.setUnavailable(evidence.issue);
        firewall?.setHistory(evidence.data?.entries ?? [], evidence.issue || null);
        await firewall?.initialChecks;
        if (version !== requestVersion) return;
        if (!evidence.issue) restoreView();
        if (evidence.issue) setStatus(evidence.issue, 'error');
        return;
      }

      if (kernel) {
        const [approvals, evidence, assessments] = await Promise.all([
          readPanel<{ approvals: Approval[] }>('approvals', 'طلبات المراجعة'),
          readPanel<{ entries: LedgerEntry[] }>('ledger', 'سجل الأدلة'),
          readPanel<{ assessments: Assessment[] }>('assessments', 'تقييمات المخاطر'),
        ]);
        if (version !== requestVersion) return;
        kernel.setWorkspace({
          approvals: approvals.data?.approvals ?? [],
          ledger: evidence.data?.entries ?? [],
          assessments: assessments.data?.assessments ?? [],
          resourceIssues: { approvals: approvals.issue, ledger: evidence.issue, assessments: assessments.issue },
        });
        await kernel.initialDetails;
        if (version === requestVersion) restoreView();
        return;
      }

      if (!humanGate && !chat) {
        if (!section) {
          const [evidence, approvals] = await Promise.all([call<{ entries: LedgerEntry[] }>('ledger'), call<{ approvals: Approval[] }>('approvals')]);
          if (version === requestVersion) renderActivity(root, evidence.entries, approvals.approvals);
        }
        return;
      }

      const [assets, assessments, approvals] = await Promise.all([
        readPanel<{ assets: Asset[] }>('assets', 'الأصول'),
        readPanel<{ assessments: Assessment[] }>('assessments', 'تقييمات المخاطر'),
        humanGate ? readPanel<{ approvals: Approval[] }>('approvals', 'طلبات المراجعة') : Promise.resolve(null),
      ]);
      if (version !== requestVersion) return;
      humanGate?.setSupportingDataIssue([assets.issue, assessments.issue].filter(Boolean).join(' · '));
      if (humanGate && approvals?.data) humanGate.update(approvals.data.approvals, assets.data?.assets ?? [], assessments.data?.assessments ?? [], summary.role);
      else if (humanGate && approvals) humanGate.setUnavailable(approvals.issue);
      if (chat) chat.updateAssessments(assets.data?.assets ?? [], assessments.data?.assessments ?? [], [assets.issue, assessments.issue].filter(Boolean).join(' · '));
      if (!assets.issue && !assessments.issue && !approvals?.issue) restoreView();
      if (assets.issue || assessments.issue || approvals?.issue) {
        setStatus([assets.issue, assessments.issue, approvals?.issue].filter(Boolean).join(' · '), 'error');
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
      if (risk) risk.setUnavailable(error instanceof LabRequestError && error.status === 403);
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
      errorRetry.focus();
    } finally {
      feedback.textContent = '';
      consentCheck.disabled = false;
    }
  });
  retry.addEventListener('click', () => { void load(); });
  errorRetry.addEventListener('click', () => { void load(); });
  refresh.addEventListener('click', () => { void load(); });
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
  document.addEventListener('workspace-session-ended', () => {
    delete document.documentElement.dataset.labAuthorizedWorkspace;
    requestVersion += 1;
    clearInterval(tick);
    chat?.setAccess(null, false, 'انتهت الجلسة');
    workspace.hidden = true;
    consent.hidden = true;
    // The account menu owns its own post-sign-out destination; navigating here
    // would race that redirect and could bounce a signed-out visitor back into
    // the Google sign-in route.
    if (document.documentElement.dataset.signingOut === 'true') return;
    showError('انتهت جلسة الدخول. أعد تسجيل الدخول للمتابعة.');
    location.replace(signedOut ? location.pathname : signIn);
  });

  void load();
}

// Keep a single navigation tree so live entitlements survive viewport changes.
function mountNavigation(shell: HTMLElement) {
  const rail = shell.querySelector<HTMLElement>('#lab-navigation')!;
  const toggle = shell.querySelector<HTMLButtonElement>('.lab-toggle')!;
  const drawer = shell.querySelector<HTMLDialogElement>('#lab-drawer')!;
  const close = rail.querySelector<HTMLButtonElement>('.lab-close')!;
  const compact = matchMedia('(max-width: 999px)');
  let collapsed = false;
  function sync() {
    const mobile = compact.matches;
    if (!mobile && drawer.open) drawer.close();
    if (mobile) drawer.append(rail);
    else drawer.after(rail);
    rail.hidden = !mobile && collapsed;
    shell.classList.toggle('rail-closed', rail.hidden);
    close.hidden = !mobile;
    toggle.hidden = false;
    toggle.setAttribute('aria-expanded', String(mobile ? drawer.open : !collapsed));
    toggle.setAttribute('aria-controls', mobile ? drawer.id : rail.id);
  }
  toggle.onclick = () => {
    if (compact.matches) {
      drawer.showModal();
      toggle.setAttribute('aria-expanded', 'true');
    } else {
      collapsed = !collapsed;
      sync();
    }
  };
  close.onclick = () => drawer.close();
  drawer.onclose = () => {
    if (compact.matches) toggle.setAttribute('aria-expanded', 'false');
  };
  compact.addEventListener('change', sync);
  sync();
}
if (root) mountNavigation(root);

function renderActivity(shell: HTMLElement, entries: LedgerEntry[], approvals: Approval[]) {
  const events = shell.querySelector<HTMLElement>('[data-recent-events]')!;
  const reviews = shell.querySelector<HTMLElement>('[data-pending-reviews]')!;
  events.replaceChildren();
  reviews.replaceChildren();
  const appendText = (list: HTMLElement, text: string) => {
    const item = document.createElement('li');
    item.textContent = text;
    list.append(item);
  };
  for (const entry of [...entries].sort((a,b) => b.sequence_no - a.sequence_no).slice(0,5)) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = labRouteForSlug('ledger') + '?event=' + encodeURIComponent(entry.id);
    link.dir = 'ltr';
    link.textContent = '#' + entry.sequence_no + ' · ' + ledgerEventDisplay(entry.event_type);
    const time = document.createElement('time');
    time.dateTime = entry.created_at;
    time.textContent = trialDate(entry.created_at);
    item.append(link,time);
    events.append(item);
  }
  if (!events.childElementCount) appendText(events,'لا توجد أدلة مسجّلة بعد.');
  const pending = approvals.filter(item => item.derived_status === 'PENDING');
  for (const request of pending.slice(0,5)) appendText(reviews,request.title);
  if (!pending.length) appendText(reviews,'لا توجد طلبات بانتظار المراجعة.');
}
