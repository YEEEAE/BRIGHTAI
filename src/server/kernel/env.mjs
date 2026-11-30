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

export function resolveProviderSecret(apiKeyEnv) {
  if (apiKeyEnv !== 'GROQ_API_KEY') throw new Error('INVALID_SECRET_NAME');
  if (hasPublicProviderVariable(process.env)) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
  const canonical = process.env.GROQ_API_KEY;
  const alias = process.env.AIGAS_SC_GROQ_API_KEY;
  if (canonical && alias && canonical !== alias) throw new Error('PROVIDER_SECRET_CONFLICT');
  const key = canonical || alias;
  if (!key?.trim() || /[\r\n]/.test(key)) throw new Error('PROVIDER_SECRET_UNAVAILABLE');
  return key;
}

// Sanitized credential status for readiness and operator tooling. It never
// returns, hashes or truncates the secret value; only which single server-side
// name is in use and whether the environment is ambiguous.
export function providerCredentialStatus() {
  const canonical = process.env.GROQ_API_KEY?.trim();
  const alias = process.env.AIGAS_SC_GROQ_API_KEY?.trim();
  return Object.freeze({
    configured: Boolean(canonical || alias),
    source: canonical ? 'GROQ_API_KEY' : alias ? 'AIGAS_SC_GROQ_API_KEY' : 'none',
    conflict: Boolean(canonical && alias && canonical !== alias),
    publicLeak: hasPublicProviderVariable(process.env),
  });
}

// Syntax/preflight only: this does not establish network readiness, residency,
// authorization, schema parity, provider approval or customer isolation.
export function validateRuntimeConfig(config) {
  const errors = [];
  for (const name of ['AIGAS_APP_ENABLED', 'AIGAS_REQUIRE_RLS', 'AIGAS_HEALTH_AUTH_PROBE']) {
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
  return errors;
}
