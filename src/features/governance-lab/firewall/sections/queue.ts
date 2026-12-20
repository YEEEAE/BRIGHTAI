import { captureResourceView } from '../../shared/interaction';
// R12.8.2-G-D03 — security event queue (local filter/search over loaded rows).
import { badge, clear, node, setState } from '../dom';
import { ACTION_META, formatTime, scenarioLabel, shortHash, type InvestigationEvent } from '../model';

export type QueueFilter = 'ALL' | 'ALLOW' | 'WARN' | 'REDACT' | 'ESCALATE' | 'BLOCK';

export type QueueView = {
  events: InvestigationEvent[];
  selectedId: string | null;
  filter: QueueFilter;
  query: string;
  loading: boolean;
  error: string | null;
  stale?: boolean;
};

export function filterEvents(events: InvestigationEvent[], filter: QueueFilter, query: string): InvestigationEvent[] {
  const term = query.trim().toLowerCase();
  return events.filter(event => {
    if (filter !== 'ALL' && event.action !== filter) return false;
    if (!term) return true;
    const haystack = [
      event.id, event.checkId ?? '', event.ledgerId ?? '', event.ruleId, event.action, event.reason,
      event.evidenceHash ?? '', scenarioLabel(event.scenario) ?? '',
    ];
    return haystack.some(value => value.toLowerCase().includes(term));
  });
}

export function renderQueue(root: HTMLElement, view: QueueView): void {
  const list = root.querySelector<HTMLUListElement>('#historyList');
  const state = root.querySelector<HTMLElement>('[data-fwi-queue-state]');
  if (!list) return;
  const restoreView = captureResourceView(list, 'data-fwi-select');
  clear(list);
  if (view.loading) {
    setState(state, 'loading', 'جارٍ قراءة فحوص جدار الحماية…');
    return;
  }
  if (view.error) {
    setState(state, 'error', view.error);
    if (!view.stale || !view.events.length) return;
  }
  if (!view.events.length) {
    setState(state, 'empty', 'لا توجد أحداث مسجّلة بعد. افحص محتوى اصطناعيًا لتسجيل أول حدث.');
    return;
  }
  const rows = filterEvents(view.events, view.filter, view.query);
  if (!rows.length) {
    if (!view.stale) setState(state, 'empty', 'لا توجد أحداث مطابقة للمرشّح أو البحث المحلي.');
    return;
  }
  if (!view.stale) setState(state, 'ready', `يُعرض ${rows.length} حدثًا من أصل ${view.events.length} في نافذة القراءة الحالية.`);

  const fragment = document.createDocumentFragment();
  for (const event of rows) {
    const meta = ACTION_META[event.action];
    const item = node('li', 'fwi-queue-row history-row');
    const main = node('div', 'fwi-queue-row__main');

    const button = node('button', 'fwi-queue-select');
    button.type = 'button';
    button.dataset.fwiSelect = event.id;
    button.setAttribute('aria-pressed', String(view.selectedId === event.id));

    const top = node('span', 'fwi-queue-row__top');
    top.append(badge(`${meta.label} · ${event.action}`, meta.tone));
    const id = node('code', 'fwi-mono fwi-queue-row__id', shortHash(event.checkId ?? event.id, 10));
    id.dir = 'ltr';
    top.append(id, node('time', 'fwi-mono fwi-queue-row__time', formatTime(event.at)));

    const rule = node('span', 'fwi-mono fwi-queue-row__rule', `${event.ruleId}${event.ruleVersion ? ` · v${event.ruleVersion}` : ''}`);
    rule.dir = 'ltr';

    const reason = node('span', 'fwi-queue-row__reason', event.reason);

    const metaRow = node('span', 'fwi-queue-row__meta');
    const bits: string[] = [];
    if (event.findings.length) bits.push(`${event.findings.length} نتيجة`);
    bits.push(event.evidenceHash ? 'موثّق في سجل الأدلة' : 'بلا صف سجل');
    const label = scenarioLabel(event.scenario);
    if (label) bits.push(label);
    metaRow.textContent = bits.join(' · ');

    button.append(top, rule, reason, metaRow);
    main.append(button);

    if (event.evidenceHash) {
      const link = node('a', 'fwi-row-link', 'عرض الدليل');
      link.href = '#ledger';
      link.dataset.fwiEvidence = event.evidenceHash;
      main.append(link);
    } else {
      main.append(node('span', 'fwi-row-link fwi-row-link--muted', 'بلا دليل مسجّل'));
    }

    item.append(main);
    fragment.append(item);
  }
  list.append(fragment);
  restoreView();
}
