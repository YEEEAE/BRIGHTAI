import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyAuth } from '../src/server/kernel/auth-proxy.mjs';
import { useEnv } from './helpers/security-env.mjs';

const origin = 'https://brightai.live';
const account = { email: 'synthetic@example.test' };
const reset = { ...account, password: 'synthetic-only', otp: '123456' };

function recovery(t, operation, input, provider, source = origin) {
  useEnv(t, { AIGAS_APP_ENABLED: 'true', NEON_AUTH_BASE_URL: 'https://auth.example.test', NEON_AUTH_JWKS_URL: 'https://auth.example.test/jwks' });
  const path = 'email-otp/' + operation;
  const request = new Request(origin + '/auth/api/' + path + '/', {
    method: 'POST', body: JSON.stringify(input),
    headers: { origin: source, 'content-type': 'application/json', cookie: '__Host-brightai-auth.session_token=synthetic' },
  });
  return proxyAuth(request, path, provider);
}

test('recovery uses provider confirmation without forwarding a session or disclosing credentials', async t => {
  for (const [operation, input] of [['request-password-reset', account], ['reset-password', reset]]) {
    const response = await recovery(t, operation, input, async (url, init) => {
      assert.equal(url.href, 'https://auth.example.test/email-otp/' + operation);
      assert.equal(init.headers.has('Cookie'), false);
      assert.deepEqual(JSON.parse(init.body), input);
      return Response.json({ success: true, token: 'synthetic' }, { headers: { 'Set-Cookie': '__Secure-neon-auth.session_token=synthetic' } });
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.has('Set-Cookie'), false);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.deepEqual(await response.json(), { success: true });
  }
});

test('recovery denies invalid input, foreign origins, failed codes, rate limits and ambiguous confirmation', async t => {
  let calls = 0;
  const never = async () => { calls++; return Response.json({ success: true }); };
  assert.equal((await recovery(t, 'reset-password', reset, never, 'https://example.test')).status, 403);
  for (const patch of [{ password: 'short' }, { otp: 'x' }, { userId: 'foreign' }]) {
    assert.ok((await recovery(t, 'reset-password', { ...reset, ...patch }, never)).status >= 400);
  }
  assert.equal(calls, 0);
  for (const [status, expected] of [[400,400], [429,429], [500,503], [200,503]]) {
    const response = await recovery(t, 'reset-password', reset, async () => Response.json({ success: false }, { status }));
    assert.equal(response.status, expected);
  }
  const unknown = await recovery(t, 'request-password-reset', account, async () => Response.json({ code: 'USER_NOT_FOUND' }, { status: 400 }));
  assert.deepEqual(await unknown.json(), { success: true });
});

test('installed Neon vanilla adapter posts both recovery actions to the registered proxy', async t => {
  const { createAuthClient } = await import('@neon/neon-js/auth');
  const { BetterAuthVanillaAdapter } = await import('@neon/neon-js/auth/vanilla/adapters');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([new URL(url).pathname, init.method, JSON.parse(init.body)]);
    return Response.json({ success: true });
  });
  const auth = createAuthClient('https://example.test/auth/api', { adapter: BetterAuthVanillaAdapter({}) });
  assert.equal((await auth.emailOtp.requestPasswordReset(account)).data?.success, true);
  assert.equal((await auth.emailOtp.resetPassword(reset)).data?.success, true);
  assert.deepEqual(calls, [
    ['/auth/api/email-otp/request-password-reset', 'POST', account],
    ['/auth/api/email-otp/reset-password', 'POST', reset],
  ]);
});
