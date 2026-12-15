import { startGoogleOAuth } from './google-start';

const button = document.querySelector<HTMLButtonElement>('[data-google-start]');
const status = document.querySelector<HTMLElement>('[data-google-status]');
if (button) {
  let started = false;
  const begin = async () => {
    if (started) return;
    started = true;
    button.disabled = true;
    if (status) status.textContent = 'جارٍ التحويل إلى Google…';
    try {
      await startGoogleOAuth(button.dataset.googleDestination ?? '', button.dataset.googleTarget);
    } catch {
      started = false;
      button.disabled = false;
      if (status) status.textContent = 'تعذر بدء تسجيل الدخول. حاول مرة ثانية.';
    }
  };
  button.addEventListener('click', () => void begin());
  void begin();
}
