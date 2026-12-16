import { trialClockText, trialCountdown, trialDate, trialStateLabel } from '../../trial/lifecycle/presentation';
import { appFetch, createWorkspaceAuth, getWorkspaceSession } from '../../../scripts/workspace-context';
import type { LegacyTrialSummary, TrialSummary, WorkspaceDashboard } from './types';

const root = document.querySelector<HTMLElement>('[data-profile]')!;
const status = root.querySelector<HTMLElement>('[data-profile-status]')!;
const details = root.querySelector<HTMLElement>('[data-profile-details]')!;
const name = root.querySelector<HTMLElement>('[data-profile-name]')!;
const email = root.querySelector<HTMLElement>('[data-profile-email]')!;
const accountId = root.querySelector<HTMLElement>('[data-profile-id]')!;
const avatar = root.querySelector<HTMLElement>('[data-profile-avatar]')!;
const joined = root.querySelector<HTMLElement>('[data-profile-joined]')!;
const joinedRow = root.querySelector<HTMLElement>('[data-profile-joined-row]')!;
const lastLogin = root.querySelector<HTMLElement>('[data-profile-last-login]')!;
const sessions = root.querySelector<HTMLElement>('[data-profile-sessions]')!;
const sessionsRow = root.querySelector<HTMLElement>('[data-profile-sessions-row]')!;
const verify = root.querySelector<HTMLElement>('[data-profile-verify]')!;
const retry = root.querySelector<HTMLButtonElement>('[data-profile-retry]')!;
const empty = root.querySelector<HTMLElement>('[data-profile-empty]')!;
const loading = root.querySelector<HTMLElement>('[data-profile-loading]')!;
const state = root.querySelector<HTMLElement>('[data-profile-state]')!;
const stateMessage = root.querySelector<HTMLElement>('[data-profile-state-message]')!;
const verified = root.querySelector<HTMLElement>('[data-profile-verified]')!;
const emailStatus = root.querySelector<HTMLElement>('[data-profile-email-status]')!;
const plan = root.querySelector<HTMLElement>('[data-profile-plan]')!;
const continueTrial = root.querySelector<HTMLAnchorElement>('[data-profile-continue]')!;
const trialRetry = root.querySelector<HTMLButtonElement>('[data-profile-reload]')!;
const membershipRetry = root.querySelector<HTMLButtonElement>('[data-profile-memberships-retry]')!;
const login = root.querySelector<HTMLElement>('[data-profile-login]')!;
const memberships = root.querySelector<HTMLUListElement>('[data-profile-memberships]')!;
const membershipStatus = root.querySelector<HTMLElement>('[data-profile-memberships-status]')!;
const trial = root.querySelector<HTMLElement>('[data-profile-trial]')!;
const trialWindow = root.querySelector<HTMLElement>('[data-profile-window]')!;
const trialClock = root.querySelector<HTMLElement>('[data-profile-clock]')!;
const trialProgress = root.querySelector<HTMLProgressElement>('[data-trial-progress]')!;
const trialStart = root.querySelector<HTMLElement>('[data-profile-start]')!;
const trialProducts = root.querySelector<HTMLElement>('[data-profile-products]')!;
const exportRow = root.querySelector<HTMLElement>('[data-profile-export-row]')!;
const exportEnd = root.querySelector<HTMLElement>('[data-profile-export-end]')!;
const trialEnd = root.querySelector<HTMLElement>('[data-profile-end]')!;
const trialLink = root.querySelector<HTMLAnchorElement>('[data-profile-trial-link]')!;
const copy = root.querySelector<HTMLButtonElement>('[data-profile-copy]')!;
const copyStatus = root.querySelector<HTMLElement>('[data-profile-copy-status]')!;
const auth = createWorkspaceAuth();
let generation = 0;
let trialTimer: ReturnType<typeof setInterval> | undefined;

