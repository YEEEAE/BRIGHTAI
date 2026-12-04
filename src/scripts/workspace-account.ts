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
  const feedback = root.querySelector<HTMLElement>('[data-account-feedback]')!;
  const panel = root.querySelector<HTMLElement>('[data-account-panel]')!;
  const logout = root.querySelector<HTMLButtonElement>('[data-account-sign-out]')!;
  const signIn = root.querySelector<HTMLAnchorElement>('[data-account-sign-in]')!;
  const workspace = root.querySelector<HTMLAnchorElement>('[data-account-workspace]')!;
  const publicLab = root.dataset.publicLab === 'true';
  const labels = { NOT_STARTED: 'لم تبدأ', NOT_CONFIGURED: 'غير متاحة', ACTIVE: 'نشطة', EXPIRED: 'منتهية' };
  let generation = 0;
  let signingOut = false;
  let trialTimer = 0;

  function clear() {
    generation++;
    clearInterval(trialTimer);
    root.hidden = !publicLab;
    root.open = false;
    for (const field of [name, email, initials, accountStatus, feedback]) field.textContent = '';
    initials.textContent = 'م';
    trialStatus.textContent = 'عرض مدة التجربة';
    logout.hidden = true;
    workspace.hidden = true;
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
    try {
      // An account's own trial is independent of the currently selected workspace.
      const response = await appFetch(auth, '/app/api/trial/', {}, { useSelectedWorkspace: false });
      if (version !== generation || !root.open) return;
      if (!response.ok) throw new Error('trial unavailable');
      const data = await response.json();
      if (version !== generation || !root.open) return;
      const state = data.status as keyof typeof labels;
      trialStatus.textContent = labels[state] ?? 'غير متاحة';
      if (state === 'ACTIVE' && Number.isFinite(data.remainingSeconds)) {
        const started = performance.now();
        const duration = Math.max(0, data.remainingSeconds);
        const tick = () => {
          const seconds = Math.max(0, duration - Math.floor((performance.now() - started) / 1000));
          const clock = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
            .map(value => String(value).padStart(2, '0')).join(':');
          trialStatus.textContent = seconds ? `متبقي ${clock}` : labels.EXPIRED;
          if (!seconds) clearInterval(trialTimer);
        };
        trialTimer = window.setInterval(tick, 1000);
        tick();
      }
    } catch {
      if (version === generation && root.open) trialStatus.textContent = 'تعذر التحقق';
    }
  });
  root.querySelector('[data-account-trial-link]')?.addEventListener('click', event => {
    if (!publicLab || !event.isTrusted || typeof crypto.randomUUID !== 'function') return;
    window.dispatchEvent(new CustomEvent('brightai:measurement', {
      detail: { name: 'trial_page_opened', properties: {}, eventId: crypto.randomUUID() },
    }));
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && root.open && !signingOut) {
      root.open = false;
      summary.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!signingOut && event.target instanceof Node && !root.contains(event.target)) root.open = false;
  });
  logout.addEventListener('click', async () => {
    if (signingOut) return;
    signingOut = true;
    logout.disabled = true;
    feedback.textContent = 'جارٍ إنهاء الجلسة…';
    try {
      const { error } = await auth.signOut();
      if (error) throw error;
    } catch {
      signingOut = false;
      logout.disabled = false;
      feedback.textContent = 'تعذر تأكيد تسجيل الخروج. حاول مرة ثانية.';
      logout.focus();
      return;
    }
    generation++;
    clearInterval(trialTimer);
    for (const field of [name, email, initials, accountStatus, trialStatus]) field.textContent = '';
    workspace.hidden = true;
    if (!publicLab) document.querySelector('main')?.setAttribute('hidden', '');
    feedback.textContent = 'تم تسجيل الخروج.';
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && root.open) {
      const exit = panel.animate(
        [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-6px)' }],
        { duration: 180, easing: 'ease-in', fill: 'forwards' },
      );
      await exit.finished.catch(() => {});
    }
    location.replace('/demo/governance/');
  });

  document.addEventListener('workspace-session-ended', () => { if (!signingOut) clear(); });
  document.addEventListener('workspace-session-established', () => void loadAccount());
  window.addEventListener('pageshow', event => { if (event.persisted) void loadAccount(); });
  window.addEventListener('pagehide', clear);
  if (!publicLab) void loadAccount();
}
