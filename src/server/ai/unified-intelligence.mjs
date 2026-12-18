// R12.6.1 — Unified intelligence gateway.
//
// One provider-agnostic entry point for every AI operation in the five products.
// Products never choose a provider, never hold a credential and never call a
// transport directly. This module resolves the enrolled model, selects exactly
// one policy guard, and delegates to the adapter boundary:
//
//   product service → runIntelligenceAdvisory
//                        ├─ resolveIntelligenceModel  (AIGAS_SC_PROVIDER, fail-closed)
//                        ├─ guard: local synthetic   (loopback Ollama)
//                        │        or remote synthetic (external Groq, four layers)
//                        └─ adapter → gateway → provider
//
// There is no silent fallback: if the selected provider is not ready the call is
// refused, and the deterministic products keep working without it.

import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { localModel } from '../secure-chat/ollama.mjs';
import { complete, completeStructured, providerState } from '../secure-chat/adapter.mjs';
import { modelApprovalState } from '../secure-chat/models.mjs';
import { localIntelligenceOperations } from './local-intelligence.mjs';
import { assertNoAuthorityFields } from './output-contract.mjs';
import { loadGroqRuntimeModel, approvedModelsFor, providerSelection } from './provider-config.mjs';
import { assertRequestTokenBudget, composeInstructionSystem, promptRegistry } from './prompt-registry.mjs';
import { assertRemoteSyntheticProcessing } from '../governance/remote-synthetic-policy.mjs';
import { getKnowledgeSource, sourceIsVerified } from './knowledge-registry.mjs';
import { assertClaimSupport } from './governed-retrieval.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// The operation contract is provider-agnostic: the same prompt version and the
// same server-owned schema bound every provider, so a provider change cannot
// change the output shape a product validates.
export const intelligenceOperations = localIntelligenceOperations;

const STRUCTURED_INSTRUCTION = 'Return only one JSON object that matches this JSON Schema. No prose, no code fences: ';

function structuredWire(messages, schema) {
  let jsonSchema;
  try {
    jsonSchema = z.toJSONSchema(schema, { target: 'draft-7', unrepresentable: 'throw' });
  } catch {
    throw new KernelError(422, 'INVALID_STRUCTURED_REQUEST', 'عقد المخرجات المنظمة غير صالح.');
  }
  delete jsonSchema.$schema;
  if (jsonSchema?.type !== 'object') throw new KernelError(422, 'INVALID_STRUCTURED_REQUEST', 'عقد المخرجات المنظمة غير صالح.');
  const instruction = STRUCTURED_INSTRUCTION + JSON.stringify(jsonSchema);
  return [{ role: 'system', content: instruction }, ...messages];
}

// Provider selection is server-owned. R12.7 directive: Groq is the only active
// provider, and GROQ_MODEL selects the single model used by every product.
// Ollama is kept as dormant code for a future self-hosted deployment and is
// never returned here. Anything unknown resolves to null and fails closed.
export async function resolveIntelligenceModel({ env = process.env, now = Date.now(), fetchImpl, refresh = false } = {}) {
  const selection = providerSelection({ env });
  if (!selection.valid) {
    throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'إعداد المزوّد غير متوافق مع وضع Groq الحصري؛ لم يُرسل المحتوى.');
  }
  const { model, error } = await loadGroqRuntimeModel({ env, now, fetchImpl, refresh });
  if (!model) {
    if (error === 'PUBLIC_PROVIDER_SECRET_FORBIDDEN') {
      throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'مفتاح مزوّد Groq القانوني GROQ_API_KEY غير مهيأ على الخادم؛ لم يُرسل المحتوى.');
    }
    if (error === 'PROVIDER_SECRET_LEGACY_ONLY') {
      throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'مفتاح Groq القانوني GROQ_API_KEY غير مهيأ؛ المفتاح القديم AIGAS_SC_GROQ_API_KEY لا يُستخدم كبديل نشط. لم يُرسل المحتوى.');
    }
    if (error === 'PROVIDER_SECRET_UNAVAILABLE') {
      throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'مفتاح مزوّد Groq غير مهيأ على الخادم؛ لم يُرسل المحتوى.');
    }
    if (error === 'GROQ_MODEL_NOT_CONFIGURED' || error === 'GROQ_MODEL_INVALID') {
      throw new KernelError(503, 'NO_APPROVED_MODEL', 'إعداد GROQ_MODEL مفقود أو غير صالح؛ لم يُرسل المحتوى.');
    }
    throw new KernelError(503, 'NO_APPROVED_MODEL', 'النموذج المحدد في GROQ_MODEL غير متاح أو غير متوافق لدى المزوّد؛ لم يُرسل المحتوى.');
  }
  const timestamp = typeof now === 'function' ? now() : Number.isFinite(Number(now)) ? Number(now) : Date.now();
  if (modelApprovalState(model, timestamp) !== 'APPROVED') {
    throw new KernelError(503, 'NO_APPROVED_MODEL', 'لا يوجد نموذج معتمد ومهيأ لهذا الطلب؛ لم يُرسل المحتوى.');
  }
  return model;
}

export function intelligenceProviderState(model) {
  return providerState(model);
}

