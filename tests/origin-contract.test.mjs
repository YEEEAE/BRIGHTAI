import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { request } from 'node:http';
import net from 'node:net';
import {
  canonicalNodeService,
  canonicalOrigin,
  evaluateOriginContract,
  evaluateOriginService,
  parseNodeServices,
} from '../src/shared/origin-contract.mjs';

// Regression coverage for F-01 / T-01: the public domain was bound to a static
// site (brightai-4x39) while the Node candidate (brightai-production) served a
// different commit than GitHub. The acceptance condition is that exactly one
// Node origin is admissible, that /healthz and /readyz agree with the candidate
// commit over GET and HEAD, and that /app/ is not a 404 — proven before any DNS
// binding, not after a visitor reports it.

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const BLUEPRINT = readFileSync(new URL('../render.yaml', import.meta.url), 'utf8');
const ENTRY = fileURLToPath(new URL('../dist/server/entry.mjs', import.meta.url));
const BUILT = existsSync(ENTRY);

// The candidate commit observed on the Render service at diagnosis time, and the
// repository HEAD at the same time. They differ; the contract must say so.
const CANDIDATE_COMMIT = 'a9f19598c3e99087525bb84f3ce463decf250ede';
const REPO_COMMIT = '94fd6f33481ea2b6000a7befacdca79cb06cb455';
const CANONICAL = canonicalOrigin(canonicalNodeService(BLUEPRINT));

function observed(commit, { service = CANONICAL.service, app = 503 } = {}) {
  return {
    healthz: {
      get: { status: 200, contentType: 'application/json; charset=utf-8', body: { status: 'ok', version: '2.0.0', commit } },
      head: { status: 200, contentType: 'application/json; charset=utf-8' },
    },
    readyz: {
      get: {
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: {
          schema: 1,
          version: '2.0.0',
          commit,
          status: 'ready',
          state: 'ready',
          service: { id: 'srv-fixture', name: service, type: 'web' },
          release: { commit, consistent: true },
        },
      },
      head: { status: 200, contentType: 'application/json; charset=utf-8' },
    },
    app: { get: { status: app }, head: { status: app } },
  };
}

function evaluate(options = {}) {
  return evaluateOriginContract({
    expectedCommit: CANDIDATE_COMMIT,
    canonical: CANONICAL,
    host: CANONICAL.host,
    observed: observed(CANDIDATE_COMMIT),
    appState: 'any',
    plannedDnsTargets: [CANONICAL.host],
    requireDns: true,
    ...options,
  });
}

test('render.yaml declares exactly one Node origin', () => {
  const services = parseNodeServices(BLUEPRINT);
  assert.equal(services.length, 1, 'a second Node service would be a second origin');
  assert.equal(services[0].name, 'brightai-production');
  assert.equal(services[0].runtime, 'node');
  assert.equal(services[0].healthCheckPath, '/readyz/');
  assert.deepEqual(CANONICAL, {
    service: 'brightai-production',
    host: 'brightai-production.onrender.com',
    origin: 'https://brightai-production.onrender.com',
  });
  assert.match(BLUEPRINT, /AIGAS_REQUIRE_CANONICAL_ORIGIN\s*\n\s+value: "true"/u);
});

test('an ambiguous blueprint fails closed instead of guessing the origin', () => {
  assert.throws(() => canonicalNodeService('services: []\n'), /RENDER_BLUEPRINT_INVALID:expected_one_node_service,found=0/u);
  const two = [
    'services:',
    '  - type: web',
    '    runtime: node',
    '    name: brightai-production',
    '  - type: web',
    '    runtime: node',
    '    name: brightai-second',
    '',
  ].join('\n');
  assert.throws(() => canonicalNodeService(two), /found=2/u);
  // A static site is not a Node origin even when it is the only service.
  const staticOnly = ['services:', '  - type: web', '    runtime: static', '    name: brightai-4x39', ''].join('\n');
  assert.throws(() => canonicalNodeService(staticOnly), /found=0/u);
});

test('the measured incident is blocked: static origin and 404 probes', () => {
  const verdict = evaluate({
    host: 'brightai-4x39.onrender.com',
    observed: {
      healthz: {
        get: { status: 404, contentType: 'text/html; charset=utf-8', body: null },
        head: { status: 404, contentType: 'text/html; charset=utf-8' },
      },
      readyz: {
        get: { status: 404, contentType: 'text/html; charset=utf-8', body: null },
        head: { status: 404, contentType: 'text/html; charset=utf-8' },
      },
      app: { get: { status: 404 }, head: { status: 404 } },
    },
    plannedDnsTargets: ['brightai-4x39.onrender.com'],
  });
  assert.equal(verdict.allowed, false, 'a static origin must never receive the domain');
  for (const reason of ['ORIGIN_HOST_NOT_CANONICAL', 'SURFACE_404', 'APP_SURFACE_404', 'DNS_TARGET_DRIFT']) {
    assert.ok(verdict.reasons.includes(reason), `expected ${reason} in ${verdict.reasons.join(',')}`);
  }
  assert.equal(verdict.checks.find(check => check.id === 'healthz.get').ok, false);
  assert.equal(verdict.checks.find(check => check.id === 'app.get').ok, false);
});

