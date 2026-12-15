import { trialClockText, trialCountdown, trialStateLabel } from '../features/trial/lifecycle/presentation';
import { appFetch, createWorkspaceAuth, getWorkspaceSession } from './workspace-context';

const account = document.querySelector<HTMLDetailsElement>('[data-workspace-account]');
if (account) mountAccount(account);

function mountAccount(root: HTMLDetailsElement) {
  const auth = createWorkspaceAuth();
  const summary = root.querySelector('summary')!;
  const name = root.querySelector<HTMLElement>('[data-account-name]')!;
  const email = root.querySelector<HTMLElement>('[data-account-email]')!;
  const initials = root.querySelector<HTMLElement>('[data-account-initials]')!;
  const accountStatus = root.querySelector<HTMLElement>('[data-account-status]')!;
  const trialStatus = root.querySelector<HTMLElement>('[data-account-trial]')!;
  const dialog = document.querySelector<HTMLDialogElement>('[data-sign-out-dialog]')!;
  const feedback = dialog.querySelector<HTMLElement>('[data-account-feedback]')!;
  const cancel = dialog.querySelector<HTMLButtonElement>('[data-cancel-sign-out]')!;
  const confirm = dialog.querySelector<HTMLButtonElement>('[data-confirm-sign-out]')!;
  const logout = root.querySelector<HTMLButtonElement>('[data-account-sign-out]')!;
  const signIn = root.querySelector<HTMLAnchorElement>('[data-account-sign-in]')!;
  const workspace = root.querySelector<HTMLAnchorElement>('[data-account-workspace]')!;
  const publicLab = root.dataset.publicLab === 'true';
  const trialLink = root.querySelector<HTMLAnchorElement>('[data-account-trial-link]')!;
  const workspaceLabel = root.querySelector<HTMLElement>('[data-account-workspace-name]')!;
  let generation = 0;
  let signingOut = false;
  let trialTimer = 0;

  function clear() {
    generation++;
    clearInterval(trialTimer);
    root.hidden = !publicLab;
    dialog.close();
    root.open = false;
    for (const field of [name, email, initials, accountStatus, feedback]) field.textContent = '';
    initials.textContent = 'م';
    trialStatus.textContent = 'عرض مدة التجربة';
    logout.hidden = true;
    workspace.hidden = true;
    workspace.href = '/app/lab/kernel/';
    workspaceLabel.textContent = '';
    trialLink.href = '/app/lab/';
    signIn.hidden = false;
  }

  async function loadAccount() {
    if (signingOut) return;
    const version = ++generation;
    try {
      const { data, error } = await getWorkspaceSession(auth, true);
      if (version !== generation) return;
      if (error || !data?.user || !data.session) {
        if (!publicLab) clear();
        else {
          logout.hidden = true;
          workspace.hidden = true;
          signIn.hidden = false;
          trialStatus.textContent = 'عرض مدة التجربة';
        }
        return false;
      }
      const user = data.user;
      if (!publicLab) {
        name.textContent = user.name?.trim() || 'حساب BRIGHTAI';
        email.textContent = user.email;
        initials.textContent = Array.from(user.name?.trim() || 'BR').slice(0, 2).join('').toUpperCase();
        accountStatus.textContent = user.emailVerified ? 'بريد موثّق' : 'بانتظار توثيق البريد';
      }
      logout.hidden = false;
      workspace.hidden = false;
      signIn.hidden = true;
      root.hidden = false;
      return true;
    } catch {
      if (version === generation) clear();
    }
  }

  root.addEventListener('toggle', async () => {
    clearInterval(trialTimer);
    if (!root.open || signingOut) return;
    if (publicLab && !await loadAccount()) return;
    if (!root.open) return;
    const version = generation;
    trialStatus.textContent = 'جارٍ التحقق…';
    if (!publicLab) {
      const resource = '/app/api/kernel/';
      void appFetch(auth, resource, {}, { useSelectedWorkspace: true }).then(async response => {
        if (!response.ok) return;
        const data = await response.json();
        if (!root.open || generation !== version) return;
        const tenant = data.tenant;
        workspaceLabel.textContent = typeof tenant?.name === 'string' ? tenant.name : '';
        if (typeof tenant?.tenant_id === 'string') {
          workspace.href = '/app/lab/kernel/?' + new URLSearchParams({ workspace: tenant.tenant_id });
        }
      }).catch(() => {});
    }
    try {
      // An account's own trial is independent of the currently selected workspace.
      const response = await appFetch(auth, '/app/api/trial/workspace/summary/', {}, { useSelectedWorkspace: false });
      if (version !== generation || !root.open) return;
      if (!response.ok) throw new Error('trial unavailable');
      const data = await response.json();
      if (version !== generation || !root.open) return;
      trialStatus.textContent = trialStateLabel(data.state, data.purge_confirmed);
      if (data.lifecycle?.can_write && data.lifecycle.remaining_ms != null && Number.isFinite(data.lifecycle.remaining_ms)) {
        const remaining = trialCountdown(data.lifecycle.remaining_ms);
        const tick = () => {
          const left = remaining();
          trialStatus.textContent = left > 0 ? `متبقي ${trialClockText(left)}` : 'انتهت نافذة الكتابة';
          if (!left) clearInterval(trialTimer);
        };
        trialTimer = window.setInterval(tick, 1000);
        tick();
      }
    } catch {
      if (version === generation && root.open) trialStatus.textContent = 'تعذر التحقق';
    }
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && root.open && !signingOut) {
      root.open = false;
      summary.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!(event.target instanceof Element) || dialog.contains(event.target) || signingOut) return;
    const trigger = event.target.closest('[data-request-sign-out]');
    if (trigger && !dialog.open) {
      feedback.textContent = '';
      dialog.showModal();
      return;
    }
    if (!dialog.open && !root.contains(event.target)) root.open = false;
  });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (signingOut) event.preventDefault(); });
  confirm.addEventListener('click', async () => {
    if (signingOut) return;
    signingOut = true;
    confirm.disabled = cancel.disabled = true;
    feedback.textContent = 'جارٍ إنهاء الجلسة…';
    document.documentElement.dataset.signingOut = 'true';
    try {
      const { error } = await auth.signOut();
      if (error) throw error;
    } catch {
      delete document.documentElement.dataset.signingOut;
      signingOut = false;
      confirm.disabled = cancel.disabled = false;
      feedback.textContent = 'تعذر تأكيد تسجيل الخروج. حاول مرة ثانية.';
      confirm.focus();
      return;
    }
    generation++;
    clearInterval(trialTimer);
    for (const field of [name, email, initials, accountStatus, trialStatus]) field.textContent = '';
    workspace.hidden = true;
    if (!publicLab) document.querySelector('main')?.setAttribute('hidden', '');
    feedback.textContent = 'تم تسجيل الخروج.';
    location.replace('/products/#lab');
  });

  document.addEventListener('workspace-session-ended', () => { if (!signingOut) clear(); });
  document.addEventListener('workspace-session-established', () => void loadAccount());
  document.addEventListener('workspace-account-refresh', () => void loadAccount());
  window.addEventListener('pageshow', event => { if (event.persisted) void loadAccount(); });
  window.addEventListener('pagehide', clear);
  if (!publicLab) void loadAccount();
}
