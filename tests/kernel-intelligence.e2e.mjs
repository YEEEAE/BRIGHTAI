// KERNEL-INTELLIGENCE-E2E-001 — Comprehensive local acceptance for Kernel
// advisory workflow intelligence.
//
// Proves the real authenticated Astro server, local PostgreSQL 18 runtime role,
// Ledger evidence, quota accounting, unified intelligence gateway, synthetic
// scenario provenance, strict output validation, deterministic rich output,
// explicit browser action, tenant isolation, revision-aware caching and duplicate
// inference prevention. In default mode the provider transport is a local
// deterministic stand-in; with KERNEL_INTELLIGENCE_LIVE=1 it performs exactly
// one authorized live Groq inference and verifies a repeat request is served
// from the revision-aware cache without a second provider call.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const TEST_ID = 'KERNEL-INTELLIGENCE-E2E-001';
const url = localDatabaseUrl('KERNEL_INTELLIGENCE_TEST_DATABASE_URL');
if (!url) {
  console.log(`SKIP ${TEST_ID}: KERNEL_INTELLIGENCE_TEST_DATABASE_URL is not set`);
  process.exit(0);
}
const LIVE = process.env.KERNEL_INTELLIGENCE_LIVE === '1';
if (LIVE) {
  assert.ok(process.env.GROQ_API_KEY, 'live mode needs GROQ_API_KEY in the process environment');
  assert.ok(process.env.GROQ_MODEL, 'live mode needs GROQ_MODEL in the process environment');
}
const MODEL_ID = LIVE ? process.env.GROQ_MODEL.trim() : (process.env.KERNEL_INTELLIGENCE_TEST_MODEL || 'openai/gpt-oss-120b');
const EVIDENCE_DIR = process.env.KERNEL_INTELLIGENCE_EVIDENCE_DIR || '';

const owner = new pg.Pool({ connectionString: url, max: 6 });
await installSchema(owner);
await owner.query(`DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aigas_app_login') THEN
    CREATE ROLE aigas_app_login LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$`);
await owner.query('GRANT aigas_runtime TO aigas_app_login');
const runtimeUrl = new URL(url);
runtimeUrl.username = 'aigas_app_login';
runtimeUrl.password = '';

const userA = randomUUID();
const userB = randomUUID();
const users = new Map([
  [userA, { id: userA, name: 'Kernel E2E A', email: 'kernel-e2e-a@example.test', emailVerified: true }],
  [userB, { id: userB, name: 'Kernel E2E B', email: 'kernel-e2e-b@example.test', emailVerified: true }],
]);
for (const user of users.values()) {
  await owner.query(
    `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)`,
    [user.id, user.name, user.email],
  );
}
for (const userId of [userA, userB]) {
  const runtimePool = new pg.Pool({ connectionString: runtimeUrl.href, max: 1, options: '-c role=aigas_runtime' });
  const connection = await runtimePool.connect();
  try {
    await connection.query('BEGIN');
    await connection.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
    await connection.query("SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL)", [userId]);
    await connection.query('COMMIT');
  } finally {
    connection.release();
    await runtimePool.end();
  }
}
const tenantRows = (await owner.query(
  'SELECT owner_user_id, tenant_id FROM public.aigas_trial_workspaces WHERE owner_user_id = ANY($1::uuid[])',
  [[userA, userB]],
)).rows;
const tenantA = tenantRows.find(row => row.owner_user_id === userA)?.tenant_id;
const tenantB = tenantRows.find(row => row.owner_user_id === userB)?.tenant_id;
assert.ok(tenantA && tenantB && tenantA !== tenantB);

