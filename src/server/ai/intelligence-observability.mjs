// R12.8.2-D — Safe intelligence observability metadata.
//
// Extends the existing receipt/ledger observation instead of creating a second
// monitoring platform. Only allowlisted safe metadata is captured: no raw
// prompts, retrieved document text, private conversation content, credentials
// or hidden reasoning are ever part of an observation record.

export const OBSERVABILITY_CONTRACT_VERSION = 'aigas-intelligence-observation-v1';

const SAFE_KEYS = Object.freeze([
  'product', 'operation', 'requestId', 'inferenceId', 'modelId', 'servedModel',
  'promptId', 'promptVersion', 'promptDigest', 'contextDigest', 'contextTokens',
  'knowledgeSourceIds', 'knowledgeSourceCount', 'knowledgeDigest', 'retrievalDurationMs',
  'toolCallCount', 'inferenceDurationMs', 'inputTokens', 'outputTokens',
  'validationResult', 'cacheStatus', 'usageAccountingStatus', 'errorCategory',
  'attempts', 'observationClass', 'receiptDigest',
]);

const PATTERN = Object.freeze({
  requestId: /^[0-9a-f-]{36}$/i,
  inferenceId: /^[0-9a-f-]{36}$/i,
  modelId: /^[a-z0-9][a-z0-9._/-]{1,120}$/i,
  servedModel: /^[a-z0-9][a-z0-9._/-]{1,120}$/i,
  promptId: /^[A-Z0-9_-]{3,160}$/,
  promptDigest: /^[0-9a-f]{64}$/,
  contextDigest: /^[0-9a-f]{64}$/,
  knowledgeDigest: /^[0-9a-f]{64}$/,
  receiptDigest: /^[0-9a-f]{64}$/,
  promptVersion: /^[a-zA-Z0-9_.:-]{1,64}$/,
  cacheStatus: /^(HIT|MISS|BYPASS|NOT_APPLICABLE)$/,
  validationResult: /^(PASSED|FAILED|SKIPPED)$/,
  usageAccountingStatus: /^(RESERVED|SETTLED|RELEASED|NOT_METERED|FAILED)$/,
  errorCategory: /^[A-Z_]{3,60}$/,
});

const NUMERIC_KEYS = new Set([
  'contextTokens', 'knowledgeSourceCount', 'retrievalDurationMs', 'toolCallCount',
  'inferenceDurationMs', 'inputTokens', 'outputTokens', 'attempts',
]);

const ERROR_CATEGORIES = Object.freeze([
  'AUTHORIZATION', 'PROCESSING_POLICY', 'PROVIDER_CONFIGURATION', 'PROVIDER_FAILURE',
  'OUTPUT_VALIDATION', 'EVIDENCE_CITATION', 'KNOWLEDGE_CITATION', 'CONTEXT_ASSEMBLY',
  'TOOL_POLICY', 'QUOTA', 'SESSION', 'CANCELLED', 'UNKNOWN',
]);

// Maps a refusal/error code to a coarse category. Raw messages are never
// copied into observation records because they may contain provider details.
export function errorCategoryFor(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (!code) return 'UNKNOWN';
  if (/PROCESSING_ENVELOPE|SYNTHETIC|PROVENANCE/.test(code)) return 'PROCESSING_POLICY';
  if (/TOOL_|POLICY_DENIED|POLICY_UNAVAILABLE/.test(code)) return 'TOOL_POLICY';
  if (/QUOTA/.test(code)) return 'QUOTA';
  if (/KNOWLEDGE_REFERENCE/.test(code)) return 'KNOWLEDGE_CITATION';
  if (/EVIDENCE_REFERENCE/.test(code)) return 'EVIDENCE_CITATION';
  if (/CONTEXT_|PROMPT_|INVALID_STRUCTURED|PROMPT_REQUEST_BUDGET/.test(code)) return 'OUTPUT_VALIDATION';
  if (/PROVIDER_NOT_CONFIGURED|NO_APPROVED_MODEL|GROQ_CONFIG|BUDGET_|GROQ_CONCURRENCY|GROQ_RATE|GROQ_CIRCUIT/.test(code)) return 'PROVIDER_CONFIGURATION';
  if (/PROVIDER_|INVALID_PROVIDER/.test(code)) return 'PROVIDER_FAILURE';
  if (/FORBIDDEN|UNAUTHORIZED|NOT_AUTHORIZED|WORKSPACE|CROSS_TENANT|TENANT/.test(code)) return 'AUTHORIZATION';
  if (/SESSION/.test(code)) return 'SESSION';
  if (/CANCELLED|ABORT/.test(code)) return 'CANCELLED';
  return 'UNKNOWN';
}

