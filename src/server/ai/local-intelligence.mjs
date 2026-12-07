import { createHash, randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { localCompletion, localEnabled, localModel } from '../secure-chat/ollama.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function resolveLocalIntelligenceModel() {
  return localEnabled() ? localModel : null;
}

// Callers authorize and minimize context before inference. The Ollama transport
// independently enforces processing approval, egress, concurrency and deadlines.
export async function runLocalAdvisory({ tenantId, product, operation, promptVersion, model, messages, signal, validate }) {
  const inferenceId = randomUUID();
  const result = await localCompletion(model, messages, signal ?? new AbortController().signal);
  if (result.receipt.servedModel !== model.id) {
    throw new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر التحقق من هوية النموذج المحلي.');
  }
  const value = validate(result.reply);
  return {
    value,
    receipt: Object.freeze({
      ...result.receipt,
      inferenceId,
      tenantId,
      product,
      operation,
      promptVersion,
      inputDigest: digest(messages),
      outputDigest: digest(value),
      validation: 'PASSED',
      decisionEffect: 'NONE',
    }),
  };
}