test('the candidate origin is allowed only when SHA, service and entry surface agree', () => {
  const allowed = evaluate();
  assert.equal(allowed.allowed, true, allowed.reasons.join(','));
  assert.deepEqual(allowed.reasons, []);
  assert.equal(allowed.checks.every(check => check.ok), true);

  // Candidate commit differs from the repository HEAD: blocked, and named.
  const stale = evaluate({ expectedCommit: REPO_COMMIT });
  assert.equal(stale.allowed, false);
  assert.ok(stale.reasons.includes('COMMIT_MISMATCH'), stale.reasons.join(','));

  // A second Node service answering readiness is a second origin.
  const second = evaluate({ observed: observed(CANDIDATE_COMMIT, { service: 'brightai-second' }) });
  assert.equal(second.allowed, false);
  assert.ok(second.reasons.includes('ORIGIN_SERVICE_MISMATCH'));

  // Inconsistent release evidence is never a pass.
  const inconsistent = observed(CANDIDATE_COMMIT);
  inconsistent.readyz.get.body.release.consistent = false;
  assert.ok(evaluate({ observed: inconsistent }).reasons.includes('RELEASE_INCONSISTENT'));

  // /app/ 404 is the reported symptom and must stay a failure even with 200 probes.
  const appMissing = observed(CANDIDATE_COMMIT, { app: 404 });
  const appVerdict = evaluate({ observed: appMissing });
  assert.equal(appVerdict.allowed, false);
  assert.ok(appVerdict.reasons.includes('APP_SURFACE_404'));

  // HEAD is checked as well: a redirect on HEAD would bypass the check.
  const headRedirect = observed(CANDIDATE_COMMIT);
  headRedirect.healthz.head = { status: 301, contentType: 'text/html', location: '/healthz/' };
  assert.ok(evaluate({ observed: headRedirect }).reasons.includes('PROBE_CONTRACT'));
});

test('a bind without the intended CNAME target is not verifiable', () => {
  const verdict = evaluate({ plannedDnsTargets: [] });
  assert.equal(verdict.allowed, false);
  assert.ok(verdict.reasons.includes('DNS_EVIDENCE_MISSING'));
});

test('an explicit portal state is enforced, the default only rejects 404', () => {
  assert.equal(evaluate({ observed: observed(CANDIDATE_COMMIT, { app: 200 }) }).allowed, true);
  const disabled = evaluate({ observed: observed(CANDIDATE_COMMIT, { app: 200 }), appState: 'disabled' });
  assert.equal(disabled.allowed, false, 'a disabled portal must answer 503, not 200');
  assert.ok(disabled.reasons.includes('APP_STATE_MISMATCH'));
  assert.equal(evaluate({ observed: observed(CANDIDATE_COMMIT), appState: 'disabled' }).allowed, true);
  const enabled = evaluate({ observed: observed(CANDIDATE_COMMIT, { app: 302 }), appState: 'enabled' });
  assert.equal(enabled.allowed, true, 'an enabled portal may redirect to login');
});

test('the process identity guard is inert off-platform and fails closed on a second service', () => {
  const blueprint = ['services:', '  - type: web', '    runtime: node', '    name: brightai-production', ''].join('\n');
  assert.equal(evaluateOriginService({ blueprintText: blueprint, observedService: undefined, required: true }).enforced, false);
  const canonical = evaluateOriginService({ blueprintText: blueprint, observedService: 'brightai-production', required: true });
  assert.equal(canonical.enforced, true);
  assert.equal(canonical.mismatch, false);
  const second = evaluateOriginService({ blueprintText: blueprint, observedService: 'brightai-4x39', required: true });
  assert.equal(second.mismatch, true);
  assert.equal(second.reason, 'ORIGIN_SERVICE_MISMATCH');
  // Opt-in: without the flag the guard reports but does not fail.
  assert.equal(evaluateOriginService({ blueprintText: blueprint, observedService: 'brightai-4x39', required: false }).mismatch, false);
  assert.equal(evaluateOriginService({ blueprintText: null, observedService: 'brightai-4x39', required: true }).canonical, null);
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function runServer(env, timeoutMs = 15000) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['scripts/server.mjs'], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '0',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

test('the Node entry point refuses to serve from a second Node origin', { skip: BUILT ? false : 'run `npm run build` first: dist/server/entry.mjs is missing' }, async () => {
  const rejected = await runServer({
    AIGAS_REQUIRE_CANONICAL_ORIGIN: 'true',
    RENDER_SERVICE_NAME: 'brightai-4x39',
  });
  assert.equal(rejected.code, 1, 'a second Node origin must not start');
  assert.match(rejected.stderr, /ORIGIN_SERVICE_MISMATCH:brightai-4x39!=brightai-production/u);
});

test('the canonical Node origin still starts with the guard enabled', { skip: BUILT ? false : 'run `npm run build` first: dist/server/entry.mjs is missing' }, async () => {
  const port = await freePort();
  const child = spawn(process.execPath, ['scripts/server.mjs'], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      AIGAS_REQUIRE_CANONICAL_ORIGIN: 'true',
      RENDER_SERVICE_NAME: 'brightai-production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.resume();
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitFor(base);
    const response = await new Promise((resolve, reject) => {
      request(`${base}/healthz/`, { method: 'GET' }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }).on('error', reject).end();
    });
    assert.equal(response.status, 200);
    assert.equal(JSON.parse(response.body).status, 'ok');
    assert.match(stdout, /origin=brightai-production/u);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
  }
});

async function waitFor(base, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await fetch(`${base}/healthz/`, { redirect: 'manual' });
      return;
    } catch {
      if (Date.now() > deadline) throw new Error(`server did not answer ${base}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}
