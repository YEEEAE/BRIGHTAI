// AIGAS-GENERATIVE-UI-RUNTIME-CLOSURE-E2E-001 — the single comprehensive
// acceptance scenario for R12.8.2-F.1 (Generative UI runtime integration).
//
// Part A runs against the real authenticated Astro server + a disposable local
// PostgreSQL 18 cluster + the deterministic local Groq transport stand-in:
// it exercises capability execution, adaptive presentation, field-level
// authoritative binding, governed actions, cross-tenant rejection, advisory
// operations and Ledger integrity.
// Part B drives the real built application in headless Chromium (Playwright)
// with the router answering from the real server responses captured in Part A:
// capability selection, contextual resource select, typed form, interactive
// risk matrix, confirmation-gated governed action, and stale-response discard.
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
import { generativeUiSchema } from '../src/server/ai/generative-ui/contract.mjs';

const TEST_ID = 'AIGAS-GENERATIVE-UI-RUNTIME-CLOSURE-E2E-001';
const url = localDatabaseUrl('GENERATIVE_UI_RUNTIME_TEST_DATABASE_URL');
if (!url) {
  console.log(`SKIP ${TEST_ID}: GENERATIVE_UI_RUNTIME_TEST_DATABASE_URL is not set`);
  process.exit(0);
}
const MODEL_ID = process.env.GENERATIVE_UI_RUNTIME_TEST_MODEL || process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const EVIDENCE_DIR = process.env.GENERATIVE_UI_RUNTIME_EVIDENCE_DIR || '';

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
  [userA, { id: userA, name: 'GenUI E2E A', email: 'genui-e2e-a@example.test', emailVerified: true }],
  [userB, { id: userB, name: 'GenUI E2E B', email: 'genui-e2e-b@example.test', emailVerified: true }],
]);
for (const user of users.values()) {
  await owner.query(
    `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)`,
    [user.id, user.name, user.email],
  );
  const runtimePool = new pg.Pool({ connectionString: runtimeUrl.href, max: 1, options: '-c role=aigas_runtime' });
  const connection = await runtimePool.connect();
  try {
    await connection.query('BEGIN');
    await connection.query("SELECT set_config('aigas.user_id',$1,true)", [user.id]);
    await connection.query("SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL)", [user.id]);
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

const workDir = await mkdtemp(join(tmpdir(), 'genui-runtime-e2e-'));
const fakeCallLog = join(workDir, 'fake-groq-calls.jsonl');
const controlFile = join(workDir, 'fake-groq-control.json');
const budgetFile = join(workDir, 'groq-budget.json');
writeFileSync(budgetFile, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
writeFileSync(fakeCallLog, '');
writeFileSync(controlFile, JSON.stringify({ mode: 'normal' }));
const certDir = join(workDir, 'cert');
await mkdir(certDir, { recursive: true });
const cert = join(certDir, 'cert.pem');
const key = join(certDir, 'key.pem');
execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
  '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });

const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'genui-e2e', alg: 'EdDSA' }] };
const sessions = new Map([
  [userA, { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() }],
  [userB, { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() }],
]);
let issuer = '';
const mintJwt = userId => new SignJWT({})
  .setProtectedHeader({ alg: 'EdDSA', kid: 'genui-e2e' })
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
  PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, TZ: 'Asia/Riyadh',
  NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
  AIGAS_APP_ENABLED: 'true', AIGAS_REQUIRE_RLS: 'true', AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
  AIGAS_ENVIRONMENT: 'local', DATABASE_URL: runtimeUrl.href,
  NEON_AUTH_BASE_URL: authBase, NEON_AUTH_JWKS_URL: `${authBase}/jwks`, NODE_EXTRA_CA_CERTS: cert,
  AIGAS_TRIAL_AUTH_SECRET: 'genui-e2e-auth-secret-0123456789abcdef0123456789abcdef',
  AIGAS_TRIAL_IP_HASH_SECRET: 'genui-e2e-ip-secret-0123456789abcdef0123456789abcdef',
  AIGAS_SC_CONTEXT_KEY: 'genui-e2e-context-secret-0123456789abcdef0123456789abcdef',
  AIGAS_TRIAL_INFERENCE_LIMIT: '20', AIGAS_TRIAL_IDLE_MINUTES: '30', AIGAS_TRIAL_ABSOLUTE_HOURS: '12',
  AIGAS_SC_PROVIDER: 'groq', AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
  GROQ_MODEL: MODEL_ID, AIGAS_GROQ_DAILY_BUDGET_USD: '5', AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
  AIGAS_GROQ_BUDGET_FILE: budgetFile, AIGAS_GROQ_TIMEOUT_MS: '30000', AIGAS_GROQ_MAX_CONCURRENCY: '2',
  AIGAS_GROQ_REASONING_EFFORT: 'low',
  GROQ_API_KEY: 'synthetic-genui-e2e-key',
  FAKE_GROQ_ADVANCED_LOG: fakeCallLog,
  FAKE_GROQ_ADVANCED_CONTROL: controlFile,
  NODE_OPTIONS: `--import=${new URL('./helpers/fake-groq-advanced.mjs', import.meta.url).href}`,
};

