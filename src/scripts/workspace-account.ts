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
  const labels = { NOT_STARTED: 'لم تبدأ', NOT_CONFIGURED: 'غير متاحة', ACTIVE: 'نشطة', EXPIRED: 'منتهية' };
  let generation = 0;
  let signingOut = false;
  let trialTimer = 0;

  function clear() {
    generation++;
    clearInterval(trialTimer);
    root.hidden = true;
    root.open = false;
    for (const field of [name, email, initials, accountStatus, feedback]) field.textContent = '';
  }

  async function loadAccount() {
    if (signingOut) return;
    const version = ++generation;
    try {
      const { data, error } = await getWorkspaceSession(auth, true);
      if (version !== generation) return;
      if (error || !data?.user || !data.session) { clear(); return; }
      const user = data.user;
      name.textContent = user.name?.trim() || 'حساب BRIGHTAI';
      email.textContent = user.email;
      initials.textContent = Array.from(user.name?.trim() || 'BR').slice(0, 2).join('').toUpperCase();
      accountStatus.textContent = user.emailVerified ? 'بريد موثّق' : 'بانتظار توثيق البريد';
      root.hidden = false;
    } catch {
      if (version === generation) clear();
    }
  }

  root.addEventListener('toggle', async () => {
    clearInterval(trialTimer);
    if (!root.open || signingOut) return;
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
          trialStatus.textContent = seconds ? `متبقي ${Math.floor(seconds / 3600)} س و${Math.floor(seconds % 3600 / 60)} د` : labels.EXPIRED;
          if (!seconds) clearInterval(trialTimer);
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
    for (const field of [name, email, initials, accountStatus, trialStatus]) field.textContent = '';
    const main = document.querySelector('main');
    main?.setAttribute('hidden', '');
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
  void loadAccount();
}
