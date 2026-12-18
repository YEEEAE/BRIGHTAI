// R12.8.2-F — capability panel controller with typed forms + Generative UI.
// Loads the server capability catalog and per-capability form descriptors (no
// inference on load), renders typed controls, runs the selected capability
// through the governed API and renders the returned Generative UI contract via
// the shared safe renderer (textContent/DOM only, no innerHTML).

import { renderRichResponse } from '../../../scripts/ai-response-renderer';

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

type GenerativeUi = {
  schema_version: string;
  presentation?: { intent?: string; layout?: string };
  rich_output?: import('../../../scripts/ai-response-renderer').RichOutput;
  actions?: { action_id: string; label: string; availability: string; requires_confirmation: boolean }[];
  limitations?: string[];
};

type CapabilityServices = {
  call<T>(path: string, init?: RequestInit): Promise<T>;
  post<T>(path: string, body: object, signal?: AbortSignal): Promise<T>;
};

type CapabilityResult = Record<string, unknown> & {
  generative_ui?: GenerativeUi;
  intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput };
};

const TEXT_FIELDS = [
  'answer', 'executive_summary', 'summary', 'interpretation', 'intent_assessment',
  'portfolio_summary', 'reconstruction_summary', 'situation_summary', 'shared_context_summary',
  'cross_product_summary', 'finding_summary', 'request_understanding', 'state_interpretation',
  'evidence_inventory', 'safe_rewrite', 'message',
];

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

  const setState = (text: string) => { stateNode.textContent = text; };

  function fieldControl(field: FormField): { wrapper: HTMLElement; read: () => unknown } {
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
        node.textContent = option;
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
    if (field.hint) {
      const hint = document.createElement('span');
      hint.className = 'capability-field-hint';
      hint.id = `${id}-hint`;
      hint.textContent = field.hint;
      control.setAttribute('aria-describedby', hint.id);
      wrapper.append(hint);
    }
    return {
      wrapper,
      read: () => {
        if (control instanceof HTMLInputElement && control.type === 'checkbox') return control.checked;
        const raw = control.value.trim();
        if (raw === '') return undefined;
        if (control instanceof HTMLInputElement && control.type === 'number') return Number(raw);
        return raw;
      },
    };
  }

  function showForm(capability: Capability) {
    const spec = forms[capability.id] ?? { capability_id: capability.id, fields: [] };
    inputsEl.replaceChildren();
    inputsEl.hidden = false;
    const form = document.createElement('form');
    form.className = 'capability-form';
    form.noValidate = true;
    const heading = document.createElement('p');
    heading.className = 'capability-form-title';
    heading.textContent = `مدخلات: ${capability.title}`;
    form.append(heading);
    const readers: { field: FormField; read: () => unknown; wrapper: HTMLElement }[] = [];
    for (const field of spec.fields) {
      const { wrapper, read } = fieldControl(field);
      readers.push({ field, read, wrapper });
      form.append(wrapper);
    }
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.className = 'btn btn-primary';
    submit.textContent = 'تنفيذ القدرة';
    form.append(submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const values: Record<string, unknown> = {};
      let missing = false;
      for (const { field, read, wrapper } of readers) {
        const value = read();
        const empty = value === undefined || value === '';
        wrapper.classList.toggle('is-invalid', field.required && empty);
        if (field.required && empty) missing = true;
        if (value !== undefined) values[field.name] = value;
      }
      if (missing) {
        setState('أكمل الحقول المطلوبة');
        return;
      }
      void run(capability, values);
    });
    inputsEl.append(form);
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
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-secondary';
        button.dataset.capabilityId = capability.id;
        button.setAttribute('aria-pressed', 'false');
        button.textContent = `${capability.title} — ${modeLabel(capability.mode)}`;
        button.addEventListener('click', () => {
          actionsEl.querySelectorAll('button').forEach(node => node.setAttribute('aria-pressed', 'false'));
          button.setAttribute('aria-pressed', 'true');
          showForm(capability);
          setState('أدخل المدخلات ثم نفّذ');
        });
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

  function renderActions(ui: GenerativeUi) {
    if (!ui.actions?.length) return null;
    const list = document.createElement('div');
    list.className = 'capability-actions';
    for (const action of ui.actions) {
      const chip = document.createElement('span');
      chip.className = `ai-rich-chip capability-action ${action.availability === 'EXECUTABLE' ? 'is-executable' : 'is-recommendation'}`;
      chip.textContent = `${action.label} — ${action.availability === 'EXECUTABLE' ? 'قابل للتنفيذ بموافقة' : 'توصية فقط'}`;
      list.append(chip);
    }
    return list;
  }

  function render(capability: Capability, result: CapabilityResult) {
    const ui = result.generative_ui;
    const rich = ui?.rich_output ?? result.intelligence?.rich_output;
    if (rich) {
      const wrapper = document.createElement('div');
      wrapper.className = 'capability-result';
      const title = document.createElement('h3');
      title.textContent = capability.title;
      const meta = document.createElement('p');
      meta.dir = 'ltr';
      meta.textContent = `${capability.id} · ${String(result.mode ?? '')}${result.model ? ` · ${String(result.model)}` : ''}`;
      wrapper.append(title, meta);
      const target = document.createElement('div');
      renderRichResponse(target, rich);
      wrapper.append(target);
      const actionList = ui ? renderActions(ui) : null;
      if (actionList) wrapper.append(actionList);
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
      return;
    }
    // Honest fallback when a response carried no validated rich output.
    const wrapper = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = capability.title;
    wrapper.append(title);
    for (const field of TEXT_FIELDS) {
      const value = result[field];
      if (typeof value === 'string' && value.trim()) {
        const paragraph = document.createElement('p');
        paragraph.dir = 'auto';
        paragraph.textContent = value;
        wrapper.append(paragraph);
      }
    }
    outputEl.replaceChildren(wrapper);
  }

  async function run(capability: Capability, values: Record<string, unknown>) {
    if (busy) return;
    busy = true;
    outputEl.replaceChildren();
    setState('جارٍ التنفيذ…');
    try {
      const body: Record<string, unknown> = { capability_id: capability.id, ...nestValues(values) };
      const result = await services.post<CapabilityResult>('capabilities', body);
      render(capability, result);
      setState('اكتمل');
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 401) setState('انتهت الجلسة');
      else if (status === 403) setState('غير مصرّح أو المعالجة مقيدة');
      else if (status === 429) setState('تجاوزت حد الطلبات');
      else if (status === 422) setState('مخرج غير صالح للتحقق');
      else setState(error instanceof Error ? error.message : 'فشل التنفيذ');
    } finally {
      busy = false;
    }
  }

  // Catalog read only: no model inference on page load.
  void load();
}