function clear() {
  generation++;
  clearInterval(trialTimer);
  trialTimer = undefined;
  details.hidden = true;
  name.textContent = email.textContent = accountId.textContent = avatar.textContent = joined.textContent = lastLogin.textContent = sessions.textContent = copyStatus.textContent = '';
  joinedRow.hidden = sessionsRow.hidden = verify.hidden = empty.hidden = retry.hidden = verified.hidden = true;
  state.hidden = loading.hidden = plan.hidden = continueTrial.hidden = trialRetry.hidden = membershipRetry.hidden = true;
  trial.className = 'pill pill-neutral';
  trialClock.hidden = true;
  copy.disabled = true;
  memberships.replaceChildren();
  membershipStatus.textContent = '';
  trial.textContent = trialClock.textContent = trialStart.textContent = trialEnd.textContent = '';
  trialWindow.hidden = trialProducts.hidden = exportRow.hidden = true;
  exportEnd.textContent = '';
  trialProgress.value = 0;
  trialLink.href = '/app/lab/';
}

async function readApi<T>(path: string, useSelectedWorkspace = false): Promise<{ status: number; data: T | null }> {
  const response = await appFetch(auth, path, {}, { useSelectedWorkspace });
  if (!response.ok) return { status: response.status, data: null };
  return { status: response.status, data: await response.json() as T };
}

function formatDate(value: unknown) {
  if (typeof value !== 'string' && !(value instanceof Date)) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : trialDate(date.toISOString());
}

const roleLabels: Record<string, string> = { OWNER: 'مالك', ADMIN: 'مدير', MEMBER: 'عضو' };

function setAccountState(message: string, expired: boolean) {
  loading.hidden = true;
  state.hidden = false;
  status.textContent = stateMessage.textContent = message;
  login.hidden = !expired;
  retry.hidden = expired;
}

function renderMemberships(data: WorkspaceDashboard, version: number) {
  const list = document.createDocumentFragment();
  for (const member of data.memberships) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(member.tenant_id)) {
      throw new Error('Invalid workspace identifier');
    }
    const template = root.querySelector<HTMLTemplateElement>('[data-profile-membership-template]')!;
    const row = template.content.cloneNode(true) as DocumentFragment;
    function field<T extends HTMLElement = HTMLElement>(key: string) {
      return row.querySelector<T>(`[data-member-${key}]`)!;
    }
    const title = typeof member.name === 'string' && member.name.trim() ? member.name : 'مساحة عمل';
    const selected = member.tenant_id === data.tenant?.tenant_id;
    field('name').textContent = field('organization').textContent = title;
    field('current').hidden = !selected;
    field('role').textContent = roleLabels[member.role] ?? 'دور غير معروف';
    field<HTMLAnchorElement>('link').href = `/app/lab/kernel/?${new URLSearchParams({ workspace: member.tenant_id })}`;

    const disclosure = field<HTMLButtonElement>('expand');
    const extra = field('extra');
    extra.id = `profile-membership-${member.tenant_id}`;
    disclosure.setAttribute('aria-controls', extra.id);
    const permissions = field('permissions');
    const memberAdmin = field('member-admin');
    const showCapabilities = (scope: WorkspaceDashboard) => {
      if (scope.tenant?.tenant_id !== member.tenant_id ||
          typeof scope.canManageMembers !== 'boolean' || typeof scope.canManageProducts !== 'boolean') return false;
      memberAdmin.textContent = scope.canManageMembers ? 'متاحة وفق ضوابط المساحة' : 'غير متاحة لهذا الحساب';
      permissions.textContent = scope.canManageProducts ? 'إدارة إتاحة المنتجات' : 'إتاحة المنتجات حسب الأذونات';
      return true;
    };
    let loaded = showCapabilities(data);
    let pending = false;
    disclosure.addEventListener('click', async () => {
      extra.hidden = !extra.hidden;
      disclosure.setAttribute('aria-expanded', String(!extra.hidden));
      if (extra.hidden || loaded || pending) return;
      pending = true;
      permissions.textContent = memberAdmin.textContent = 'جارٍ التحقق…';
      const selector = new URLSearchParams({ workspace: member.tenant_id });
      try {
        const { data: scope } = await readApi<WorkspaceDashboard>(`/app/api/kernel/?${selector}`);
        if (version !== generation) return;
        if (scope && showCapabilities(scope)) {
          loaded = true;
          return;
        }
        permissions.textContent = memberAdmin.textContent = 'تحقّق من الإتاحة في مساحة العمل.';
      } catch {
        if (version === generation) permissions.textContent = memberAdmin.textContent = 'تعذر تحميل الصلاحيات.';
      } finally {
        pending = false;
      }
    });
    list.append(row);
  }
  memberships.replaceChildren(list);
  empty.hidden = data.memberships.length !== 0;
  membershipStatus.textContent = '';
}

