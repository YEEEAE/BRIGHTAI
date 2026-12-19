// R12.8.2-G-D04 — composer view sync.
// Pure DOM updates only: auto-resize, counters, enable/disable states and the
// visible context indicator. Submission itself stays in the controller.
export function autoResize(input: HTMLTextAreaElement, max = 168): void {
  input.style.height = 'auto';
  input.style.height = Math.min(max, input.scrollHeight) + 'px';
}

export type ComposerView = {
  writable: boolean;
  busy: boolean;
  hasAssessment: boolean;
  hasText: boolean;
  historyTurns: number;
  hasReceipt: boolean;
  maxLength: number;
};

export function syncComposer(
  input: HTMLTextAreaElement,
  assessment: HTMLSelectElement,
  topic: HTMLSelectElement,
  detail: HTMLSelectElement,
  sendButton: HTMLButtonElement,
  stopButton: HTMLButtonElement,
  retryButton: HTMLButtonElement,
  count: HTMLElement | null,
  contextNote: HTMLElement | null,
  view: ComposerView,
): void {
  const locked = !view.writable || view.busy;
  assessment.disabled = locked;
  topic.disabled = locked;
  detail.disabled = locked;
  input.disabled = locked;
  sendButton.hidden = view.busy;
  sendButton.disabled = !view.writable || view.busy || !view.hasAssessment || !view.hasText;
  stopButton.hidden = !view.busy;
  retryButton.disabled = view.busy || !view.writable;
  autoResize(input);
  if (count) {
    const length = Array.from(input.value).length;
    count.textContent = `${length} / ${view.maxLength}`;
  }
  if (contextNote) {
    contextNote.textContent = view.hasReceipt
      ? `السياق المؤقت مرتبط بإيصال المحادثة (${Math.max(1, Math.round(view.historyTurns))} رسالة أحدث). لا يُحفظ المتن في التطبيق.`
      : 'بداية محادثة جديدة · سياق اصطناعي معتمد · لا يُحفظ المتن في التطبيق.';
  }
}
