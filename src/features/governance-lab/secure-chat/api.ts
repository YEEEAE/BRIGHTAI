// R12.8.2-G-D04 — Secure Chat API adapter.
// Maps one UI action to the existing governed trial-workspace endpoint. No
// route, provider or fallback is introduced here.
import type { ChatPhase, ChatResult, Turn } from './types';

export type ChatRequestBody = {
  text: string;
  mode: 'live';
  phase: ChatPhase;
  operation_id: string;
  conversation_id: string;
  assessment_id: string;
  history?: Turn[];
  context_receipt?: string;
  synthetic?: { scenario_id: string; parameters: { topic: string; detail: string } };
};

export type ChatSender = <T>(path: string, body: object, signal?: AbortSignal) => Promise<T>;

export function createChatApi(post: ChatSender) {
  return {
    send(body: ChatRequestBody, signal?: AbortSignal): Promise<ChatResult> {
      return post<ChatResult>('secure-chat', body, signal);
    },
  };
}
