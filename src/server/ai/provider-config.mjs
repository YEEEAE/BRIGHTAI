// R12.8.2-A — Shared Provider Configuration Resolver (Groq-only active runtime).
//
// Single source of truth for:
//   * provider selection  (Groq is the only active inference provider)
//   * model selection     (GROQ_MODEL only — no default, no fallback, no hardcoded model)
//   * Groq credential     (GROQ_API_KEY canonical; legacy AIGAS_SC_GROQ_API_KEY alias only when canonical is empty)
//   * model validation    (runtime metadata from the provider /models endpoint:
//                          availability, required capabilities, context and pricing)
//
// The provider metadata is cached in-process and keyed by the configured model
// id and credential digest. A future compatible Groq model can therefore be
// selected by changing the runtime environment and restarting/reloading the
// process; no source edit or rebuild is required. Missing, invalid, unavailable
// or incompatible configuration resolves to null/error and fails closed before
// any payload is built. No secret is ever returned in logs, receipts, status or
// errors.

import { assertEgress } from '../security/egress.mjs';
import {
  configuredGroqModelId, groqCredentialStatusFromEnv, normalizeConfigValue,
  providerSelection, resolveGroqCredentialSelection,
} from './groq-environment.mjs';

export { configuredGroqModelId, providerSelection };

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const GROQ_CHAT_ENDPOINT = `${GROQ_BASE_URL}/chat/completions`;
export const GROQ_MODELS_ENDPOINT = `${GROQ_BASE_URL}/models`;

export const GROQ_PILOT_WINDOW = Object.freeze({
  // The previously referenced Audit/R12.7/APPROVAL-REGISTER.md#M-01 does not
  // exist in the repository. The only real source record is the owner directive
  // encoded in remote-synthetic-policy.mjs; it is synthetic-only and records the
  // missing specialist sign-off as a control gap. No approval is invented here.
  reference: 'src/server/governance/remote-synthetic-policy.mjs#REMOTE_SYNTHETIC_APPROVAL',
  ownerDecisionRef: 'BRIGHT-AI-OWNER-DIRECTIVE-R12.7-GROQ-2026-12-16',
  specialistSignoffStatus: 'NOT_RECORDED_FOR_REMOTE_TRANSFER',
  providerReference: 'https://console.groq.com/docs/legal/services-agreement',
  regionReference: 'https://console.groq.com/docs/your-data#data-location',
  noTrainingReference: 'https://console.groq.com/docs/legal/services-agreement',
  startsAt: '2026-12-16T00:00:00Z',
  expiresAt: '2027-03-31T00:00:00Z',
});

// Server-owned request bounds. These are policy limits, not model identifiers:
// every model descriptor derives its effective bounds from live provider
// metadata capped by these values.
export const GROQ_RUNTIME_POLICY = Object.freeze({
  maxRequestTokensCap: 16384,
  maxOutputTokensCap: 2048,
  minMaxOutputTokens: 256,
  minInputBudget: 4096,
  inputOverheadTokens: 512,
  maxInputBytes: 16384,
  timeoutMs: 30000,
  metadataTimeoutMs: 15000,
  metadataTtlMs: 300000,
});

const REQUIRED_FEATURES = Object.freeze(['json_mode', 'tools']);
const REQUIRED_SAMPLING_PARAMETERS = Object.freeze(['temperature', 'top_p', 'max_tokens']);
const REGION_HEADER = /^[a-z0-9-]{1,24}$/i;

const incompatible = () => {
  const error = new Error('GROQ_MODEL_INCOMPATIBLE');
  error.code = 'GROQ_MODEL_INCOMPATIBLE';
  return error;
};

const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const positivePrice = value => Number.isFinite(value) && value > 0;
const sanitizeRegion = value => typeof value === 'string' && REGION_HEADER.test(value) ? value : null;

const descriptorLabel = (metadata, modelId) => {
  const name = typeof metadata?.name === 'string' ? metadata.name.trim() : '';
  return name ? `${name} · Groq` : `${modelId} · Groq`;
};