const workDir = await mkdtemp(join(tmpdir(), 'kernel-intelligence-e2e-'));
const fakeCallLog = join(workDir, 'fake-groq-calls.jsonl');
const budgetFile = join(workDir, 'groq-budget.json');
writeFileSync(budgetFile, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
writeFileSync(fakeCallLog, '');
const certDir = join(workDir, 'cert');
await mkdir(certDir, { recursive: true });
const cert = join(certDir, 'cert.pem');
const key = join(certDir, 'key.pem');
execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
  '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });

const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'kernel-e2e', alg: 'EdDSA' }] };
const sessions = new Map([
  [userA, { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() }],
  [userB, { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() }],
]);
let issuer = '';
const mintJwt = userId => new SignJWT({})
  .setProtectedHeader({ alg: 'EdDSA', kid: 'kernel-e2e' })
  .setIssuer(issuer).setAudience(issuer).setSubject(userId).setIssuedAt().setExpirationTime('10m')
  .sign(privateKey);

const authServer = createHttpsServer({ key: await readFile(key), cert: await readFile(cert) }, async (request, response) => {
  const parsed = new URL(request.url, 'https://127.0.0.1');
  if (parsed.pathname === '/auth/jwks') {
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(jwks));
    return;
  }
  const rawCookie = request.headers.cookie ?? '';
  const sessionToken = rawCookie.split(';').map(part => part.trim())
    .find(part => part.startsWith('__Secure-neon-auth.session_token='))?.split('=')[1];
  const entry = [...sessions.entries()].find(([, session]) => session.token === sessionToken);
  const userId = entry?.[0] ?? null;
  const session = entry?.[1] ?? null;
  const user = userId ? users.get(userId) : null;
  if (parsed.pathname === '/auth/get-session') {
    const value = user && session ? {
      user,
      session: {
        id: session.sessionId, userId: user.id, createdAt: session.createdAt,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      },
    } : null;
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    return;
  }
  if (parsed.pathname === '/auth/token') {
    if (!user) {
      response.writeHead(401, { 'Content-Type': 'application/json' }).end('{}');
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ token: await mintJwt(user.id) }));
    return;
  }
  response.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
});
authServer.listen(0, '127.0.0.1');
await once(authServer, 'listening');
issuer = `https://127.0.0.1:${authServer.address().port}`;
const authBase = `${issuer}/auth`;

const freePort = async () => {
  const server = createTcpServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
};
const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const serverEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  TMPDIR: process.env.TMPDIR,
  TZ: 'Asia/Riyadh',
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: String(port),
  AIGAS_APP_ENABLED: 'true',
  AIGAS_REQUIRE_RLS: 'true',
  AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
  AIGAS_ENVIRONMENT: 'local',
  DATABASE_URL: runtimeUrl.href,
  NEON_AUTH_BASE_URL: authBase,
  NEON_AUTH_JWKS_URL: `${authBase}/jwks`,
  NODE_EXTRA_CA_CERTS: cert,
  AIGAS_TRIAL_AUTH_SECRET: 'kernel-e2e-auth-secret-0123456789abcdef0123456789abcdef',
  AIGAS_TRIAL_IP_HASH_SECRET: 'kernel-e2e-ip-secret-0123456789abcdef0123456789abcdef',
  AIGAS_SC_CONTEXT_KEY: 'kernel-e2e-context-secret-0123456789abcdef0123456789abcdef',
  AIGAS_TRIAL_INFERENCE_LIMIT: '20',
  AIGAS_TRIAL_IDLE_MINUTES: '30',
  AIGAS_TRIAL_ABSOLUTE_HOURS: '12',
  AIGAS_SC_PROVIDER: 'groq',
  AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
  GROQ_MODEL: MODEL_ID,
  AIGAS_GROQ_DAILY_BUDGET_USD: '5',
  AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
  AIGAS_GROQ_BUDGET_FILE: budgetFile,
  AIGAS_GROQ_TIMEOUT_MS: '30000',
  AIGAS_GROQ_MAX_CONCURRENCY: '2',
  AIGAS_GROQ_REASONING_EFFORT: 'low',
};
if (LIVE) {
  serverEnv.GROQ_API_KEY = process.env.GROQ_API_KEY;
} else {
  serverEnv.GROQ_API_KEY = 'synthetic-kernel-e2e-key';
  serverEnv.FAKE_GROQ_CALL_LOG = fakeCallLog;
  serverEnv.NODE_OPTIONS = `--import=${new URL('./helpers/fake-groq-provider.mjs', import.meta.url).href}`;
}

