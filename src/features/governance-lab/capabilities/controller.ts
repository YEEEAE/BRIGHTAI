import { LabRequestError } from '../shared/interaction';
import { revealAigasSurface } from '../../../scripts/aigas-motion';
// R12.8.2-F.1 — capability panel controller with typed forms, Generative UI.
// Loads the server capability catalog and per-capability form descriptors (no
// inference on load), renders typed controls with accessible validation, runs
// the selected capability through the governed API and renders the returned
// Generative UI contract via the shared layout-aware renderer (textContent/DOM
// only, no innerHTML). Request identity, cancellation and stale-result
// rejection keep results owned by the capability that requested them.

import { renderGenerativeUI, renderRichResponse } from '../../../scripts/ai-response-renderer';
import type { GenerativeUi, GenerativeUiAction, GenerativeUiActionOutcome, RichOutput } from '../../../scripts/ai-response-renderer';

type Capability = {
  id: string;
  product: string;
  operation: string;
  mode: string;
  title: string;
  resource: string | null;
};

type FormField = {
  name: string;
  label_ar: string;
  type: 'text' | 'textarea' | 'number' | 'select' | 'checkbox' | 'date' | 'uuid';
  required: boolean;
  options?: string[];
  option_labels?: Record<string, string>;
  value_type?: 'string' | 'number' | 'string-list';
  default?: string | number | boolean;
  min?: number;
  max?: number;
  maxlength?: number;
  dir?: 'rtl' | 'ltr';
  hint?: string;
};

type FormSpec = {
  capability_id: string;
  fields: FormField[];
};

type CapabilityServices = {
  call<T>(path: string, init?: RequestInit): Promise<T>;
  post<T>(path: string, body: object, signal?: AbortSignal): Promise<T>;
};

type CapabilityResult = Record<string, unknown> & {
  generative_ui?: GenerativeUi;
  intelligence?: { rich_output?: RichOutput };
};

const TEXT_FIELDS = [
  'answer', 'executive_summary', 'summary', 'interpretation', 'intent_assessment',
  'portfolio_summary', 'reconstruction_summary', 'situation_summary', 'shared_context_summary',
  'cross_product_summary', 'finding_summary', 'request_understanding', 'state_interpretation',
  'evidence_inventory', 'safe_rewrite', 'message',
];

const ACTION_TARGET_CAPABILITY: Record<string, string> = {
  'firewall.policy-draft': 'E-FW-02',
  'risk-engine.assess': 'E-RE-01',
};

function modeLabel(mode: string) {
  if (mode === 'AI') return 'استشاري';
  if (mode === 'WORKFLOW') return 'سير عمل محكوم';
  return 'حتمي';
}

