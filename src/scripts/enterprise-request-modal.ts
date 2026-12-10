import { enableEnterpriseInquiry } from './enterprise-inquiry';

const openButton = document.querySelector<HTMLButtonElement>('#enterprise-dialog-open');
const dialog = document.querySelector<HTMLDialogElement>('#enterprise-request-dialog');
const closeButton = document.querySelector<HTMLButtonElement>('#enterprise-dialog-close');
const draft = document.querySelector<HTMLTextAreaElement>('#inquiry-message');
const fallback = document.querySelector<HTMLElement>('#inquiry-fallback');
const retryButton = document.querySelector<HTMLButtonElement>('#inquiry-availability-retry');
const feedback = document.querySelector<HTMLElement>('#inquiry-feedback');

if (openButton && dialog && closeButton && draft && fallback && retryButton && feedback) {
  const messageInput: HTMLTextAreaElement = draft;
  const fallbackPanel: HTMLElement = fallback;
  const availabilityRetry: HTMLButtonElement = retryButton;
  const availabilityFeedback: HTMLElement = feedback;
  let inquiryEnabled = false;

  async function checkAvailability() {
    availabilityRetry.disabled = true;
    availabilityFeedback.textContent = 'جارٍ التحقق من قناة الاستقبال المعتمدة…';
    const available = await enableEnterpriseInquiry(messageInput);
    // Never keep the form revealed after the channel closed: a stale "available"
    // flag would invite a submit that cannot produce a receipt.
    inquiryEnabled = available;
    fallbackPanel.hidden = inquiryEnabled;
    availabilityFeedback.textContent = inquiryEnabled
      ? 'قناة الاختبار المعتمدة متاحة. اكتب بريدك ورسالتك ثم أرسل؛ ستحصل على رقم إيصال.'
      : 'الاستقبال غير متاح الآن. استخدم قناة التواصل البديلة أو أعد التحقق.';
    availabilityRetry.disabled = false;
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
