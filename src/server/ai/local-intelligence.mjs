import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { localCompletion, localEnabled, localModel, localStructured } from '../secure-chat/ollama.mjs';
import { assertLocalSyntheticProcessing } from '../governance/local-synthetic-policy.mjs';
import { assertNoAuthorityFields } from './output-contract.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

const operationContract = (promptVersion, schema, processingPolicy = 'LOCAL_SYNTHETIC_INFERENCE') =>
  Object.freeze({ promptVersion, schema, processingPolicy, model: localModel.id });

export const localIntelligenceOperations = Object.freeze({
  'firewall/trial-explanation': operationContract('trial-firewall-advisory-v1', z.strictObject({
  explanation: z.string().trim().min(1).max(700),
  recommendation: z.string().trim().min(1).max(500),
})),
  'risk-engine/trial-explanation': operationContract('trial-risk-advisory-v1', z.strictObject({
  explanation: z.string().trim().min(2).max(450),
  controls: z.string().trim().min(2).max(450),
  treatment: z.string().trim().min(2).max(450),
})),
  'human-gate/trial-advisory': operationContract('trial-human-gate-advisory-v1', z.strictObject({
  recommendation: z.string().trim().min(2).max(500),
  considerations: z.string().trim().min(2).max(700),
})),
  'ledger/trial-explanation': operationContract('trial-ledger-explanation-v1', z.strictObject({ explanation: z.string().trim().min(1).max(700) })),
  'secure-chat/trial-completion': operationContract('trial-live-chat-v2', z.strictObject({
  reply: z.string().trim().min(1).max(1200),
  blocks: z.array(z.unknown()).max(8).optional(),
})),
  'kernel/workflow-summary': operationContract('workflow-summary-v1', z.strictObject({
    summary: z.string().trim().min(2).max(900),
  }), 'PROCESSING_ENVELOPE'),
  'risk-engine/assist': operationContract('risk-assist-v1', null, 'PROCESSING_ENVELOPE'),
});

export function resolveLocalIntelligenceModel() {
  return localEnabled() ? localModel : null;
}

// Callers authorize and minimize context before inference. The Ollama transport
// enforces the processing policy for the selected transport, egress and deadlines.
export async function runLocalAdvisory({ tenantId, product, operation, model, messages, signal, validate, contextScope, contextReceipt, scenario }) {
  const contract = localIntelligenceOperations[product + '/' + operation];
  if (!contract || model !== localModel || typeof tenantId !== 'string' || !tenantId ||
      typeof validate !== 'function' || (contextScope && contextScope.tenantId !== tenantId)) {
    throw new KernelError(403, 'LOCAL_INFERENCE_NOT_AUTHORIZED', 'عملية الاستدلال المحلي غير مصرح بها.');
  }
  const { schema, promptVersion, processingPolicy } = contract;
  const inferenceId = randomUUID();
  const cancellation = signal ?? new AbortController().signal;
  // The trusted policy is invoked at the transport gate before any payload is built.
  // Non-trial operations remain on the general, independently closed envelope.
  let provenance;
  const processingGuard = processingPolicy === 'LOCAL_SYNTHETIC_INFERENCE'
    ? () => {
      const decision = assertLocalSyntheticProcessing({ product, operation, model, messages, contextScope, contextReceipt, scenario });
      provenance = decision.provenance;
      return decision;
    }
    : undefined;
  const result = schema
    ? await localStructured(model, messages, cancellation, schema, undefined, processingGuard)
    : await localCompletion(model, messages, cancellation);
  if (result.receipt.servedModel !== model.id) {
    throw new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر التحقق من هوية النموذج المحلي.');
  }
  if (schema) assertNoAuthorityFields(result.value);
  const value = validate(schema ? result.value : result.reply);
  cancellation.throwIfAborted();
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
      ...(provenance ? { synthetic: provenance } : {}),
    }),
  };
}
