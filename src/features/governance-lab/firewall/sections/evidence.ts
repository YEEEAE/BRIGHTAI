import { captureResourceView } from '../../shared/interaction';
// R12.8.2-G-D03 — verified evidence inspector.
// Ledger rows are shown as recorded references; chain integrity is reported
// only from the server's explicit verification result.
import { badge, clear, node, setState } from '../dom';
import { describeLedgerEvent, formatTime, shortHash, sourceProduct, type InvestigationEvent } from '../model';
import { ledgerEventLink } from '../../shared/contextual-navigation';
import type { LedgerEntry, LedgerVerify } from '../types';

export type ChainState = {
  state: 'idle' | 'loading' | 'done' | 'error';
  result?: LedgerVerify;
  message?: string;
};

export type EvidenceView = {
  event: InvestigationEvent | null;
  records: LedgerEntry[];
  loading: boolean;
  error: string | null;
  stale?: boolean;
  restoredEvidenceIds?: string[];
  chain: ChainState;
};

function chainLine(chain: ChainState): { state: string; text: string } {
  if (chain.state === 'loading') return { state: 'loading', text: 'جارٍ التحقق من سلسلة الأدلة عبر الخادم…' };
  if (chain.state === 'error') return { state: 'error', text: chain.message ?? 'تعذّر طلب التحقق من السلسلة.' };
  if (chain.state === 'done' && chain.result) {
    const result = chain.result;
    if (result.state === 'VERIFIED') {
      return { state: 'success', text: `السلسلة متحققة من الخادم (${result.checked ?? 0} حدثًا).` };
    }
    if (result.state === 'BLOCKED') {
      return { state: 'danger', text: `السلسلة غير سليمة عند التسلسل ${result.index ?? '—'}. ${result.reason ?? ''}`.trim() };
    }
    return { state: 'warning', text: `تعذّر التحقق من السلسلة: ${result.reason ?? 'سبب غير مفصل من الخادم.'}` };
  }
  return { state: 'idle', text: 'لم يُطلب التحقق من السلسلة في هذه الجلسة. وجود البصمة لا يعني سلامة السلسلة.' };
}

export function renderEvidence(root: HTMLElement, view: EvidenceView): void {
  const list = root.querySelector<HTMLOListElement>('[data-fwi-evidence-list]');
  const state = root.querySelector<HTMLElement>('[data-fwi-evidence-state]');
  const chain = root.querySelector<HTMLElement>('[data-fwi-chain-state]');
  const verify = root.querySelector<HTMLButtonElement>('[data-fwi-verify]');
  if (!list) return;

  const selectedId = view.event?.id ?? '';
  const restoreView = captureResourceView(list, 'data-evidence-id');
  const openRows = new Set(list.dataset.selectedId === selectedId
    ? Array.from(list.querySelectorAll<HTMLButtonElement>('button[aria-expanded="true"]'), button => button.dataset.evidenceId)
    : []);
  for (const id of view.restoredEvidenceIds ?? []) openRows.add(id);
  list.dataset.selectedId = selectedId;
  clear(list);
  const line = chainLine(view.chain);
  setState(chain, line.state, line.text);
  if (chain) chain.dataset.tone = line.state;
  if (verify) {
    verify.disabled = view.chain.state === 'loading';
    verify.textContent = view.chain.state === 'loading' ? 'جارٍ التحقق…' : 'التحقق من سلسلة الأدلة';
  }

  if (view.loading) {
    setState(state, 'loading', 'جارٍ قراءة أحداث السجل المرتبطة…');
    return;
  }
  if (view.error) {
    setState(state, 'error', view.error);
    if (!view.stale || !view.records.length) return;
  }
  if (!view.event) {
    setState(state, 'empty', 'اختر حدثًا لعرض الأحداث المرتبطة من سجل الأدلة.');
    return;
  }
  if (!view.records.length) {
    setState(state, 'empty', 'لا توجد أحداث سجل مرتبطة بهذا الحدث ضمن النطاق المصرّح به.');
    return;
  }
  if (!view.stale) setState(state, 'ready', `${view.records.length} حدث سجل مرتبط بالحدث المحدد.`);

  view.records.forEach((entry, index) => {
    const source = sourceProduct(entry.event_type);
    const detailId = `fwi-evidence-detail-${index}`;
    const item = node('li', 'fwi-evidence-item');

    const toggle = node('button', 'fwi-evidence-toggle');
    toggle.type = 'button';
    toggle.dataset.fwiEvidenceToggle = String(index);
    toggle.dataset.evidenceId = entry.id ?? entry.hash;
    const expanded = openRows.has(toggle.dataset.evidenceId);
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-controls', detailId);
    const tone = source === 'AI Firewall' ? 'info' : source === 'Risk Engine' ? 'warning' : source === 'Human Gate' ? 'accent' : 'restricted';
    toggle.append(
      badge(source, tone),
      node('span', 'fwi-evidence-item__title', describeLedgerEvent(entry.event_type)),
      node('code', 'fwi-mono fwi-evidence-item__hash', shortHash(entry.hash, 12)),
      node('time', 'fwi-mono fwi-evidence-item__time', formatTime(entry.created_at)),
    );

    const detail = node('div', 'fwi-evidence-detail');
    detail.id = detailId;
    detail.hidden = !expanded;

    const dl = node('dl', 'fwi-facts fwi-facts--compact');
    const rows: Array<[string, string, boolean?]> = [
      ['نوع الحدث', entry.event_type, true],
      ['التسلسل', entry.sequence_no != null ? `#${entry.sequence_no}` : 'غير متاح'],
      ['المصدر', source],
      ['معرّف الحدث', String(entry.id ?? 'غير متاح'), Boolean(entry.id)],
      ['البصمة الكاملة', entry.hash, true],
      ['حالة التحقق', view.chain.state === 'done' && view.chain.result?.state === 'VERIFIED'
        ? 'مغطى بتحقق السلسلة العام أعلاه'
        : 'لم يُتحقق من السلسلة في هذه الجلسة'],
    ];
    for (const [label, value, mono] of rows) {
      const row = node('div');
      row.append(node('dt', '', label));
      const dd = node('dd', mono ? 'fwi-mono' : '', value);
      if (mono) dd.dir = 'ltr';
      row.append(dd);
      dl.append(row);
    }
    detail.append(dl);

    const href = ledgerEventLink(entry.id ?? entry.hash);
    if (href) {
      const link = node('a', 'fwi-evidence-open', 'فتح الدليل في سجل الأدلة');
      link.href = href;
      detail.append(link);
    }

    item.append(toggle, detail);
    list.append(item);
  });
  restoreView();
}
