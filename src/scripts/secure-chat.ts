import { createWorkspaceAuth as createAuthClient, getWorkspaceSession, appFetch, setWorkspace } from './workspace-context';

const root = document.querySelector<HTMLElement>('[data-secure-chat]')!;
const status = root.querySelector<HTMLElement>('[data-status]')!;
const stateTitle = root.querySelector<HTMLElement>('[data-state-title]')!;
const login = root.querySelector<HTMLFormElement>('[data-login]')!;
const workspaceWrap = root.querySelector<HTMLElement>('[data-workspace-wrap]')!;
const workspace = root.querySelector<HTMLSelectElement>('[data-workspace]')!;
const chatArea = root.querySelector<HTMLElement>('[data-chat-area]')!;
const composer = root.querySelector<HTMLFormElement>('[data-composer]')!;
const message = root.querySelector<HTMLTextAreaElement>('#chat-message')!;
const model = root.querySelector<HTMLSelectElement>('[data-model]')!;
const messageList = root.querySelector<HTMLOListElement>('[data-messages]')!;
const sendError = root.querySelector<HTMLElement>('[data-send-error]')!;
const sendErrorText = root.querySelector<HTMLElement>('[data-send-error-text]')!;
const retrySend = root.querySelector<HTMLButtonElement>('[data-retry-send]')!;
const sendButton = root.querySelector<HTMLButtonElement>('[data-send]')!;
const cancelButton = root.querySelector<HTMLButtonElement>('[data-cancel]')!;
const signOut = root.querySelector<HTMLButtonElement>('[data-sign-out]')!;
const authConfigured = root.dataset.authConfigured === 'true';
const auth = authConfigured ? createAuthClient() : null;
let controller: AbortController | undefined;
let selectedTenant = '';
let busy = false;
let available = false;
let activeRequestId = '';
let sessionId: string | undefined;
let contextReceipt: string | undefined;
let history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
let epoch = 0;
const consent = root.querySelector<HTMLInputElement>('[data-synthetic]')!;
const usageLabel = root.querySelector<HTMLElement>('[data-usage]')!;
const composerState = root.querySelector<HTMLElement>('[data-composer-state]')!;

type ComposerState = 'READY' | 'DISABLED' | 'LOADING' | 'TIMEOUT' | 'CANCELLED' | 'LIMIT' | 'NO_QUOTA' | 'PROVIDER_OFFLINE' | 'ERROR';
function setComposerState(state: ComposerState, text = '') {
  composer.dataset.state = state;
  composerState.hidden = !text;
  composerState.textContent = text;
  composerState.dataset.tone = state === 'READY' ? '' : state === 'LOADING' ? 'progress' : state === 'DISABLED' ? 'muted' : 'alert';
}
function updateSend() {
  sendButton.disabled = !available || !!controller || busy || !consent.checked || !message.value.trim();
}
function sendingControls(sending: boolean) {
  signOut.disabled = sending;
  root.querySelector<HTMLButtonElement>('[data-retry]')!.disabled = sending;
  workspace.disabled = sending;
  model.disabled = sending || !available;
  message.readOnly = sending;
  root.querySelector<HTMLButtonElement>('[data-new-chat]')!.disabled = sending;
  consent.disabled = sending || !available;
  cancelButton.disabled = sending && !activeRequestId;
  if (sending) composer.setAttribute('aria-busy', 'true');
  else composer.removeAttribute('aria-busy');
  updateSend();
}
async function requestCancellation() {
  if (!activeRequestId) return;
  try {
    const result = await api('messages', 'DELETE', { requestId: activeRequestId });
    status.textContent = result.state === 'ALREADY_FINISHED'
      ? 'اكتملت العملية مسبقًا؛ لم يتغير سجل الاستهلاك.'
      : 'سُجل طلب الإيقاف. قد يكون المزود عالج الطلب بالفعل.';
  }
  finally { controller?.abort(); }
}


