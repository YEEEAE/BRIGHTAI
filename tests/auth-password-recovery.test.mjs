import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyAuth } from '../src/server/kernel/auth-proxy.mjs';

const account = { email: 'synthetic@example.test' };
const reset = { ...account, password: 'synthetic-only', otp: '123456' };

test('Google-only portal denies all legacy credential entry paths before contacting Neon', async () => {
  for (const operation of [
    'sign-up/email', 'sign-in/email', 'sign-in/email-otp',
    'email-otp/send-verification-otp', 'email-otp/verify-email',
    'email-otp/request-password-reset', 'email-otp/reset-password',
  ]) {
    const response = await proxyAuth(new Request('https://brightai.live/auth/api/' + operation + '/', {
      method: 'POST',
      body: JSON.stringify(reset),
    }), operation, () => assert.fail('Disabled method reached Neon'));
    assert.equal(response.status, 404, operation);
    assert.equal((await response.json()).code, 'AUTH_ROUTE_UNAVAILABLE');
    assert.match(response.headers.get('Cache-Control'), /no-store/);
  }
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