export function buildIntelligenceObservation(input = {}) {
  const observation = { contract: OBSERVABILITY_CONTRACT_VERSION };
  for (const key of SAFE_KEYS) {
    if (!(key in input)) continue;
    const value = input[key];
    if (NUMERIC_KEYS.has(key)) {
      if (Number.isSafeInteger(value) && value >= 0) observation[key] = value;
      continue;
    }
    if (key === 'knowledgeSourceIds') {
      if (Array.isArray(value)) {
        observation[key] = Object.freeze(value
          .filter(item => typeof item === 'string' && /^[A-Z0-9][A-Z0-9.-]{2,80}$/.test(item))
          .slice(0, 20));
      }
      continue;
    }
    if (key === 'errorCategory') {
      if (ERROR_CATEGORIES.includes(value)) observation[key] = value;
      continue;
    }
    if (typeof value === 'number' && key === 'toolCallCount' && Number.isSafeInteger(value) && value >= 0) {
      observation[key] = value;
      continue;
    }
    const pattern = PATTERN[key];
    if (pattern) {
      if (typeof value === 'string' && pattern.test(value)) observation[key] = value;
    } else if (typeof value === 'string' && value.length <= 120) {
      observation[key] = value;
    }
  }
  if (observation.knowledgeSourceCount === undefined && observation.knowledgeSourceIds) {
    observation.knowledgeSourceCount = observation.knowledgeSourceIds.length;
  }
  return Object.freeze(observation);
}

// Attaches safe metadata to a receipt-like object without mutating untrusted
// values or leaking prompt/content fields.
export function observationFromReceipt(receipt = {}, extra = {}) {
  return buildIntelligenceObservation({
    product: receipt.product,
    operation: receipt.operation,
    inferenceId: receipt.inferenceId,
    modelId: receipt.requestedModel,
    servedModel: receipt.servedModel,
    promptId: receipt.promptId,
    promptVersion: receipt.promptVersion,
    promptDigest: receipt.promptDigest,
    contextDigest: receipt.observation?.contextDigest,
    contextTokens: receipt.observation?.contextTokens,
    knowledgeSourceIds: receipt.observation?.knowledgeSourceIds,
    knowledgeSourceCount: receipt.observation?.knowledgeSourceIds?.length,
    knowledgeDigest: receipt.observation?.knowledgeDigest,
    retrievalDurationMs: receipt.observation?.retrievalDurationMs,
    toolCallCount: receipt.observation?.toolCallCount,
    inferenceDurationMs: receipt.latencyMs,
    inputTokens: receipt.inputTokens,
    outputTokens: receipt.outputTokens,
    validationResult: receipt.validation,
    attempts: receipt.attempts,
    observationClass: receipt.observation?.observationClass,
    ...extra,
  });
}

export function observabilityManifest() {
  return Object.freeze({
    contract: OBSERVABILITY_CONTRACT_VERSION,
    safeKeys: SAFE_KEYS,
    errorCategories: ERROR_CATEGORIES,
    forbiddenData: Object.freeze(['raw_prompt', 'retrieved_document_text', 'conversation_content', 'credentials', 'hidden_reasoning']),
  });
}
