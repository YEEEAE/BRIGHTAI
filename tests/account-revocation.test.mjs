import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyAuth } from '../src/server/kernel/auth-proxy.mjs';
import { useEnv, USER_A } from './helpers/security-env.mjs';

const cases = [
  ['revoke-session', { token: 'other-session' }],
  ['revoke-other-sessions', {}],
  ['change-password', { currentPassword: 'old', newPassword: 'new-password', revokeOtherSessions: true }],
];
function setup(t, body, path, options = {}) {
  useEnv(t, { NEON_AUTH_BASE_URL: 'https://auth.example.test/auth', NEON_AUTH_JWKS_URL: 'https://auth.example.test/jwks', AIGAS_APP_ENABLED: 'true', NODE_ENV: 'test' });
  const calls = [];
  const request = new Request(`https://brightai.live/auth/api/${path}`, { method: 'POST', headers: { origin: 'https://brightai.live', 'content-type': 'application/json', cookie: '__Host-brightai-auth.session_token=synthetic' }, body: JSON.stringify(body) });
  const fetchUpstream = async url => {
    const endpoint = new URL(url).pathname;
    if (endpoint.endsWith('/get-session')) { calls.push('session'); return Response.json(options.session ?? { user: { id: USER_A }, session: { userId: USER_A } }); }
    calls.push('provider');
    if (options.networkError) throw new Error('provider timeout');
    if (options.reject) return Response.json({ message: 'rejected' }, { status: 400 });
    return Response.json(options.result ?? { status: true });
  };
  const revocations = {
    begin: async id => { calls.push(`begin:${id}`); if (options.beginFail) throw new Error('db'); return 'attempt'; },
    finish: async (id, attempt) => { calls.push(`finish:${id}:${attempt}`); if (options.finishFail) throw new Error('db'); },
    abort: async (id, attempt) => { calls.push(`abort:${id}:${attempt}`); if (options.abortFail) throw new Error('db'); },
  };
  return { request, calls, fetchUpstream, revocations };
}
for (const [path, body] of cases) {
  test(`${path} cuts off the authenticated subject before provider mutation and finalizes only after success`, async t => {
    const ctx = setup(t, body, path);
    const response = await proxyAuth(ctx.request, path, ctx.fetchUpstream, ctx.revocations);
    assert.equal(response.status, 200);
    assert.deepEqual(ctx.calls, ['session', `begin:${USER_A}`, 'provider', `finish:${USER_A}:attempt`]);
  });
  test(`${path} fails closed on cutoff failure and releases the fence on provider rejection`, async t => {
    const failedBegin = setup(t, body, path, {beginFail:true});
    assert.equal((await proxyAuth(failedBegin.request, path, failedBegin.fetchUpstream, failedBegin.revocations)).status, 503);
    assert(!failedBegin.calls.includes('provider'));
    const rejected = setup(t, body, path, {reject:true});
    assert.equal((await proxyAuth(rejected.request, path, rejected.fetchUpstream, rejected.revocations)).status, 400);
    assert.deepEqual(rejected.calls.filter(call => call.startsWith('abort:')), [`abort:${USER_A}:attempt`]);
    assert(!rejected.calls.some(call => call.startsWith('finish:')));
    const failedFinish = setup(t, body, path, {finishFail:true});
    assert.equal((await proxyAuth(failedFinish.request, path, failedFinish.fetchUpstream, failedFinish.revocations)).status, 503);
    assert(!failedFinish.calls.some(call => call.startsWith('abort:')));
  });
  test(`${path} keeps the fence when the provider outcome is unknown`, async t => {
    const network = setup(t, body, path, {networkError:true});
    assert.equal((await proxyAuth(network.request, path, network.fetchUpstream, network.revocations)).status, 503);
    assert(!network.calls.some(call => call.startsWith('abort:') || call.startsWith('finish:')));
    const malformed = setup(t, body, path, {result:{}});
    assert.equal((await proxyAuth(malformed.request, path, malformed.fetchUpstream, malformed.revocations)).status, 503);
    assert.deepEqual(malformed.calls.filter(call => call.startsWith('finish:')), [`finish:${USER_A}:attempt`]);
    assert(!malformed.calls.some(call => call.startsWith('abort:')));
  });
}
test('password change without other-session revocation does not create subject cutoff', async t => {
  const body = {currentPassword:'old',newPassword:'new-password',revokeOtherSessions:false};
  const ctx = setup(t, body, 'change-password');
  assert.equal((await proxyAuth(ctx.request, 'change-password', ctx.fetchUpstream, ctx.revocations)).status, 200);
  assert.deepEqual(ctx.calls, ['provider']);
});
test('session subject mismatch blocks provider mutation', async t => {
  const ctx = setup(t, {}, 'revoke-other-sessions', {session:{user:{id:USER_A}, session:{userId:'44444444-4444-4444-8444-444444444444'}}});
  assert.equal((await proxyAuth(ctx.request, 'revoke-other-sessions', ctx.fetchUpstream, ctx.revocations)).status, 503);
  assert.deepEqual(ctx.calls, ['session']);
});
