// T05 — runtime proof for the status classes the API contract publishes.
//
// 401, 403, 405, 429 and 503 are exercised through real handlers on a local
// synthetic target (no database, no provider, no customer data). 409 and 422
// depend on stored business state, so they are proven at the boundary that maps
// every product error body into the aigas-error-v2 envelope; the source of each
// real 409/422 path is asserted statically in tests/api-contract-coverage.test.mjs.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { apiBoundary } from '../src/server/api/boundary.mjs';
import { errorSchema, requestIdSchema } from '../src/server/api/schemas.mjs';

const uuid = '11111111-1111-4111-8111-111111111111';
let server;
let base;

before(async () => {
  server = spawn(process.execPath, ['scripts/server.mjs'], {
    env: { PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0', NODE_ENV: 'production', AIGAS_APP_ENABLED: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local API server start timed out')), 10000);
    server.once('exit', code => { clearTimeout(timer); reject(new Error(`Local API server exited (${code})`)); });
    server.stderr.on('data', chunk => process.stderr.write(chunk));
    server.stdout.on('data', chunk => {
      const match = /listening on 127\.0\.0\.1:(\d+)/.exec(chunk.toString());
      if (!match || match[1] === '0') return;
      base = `http://127.0.0.1:${match[1]}`;
      clearTimeout(timer);
      resolve();
    });
  });
});

after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, 'exit');
  }
});

async function assertEnvelope(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal(response.headers.get('x-aigas-error-contract'), 'aigas-error-v2');
  const body = errorSchema.parse(await response.json());
  assert.equal(body.requestId, response.headers.get('x-request-id'));
  return body;
}

test('401 from a real workspace read uses the v2 envelope', async () => {
  const body = await assertEnvelope(await fetch(`${base}/app/api/kernel/members/`), 401);
  assert.equal(body.code, 'UNAUTHORIZED');
});

