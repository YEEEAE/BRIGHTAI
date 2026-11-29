import { ssoProof } from './sso.mjs';
import { env } from './env.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { KernelError, isUuid } from './core.mjs';

// Neon Auth's JWT plugin signs with the origin of its configured base URL as
// both issuer and audience (a deployment may pin a different audience, but it
// must stay on the same origin). Keys are cached per JWKS URL so a rotated or
// reconfigured provider never silently reuses a stale key set.
const keySets = new Map();
const MAX_TOKEN_AGE_SECONDS = 15 * 60;
// Sign-out invalidates the provider session. Because the JWT payload is the
// session user (it has no session id), every token issued for that user at or
// before sign-out is denied locally until its own expiry. The window is bounded
// by the provider's 15-minute token lifetime.
const revocations = new Map();
const REVOCATION_LIMIT = 5000;

export function authConfig() {
  const base = env('NEON_AUTH_BASE_URL') || env('NEON_AUTH_URL');
  const jwks = env('NEON_AUTH_JWKS_URL') || env('NEON_JWKS_URL');
  if (!base || !jwks) return null;
  try {
    const url = new URL(base); const keyUrl = new URL(jwks);
    if (url.protocol !== 'https:' || keyUrl.protocol !== 'https:' || url.origin !== keyUrl.origin
      || url.username || url.password || url.search || url.hash || keyUrl.username || keyUrl.password || keyUrl.hash) return null;
    return { base: url.href, jwks: keyUrl.href, issuer: url.origin };
  } catch { return null; }
}

export function authAudience(config) {
  const configured = env('NEON_AUTH_AUDIENCE');
  if (!configured) return config.issuer;
  try {
    const url = new URL(configured);
    if (url.protocol !== 'https:' || url.origin !== config.issuer || url.username || url.password || url.search || url.hash) return null;
    return url.href.replace(/\/+$/, '');
  } catch { return null; }
}

function keySetFor(jwks) {
  let keys = keySets.get(jwks);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(jwks), { timeoutDuration: 5000 });
    if (keySets.size >= 16) keySets.delete(keySets.keys().next().value);
    keySets.set(jwks, keys);
  }
  return keys;
}

function assertNotRevoked(identity) {
  const entry = revocations.get(identity.userId);
  const now = Math.floor(Date.now() / 1000);
  if (!entry) return;
  if (entry.until <= now) { revocations.delete(identity.userId); return; }
  if (Number.isFinite(identity.issuedAt) && identity.issuedAt <= entry.before) {
    throw new KernelError(401, 'UNAUTHORIZED', 'انتهت جلسة الدخول. سجّل الدخول مرة ثانية.');
  }
}

export function revokeSubjectTokens(userId, at = Math.floor(Date.now() / 1000)) {
  if (!isUuid(userId)) return false;
  const previous = revocations.get(userId);
  const before = previous ? Math.max(previous.before, Math.floor(at)) : Math.floor(at);
  revocations.set(userId, { before, until: before + MAX_TOKEN_AGE_SECONDS + 60 });
  if (revocations.size > REVOCATION_LIMIT) {
    for (const [user, entry] of revocations) if (entry.until <= Math.floor(Date.now() / 1000)) revocations.delete(user);
    if (revocations.size > REVOCATION_LIMIT) revocations.clear();
  }
  return true;
}

export async function authenticate(request) {
  const header = request.headers.get('authorization');
  if (!header?.startsWith('Bearer ') || header.length > 16384) throw new KernelError(401, 'UNAUTHORIZED', 'سجّل الدخول لعرض بيانات مؤسستك.');
  const config = authConfig();
  if (!config) throw new KernelError(503, 'AUTH_SETUP_REQUIRED', 'يلزم إعداد الدخول عبر Neon Auth.', 'not configured');
  const audience = authAudience(config);
  if (!audience) throw new KernelError(503, 'AUTH_SETUP_REQUIRED', 'يلزم إعداد جمهور الدخول عبر Neon Auth.', 'not configured');
  try {
    const identity = await verifyIdentity(header.slice(7), keySetFor(config.jwks), config.issuer, audience);
    assertNotRevoked(identity);
    const sso = await ssoProof(request);
    return sso ? { ...identity, sso } : identity;
  } catch (error) {
    if (error instanceof KernelError) throw error;
    if (error.code === 'ERR_JWKS_TIMEOUT' || error instanceof TypeError) throw new KernelError(503, 'AUTH_UNAVAILABLE', 'تعذر التحقق من الدخول. حاول لاحقًا.');
    throw new KernelError(401, 'UNAUTHORIZED', 'انتهت جلسة الدخول أو تعذر التحقق منها.');
  }
}

export async function verifyIdentity(token, keySet, issuer, audience = issuer) {
  const { payload } = await jwtVerify(token, keySet, {
    issuer, audience, algorithms: ['EdDSA'], requiredClaims: ['sub', 'exp', 'iat'], maxTokenAge: MAX_TOKEN_AGE_SECONDS + 's',
  });
  if (typeof payload.sub !== 'string' || !isUuid(payload.sub) || payload.role === 'anonymous' || payload.is_anonymous === true) throw new Error('invalid identity');
  return { userId: payload.sub, issuedAt: payload.iat };
}