function clearPrivate() {
  epoch++;
  controller?.abort();
  available = false;
  history = [];
  sessionId = undefined;
  contextReceipt = undefined;
  consent.checked = false;
  consent.disabled = true;
  usageLabel.textContent = 'الرموز الفعلية: غير متاح. التكلفة: غير متاح.';
  setComposerState('READY');
  updateSend();
  chatArea.hidden = true;
  workspaceWrap.hidden = true;
  workspace.replaceChildren();
  message.value = '';
  messageList.replaceChildren();
  sendError.hidden = true;
  sendErrorText.textContent = '';
  retrySend.hidden = true;
  root.querySelector('[data-role]')!.textContent = '';
  root.querySelector('[data-connection]')!.textContent = 'يلزم التحقق من الدخول';
  selectedTenant = '';
}

function showError(text: string, unauthorized = false) {
  clearPrivate();
  stateTitle.textContent = unauthorized ? 'يلزم تسجيل الدخول' : 'تعذر تحميل مساحة العمل';
  status.textContent = text;
  login.hidden = !unauthorized || !auth;
  signOut.hidden = true;
}

async function token() {
  if (!auth) throw new Error('يلزم إعداد Neon Auth.');
  const session = await getWorkspaceSession(auth);
  const value = await auth.getJWTToken();
  if (session.error || !session.data?.user || !value) {
    const error = new Error('سجّل الدخول بحساب Neon Auth لعرض مساحة العمل.');
    Object.assign(error, { unauthorized: true });
    throw error;
  }
  return value;
}

function friendlyError(error: unknown) {
  if (error instanceof TypeError) return 'تعذر الاتصال بالخادم. افحص الشبكة ثم أعد المحاولة يدويًا.';
  return error instanceof Error && error.message ? error.message : 'تعذر إكمال الطلب.';
}