const SAFE_META_KEYS = new Set([
  'contextDigest', 'knowledgeDigest', 'contextTokens', 'knowledgeSourceIds',
  'retrievalDurationMs', 'toolCallCount', 'cacheStatus', 'observationClass',
]);
const KNOWLEDGE_ID = /^[A-Z0-9][A-Z0-9.-]{2,80}$/;

// Validates model-provided knowledge citations against the server-authorised
// source set for this request. A fabricated identifier is refused, never
// silently dropped, so the output contract can never contain invented sources.
function assertKnowledgeCitations(value, allowed) {
  if (!value || typeof value !== 'object' || value.knowledge_references === undefined) return;
  const references = value.knowledge_references;
  if (!Array.isArray(references) || references.length > 10) {
    throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مراجع المعرفة من النموذج غير صالحة.');
  }
  const allowedSet = allowed instanceof Set ? allowed : new Set(Array.isArray(allowed) ? allowed : []);
  for (const reference of references) {
    if (typeof reference !== 'string' || !KNOWLEDGE_ID.test(reference.trim()) || !allowedSet.has(reference.trim())) {
      throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'احتوى المخرج على مرجع معرفة غير مصرح به أو غير مثبت.');
    }
    const source = getKnowledgeSource(reference.trim());
    if (!source || !sourceIsVerified(source)) {
      throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'احتوى المخرج على مرجع معرفة غير متحقق الصلاحية.');
    }
  }
  const collectText = input => {
    if (typeof input === 'string') return input;
    if (Array.isArray(input)) return input.map(collectText).join(' ');
    if (input && typeof input === 'object') return Object.values(input).map(collectText).join(' ');
    return '';
  };
  assertClaimSupport({ text: collectText(value), references: [...new Set(references.map(reference => reference.trim()))] });
}

function safeRequestMeta(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    if (!SAFE_META_KEYS.has(key)) continue;
    if (['contextTokens', 'retrievalDurationMs', 'toolCallCount'].includes(key)) {
      if (Number.isSafeInteger(value) && value >= 0) out[key] = value;
    } else if (key === 'knowledgeSourceIds') {
      if (Array.isArray(value)) out[key] = Object.freeze(value.filter(item => typeof item === 'string' && KNOWLEDGE_ID.test(item)).slice(0, 20));
    } else if (typeof value === 'string' && value.length <= 160) {
      out[key] = value;
    }
  }
  return out;
}

async function groqAdvisory({ tenantId, product, operation, model, messages, signal, validate, contextScope, contextReceipt, scenario, processingGuard, now, instructionContext, allowedKnowledgeReferences, requestMeta }) {
  const contract = intelligenceOperations[product + '/' + operation];
  const inferenceId = randomUUID();
  const cancellation = signal ?? new AbortController().signal;
  // `now` may be injected as a clock function or a timestamp; the production
  // processing guard needs a numeric timestamp, not the clock reference.
  const clock = typeof now === 'function' ? now : () => now;
  const startedAt = clock();
  let provenance;
  // The production guard is never injected. A test may inject one to prove the
  // transport, and the receipt then records that provenance so an audit can tell
  // the difference between an approved decision and a transport fixture.
  const guard = typeof processingGuard === 'function'
    ? processingGuard
    : () => {
      const decision = assertRemoteSyntheticProcessing({ product, operation, model, messages, scenario, contextScope, contextReceipt, now: clock() });
      provenance = decision.provenance;
      return decision;
    };
  const wire = contract.schema ? structuredWire(messages, contract.schema) : messages;
  // R12.7: the first system message must be the server instruction library
  // rendering for this exact operation. A caller cannot swap in arbitrary
  // system instructions; missing/divergent instructions fail closed. When a
  // context policy is supplied, the composed contextual system is mandatory.
  const instruction = composeInstructionSystem({
    product, operation,
    ...(instructionContext !== undefined ? { context: instructionContext } : {}),
  });
  if (messages?.[0]?.role !== 'system' || typeof messages[0].content !== 'string'
      || !messages[0].content.startsWith(instruction.system)) {
    throw new KernelError(422, 'PROMPT_PROVENANCE_MISMATCH', 'تعليمات العملية لا تطابق مكتبة التعليمات الخادمية.');
  }
  // Full request budget: composed instructions + schema framing + user message
  // + reserved output tokens must fit the enrolled model request limit.
  const budget = assertRequestTokenBudget({
    product, operation, messages: wire,
    maxOutputTokens: model.maxOutputTokens, modelMaxRequestTokens: model.maxRequestTokens,
  });
  let last;
  // One corrective retry covers JSON drift without widening the contract: the
  // schema is re-validated on both attempts and a second failure is terminal.
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    cancellation.throwIfAborted();
    const result = await completeStructured(model, wire, cancellation, contract.schema, undefined, guard, { tenantId, product, operation, inferenceId });
    last = { result, attempt };
    const parsed = contract.schema.safeParse(result.value);
    if (parsed.success) {
      // The provider value is untrusted until the authority guard, the
      // knowledge-citation guard and the product validator all accept it; a
      // model can never set server fields or invent a source identifier.
      const allowedKnowledge = allowedKnowledgeReferences
        ?? (Array.isArray(scenario?.knowledgeSourceIds) ? scenario.knowledgeSourceIds : []);
      assertNoAuthorityFields(parsed.data);
      assertKnowledgeCitations(parsed.data, allowedKnowledge);
      const value = validate(parsed.data);
      cancellation.throwIfAborted();
      return {
        value,
        receipt: Object.freeze({
          provider: model.provider,
          protocol: model.protocol,
          requestedModel: model.id,
          servedModel: result.receipt.servedModel,
          latencyMs: Math.max(0, clock() - startedAt),
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          totalTokens: result.usage.totalTokens,
          attempts: attempt,
          inferenceId,
          tenantId,
          product,
          operation,
          promptVersion: contract.promptVersion,
          promptId: instruction.promptId,
          promptLibraryVersion: instruction.version,
          promptDigest: instruction.digest,
          systemDigest: digest([messages[0]]),
          ...(instruction.contextPolicyDigest ? { contextPolicyDigest: instruction.contextPolicyDigest } : {}),
          requestBudget: { inputTokens: budget.inputTokens, maxOutputTokens: budget.maxOutputTokens, total: budget.total, limit: budget.limit },
          inputDigest: digest(messages),
          outputDigest: digest(value),
          validation: 'PASSED',
          decisionEffect: 'NONE',
          observation: Object.freeze({ contract: 'aigas-intelligence-observation-v1', ...safeRequestMeta(requestMeta) }),
          ...(provenance ? { synthetic: provenance } : {}),
          ...(processingGuard ? { guardInjected: true } : {}),
        }),
      };
    }
    if (attempt === 2) {
      throw new KernelError(422, 'INVALID_STRUCTURED_OUTPUT', 'لم يعد النموذج مخرجات مطابقة للمخطط.');
    }
  }
  throw new KernelError(422, 'INVALID_STRUCTURED_OUTPUT', last ? 'لم يعد النموذج مخرجات مطابقة للمخطط.' : 'تعذر إكمال الاستدلال.');
}