// Validates live provider metadata and returns the frozen descriptor used by
// the gateway, adapter and approval checks. Unknown keys in the upstream body
// are ignored; every field that affects bounds, pricing or capability is
// required and strictly typed.
export function buildGroqRuntimeDescriptor({
  modelId, metadata, credentialSource = 'GROQ_API_KEY',
  observedAt = new Date().toISOString(), observedRegion = null,
}) {
  if (typeof modelId !== 'string' || !modelId || metadata?.id !== modelId || metadata?.active !== true) {
    throw incompatible();
  }
  const outputModalities = Array.isArray(metadata.output_modalities) ? metadata.output_modalities : [];
  if (!outputModalities.includes('text')) throw incompatible();
  const features = new Set(Array.isArray(metadata.supported_features) ? metadata.supported_features : []);
  if (!REQUIRED_FEATURES.every(feature => features.has(feature))) throw incompatible();
  const sampling = new Set(Array.isArray(metadata.supported_sampling_parameters) ? metadata.supported_sampling_parameters : []);
  if (!REQUIRED_SAMPLING_PARAMETERS.every(parameter => sampling.has(parameter))) throw incompatible();

  const contextWindow = Number.isSafeInteger(metadata.context_window) ? metadata.context_window
    : Number.isSafeInteger(metadata.context_length) ? metadata.context_length : 0;
  const maxCompletionTokens = Number.isSafeInteger(metadata.max_completion_tokens) ? metadata.max_completion_tokens
    : Number.isSafeInteger(metadata.max_output_length) ? metadata.max_output_length : 0;
  if (!positiveInteger(contextWindow) || !positiveInteger(maxCompletionTokens)) throw incompatible();

  const promptUsdPerToken = Number(metadata.pricing?.prompt);
  const completionUsdPerToken = Number(metadata.pricing?.completion);
  if (!positivePrice(promptUsdPerToken) || !positivePrice(completionUsdPerToken)) throw incompatible();

  const maxRequestTokens = Math.min(contextWindow, GROQ_RUNTIME_POLICY.maxRequestTokensCap);
  const maxOutputTokens = Math.min(maxCompletionTokens, GROQ_RUNTIME_POLICY.maxOutputTokensCap);
  const inputOverheadTokens = GROQ_RUNTIME_POLICY.inputOverheadTokens;
  if (maxOutputTokens < GROQ_RUNTIME_POLICY.minMaxOutputTokens ||
      maxRequestTokens - maxOutputTokens - inputOverheadTokens < GROQ_RUNTIME_POLICY.minInputBudget) {
    throw incompatible();
  }

  const inputUsdPerMillion = promptUsdPerToken * 1e6;
  const outputUsdPerMillion = completionUsdPerToken * 1e6;
  if (!positivePrice(inputUsdPerMillion) || !positivePrice(outputUsdPerMillion)) throw incompatible();

  const reasoning = features.has('reasoning');
  return Object.freeze({
    id: modelId,
    providerModel: modelId,
    label: descriptorLabel(metadata, modelId),
    provider: 'groq',
    protocol: 'CHAT_COMPLETIONS_V1',
    endpoint: GROQ_CHAT_ENDPOINT,
    apiKeyEnv: 'GROQ_API_KEY',
    // No residency is inferred from a model listing or a region header.
    region: 'NO_RESIDENCY_CLAIM',
    priceReference: 'https://console.groq.com/docs/models',
    timeoutMs: GROQ_RUNTIME_POLICY.timeoutMs,
    maxRequestTokens,
    maxOutputTokens,
    inputOverheadTokens,
    maxInputBytes: GROQ_RUNTIME_POLICY.maxInputBytes,
    inputUsdPerMillion,
    outputUsdPerMillion,
    features: Object.freeze({
      jsonMode: features.has('json_mode'),
      tools: features.has('tools'),
      structuredOutputs: features.has('structured_outputs'),
      reasoning,
      // Governed product output is validated before disclosure and never streamed.
      streaming: false,
    }),
    capabilities: Object.freeze({
      contextWindow,
      maxCompletionTokens,
      supportedSamplingParameters: Object.freeze([...sampling]),
      supportedFeatures: Object.freeze([...features]),
    }),
    tenantIds: Object.freeze(['aigas-trial-workspace']),
    retention: Object.freeze({
      maxContentDays: 30,
      contractReference: 'https://console.groq.com/docs/your-data',
      operationalReference: null,
    }),
    approval: Object.freeze({
      reference: GROQ_PILOT_WINDOW.reference,
      ownerDecisionRef: GROQ_PILOT_WINDOW.ownerDecisionRef,
      specialistSignoffStatus: GROQ_PILOT_WINDOW.specialistSignoffStatus,
      providerReference: GROQ_PILOT_WINDOW.providerReference,
      regionReference: GROQ_PILOT_WINDOW.regionReference,
      noTrainingReference: GROQ_PILOT_WINDOW.noTrainingReference,
      noTraining: true,
      startsAt: GROQ_PILOT_WINDOW.startsAt,
      expiresAt: GROQ_PILOT_WINDOW.expiresAt,
    }),
    measured: Object.freeze({
      source: 'groq-models-api',
      sourceEndpoint: GROQ_MODELS_ENDPOINT,
      contract: 'aigas-groq-runtime-model-v1',
      observedAt,
      observedRegion: sanitizeRegion(observedRegion),
      credentialSource,
    }),
  });
}