const legacyLabels = {
  NOT_STARTED: 'لم تبدأ التجربة بعد.',
  NOT_CONFIGURED: 'التجربة غير مهيأة حاليًا.',
  ACTIVE: 'التجربة نشطة.',
  EXPIRED: 'انتهت التجربة.',
};

async function loadTrial(version: number, refreshOnExpiry = true) {
  const summary = await readApi<TrialSummary>('/app/api/trial/workspace/summary/');
  if (version !== generation) return;
  const workspace = summary.data;
  if (workspace?.tenant_id) {
    trial.textContent = trialStateLabel(workspace.state, workspace.purge_confirmed === true);
    plan.hidden = false;
    trialLink.href = '/app/lab/';
    const lifecycle = workspace.lifecycle;
    const canWrite = lifecycle?.can_write === true;
    const canRead = lifecycle?.can_read === true;
    trial.className = `pill ${canWrite ? 'pill-active' : canRead ? 'pill-neutral' : 'pill-expired'}`;
    trialProducts.hidden = continueTrial.hidden = !canRead;
    const activity: Record<string,[string,string]> = {
      firewall:['checks','فحوص'], ledger:['ledger','أحداث'],
      'risk-engine':['assessments','تقييمات'], 'human-gate':['approvals','طلبات'],
    };
    for (const link of trialProducts.querySelectorAll<HTMLAnchorElement>('[data-product]')) {
      const slug = link.dataset.product!;
      const enabled = workspace.products?.[slug]?.enabled;
      const metric = activity[slug];
      const count = metric && workspace.counts?.[metric[0]];
      link.querySelector('[data-product-access]')!.textContent =
        enabled === true ? 'متاح' : enabled === false ? 'غير متاح' : 'غير متحقق';
      link.querySelector('[data-product-count]')!.textContent =
        metric && typeof count === 'number' ? metric[1] + ' · ' + count : '—';
      if (enabled === false) link.removeAttribute('href');
      else link.href = '/app/lab/' + slug + '/';
    }
    continueTrial.textContent = canWrite ? 'متابعة التجربة' : 'فتح المختبر للقراءة';
    const start = formatDate(lifecycle?.started_at);
    const end = formatDate(lifecycle?.expires_at);
    if (!lifecycle || !start || !end || lifecycle.remaining_ms == null || !Number.isFinite(lifecycle.remaining_ms)) return;
    const duration = Date.parse(lifecycle.expires_at ?? '') - Date.parse(lifecycle.started_at ?? '');
    if (duration <= 0) return;
    trialWindow.hidden = false;
    trialStart.textContent = start;
    trialEnd.textContent = end;
    const exportDate = formatDate(lifecycle.read_only_until);
    exportRow.hidden = true;
    if (lifecycle.can_export && exportDate) {
      exportEnd.textContent = exportDate;
      exportRow.hidden = false;
    }
    const remainingTime = trialCountdown(lifecycle.remaining_ms);
    const tick = () => {
      const remaining = canWrite ? remainingTime() : 0;
      trialProgress.value = Math.max(0, 100 * (1 - remaining / duration));
      trialClock.textContent = trialClockText(remaining);
      trialClock.hidden = !canWrite || remaining <= 0;
      if (canWrite && remaining <= 0) {
        clearInterval(trialTimer);
        trial.textContent = 'انتهت نافذة الكتابة.';
        trial.className = 'pill pill-neutral';
        trialProducts.hidden = continueTrial.hidden = true;
        // The elapsed countdown never confirms retention or deletion.
        if (refreshOnExpiry) void loadTrial(version, false).catch(() => showTrialError(version));
      }
    };
    if (canWrite) trialTimer = setInterval(tick, 1000);
    tick();
    return;
  }
  if (workspace?.state === 'pending_consent') {
    trial.textContent = trialStateLabel(workspace.state);
    trialLink.href = '/app/lab/';
    return;
  }
  // Older installations can expose the legacy trial endpoint alone.
  if (summary.status !== 404 && summary.status !== 200) throw new Error('Trial summary unavailable');
  const { data } = await readApi<LegacyTrialSummary>('/app/api/trial/');
  if (version !== generation) return;
  if (!data || !Object.hasOwn(legacyLabels, data.status)) throw new Error('Trial status unavailable');
  trial.textContent = legacyLabels[data.status];
  if (data.status === 'ACTIVE' && typeof data.remainingSeconds === 'number' && Number.isFinite(data.remainingSeconds)) {
    trial.className = 'pill pill-active';
    const remainingTime = trialCountdown(data.remainingSeconds * 1000);
    const tick = () => {
      const remaining = remainingTime();
      trialClock.textContent = trialClockText(remaining);
      trialClock.hidden = remaining <= 0;
      if (remaining <= 0) {
        clearInterval(trialTimer);
        trial.className = 'pill pill-expired';
        trial.textContent = legacyLabels.EXPIRED;
      }
    };
    trialTimer = setInterval(tick, 1000);
    tick();
  }
}