// Single entry point. Local requests keep the loopback policy and the existing
// transport; remote requests take the governed path above. The provider is never
// substituted after a failure.
export async function runIntelligenceAdvisory({
  tenantId, product, operation, model, messages, signal, validate, contextScope, contextReceipt, scenario, processingGuard, now = Date.now,
  instructionContext, allowedKnowledgeReferences, requestMeta,
}) {
  const contract = intelligenceOperations[product + '/' + operation];
  if (!contract || typeof tenantId !== 'string' || !tenantId || typeof validate !== 'function' ||
      (contextScope && contextScope.tenantId !== tenantId)) {
    throw new KernelError(403, 'LOCAL_INFERENCE_NOT_AUTHORIZED', 'عملية الاستدلال غير مصرح بها.');
  }
  if (model === localModel) {
    throw new KernelError(403, 'LOCAL_INFERENCE_NOT_AUTHORIZED', 'مزوّد Ollama غير مفعّل في R12.7؛ جميع الاستدلالات تمر عبر Groq.');
  }
  if (model && model.provider === 'groq' && approvedModelsFor().includes(model)) {
    const at = now();
    if (modelApprovalState(model, at) !== 'APPROVED') {
      throw new KernelError(503, 'NO_APPROVED_MODEL', 'لا يوجد نموذج معتمد ومهيأ لهذا الطلب؛ لم يُرسل المحتوى.');
    }
    // Operations without a server-owned schema are not synthetic scenarios.
    // They stay on the customer-payload envelope, which the remote synthetic
    // approval never widens, so the transport refuses before framing.
    if (!contract.schema) {
      const inferenceId = randomUUID();
      const cancellation = signal ?? new AbortController().signal;
      const startedAt = now();
      const result = await complete(model, messages, cancellation);
      if (typeof result.reply === 'string') {
        const text = result.reply.trim();
        if (text.startsWith('{')) {
          try { assertNoAuthorityFields(JSON.parse(text)); } catch (error) {
            if (error?.code === 'MODEL_AUTHORITY_FIELD_FORBIDDEN') throw error;
          }
        }
      }
      const value = validate(result.reply);
      cancellation.throwIfAborted();
      return {
        value,
        receipt: Object.freeze({
          provider: model.provider, protocol: model.protocol, requestedModel: model.id,
          servedModel: result.receipt.servedModel, latencyMs: Math.max(0, now() - startedAt),
          inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens,
          totalTokens: result.usage.totalTokens, attempts: 1, inferenceId, tenantId, product, operation,
          promptVersion: contract.promptVersion, inputDigest: digest(messages), outputDigest: digest(value),
          validation: 'PASSED', decisionEffect: 'NONE',
        }),
      };
    }
    return groqAdvisory({ tenantId, product, operation, model, messages, signal, validate, contextScope, contextReceipt, scenario, processingGuard, now, instructionContext, allowedKnowledgeReferences, requestMeta });
  }
  throw new KernelError(403, 'LOCAL_INFERENCE_NOT_AUTHORIZED', 'عملية الاستدلال غير مصرح بها.');
}
