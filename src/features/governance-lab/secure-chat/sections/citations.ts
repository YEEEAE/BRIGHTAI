// R12.8.2-G-D04 — verified citation chips.
// Only server-resolved citations reach this module; a reference without a
// source projection renders as a non-interactive restricted chip.
import { badge, citationTone, clear, node } from '../dom';
import { citationStatusLabel } from '../model';
import type { Citation } from '../types';

export function citationChip(citation: Citation, messageId: string, active: boolean): HTMLElement {
  if (citation.status === 'RESTRICTED' || !citation.source) {
    const restricted = node('span', 'sc-cite sc-cite--restricted');
    restricted.append(
      node('span', 'sc-cite__index', `[${citation.index}]`),
      node('span', 'sc-cite__label', 'مصدر غير متاح للعرض'),
    );
    restricted.title = `المرجع ${citation.id} غير متوفر بيانات مصدر مصرّح بها في هذه الاستجابة.`;
    return restricted;
  }
  const chip = node('button', 'sc-cite' + (active ? ' is-active' : ''));
  chip.type = 'button';
  chip.dataset.citeId = citation.id;
  chip.dataset.citeMessage = messageId;
  chip.setAttribute('aria-pressed', String(active));
  chip.setAttribute('aria-label', `المصدر ${citation.index}: ${citation.title} — ${citationStatusLabel(citation.status)}`);
  chip.append(
    node('span', 'sc-cite__index', `[${citation.index}]`),
    node('span', 'sc-cite__label', citation.title),
  );
  return chip;
}

export type CitationStripView = {
  messageId: string;
  activeSourceId: string | null;
  activeMessageId: string | null;
};

export function renderCitationStrip(host: HTMLElement, citations: Citation[], view: CitationStripView): void {
  clear(host);
  if (!citations.length) {
    host.append(node('p', 'sc-cites__empty', 'لا توجد مصادر موثقة لهذه الإجابة.'));
    return;
  }
  const head = node('div', 'sc-cites__head');
  head.append(node('span', 'sc-cites__title', 'المصادر الموثقة'));
  const verifiedCount = citations.filter(citation => citation.status === 'VERIFIED').length;
  head.append(badge(`${verifiedCount} متحقق من ${citations.length}`, verifiedCount === citations.length ? 'success' : 'warning'));
  host.append(head);

  const list = node('div', 'sc-cites__list');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'مراجع الإجابة');
  for (const citation of citations) {
    const active = citation.id === view.activeSourceId && view.messageId === view.activeMessageId;
    list.append(citationChip(citation, view.messageId, active));
  }
  host.append(list);
  host.append(node('p', 'sc-cites__note', 'صحة المصدر لا تثبت وحدها دعم كل ادعاء؛ افتح المصدر لمراجعة المقتطف المرجعي والحدود المعلنة.'));
}

export function citationStatusBadge(citation: Citation | null): HTMLElement {
  return badge(citation ? citationStatusLabel(citation.status) : 'لم يُحدَّد مصدر', citation ? citationTone(citation.status) : 'neutral');
}
