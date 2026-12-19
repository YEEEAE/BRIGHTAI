// R12.8.2-G-D04 — ephemeral conversation store.
//
// The trial runtime has no server-side conversation persistence: a conversation
// exists only as a bounded in-memory session (authored context receipt keeps
// continuity server-side). This store therefore never writes to localStorage or
// sessionStorage, and never mixes tenants — the controller resets it on access
// change or sign-out.
import type { Conversation } from '../types';

export const MAX_CONVERSATIONS = 12;
export const MAX_RETAINED_TURNS = 24;

export function createConversationStore() {
  const conversations: Conversation[] = [];
  let currentId: string | null = null;

  const current = () => conversations.find(conversation => conversation.id === currentId) ?? null;

  return {
    list: () => conversations,
    current,
    currentId: () => currentId,
    isFull: () => conversations.length >= MAX_CONVERSATIONS,
    create(draft: string): Conversation | null {
      if (conversations.length >= MAX_CONVERSATIONS) return null;
      const stamp = Date.now();
      const conversation: Conversation = {
        id: crypto.randomUUID(),
        title: 'محادثة جديدة',
        draft,
        turns: [],
        history: [],
        createdAt: stamp,
        updatedAt: stamp,
      };
      conversations.push(conversation);
      currentId = conversation.id;
      return conversation;
    },
    select(id: string): Conversation | null {
      const found = conversations.find(conversation => conversation.id === id);
      if (!found) return null;
      currentId = found.id;
      return found;
    },
    touch(conversation: Conversation): void {
      conversation.updatedAt = Date.now();
    },
    reset(): void {
      conversations.length = 0;
      currentId = null;
    },
  };
}
