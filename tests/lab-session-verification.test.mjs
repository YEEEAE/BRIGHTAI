import test from 'node:test';
import assert from 'node:assert/strict';
import { useEnv, USER_A } from './helpers/security-env.mjs';
import { hasVerifiedLabSession, labSessionState } from '../src/server/kernel/auth-proxy.mjs';

test('lab separates pending email verification from guests without granting workspace access', async t => {
  useEnv(t, { NEON_AUTH_BASE_URL: 'https://auth.example.test', NEON_AUTH_JWKS_URL: 'https://auth.example.test/jwks' });
  const url = 'https://brightai.live/app/lab/firewall/';
  const request = new Request(url, { headers: { cookie: '__Host-brightai-auth.session_token=synthetic' } });
  const user = { id: USER_A, emailVerified: false };
  const session = { userId: USER_A, expiresAt: new Date(Date.now() + 60000).toISOString() };
  const upstream = async () => Response.json({ user, session });
  assert.equal(await labSessionState(new Request(url), upstream), 'guest');
  assert.equal(await labSessionState(request, upstream), 'verify');
  assert.equal(await hasVerifiedLabSession(request, upstream), false);
  user.emailVerified = true;
  assert.equal(await labSessionState(request, upstream), 'verified');
  assert.equal(await hasVerifiedLabSession(request, upstream), true);
  session.userId = 'different';
  assert.equal(await labSessionState(request, upstream), 'guest');
  session.userId = USER_A;
  session.expiresAt = new Date(0).toISOString();
  assert.equal(await labSessionState(request, upstream), 'guest');
});
