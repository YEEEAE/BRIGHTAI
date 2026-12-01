// T19 negative tests — HTTP boundary, CSRF/origin, IDOR, SQL binding, XSS headers,
// caching and error-body leakage.
//
// Synthetic requests only. Every case proves a refusal or a stripped capability;
// none of them needs a database, a browser or a network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiBoundary } from '../src/server/api/boundary.mjs';
import { hasTrustedApiOrigin } from '../src/server/api/origin.mjs';
import { assertReferenceTenant, productGrants } from '../src/server/kernel/access.mjs';
import { applySecurityPolicy } from '../src/server/observability/security-policy.mjs';
import { request, useEnv, TENANT_A, TENANT_B } from './helpers/security-env.mjs';

const base = 'https://brightai.live';
const json = body => Response.json(body, { status: 200 });

test('unknown routes and unsupported methods are refused with the API contract', async () => {
  const missing = await apiBoundary(request(`${base}/app/api/does-not-exist/`), '/app/api/does-not-exist', () => json({ ok: true }));
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('X-AIGAS-Error-Contract'), 'aigas-error-v2');
  assert.equal(missing.headers.get('Cache-Control'), 'no-store');
  const body = await missing.json();
  assert.equal(body.code, 'NOT_FOUND');
  assert.match(body.requestId, /^[0-9a-f-]{36}$/);

  const wrongMethod = await apiBoundary(request(`${base}/app/api/kernel/`, { method: 'PUT' }), '/app/api/kernel', () => json({ ok: true }));
  assert.equal(wrongMethod.status, 405);
  assert.ok(wrongMethod.headers.get('Allow').includes('GET'));
});

test('unknown, repeated or malformed query parameters are refused', async () => {
  const unknown = await apiBoundary(request(`${base}/app/api/ledger/events/?tenant=other`), '/app/api/ledger/events', () => json({ ok: true }));
  assert.equal(unknown.status, 400);
  assert.equal((await unknown.json()).code, 'INVALID_REQUEST');

  const repeated = await apiBoundary(request(`${base}/app/api/ledger/events/?page=1&page=2`), '/app/api/ledger/events', () => json({ ok: true }));
  assert.equal(repeated.status, 400);

  const injected = await apiBoundary(
    request(`${base}/app/api/ledger/events/?page=1%27%20OR%201%3D1--`), '/app/api/ledger/events', () => json({ ok: true }));
  assert.equal(injected.status, 400, 'a quote-shaped value must not reach the handler');
});

test('an idempotency key is accepted only on the routes that define one', async () => {
  const stray = await apiBoundary(
    request(`${base}/app/api/ledger/events/`, { method: 'POST', headers: { 'Idempotency-Key': 'synthetic-key' }, body: '{}' }),
    '/app/api/ledger/events', () => json({ ok: true }));
  assert.equal(stray.status, 400);
  assert.equal((await stray.json()).code, 'INVALID_IDEMPOTENCY_KEY');
});

test('handler responses cannot open CORS or skip no-store caching', async () => {
  const leaked = await apiBoundary(request(`${base}/app/api/kernel/`), '/app/api/kernel', () => new Response('{"ok":true}', {
    status: 200,
    headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Credentials': 'true' },
  }));
  assert.equal(leaked.headers.get('Access-Control-Allow-Origin'), null);
  assert.equal(leaked.headers.get('Access-Control-Allow-Credentials'), null);
  assert.equal(leaked.headers.get('Cache-Control'), 'no-store');
  assert.equal(leaked.headers.get('CDN-Cache-Control'), 'no-store');

  // A route that publishes its own caching decision keeps it.
  const cached = await apiBoundary(request(`${base}/api/trial-availability/`), '/api/trial-availability', () => new Response('{}', {
    status: 200, headers: { 'Cache-Control': 'public, max-age=60' },
  }));
  assert.equal(cached.headers.get('Cache-Control'), 'public, max-age=60');
});

test('an application error body cannot leak an internal message or stack', async () => {
  const status = 500;
  const owned = await apiBoundary(request(`${base}/app/api/kernel/`), '/app/api/kernel', () => Response.json({
    contract: { error: 'aigas-error-v1' },
    code: 'DB_UNAVAILABLE',
    message: 'postgres://user:secret@db.internal:5432 failed at /srv/app/src/db.mjs:42',
  }, { status }));
  const body = await owned.json();
  // The owned code is kept; the raw message loses its secret and stack detail.
  assert.equal(body.code, 'DB_UNAVAILABLE');
  assert.equal(JSON.stringify(body).includes('secret'), false);
  assert.equal(JSON.stringify(body).includes('srv/app'), false);

  const multiline = await apiBoundary(request(`${base}/app/api/kernel/`), '/app/api/kernel', () => Response.json({
    contract: { error: 'aigas-error-v1' },
    code: 'DB_UNAVAILABLE',
    message: 'DatabaseError: synthetic failure\n    at /srv/app/src/db.mjs:42:9\n    at async handler',
  }, { status }));
  const refused = await multiline.json();
  assert.equal(refused.code, 'DB_UNAVAILABLE');
  assert.equal(JSON.stringify(refused).includes('db.mjs'), false);
  assert.equal(JSON.stringify(refused).includes('at async'), false);

  const unowned = await apiBoundary(request(`${base}/app/api/kernel/`), '/app/api/kernel', () => Response.json({
    error: 'synthetic internal detail', message: 'stack trace goes here',
  }, { status }));
  const safe = await unowned.json();
  assert.equal(JSON.stringify(safe).includes('stack trace'), false);
  assert.equal(safe.code, 'REQUEST_FAILED');
});

