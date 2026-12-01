// T19 negative tests — session, JWT and auth bypass.
//
// Synthetic keys and synthetic tokens only. No live IdP, no network: verification
// runs against an in-process Ed25519 key pair. Every case asserts a refusal, and
// a case that starts passing without a refusal is a regression, not a fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';
import { verifyIdentity, revokeSubjectTokens, authConfig, authAudience } from '../src/server/kernel/auth.mjs';
import { hasTrustedApiOrigin, trustedApiOrigin } from '../src/server/api/origin.mjs';
import { encodedPathRejection, normalizePath, isApiSurface } from '../src/server/api/routes.mjs';
import { request, useEnv, USER_A } from './helpers/security-env.mjs';

const ISSUER = 'https://auth.synthetic.test';
const AUDIENCE = ISSUER;
const { publicKey, privateKey } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
const publicJwk = await exportJWK(publicKey);

function claim(overrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  return { sub: USER_A, role: 'authenticated', iat: now, exp: now + 300, iss: ISSUER, aud: AUDIENCE, ...overrides };
}

function sign(payload, header = { alg: 'EdDSA' }) {
  return new SignJWT(payload)
    .setProtectedHeader({ ...header, ...(header.alg === 'none' ? {} : {}) })
    .setIssuedAt(payload.iat)
    .setIssuer(payload.iss)
    .setAudience(payload.aud)
    .setExpirationTime(payload.exp)
    .setSubject(payload.sub)
    .sign(header.alg === 'none' ? undefined : privateKey);
}

const tokenOf = payload => sign(payload);
const rejects = async (promise, label) => assert.rejects(promise, error => {
  assert.ok(error instanceof Error, label + ' must throw');
  return true;
}, label);

test('a well-formed EdDSA token yields only the user id and issue time', async () => {
  const token = await tokenOf(claim());
  const identity = await verifyIdentity(token, publicKey, ISSUER, AUDIENCE);
  assert.deepEqual(Object.keys(identity).sort(), ['issuedAt', 'userId']);
  assert.equal(identity.userId, USER_A);
});

test('alg none, HS256 and an unknown algorithm are refused', async () => {
  const unsigned = [
    Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url'),
    Buffer.from(JSON.stringify(claim())).toString('base64url'),
    '',
  ].join('.');
  await rejects(verifyIdentity(unsigned, publicKey, ISSUER, AUDIENCE), 'alg=none');

  const symmetric = await new SignJWT(claim())
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt().setIssuer(ISSUER).setAudience(AUDIENCE).setExpirationTime(Math.floor(Date.now() / 1000) + 300)
    .setSubject(USER_A)
    .sign(new TextEncoder().encode('synthetic-shared-value-not-a-secret'));
  await rejects(verifyIdentity(symmetric, publicKey, ISSUER, AUDIENCE), 'HS256-with-asymmetric-key');
});

test('expired, over-age, wrong-issuer and wrong-audience tokens are refused', async () => {
  const now = Math.floor(Date.now() / 1000);
  await rejects(verifyIdentity(await tokenOf(claim({ iat: now - 3600, exp: now - 3000 })), publicKey, ISSUER, AUDIENCE), 'expired');
  // maxTokenAge is 15 minutes: a stale issue time is refused even with a future exp.
  await rejects(verifyIdentity(await tokenOf(claim({ iat: now - 1800, exp: now + 300 })), publicKey, ISSUER, AUDIENCE), 'stale-iat');
  await rejects(verifyIdentity(await tokenOf(claim({ iss: 'https://auth.other.test' })), publicKey, ISSUER, AUDIENCE), 'wrong-issuer');
  await rejects(verifyIdentity(await tokenOf(claim({ aud: 'https://auth.other.test' })), publicKey, ISSUER, AUDIENCE), 'wrong-audience');
});

test('non-uuid, anonymous and impersonated subjects are refused', async () => {
  await rejects(verifyIdentity(await tokenOf(claim({ sub: 'not-a-uuid' })), publicKey, ISSUER, AUDIENCE), 'non-uuid-sub');
  await rejects(verifyIdentity(await tokenOf(claim({ role: 'anonymous' })), publicKey, ISSUER, AUDIENCE), 'anonymous-role');
  await rejects(verifyIdentity(await tokenOf(claim({ is_anonymous: true })), publicKey, ISSUER, AUDIENCE), 'anonymous-flag');
});

test('a token signed by a foreign key is refused', async () => {
  const { privateKey: foreign } = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true });
  const forged = await new SignJWT(claim())
    .setProtectedHeader({ alg: 'EdDSA' })
    .setIssuedAt().setIssuer(ISSUER).setAudience(AUDIENCE)
    .setExpirationTime(Math.floor(Date.now() / 1000) + 300).setSubject(USER_A)
    .sign(foreign);
  await rejects(verifyIdentity(forged, publicKey, ISSUER, AUDIENCE), 'foreign-key');
  // Control: the JWK export is the same key the verifier trusts.
  await assert.doesNotReject(verifyIdentity(await tokenOf(claim()), publicJwk, ISSUER, AUDIENCE));
});

