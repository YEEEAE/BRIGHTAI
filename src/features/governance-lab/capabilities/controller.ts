// R12.8.2-E.1 — capability panel controller.
// Loads the server-capability catalog for the current product (no inference on
// load) and runs a selected capability through the governed API. Renders the
// server's deterministic facts separately from the model's advisory text.

type Capability = {
  id: string;
  product: string;
  operation: string;
  mode: string;
  title: string;
  resource: string | null;
};

type CapabilityServices = {
  call<T>(path: string, init?: RequestInit): Promise<T>;
  post<T>(path: string, body: object, signal?: AbortSignal): Promise<T>;
};

const TEXT_FIELDS = [
  'answer', 'executive_summary', 'summary', 'interpretation', 'intent_assessment',
  'portfolio_summary', 'reconstruction_summary', 'situation_summary', 'shared_context_summary',
  'cross_product_summary', 'finding_summary', 'request_understanding', 'state_interpretation',
  'evidence_inventory', 'safe_rewrite', 'executive_summary', 'message',
];

const LIST_FIELDS = [
  'confirmed_facts', 'key_findings', 'findings', 'recommendations', 'limitations', 'uncertainty',
  'blockers', 'dependencies', 'next_steps', 'suggested_questions', 'missing_evidence',
  'chronology', 'missing_information', 'considerations', 'alternatives', 'gaps', 'remediation',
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
  const description = root.querySelector<HTMLTextAreaElement>('#capabilityDescription');
  if (!actions || !stateEl || !output || !inputs || !description) return;
  const actionsEl = actions;
  const stateNode = stateEl;
  const outputEl = output;
  const inputsEl = inputs;
  const descriptionEl = description;
  let busy = false;
  let loaded = false;

  const setState = (text: string) => { stateNode.textContent = text; };

  async function load() {
    if (loaded) return;
    try {
      const data = await services.call<{ capabilities: Capability[] }>('capabilities');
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
        button.textContent = `${capability.title} — ${modeLabel(capability.mode)}`;
        button.addEventListener('click', () => { void run(capability); });
        actionsEl.append(button);
      }
      inputsEl.hidden = false;
      setState('جاهز');
    } catch (error) {
      setState(error instanceof Error ? error.message : 'تعذر تحميل القدرات');
    }
  }

  function render(capability: Capability, result: Record<string, unknown>) {
    const wrapper = document.createElement('div');
    const title = document.createElement('h3');
    title.textContent = capability.title;
    const meta = document.createElement('p');
    meta.dir = 'ltr';
    meta.textContent = `${capability.id} · ${String(result.mode ?? '')}${result.model ? ` · ${String(result.model)}` : ''}`;
    wrapper.append(title, meta);
    const seen = new Set<string>();
    for (const field of [...TEXT_FIELDS, ...LIST_FIELDS]) {
      if (seen.has(field)) continue;
      seen.add(field);
      const value = result[field];
      if (typeof value === 'string' && value.trim()) {
        const paragraph = document.createElement('p');
        paragraph.dir = 'auto';
        paragraph.textContent = value;
        wrapper.append(paragraph);
      } else if (Array.isArray(value) && value.length) {
        const list = document.createElement('ul');
        for (const row of value.slice(0, 6)) {
          const item = document.createElement('li');
          item.textContent = typeof row === 'string' ? row : JSON.stringify(row);
          list.append(item);
        }
        wrapper.append(list);
      }
    }
    if (result.deterministic && typeof result.deterministic === 'object') {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'الحقائق الحتمية من الخادم';
      const pre = document.createElement('pre');
      pre.dir = 'ltr';
      pre.textContent = JSON.stringify(result.deterministic, null, 2).slice(0, 2400);
      details.append(summary, pre);
      wrapper.append(details);
    }
    if (typeof result.evidence_hash === 'string') {
      const code = document.createElement('code');
      code.dir = 'ltr';
      code.textContent = result.evidence_hash;
      wrapper.append(code);
    }
    outputEl.replaceChildren(wrapper);
  }

  async function run(capability: Capability) {
    if (busy) return;
    busy = true;
    outputEl.replaceChildren();
    setState('جارٍ التنفيذ…');
    try {
      const body: Record<string, unknown> = { capability_id: capability.id };
      const resourceSelect = root.querySelector<HTMLSelectElement>('[data-capability-resource]');
      if (resourceSelect?.value) body.resource_id = resourceSelect.value;
      const text = descriptionEl.value.trim();
      if (text) body.description = text;
      const result = await services.post<Record<string, unknown>>('capabilities', body);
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
