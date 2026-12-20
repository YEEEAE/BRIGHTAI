import { canRetryRead, LabRequestError } from '../shared/interaction';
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
  let fresh = false;
  let loading = false;

  function syncControls() {
    selectEl.disabled = busy || loading;
    submitEl.disabled = busy || !fresh || !current;
    respondEl.disabled = busy || !fresh || !current?.information_request;
  }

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
    if (loading) return;
    loading = true;
    fresh = false;
    syncControls();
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
      fresh = true;
      showOpen();
      setState(approvals.length ? 'جاهز' : 'لا توجد طلبات معلّقة');
    } catch (error) {
      if (!canRetryRead(error)) {
        approvals = [];
        current = undefined;
        selectEl.replaceChildren();
        showOpen();
      }
      setState(error instanceof Error ? error.message : 'تعذر تحميل الطلبات');
    } finally {
      loading = false;
      syncControls();
    }
  }

  selectEl.addEventListener('change', () => {
    current = approvals.find(item => item.id === selectEl.value);
    showOpen();
    syncControls();
  });

  async function postRequest() {
    if (busy || !fresh || !current) return;
    const list = questionsEl.value.split('\n').map(line => line.trim()).filter(line => line.length >= 2).slice(0, 5);
    const reason = rationaleEl.value.trim();
    if (!list.length) { setError('اكتب سؤالًا واحدًا على الأقل (سطر لكل سؤال).'); return; }
    if (reason.length < 2) { setError('اكتب مبرر طلب المعلومات.'); return; }
    busy = true; syncControls(); setError(''); setState('جارٍ الإرسال…');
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
      setState(error instanceof LabRequestError && error.unknownOutcome ? 'نتيجة الإرسال غير مؤكدة.' : 'تعذر إنشاء الطلب.');
    } finally {
      busy = false;
      syncControls();
    }
  }

  async function postResponse() {
    if (busy || !fresh || !current?.information_request) return;
    const text = responseEl.value.trim();
    if (text.length < 2) { setError('اكتب الرد قبل الإرسال.'); return; }
    busy = true; syncControls(); setError(''); setState('جارٍ إرسال الرد…');
    try {
      await services.post(`approvals/${current.id}/information-requests/${current.information_request.id}/response`, { response: text });
      responseEl.value = '';
      setState('تم تسجيل الرد');
      await services.refresh?.();
      await load();
    } catch (error) {
      setError((error as Error).message);
      setState(error instanceof LabRequestError && error.unknownOutcome ? 'نتيجة تسجيل الرد غير مؤكدة.' : 'تعذر تسجيل الرد.');
    } finally {
      busy = false;
      syncControls();
    }
  }

  submitEl.addEventListener('click', () => { void postRequest(); });
  respondEl.addEventListener('click', () => { void postResponse(); });
  void load();
  return { refresh: load };
}
