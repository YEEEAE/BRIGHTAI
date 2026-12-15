import { createWorkspaceAuth, getWorkspaceSession } from './workspace-context';

const card = document.querySelector<HTMLElement>('.auth-card');
if (card) mount(card);

function mount(card: HTMLElement) {
  const auth = createWorkspaceAuth();
  const status = document.querySelector<HTMLElement>('#auth-status')!;
  const google = card.querySelector<HTMLButtonElement>('[data-google]');
  const session = card.querySelector<HTMLElement>('[data-auth-session]')!;
  const entry = card.querySelector<HTMLElement>('[data-auth-form-view]')!;
  const proceed = card.querySelector<HTMLAnchorElement>('[data-continue]')!;
  const userLabel = card.querySelector<HTMLElement>('[data-current-user]')!;
  const buttons = Array.from(card.querySelectorAll<HTMLButtonElement>('button'));
  let busy = false;

  async function run(message: string, failure: string, action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    card.setAttribute('aria-busy', 'true');
    buttons.forEach(button => { button.disabled = true; });
    status.textContent = message;
    try { await action(); }
    catch { status.textContent = failure; }
    finally {
      card.removeAttribute('aria-busy');
      buttons.forEach(button => { button.disabled = false; });
      busy = false;
    }
  }

  async function refresh(autoReturn = false) {
    const { data, error } = await getWorkspaceSession(auth, true);
    if (error) throw error;
    const user = data?.user;
    const verified = Boolean(data?.session && user?.emailVerified === true);
    session.hidden = !verified;
    entry.hidden = verified;
    proceed.hidden = !verified;
    userLabel.textContent = verified ? user?.email ?? '' : '';
    status.textContent = verified ? 'جلسة الدخول نشطة.' : status.dataset.initialNotice ?? '';
    if (verified && autoReturn && card.dataset.autoReturn === 'true' && card.dataset.workspacePath) {
      location.replace(card.dataset.workspacePath);
    }
  }

  google?.addEventListener('click', () => {
    void run('جارٍ الانتقال إلى Google…', 'تعذر بدء تسجيل الدخول. حاول مرة ثانية.', async () => {
      const response = await fetch('/auth/google/start/', {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination: google.dataset.google }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Google OAuth start failed');
      const { url } = await response.json();
      if (typeof url !== 'string') throw new Error('Missing Google OAuth URL');
      location.assign(url);
    });
  });

  card.querySelector('[data-refresh]')?.addEventListener('click', () => {
    void run('جارٍ تحديث الجلسة…', 'تعذر تحديث الجلسة.', () => refresh());
  });
  card.querySelector('[data-sign-out]')?.addEventListener('click', () => {
    void run('جارٍ تسجيل الخروج…', 'تعذر تسجيل الخروج. حاول مرة ثانية.', async () => {
      const { error } = await auth.signOut();
      if (error) throw error;
      entry.hidden = false;
      session.hidden = true;
      proceed.hidden = true;
      userLabel.textContent = '';
      status.textContent = 'تم تسجيل الخروج.';
      google?.focus();
    });
  });
  void run(status.textContent || 'جارٍ التحقق من الجلسة…', status.textContent || 'تعذر التحقق من الجلسة.', () => refresh(true));
}
