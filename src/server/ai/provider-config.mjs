// R12.7 — Shared Provider Configuration Resolver (Groq).
//
// Single source of truth for:
//   * provider selection  (AIGAS_SC_PROVIDER, default "groq" per R12.7 directive)
//   * model selection     (GROQ_MODEL only — no default, no fallback, no hardcoded selection)
//   * Groq credential     (GROQ_API_KEY primary, AIGAS_SC_GROQ_API_KEY fallback;
//                          the two are allowed to differ and are never assumed equal)
//
// No secret is ever returned in logs, receipts, status or errors. The measured
// records file only validates bounds/pricing of the model named by GROQ_MODEL;
// an unknown GROQ_MODEL resolves to null and fails closed before any payload.

import { createHash } from 'node:crypto';
import { MEASURED_GROQ_DATA } from './groq-measured-models.mjs';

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

const measured = MEASURED_GROQ_DATA;

// Build one frozen descriptor per measured record. Objects are created once so
// Object identity checks (`registry.includes(model)`) stay meaningful.
const MODELS_BY_ID = new Map(measured.models.map(record => {
  const inputUsdPerMillion = record.promptUsdPerToken * 1e6;
  const outputUsdPerMillion = record.completionUsdPerToken * 1e6;
  const features = new Set(record.supportedFeatures ?? []);
  const model = Object.freeze({
    id: record.providerModel,
    providerModel: record.providerModel,
    label: record.label,
    provider: 'groq',
    protocol: 'CHAT_COMPLETIONS_V1',
    endpoint: GROQ_CHAT_ENDPOINT,
    apiKeyEnv: 'GROQ_API_KEY',
    region: record.region,
    priceReference: 'https://console.groq.com/docs/models',
    timeoutMs: record.timeoutMs,
    maxRequestTokens: record.maxRequestTokens,
    maxOutputTokens: record.maxOutputTokens,
    inputOverheadTokens: record.inputOverheadTokens,
    maxInputBytes: record.maxInputBytes,
    inputUsdPerMillion,
    outputUsdPerMillion,
    features: Object.freeze({
      jsonMode: features.has('json_mode'),
      tools: features.has('tools'),
      reasoning: features.has('reasoning'),
      // The probe reported no streaming feature; governed output is checked
      // before disclosure and never streamed.
      streaming: false,
    }),
    capabilities: Object.freeze({
      contextWindow: record.contextWindow,
      maxCompletionTokens: record.maxCompletionTokens,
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
    measured: Object.freeze({ source: measured.source, contract: measured.contract }),
  });
  return [record.providerModel, model];
}));

// All measured model descriptors (for registry listing and tests). This is not
// a default selection: request paths resolve via GROQ_MODEL below.
export const MEASURED_GROQ_MODELS = Object.freeze([...MODELS_BY_ID.values()]);

export function resolveGroqModel({ env = process.env } = {}) {
  const modelId = typeof env.GROQ_MODEL === 'string' ? env.GROQ_MODEL.trim() : '';
  if (!modelId) return null;
  return MODELS_BY_ID.get(modelId) ?? null;
}

export function approvedModelsFor({ env = process.env } = {}) {
  const model = resolveGroqModel({ env });
  return model ? Object.freeze([model]) : Object.freeze([]);
}

// Provider selection: R12.7 directive makes Groq the active provider. Local
// Ollama remains supported only when explicitly selected.
export function activeProvider({ env = process.env } = {}) {
  const value = typeof env.AIGAS_SC_PROVIDER === 'string' ? env.AIGAS_SC_PROVIDER.trim() : '';
  return value || 'groq';
}

export function hasPublicProviderVariable(env = process.env) {
  return Object.keys(env).some(name => name.startsWith('PUBLIC_GROQ') || name.startsWith('PUBLIC_AIGAS_SC_GROQ'));
}

// Credential resolution. Both names are server-side only. Canonical
// GROQ_API_KEY wins when present; AIGAS_SC_GROQ_API_KEY is a fallback when the
// canonical name is absent. They are not assumed identical and are never both
// sent anywhere; only the selected key is returned to the gateway.
export function resolveGroqCredential({ env = process.env } = {}) {
  if (hasPublicProviderVariable(env)) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
  const canonical = typeof env.GROQ_API_KEY === 'string' ? env.GROQ_API_KEY : undefined;
  const alias = typeof env.AIGAS_SC_GROQ_API_KEY === 'string' ? env.AIGAS_SC_GROQ_API_KEY : undefined;
  const bothConfigured = Boolean(canonical?.trim() && alias?.trim());
  const differ = Boolean(bothConfigured && canonical.trim() !== alias.trim());
  const candidates = [[canonical, 'GROQ_API_KEY'], [alias, 'AIGAS_SC_GROQ_API_KEY']];
  for (const [value, source] of candidates) {
    if (typeof value !== 'string') continue;
    const key = value.trim();
    if (!key) continue;
    if (/[\r\n]/.test(value)) throw new Error('PROVIDER_SECRET_UNAVAILABLE');
    return Object.freeze({
      key: value,
      source,
      bothConfigured,
      differ,
      keyDigest: createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 12),
    });
  }
  throw new Error('PROVIDER_SECRET_UNAVAILABLE');
}

export function groqCredentialStatus({ env = process.env } = {}) {
  const canonical = typeof env.GROQ_API_KEY === 'string' ? env.GROQ_API_KEY.trim() : '';
  const alias = typeof env.AIGAS_SC_GROQ_API_KEY === 'string' ? env.AIGAS_SC_GROQ_API_KEY.trim() : '';
  return Object.freeze({
    configured: Boolean(canonical || alias),
    source: canonical ? 'GROQ_API_KEY' : alias ? 'AIGAS_SC_GROQ_API_KEY' : 'none',
    bothConfigured: Boolean(canonical && alias),
    differ: Boolean(canonical && alias && canonical !== alias),
    // Kept for existing readiness/status consumers: differing keys are no
    // longer a blocking conflict because canonical precedence is explicit.
    conflict: false,
    publicLeak: hasPublicProviderVariable(env),
  });
}

// Unified provider configuration view used by the gateway and diagnostics.
export function resolveGroqProviderConfig({ env = process.env } = {}) {
  const provider = activeProvider({ env });
  const model = resolveGroqModel({ env });
  let credential = null;
  let credentialError = null;
  try { credential = resolveGroqCredential({ env }); } catch (error) { credentialError = error.message; }
  return Object.freeze({
    provider,
    model: model ? { id: model.id, providerModel: model.providerModel, features: model.features } : null,
    modelConfigured: Boolean(model),
    credential: credential
      ? { present: true, source: credential.source, bothConfigured: credential.bothConfigured, differ: credential.differ, keyDigest: credential.keyDigest }
      : { present: false, source: 'none', error: credentialError },
    processing: {
      switchEnabled: env.AIGAS_SC_GROQ_PROCESSING === 'approved-synthetic',
      revoked: env.AIGAS_REMOTE_SYNTHETIC_REVOKED !== undefined && env.AIGAS_REMOTE_SYNTHETIC_REVOKED !== 'false',
    },
    budget: {
      dailyConfigured: Number(env.AIGAS_GROQ_DAILY_BUDGET_USD) > 0,
      monthlyConfigured: Number(env.AIGAS_GROQ_MONTHLY_BUDGET_USD) > 0,
      ledgerPathConfigured: Boolean(env.AIGAS_GROQ_BUDGET_FILE),
    },
  });
}