async function api(path: string, method = 'GET', body?: object, signal?: AbortSignal) {
  const bearer = await token();
  const query = selectedTenant ? `?workspace=${encodeURIComponent(selectedTenant)}` : '';
  const response = await appFetch(auth!, `/app/api/secure-chat/${path}/${query}`, {
    method,
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { Authorization: `Bearer ${bearer}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let data: any;
  try { data = await response.json(); }
  catch { throw new Error('تعذر قراءة استجابة الخادم؛ لم يُؤكد اكتمال الطلب. حدّث الحالة قبل المحاولة.'); }
  if (!response.ok) {
    const paused = data.code === 'CHAT_APPROVAL_REQUIRED' && data.agentRun?.status === 'PAUSED';
    const error = new Error(paused ? `توقف التشغيل للمراجعة البشرية. مرجع التشغيل ${data.agentRun.id}${data.agentRun.reviewId ? ' · طلب Human Gate ' + data.agentRun.reviewId : ''}` : data.message || 'تعذر إكمال الطلب.');
    Object.assign(error, { status: response.status, code: data.code, unauthorized: response.status === 401 });
    throw error;
  }
  return data;
}

async function load(requested?: string) {
  clearPrivate();
  login.hidden = true;
  const bearer = await token();
  const query = requested ? `?workspace=${encodeURIComponent(requested)}` : '';
  const response = await appFetch(auth!, `/app/api/kernel/${query}`, { cache: 'no-store', headers: { Authorization: `Bearer ${bearer}` } });
  let dashboard: any;
  try { dashboard = await response.json(); }
  catch { throw new Error('تعذر قراءة استجابة الخادم؛ لم يُؤكد التحقق من العضوية. أعد المحاولة.'); }
  if (!response.ok) {
    const error = new Error(dashboard.message || 'تعذر التحقق من عضوية المؤسسة.');
    Object.assign(error, { status: response.status, unauthorized: response.status === 401 });
    throw error;
  }
  if (!dashboard.tenant) {
    stateTitle.textContent = 'لا توجد عضوية مؤسسة';
    status.textContent = 'أنشئ مساحة العمل من Kernel ثم افتح Secure Chat بعد تفعيل المنتج للمؤسسة.';
    root.querySelector('[data-connection]')!.textContent = 'لا توجد عضوية';
    setComposerState('DISABLED', 'الإرسال متوقف: لا توجد عضوية مؤسسة نشطة.');
    signOut.hidden = false;
    return;
  }

  selectedTenant = dashboard.tenant.tenant_id;
  setWorkspace(selectedTenant);
  const memberships = dashboard.memberships as Array<{ tenant_id: string; name: string; role: string }>;
  workspace.replaceChildren(...memberships.map(item => {
    const option = document.createElement('option');
    option.value = item.tenant_id;
    option.textContent = item.name;
    option.selected = item.tenant_id === selectedTenant;
    return option;
  }));
  workspaceWrap.hidden = memberships.length < 2;
  root.querySelector('[data-role]')!.textContent = `الدور: ${dashboard.tenant.role}`;
  root.querySelector('[data-connection]')!.textContent = 'تحققت الهوية والعضوية';
  signOut.hidden = false;

  const access = dashboard.products.find((item: { slug: string }) => item.slug === 'secure-chat');
  if (!access?.enabled) {
    stateTitle.textContent = 'Secure Chat غير مفعّل';
    status.textContent = 'عضويتك مؤكدة، لكن هذه المؤسسة لم تفعّل المنتج. لا تُتاح واجهة الرسائل أو محتوى الجلسة.';
    setComposerState('DISABLED', 'الإرسال متوقف: إتاحة Secure Chat غير مفعّلة لهذه المؤسسة.');
    return;
  }

  const data = await api('models');
  applyModelAvailability(data);
  chatArea.hidden = false;
  login.hidden = true;
}

function applyModelAvailability(data: {
  models: Array<{ id: string; label?: string; region?: string; ready: boolean; state?: string; mode?: string }>;
  available: boolean;
  mode?: string | null;
  streaming?: { enabled?: boolean; reason?: string };
  availabilityCode?: string | null;
  dependencyStatus?: string;
  message: string;
  policy?: { message: string; firewallLicenceRequired?: boolean };
  retention?: { message?: string };
  capabilities?: Record<string, boolean>;
  usage?: { configuredMessageCharacters?: number; limits?: Record<string, number | null> | null; quotaStatus?: string };
}) {
  available = data.available;
  const previous = model.value;
  const options = data.models.map(item => new Option(`${item.label || item.id} — ${item.region || ''}${item.ready ? '' : ' (غير مهيأ)'}`, item.id));
  model.replaceChildren(...(options.length ? options : [new Option('لا يوجد نموذج متاح', '')]));
  data.models.forEach((item, index) => { options[index].disabled = !item.ready; });
  model.value = data.models.find(item => item.id === previous && item.ready)?.id || data.models.find(item => item.ready)?.id || '';
  model.disabled = !available;
  consent.disabled = !available;
  if (!available) consent.checked = false;
  root.querySelector('[data-policy-note]')!.textContent = data.policy?.message || '';
  const names: Record<string,string> = { userMinute:'طلباتك خلال دقيقة', tenantMinute:'طلبات المؤسسة خلال دقيقة', userDay:'طلباتك خلال 24 ساعة', tenantDay:'طلبات المؤسسة خلال 24 ساعة', userTokensDay:'سقف رموزك خلال 24 ساعة', tenantTokensDay:'سقف رموز المؤسسة خلال 24 ساعة' };
  const limits = data.usage?.limits ? Object.entries(data.usage.limits).filter(([,value]) => value !== null) : [];
  root.querySelector('[data-limits]')!.textContent = limits.length
    ? limits.map(([key,value]) => `${names[key]}: ${value}`).join('، ')
    : data.usage?.quotaStatus === 'USAGE_POLICY_INVALID'
      ? 'إعداد الحصة غير صالح؛ الإرسال موقوف. التكلفة غير متاحة.'
      : 'لم تُعتمد حصة استخدام لهذا المنتج؛ الإرسال موقوف حتى اعتمادها. التكلفة غير متاحة.';
  updateSend();
  const maxLength = data.usage?.configuredMessageCharacters || 4000;
  message.maxLength = maxLength;
  root.querySelector('[data-count]')!.textContent = `${Array.from(message.value).length} / ${maxLength}`;
  root.querySelector('[data-model-status]')!.textContent = data.message;
  stateTitle.textContent = data.available ? 'النماذج المعتمدة'
    : data.availabilityCode === 'PROVIDER_NOT_CONFIGURED' ? 'الموصل إلى المزود غير مهيأ'
      : data.availabilityCode === 'MODEL_APPROVAL_EXPIRED' ? 'انتهت صلاحية اعتماد النموذج'
        : data.availabilityCode === 'USAGE_POLICY_NOT_CONFIGURED' ? 'لا توجد حصة استخدام معتمدة'
          : data.availabilityCode === 'USAGE_POLICY_INVALID' ? 'إعداد الحصة غير صالح'
            : data.availabilityCode === 'USAGE_POLICY_NOT_READY' ? 'مكوّن الحصص غير مهيأ'
              : 'لا يوجد نموذج معتمد ومهيأ';
  status.textContent = data.message;
  if (!available) {
    const code = data.availabilityCode || 'NO_APPROVED_MODEL';
    const text = code === 'PROVIDER_NOT_CONFIGURED'
      ? 'الإرسال متوقف: الموصل إلى المزود المعتمد غير مهيأ على الخادم، ولم يُرسل أي محتوى.'
      : code === 'MODEL_APPROVAL_EXPIRED'
        ? 'الإرسال متوقف: انتهت صلاحية اعتماد النموذج المسجل؛ يلزم اعتماد جديد قبل الإرسال.'
        : code === 'USAGE_POLICY_NOT_CONFIGURED'
          ? 'الإرسال متوقف: لا توجد حصة استخدام معتمدة لهذا المنتج. لا يوجد إرسال بلا قياس ولا حصة افتراضية.'
          : code === 'USAGE_POLICY_INVALID'
            ? 'الإرسال متوقف: إعداد حصة الاستخدام غير صالح؛ يلزم تصحيح إعداد المشغّل واعتماده.'
            : code === 'USAGE_POLICY_NOT_READY'
              ? 'الإرسال متوقف: سياسة الحصص معتمدة لكن مكوّن قياسها غير مهيأ على قاعدة البيانات؛ يلزم اعتماد الترحيل.'
              : 'الإرسال متوقف: لا يوجد نموذج معتمد ومهيأ لهذه المؤسسة. لا تُعرض قائمة نماذج بديلة ولا يُرسل المحتوى.';
    setComposerState(code === 'USAGE_POLICY_NOT_CONFIGURED' || code === 'USAGE_POLICY_INVALID' || code === 'USAGE_POLICY_NOT_READY' ? 'NO_QUOTA' : 'DISABLED', text);
  } else {
    setComposerState('READY');
  }
}

async function refreshModels() {
  const data = await api('models');
  applyModelAvailability(data);
  sendError.hidden = true;
  retrySend.hidden = true;
}

async function run(task: () => Promise<void>) {
  if (busy || controller) return;
  busy = true;
  root.setAttribute('aria-busy', 'true');
  root.querySelectorAll<HTMLButtonElement>('[data-retry], [data-retry-send], [data-sign-out], [data-new-chat]').forEach(button => button.disabled = true);
  try { await task(); }
  catch (error) {
    const value = error as Error & { unauthorized?: boolean };
    showError(friendlyError(error), value.unauthorized);
  }
  finally {
    busy = false;
    root.removeAttribute('aria-busy');
    updateSend();
    root.querySelectorAll<HTMLButtonElement>('[data-retry], [data-retry-send], [data-sign-out], [data-new-chat]').forEach(button => button.disabled = false);
  }
}

function updateCount() {
  root.querySelector('[data-count]')!.textContent = `${Array.from(message.value).length} / ${message.maxLength || 4000}`;
}

root.querySelector('[data-retry]')!.addEventListener('click', () => void run(() => selectedTenant ? refreshModels() : load()));
retrySend.addEventListener('click', () => void run(refreshModels));
root.querySelector('[data-new-chat]')!.addEventListener('click', () => {
  controller?.abort();
  epoch++;
  history = [];
  sessionId = undefined;
  contextReceipt = undefined;
  usageLabel.textContent = 'الرموز الفعلية: غير متاح. التكلفة: غير متاح.';
  message.value = '';
  messageList.replaceChildren();
  root.querySelector<HTMLElement>('[data-empty]')!.hidden = false;
  sendError.hidden = true;
  sendErrorText.textContent = '';
  retrySend.hidden = true;
  setComposerState(available ? 'READY' : 'DISABLED', available ? '' : 'الإرسال متوقف: لا يوجد نموذج معتمد ومهيأ.');
  updateCount();
  updateSend();
  message.focus();
});
workspace.addEventListener('change', () => void run(() => load(workspace.value)));
message.addEventListener('input', () => { updateCount(); updateSend(); });
consent.addEventListener('change', updateSend);
login.addEventListener('submit', event => {
  event.preventDefault();
  const values = new FormData(login);
  void run(async () => {
    const result = await auth!.signIn.email({ email: String(values.get('email')), password: String(values.get('password')) });
    login.reset();
    if (result.error) {
      const error = new Error('تعذر تسجيل الدخول. تحقق من بيانات الحساب وإعداد Neon Auth.');
      Object.assign(error, { unauthorized: true });
      throw error;
    }
    if ((result.data as { twoFactorRedirect?: unknown } | null)?.twoFactorRedirect) {
      throw new Error('يتطلب الدخول خطوة تحقق إضافية لا تدعمها هذه البوابة حاليًا. تواصل مع الدعم.');
    }
    await load();
  });
});
signOut.addEventListener('click', () => void run(async () => {
  clearPrivate();
  const result = await auth?.signOut();
  if (result?.error) throw new Error('تعذر إنهاء جلسة الدخول. أعد المحاولة.');
  showError('تم تسجيل الخروج.', true);
}));
cancelButton.addEventListener('click', () => {
  cancelButton.disabled = true;
  status.textContent = 'جارٍ طلب إيقاف الاتصال بالمزود…';
  setComposerState('CANCELLED', 'طُلب إيقاف الانتظار. قد يكون المزود عالج الطلب بالفعل؛ لا يؤكد هذا انعدام الاستهلاك.');
  void requestCancellation().catch(() => { status.textContent = 'تعذر تأكيد تسجيل الإلغاء؛ توقف انتظار الواجهة فقط، وقد يكون المزود عالج الطلب.'; });
});
composer.addEventListener('submit', event => {
  event.preventDefault();
  if (!available || !consent.checked || busy || !message.value.trim() || controller) return;
  sendError.hidden = true;
  sendErrorText.textContent = '';
  const draft = message.value;
  const submittedEpoch = epoch;
  const requestId = crypto.randomUUID();
  activeRequestId = requestId;
  controller = new AbortController();
  sendingControls(true);
  sendButton.disabled = true;
  sendButton.textContent = 'جارٍ التحقق…';
  cancelButton.hidden = false;
  status.textContent = 'جارٍ التحقق من النموذج قبل الإرسال…';
  setComposerState('LOADING', 'جارٍ التحقق ثم الإرسال ضمن إجراء محمي. لا تغلق الصفحة قبل تأكيد النتيجة أو طلب الإيقاف.');
  sessionId ??= crypto.randomUUID();
  void api('messages', 'POST', { requestId, sessionId, contextReceipt, message: draft, modelId: model.value, history, syntheticAcknowledged: consent.checked }, controller.signal)
    .then(data => {
      if (submittedEpoch !== epoch) return;
      if (typeof data.reply !== 'string' || typeof data.submittedText !== 'string') throw new Error('تعذر تأكيد رد مكتمل من المزود.');
      if (data.saved === true || data.contentStored === true) throw new Error('تعذر تأكيد عدم حفظ متن المحادثة في التطبيق؛ لم يُعرض الرد.');
      // The server returns content-free completion evidence only after its output
      // gate passed. Displaying a reply without that evidence is refused here too.
      const completion = data.completion as {
        mode?: string; provider?: string; requestedModel?: string; servedModel?: string | null;
        inputTokens?: number; outputTokens?: number; totalTokens?: number;
        correlationId?: string; outputValidated?: boolean; streamed?: boolean;
      } | undefined;
      const execution = data.execution as {
        runId?: string | null; tool?: string | null; toolReference?: string | null; mode?: string; contract?: string;
      } | undefined;
      if (!completion || completion.outputValidated !== true || completion.streamed !== false ||
          completion.correlationId !== requestId || typeof completion.totalTokens !== 'number' ||
          (data.usage && data.usage.totalTokens !== completion.totalTokens)) {
        throw new Error('تعذر تأكيد أن الرد مرّ بفحص المخرجات وربط الارتباط؛ لم يُعرض الرد.');
      }
      const userMessage = document.createElement('li');
      userMessage.dataset.role = 'user';
      userMessage.textContent = data.submittedText;
      const item = document.createElement('li');
      item.dataset.role = 'assistant';
      item.textContent = data.reply;
      messageList.append(userMessage, item);
      contextReceipt = typeof data.contextReceipt === 'string' ? data.contextReceipt : undefined;
      if (!contextReceipt) history = [];
      else history.push({ role:'user', content:data.submittedText }, { role:'assistant', content:data.reply });
      // Bounded ephemeral context; only complete turns, no silent partial reply.
      while (history.length > 12 || (history.length > 2 && history.reduce((sum,item) => sum + Array.from(item.content).length,0) > 18000)) history.splice(0,2);
      usageLabel.textContent = `آخر طلب — النموذج: ${completion.requestedModel || data.modelId}، إدخال: ${completion.inputTokens}، إخراج: ${completion.outputTokens}، الإجمالي: ${completion.totalTokens} رمز. الوضع: ${completion.mode || 'SYNTHETIC_LOCAL'}، الارتباط: ${completion.correlationId}. التكلفة: غير متاح.`;
      root.querySelector<HTMLElement>('[data-empty]')!.hidden = true;
      message.value = '';
      updateCount();
      status.textContent = data.redacted ? 'وصل رد من النموذج بعد تنقيح المدخلات أو المخرجات وفق سياسة الحماية. السياق المؤقت يقتصر على أحدث الأدوار ضمن الحد التقني.' : 'وصل رد من النموذج. يُرسل أحدث سياق مؤقت ضمن الحد التقني؛ لا يُحفظ المتن في التطبيق.';
      if (execution?.contract === 'VALIDATED' || data.agentRun?.status === 'COMPLETED') {
        const trace = document.createElement('small');
        trace.textContent = execution?.tool
          ? `إيصال تنفيذ ${execution.runId || ''} · ${execution.tool} · ${execution.toolReference || ''} · تحقق المخرجات`
          : data.agentRun?.tool
            ? `اكتمل التشغيل ${data.agentRun.id} · ${data.agentRun.tool} · ${data.agentRun.reference}`
            : `اكتمل التشغيل ${data.agentRun?.id || ''} · تحقق المخرجات`;
        item.append(document.createElement('br'), trace);
      }
      setComposerState('READY');
    })
    .catch(error => {
      if (submittedEpoch !== epoch) return;
      const value = error as Error & { unauthorized?: boolean; status?: number; code?: string };
      if (value.name === 'AbortError') {
        sendErrorText.textContent = 'توقف انتظار الواجهة. قد يكون المزود استلم الطلب واستهلكه؛ لا يُعاد الإرسال تلقائيًا.';
        retrySend.hidden = false;
        sendError.hidden = false;
        status.textContent = 'توقف انتظار الواجهة؛ بقيت المسودة في الحقل.';
        setComposerState('CANCELLED', 'طُلب إيقاف الانتظار. لا يؤكد ذلك انعدام استهلاك المزود؛ بقيت المسودة ولم يُحفظ المتن في التطبيق.');
        return;
      }
      if (value.unauthorized || value.status === 403) { showError(friendlyError(value), !!value.unauthorized); return; }
      const gatewayLimit = ['BUDGET_CAP_REACHED', 'GROQ_CONCURRENCY_LIMIT', 'GROQ_RATE_LIMIT', 'REQUEST_LIMIT_REACHED'].includes(value.code ?? '');
      const failure = value.code === 'PROVIDER_TIMEOUT'
        ? 'انتهت مهلة المزود قبل تأكيد رد مكتمل؛ قد يكون الاستهلاك حدث. لا تُعد الإرسال تلقائيًا.'
        : value.code === 'REQUEST_CANCELLED'
          ? 'أُوقف الطلب. قد يكون المزود عالجه بالفعل؛ لا تُعد الإرسال تلقائيًا.'
          : value.code === 'USAGE_LIMIT_REACHED'
            ? 'وصلت إلى حد الاستخدام المعتمد. لا خصم أو ترقية تلقائية؛ انتظر تجدد الحصة.'
            : value.code === 'NO_APPROVED_MODEL' || value.code === 'PROVIDER_NOT_CONFIGURED' || value.code === 'MODEL_APPROVAL_EXPIRED'
              ? 'الإرسال غير متاح: لا يوجد نموذج معتمد ومهيأ. لم يُرسل المحتوى إلى أي مزود.'
              : value.code === 'USAGE_POLICY_NOT_CONFIGURED' || value.code === 'USAGE_POLICY_INVALID' || value.code === 'USAGE_POLICY_NOT_READY'
                ? 'الإرسال غير متاح: لا توجد حصة استخدام معتمدة وقابلة للقياس. لم يُرسل المحتوى إلى أي مزود.'
                : value.code === 'PROVIDER_UNAVAILABLE' || value.code === 'PROVIDER_REJECTED'
                  ? 'المزود غير متاح أو رفض الطلب دون تأكيد نتيجة. قد يكون الاستهلاك حدث؛ لا تُعد الإرسال تلقائيًا.'
                  : value.code === 'SENSITIVE_CONTENT_BLOCKED'
                    ? 'حجب فحص الحماية محتوى يشبه سرًا أو مفتاح وصول في المدخلات أو رد النموذج؛ لم يُعرض الرد. قد يكون المزود استهلك الطلب.'
                    : friendlyError(value);
      sendErrorText.textContent = `${failure} بقيت المسودة في الحقل، ولا يُحفظ المتن في التطبيق. أي إرسال جديد طلب مستقل وقد يستهلك من المزود.`;
      retrySend.hidden = false;
      sendError.hidden = false;
      status.textContent = 'لم يصل رد من نموذج.';
      if (value.code === 'PROVIDER_TIMEOUT') setComposerState('TIMEOUT', 'انتهت المهلة قبل تأكيد الرد. الحصة قد تبقى محجوزة؛ لا إعادة إرسال تلقائية.');
      else if (value.code === 'REQUEST_CANCELLED') setComposerState('CANCELLED', 'أُوقف الطلب؛ قد يكون المزود استهلكه. بقيت المسودة في الحقل.');
      else if (gatewayLimit) setComposerState('LIMIT', failure);
      else if (value.code === 'USAGE_LIMIT_REACHED') setComposerState('LIMIT', 'وصلت إلى حد الاستخدام المعتمد؛ الإرسال متوقف حتى تتجدد الحصة.');
      else if (value.code === 'USAGE_POLICY_NOT_CONFIGURED' || value.code === 'USAGE_POLICY_INVALID' || value.code === 'USAGE_POLICY_NOT_READY') setComposerState('NO_QUOTA', 'الإرسال متوقف: لا توجد حصة استخدام معتمدة وقابلة للقياس.');
      else if (value.code === 'PROVIDER_UNAVAILABLE' || value.code === 'PROVIDER_REJECTED') setComposerState('PROVIDER_OFFLINE', 'المزود غير متاح أو رفض الطلب؛ لا تأكيد لنجاح ولا إعادة إرسال تلقائية.');
      else if (value.code === 'NO_APPROVED_MODEL' || value.code === 'PROVIDER_NOT_CONFIGURED' || value.code === 'MODEL_APPROVAL_EXPIRED') setComposerState('DISABLED', 'الإرسال متوقف: لا يوجد نموذج معتمد ومهيأ.');
      else setComposerState('ERROR', 'تعذر إكمال الطلب. لم يُعلن نجاح ولم يُحفظ المتن في التطبيق.');
    })
    .finally(() => {
      controller = undefined;
      activeRequestId = '';
      sendingControls(false);
      cancelButton.disabled = false;
      sendButton.textContent = 'إرسال';
      cancelButton.hidden = true;
    });
});

window.addEventListener('pagehide', () => { controller?.abort(); clearPrivate(); });
window.addEventListener('pageshow', event => { if (event.persisted && auth) void run(() => load()); });
if (auth) void run(() => load());
else showError('يلزم إعداد Neon Auth.', true);

document.addEventListener('workspace-session-ended', () => { clearPrivate(); status.textContent = 'انتهت الجلسة؛ سجّل الدخول مجددًا من Kernel.'; });