// Process-local cache populated only by a successful provider metadata probe.
const runtimeCache = new Map();
const inflight = new Map();

const clockOf = now => {
  if (typeof now === 'function') return now;
  const value = Number(now);
  return Number.isFinite(value) ? () => value : Date.now;
};

// Asynchronous resolution: validate configuration, then confirm the configured
// model against the provider's own metadata endpoint. Returns a safe result
// object; expected configuration/provider failures never throw.
export async function loadGroqRuntimeModel({
  env = process.env, fetchImpl = (...args) => fetch(...args), now = Date.now, refresh = false,
} = {}) {
  const clock = clockOf(now);
  const selection = providerSelection({ env });
  if (!selection.valid) return Object.freeze({ model: null, error: 'PROVIDER_SELECTION_INVALID' });

  let credential;
  try {
    credential = resolveGroqCredentialSelection(env);
  } catch (error) {
    const code = error?.message === 'PUBLIC_PROVIDER_SECRET_FORBIDDEN'
      ? 'PUBLIC_PROVIDER_SECRET_FORBIDDEN'
      : error?.message === 'PROVIDER_SECRET_LEGACY_ONLY'
        ? 'PROVIDER_SECRET_LEGACY_ONLY'
        : 'PROVIDER_SECRET_UNAVAILABLE';
    return Object.freeze({ model: null, error: code });
  }

  const rawModel = typeof env.GROQ_MODEL === 'string' ? normalizeConfigValue(env.GROQ_MODEL) : '';
  if (!rawModel) return Object.freeze({ model: null, error: 'GROQ_MODEL_NOT_CONFIGURED' });
  const modelId = configuredGroqModelId(env);
  if (!modelId) return Object.freeze({ model: null, error: 'GROQ_MODEL_INVALID' });

  const cacheKey = `${modelId}:${credential.keyDigest}`;
  const cached = runtimeCache.get(cacheKey);
  if (cached && !refresh && clock() - cached.fetchedAt < GROQ_RUNTIME_POLICY.metadataTtlMs) {
    return Object.freeze({ model: cached.model, error: null });
  }
  if (inflight.has(cacheKey)) return inflight.get(cacheKey);

  const pending = (async () => {
    try {
      const endpoint = assertEgress(GROQ_MODELS_ENDPOINT, 'groq.chat');
      const response = await fetchImpl(endpoint.href, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(GROQ_RUNTIME_POLICY.metadataTimeoutMs),
        headers: { Authorization: `Bearer ${credential.key}`, 'Content-Type': 'application/json' },
      });
      if (!response?.ok) {
        await response?.body?.cancel?.().catch?.(() => {});
        return Object.freeze({ model: null, error: 'GROQ_MODEL_UNAVAILABLE' });
      }
      let body;
      try { body = await response.json(); } catch {
        return Object.freeze({ model: null, error: 'GROQ_MODEL_UNAVAILABLE' });
      }
      const items = Array.isArray(body?.data) ? body.data : [];
      const metadata = items.find(item => item?.id === modelId);
      if (!metadata) return Object.freeze({ model: null, error: 'GROQ_MODEL_UNAVAILABLE' });
      let model;
      try {
        model = buildGroqRuntimeDescriptor({
          modelId,
          metadata,
          credentialSource: credential.source,
          observedAt: new Date(clock()).toISOString(),
          observedRegion: response.headers?.get?.('x-groq-region') ?? null,
        });
      } catch {
        return Object.freeze({ model: null, error: 'GROQ_MODEL_INCOMPATIBLE' });
      }
      const fetchedAt = clock();
      runtimeCache.set(cacheKey, Object.freeze({ model, fetchedAt }));
      // Replace any older descriptor for the same model selected with a
      // previous credential so retired entries do not linger.
      for (const key of runtimeCache.keys()) {
        if (key !== cacheKey && key.startsWith(`${modelId}:`)) runtimeCache.delete(key);
      }
      return Object.freeze({ model, error: null });
    } catch {
      return Object.freeze({ model: null, error: 'GROQ_MODEL_UNAVAILABLE' });
    } finally {
      inflight.delete(cacheKey);
    }
  })();

  inflight.set(cacheKey, pending);
  return pending;
}