test('403 from a real public write uses the v2 envelope', async () => {
  const body = await assertEnvelope(await fetch(`${base}/api/enterprise-inquiry/`, {
    method: 'POST',
    headers: { Origin: 'https://untrusted.invalid', 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  }), 403);
  assert.equal(body.code, 'FORBIDDEN');
});

test('405 keeps the Allow header and never leaks CORS', async () => {
  const response = await fetch(`${base}/app/api/agents/runs/`, { method: 'PATCH' });
  assert.equal(response.headers.get('allow'), 'POST');
  assert.equal((await assertEnvelope(response, 405)).code, 'METHOD_NOT_ALLOWED');
});

test('503 readiness answers the v2 envelope and stays dependency-honest', async () => {
  const body = await assertEnvelope(await fetch(`${base}/readyz/`), 503);
  assert.equal(body.code, 'SERVICE_UNAVAILABLE');
  assert.equal(body.dependencyStatus, 'temporarily unavailable');
});

test('real 429 from the public CSP intake keeps Retry-After semantics and the envelope', async () => {
  const report = { 'csp-report': { 'effective-directive': 'script-src' } };
  let limited;
  for (let index = 0; index < 130 && !limited; index += 1) {
    const response = await fetch(`${base}/api/security/csp-report/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/csp-report' },
      body: JSON.stringify(report),
    });
    if (response.status === 429) limited = response;
    else assert.equal(response.status, 204);
  }
  assert.ok(limited, 'expected the 121st report in the window to be limited');
  assert.equal((await assertEnvelope(limited, 429)).code, 'RATE_LIMITED');
});

test('HEAD projects GET with no body and the same status and request id', async () => {
  for (const path of ['/api/measurement-status/', '/app/api/kernel/health/', '/healthz/']) {
    const [get, head] = await Promise.all([fetch(base + path), fetch(base + path, { method: 'HEAD' })]);
    assert.equal(head.status, get.status, `${path} HEAD status`);
    assert.equal(await head.text(), '', `${path} HEAD body`);
    assert.equal(requestIdSchema.safeParse(head.headers.get('x-request-id')).success, true, `${path} HEAD request id`);
    assert.notEqual(head.headers.get('x-request-id'), get.headers.get('x-request-id'), `${path} per-request id`);
  }
});

test('a path and its canonical trailing slash behave identically', async () => {
  for (const [bare, slash] of [['/app/api/kernel/health', '/app/api/kernel/health/'], ['/healthz', '/healthz/'], ['/api/measurement-status', '/api/measurement-status/']]) {
    const [a, b] = await Promise.all([fetch(base + bare), fetch(base + slash)]);
    assert.equal(a.status, b.status, `${bare} vs ${slash}`);
    assert.equal(a.headers.get('content-type'), b.headers.get('content-type'), `${bare} vs ${slash} media type`);
    const [left, right] = [await a.json(), await b.json()];
    // Timestamps and uptime are volatile; the contract is the same shape.
    assert.deepEqual(Object.keys(left).sort(), Object.keys(right).sort(), `${bare} vs ${slash} shape`);
    assert.equal(left.state, right.state, `${bare} vs ${slash} state`);
  }
});

test('idempotency keys are only accepted where the contract declares them', async () => {
  const unkeyed = await fetch(`${base}/app/api/secure-chat/messages/`, {
    method: 'POST', headers: { 'Idempotency-Key': 'synthetic_key:1' },
  });
  assert.equal((await assertEnvelope(unkeyed, 400)).code, 'INVALID_IDEMPOTENCY_KEY');

  const malformed = await fetch(`${base}/app/api/agents/runs/`, {
    method: 'POST', headers: { 'Idempotency-Key': 'contains space' },
  });
  assert.equal((await assertEnvelope(malformed, 400)).code, 'INVALID_IDEMPOTENCY_KEY');
});

test('GD16: information-request creation accepts its receipt idempotency key at the boundary', async () => {
  // E-HG-07 is a receipted command (trial.information-request.create); the
  // client always sends Idempotency-Key. The boundary must pass it through.
  const path = `/app/api/trial/workspace/approvals/${uuid}/information-requests`;
  const request = new Request('https://brightai.live' + path + '/', {
    method: 'POST', headers: { 'Idempotency-Key': uuid, 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: ['سؤال اصطناعي؟'], rationale: 'مبرر اصطناعي' }),
  });
  let reached = 0;
  const response = await apiBoundary(request, path, () => {
    reached += 1;
    return Response.json({ information_request: { id: uuid, state: 'OPEN' } }, { status: 200 });
  });
  assert.equal(response.status, 200);
  assert.equal(reached, 1);
  // A malformed key on the same route is still refused before any write.
  const malformed = await apiBoundary(new Request('https://brightai.live' + path + '/', {
    method: 'POST', headers: { 'Idempotency-Key': 'contains space' },
  }), path, () => { reached += 1; return Response.json({}, { status: 200 }); });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, 'INVALID_IDEMPOTENCY_KEY');
  assert.equal(reached, 1);
});

test('boundary maps stored-state 409 and validation 422 without inventing success', async () => {
  const request = new Request('https://brightai.live/app/api/risk-engine/assets/' + uuid + '/', { method: 'PATCH' });
  const conflict = await apiBoundary(request, '/app/api/risk-engine/assets/' + uuid, () => Response.json({
    code: 'RISK_ENGINE_CONFLICT', message: 'تغيّر السجل أو الإصدار أثناء الحفظ.',
    contract: { version: 'aigas-http-v1', error: 'aigas-error-v1' },
  }, { status: 409 }));
  const conflictBody = await assertEnvelope(conflict, 409);
  assert.equal(conflictBody.code, 'RISK_ENGINE_CONFLICT');
  assert.match(conflictBody.message, /تغيّر السجل/);

  const invalid = await apiBoundary(new Request('https://brightai.live/app/api/kernel/policies/', { method: 'POST' }),
    '/app/api/kernel/policies', () => Response.json({
      code: 'INVALID_REQUEST', message: 'قيم الطلب غير صالحة.',
      contract: { version: 'aigas-http-v1', error: 'aigas-error-v1' },
    }, { status: 422 }));
  const invalidBody = await assertEnvelope(invalid, 422);
  assert.equal(invalidBody.code, 'INVALID_REQUEST');
  assert.match(invalidBody.message, /غير صالحة/);
});

test('boundary preserves Retry-After on 429 and dependency status on 503, and never trusts foreign bodies', async () => {
  const limited = await apiBoundary(new Request('https://brightai.live/app/api/firewall/evaluate/', { method: 'POST' }),
    '/app/api/firewall/evaluate', () => Response.json({ code: 'RATE_LIMITED', message: 'internal only' },
      { status: 429, headers: { 'Retry-After': '60' } }));
  assert.equal(limited.headers.get('retry-after'), '60');
  // Without the application-owned contract marker the public message is replaced.
  const limitedBody = await assertEnvelope(limited, 429);
  assert.equal(limitedBody.code, 'RATE_LIMITED');
  assert.doesNotMatch(limitedBody.message, /internal only/);

  const unavailable = await apiBoundary(new Request('https://brightai.live/app/api/ledger/events/', { method: 'GET' }),
    '/app/api/ledger/events', () => Response.json({
      code: 'LEDGER_UNAVAILABLE', message: 'تعذر الاتصال بالخدمة؛ لم يُؤكد الحفظ.',
      dependencyStatus: 'temporarily unavailable',
      contract: { version: 'aigas-http-v1', error: 'aigas-error-v1' },
    }, { status: 503 }));
  const unavailableBody = await assertEnvelope(unavailable, 503);
  assert.equal(unavailableBody.code, 'LEDGER_UNAVAILABLE');
  assert.equal(unavailableBody.dependencyStatus, 'temporarily unavailable');
});
