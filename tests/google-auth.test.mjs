import assert from 'node:assert/strict';
import test from 'node:test';
import { finishGoogleAuth, startGoogleAuth } from '../src/server/kernel/google-auth.mjs';
import { useEnv } from './helpers/security-env.mjs';

const origin = 'https://brightai.live';
const provider = 'https://neon.synthetic.test/neondb/auth';
const authorize = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  state: 'synthetic', response_type: 'code', redirect_uri: provider + '/callback/google',
  code_challenge_method: 'S256', code_challenge: 'F'.repeat(43),
});
const challenge = '__Secure-neon-auth.session_challenge=fixture-challenge';
const upstreamSession = '__Secure-neon-auth.session_token=fixture-session; Domain=neon.synthetic.test; HttpOnly; Secure';
const userId = '93907bea-3e75-4cd6-a164-064634c51856';
const opts = { 'Content-Type': 'application/json', Origin: origin, 'Sec-Fetch-Site': 'same-origin' };
const post = (destination, headers = opts) => new Request(`${origin}/auth/google/start/`, {
  method: 'POST', headers, body: JSON.stringify({ destination }),
});
const settings = t => useEnv(t, {
  AIGAS_APP_ENABLED: 'true', AIGAS_GOOGLE_OAUTH_ENABLED: 'true',
  NEON_AUTH_BASE_URL: provider, NEON_AUTH_JWKS_URL: provider + '/jwks',
});
const activeSession = () => ({ user: { id: userId, emailVerified: true }, session: { userId } });

async function flowFor(destination, result = { url: authorize }) {
  let callback;
  const started = await startGoogleAuth(post(destination, { ...opts, Cookie: '__Host-brightai-auth.session_token=old' }),
    async (url, init) => {
      assert.equal(url, provider + '/sign-in/social');
      assert.equal(init.headers.get('cookie'), null);
      assert.equal(init.redirect, 'manual');
      const body = JSON.parse(init.body);
      assert.equal(body.provider, 'google');
      assert.equal(body.errorCallbackURL, body.callbackURL);
      callback = new URL(body.callbackURL);
      assert.equal(callback.origin + callback.pathname, origin + '/auth/google/callback/');
      return Response.json(result, { headers: { 'Set-Cookie': challenge } });
    });
  assert.equal(started.status, 200);
  assert.deepEqual(await started.json(), { url: authorize });
  const cookies = started.headers.getSetCookie();
  assert.ok(cookies.every(cookie => cookie.includes('Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600')));
  const cookie = cookies.map(raw => raw.split(';', 1)[0]).join('; ');
  return { callback, cookie };
}

test('Google uses Neon challenge exchange, rotates the app session and returns to each selected trial product', async t => {
  settings(t);
  for (const slug of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    const { callback, cookie } = await flowFor(`trial=48h&product=${slug}`);
    callback.searchParams.set('neon_auth_session_verifier', 'synthetic-verifier');
    const returned = await finishGoogleAuth(new Request(callback, {
      headers: { Cookie: cookie + '; __Host-brightai-auth.session_data=old', 'Sec-Fetch-Site': 'cross-site' },
    }), async (url, init) => {
      assert.equal(url.href, provider + '/get-session?neon_auth_session_verifier=synthetic-verifier&disableCookieCache=true');
      assert.equal(init.headers.get('cookie'), challenge);
      return Response.json(activeSession(), { headers: { 'Set-Cookie': upstreamSession } });
    });
    assert.equal(returned.status, 303);
    assert.equal(returned.headers.get('Location'), `/app/trial/?product=${slug}`);
    assert.match(returned.headers.get('cache-control'), /no-store/);
    const cookies = returned.headers.getSetCookie();
    assert.ok(cookies.includes('__Host-brightai-auth.session_token=fixture-session; Path=/; Secure; HttpOnly; SameSite=Lax'));
    assert.ok(cookies.some(value => value.startsWith('__Host-brightai-auth.session_data=; Max-Age=0')));
    assert.ok(cookies.every(value => !value.includes('Domain=')));
  }
});

test('Google returns to the selected product in the new trial workspace', async t => {
  settings(t);
  for (const slug of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    const { callback, cookie } = await flowFor(`trial=workspace&product=${slug}`);
    callback.searchParams.set('neon_auth_session_verifier', 'synthetic-verifier');
    const returned = await finishGoogleAuth(new Request(callback, { headers: { Cookie: cookie } }),
      async () => Response.json(activeSession(), { headers: { 'Set-Cookie': upstreamSession } }));
    assert.equal(returned.status, 303);
    assert.equal(returned.headers.get('Location'), `/app/trial/workspace/?product=${slug}`);
  }
});

test('Google trial onboarding keeps the allowlisted product and rejects external destinations', async t => {
  settings(t);
  const { callback, cookie } = await flowFor('trial=onboarding&product=ledger&returnTo=https%3A%2F%2Fevil.invalid');
  callback.searchParams.set('neon_auth_session_verifier', 'synthetic-verifier');
  const result = await finishGoogleAuth(new Request(callback, { headers: { Cookie: cookie } }),
    async () => Response.json(activeSession(), { headers: { 'Set-Cookie': upstreamSession } }));
  assert.equal(result.status, 303);
  assert.equal(result.headers.get('Location'), '/auth/trial/?product=ledger');
});