export async function ensureGroqModel(options = {}) {
  const result = await loadGroqRuntimeModel(options);
  return result.model ?? null;
}

// Synchronous view of the last validated descriptor. Before the async
// validation succeeds, request paths fail closed (null).
export function resolveGroqModel({ env = process.env } = {}) {
  if (!providerSelection({ env }).valid) return null;
  const modelId = configuredGroqModelId(env);
  if (!modelId) return null;
  let credential;
  try { credential = resolveGroqCredentialSelection(env); } catch { return null; }
  return runtimeCache.get(`${modelId}:${credential.keyDigest}`)?.model ?? null;
}

export function approvedModelsFor({ env = process.env } = {}) {
  const model = resolveGroqModel({ env });
  return model ? Object.freeze([model]) : Object.freeze([]);
}

// Provider selection: Groq is the only active inference provider. The legacy
// AIGAS_SC_PROVIDER=ollama value is dormant and never selects an active path.
export function activeProvider({ env = process.env } = {}) {
  const selection = providerSelection({ env });
  return selection.valid ? selection.provider : 'invalid';
}

export function hasPublicProviderVariable(env = process.env) {
  return Object.keys(env).some(name => name.startsWith('PUBLIC_GROQ') || name.startsWith('PUBLIC_AIGAS_SC_GROQ'));
}

// Credential resolution wrapper kept for compatibility with existing callers.
export function resolveGroqCredential({ env = process.env } = {}) {
  return resolveGroqCredentialSelection(env);
}

export function groqCredentialStatus({ env = process.env } = {}) {
  return groqCredentialStatusFromEnv(env);
}

// Unified provider configuration view used by the gateway and diagnostics.
export function resolveGroqProviderConfig({ env = process.env } = {}) {
  const selection = providerSelection({ env });
  const model = resolveGroqModel({ env });
  let credential = null;
  let credentialError = null;
  try { credential = resolveGroqCredential({ env }); } catch (error) { credentialError = error.message; }
  const status = groqCredentialStatusFromEnv(env);
  return Object.freeze({
    provider: selection.valid ? selection.provider : 'invalid',
    providerSelection: selection,
    model: model ? { id: model.id, providerModel: model.providerModel, features: model.features } : null,
    modelConfigured: Boolean(model),
    credential: credential
      ? {
        present: true, source: credential.source, bothConfigured: credential.bothConfigured,
        differ: credential.differ, legacyPresent: credential.legacyPresent,
        legacyIgnored: credential.legacyIgnored, diagnostic: status.diagnostic,
        keyDigest: credential.keyDigest,
      }
      : {
        present: false, source: 'none', error: credentialError,
        diagnostic: status.diagnostic, legacyConfigured: status.legacyConfigured,
        migrationRequired: status.migrationRequired,
      },
    processing: {
      switchEnabled: normalizeConfigValue(env.AIGAS_SC_GROQ_PROCESSING) === 'approved-synthetic',
      revoked: env.AIGAS_REMOTE_SYNTHETIC_REVOKED !== undefined && normalizeConfigValue(env.AIGAS_REMOTE_SYNTHETIC_REVOKED) !== 'false',
    },
    budget: {
      dailyConfigured: Number(env.AIGAS_GROQ_DAILY_BUDGET_USD) > 0,
      monthlyConfigured: Number(env.AIGAS_GROQ_MONTHLY_BUDGET_USD) > 0,
      ledgerPathConfigured: Boolean(env.AIGAS_GROQ_BUDGET_FILE),
    },
  });
}
