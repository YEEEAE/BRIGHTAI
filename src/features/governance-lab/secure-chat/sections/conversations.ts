// R12.8.2-G-D04 — Region A conversation list.
// Renders only conversations loaded in this session; a local filter narrows
// them by title or message text. No persistence or server sync is implied.
import { badge, clear, node } from '../dom';
import { conversationStatus, conversationTitle, timeLabel } from '../model';
import type { Conversation } from '../types';

export type ConversationListView = {
  conversations: Conversation[];
  currentId: string | null;
  query: string;
  disabled: boolean;
};

export function renderConversationList(host: HTMLElement, view: ConversationListView): void {
  clear(host);
  const query = view.query.trim().toLocaleLowerCase('ar');
  const hits = view.conversations.filter(conversation => {
    if (!query) return true;
    if (conversationTitle(conversation).toLocaleLowerCase('ar').includes(query)) return true;
    return conversation.turns.some(({ turn }) => turn.content.toLocaleLowerCase('ar').includes(query));
  });

  if (!hits.length) {
    host.append(node('p', 'sc-sidebar__empty', view.conversations.length ? 'لا توجد محادثات مطابقة' : 'لا توجد محادثات بعد. ابدأ محادثة جديدة.'));
    return;
  }

  for (const conversation of hits) {
    const active = conversation.id === view.currentId;
    const item = node('button', 'sc-conv' + (active ? ' is-active' : ''));
    item.type = 'button';
    item.dataset.convId = conversation.id;
    if (active) item.setAttribute('aria-current', 'true');
    item.disabled = view.disabled;

    const top = node('span', 'sc-conv__top');
    top.append(node('span', 'sc-conv__title', conversationTitle(conversation)));
    const status = conversationStatus(conversation);
    const statusBadge = badge(status.label, status.tone);
    statusBadge.classList.add('sc-conv__badge');
    top.append(statusBadge);

    const meta = node('span', 'sc-conv__meta');
    meta.dir = 'auto';
    const count = conversation.turns.length;
    const updated = timeLabel(conversation.updatedAt);
    meta.textContent = count ? `${count} رسالة${updated ? ` · آخر تحديث ${updated}` : ''}` : 'لم تبدأ بعد';

    item.append(top, meta);
    host.append(item);
  }
}