test('a thrown handler error is a generic 500, never the thrown value', async () => {
  const thrown = await apiBoundary(request(`${base}/app/api/kernel/`), '/app/api/kernel', () => {
    const error = new Error('synthetic-secret-value');
    error.code = 'ETIMEDOUT';
    throw error;
  });
  assert.equal(thrown.status, 500);
  const text = await thrown.text();
  assert.equal(text.includes('synthetic-secret-value'), false);
  assert.equal(text.includes('ETIMEDOUT'), false);
});

test('cross-tenant references are a conflict, never a replay', async t => {
  useEnv(t, { NODE_ENV: 'test' });
  const foreignDb = { query: async () => ({ rowCount: 1, rows: [] }) };
  await assert.rejects(assertReferenceTenant(foreignDb, TENANT_A, 'firewall_request', TENANT_B), { code: 'REFERENCE_TENANT_CONFLICT', status: 409 });

  const ownDb = { query: async () => ({ rowCount: 0, rows: [] }) };
  assert.equal(await assertReferenceTenant(ownDb, TENANT_A, 'firewall_request', TENANT_B), undefined);

  await assert.rejects(assertReferenceTenant(ownDb, TENANT_A, 'unknown_kind', TENANT_B), { code: 'REFERENCE_GUARD_UNAVAILABLE', status: 503 });
  await assert.rejects(assertReferenceTenant(ownDb, TENANT_A, 'firewall_request', 'not-a-uuid'), { code: 'INVALID_REFERENCE', status: 400 });

  // A guard that cannot run must stop the write instead of allowing it.
  const brokenDb = { query: async () => { throw new Error('synthetic connection reset'); } };
  await assert.rejects(assertReferenceTenant(brokenDb, TENANT_A, 'firewall_request', TENANT_B), { code: 'REFERENCE_GUARD_UNAVAILABLE', status: 503 });
});

test('identifier lookups bind parameters and never interpolate request values', async () => {
  const seen = [];
  const db = { query: async (sql, params) => { seen.push({ sql, params }); return { rowCount: 0, rows: [] }; } };
  await assertReferenceTenant(db, TENANT_A, 'firewall_request', TENANT_B);
  assert.equal(seen.length, 1);
  assert.ok(seen[0].sql.includes('$1') && seen[0].sql.includes('$2'));
  assert.ok(!seen[0].sql.includes(TENANT_A));
  assert.ok(!seen[0].sql.includes(TENANT_B));
  assert.deepEqual(seen[0].params, [TENANT_B, TENANT_A]);

  const grants = await productGrants(db, TENANT_A);
  assert.deepEqual(grants, []);
  assert.ok(seen[1].sql.includes('$1'));
  assert.ok(!seen[1].sql.includes(TENANT_A));
  assert.deepEqual(seen[1].params, [TENANT_A, null]);

  // A crafted tenant string never becomes SQL: it is refused before any query.
  const before = seen.length;
  await assert.rejects(productGrants(db, "1; DROP TABLE public.aigas_product_grants; --"), { code: 'INVALID_WORKSPACE' });
  assert.equal(seen.length, before);
});

test('security headers keep script-src free of unsafe-eval and inline scripts', () => {
  const publicPage = new Headers();
  applySecurityPolicy(publicPage, false, { secureTransport: true });
  const csp = publicPage.get('Content-Security-Policy');
  assert.ok(!csp.includes('unsafe-eval'), 'no eval');
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'no inline scripts');
  assert.equal(publicPage.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(publicPage.get('Strict-Transport-Security'), 'max-age=15552000');

  const confidential = new Headers();
  applySecurityPolicy(confidential, true, { confidential: true, secureTransport: true });
  const portalCsp = confidential.get('Content-Security-Policy');
  assert.ok(portalCsp.includes("connect-src 'self'"), 'no third-party collection');
  assert.ok(portalCsp.includes("frame-ancestors 'none'"), 'no framing of a private surface');
  assert.ok(portalCsp.includes("style-src-attr 'none'"));
  assert.equal(confidential.get('X-Frame-Options'), 'DENY');
  assert.equal(confidential.get('Referrer-Policy'), 'no-referrer');
});

test('CSRF: a trusted origin is required and a foreign one is refused for form posts', async t => {
  useEnv(t, { AIGAS_API_ORIGINS: undefined });
  const crossSite = request(`${base}/app/api/kernel/`, {
    method: 'POST', headers: { Origin: 'https://evil.test', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'a=b',
  });
  assert.equal(hasTrustedApiOrigin(crossSite), false);

  const sameOrigin = request(`${base}/app/api/kernel/`, {
    method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(hasTrustedApiOrigin(sameOrigin), true);

  // Production: an allowlisted extra origin still has to be explicit in deployment config.
  useEnv(t, { NODE_ENV: 'production', AIGAS_API_ORIGINS: 'https://preview.synthetic.test' });
  assert.equal(hasTrustedApiOrigin(request('https://preview.synthetic.test/app/api/kernel/', { headers: { Origin: 'https://preview.synthetic.test' } })), true);
  assert.equal(hasTrustedApiOrigin(request('https://preview.synthetic.test/app/api/kernel/', { headers: { Origin: 'https://brightai.live' } })), false,
    'an origin is only valid for its own host');
});
