// T-09 — the public measurement status must answer the real contract.
//
// This boots the built Node origin (the same process the domain runs behind
// T-01) instead of asserting the source text, so a 404, a canonical redirect or
// a missing field all fail the test. Set MEASUREMENT_STATUS_LIVE_URL to run the
// same assertions against a deployed host (it fails on 404 there too):
//   MEASUREMENT_STATUS_LIVE_URL=https://brightai.live/api/measurement-status \
//     node --test tests/measurement-status-contract.test.mjs
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { responseSchemas } from '../src/server/api/response-schemas.mjs';
import { MEASUREMENT_PROPERTY } from '../src/server/observability/measurement-status.mjs';

const contract = responseSchemas['GET /api/measurement-status'];
let server;
let base;

function startServer(extraEnv = {}) {
  const child = spawn(process.execPath, ['scripts/server.mjs'], {
    env: {
      PATH: process.env.PATH, HOST: '127.0.0.1', PORT: '0', NODE_ENV: 'production',
      AIGAS_APP_ENABLED: 'true', ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Local status server start timed out')), 15000);
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`Local status server exited (${code})`)); });
    child.stderr.on('data', chunk => process.stderr.write(chunk));
    child.stdout.on('data', chunk => {
      const match = /listening on 127\.0\.0\.1:(\d+)/.exec(chunk.toString());
      if (!match || match[1] === '0') return;
      clearTimeout(timer);
      resolve({ child, origin: `http://127.0.0.1:${match[1]}` });
    });
  });
}

before(async () => {
  const started = await startServer();
  server = started.child;
  base = started.origin;
});

after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    server.kill();
    await once(server, 'exit');
  }
});

function assertContract(body, expectedEnabled) {
  const parsed = contract.parse(body);
  assert.equal(parsed.enabled, expectedEnabled);
  assert.equal(parsed.status, expectedEnabled ? 'enabled' : 'paused');
  assert.equal(parsed.property, MEASUREMENT_PROPERTY);
  const checkedAt = Date.parse(parsed.checkedAt);
  assert.equal(Number.isFinite(checkedAt), true);
  // The timestamp is the server's answer time, not a build constant.
  assert.ok(Math.abs(Date.now() - checkedAt) < 120000, 'checkedAt must be current');
  return parsed;
}

test('GET answers the status contract at both spellings without a redirect', async () => {
  for (const path of ['/api/measurement-status', '/api/measurement-status/']) {
    const response = await fetch(base + path, { redirect: 'manual' });
    assert.equal(response.status, 200, `${path} must be 200, not a redirect or 404`);
    assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/);
    assertContract(await response.json(), true);
  }
});

test('HEAD projects the same status with no body', async () => {
  for (const path of ['/api/measurement-status', '/api/measurement-status/']) {
    const response = await fetch(base + path, { method: 'HEAD', redirect: 'manual' });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
    assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
  }
});

test('an unexpected query is refused instead of returning a drifted document', async () => {
  const response = await fetch(`${base}/api/measurement-status/?tenant=1`);
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('x-aigas-error-contract'), 'aigas-error-v2');
  const body = await response.json();
  assert.equal(body.code, 'INVALID_REQUEST');
});

test('the kill switch turns the same contract paused without changing its shape', async () => {
  const started = await startServer({ AIGAS_GA4_KILL_SWITCH: 'true' });
  try {
    const response = await fetch(`${started.origin}/api/measurement-status`);
    assert.equal(response.status, 200);
    assertContract(await response.json(), false);
  } finally {
    started.child.kill();
    await once(started.child, 'exit');
  }
});

test('a deployed target answers the same contract', { skip: !process.env.MEASUREMENT_STATUS_LIVE_URL }, async () => {
  const url = process.env.MEASUREMENT_STATUS_LIVE_URL;
  const response = await fetch(url, { redirect: 'manual' });
  assert.equal(response.status, 200, `${url} must not 404 or redirect`);
  assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
  const body = await response.json();
  contract.parse(body);
  assert.equal(body.property, MEASUREMENT_PROPERTY);
  assert.equal(Number.isFinite(Date.parse(body.checkedAt)), true);
});