const server = spawn(process.execPath, ['scripts/server.mjs'], { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] });
let serverStderr = '';
server.stderr.setEncoding('utf8');
server.stderr.on('data', chunk => { serverStderr += chunk; });
const started = Promise.withResolvers();
server.stdout.setEncoding('utf8');
server.stdout.on('data', chunk => {
  if (/BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.test(chunk)) started.resolve();
});
server.once('exit', code => started.reject(new Error(`server exited (${code}): ${serverStderr.slice(-500)}`)));
await Promise.race([started.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('server startup timeout')), 20000))]);

const jwtByUser = new Map();
for (const userId of [userA, userB]) jwtByUser.set(userId, await mintJwt(userId));
const api = async (path, { as = userA, method = 'GET', body } = {}) => {
  const [pathname, query] = path.split('?');
  const normalized = `${pathname.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
  const headers = {
    Authorization: `Bearer ${jwtByUser.get(as)}`,
    Cookie: `__Host-brightai-auth.session_token=${sessions.get(as).token}`,
  };
  if (body !== undefined) {
    headers.Origin = origin;
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(origin + normalized, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: response.status, body: parsed, headers: response.headers };
};
const ok = async (path, options) => {
  const response = await api(path, options);
  assert.ok(response.status < 400, `${options?.method ?? 'GET'} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
};
const readFakeCalls = () => readFileSync(fakeCallLog, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
const chatCalls = () => readFakeCalls().filter(entry => entry.type === 'chat').length;
const summaryPosts = [];
let browser;
let exitCode = 0;

try {
  // R12.8.2-C (B-09): Kernel analysis is allowed only for a workflow built from
  // an authorised server-owned synthetic scenario definition.
  const workflow = (await ok('/app/api/trial/workspace/workflows', {
    method: 'POST', body: {
      kind: 'firewall-risk-review', title: 'مسار اصطناعي لتحليل Kernel',
      scenario_id: 'synthetic-clinical-review-v1',
    },
  })).workflow;
  assert.equal(workflow.state, 'WAITING_FOR_APPROVAL');
  assert.equal(workflow.kind, 'firewall-risk-review');
  assert.equal(workflow.scenario_id, 'synthetic-clinical-review-v1');
  const detail = await ok(`/app/api/trial/workspace/workflows/${workflow.id}`);
  assert.equal(detail.workflow.state, 'WAITING_FOR_APPROVAL');
  assert.equal(detail.approvals.length, 1);
  assert.equal(detail.assessments.length, 1);

  const { chromium } = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  context.setDefaultTimeout(120000);
  await context.addCookies([{
    name: '__Host-brightai-auth.session_token', value: sessions.get(userA).token,
    domain: '127.0.0.1', path: '/', httpOnly: true, secure: true, sameSite: 'Lax',
  }]);
  const page = await context.newPage();
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (request.method() === 'POST' && /\/app\/api\/trial\/workspace\/workflows\/[^/]+\/summary\/?$/.test(pathname)) {
      summaryPosts.push(request.url());
    }
  });
  await page.goto(origin + '/app/lab/kernel/');
  await page.locator('[data-lab-workspace]').waitFor({ state: 'visible' });
  await page.locator('[data-kernel-workflows]').waitFor({ state: 'visible' });
  await page.locator('[data-workflow-list-state]').filter({ hasText: 'مسار عمل مسجل' }).waitFor();
  await page.locator('[data-workflow-summary]:not([disabled])').waitFor();
  assert.equal(summaryPosts.length, 0, 'loading the Kernel page must never infer');
  if (!LIVE) assert.equal(chatCalls(), 0, 'loading the Kernel page must not call the provider');
  assert.match(await page.locator('[data-workflow-detail]').innerText(), /WAITING_FOR_APPROVAL/);

  const summaryPath = new RegExp(`/app/api/trial/workspace/workflows/${workflow.id}/summary/?$`);
  const firstResponsePromise = page.waitForResponse(response => summaryPath.test(new URL(response.url()).pathname)
    && response.request().method() === 'POST', { timeout: LIVE ? 120000 : 30000 });
  await page.locator('[data-workflow-summary]').click();
  const firstResponse = await firstResponsePromise;
  assert.equal(firstResponse.status(), 200, await firstResponse.text());
  const first = await firstResponse.json();
  assert.equal(first.authority, 'ADVISORY_ONLY');
  assert.equal(first.workflow_id, workflow.id);
  assert.equal(first.workflow_state, 'WAITING_FOR_APPROVAL');
  assert.equal(first.workflow_kind, 'firewall-risk-review');
  assert.match(first.workflow_revision, /^[0-9a-f]{64}$/);
  assert.equal(first.cached, false);
  assert.match(first.evidence_hash, /^[0-9a-f]{64}$/);
  assert.match(first.inference_id, /^[0-9a-f-]{36}$/i);
  assert.equal(first.model, MODEL_ID);
  assert.match(first.summary, /[\u0600-\u06FF]/);
  assert.equal(first.intelligence.product, 'kernel');
  assert.equal(first.intelligence.operation, 'workflow-summary');
  assert.equal(first.intelligence.status, 'COMPLETED');
  assert.equal(first.intelligence.evidence.ledger_reference, first.evidence_hash);
  assert.equal(first.intelligence.inference.model, MODEL_ID);
  const deterministic = first.intelligence.deterministic_result;
  assert.equal(deterministic.workflow_state, 'WAITING_FOR_APPROVAL');
  assert.equal(deterministic.workflow_kind, 'firewall-risk-review');
  assert.ok(deterministic.firewall_actions.includes('ALLOW'));
  assert.equal(deterministic.highest_risk_level, 'HIGH');
  assert.equal(deterministic.highest_risk_score, 6);
  assert.equal(deterministic.approval_count, 1);
  assert.equal(deterministic.pending_approval_count, 1);
  const blockTypes = first.intelligence.rich_output.blocks.map(block => block.type);
  for (const type of ['summary', 'metric_group', 'event_timeline', 'markdown_section', 'related_operations', 'expandable_details', 'evidence_citations']) {
    assert.ok(blockTypes.includes(type), `rich output missing ${type}`);
  }
  assert.ok(!JSON.stringify(first).includes('a'.repeat(64)), 'no fabricated evidence hash in accepted output');
  if (!LIVE) assert.equal(chatCalls(), 1, 'one explicit action causes exactly one provider request');
  await page.locator('[data-workflow-summary-result] .ai-rich-root').waitFor({ state: 'visible' });
  assert.match(await page.locator('[data-workflow-summary-result]').innerText(), /WAITING_FOR_APPROVAL/);
  assert.match(await page.locator('[data-workflow-summary-state]').innerText(), /استُلم تحليل استشاري/);
  assert.equal(await page.locator('[data-workflow-summary-state]').getAttribute('data-state'), 'success');
  assert.ok(await page.locator('.workflow-evidence-link').isVisible());
  if (EVIDENCE_DIR) {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    await page.locator('[data-kernel-workflows]').screenshot({ path: join(EVIDENCE_DIR, 'kernel-intelligence-ui.png') });
  }

  const secondResponsePromise = page.waitForResponse(response => summaryPath.test(new URL(response.url()).pathname)
    && response.request().method() === 'POST', { timeout: LIVE ? 30000 : 30000 });
  await page.locator('[data-workflow-summary]').click();
  const secondResponse = await secondResponsePromise;
  assert.equal(secondResponse.status(), 200);
  const second = await secondResponse.json();
  assert.equal(second.cached, true, 'repeat request for same revision must be served from cache');
  assert.equal(second.inference_id, first.inference_id);
  assert.equal(second.evidence_hash, first.evidence_hash);
  assert.equal(second.summary, first.summary);
  assert.equal(second.workflow_revision, first.workflow_revision);
  if (!LIVE) assert.equal(chatCalls(), 1, 'cached repeat must not call the provider');
  assert.match(await page.locator('[data-workflow-summary-state]').innerText(), /محفوظة/);

  if (!LIVE) {
    await ok(`/app/api/trial/workspace/workflows/${workflow.id}/cancel`, { method: 'POST', body: {} });
    await page.locator('[data-workflow-refresh]').click();
    await page.locator('[data-workflow-summary-state]').filter({ hasText: 'جاهز لطلب' }).waitFor();
    assert.match(await page.locator('[data-workflow-detail]').innerText(), /CANCELLED/);
    const revisedPromise = page.waitForResponse(response => summaryPath.test(new URL(response.url()).pathname)
      && response.request().method() === 'POST');
    await page.locator('[data-workflow-summary]').click();
    const revised = await (await revisedPromise).json();
    assert.equal(revised.cached, false, 'new workflow evidence must invalidate the cache');
    assert.equal(revised.workflow_state, 'CANCELLED');
    assert.notEqual(revised.workflow_revision, first.workflow_revision);
    assert.notEqual(revised.inference_id, first.inference_id);
    assert.equal(chatCalls(), 2);
    assert.match(await page.locator('[data-workflow-summary-result]').innerText(), /CANCELLED/);

    for (const [status, body, expectedState] of [
      [403, { code: 'PROCESSING_ENVELOPE_NOT_APPROVED', message: 'التحليل محجوب بسياسة المعالجة.' }, 'blocked'],
      [503, { code: 'NO_APPROVED_MODEL', message: 'النموذج غير متاح مؤقتًا.' }, 'unavailable'],
    ]) {
      await page.route(summaryPath, route => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }), { times: 1 });
      await page.locator('[data-workflow-summary]').click();
      await page.locator(`[data-workflow-summary-state][data-state="${expectedState}"]`).waitFor();
      await page.locator('[data-workflow-summary]:not([disabled])').waitFor();
    }
    await page.route(summaryPath, route => route.abort(), { times: 1 });
    await page.locator('[data-workflow-summary]').click();
    await page.locator('[data-workflow-summary-state][data-state="error"]').waitFor();
    await page.locator('[data-workflow-summary]:not([disabled])').waitFor();

    // Cross-tenant refusal must happen before any provider call.
    const beforeCrossTenant = chatCalls();
    const crossTenant = await api(`/app/api/trial/workspace/workflows/${workflow.id}/summary`, { as: userB, method: 'POST', body: {} });
    assert.equal(crossTenant.status, 404);
    assert.equal(crossTenant.body.code, 'WORKFLOW_NOT_FOUND');
    assert.equal(chatCalls(), beforeCrossTenant);

    // A user-created workflow (not derived from an authorised synthetic
    // scenario) is refused before any provider call or quota charge.
    const userWorkflow = (await ok('/app/api/trial/workspace/workflows', {
      method: 'POST', body: { kind: 'firewall-risk-review', title: 'مسار مستخدم غير مثبت المصدر' },
    })).workflow;
    const beforeUserSummary = chatCalls();
    const unproven = await api(`/app/api/trial/workspace/workflows/${userWorkflow.id}/summary`, {
      method: 'POST', body: {},
    });
    assert.equal(unproven.status, 403);
    assert.equal(unproven.body.code, 'PROCESSING_ENVELOPE_NOT_APPROVED');
    assert.equal(chatCalls(), beforeUserSummary);
    const unprovenAttempts = (await owner.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1
         AND event_type='inference.attempted' AND payload->>'product'='kernel'`,
      [tenantA],
    )).rows[0].n;
    assert.equal(unprovenAttempts, LIVE ? 1 : 2, 'a refused unproven workflow consumes no quota');

    // Fabricated evidence reference in a synthetic scenario output is rejected;
    // no completion event is saved.
    const blockedWorkflow = (await ok('/app/api/trial/workspace/workflows', {
      method: 'POST', body: {
        kind: 'risk-approval', title: 'مسار اصطناعي لفحص مرجع ملفق',
        scenario_id: 'synthetic-clinical-review-v1',
      },
    })).workflow;
    const fabricated = await api(`/app/api/trial/workspace/workflows/${blockedWorkflow.id}/summary`, {
      method: 'POST', body: {},
    });
    assert.equal(fabricated.status, 422);
    assert.equal(fabricated.body.code, 'EVIDENCE_REFERENCE_UNVERIFIED');
    const blockedCompletions = (await owner.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1
         AND event_type='kernel.workflow_summary.completed' AND payload->>'workflow_id'=$2`,
      [tenantA, blockedWorkflow.id],
    )).rows[0].n;
    assert.equal(blockedCompletions, 0);

    // A model authority field is rejected by the strict output contract.
    const authorityWorkflow = (await ok('/app/api/trial/workspace/workflows', {
      method: 'POST', body: {
        kind: 'ledger-investigation', title: 'مسار اصطناعي لفحص عقد المخرجات',
        scenario_id: 'high-risk-review-v1',
      },
    })).workflow;
    const authority = await api(`/app/api/trial/workspace/workflows/${authorityWorkflow.id}/summary`, {
      method: 'POST', body: {},
    });
    assert.equal(authority.status, 422);
    assert.equal(authority.body.code, 'INVALID_STRUCTURED_OUTPUT');
    const authorityCompletions = (await owner.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1
         AND event_type='kernel.workflow_summary.completed' AND payload->>'workflow_id'=$2`,
      [tenantA, authorityWorkflow.id],
    )).rows[0].n;
    assert.equal(authorityCompletions, 0);
  }

  const completedRows = (await owner.query(
    `SELECT sequence_no, hash, payload FROM public.aigas_trial_ledger WHERE tenant_id=$1
       AND event_type='kernel.workflow_summary.completed' AND payload->>'workflow_id'=$2 ORDER BY sequence_no`,
    [tenantA, workflow.id],
  )).rows;
  assert.equal(completedRows.length, LIVE ? 1 : 2);
  const firstEvent = completedRows[0];
  assert.equal(firstEvent.hash, first.evidence_hash);
  assert.equal(firstEvent.payload.workflow_revision, first.workflow_revision);
  assert.equal(firstEvent.payload.workflow_state, 'WAITING_FOR_APPROVAL');
  assert.equal(firstEvent.payload.provider, 'groq');
  assert.equal(firstEvent.payload.model, MODEL_ID);
  assert.equal(firstEvent.payload.schema, 'PASSED');
  assert.equal(firstEvent.payload.decision_effect, 'NONE');
  assert.equal(firstEvent.payload.product, 'kernel');
  assert.equal(firstEvent.payload.operation, 'workflow-summary');
  assert.equal(firstEvent.payload.scenario_id, 'kernel-workflow-summary-v1');
  assert.ok(Number.isSafeInteger(firstEvent.payload.input_tokens));
  assert.ok(Number.isSafeInteger(firstEvent.payload.output_tokens));
  assert.equal(firstEvent.payload.total_tokens, undefined);
  assert.ok(firstEvent.payload.latency_ms >= 0);
  assert.ok(firstEvent.payload.output_digest);
  assert.equal(firstEvent.payload.event.data_class, 'OPERATIONAL_METADATA');
  assert.equal(firstEvent.payload.event.product_origin, 'kernel');
  assert.match(firstEvent.payload.event.idempotency_key, new RegExp(`^kernel\\.workflow_summary:${workflow.id}:`));
  assert.equal(firstEvent.payload.event.correlation_id, firstEvent.payload.correlation_id);
  assert.equal(firstEvent.payload.inference_id, first.inference_id);
  for (const key of ['summary', 'summary_ar', 'prompt', 'messages', 'reasoning', 'private_reasoning', 'api_key']) {
    assert.equal(Object.hasOwn(firstEvent.payload, key), false, `ledger metadata must not contain ${key}`);
  }
  assert.equal(JSON.stringify(firstEvent.payload).includes(first.summary), false);
  assert.equal(JSON.stringify(firstEvent.payload).includes(serverEnv.GROQ_API_KEY), false);
  const referenced = first.intelligence.ai_output.evidence_references;
  assert.ok(referenced.includes(first.evidence_hash));
  for (const ref of referenced) {
    const found = (await owner.query('SELECT 1 FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND hash=$2', [tenantA, ref])).rowCount;
    assert.equal(found, 1, `evidence reference ${ref} must exist in tenant ledger`);
  }
  const attemptCount = (await owner.query(
    `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1
       AND event_type='inference.attempted' AND payload->>'product'='kernel'`,
    [tenantA],
  )).rows[0].n;
  assert.equal(attemptCount, LIVE ? 1 : 4, 'only cache misses consume an inference attempt');

  const redacted = {
    scenario: TEST_ID,
    generatedAt: new Date().toISOString(),
    mode: LIVE ? 'LIVE_GROQ_SINGLE_INFERENCE' : 'LOCAL_DETERMINISTIC_PROVIDER',
    provider: first.intelligence.inference.provider,
    model: first.intelligence.inference.model,
    workflowId: workflow.id,
    workflowKind: first.workflow_kind,
    workflowState: first.workflow_state,
    workflowRevision: first.workflow_revision,
    authority: first.authority,
    inferenceId: first.inference_id,
    evidenceHash: first.evidence_hash,
    cachedRepeatServed: second.cached,
    summaryChars: first.summary.length,
    deterministicResult: {
      workflowState: deterministic.workflow_state,
      workflowKind: deterministic.workflow_kind,
      firewallActions: deterministic.firewall_actions,
      highestRiskLevel: deterministic.highest_risk_level,
      highestRiskScore: deterministic.highest_risk_score,
      approvalCount: deterministic.approval_count,
      pendingApprovalCount: deterministic.pending_approval_count,
      ledgerEventCount: deterministic.ledger_event_count,
    },
    richBlockTypes: blockTypes,
    ledger: {
      eventType: 'kernel.workflow_summary.completed',
      dataClass: firstEvent.payload.event.data_class,
      idempotencyKey: firstEvent.payload.event.idempotency_key,
      inputTokens: firstEvent.payload.input_tokens,
      outputTokens: firstEvent.payload.output_tokens,
      latencyMs: firstEvent.payload.latency_ms,
      schema: firstEvent.payload.schema,
      decisionEffect: firstEvent.payload.decision_effect,
      outputDigest: firstEvent.payload.output_digest,
      metadataOnlyNoSummaryText: !JSON.stringify(firstEvent.payload).includes(first.summary),
    },
    quota: { kernelAttempts: attemptCount, cacheHits: 1, revisionInvalidations: LIVE ? 0 : 1 },
    providerCallsInLocalMode: LIVE ? null : chatCalls(),
    uiEvidence: EVIDENCE_DIR ? 'kernel-intelligence-ui.png' : null,
  };
  if (EVIDENCE_DIR) {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    writeFileSync(join(EVIDENCE_DIR, 'kernel-intelligence-e2e.json'), JSON.stringify(redacted, null, 2) + '\n');
  }
  console.log(`PASS ${TEST_ID} (${LIVE ? 'one live Groq inference' : 'local deterministic provider'})`);
} catch (error) {
  exitCode = 1;
  console.error(`FAIL ${TEST_ID}: ${error?.stack || error}`);
} finally {
  await browser?.close().catch(() => {});
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([once(server, 'close'), new Promise(resolve => setTimeout(resolve, 5000))]);
  }
  await new Promise(resolve => authServer.close(resolve));
  await owner.end();
  await rm(workDir, { recursive: true, force: true }).catch(() => {});
}
process.exit(exitCode);