test('Google rejects cross-site initiation and provider failures', async t => {
  settings(t);
  const unreachable = () => assert.fail('request must not reach upstream');
  assert.equal((await startGoogleAuth(post('', { ...opts, 'Sec-Fetch-Site': 'same-site' }), unreachable)).status, 403);
  assert.equal((await startGoogleAuth(post('', { ...opts, Origin: 'https://other.invalid' }), unreachable)).status, 403);
  for (const providerResponse of [
    () => Response.json({ url: authorize }),
    () => Response.json({ url: authorize.replace('S256', 'plain') }, { headers: { 'Set-Cookie': challenge } }),
    () => Response.json({ url: authorize.replace('neon.synthetic.test', 'other.invalid') }, { headers: { 'Set-Cookie': challenge } }),
    () => new Response(null, { status: 302, headers: { Location: 'https://other.invalid/', 'Set-Cookie': challenge } }),
    () => new Response(null, { status: 503 }),
  ]) {
    const response = await startGoogleAuth(post(''), providerResponse);
    assert.equal(response.status, 503);
    assert.deepEqual(response.headers.getSetCookie(), []);
  }
});

test('Google callback distinguishes cancellation, missing flow and consumed verifier', async t => {
  settings(t);
  const { callback, cookie } = await flowFor('trial=48h&product=ledger');
  const cancelled = new URL(callback);
  cancelled.searchParams.set('error', 'access_denied');
  const stop = await finishGoogleAuth(new Request(cancelled, { headers: { Cookie: cookie } }), () => assert.fail('cancel'));
  assert.match(stop.headers.get('Location'), /product=ledger&google=cancelled$/);
  assert.ok(stop.headers.getSetCookie().every(value => /Max-Age=0/.test(value)));
  callback.searchParams.set('neon_auth_session_verifier', 'synthetic-verifier');
  const absent = await finishGoogleAuth(new Request(callback), () => assert.fail('no challenge'));
  assert.match(absent.headers.get('Location'), /google=invalid$/);
  assert.deepEqual(absent.headers.getSetCookie(), []);
  const consumed = await finishGoogleAuth(new Request(callback, { headers: { Cookie: cookie } }), () => new Response(null, { status: 401 }));
  assert.match(consumed.headers.get('Location'), /product=ledger&google=invalid$/);
  assert.ok(consumed.headers.getSetCookie().every(value => !value.includes('session_token')));
});

test('Google callback requires verified matching identity and a newly issued cookie', async t => {
  settings(t);
  const { callback, cookie } = await flowFor('returnTo=https%3A%2F%2Fother.invalid');
  callback.searchParams.set('neon_auth_session_verifier', 'synthetic-verifier');
  const request = new Request(callback, { headers: { Cookie: cookie } });
  for (const response of [
    Response.json(activeSession()),
    Response.json({ ...activeSession(), user: { id: userId, emailVerified: false } }, { headers: { 'Set-Cookie': upstreamSession } }),
    Response.json({ ...activeSession(), session: { userId: 'other' } }, { headers: { 'Set-Cookie': upstreamSession } }),
  ]) assert.match((await finishGoogleAuth(request, () => response)).headers.get('Location'), /google=invalid$/);
  const valid = await finishGoogleAuth(request, () => Response.json(activeSession(), { headers: { 'Set-Cookie': upstreamSession } }));
  assert.equal(valid.headers.get('Location'), '/app/kernel/');
});

test('Google accepts the branch social-init endpoint and both Neon challenge cookie names', async t => {
  settings(t);
  const init = `${provider}/sign-in/social/init?token=one-time-fixture`;
  const legacy = '__Secure-neon-auth.session_challange=legacy-fixture';
  const headers = new Headers();
  headers.append('Set-Cookie', challenge);
  headers.append('Set-Cookie', legacy);
  let callback;
  const started = await startGoogleAuth(post('returnTo=%2Fdemo%2Fgovernance%2F'), async (_url, request) => {
    callback = new URL(JSON.parse(request.body).callbackURL);
    return Response.json({ url: init }, { headers });
  });
  assert.equal(started.status, 200);
  assert.equal((await started.json()).url, init);
  callback.searchParams.set('neon_auth_session_verifier', 'fixture');
  const cookie = started.headers.getSetCookie().map(raw => raw.split(';', 1)[0]).join('; ');
  const finished = await finishGoogleAuth(new Request(callback, { headers: { Cookie: cookie } }), async (_url, request) => {
    assert.equal(request.headers.get('cookie'), `${challenge}; ${legacy}`);
    return Response.json(activeSession(), { headers: { 'Set-Cookie': upstreamSession } });
  });
  assert.equal(finished.headers.get('location'), '/demo/governance/');
  for (const url of [init + '&token=second', init.replace('/init?', '/other?'), init.replace('/neondb/', '/otherdb/'), init.replace('neon.synthetic.test', 'other.invalid')]) {
    const rejected = await startGoogleAuth(post(''), () => Response.json({ url }, { headers }));
    assert.equal(rejected.status, 503, url);
  }
  headers.append('Set-Cookie', challenge);
  const duplicate = await startGoogleAuth(post(''), () => Response.json({ url: init }, { headers }));
  assert.equal(duplicate.status, 503);
});
