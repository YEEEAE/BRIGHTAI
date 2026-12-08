import { trialClockText, trialDate, trialStateLabel } from '../features/trial/lifecycle/presentation';
import type { TrialLifecycle } from '../features/trial/lifecycle/presentation';
import { appFetch, createWorkspaceAuth, getWorkspaceSession } from './workspace-context';

interface TrialSummary {
  tenant_id: string | null;
  state: string;
  purge_confirmed?: boolean;
  lifecycle?: TrialLifecycle;
}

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
const create = root.querySelector<HTMLElement>('[data-profile-create]')!;
const login = root.querySelector<HTMLElement>('[data-profile-login]')!;
const memberships = root.querySelector<HTMLUListElement>('[data-profile-memberships]')!;
const membershipStatus = root.querySelector<HTMLElement>('[data-profile-memberships-status]')!;
const trial = root.querySelector<HTMLElement>('[data-profile-trial]')!;
const trialWindow = root.querySelector<HTMLElement>('[data-profile-window]')!;
const trialClock = root.querySelector<HTMLElement>('[data-profile-clock]')!;
const trialProgress = root.querySelector<HTMLProgressElement>('[data-profile-progress]')!;
const trialStart = root.querySelector<HTMLElement>('[data-profile-start]')!;
const trialProducts = root.querySelector<HTMLElement>('[data-profile-products]')!;
const exportRow = root.querySelector<HTMLElement>('[data-profile-export-row]')!;
const exportEnd = root.querySelector<HTMLElement>('[data-profile-export-end]')!;
const trialEnd = root.querySelector<HTMLElement>('[data-profile-end]')!;
const trialLink = root.querySelector<HTMLAnchorElement>('[data-profile-trial-link]')!;
const copy = root.querySelector<HTMLButtonElement>('[data-profile-copy]')!;
const copyStatus = root.querySelector<HTMLElement>('[data-profile-copy-status]')!;
const logout = root.querySelector<HTMLButtonElement>('[data-profile-sign-out]')!;
const actionStatus = root.querySelector<HTMLElement>('[data-profile-action-status]')!;
const auth = createWorkspaceAuth();
let generation = 0;
let signingOut = false;
let trialTimer: ReturnType<typeof setInterval> | undefined;

function clear() {
  generation++;
  clearInterval(trialTimer);
  trialTimer = undefined;
  details.hidden = true;
  name.textContent = email.textContent = accountId.textContent = avatar.textContent = joined.textContent = lastLogin.textContent = sessions.textContent = copyStatus.textContent = actionStatus.textContent = '';
  joinedRow.hidden = sessionsRow.hidden = verify.hidden = create.hidden = retry.hidden = true;
  copy.disabled = true;
  memberships.replaceChildren();
  membershipStatus.textContent = '';
  trial.textContent = trialClock.textContent = trialStart.textContent = trialEnd.textContent = '';
  trialWindow.hidden = trialProducts.hidden = exportRow.hidden = true;
  exportEnd.textContent = '';
  trialProgress.value = 0;
  trialLink.href = '/app/trial/';
}

async function readApi<T = any>(path: string, useSelectedWorkspace = false): Promise<T> {
  const response = await appFetch(auth, path, {}, { useSelectedWorkspace });
  if (!response.ok) throw new Error('unavailable');
  return response.json();
}

function formatDate(value: unknown) {
  if (typeof value !== 'string' && !(value instanceof Date)) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ar-SA', { calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short' });
}

