import { createHash, randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { localCompletion, localEnabled, localModel, localStructured, localTrialStructured } from '../secure-chat/ollama.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function resolveLocalIntelligenceModel() {
  return localEnabled() ? localModel : null;
}

// Callers authorize and minimize context before inference. The Ollama transport
// enforces the processing policy for the selected transport, egress and deadlines.
export async function runLocalAdvisory({ tenantId, product, operation, promptVersion, model, messages, signal, validate, schema }) {
  const inferenceId = randomUUID();
  const cancellation = signal ?? new AbortController().signal;
  const structured = product === 'secure-chat' && operation === 'trial-completion'
    ? localTrialStructured : localStructured;
  const result = schema
    ? await structured(model, messages, cancellation, schema)
    : await localCompletion(model, messages, cancellation);
  if (result.receipt.servedModel !== model.id) {
    throw new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر التحقق من هوية النموذج المحلي.');
  }
  const value = validate(schema ? result.value : result.reply);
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
