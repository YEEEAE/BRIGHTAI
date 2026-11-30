// Server modules read runtime configuration only; never bake it into the build.
export const env = name => process.env[name];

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
  if (Object.keys(process.env).some(name => name.startsWith('PUBLIC_GROQ'))) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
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
    publicLeak: Object.keys(process.env).some(name => name.startsWith('PUBLIC_GROQ')),
  });
}