async function load() {
  clear();
  const version = generation;
  status.textContent = 'جارٍ التحقق من حسابك…';
  login.hidden = true;
  const result = await getWorkspaceSession(auth, true).catch(() => null);
  if (version !== generation) return;
  const user = result?.data?.session && result.data.user;
  if (!user) {
    status.textContent = !result || result.error ? 'تعذر التحقق من الحساب حاليًا.' : 'سجّل الدخول لعرض ملفك الشخصي.';
    login.hidden = !!(!result || result.error);
    retry.hidden = !(!result || result.error);
    return;
  }
  name.textContent = user.name?.trim() || 'حساب BRIGHTAI';
  email.textContent = user.email || 'غير متاح';
  accountId.textContent = user.id || 'غير متاح';
  avatar.textContent = (user.name?.trim().split(/\s+/).slice(0, 2).map((part: string) => Array.from(part)[0]).join('') || 'م').toUpperCase();
  copy.disabled = !user.id;
  const joinedDate = formatDate(user.createdAt);
  joined.textContent = joinedDate;
  joinedRow.hidden = !joinedDate;
  lastLogin.textContent = formatDate(result.data.session.createdAt) || 'غير متاح';
  verify.hidden = !!user.emailVerified;
  details.hidden = false;
  status.textContent = user.emailVerified ? 'بريد موثّق' : 'بانتظار توثيق البريد';
  membershipStatus.textContent = 'جارٍ تحميل العضويات…';
  trial.textContent = 'جارٍ تحميل حالة التجربة…';

  void readApi('/app/api/kernel/', true).then(data => {
    if (version !== generation) return;
    if (!Array.isArray(data.memberships)) throw new Error('invalid memberships');
    const roles: Record<string, string> = { OWNER: 'مالك', ADMIN: 'مدير', MEMBER: 'عضو' };
    for (const member of data.memberships) {
      const item = document.createElement('li');
      const workspace = document.createElement('a');
      const id = typeof member.tenant_id === 'string' ? member.tenant_id : '';
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('invalid membership');
      workspace.href = `/app/kernel/?${new URLSearchParams({ workspace: id })}`;
      const label = document.createElement('bdi');
      label.textContent = typeof member.name === 'string' && member.name.trim() ? member.name : 'مساحة عمل';
      workspace.append(label);
      item.append(workspace, document.createTextNode(` — ${roles[member.role] || 'دور غير معروف'}${id === data.tenant?.tenant_id ? ' · مساحة العمل الحالية' : ''}`));
      memberships.append(item);
    }
    create.hidden = data.memberships.length !== 0;
    membershipStatus.textContent = data.memberships.length ? 'عضويات الحساب:' : 'لا توجد عضويات في مساحات عمل بعد.';
  }).catch(() => { if (version === generation) { memberships.replaceChildren(); membershipStatus.textContent = 'تعذر تحميل العضويات حاليًا.'; retry.hidden = false; } });

  void (async () => {
    const measuredAt = performance.now();
    const workspace = await readApi<TrialSummary>('/app/api/trial/workspace/summary/').catch(() => null);
    if (version !== generation) return;
    if (workspace?.tenant_id) {
      trial.textContent = trialStateLabel(workspace.state, workspace.purge_confirmed);
      trialLink.href = '/app/trial/workspace/';
      const lifecycle = workspace.lifecycle;
      trialProducts.hidden = lifecycle?.can_read !== true;
      const start = formatDate(lifecycle?.started_at);
      const end = formatDate(lifecycle?.expires_at);
      if (lifecycle && start && end && Number.isFinite(lifecycle.remaining_ms)) {
        const duration = Date.parse(lifecycle.expires_at) - Date.parse(lifecycle.started_at);
        if (duration <= 0) return;
        trialWindow.hidden = false;
        trialStart.textContent = start;
        trialEnd.textContent = end;
        if (lifecycle.can_export && formatDate(lifecycle.read_only_until)) {
          exportEnd.textContent = trialDate(lifecycle.read_only_until);
          exportRow.hidden = false;
        }
        const tick = () => {
          const remaining = Math.max(0, lifecycle.remaining_ms - (performance.now() - measuredAt));
          const seconds = Math.ceil(remaining / 1000);
          trialProgress.value = Math.max(0, 100 * (1 - remaining / duration));
          trialClock.textContent = trialClockText(remaining);
          trialClock.hidden = !lifecycle.can_write || !seconds;
          if (!seconds) {
            clearInterval(trialTimer);
            if (lifecycle.can_write) trial.textContent = 'انتهت نافذة الكتابة. افتح مساحة التجربة للتحقق من الإتاحة الحالية.';
          }
        };
        if (lifecycle.can_write) trialTimer = setInterval(tick, 1000);
        tick();
      }
      return;
    }
    if (workspace?.state === 'pending_consent') {
      trial.textContent = trialStateLabel(workspace.state);
      trialLink.href = '/app/trial/workspace/';
      return;
    }
    const data = await readApi('/app/api/trial/');
    if (version !== generation) return;
    const labels: Record<string, string> = { NOT_STARTED: 'لم تبدأ التجربة بعد.', NOT_CONFIGURED: 'التجربة غير مهيأة حاليًا.', ACTIVE: 'التجربة نشطة.', EXPIRED: 'انتهت التجربة.' };
    trial.textContent = labels[data.status] || 'حالة التجربة غير متاحة حاليًا.';
    if (data.status === 'ACTIVE' && typeof data.remainingSeconds === 'number' && Number.isFinite(data.remainingSeconds)) {
      const start = performance.now();
      const duration = Math.max(0, Math.floor(data.remainingSeconds));
      const tick = () => {
        const seconds = Math.max(0, duration - Math.floor((performance.now() - start) / 1000));
        const clock = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
        trial.textContent = seconds ? `التجربة نشطة · المتبقي ${clock}` : 'انتهت التجربة.';
        if (!seconds) clearInterval(trialTimer);
      };
      tick();
      if (duration > 0) trialTimer = setInterval(tick, 1000);
    }
  })().catch(() => { if (version === generation) { trial.textContent = 'تعذر تحميل حالة التجربة حاليًا.'; retry.hidden = false; } });

  void fetch('/auth/api/list-sessions/', { credentials: 'same-origin', cache: 'no-store', redirect: 'error' })
    .then(response => { if (!response.ok) throw new Error('unavailable'); return response.json(); })
    .then(rows => { if (version === generation && Array.isArray(rows)) { sessions.textContent = String(rows.length); sessionsRow.hidden = false; } })
    .catch(() => { /* Session count is optional. */ });
}

retry.addEventListener('click', () => void load());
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
logout.addEventListener('click', async () => {
  if (signingOut) return;
  signingOut = true;
  logout.disabled = true;
  const version = generation;
  actionStatus.textContent = 'جارٍ إنهاء الجلسة…';
  try {
    const result = await auth.signOut();
    if (result.error) throw result.error;
    location.replace('/products/#lab');
  } catch {
    if (version === generation) actionStatus.textContent = 'تعذر تأكيد تسجيل الخروج. حاول مرة ثانية.';
  } finally {
    signingOut = false;
    logout.disabled = false;
  }
});
document.addEventListener('workspace-session-ended', () => {
  clear();
  status.textContent = 'انتهت الجلسة.';
  login.hidden = false;
});
document.addEventListener('workspace-session-established', () => void load());
window.addEventListener('pagehide', clear);
window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
void load();
