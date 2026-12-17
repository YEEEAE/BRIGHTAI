// Server modules read runtime configuration only; never bake it into the build.
export const env = name => process.env[name];
import {
  GROQ_MODEL_ID_PATTERN, groqCredentialStatusFromEnv, hasPublicProviderVariable,
  normalizeBooleanFlag, normalizeConfigValue, resolveGroqCredentialSelection,
} from '../ai/groq-environment.mjs';

// The portal is closed unless it is explicitly opened.
// - AIGAS_APP_ENABLED=false always wins, even in local development.
// - AIGAS_APP_ENABLED=true is the only way to open a non-development runtime.
// - With no flag, only `astro dev` (NODE_ENV=development) stays open so local
//   work is possible without shipping an open portal by accident.
// Surrounding whitespace/quotes from env loaders are ignored.
export const isPortalEnabled = () => {
  const flag = normalizeBooleanFlag(process.env.AIGAS_APP_ENABLED);
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return normalizeBooleanFlag(process.env.NODE_ENV) === 'development';
};

// Canonical GROQ_API_KEY wins; the legacy AIGAS_SC_GROQ_API_KEY alias is only
// used when the canonical name is empty. A differing pair is reported through
// non-secret status fields; no alternate provider key is ever substituted.
export function resolveProviderSecret(apiKeyEnv) {
  if (apiKeyEnv !== 'GROQ_API_KEY') throw new Error('INVALID_SECRET_NAME');
  return resolveGroqCredentialSelection(process.env).key;
}

// Sanitized credential status for readiness and operator tooling. It never
// returns, hashes or truncates the secret value; only which server-side name is
// selected and whether a public variable leaked.
export function providerCredentialStatus() {
  return groqCredentialStatusFromEnv(process.env);
}

const ENVELOPE_DOCUMENT = 'docs/DATA-PROCESSING-ENVELOPE.md';
const ENVELOPE_SIGNOFF_DOCUMENT = 'docs/DATA-ENVELOPE-SIGNOFF.md';

// Residency and no-training are claims about a document, never about a flag, a
// region string or a configured endpoint. This preflight rejects a claim that
// has no canonical reference or that contradicts the observed region. It is not
// a substitute for the signed envelope and never turns NOT_APPROVED into approved.
function validatePrivacyClaims(config) {
  const errors = [];
  if (config.AIGAS_DATA_REGION && !/^[a-z0-9-]{2,32}$/i.test(config.AIGAS_DATA_REGION)) {
    errors.push('AIGAS_DATA_REGION: expected a short region identifier');
  }
  if (config.AIGAS_DATA_ENVELOPE_REF && config.AIGAS_DATA_ENVELOPE_REF !== ENVELOPE_DOCUMENT) {
    errors.push(`AIGAS_DATA_ENVELOPE_REF: expected ${ENVELOPE_DOCUMENT}`);
  }
  if (normalizeBooleanFlag(config.AIGAS_RESIDENCY_CLAIM) === 'true') {
    if (!/^sa-/.test(normalizeConfigValue(config.AIGAS_DATA_REGION))) {
      errors.push('AIGAS_DATA_REGION: a KSA region is required when AIGAS_RESIDENCY_CLAIM is true');
    }
    if (config.AIGAS_DATA_ENVELOPE_REF !== ENVELOPE_DOCUMENT) {
      errors.push('AIGAS_DATA_ENVELOPE_REF: required when AIGAS_RESIDENCY_CLAIM is true');
    }
    if (config.AIGAS_DATA_ENVELOPE_SIGNOFF !== ENVELOPE_SIGNOFF_DOCUMENT) {
      errors.push('AIGAS_DATA_ENVELOPE_SIGNOFF: required when AIGAS_RESIDENCY_CLAIM is true');
    }
    if (config.AIGAS_DATA_ENVELOPE_STATE && config.AIGAS_DATA_ENVELOPE_STATE !== 'APPROVED') {
      errors.push('AIGAS_DATA_ENVELOPE_STATE: residency claim needs an APPROVED envelope');
    }
  }
  if (normalizeBooleanFlag(config.AIGAS_NO_TRAINING_CLAIM) === 'true' && !config.AIGAS_NO_TRAINING_EVIDENCE_REF?.trim()) {
    errors.push('AIGAS_NO_TRAINING_EVIDENCE_REF: required when AIGAS_NO_TRAINING_CLAIM is true');
  }
  return errors;
}

