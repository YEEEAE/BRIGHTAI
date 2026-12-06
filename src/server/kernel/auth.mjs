import { ssoProof } from './sso.mjs';
import { env } from './env.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { KernelError, isUuid } from './core.mjs';
import { setActorScope, transaction } from './db.mjs';
import { randomUUID } from 'node:crypto';
import { authEvents } from './auth-events.mjs';

// Neon Auth's JWT plugin signs with the origin of its configured base URL as
// both issuer and audience (a deployment may pin a different audience, but it
// must stay on the same origin). Keys are cached per JWKS URL so a rotated or
// reconfigured provider never silently reuses a stale key set.
const keySets = new Map();
const MAX_TOKEN_AGE_SECONDS = 15 * 60;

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

export async function assertNotRevoked(identity) {
  let revoked;
  try {
    revoked = await transaction(async db => {
      await setActorScope(db, identity.userId);
      const { rowCount } = await db.query(
        `SELECT 1 WHERE EXISTS (
          SELECT 1 FROM public.aigas_auth_revocations WHERE user_id=$1 AND greatest(revoked_through, pending_through) >= $2
        ) OR EXISTS (SELECT 1 FROM public.aigas_auth_revocation_attempts WHERE user_id=$1 AND resolved_at IS NULL)`,
        [identity.userId, Math.floor(identity.issuedAt)],
      );
      return rowCount > 0;
    });
  } catch {
    throw new KernelError(503, 'AUTH_UNAVAILABLE', 'تعذر التحقق من حالة جلسة الدخول.');
  }
  if (revoked) {
    throw new KernelError(401, 'UNAUTHORIZED', 'انتهت جلسة الدخول. سجّل الدخول مرة ثانية.');
  }
}

export async function beginSubjectRevocation(userId) {
  if (!isUuid(userId)) return null;
  const attempt = randomUUID();
  // Neon JWTs identify the user and do not carry a session id. Store the
  // cutoff by provider UUID so every app instance blocks previously issued JWTs.
  // Every in-flight operation gets a durable fence; timeout or process death
  // cannot prove the provider did not mutate the session. The committed cutoff
  // is only advanced on success: a definitive rejection can abort its fence
  // without logging the user out.
  await transaction(async db => {
    await setActorScope(db, userId);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 74))', [userId]);
    await db.query(`WITH cutoff AS (SELECT floor(extract(epoch FROM clock_timestamp()))::bigint AS second)
      INSERT INTO public.aigas_auth_revocations (user_id, revoked_through, pending_through, pending_attempt)
      SELECT $1, 0, second+20, $2 FROM cutoff
      ON CONFLICT (user_id) DO UPDATE SET
        pending_through = greatest(aigas_auth_revocations.pending_through, excluded.pending_through),
        pending_attempt = excluded.pending_attempt`, [userId, attempt]);
    await db.query('INSERT INTO public.aigas_auth_revocation_attempts (user_id, attempt_id) VALUES ($1,$2)', [userId, attempt]);
  });
  return attempt;
}

export async function abortSubjectRevocation(userId, attempt) {
  if (!isUuid(userId) || !attempt) return;
  await transaction(async db => {
    await setActorScope(db, userId);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 74))', [userId]);
    const rejected = await db.query(`UPDATE public.aigas_auth_revocation_attempts
      SET resolved_at=clock_timestamp(), resolution='REJECTED'
      WHERE user_id=$1 AND attempt_id=$2 AND resolved_at IS NULL`, [userId, attempt]);
    if (!rejected.rowCount) return;
    // Only the newest fence owns the pending cutoff. Other unresolved attempts
    // still block access through the attempts table.
    await db.query(`UPDATE public.aigas_auth_revocations SET
      pending_through = CASE WHEN pending_attempt=$2 THEN NULL ELSE pending_through END,
      pending_attempt = CASE WHEN pending_attempt=$2 THEN NULL ELSE pending_attempt END
      WHERE user_id=$1`, [userId, attempt]);
  });
}

export async function finishSubjectRevocation(userId, attempt, reconciledBefore = null) {
  await transaction(async db => {
    await setActorScope(db, userId);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 74))', [userId]);
    const result = await db.query(`UPDATE public.aigas_auth_revocations SET
      revoked_through = greatest(revoked_through, floor(extract(epoch FROM clock_timestamp()))::bigint),
      pending_through = CASE
        WHEN pending_attempt=$2 THEN NULL
        WHEN pending_attempt IS NULL THEN NULL
        ELSE greatest(pending_through, floor(extract(epoch FROM clock_timestamp()))::bigint) END,
      pending_attempt = CASE WHEN pending_attempt=$2 THEN NULL ELSE pending_attempt END
      WHERE user_id=$1 AND EXISTS (
        SELECT 1 FROM public.aigas_auth_revocation_attempts WHERE user_id=$1 AND attempt_id=$2
      )`, [userId, attempt]);
    if (!result.rowCount) throw new Error('missing subject cutoff');
    await db.query(`UPDATE public.aigas_auth_revocation_attempts
      SET resolved_at=clock_timestamp(), resolution='CONFIRMED'
      WHERE user_id=$1 AND attempt_id=$2 AND resolved_at IS NULL`, [userId, attempt]);
    if (reconciledBefore) {
      // A verified session created after the unresolved operation survived a
      // successful provider-wide revocation of all other sessions.
      await db.query(`UPDATE public.aigas_auth_revocation_attempts
        SET resolved_at=clock_timestamp(), resolution='RECONCILED'
        WHERE user_id=$1 AND resolved_at IS NULL AND created_at < $2::timestamptz`,
      [userId, reconciledBefore]);
    }
  });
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
    await assertNotRevoked(identity);
    const sso = await ssoProof(request);
    return sso ? { ...identity, sso } : identity;
  } catch (error) {
    if (error instanceof KernelError) throw error;
    if (error.code === 'ERR_JWT_EXPIRED') authEvents()('session.expired');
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
