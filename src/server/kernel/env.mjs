// Server modules read runtime configuration only; never bake it into the build.
export const env = name => process.env[name];
const hasPublicProviderVariable = config => Object.keys(config).some(name =>
  name.startsWith('PUBLIC_GROQ') || name.startsWith('PUBLIC_AIGAS_SC_GROQ'));

// The portal is closed unless it is explicitly opened.
// - AIGAS_APP_ENABLED=false always wins, even in local development.
// - AIGAS_APP_ENABLED=true is the only way to open a non-development runtime.
// - With no flag, only `astro dev` (NODE_ENV=development) stays open so local
//   work is possible without shipping an open portal by accident.
export const isPortalEnabled = () => {
  const flag = process.env.AIGAS_APP_ENABLED;
  if (flag === 'true') return true;
  if (flag === 'false') return false;
  return process.env.NODE_ENV === 'development';
};

// The old conflict guard blocked a deployment where both credential names held
// different keys. R12.7 defines explicit precedence instead: canonical
// GROQ_API_KEY wins, AIGAS_SC_GROQ_API_KEY is a fallback, and the two are never
// assumed identical. Public aliases are still refused before resolution.
export function resolveProviderSecret(apiKeyEnv) {
  if (apiKeyEnv !== 'GROQ_API_KEY') throw new Error('INVALID_SECRET_NAME');
  if (hasPublicProviderVariable(process.env)) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
  const canonical = process.env.GROQ_API_KEY;
  const alias = process.env.AIGAS_SC_GROQ_API_KEY;
  for (const value of [canonical, alias]) {
    if (value === undefined) continue;
    if (/[\r\n]/.test(value)) throw new Error('PROVIDER_SECRET_UNAVAILABLE');
    if (value.trim()) return value;
  }
  throw new Error('PROVIDER_SECRET_UNAVAILABLE');
}

// Sanitized credential status for readiness and operator tooling. It never
// returns, hashes or truncates the secret value; only which server-side name is
// selected and whether a public variable leaked.
export function providerCredentialStatus() {
  const canonical = process.env.GROQ_API_KEY?.trim();
  const alias = process.env.AIGAS_SC_GROQ_API_KEY?.trim();
  return Object.freeze({
    configured: Boolean(canonical || alias),
    source: canonical ? 'GROQ_API_KEY' : alias ? 'AIGAS_SC_GROQ_API_KEY' : 'none',
    bothConfigured: Boolean(canonical && alias),
    differ: Boolean(canonical && alias && canonical !== alias),
    conflict: false,
    publicLeak: hasPublicProviderVariable(process.env),
  });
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
  if (config.AIGAS_RESIDENCY_CLAIM === 'true') {
    if (!/^sa-/.test(config.AIGAS_DATA_REGION ?? '')) {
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
  if (config.AIGAS_NO_TRAINING_CLAIM === 'true' && !config.AIGAS_NO_TRAINING_EVIDENCE_REF?.trim()) {
    errors.push('AIGAS_NO_TRAINING_EVIDENCE_REF: required when AIGAS_NO_TRAINING_CLAIM is true');
  }
  return errors;
}

// Syntax/preflight only: this does not establish network readiness, residency,
// authorization, schema parity, provider approval or customer isolation.
export function validateRuntimeConfig(config) {
  const errors = [];
  for (const name of ['AIGAS_APP_ENABLED', 'AIGAS_GOOGLE_OAUTH_ENABLED', 'AIGAS_REQUIRE_RLS', 'AIGAS_HEALTH_AUTH_PROBE',
    'AIGAS_REQUIRE_CANONICAL_ORIGIN', 'AIGAS_RESIDENCY_CLAIM', 'AIGAS_NO_TRAINING_CLAIM']) {
    if (config[name] && !['true', 'false'].includes(config[name])) errors.push(`${name}: expected true or false`);
  }
  if (config.PORT && (!/^\d+$/.test(config.PORT) || Number(config.PORT) < 1 || Number(config.PORT) > 65535)) errors.push('PORT: expected 1–65535');
  if (Boolean(config.SERVER_CERT_PATH) !== Boolean(config.SERVER_KEY_PATH)) errors.push('SERVER_CERT_PATH and SERVER_KEY_PATH must be supplied together');
  if (config.AIGAS_APP_ENABLED === 'true') {
    if (config.AIGAS_REQUIRE_RLS !== 'true') errors.push('AIGAS_REQUIRE_RLS: must be true when portal is enabled');
    if (!config.DATABASE_URL?.trim()) errors.push('DATABASE_URL: required when portal is enabled');
    for (const [canonical, alias] of [['NEON_AUTH_BASE_URL', 'NEON_AUTH_URL'], ['NEON_AUTH_JWKS_URL', 'NEON_JWKS_URL']]) {
      const value = config[canonical] || config[alias];
      try { if (!value || new URL(value).protocol !== 'https:') throw new Error(); }
      catch { errors.push(`${canonical}: HTTPS URL required when portal is enabled`); }
    }
  }
  if (hasPublicProviderVariable(config)) errors.push('PUBLIC_GROQ* / PUBLIC_AIGAS_SC_GROQ*: forbidden');
  if (config.GROQ_API_KEY && config.AIGAS_SC_GROQ_API_KEY && config.GROQ_API_KEY !== config.AIGAS_SC_GROQ_API_KEY) errors.push('Provider credentials conflict');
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
  if (config.AIGAS_SC_PROVIDER && !['ollama', 'groq'].includes(config.AIGAS_SC_PROVIDER)) errors.push('AIGAS_SC_PROVIDER: expected ollama or groq');
  if (config.OLLAMA_MODEL && !OLLAMA_MODELS.has(config.OLLAMA_MODEL)) errors.push('OLLAMA_MODEL: expected qwen3.5:4b');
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
  if (config.AIGAS_SC_PROVIDER === 'ollama' && config.NODE_ENV === 'production' &&
      (config.AIGAS_SC_OLLAMA_ENROLLMENT !== 'approved' || config.AIGAS_SC_OLLAMA_CONNECTIVITY !== 'approved-private')) {
    errors.push('OLLAMA: production requires AIGAS_SC_OLLAMA_ENROLLMENT=approved and AIGAS_SC_OLLAMA_CONNECTIVITY=approved-private');
  }
  return errors;
}
