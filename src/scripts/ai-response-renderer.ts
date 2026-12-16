// R12.7 — Safe client renderer for validated rich AI outputs.
//
// Accepts only the server-validated rich-output contract; creates DOM nodes and
// text via textContent. No innerHTML, no eval, no model-controlled event
// handlers or API calls. The only interaction is copying plain text/hashes.

export const ALLOWED_RENDERER_ACTIONS = Object.freeze(['copy_text']);

export type RichBlock =
  | { type: 'summary'; text: string }
  | { type: 'finding'; title: string; description: string; severity: 'low' | 'medium' | 'high'; evidence_refs: string[] }
  | { type: 'table'; columns: string[]; rows: string[][] }
  | { type: 'recommendations'; items: string[] }
  | { type: 'checklist'; items: string[] }
  | { type: 'key_values'; items: { label: string; value: string }[] }
  | { type: 'timeline'; items: { label: string; detail: string | null }[] }
  | { type: 'evidence'; references: string[] }
  | { type: 'limitations'; items: string[] };

export type RichOutput = {
  schema_version: '1.0';
  title: string;
  summary: string;
  blocks: RichBlock[];
  limitations: string[];
};

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function copyButton(label: string, value: string) {
  const button = element('button', 'ai-rich-copy', label);
  button.type = 'button';
  button.addEventListener('click', () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(() => {
        button.textContent = 'نُسخ';
        setTimeout(() => { button.textContent = label; }, 1200);
      }).catch(() => {});
    }
  });
  return button;
}

function renderBlock(block: RichBlock): HTMLElement {
  switch (block.type) {
    case 'summary':
      return element('p', 'ai-rich-summary', block.text);
    case 'finding': {
      const article = element('article', 'ai-rich-finding');
      article.dataset.severity = block.severity;
      article.append(
        element('strong', 'ai-rich-finding-title', block.title),
        element('p', 'ai-rich-finding-desc', block.description),
        element('span', 'ai-rich-severity', block.severity === 'high' ? 'خطورة مرتفعة' : block.severity === 'medium' ? 'خطورة متوسطة' : 'خطورة منخفضة'),
      );
      if (block.evidence_refs.length) {
        const refs = element('div', 'ai-rich-refs');
        for (const ref of block.evidence_refs) refs.append(element('code', 'ai-rich-ref', ref));
        article.append(refs);
      }
      return article;
    }
    case 'table': {
      const wrapper = element('div', 'ai-rich-table-wrap');
      const table = element('table', 'ai-rich-table');
      const head = element('thead');
      const headRow = element('tr');
      for (const column of block.columns) headRow.append(element('th', '', column));
      head.append(headRow);
      const body = element('tbody');
      for (const row of block.rows) {
        const tr = element('tr');
        for (let i = 0; i < block.columns.length; i += 1) tr.append(element('td', '', row[i] ?? '—'));
        body.append(tr);
      }
      table.append(head, body);
      wrapper.append(table);
      return wrapper;
    }
    case 'recommendations': {
      const list = element('ul', 'ai-rich-recommendations');
      for (const item of block.items) list.append(element('li', '', item));
      return list;
    }
    case 'checklist': {
      const list = element('ul', 'ai-rich-checklist');
      for (const item of block.items) list.append(element('li', '', item));
      return list;
    }
    case 'key_values': {
      const dl = element('dl', 'ai-rich-kv');
      for (const item of block.items) {
        const group = element('div', 'ai-rich-kv-row');
        group.append(element('dt', '', item.label), element('dd', '', item.value));
        dl.append(group);
      }
      return dl;
    }
    case 'timeline': {
      const list = element('ol', 'ai-rich-timeline');
      for (const item of block.items) {
        const li = element('li');
        li.append(element('strong', '', item.label));
        if (item.detail) li.append(element('span', 'ai-rich-timeline-detail', item.detail));
        list.append(li);
      }
      return list;
    }
    case 'evidence': {
      const list = element('ul', 'ai-rich-evidence');
      for (const ref of block.references) {
        const li = element('li');
        li.append(element('code', 'ai-rich-ref', ref), copyButton('نسخ البصمة', ref));
        list.append(li);
      }
      return list;
    }
    case 'limitations': {
      const section = element('section', 'ai-rich-limitations');
      section.append(element('strong', '', 'الحدود'));
      const list = element('ul');
      for (const item of block.items) list.append(element('li', '', item));
      section.append(list);
      return section;
    }
    default:
      return element('div');
  }
}

export function renderRichResponse(target: HTMLElement, rich: RichOutput): void {
  const root = element('div', 'ai-rich-root');
  root.dataset.schemaVersion = rich.schema_version;
  const header = element('header', 'ai-rich-header');
  header.append(element('strong', 'ai-rich-title', rich.title), element('span', 'ai-rich-badge', 'مخرج استدلال محكوم'));
  root.append(header);
  for (const block of rich.blocks) root.append(renderBlock(block));
  target.replaceChildren(root);
  target.classList.add('ai-rich');
}
