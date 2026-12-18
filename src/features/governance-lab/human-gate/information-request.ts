// R12.8.2-E.1 — Human Gate information-request panel controller (E-HG-07).
// Wires the governed API endpoints:
//   POST approvals/{approvalId}/information-requests
//   POST approvals/{approvalId}/information-requests/{requestId}/response

type ApprovalRow = {
  id: string;
  title: string;
  derived_status: string;
  information_request?: { id: string; questions: string[]; rationale: string } | null;
};

type InfoRequestServices = {
  call<T>(path: string, init?: RequestInit): Promise<T>;
  post<T>(path: string, body: object, signal?: AbortSignal): Promise<T>;
  refresh?(): Promise<void> | void;
};

export function mountInformationRequest(root: HTMLElement, services: InfoRequestServices) {
  const stateEl = root.querySelector<HTMLElement>('[data-info-request-state]');
  const select = root.querySelector<HTMLSelectElement>('[data-info-request-approval]');
  const questions = root.querySelector<HTMLTextAreaElement>('[data-info-request-questions]');
  const rationale = root.querySelector<HTMLInputElement>('[data-info-request-rationale]');
  const submit = root.querySelector<HTMLButtonElement>('[data-info-request-submit]');
  const errorEl = root.querySelector<HTMLElement>('[data-info-request-error]');
  const openBox = root.querySelector<HTMLElement>('[data-info-request-open]');
  const openQuestions = root.querySelector<HTMLElement>('[data-info-request-questions-view]');
  const response = root.querySelector<HTMLTextAreaElement>('[data-info-request-response]');
  const respond = root.querySelector<HTMLButtonElement>('[data-info-request-respond]');
  if (!stateEl || !select || !questions || !rationale || !submit || !errorEl || !openBox || !openQuestions || !response || !respond) return;
  const stateNode = stateEl;
  const selectEl = select;
  const questionsEl = questions;
  const rationaleEl = rationale;
  const submitEl = submit;
  const errorNode = errorEl;
  const openNode = openBox;
  const openQuestionsNode = openQuestions;
  const responseEl = response;
  const respondEl = respond;

  let approvals: ApprovalRow[] = [];
  let current: ApprovalRow | undefined;
  let busy = false;

  const setError = (text: string) => { errorNode.textContent = text; };
  const setState = (text: string) => { stateNode.textContent = text; };

  function showOpen() {
    const info = current?.information_request;
    if (info) {
      openNode.hidden = false;
      openQuestionsNode.textContent = (info.questions ?? []).join(' · ');
    } else {
      openNode.hidden = true;
      openQuestionsNode.textContent = '';
    }
  }

  async function load() {
    try {
      const data = await services.call<{ approvals: ApprovalRow[] }>('approvals');
      approvals = (data.approvals ?? []).filter(item => item.derived_status === 'PENDING');
      const previous = selectEl.value;
      selectEl.replaceChildren();
      for (const approval of approvals) {
        const option = document.createElement('option');
        option.value = approval.id;
        option.textContent = approval.title;
        selectEl.append(option);
      }
      if (previous && approvals.some(item => item.id === previous)) selectEl.value = previous;
      current = approvals.find(item => item.id === selectEl.value);
      showOpen();
      setState(approvals.length ? 'جاهز' : 'لا توجد طلبات معلّقة');
    } catch (error) {
      setState(error instanceof Error ? error.message : 'تعذر تحميل الطلبات');
    }
  }

  selectEl.addEventListener('change', () => {
    current = approvals.find(item => item.id === selectEl.value);
    showOpen();
  });

  async function postRequest() {
    if (busy || !current) return;
    const list = questionsEl.value.split('\n').map(line => line.trim()).filter(line => line.length >= 2).slice(0, 5);
    const reason = rationaleEl.value.trim();
    if (!list.length) { setError('اكتب سؤالًا واحدًا على الأقل (سطر لكل سؤال).'); return; }
    if (reason.length < 2) { setError('اكتب مبرر طلب المعلومات.'); return; }
    busy = true; setError(''); setState('جارٍ الإرسال…');
    try {
      await services.post(`approvals/${current.id}/information-requests`, { questions: list, rationale: reason });
      questionsEl.value = '';
      rationaleEl.value = '';
      setState('تم إنشاء طلب المعلومات');
      await services.refresh?.();
      await load();
    } catch (error) {
      const status = (error as { status?: number }).status;
      setError(status === 409 ? 'يوجد طلب معلومات مفتوح لهذا الطلب.' : status === 403 ? 'الصلاحية لا تسمح بطلب المعلومات.' : (error as Error).message);
      setState('فشل الطلب');
    } finally {
      busy = false;
    }
  }

  async function postResponse() {
    if (busy || !current?.information_request) return;
    const text = responseEl.value.trim();
    if (text.length < 2) { setError('اكتب الرد قبل الإرسال.'); return; }
    busy = true; setError(''); setState('جارٍ إرسال الرد…');
    try {
      await services.post(`approvals/${current.id}/information-requests/${current.information_request.id}/response`, { response: text });
      responseEl.value = '';
      setState('تم تسجيل الرد');
      await services.refresh?.();
      await load();
    } catch (error) {
      setError((error as Error).message);
      setState('فشل الرد');
    } finally {
      busy = false;
    }
  }

  submitEl.addEventListener('click', () => { void postRequest(); });
  respondEl.addEventListener('click', () => { void postResponse(); });
  void load();
}