// Syntax/preflight only: this does not establish network readiness, residency,
// authorization, schema parity, provider approval or customer isolation.
export function validateRuntimeConfig(config) {
  const errors = [];
  const flags = ['AIGAS_APP_ENABLED', 'AIGAS_GOOGLE_OAUTH_ENABLED', 'AIGAS_REQUIRE_RLS', 'AIGAS_HEALTH_AUTH_PROBE',
    'AIGAS_REQUIRE_CANONICAL_ORIGIN', 'AIGAS_RESIDENCY_CLAIM', 'AIGAS_NO_TRAINING_CLAIM'];
  const normalized = Object.fromEntries(flags.map(name => [name, normalizeBooleanFlag(config[name])]));
  for (const name of flags) {
    if (config[name] !== undefined && !['true', 'false'].includes(normalized[name])) {
      errors.push(`${name}: expected true or false`);
    }
  }
  if (config.PORT && (!/^\d+$/.test(String(config.PORT).trim()) || Number(config.PORT) < 1 || Number(config.PORT) > 65535)) errors.push('PORT: expected 1–65535');
  if (Boolean(config.SERVER_CERT_PATH) !== Boolean(config.SERVER_KEY_PATH)) errors.push('SERVER_CERT_PATH and SERVER_KEY_PATH must be supplied together');
  if (normalized.AIGAS_APP_ENABLED === 'true') {
    if (normalized.AIGAS_REQUIRE_RLS !== 'true') errors.push('AIGAS_REQUIRE_RLS: must be true when portal is enabled');
    if (!config.DATABASE_URL?.trim()) errors.push('DATABASE_URL: required when portal is enabled');
    for (const [canonical, alias] of [['NEON_AUTH_BASE_URL', 'NEON_AUTH_URL'], ['NEON_AUTH_JWKS_URL', 'NEON_JWKS_URL']]) {
      const value = config[canonical] || config[alias];
      try { if (!value || new URL(value).protocol !== 'https:') throw new Error(); }
      catch { errors.push(`${canonical}: HTTPS URL required when portal is enabled`); }
    }
  }
  if (hasPublicProviderVariable(config)) errors.push('PUBLIC_GROQ* / PUBLIC_AIGAS_SC_GROQ*: forbidden');
  for (const name of ['GROQ_API_KEY', 'AIGAS_SC_GROQ_API_KEY']) {
    if (typeof config[name] === 'string' && /[\r\n]/.test(config[name])) errors.push(`${name}: invalid value`);
  }
  // Canonical GROQ_API_KEY takes precedence; a differing legacy alias is a
  // hygiene signal reported by status tooling, not a configuration failure.
  if (Object.prototype.hasOwnProperty.call(config, 'GROQ_MODEL') && config.GROQ_MODEL !== undefined) {
    const modelId = normalizeConfigValue(config.GROQ_MODEL);
    if (!modelId || !GROQ_MODEL_ID_PATTERN.test(modelId)) {
      errors.push('GROQ_MODEL: expected a provider model identifier');
    }
  }
  errors.push(...validateOllamaConfig(config));
  errors.push(...validatePrivacyClaims(config));
  return errors;
}

const OLLAMA_MODELS = new Set(['qwen3.5:4b']);
const OLLAMA_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Ollama has no credential of its own here. OLLAMA_API_KEY is a fake bearer name,
// not authentication, so it is rejected instead of being sent upstream.
function validateOllamaConfig(config) {
  const errors = [];
  if ((config.OLLAMA_API_KEY ?? '') !== '') errors.push('OLLAMA_API_KEY: not an authentication mechanism; remove it');
  const provider = normalizeConfigValue(config.AIGAS_SC_PROVIDER).toLowerCase();
  if (provider && !['ollama', 'groq'].includes(provider)) errors.push('AIGAS_SC_PROVIDER: expected ollama or groq');
  if (config.OLLAMA_MODEL && !OLLAMA_MODELS.has(normalizeConfigValue(config.OLLAMA_MODEL))) errors.push('OLLAMA_MODEL: expected qwen3.5:4b');
  if (config.AIGAS_SC_OLLAMA_ENROLLMENT && config.AIGAS_SC_OLLAMA_ENROLLMENT !== 'approved') errors.push('AIGAS_SC_OLLAMA_ENROLLMENT: expected approved');
  if (config.AIGAS_SC_OLLAMA_CONNECTIVITY && config.AIGAS_SC_OLLAMA_CONNECTIVITY !== 'approved-private') errors.push('AIGAS_SC_OLLAMA_CONNECTIVITY: expected approved-private');
  if (config.OLLAMA_BASE_URL) {
    let url;
    try { url = new URL(config.OLLAMA_BASE_URL); } catch { url = null; }
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
        url.pathname.replace(/\/+$/, '') !== '/v1') {
      errors.push('OLLAMA_BASE_URL: expected an http(s) URL ending in /v1 with no credentials');
    } else {
      const loopback = OLLAMA_LOOPBACK_HOSTS.has(url.hostname);
      if (config.NODE_ENV === 'production' && (url.protocol !== 'https:' || loopback)) {
        errors.push('OLLAMA_BASE_URL: production requires an approved private HTTPS endpoint, not loopback');
      }
      if (config.NODE_ENV !== 'production' && url.protocol === 'http:' && !loopback) {
        errors.push('OLLAMA_BASE_URL: plain HTTP is limited to loopback outside production');
      }
    }
  }
  if (provider === 'ollama' && normalizeConfigValue(config.NODE_ENV) === 'production' &&
      (config.AIGAS_SC_OLLAMA_ENROLLMENT !== 'approved' || config.AIGAS_SC_OLLAMA_CONNECTIVITY !== 'approved-private')) {
    errors.push('OLLAMA: production requires AIGAS_SC_OLLAMA_ENROLLMENT=approved and AIGAS_SC_OLLAMA_CONNECTIVITY=approved-private');
  }
  return errors;
}
