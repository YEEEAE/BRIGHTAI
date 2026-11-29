import { createHmac, timingSafeEqual } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';

export function contextReceipt(scope, history, { key = process.env.AIGAS_SC_CONTEXT_KEY, now = Date.now(), receipt } = {}) {
  if (!scope.sessionId || typeof key !== 'string' || Buffer.byteLength(key) < 32) return null;
  const expires = receipt ? Number(receipt.split('.')[0]) : now + 15 * 60_000;
  if (!Number.isSafeInteger(expires) || expires <= now || expires > now + 15 * 60_000) return null;
  const turns = history.map(({ role, content }) => [role, content]);
  const mac = createHmac('sha256', key).update(JSON.stringify([
    'secure-chat-context-v1', scope.tenantId, scope.userId, scope.sessionId, expires, turns,
  ])).digest('hex');
  return `${expires}.${mac}`;
}

export function requireOwnedContext(scope, history, receipt, options = {}) {
  if (!history.length) return;
  const expected = typeof receipt === 'string' && /^\d{13}\.[a-f0-9]{64}$/.test(receipt)
    ? contextReceipt(scope, history, { ...options, receipt }) : null;
  if (!expected || !timingSafeEqual(Buffer.from(receipt), Buffer.from(expected))) {
    throw new KernelError(409, 'CHAT_CONTEXT_UNVERIFIED', 'تعذر التحقق من سياق الجلسة أو انتهت صلاحيته. ابدأ محادثة جديدة.');
  }
}

export function nextContext(history, submittedText, reply) {
  const turns = [...history, { role: 'user', content: submittedText }, { role: 'assistant', content: reply }];
  while (turns.length > 12 || (turns.length > 2 &&
    turns.reduce((sum, item) => sum + Array.from(item.content).length, 0) > 18000)) turns.splice(0, 2);
  return turns;
}
