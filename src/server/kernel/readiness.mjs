import { env, isPortalEnabled } from './env.mjs';
import { authConfig } from './auth.mjs';
import { probeDatabase } from './db.mjs';
import { buildIdentity } from './version.mjs';

// Readiness contract for the Node SSR service.
//
// It answers three questions without exposing configuration:
//   1. Is the process serving the artifact built from the expected commit?
//   2. Can it reach the database with the schema the Kernel expects?
//   3. Is the auth verifier configured (and, when explicitly enabled, reachable)?
//
// Status is 200 only when every required dependency is ready; a closed portal
// (AIGAS_APP_ENABLED=false) is a deliberate product state and does not fail
// readiness. OP04 response hardening/caching for public responses stays with
// P18; this route only sets its own private no-store headers.
const AUTH_PROBE_TTL_MS = 15_000;
const AUTH_PROBE_TIMEOUT_MS = 2_000;

let authProbe = { at: 0, state: 'UNKNOWN', jwks: null };

// An active JWKS probe is opt-in: it is the only readiness check that leaves the
// service, so it is enabled per environment (AIGAS_HEALTH_AUTH_PROBE=true) and
// cached to keep a platform checker from calling the auth host every few seconds.
async function authState(config) {
  if (!config) return { state: 'UNCONFIGURED', probe: 'SKIPPED' };
  if (env('AIGAS_HEALTH_AUTH_PROBE') !== 'true') return { state: 'READY', probe: 'SKIPPED' };
  const now = Date.now();
  if (authProbe.jwks === config.jwks && authProbe.at && now - authProbe.at < AUTH_PROBE_TTL_MS) return { state: authProbe.state, probe: 'CACHED' };
  let state = 'UNREACHABLE';
  try {
    const response = await fetch(config.jwks, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(AUTH_PROBE_TIMEOUT_MS),
    });
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      const jwks = await response.json();
      // The verifier only accepts EdDSA: an HTML 200 or empty key set is not ready.
      state = Array.isArray(jwks?.keys) && jwks.keys.some(key =>
        key?.kty === 'OKP' && key.crv === 'Ed25519' && typeof key.x === 'string'
        && /^[A-Za-z0-9_-]{43}$/.test(key.x) && !key.d
        && (!key.use || key.use === 'sig') && (!key.alg || key.alg === 'EdDSA')
      ) ? 'READY' : 'UNREACHABLE';
    } else {
      await response.body?.cancel?.();
    }
  } catch {
    state = 'UNREACHABLE';
  }
  authProbe = { at: Date.now(), state, jwks: config.jwks };
  return { state, probe: 'ACTIVE' };
}

// Setup gaps, a broken schema and an unreachable dependency are different
// operating conditions with different owners, so they are reported separately.
function stateOf(database, auth) {
  if (database === 'UNCONFIGURED' || auth === 'UNCONFIGURED') return 'setup_required';
  if (database === 'SCHEMA_MISSING' || database === 'PRIVILEGE_DENIED') return 'blocked';
  if (database === 'UNAVAILABLE' || auth === 'UNREACHABLE') return 'unavailable';
  return 'ready';
}

export async function readiness() {
  const identity = buildIdentity();
  const config = authConfig();
  const [database, auth] = await Promise.all([probeDatabase(2000, { requireAuthRevocations: isPortalEnabled() }), authState(config)]);
  const requiresIdentity = env('RENDER') === 'true' || env('AIGAS_REQUIRE_PINNED_RELEASE') === 'true';
  const releaseBlocked = identity.consistent === false || (requiresIdentity && identity.consistent !== true);
  const state = releaseBlocked ? 'blocked' : stateOf(database.state, auth.state);
  return {
    schema: 1,
    status: state === 'ready' ? 'ready' : 'not_ready',
    state,
    checkedAt: new Date().toISOString(),
    dependencies: {
      database: database.state,
      auth: auth.state,
      authProbe: auth.probe,
      portal: !isPortalEnabled() ? 'DISABLED' : state === 'ready' ? 'ENABLED' : 'BLOCKED',
    },
    release: {
      commit: identity.commit,
      consistent: identity.consistent,
      artifact: identity.artifact,
      deploy: identity.deploy,
    },
    service: identity.service,
  };
}
