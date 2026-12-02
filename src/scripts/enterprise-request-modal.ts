import { enableEnterpriseInquiry } from './enterprise-inquiry';

const openButton = document.querySelector<HTMLButtonElement>('#enterprise-dialog-open');
const dialog = document.querySelector<HTMLDialogElement>('#enterprise-request-dialog');
const closeButton = document.querySelector<HTMLButtonElement>('#enterprise-dialog-close');
const draft = document.querySelector<HTMLTextAreaElement>('#inquiry-message');
const fallback = document.querySelector<HTMLElement>('#inquiry-fallback');
const retryButton = document.querySelector<HTMLButtonElement>('#inquiry-availability-retry');
const feedback = document.querySelector<HTMLElement>('#inquiry-feedback');

if (openButton && dialog && closeButton && draft && fallback && retryButton && feedback) {
  let inquiryEnabled = false;

  async function checkAvailability() {
    retryButton.disabled = true;
    feedback.textContent = 'جارٍ التحقق من قناة الاستقبال المعتمدة…';
    const available = await enableEnterpriseInquiry(draft);
    // Never keep the form revealed after the channel closed: a stale "available"
    // flag would invite a submit that cannot produce a receipt.
    inquiryEnabled = available;
    fallback.hidden = inquiryEnabled;
    feedback.textContent = inquiryEnabled
      ? 'قناة الاختبار المعتمدة متاحة. اكتب بريدك ورسالتك ثم أرسل؛ ستحصل على رقم إيصال.'
      : 'الاستقبال غير متاح الآن. استخدم قناة التواصل البديلة أو أعد التحقق.';
    retryButton.disabled = false;
  }

  openButton.addEventListener('click', async () => {
    if (dialog.open) return;
    dialog.showModal();
    if (!inquiryEnabled) await checkAvailability();
  });

  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => openButton.focus());
  retryButton.addEventListener('click', () => void checkAvailability());
}
