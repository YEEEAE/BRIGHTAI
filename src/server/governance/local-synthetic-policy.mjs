// Server-owned synthetic examples only. Free text and arbitrary classification
// metadata cannot establish provenance; requests are rendered from the
// Synthetic Scenario Registry and matched exactly. The registry bounds every
// option and parameter, so a caller can run many experiments without ever
// choosing the prompt text.
import { KernelError } from '../kernel/core.mjs';
import { requireOwnedContext } from '../secure-chat/context.mjs';
import { verifySyntheticMessages } from './synthetic-scenarios.mjs';

const denied = () => new KernelError(403, 'PROCESSING_ENVELOPE_NOT_APPROVED', 'لا توجد موافقة معالجة سارية لهذه المدخلات ضمن النطاق المحلي الاصطناعي.');

// This policy is deliberately narrower than the approval: it accepts only
// registry-rendered prompts, the approved model, loopback endpoint and window.
export function assertLocalSyntheticProcessing({
  product, operation, model, messages, scenario, contextScope, contextReceipt,
  now = Date.now(), env = process.env,
} = {}) {
  const timestamp = Number(now);
  if (!Number.isFinite(timestamp) || timestamp < Date.parse('2026-12-10T00:00:00+03:00') ||
      timestamp >= Date.parse('2027-12-10T00:00:00+03:00') ||
      (env.AIGAS_LOCAL_SYNTHETIC_REVOKED !== undefined && env.AIGAS_LOCAL_SYNTHETIC_REVOKED !== 'false') ||
      !['development', 'test'].includes(env.NODE_ENV) || env.AIGAS_SC_PROVIDER !== 'ollama' ||
      env.OLLAMA_MODEL !== 'qwen3.5:4b' || env.OLLAMA_BASE_URL !== 'http://127.0.0.1:11434/v1' ||
      model?.id !== 'qwen3.5:4b' || model?.provider !== 'ollama') throw denied();
  if (!scenario || typeof scenario.id !== 'string' || !scenario.parameters || typeof scenario.parameters !== 'object') throw denied();
  const request = verifySyntheticMessages({
    product, operation, scenarioId: scenario.id, parameters: scenario.parameters, messages,
  });
  if (messages.length > 2) {
    // Multi-turn authority comes from the signed chat context, not from the
    // caller's word that the assistant turns happened.
    if (!contextScope?.sessionId || !contextScope?.tenantId || !contextScope?.userId) throw denied();
    try { requireOwnedContext(contextScope, messages.slice(1, -1), contextReceipt); } catch { throw denied(); }
  }
  return Object.freeze({
    allowed: true, dataClass: 'LOCAL_SYNTHETIC_INFERENCE',
    operation: `${product}/${operation}`,
    provenance: request.provenance,
  });
}