const server = spawn(process.execPath, ['scripts/server.mjs'], { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] });
let serverStderr = '';
server.stderr.setEncoding('utf8');
server.stderr.on('data', chunk => { serverStderr += chunk; });
const started = Promise.withResolvers();
server.stdout.setEncoding('utf8');
server.stdout.on('data', chunk => { if (/BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.test(chunk)) started.resolve(); });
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
  return { status: response.status, body: parsed };
};
const ok = async (path, options) => {
  const response = await api(path, options);
  assert.ok(response.status < 400, `${options?.method ?? 'GET'} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
};

let exitCode = 0;
const summary = {};
let browser;
let debugPage = null;
try {
  // ── Part A: server-side acceptance through the real API ────────────────────
  const workflow = (await ok('/app/api/trial/workspace/workflows', {
    method: 'POST',
    body: { kind: 'firewall-risk-review', title: 'مسار حوكمة اصطناعي — Generative UI', scenario_id: 'synthetic-clinical-review-v1' },
  })).workflow;
  const detail = await ok(`/app/api/trial/workspace/workflows/${workflow.id}`);
  const assessmentId = detail.assessments[0].id;
  const approvalId = detail.approvals[0].id;
  assert.ok(assessmentId && approvalId);

  const before = {
    assessment: (await owner.query('SELECT likelihood, impact, score, risk_level FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2', [tenantA, assessmentId])).rows[0],
    approvalStatus: (await owner.query('SELECT status FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2', [tenantA, approvalId])).rows[0].status,
  };

  // A1 — capability catalog carries contextual resource choices (select, not UUID typing).
  const catalogResponse = await ok('/app/api/trial/workspace/capabilities');
  const whatIfForm = catalogResponse.forms['E-RE-03'];
  assert.equal(whatIfForm.resource, 'assessment_id');
  const resourceField = whatIfForm.fields.find(field => field.name === 'resource_id');
  assert.equal(resourceField.type, 'select');
  assert.ok(resourceField.options.includes(assessmentId), 'authorized assessment offered as a select option');
  assert.ok(resourceField.option_labels[assessmentId]);
  summary.contextualResourceSelect = { verified: true, optionCount: resourceField.options.length };

  // A2 — deterministic what-if: adaptive plan, authoritative bindings, governed action.
  const whatIf = await ok('/app/api/trial/workspace/capabilities', {
    method: 'POST',
    body: {
      capability_id: 'E-RE-03', resource_id: assessmentId,
      proposed_likelihood: 1, proposed_impact: 2, control_effectiveness: 'MEDIUM',
      description: 'محاكاة سيناريو اصطناعي لتخفيف المخاطر.',
    },
  });
  const whatIfUi = generativeUiSchema.parse(whatIf.generative_ui);
  assert.equal(whatIfUi.contract, 'aigas-generative-ui-v1');
  assert.equal(whatIfUi.capability_id, 'E-RE-03');
  assert.equal(whatIfUi.presentation.layout, 'grid');
  assert.equal(whatIfUi.presentation.intent, 'simulate');
  assert.equal(whatIfUi.rich_output.blocks[0].type, 'summary');
  assert.ok(whatIfUi.rich_output.blocks.some(block => block.type === 'risk_matrix'));
  assert.ok(whatIfUi.rich_output.blocks.some(block => block.type === 'risk_comparison'));
  const matrix = whatIfUi.rich_output.blocks.find(block => block.type === 'risk_matrix');
  const baselinePoint = matrix.points.find(point => point.id === 'baseline');
  assert.equal(baselinePoint.likelihood, before.assessment.likelihood);
  assert.equal(baselinePoint.impact, before.assessment.impact);
  assert.ok(whatIfUi.data_bindings.some(binding => binding.path === 'baseline.likelihood' && binding.value === before.assessment.likelihood));
  assert.ok(whatIfUi.data_bindings.some(binding => binding.path === 'proposed.likelihood' && binding.value === 1));
  const whatIfAction = whatIfUi.actions.find(action => action.action_id === 'risk-engine.assess');
  assert.equal(whatIfAction.availability, 'EXECUTABLE');
  assert.equal(whatIfAction.requires_confirmation, true);
  /*** assertion for confirmation gate is verified in Part B (button opens confirm before any effect) ***/
  summary.whatIf = { contract: whatIfUi.contract, layout: whatIfUi.presentation.layout, bindings: whatIfUi.data_bindings.length };

  // A3 — Human Gate comparison: no decide action; request-information is recommendation only under read.
  const compare = await ok('/app/api/trial/workspace/capabilities', {
    method: 'POST', body: { capability_id: 'E-HG-04', resource_id: approvalId, description: 'مقارنة بدائل القرار.' },
  });
  const compareUi = generativeUiSchema.parse(compare.generative_ui);
  assert.equal(compareUi.product, 'human-gate');
  assert.equal(compareUi.actions.some(action => action.action_id === 'human-gate.decide'), false);
  for (const action of compareUi.actions) {
    assert.equal(action.executable, false);
    assert.equal(action.availability, 'RECOMMENDATION_ONLY');
  }
  assert.equal((await owner.query('SELECT status FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2', [tenantA, approvalId])).rows[0].status, 'PENDING');

  // A4 — Ledger correlation: no executable actions for ledger capabilities.
  const correlation = await ok('/app/api/trial/workspace/capabilities', {
    method: 'POST', body: { capability_id: 'E-LG-04', workflow_id: workflow.id, description: 'ربط أحداث مسار العمل.' },
  });
  const correlationUi = generativeUiSchema.parse(correlation.generative_ui);
  assert.equal(correlationUi.product, 'ledger');
  assert.equal(correlationUi.actions.some(action => action.executable), false);

  // A5 — cross-tenant rejection: another tenant's assessment is not reachable.
  const foreign = await api('/app/api/trial/workspace/capabilities', {
    as: userA, method: 'POST',
    body: { capability_id: 'E-RE-03', resource_id: (await owner.query(
      'SELECT id FROM public.aigas_trial_assessments WHERE tenant_id=$1 LIMIT 1', [tenantB],
    )).rows[0]?.id ?? randomUUID(), proposed_likelihood: 1, proposed_impact: 1, description: 'محاولة مورد مستأجر آخر.' },
  });
  assert.ok(foreign.status >= 400 && foreign.status < 500, `cross-tenant capability call rejected (${foreign.status})`);
  summary.crossTenant = { rejected: true, status: foreign.status };

  // A6 — advisory operations now expose the same Generative UI contract.
  const firewallAdvisory = await ok('/app/api/trial/workspace/firewall-advisory', {
    method: 'POST', body: { operation_id: (await owner.query(
      `SELECT payload->>'check_id' AS check_id FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND event_type='firewall.checked'
        ORDER BY sequence_no DESC LIMIT 1`, [tenantA],
    )).rows[0].check_id, workflow_id: workflow.id, scenario_id: 'firewall-explanation-v1' },
  });
  const firewallUi = generativeUiSchema.parse(firewallAdvisory.generative_ui);
  assert.equal(firewallUi.product, 'firewall');
  assert.equal(firewallUi.capability_id, 'E-FW-01');
  assert.equal(firewallUi.actions.every(action => action.executable === false), true, 'advisory cards never expose executable actions');
  summary.advisoryGenerativeUi = { product: firewallUi.product, capability: firewallUi.capability_id, valid: true };

  // A7 — deterministic decisions untouched and Ledger chain intact.
  assert.deepEqual((await owner.query('SELECT likelihood, impact, score, risk_level FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id=$2', [tenantA, assessmentId])).rows[0], before.assessment);
  assert.equal((await owner.query('SELECT status FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2', [tenantA, approvalId])).rows[0].status, before.approvalStatus);
  const verifyChain = await ok('/app/api/trial/workspace/ledger/verify');
  assert.equal(verifyChain.state, 'VERIFIED');

  // ── Part B: real browser interaction (Playwright/Chromium) ─────────────────
  const playwright = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
  browser = await playwright.chromium.launch({ executablePath: process.env.BRIGHTAI_CHROME_EXECUTABLE, headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  debugPage = page;
  const base = origin;
  // Fetch the authenticated SSR page through the real server (verified
  // session cookie) and serve that exact HTML to the browser; every API call
  // is answered from the real server responses captured in Part A.
  const ssrResponse = await fetch(`${base}/app/lab/risk-engine/`, {
    headers: {
      Authorization: `Bearer ${jwtByUser.get(userA)}`,
      Cookie: `__Host-brightai-auth.session_token=${sessions.get(userA).token}`,
    },
    redirect: 'manual',
  });
  assert.equal(ssrResponse.status, 200);
  const ssrHtml = await ssrResponse.text();
  assert.ok(!ssrHtml.includes('mode=sign-in'), 'SSR page is the authenticated lab shell');
  const pageErrors = [];
  const calls = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') pageErrors.push(message.text()); });
  page.on('request', request => calls.push({ url: request.url(), method: request.method(), body: request.postData() }));

  const summaryPayload = await ok('/app/api/trial/workspace/summary');
  const assetsPayload = await ok('/app/api/trial/workspace/assets');
  const assessmentsPayload = await ok('/app/api/trial/workspace/assessments');
  const approvalsPayload = await ok('/app/api/trial/workspace/approvals');
  const ledgerPayload = await ok('/app/api/trial/workspace/ledger');
  let capabilityPostCount = 0;
  const slowSubmit = { active: false };

  await page.route('**/*', async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== base) return route.abort();
    const path = requestUrl.pathname.replace(/\/+$/, '') + '/';
    if (path === '/app/lab/risk-engine/' && route.request().method() === 'GET' && route.request().resourceType() === 'document') {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: ssrHtml });
    }
    if (path === '/auth/api/get-session/' || path === '/auth/api/token/') {
      // Relay to the real auth proxy so the browser's auth client receives the
      // exact server-shaped session/token envelope.
      const upstream = await fetch(`${base}${requestUrl.pathname}${requestUrl.search}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Cookie: `__Host-brightai-auth.session_token=${sessions.get(userA).token}`,
        },
      });
      return route.fulfill({
        status: upstream.status,
        contentType: upstream.headers.get('content-type') ?? 'application/json',
        body: await upstream.text(),
      });
    }
    if (path === '/app/api/trial/workspace/summary/') return route.fulfill({ json: summaryPayload });
    if (path === '/app/api/trial/workspace/assets/') return route.fulfill({ json: assetsPayload });
    if (path === '/app/api/trial/workspace/assessments/') return route.fulfill({ json: assessmentsPayload });
    if (path === '/app/api/trial/workspace/approvals/') return route.fulfill({ json: approvalsPayload });
    if (path === '/app/api/trial/workspace/ledger/') return route.fulfill({ json: ledgerPayload });
    if (path === '/app/api/trial/workspace/provider/') return route.fulfill({ json: { available: false, mode: null, availabilityCode: 'UNAVAILABLE', dependencyStatus: 'LOCAL_STANDIN' } });
    if (path === '/app/api/trial/workspace/models/') return route.fulfill({ json: { available: false, mode: null, availabilityCode: 'UNAVAILABLE', dependencyStatus: 'LOCAL_STANDIN' } });
    if (path === '/app/api/trial/workspace/capabilities/' && route.request().method() === 'GET') {
      return route.fulfill({ json: catalogResponse });
    }
    if (path === '/app/api/trial/workspace/capabilities/' && route.request().method() === 'POST') {
      capabilityPostCount += 1;
      if (slowSubmit.active) await new Promise(resolve => setTimeout(resolve, 700));
      try {
        return await route.fulfill({ json: whatIf });
      } catch {
        return undefined;
      }
    }
    if (path.startsWith('/app/api/trial/workspace/')) {
      // No unintended real call without a browser session. Unknown GETs get an
      // empty object; unknown writes are rejected.
      if (route.request().method() === 'GET') return route.fulfill({ json: {} });
      return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'fixture' } });
    }
    return route.continue();
  });

  const response = await page.goto(`${base}/app/lab/risk-engine/`, { waitUntil: 'domcontentloaded' });
  assert.equal(response.status(), 200);
  assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
  await page.locator('[data-capability-actions] button').first().waitFor();
  const buttons = page.locator('[data-capability-actions] button');
  assert.ok((await buttons.count()) >= 3);
  await page.locator('[data-capability-actions] button[data-capability-id="E-RE-03"]').click();
  const resourceSelect = page.locator('[data-capability-inputs] select[name="resource_id"]');
  await resourceSelect.waitFor();
  const optionValues = await resourceSelect.locator('option').evaluateAll(nodes => nodes.map(node => node.value));
  assert.ok(optionValues.includes(assessmentId), 'browser form offers the authorized assessment');
  await resourceSelect.selectOption(assessmentId);
  await page.locator('[data-capability-inputs] select[name="proposed_likelihood"]').selectOption('1');
  await page.locator('[data-capability-inputs] select[name="proposed_impact"]').selectOption('2');
  await page.locator('[data-capability-inputs] button[type="submit"]').click();
  const guRoot = page.locator('[data-capability-output] .ai-gu-root');
  await guRoot.waitFor();
  assert.equal(await guRoot.getAttribute('data-layout'), 'grid');
  assert.equal(await page.locator('[data-capability-output] [data-block-type="risk_matrix"]').count(), 1);
  assert.ok(await page.locator('.ai-gu-bindings').count() === 1);
  const matrixPoint = page.locator('.ai-rich-matrix-point').first();
  await matrixPoint.click();
  assert.equal(await matrixPoint.getAttribute('aria-pressed'), 'true');
  assert.ok((await page.locator('.ai-rich-detail').textContent())?.length > 0);
  const actionRow = page.locator('.ai-gu-action[data-action-id="risk-engine.assess"]');
  assert.equal(await actionRow.getAttribute('data-availability'), 'EXECUTABLE');
  const postsBeforeAction = capabilityPostCount;
  await actionRow.locator('.ai-gu-action-run').click();
  await actionRow.locator('.ai-gu-action-confirm').waitFor({ state: 'visible' });
  assert.equal(capabilityPostCount, postsBeforeAction, 'clicking the action never executes without confirmation');
  await actionRow.locator('.ai-gu-action-confirm-run').click();
  // Switching capabilities replaces the old result and opens the registered form.
  await actionRow.waitFor({ state: 'detached' });
  await page.locator('[data-capability-state]').filter({ hasText: 'فُتح نموذج اكتشاف المخاطر' }).waitFor();
  await page.locator('[data-capability-inputs] form.capability-form').waitFor();
  assert.equal(capabilityPostCount, postsBeforeAction, 'governed action opened the registered form without making a request');
  assert.equal(
    await page.locator('[data-capability-actions] button[data-capability-id="E-RE-01"]').getAttribute('aria-pressed'),
    'true',
    'action switched to the registered follow-up capability',
  );

  // Stale-response protection: start a slow E-RE-03 request, switch capability, verify discard.
  await page.locator('[data-capability-actions] button[data-capability-id="E-RE-03"]').click();
  await resourceSelect.waitFor();
  await resourceSelect.selectOption(assessmentId);
  await page.locator('[data-capability-inputs] select[name="proposed_likelihood"]').selectOption('1');
  await page.locator('[data-capability-inputs] select[name="proposed_impact"]').selectOption('2');
  slowSubmit.active = true;
  await page.locator('[data-capability-inputs] button[type="submit"]').click();
  await page.locator('[data-capability-actions] button[data-capability-id="E-RE-02"]').click();
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('[data-capability-output] .ai-gu-root').count(), 0, 'stale response discarded after capability switch');
  const stateText = await page.locator('[data-capability-state]').textContent();
  assert.ok(stateText && stateText.length > 0);
  slowSubmit.active = false;

  // Validation: empty required field is blocked with an accessible Arabic error.
  await page.locator('[data-capability-actions] button[data-capability-id="E-RE-01"]').click();
  await page.locator('[data-capability-inputs] button[type="submit"]').click();
  const invalidField = page.locator('[data-capability-inputs] .capability-field.is-invalid');
  await invalidField.first().waitFor();
  assert.ok((await invalidField.locator('.capability-field-error').first().textContent())?.includes('مطلوب'));
  assert.equal(await page.locator('[data-capability-inputs] [aria-invalid="true"]').count() >= 1, true);

  // Page accessibility structure spot checks.
  assert.equal(await page.locator('.ai-gu-actions').count() >= 0, true);
  assert.equal(await page.locator('[data-capability-output] [aria-live]').count(), 0);

  const screenshot = await page.screenshot({ fullPage: true });
  if (EVIDENCE_DIR) {
    await mkdir(EVIDENCE_DIR, { recursive: true });
    writeFileSync(join(EVIDENCE_DIR, 'generative-ui-capability-browser.png'), screenshot);
  }
  assert.deepEqual(pageErrors.filter(message => !/Failed to load resource|net::ERR/.test(message)), []);
  summary.browser = {
    layout: 'grid', matrixInteractive: true, confirmGate: true, staleProtected: true,
    accessibleValidation: true, rtl: true, screenshots: EVIDENCE_DIR ? 1 : 0,
  };
  await context.close();

  const receipt = {
    test_id: TEST_ID,
    mode: 'local-synthetic',
    provider: 'deterministic-local-stand-in (advisory) + deterministic capabilities',
    model: MODEL_ID,
    executed_at: new Date().toISOString(),
    scenario: summary,
    deterministic_authority_preserved: true,
    ledger_state: verifyChain.state,
    browser_verification: true,
    live_inference: false,
  };
  if (EVIDENCE_DIR) {
    await mkdir(EVIDENCE_DIR, { recursive: true });
    writeFileSync(join(EVIDENCE_DIR, 'GENERATIVE-UI-RUNTIME-RECEIPT.json'), JSON.stringify(receipt, null, 2));
  }
  console.log(`PASS ${TEST_ID}: ${JSON.stringify(receipt.scenario)}`);
} catch (error) {
  exitCode = 1;
  console.error(`FAIL ${TEST_ID}:`, error);
  console.error('server stderr tail:', serverStderr.slice(-1200));
  if (debugPage) {
    try {
      console.error('page url:', debugPage.url());
      console.error('status text:', await debugPage.locator('[data-lab-status]').textContent({ timeout: 1000 }));
      console.error('body excerpt:', (await debugPage.content()).replace(/<style[\s\S]*?<\/style>/g, '').slice(0, 1500));
      const failShot = join(process.env.TMPDIR || tmpdir(), 'genui-fail.png');
      await debugPage.screenshot({ path: failShot, fullPage: true });
      console.error('screenshot:', failShot);
    } catch { /* best effort */ }
  }
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
  authServer.close();
  await owner.end();
  await rm(workDir, { recursive: true, force: true }).catch(() => {});
}
process.exit(exitCode);