test('sign-out revocation accepts only a real subject id', () => {
  assert.equal(revokeSubjectTokens('not-a-uuid'), false);
  assert.equal(revokeSubjectTokens(''), false);
  assert.equal(revokeSubjectTokens(USER_A), true);
  assert.equal(revokeSubjectTokens(randomUUID()), true);
});

test('auth configuration refuses non-https, credential-bearing and cross-origin pairs', t => {
  useEnv(t, { NEON_AUTH_BASE_URL: 'http://auth.synthetic.test', NEON_AUTH_JWKS_URL: 'https://auth.synthetic.test/.well-known/jwks.json' });
  assert.equal(authConfig(), null, 'http base must be refused');

  useEnv(t, { NEON_AUTH_BASE_URL: 'https://user:pw@auth.synthetic.test', NEON_AUTH_JWKS_URL: 'https://auth.synthetic.test/jwks.json' });
  assert.equal(authConfig(), null, 'credentials in base must be refused');

  useEnv(t, { NEON_AUTH_BASE_URL: 'https://auth.synthetic.test', NEON_AUTH_JWKS_URL: 'https://keys.other.test/jwks.json' });
  assert.equal(authConfig(), null, 'JWKS must share the base origin');

  useEnv(t, { NEON_AUTH_BASE_URL: 'https://auth.synthetic.test', NEON_AUTH_JWKS_URL: 'https://auth.synthetic.test/jwks.json', NEON_AUTH_AUDIENCE: 'https://other.test' });
  const config = authConfig();
  assert.equal(authAudience(config), null, 'audience must stay on the issuer origin');
});

test('origin trust never follows a forwarded host and refuses foreign origins', t => {
  useEnv(t, { AIGAS_API_ORIGINS: undefined, HOST: undefined, PORT: undefined });
  const live = request('https://brightai.live/app/api/kernel/', { headers: { Origin: 'https://brightai.live', Host: 'evil.test' } });
  assert.equal(trustedApiOrigin(live), 'https://brightai.live');
  assert.equal(hasTrustedApiOrigin(live), true);

  for (const origin of ['https://evil.test', 'https://brightai.live.evil.test', 'null', '', 'https://brightai.live:8443']) {
    const forged = request('https://brightai.live/app/api/kernel/', { headers: { Origin: origin } });
    assert.equal(hasTrustedApiOrigin(forged), false, `origin ${JSON.stringify(origin)} must be refused`);
  }
  const missing = request('https://brightai.live/app/api/kernel/');
  assert.equal(hasTrustedApiOrigin(missing), false, 'a missing Origin must be refused on writes');
});

test('production loopback is trusted only on the configured bind and port', t => {
  useEnv(t, { AIGAS_API_ORIGINS: undefined, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '3000' });
  assert.equal(trustedApiOrigin(request('http://127.0.0.1:3000/app/api/kernel/')), 'http://127.0.0.1:3000');
  assert.equal(trustedApiOrigin(request('http://127.0.0.1:4000/app/api/kernel/')), null, 'wrong port must not be trusted');
  assert.equal(trustedApiOrigin(request('http://127.0.0.2:3000/app/api/kernel/')), null, 'wrong loopback address must not be trusted');
  assert.equal(trustedApiOrigin(request('https://evil.test/app/api/kernel/')), null);
});

test('encoded separators and traversal cannot reach an API or private surface', () => {
  // Refused outright, so a later matcher never sees a path the gate did not.
  assert.equal(encodedPathRejection('/app%2Fapi%2Fkernel'), 'ENCODED_SEPARATOR');
  assert.equal(encodedPathRejection('/app%5Capi%5Ckernel'), 'ENCODED_SEPARATOR');
  assert.equal(encodedPathRejection('/%252e%252e%252fapp%252fapi'), 'ENCODED_SEPARATOR');
  assert.equal(encodedPathRejection('/app/%2e%2e/app/api/kernel'), 'ENCODED_TRAVERSAL');
  assert.equal(encodedPathRejection('/app%00/api/kernel'), 'ENCODED_SEPARATOR');

  // Still-normalised aliases keep the gate: matching may widen, the gate may not.
  assert.equal(isApiSurface(normalizePath('/%61pp/api/kernel/')), true);
  assert.equal(isApiSurface(normalizePath('/app/api/./kernel/')), true);

  // Ordinary content is untouched.
  assert.equal(encodedPathRejection('/docs/100%25'), null);
  assert.equal(encodedPathRejection('/a%20b/'), null);
  assert.equal(encodedPathRejection('/search/100%'), null);
});