export function mountCapabilities(root: HTMLElement, services: CapabilityServices) {
  const section = root.dataset.capabilitySection ?? '';
  const actions = root.querySelector<HTMLElement>('[data-capability-actions]');
  const stateEl = root.querySelector<HTMLElement>('[data-capability-state]');
  const output = root.querySelector<HTMLElement>('[data-capability-output]');
  const inputs = root.querySelector<HTMLElement>('[data-capability-inputs]');
  if (!actions || !stateEl || !output || !inputs) return;
  const actionsEl = actions;
  const stateNode = stateEl;
  const outputEl = output;
  const inputsEl = inputs;
  let busy = false;
  let loaded = false;
  let forms: Record<string, FormSpec> = {};
  const capabilities = new Map<string, Capability>();
  let riskContext: { id: string; description?: string | null } | undefined;
  let selectedId: string | null = null;
  let generation = 0;
  let controller: AbortController | null = null;
  let submitButton: HTMLButtonElement | null = null;

  const setState = (text: string) => { stateNode.textContent = text; };
  stateNode.setAttribute('aria-live', 'polite');

  function errorMessage(error: unknown): string {
    const status = (error as { status?: number }).status;
    if (status === 401) return 'انتهت الجلسة. أعد تسجيل الدخول ثم حاول مرة أخرى.';
    if (status === 403) return 'غير مصرّح أو المعالجة مقيّدة.';
    if (status === 429) return 'تجاوزت حد الطلبات.';
    if (status === 422) return 'مخرج غير صالح للتحقق.';
    return error instanceof Error ? error.message : 'فشل التنفيذ';
  }

  function fieldControl(field: FormField): { wrapper: HTMLElement; read: () => unknown; setError: (text: string | null) => void } {
    const wrapper = document.createElement('div');
    wrapper.className = 'capability-field';
    const id = `cap-${field.name.replace(/[^a-z0-9]/gi, '-')}`;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = `${field.label_ar}${field.required ? ' *' : ''}`;
    wrapper.append(label);
    let control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (field.type === 'select') {
      const select = document.createElement('select');
      select.id = id;
      if (!field.required) {
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = '—';
        select.append(empty);
      }
      for (const option of field.options ?? []) {
        const node = document.createElement('option');
        node.value = option;
        node.textContent = field.option_labels?.[option] ?? option;
        if (field.default === option) node.selected = true;
        select.append(node);
      }
      control = select;
    } else if (field.type === 'textarea') {
      const area = document.createElement('textarea');
      area.id = id;
      area.rows = 3;
      if (field.maxlength) area.maxLength = field.maxlength;
      control = area;
    } else if (field.type === 'checkbox') {
      const check = document.createElement('input');
      check.id = id;
      check.type = 'checkbox';
      check.checked = field.default === true;
      control = check;
    } else {
      const input = document.createElement('input');
      input.id = id;
      input.type = field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text';
      if (field.type === 'uuid') input.pattern = '[0-9a-fA-F-]{36}';
      if (field.min !== undefined) input.min = String(field.min);
      if (field.max !== undefined) input.max = String(field.max);
      if (field.maxlength) input.maxLength = field.maxlength;
      control = input;
    }
    control.name = field.name;
    if (field.required) control.required = true;
    if (field.dir) control.dir = field.dir;
    if (field.default !== undefined && field.type !== 'select' && field.type !== 'checkbox') {
      (control as HTMLInputElement).value = String(field.default);
    }
    wrapper.append(control);
    const describedBy: string[] = [];
    if (field.hint) {
      const hint = document.createElement('span');
      hint.className = 'capability-field-hint';
      hint.id = `${id}-hint`;
      hint.textContent = field.hint;
      describedBy.push(hint.id);
      wrapper.append(hint);
    }
    const errorNode = document.createElement('span');
    errorNode.className = 'capability-field-error';
    errorNode.id = `${id}-error`;
    errorNode.setAttribute('role', 'alert');
    errorNode.hidden = true;
    wrapper.append(errorNode);
    describedBy.push(errorNode.id);
    control.setAttribute('aria-describedby', describedBy.join(' '));
    const setError = (text: string | null) => {
      if (text) {
        control.setAttribute('aria-invalid', 'true');
        wrapper.classList.add('is-invalid');
        errorNode.textContent = text;
        errorNode.hidden = false;
      } else {
        control.removeAttribute('aria-invalid');
        wrapper.classList.remove('is-invalid');
        errorNode.textContent = '';
        errorNode.hidden = true;
      }
    };
    control.addEventListener('input', () => setError(null));
    control.addEventListener('change', () => setError(null));
    return {
      wrapper,
      read: () => {
        if (control instanceof HTMLInputElement && control.type === 'checkbox') return control.checked;
        const raw = control.value.trim();
        if (raw === '') return undefined;
        // Comma/newline separated text becomes the string array the server
        // schema expects (e.g. draft policy match terms).
        if (field.value_type === 'string-list') {
          const items = raw.split(/[\n,،]+/).map(item => item.trim()).filter(Boolean);
          return items.length ? items : undefined;
        }
        if (control instanceof HTMLInputElement && control.type === 'number') return Number(raw);
        // Select options are strings in the DOM; numeric descriptors (e.g. the
        // 1–3 likelihood/impact selects) must be submitted as numbers so the
        // server-owned request schema accepts the form without loosening it.
        const numericSelect = field.value_type === 'number'
          || (control instanceof HTMLSelectElement && (field.options?.length ?? 0) > 0
            && (field.options ?? []).every(option => /^-?\d+(?:\.\d+)?$/.test(option)));
        if (numericSelect && /^-?\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
        return raw;
      },
      setError,
    };
  }

  function showForm(capability: Capability) {
    const reviewRequired = section === 'secure-chat';
    const spec = forms[capability.id];
    inputsEl.replaceChildren();
    inputsEl.hidden = false;
    const form = document.createElement('form');
    form.className = 'capability-form';
    // Workflow capabilities (e.g. E-HG-07 request-information) are exercised
    // through their dedicated governed workflow surface, never a synthetic
    // capability submit that would always fail with a 409.
    if (capability.mode === 'WORKFLOW') {
      const note = document.createElement('p');
      note.className = 'capability-workflow-note';
      note.dir = 'auto';
      note.textContent = capability.id === 'E-HG-07'
        ? 'طلب المعلومات الإضافية إجراء سير عمل محكوم: يُنفَّذ من نموذج «طلب معلومات إضافية» في مساحة البوابة البشرية على طلب اعتماد قائم، أو من إجراء «طلب معلومات» المرتبط بنتيجة مراجعة.'
        : 'هذه القدرة سير عمل مستقل ويُعاد فتحها من مسارها المخصص في مساحة المنتج.';
      inputsEl.append(note);
      submitButton = null;
      return;
    }
    if (reviewRequired && spec?.capability_id !== capability.id) {
      const note = document.createElement('p');
      note.textContent = 'مخطط مدخلات هذه القدرة غير متاح.';
      inputsEl.append(note);
      submitButton = null;
      return;
    }
    const heading = document.createElement('p');
    heading.className = 'capability-form-title';
    heading.textContent = `مدخلات: ${capability.title}`;
    form.append(heading);
    if (section === 'risk-engine' && riskContext) {
      const context = document.createElement('p');
      const id = document.createElement('bdi');
      id.textContent = riskContext.id;
      context.append(capability.id === 'E-RE-06'
        ? 'الملخص يغطي مساحة العمل. التقييم المفتوح: '
        : 'التقييم المفتوح: ', id);
      form.append(context);
    }
    const readers: { field: FormField; read: () => unknown; wrapper: HTMLElement; setError: (text: string | null) => void }[] = [];
    for (const field of spec?.fields ?? []) {
      const contextValue = section === 'risk-engine'
        ? (/^E-RE-0[2-5]$/.test(capability.id) && field.name === 'resource_id' ? riskContext?.id
          : capability.id === 'E-RE-01' && field.name === 'description' ? riskContext?.description : undefined)
        : undefined;
      const control = fieldControl(contextValue ? { ...field, default: contextValue } : field);
      if (contextValue && field.name === 'resource_id') {
        const input = control.wrapper.querySelector('input');
        if (input) input.readOnly = true;
      }
      readers.push({ field, ...control });
      form.append(control.wrapper);
    }
    submitButton = document.createElement('button');
    submitButton.type = 'submit';
    submitButton.className = 'btn btn-primary';
    submitButton.textContent = reviewRequired ? 'معاينة مدخلات القدرة' : 'تنفيذ القدرة';
    submitButton.disabled = busy;
    form.append(submitButton);
    const previewButton = submitButton;
    const preview = document.createElement('fieldset');
    preview.hidden = true;
    let reviewedValues: string | null = null;
    let confirmButton: HTMLButtonElement | null = null;
    function clearPreview() {
      reviewedValues = null;
      confirmButton = null;
      preview.hidden = true;
      preview.replaceChildren();
    }
    if (reviewRequired) {
      form.append(preview);
      form.addEventListener('input', clearPreview);
      form.addEventListener('change', clearPreview);
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (busy || selectedId !== capability.id || !form.isConnected) return;
      const values: Record<string, unknown> = {};
      let firstInvalid: HTMLElement | null = null;
      for (const { field, read, wrapper, setError } of readers) {
        const value = read();
        const empty = value === undefined || value === '';
        if (field.required && empty) {
          setError('هذا الحقل مطلوب.');
          firstInvalid ??= wrapper.querySelector<HTMLElement>('input, select, textarea');
        }
        if (!empty) values[field.name] = value;
      }
      if (firstInvalid) {
        clearPreview();
        setState('أكمل الحقول المطلوبة المميزة.');
        firstInvalid.focus();
        return;
      }
      if (reviewRequired) {
        const snapshot = JSON.stringify(values);
        if (confirmButton && event.submitter === confirmButton && reviewedValues === snapshot) {
          clearPreview();
          previewButton.focus();
          void run(capability, values);
          return;
        }
        clearPreview();
        reviewedValues = snapshot;
        const legend = document.createElement('legend');
        legend.textContent = `معاينة محلية · ${capability.title}`;
        const note = document.createElement('p');
        note.textContent = 'راجع المدخلات قبل إرسال طلب القدرة. التأكيد يرسل الطلب إلى الخادم للتحقق من الصلاحية والمدخلات.';
        const list = document.createElement('dl');
        for (const { field } of readers) {
          const label = document.createElement('dt');
          label.textContent = field.label_ar;
          const description = document.createElement('dd');
          description.dir = 'auto';
          const value = values[field.name];
          description.textContent = value === undefined ? 'غير محدد'
            : field.name === 'document.content_base64' ? 'محتوى المستند مرفق'
            : typeof value === 'boolean' ? (value ? 'نعم' : 'لا')
            : String(value);
          list.append(label, description);
        }
        confirmButton = document.createElement('button');
        confirmButton.type = 'submit';
        confirmButton.className = 'btn btn-primary';
        confirmButton.textContent = 'تأكيد إرسال طلب القدرة';
        const back = document.createElement('button');
        back.type = 'button';
        back.className = 'btn btn-secondary';
        back.textContent = 'العودة للمدخلات';
        back.addEventListener('click', () => {
          clearPreview();
          previewButton.focus();
        });
        preview.append(legend, note, list, confirmButton, back);
        preview.hidden = false;
        legend.tabIndex = -1;
        legend.focus();
        return;
      }
      void run(capability, values);
    });
    // Native constraint validation stays active; each invalid control gets an
    // accessible Arabic message instead of a browser-language tooltip.
    form.addEventListener('invalid', event => {
      clearPreview();
      const target = event.target as HTMLInputElement | null;
      if (!target) return;
      const entry = readers.find(reader => reader.wrapper.contains(target));
      if (!entry) return;
      const empty = !String(target.value ?? '').trim();
      entry.setError(empty ? 'هذا الحقل مطلوب.' : 'القيمة المدخلة غير مطابقة للنمط المطلوب.');
      event.preventDefault();
      setState('راجع الحقول غير الصالحة.');
    }, true);
    inputsEl.append(form);
  }

  function selectCapability(capability: Capability, stateText = 'أدخل المدخلات ثم نفّذ') {
    if (selectedId === capability.id && inputsEl.hidden === false) {
      if (!busy) setState(stateText);
      return;
    }
    selectedId = capability.id;
    outputEl.replaceChildren();
    // Switching capability abandons the previous display request: its late
    // response is discarded by generation identity and never shown under the
    // newly selected capability. Server work already dispatched may still
    // finish server-side; the UI never claims provider usage was refunded.
    if (busy && controller) {
      controller.abort();
      controller = null;
      busy = false;
      inputsEl.removeAttribute('aria-busy');
      setState('أُلغي انتظار الطلب السابق عند تغيير القدرة.');
    }
    generation += 1;
    actionsEl.querySelectorAll('button').forEach(node => node.setAttribute('aria-pressed', String(node.dataset.capabilityId === capability.id)));
    if (submitButton) submitButton.disabled = false;
    showForm(capability);
    revealAigasSurface(inputsEl);
    // Keyboard flow: after choosing a capability the next stop is its first
    // input (or the workflow note), so the panel behaves like one coherent
    // command surface instead of leaving focus on the button row.
    const firstStop = inputsEl.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea, .capability-workflow-note');
    if (firstStop) {
      if (firstStop.classList.contains('capability-workflow-note')) firstStop.tabIndex = -1;
      firstStop.focus({ preventScroll: false });
    }
    if (!busy) setState(stateText);
  }

  async function load() {
    if (loaded) return;
    try {
      const data = await services.call<{ capabilities: Capability[]; forms?: Record<string, FormSpec> }>('capabilities');
      forms = data.forms ?? {};
      const mine = (data.capabilities ?? []).filter(item => item.product === section);
      loaded = true;
      actionsEl.replaceChildren();
      if (!mine.length) {
        setState('لا توجد قدرات لهذا المنتج');
        return;
      }
      for (const capability of mine) {
        capabilities.set(capability.id, capability);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-secondary capability-action';
        button.dataset.capabilityId = capability.id;
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-controls', 'lab-capability-inputs');
        button.append(document.createTextNode(capability.title));
        const modeChip = document.createElement('span');
        modeChip.className = 'capability-action-mode';
        modeChip.textContent = modeLabel(capability.mode);
        button.append(modeChip);
        button.addEventListener('click', () => selectCapability(capability));
        actionsEl.append(button);
      }
      setState('جاهز');
    } catch (error) {
      setState(error instanceof Error ? error.message : 'تعذر تحميل القدرات');
    }
  }

  function nestValues(values: Record<string, unknown>): Record<string, unknown> {
    const body: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      const parts = key.split('.');
      let target = body;
      for (let i = 0; i < parts.length - 1; i += 1) {
        if (!target[parts[i]] || typeof target[parts[i]] !== 'object') target[parts[i]] = {};
        target = target[parts[i]] as Record<string, unknown>;
      }
      target[parts[parts.length - 1]] = value;
    }
    return body;
  }

  // Executes a governed EXECUTABLE action through an existing authorized API
  // path only. No model-supplied endpoint is ever used.
  async function executeGovernedAction(action: GenerativeUiAction): Promise<GenerativeUiActionOutcome> {
    const targetCapabilityId = ACTION_TARGET_CAPABILITY[action.action_id];
    if (targetCapabilityId) {
      const target = capabilities.get(targetCapabilityId);
      if (!target) return { ok: false, message: 'القدرة الهدف غير متاحة في هذا المنتج.' };
      if (action.action_id === 'risk-engine.assess') {
        selectCapability(target, 'فُتح نموذج اكتشاف المخاطر لمراجعة الحالة. أكمل المدخلات وأرسلها صراحةً لاقتراح تقييم.');
        return { ok: true, focusTarget: inputsEl.querySelector<HTMLElement>('textarea, input, select'),
          message: 'فُتح نموذج اكتشاف المخاطر.' };
      }
      selectCapability(target, `فُتح النموذج من «${action.label}». راجع المدخلات وأكمل المسودة قبل الإرسال.`);
      const focusTarget = inputsEl.querySelector<HTMLElement>('textarea, input, select');
      return { ok: true, focusTarget, message: `فُتحت «${target.title}» (${target.id}) لإكمال المدخلات.` };
    }
    if (action.action_id === 'human-gate.request-information') {
      const resourceId = typeof action.parameters?.resource_id === 'string' ? action.parameters.resource_id : '';
      if (!resourceId) return { ok: false, message: 'لا يوجد طلب اعتماد مرتبط بهذا الإجراء.' };
      const questions = Array.isArray(action.parameters?.questions)
        ? action.parameters.questions.filter((item): item is string => typeof item === 'string').slice(0, 10)
        : [];
      if (!questions.length) return { ok: false, message: 'لا توجد أسئلة محددة لإرسالها ضمن طلب المعلومات.' };
      try {
        await services.post(`approvals/${encodeURIComponent(resourceId)}/information-requests`, {
          questions, rationale: action.reason || 'طلب معلومات من مراجعة القدرة.',
        });
        return { ok: true, message: 'أُرسل طلب المعلومات وسُجّل في مسار الاعتماد.' };
      } catch (error) {
        if (error instanceof LabRequestError && error.unknownOutcome) {
          return { ok: false, outcomeUnknown: true, message: 'تعذر تأكيد نتيجة الإرسال. راجع سجل طلب المراجعة قبل إرسال طلب آخر.' };
        }
        return { ok: false, message: errorMessage(error) };
      }
    }
    return { ok: false, message: 'لا يوجد مسار تنفيذ آمن مسجل لهذا الإجراء.' };
  }

  function render(capability: Capability, result: CapabilityResult) {
    const ui = result.generative_ui;
    const wrapper = document.createElement('div');
    wrapper.className = 'capability-result';
    const title = document.createElement('h3');
    title.textContent = capability.title;
    const headRow = document.createElement('div');
    headRow.className = 'capability-result-head';
    const mode = String(result.mode ?? '');
    const modeBadge = document.createElement('span');
    modeBadge.className = 'capability-mode-badge';
    modeBadge.dataset.mode = mode || 'UNKNOWN';
    modeBadge.textContent = mode === 'DETERMINISTIC'
      ? 'نتيجة حتمية — لا يتدخل النموذج فيها'
      : 'تحليل استشاري بالذكاء الاصطناعي — لا يغيّر القيم الرسمية';
    headRow.append(title, modeBadge);
    const meta = document.createElement('p');
    meta.dir = 'ltr';
    meta.textContent = `${capability.id} · ${String(result.mode ?? '')}${result.model ? ` · ${String(result.model)}` : ''}`;
    wrapper.append(headRow, meta);
    const target = document.createElement('div');
    if (ui) {
      const owner = generation;
      renderGenerativeUI(target, ui, {
        richFallback: result.intelligence?.rich_output,
        executeAction: action => owner === generation && target.isConnected
          ? executeGovernedAction(action)
          : Promise.resolve({ ok: false, message: 'تغير سياق النتيجة. راجع المورد الحالي.' }),
        onActionComplete: (_action, outcome) => {
          if (outcome.ok) setState(outcome.message);
        },
      });
      wrapper.append(target);
    } else {
      const rich = result.intelligence?.rich_output;
      if (rich) {
        renderRichResponse(target, rich);
        wrapper.append(target);
      } else {
        for (const field of TEXT_FIELDS) {
          const value = result[field];
          if (typeof value === 'string' && value.trim()) {
            const paragraph = document.createElement('p');
            paragraph.dir = 'auto';
            paragraph.textContent = value;
            target.append(paragraph);
          }
        }
        wrapper.append(target);
      }
      // Honest fallback marker when no validated Generative UI contract arrived.
      if (!rich) {
        const note = document.createElement('p');
        note.className = 'ai-gu-state';
        note.textContent = 'عرض نصي فقط: لم يصل عقد عرض توليدي موثّق لهذه النتيجة.';
        wrapper.append(note);
      }
    }
    if (result.deterministic && typeof result.deterministic === 'object') {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'الحقائق الحتمية من الخادم (عرض تقني)';
      const pre = document.createElement('pre');
      pre.dir = 'ltr';
      pre.textContent = JSON.stringify(result.deterministic, null, 2).slice(0, 2400);
      details.append(summary, pre);
      wrapper.append(details);
    }
    outputEl.replaceChildren(wrapper);
    revealAigasSurface(wrapper);
  }

  async function run(capability: Capability, values: Record<string, unknown>) {
    if (busy) return;
    const myGeneration = ++generation;
    busy = true;
    if (submitButton) submitButton.disabled = true;
    controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    outputEl.replaceChildren();
    inputsEl.setAttribute('aria-busy', 'true');
    setState(capability.mode === 'AI' ? 'جارٍ طلب التحليل الاستشاري…'
      : capability.mode === 'WORKFLOW' ? 'جارٍ إرسال طلب سير العمل المحكوم…'
      : 'جارٍ انتظار نتيجة المعالجة الحتمية…');
    try {
      const body: Record<string, unknown> = { capability_id: capability.id, ...nestValues(values) };
      const result = await services.post<CapabilityResult>('capabilities', body, controller?.signal);
      // Stale results are discarded: the capability changed or a newer request
      // started while this one was in flight.
      if (myGeneration !== generation || selectedId !== capability.id) return;
      render(capability, result);
      setState('اكتمل');
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') return;
      if (myGeneration !== generation) return;
      const status = (error as { status?: number }).status;
      if (status === 401) setState('انتهت الجلسة');
      else if (status === 403) setState('غير مصرّح أو المعالجة مقيدة');
      else if (status === 429) setState(errorMessage(error));
      else if (status === 422) setState('مخرج غير صالح للتحقق');
      else setState(error instanceof Error ? error.message : 'فشل التنفيذ');
    } finally {
      if (myGeneration === generation) {
        busy = false;
        controller = null;
        inputsEl.removeAttribute('aria-busy');
        if (submitButton && selectedId === capability.id) submitButton.disabled = false;
      }
    }
  }

  // Catalog read only: no model inference on page load.
  void load();
  return {
    executeGovernedAction,
    openRiskScenarioCapability(id: 'E-RE-02' | 'E-RE-05', scenario: number) {
      const capability = capabilities.get(id);
      if (section !== 'risk-engine' || !riskContext || !capability) return 'القدرة غير متاحة لهذا التقييم.';
      selectCapability(capability,
        `فُتح النموذج من السيناريو ${scenario} لمتابعة المعالجة. يستند الطلب إلى التقييم المحفوظ ${riskContext.id}. راجع المدخلات ثم أرسل الطلب.`);
      inputsEl.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea')?.focus();
    },
    setRiskContext(next?: { id: string; description?: string | null }) {
      if (section !== 'risk-engine' || (next?.id === riskContext?.id && next?.description === riskContext?.description)) return;
      riskContext = next;
      generation += 1;
      controller?.abort();
      controller = null;
      busy = false;
      inputsEl.removeAttribute('aria-busy');
      outputEl.replaceChildren();
      const active = selectedId ? capabilities.get(selectedId) : undefined;
      if (active) showForm(active);
      setState(next ? 'حُدّث سياق التقييم. راجع المدخلات قبل التنفيذ.' : 'اختر تقييمًا من سجل المخاطر.');
    },
  };
}