function showTrialError(version: number) {
  if (version !== generation) return;
  trial.textContent = 'تعذر تحميل حالة التجربة حاليًا.';
  trialRetry.hidden = false;
}

async function load() {
  clear();
  const version = generation;
  loading.hidden = false;
  status.textContent = 'جارٍ التحقق من حسابك…';
  login.hidden = true;
  const result = await getWorkspaceSession(auth, true).catch(() => null);
  if (version !== generation) return;
  const user = result?.data?.session && result.data.user;
  if (!user) {
    const failed = !result || Boolean(result.error);
    setAccountState(failed ? 'تعذر التحقق من الحساب حاليًا.' : 'سجّل الدخول لعرض ملفك الشخصي.', !failed);
    return;
  }
  name.textContent = user.name?.trim() || 'حساب BRIGHTAI';
  email.textContent = user.email || 'غير متاح';
  accountId.textContent = user.id || 'غير متاح';
  avatar.textContent = (Array.from(String(user.name?.trim() || user.email || ''))[0] || 'م').toUpperCase();
  copy.disabled = !user.id;
  const joinedDate = formatDate(user.createdAt);
  joined.textContent = joinedDate;
  joinedRow.hidden = !joinedDate;
  lastLogin.textContent = formatDate(result.data.session.createdAt) || 'غير متاح';
  verify.hidden = Boolean(user.emailVerified);
  verified.hidden = !user.emailVerified;
  emailStatus.textContent = user.emailVerified ? 'موثّق' : 'بانتظار التوثيق';
  emailStatus.className = user.emailVerified ? 'pill pill-active' : 'pill pill-neutral';
  loading.hidden = true;
  details.hidden = false;
  status.textContent = '';
  membershipStatus.textContent = 'جارٍ تحميل العضويات…';
  trial.textContent = 'جارٍ تحميل حالة التجربة…';

  void readApi<WorkspaceDashboard>('/app/api/kernel/', true).then(({ data }) => {
    if (version !== generation) return;
    if (!Array.isArray(data?.memberships)) throw new Error('Memberships unavailable');
    renderMemberships(data, version);
  }).catch(() => {
    if (version !== generation) return;
    membershipStatus.textContent = 'تعذر تحميل العضويات حاليًا.';
    membershipRetry.hidden = false;
  });
  void loadTrial(version).catch(() => showTrialError(version));

  void fetch('/auth/api/list-sessions/?view=count', { credentials: 'same-origin', cache: 'no-store', redirect: 'error' })
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      if (version !== generation || !Number.isSafeInteger(data?.count) || data.count < 0) return;
      sessions.textContent = String(data.count);
      sessionsRow.hidden = false;
    })
    .catch(() => { /* Session count is optional. */ });
}

for (const button of [retry, trialRetry, membershipRetry]) {
  button.addEventListener('click', () => void load());
}
copy.addEventListener('click', async () => {
  const version = generation;
  const value = accountId.textContent;
  if (!value || copy.disabled) return;
  try {
    await navigator.clipboard.writeText(value);
    if (version === generation) copyStatus.textContent = 'تم نسخ معرّف الحساب.';
  } catch {
    if (version === generation) copyStatus.textContent = 'تعذر النسخ. يمكنك تحديد المعرّف ونسخه يدويًا.';
  }
});
document.addEventListener('workspace-session-ended', () => {
  clear();
  setAccountState('انتهت الجلسة. سجّل الدخول لعرض ملفك الشخصي.', true);
});
document.addEventListener('workspace-session-established', () => void load());
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
void load();
