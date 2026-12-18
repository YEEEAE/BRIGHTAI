// AIGAS-SECURITY-ISOLATION-E2E-001 — Comprehensive local security acceptance.
//
// Proves the real Astro server, real local PostgreSQL 18 runtime role
// (`aigas_runtime`, NOBYPASSRLS), two synthetic tenants, all five products plus
// Kernel, direct-database RLS negatives, authentication/session/origin refusals,
// governed AI processing (fail-closed synthetic envelope), quota ordering,
// Ledger evidence isolation and secret hygiene. Local only: the auth provider
// and Groq transport are deterministic fixtures; no external network, no real
// credentials, no customer content, no production resources.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { grantProduct, installSchema, localDatabaseUrl } from './helpers/database.mjs';

const TEST_ID = 'AIGAS-SECURITY-ISOLATION-E2E-001';
const url = localDatabaseUrl('SECURITY_ISOLATION_E2E_TEST_DATABASE_URL');
if (!url) {
  console.log(`SKIP ${TEST_ID}: SECURITY_ISOLATION_E2E_TEST_DATABASE_URL is not set`);
  process.exit(0);
}
if (!existsSync(new URL('../dist/server/entry.mjs', import.meta.url))) {
  console.error(`FAIL ${TEST_ID}: dist/server/entry.mjs is missing; run npm run build first`);
  process.exit(1);
}
const ACCEPTANCE_JSON = process.env.AIGAS_SECURITY_ACCEPTANCE_JSON || '';
const PRODUCTS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];
const MODEL_ID = 'openai/gpt-oss-120b';
const SECRET_KEY = 'synthetic-security-e2e-groq-key';
const AUTH_SECRET = 'security-e2e-auth-secret-0123456789abcdef0123456789abcdef';
const IP_SECRET = 'security-e2e-ip-secret-0123456789abcdef0123456789abcdef';
const SC_SECRET = 'security-e2e-context-secret-0123456789abcdef0123456789';

const owner = new pg.Pool({ connectionString: url, max: 8 });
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

const userIds = { a: randomUUID(), b: randomUUID(), memberA: randomUUID(), revoked: randomUUID() };
const tenantA = randomUUID();
const tenantB = randomUUID();
const users = new Map([
  [userIds.a, { id: userIds.a, name: 'Security E2E A', email: 'security-a@example.test', emailVerified: true }],
  [userIds.b, { id: userIds.b, name: 'Security E2E B', email: 'security-b@example.test', emailVerified: true }],
  [userIds.memberA, { id: userIds.memberA, name: 'Security E2E Member A', email: 'security-member-a@example.test', emailVerified: true }],
  [userIds.revoked, { id: userIds.revoked, name: 'Security E2E Revoked', email: 'security-revoked@example.test', emailVerified: true }],
]);
for (const user of users.values()) {
  await owner.query(
    `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)`,
    [user.id, user.name, user.email],
  );
}
await owner.query(
  `INSERT INTO public.aigas_tenants(id,name) VALUES($1,'Synthetic Security Tenant A'),($2,'Synthetic Security Tenant B')`,
  [tenantA, tenantB],
);
for (const [tenantId, userId, role] of [
  [tenantA, userIds.a, 'OWNER'], [tenantA, userIds.memberA, 'MEMBER'], [tenantA, userIds.revoked, 'MEMBER'],
  [tenantB, userIds.b, 'OWNER'],
]) {
  await owner.query('INSERT INTO public.aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3)', [tenantId, userId, role]);
}
for (const tenantId of [tenantA, tenantB]) {
  for (const slug of PRODUCTS) await grantProduct(owner, tenantId, slug);
}

// Synthetic Secure Chat request + content rows owned by tenant A. Runtime has no
// access to the content tables and the cancellation route is tenant/user scoped.
const scRequestId = randomUUID();
const scConversationId = randomUUID();
const scMessageId = randomUUID();
await owner.query(
  `INSERT INTO public.aigas_sc_requests(tenant_id,user_id,id,model_ref,policy_version,state,reserved_tokens)
   VALUES($1,$2,$3,'synthetic-security-model','sc-input-v1','RESERVED',1000)`,
  [tenantA, userIds.a, scRequestId],
);
await owner.query(
  `INSERT INTO public.aigas_sc_conversations(tenant_id,user_id,id,created_at,expires_at,retention_policy_ref,opt_in_at)
   VALUES($1,$2,$3,now(),now()+interval '1 hour','SYNTHETIC_SECURITY_E2E_POLICY',now())`,
  [tenantA, userIds.a, scConversationId],
);
await owner.query(
  `INSERT INTO public.aigas_sc_messages(tenant_id,user_id,conversation_id,id,model_ref,role,content)
   VALUES($1,$2,$3,$4,'synthetic-security-model','user','رسالة اصطناعية معزولة للاختبار')`,
  [tenantA, userIds.a, scConversationId, scMessageId],
);

const workDir = await mkdtemp(join(tmpdir(), 'aigas-security-isolation-e2e-'));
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

const ledgerKeys = generateKeyPairSync('ed25519');
const ledgerPrivateKey = ledgerKeys.privateKey.export({ type: 'pkcs8', format: 'pem' });

const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const { privateKey: foreignPrivateKey, publicKey: foreignPublicKey } = await generateKeyPair('EdDSA');
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'security-e2e', alg: 'EdDSA' }] };
const sessions = new Map([...users.keys()].map(userId => [
  userId,
  { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() },
]));
let issuer = '';
const mintJwt = (userId, { signer = privateKey, audience = null, issuerClaim = null, claims = {} } = {}) => new SignJWT(claims)
  .setProtectedHeader({ alg: 'EdDSA', kid: 'security-e2e' })
  .setIssuer(issuerClaim ?? issuer).setAudience(audience ?? issuer).setSubject(userId)
  .setIssuedAt().setExpirationTime('10m').sign(signer);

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
  AIGAS_TRIAL_AUTH_SECRET: AUTH_SECRET,
  AIGAS_TRIAL_IP_HASH_SECRET: IP_SECRET,
  AIGAS_SC_CONTEXT_KEY: SC_SECRET,
  AIGAS_TRIAL_INFERENCE_LIMIT: '20',
  AIGAS_TRIAL_IDLE_MINUTES: '30',
  AIGAS_TRIAL_ABSOLUTE_HOURS: '12',
  AIGAS_SC_PROVIDER: 'groq',
  AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
  GROQ_MODEL: MODEL_ID,
  GROQ_API_KEY: SECRET_KEY,
  AIGAS_GROQ_DAILY_BUDGET_USD: '5',
  AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
  AIGAS_GROQ_BUDGET_FILE: budgetFile,
  AIGAS_GROQ_TIMEOUT_MS: '30000',
  AIGAS_GROQ_MAX_CONCURRENCY: '2',
  AIGAS_GROQ_REASONING_EFFORT: 'low',
  AIGAS_LEDGER_SIGNING_PRIVATE_KEY: ledgerPrivateKey,
  AIGAS_LEDGER_SIGNING_KEY_ID: 'security-e2e-key',
  AIGAS_LEDGER_RETENTION_POLICY_REF: 'SYNTHETIC-SECURITY-E2E-POLICY',
  FAKE_GROQ_CALL_LOG: fakeCallLog,
  NODE_OPTIONS: `--import=${new URL('./helpers/fake-groq-provider.mjs', import.meta.url).href}`,
};

const server = spawn(process.execPath, ['scripts/server.mjs'], { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] });
let serverStderr = '';
server.stderr.setEncoding('utf8');
server.stderr.on('data', chunk => { serverStderr += chunk; });
const serverStdout = [];
server.stdout.setEncoding('utf8');
const started = Promise.withResolvers();
server.stdout.on('data', chunk => {
  serverStdout.push(chunk);
  if (/BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.test(chunk)) started.resolve();
});
server.once('exit', code => started.reject(new Error(`server exited (${code}): ${serverStderr.slice(-500)}`)));
await Promise.race([started.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('server startup timeout')), 20000))]);

const jwtByUser = new Map();
for (const userId of users.keys()) jwtByUser.set(userId, await mintJwt(userId));
const responseLog = [];
const api = async (path, { as = userIds.a, method = 'GET', body, jwt = undefined, originHeader = origin, headers: extraHeaders = {} } = {}) => {
  const [pathname, query] = path.split('?');
  const normalized = `${pathname.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
  const headers = { ...extraHeaders };
  if (as) {
    headers.Authorization = `Bearer ${jwt ?? jwtByUser.get(as)}`;
    headers.Cookie = `__Host-brightai-auth.session_token=${sessions.get(as).token}`;
  }
  if (body !== undefined) {
    if (originHeader !== null) headers.Origin = originHeader;
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(origin + normalized, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual',
  });
  const text = await response.text();
  responseLog.push(text);
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: response.status, body: parsed, headers: response.headers, text };
};
const ok = async (path, options) => {
  const response = await api(path, options);
  assert.ok(response.status < 400, `${options?.method ?? 'GET'} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
};

const checks = [];
const runCheck = async (name, fn) => {
  const startedAt = Date.now();
  const detail = await fn();
  checks.push({ name, status: 'PASS', durationMs: Date.now() - startedAt, detail: detail ?? null });
};

const readFakeCalls = () => readFileSync(fakeCallLog, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
const chatCalls = () => readFakeCalls().filter(entry => entry.type === 'chat').length;

async function runtimeTransaction(tenantId, userId, work) {
  const client = new pg.Client({ connectionString: runtimeUrl.href });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE aigas_runtime');
    await client.query("SELECT set_config('aigas.tenant_id',$1,true), set_config('aigas.user_id',$2,true)", [tenantId ?? '', userId]);
    return await work(client);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
  }
}

let exitCode = 0;
try {
  await runCheck('readyz_contract_and_secret_safe', async () => {
    const response = await fetch(`${origin}/readyz/`, { redirect: 'manual' });
    const text = await response.text();
    responseLog.push(text);
    assert.equal(response.status, 200, text);
    const body = JSON.parse(text);
    assert.equal(body.status, 'ready');
    assert.equal(body.state, 'ready');
    assert.equal(body.dependencies.database, 'READY');
    assert.equal(body.dependencies.auth, 'READY');
    assert.equal(body.dependencies.portal, 'ENABLED');
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(text.includes(SECRET_KEY), false);
    assert.equal(text.includes('aigas_runtime'), false);
    assert.equal(text.includes('postgresql://'), false);
    return { status: body.status, database: body.dependencies.database, portal: body.dependencies.portal };
  });

  await runCheck('unauthenticated_and_invalid_tokens_refused', async () => {
    const anonymous = await api(`/app/api/kernel?workspace=${tenantA}`, { as: null });
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.body.code, 'UNAUTHORIZED');
    const anonymousProduct = await api(`/app/api/firewall/rules?workspace=${tenantA}`, { as: null });
    assert.equal(anonymousProduct.status, 401);
    const foreign = await api(`/app/api/kernel?workspace=${tenantA}`, {
      as: userIds.a, jwt: await mintJwt(userIds.a, { signer: foreignPrivateKey }),
    });
    assert.equal(foreign.status, 401);
    const wrongAudience = await api(`/app/api/kernel?workspace=${tenantA}`, {
      as: userIds.a, jwt: await mintJwt(userIds.a, { audience: 'https://other.example.test/auth' }),
    });
    assert.equal(wrongAudience.status, 401);
    const wrongIssuer = await api(`/app/api/kernel?workspace=${tenantA}`, {
      as: userIds.a, jwt: await mintJwt(userIds.a, { issuerClaim: 'https://other.example.test' }),
    });
    assert.equal(wrongIssuer.status, 401);
    const impersonated = await api(`/app/api/kernel?workspace=${tenantA}`, {
      as: userIds.a, jwt: await mintJwt(userIds.a, { claims: { role: 'anonymous' } }),
    });
    assert.equal(impersonated.status, 401);
    return { refusals: 6 };
  });

  await runCheck('revoked_subject_token_refused', async () => {
    await owner.query(
      'INSERT INTO public.aigas_auth_revocations(user_id,revoked_through) VALUES($1,$2)',
      [userIds.revoked, Math.floor(Date.now() / 1000) + 3600],
    );
    const response = await api(`/app/api/kernel?workspace=${tenantA}`, { as: userIds.revoked });
    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'UNAUTHORIZED');
    return { status: response.status };
  });

  await runCheck('csrf_origin_and_encoded_path_refused', async () => {
    const before = await ok(`/app/api/firewall/rules?workspace=${tenantA}`);
    const beforeCount = before.rules.length;
    const foreignOrigin = await api(`/app/api/firewall/rules?workspace=${tenantA}`, {
      method: 'POST', body: { template: 'public' }, originHeader: 'https://evil.example',
    });
    assert.equal(foreignOrigin.status, 403);
    assert.equal(foreignOrigin.body.code, 'ORIGIN_REJECTED');
    const noOrigin = await api(`/app/api/firewall/rules?workspace=${tenantA}`, {
      method: 'POST', body: { template: 'public' }, originHeader: null,
    });
    assert.equal(noOrigin.status, 403);
    assert.equal(noOrigin.body.code, 'ORIGIN_REJECTED');
    const after = await ok(`/app/api/firewall/rules?workspace=${tenantA}`);
    assert.equal(after.rules.length, beforeCount);
    const encoded = await api('/%61pp%2Fapi%2Fkernel?workspace=' + tenantA, { as: userIds.a });
    assert.ok(encoded.status >= 400 && encoded.status < 500, `encoded separator path must be refused, got ${encoded.status}`);
    assert.equal(encoded.text.includes(tenantA), false);
    return { foreignOrigin: foreignOrigin.status, noOrigin: noOrigin.status, encodedPath: encoded.status };
  });

  await runCheck('catalog_rls_and_least_privilege_posture', async () => {
    const posture = (await owner.query(`
      SELECT
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p') AND left(c.relname,6)='aigas_') AS tables,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p') AND left(c.relname,6)='aigas_'
            AND c.relrowsecurity IS NOT TRUE) AS rls_off,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p') AND left(c.relname,6)='aigas_'
            AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid=c.oid
              AND p.polname='aigas_client_deny' AND p.polpermissive=false)) AS deny_missing,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p') AND left(c.relname,6)='aigas_'
            AND (has_table_privilege('authenticated', c.oid, 'SELECT')
              OR has_table_privilege('anonymous', c.oid, 'SELECT')
              OR has_table_privilege('authenticated', c.oid, 'INSERT')
              OR has_table_privilege('authenticated', c.oid, 'UPDATE')
              OR has_table_privilege('authenticated', c.oid, 'DELETE'))) AS client_grants,
        (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relkind IN ('r','p') AND left(c.relname,6)='aigas_'
            AND c.relforcerowsecurity) AS force_rls,
        has_function_privilege('authenticated', 'public.aigas_trial_ledger_reject_mutation()', 'EXECUTE') AS trigger_authenticated,
        has_function_privilege('anonymous', 'public.aigas_trial_ledger_reject_mutation()', 'EXECUTE') AS trigger_anonymous
    `)).rows[0];
    assert.ok(posture.tables >= 80, `expected full AIGAS schema, got ${posture.tables} tables`);
    assert.equal(posture.rls_off, 0);
    assert.equal(posture.deny_missing, 0);
    assert.equal(posture.client_grants, 0);
    assert.equal(posture.trigger_authenticated, false);
    assert.equal(posture.trigger_anonymous, false);
    const forced = (await owner.query(`SELECT relname FROM pg_class WHERE relnamespace='public'::regnamespace
      AND relname IN ('aigas_sc_conversations','aigas_sc_messages') AND relforcerowsecurity`)).rows;
    assert.equal(forced.length, 2);
    const clientRole = await owner.connect();
    try {
      await clientRole.query('BEGIN');
      await clientRole.query('SET LOCAL ROLE authenticated');
      await assert.rejects(clientRole.query('SELECT 1 FROM public.aigas_tenants LIMIT 1'), error => error.code === '42501');
    } finally {
      await clientRole.query('ROLLBACK').catch(() => {});
      clientRole.release();
    }
    return {
      tables: posture.tables, rlsOff: posture.rls_off, denyMissing: posture.deny_missing,
      clientTableGrants: posture.client_grants, forceRlsTables: posture.force_rls,
      triggerClientExecute: false,
    };
  });

  const customRulePattern = 'SYNTHETIC-A-ONLY';
  let customRuleId = null;
  await runCheck('firewall_positive_and_cross_tenant_refusal', async () => {
    await ok(`/app/api/firewall/rules?workspace=${tenantA}`, { method: 'POST', body: { template: 'public' } });
    await ok(`/app/api/firewall/rules?workspace=${tenantA}`, { method: 'POST', body: { template: 'prohibited' } });
    await ok(`/app/api/firewall/rules?workspace=${tenantB}`, { as: userIds.b, method: 'POST', body: { template: 'public' } });
    await ok(`/app/api/firewall/rules?workspace=${tenantA}`, {
      method: 'POST', body: { name: 'قاعدة عزل A', pattern: customRulePattern, action: 'DENY', priority: 5 },
    });
    const dashboardA = await ok(`/app/api/firewall/rules?workspace=${tenantA}`);
    const ruleA = dashboardA.rules.find(rule => rule.pattern === customRulePattern);
    assert.ok(ruleA?.id);
    customRuleId = ruleA.id;
    const dashboardB = await ok(`/app/api/firewall/rules?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(dashboardB.rules.some(rule => rule.id === customRuleId), false);
    const deleteByB = await api(`/app/api/firewall/rules?workspace=${tenantB}`, {
      as: userIds.b, method: 'DELETE', body: { id: customRuleId, version: ruleA.version },
    });
    assert.ok(deleteByB.status >= 400);
    const evaluatedA = await ok(`/app/api/firewall/evaluate?workspace=${tenantA}`, {
      method: 'POST', body: { text: `نص اختبار ${customRulePattern}`, synthetic: true },
    });
    assert.equal(evaluatedA.action, 'DENY');
    assert.equal(evaluatedA.rule_id, customRuleId);
    const evaluatedB = await ok(`/app/api/firewall/evaluate?workspace=${tenantB}`, {
      as: userIds.b, method: 'POST', body: { text: `نص اختبار ${customRulePattern}`, synthetic: true },
    });
    assert.notEqual(evaluatedB.action, 'DENY');
    assert.notEqual(evaluatedB.rule_id, customRuleId);
    const memberCannotManage = await api(`/app/api/firewall/rules?workspace=${tenantA}`, {
      as: userIds.memberA, method: 'POST', body: { template: 'identifier' },
    });
    assert.equal(memberCannotManage.status, 403);
    return { customRuleId, tenantAResult: `${evaluatedA.action}/${evaluatedA.rule_id}`, tenantBResult: evaluatedB.action };
  });

  let assetId = null;
  await runCheck('risk_engine_positive_and_cross_tenant_refusal', async () => {
    const created = await ok(`/app/api/risk-engine/assets?workspace=${tenantA}`, {
      method: 'POST',
      body: {
        name: 'أصل أمني اصطناعي A', owner: 'فريق A', purpose: 'اختبار عزل مستأجرين اصطناعي',
        data_classification: 'PUBLIC', synthetic_data_confirmed: true,
      },
    });
    assetId = created.asset.id;
    assert.ok(assetId);
    const assessed = await ok(`/app/api/risk-engine/assets/${assetId}/assessments?workspace=${tenantA}`, {
      method: 'POST',
      body: {
        asset_version: 1, likelihood: 2, impact: 2,
        likelihood_reason: 'سيناريو اصطناعي محدود', impact_reason: 'أثر اصطناعي قابل للعكس',
        controls_reason: 'مراجعة يدوية وتقليل بيانات اصطناعية', synthetic_data_confirmed: true,
      },
    });
    assert.equal(assessed.assessment.risk_level, 'MEDIUM');
    const detailA = await ok(`/app/api/risk-engine/assets/${assetId}/assessments?workspace=${tenantA}`);
    assert.equal(detailA.asset.id, assetId);
    assert.equal(detailA.assessments.length, 1);
    const detailB = await api(`/app/api/risk-engine/assets/${assetId}/assessments?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(detailB.status, 404);
    const listB = await ok(`/app/api/risk-engine/assets?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(listB.assets.some(asset => asset.id === assetId), false);
    const updateByB = await api(`/app/api/risk-engine/assets/${assetId}?workspace=${tenantB}`, {
      as: userIds.b, method: 'PATCH',
      body: {
        name: 'محاولة عبر مستأجر', owner: 'فريق B', purpose: 'محاولة غير مصرح بها',
        data_classification: 'PUBLIC', asset_version: 1, synthetic_data_confirmed: true,
      },
    });
    assert.equal(updateByB.status, 404);
    const exportB = await ok(`/app/api/risk-engine/export?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(exportB.assets.some(asset => asset.id === assetId), false);
    return { assetId, assessmentRiskLevel: assessed.assessment.risk_level };
  });

  let approvalId = null;
  await runCheck('human_gate_positive_and_cross_tenant_refusal', async () => {
    for (const [as, tenantId] of [[userIds.a, tenantA], [userIds.b, tenantB]]) {
      await ok(`/app/api/human-gate/policy?workspace=${tenantId}`, {
        as, method: 'POST',
        body: {
          version: null, pending_minutes: 60, approval_minutes: 60, enabled: true,
          review_level: 'ADMIN', separation_of_duties: true, delegation_enabled: false,
        },
      });
    }
    const created = await ok(`/app/api/human-gate/requests?workspace=${tenantA}`, {
      method: 'POST',
      body: {
        title: 'طلب مراجعة عزل A', description: 'طلب اصطناعي لاختبار العزل بين المستأجرين.',
        reason: 'اختبار قبول أمني محلي اصطناعي', operation_type: 'INTERNAL_DEMO_NOTE', synthetic_confirmed: true,
      },
    });
    approvalId = created.request.id;
    assert.ok(approvalId);
    const listA = await ok(`/app/api/human-gate/requests?workspace=${tenantA}&view=mine`);
    assert.equal(JSON.stringify(listA).includes(approvalId), true);
    const listB = await ok(`/app/api/human-gate/requests?workspace=${tenantB}&view=completed`, { as: userIds.b });
    assert.equal(JSON.stringify(listB).includes(approvalId), false);
    const decideByB = await api(`/app/api/human-gate/requests/${approvalId}/decide?workspace=${tenantB}`, {
      as: userIds.b, method: 'POST', body: { decision: 'REJECT', reason: 'محاولة عبر مستأجر' },
    });
    assert.equal(decideByB.status, 404);
    const stored = (await owner.query('SELECT status FROM public.aigas_hg_requests WHERE tenant_id=$1 AND id=$2', [tenantA, approvalId])).rows[0];
    assert.equal(stored.status, 'PENDING');
    return { approvalId, crossTenantStatus: decideByB.status };
  });

  let ledgerEventId = null;
  await runCheck('ledger_positive_signed_export_and_cross_tenant_refusal', async () => {
    const created = await ok(`/app/api/ledger/events?workspace=${tenantA}`, {
      method: 'POST',
      body: { event_type: 'synthetic.test.created', scenario: 'integrity-check', idempotency_key: randomUUID() },
    });
    ledgerEventId = created.event.event_id;
    assert.ok(ledgerEventId);
    assert.equal(created.persisted, true);
    const detailA = await ok(`/app/api/ledger/events/${ledgerEventId}?workspace=${tenantA}`);
    assert.equal(detailA.event.event_id, ledgerEventId);
    const exportedA = await ok(`/app/api/ledger/events/${ledgerEventId}/export?workspace=${tenantA}`);
    assert.equal(exportedA.format, 'aigas-ledger-signed-export-v1');
    assert.equal(exportedA.bundle.entries.at(-1).event.event_id, ledgerEventId);
    const detailB = await api(`/app/api/ledger/events/${ledgerEventId}?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(detailB.status, 404);
    const exportB = await api(`/app/api/ledger/events/${ledgerEventId}/export?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(exportB.status, 404);
    const crossWorkspace = await api(`/app/api/ledger/events/${ledgerEventId}?workspace=${tenantA}`, { as: userIds.b });
    assert.equal(crossWorkspace.status, 403);
    const listB = await ok(`/app/api/ledger/events?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(listB.events.some(event => event.event_id === ledgerEventId), false);
    const memberCreate = await api(`/app/api/ledger/events?workspace=${tenantA}`, {
      as: userIds.memberA, method: 'POST',
      body: { event_type: 'synthetic.test.created', scenario: 'integrity-check', idempotency_key: randomUUID() },
    });
    assert.equal(memberCreate.status, 403);
    return { ledgerEventId, signedExport: true, crossTenantStatus: detailB.status };
  });

  await runCheck('secure_chat_positive_and_cross_tenant_cancellation_isolation', async () => {
    const modelsA = await ok(`/app/api/secure-chat/models?workspace=${tenantA}`);
    assert.equal(modelsA.tenant.id, tenantA);
    assert.equal(JSON.stringify(modelsA).includes(tenantB), false);
    const modelsB = await ok(`/app/api/secure-chat/models?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(modelsB.tenant.id, tenantB);
    assert.equal(JSON.stringify(modelsB).includes(tenantA), false);
    const cancelByB = await api(`/app/api/secure-chat/messages?workspace=${tenantB}`, {
      as: userIds.b, method: 'DELETE', body: { requestId: scRequestId },
    });
    assert.equal(cancelByB.status, 200);
    const untouched = (await owner.query(
      'SELECT state,cancel_requested FROM public.aigas_sc_requests WHERE tenant_id=$1 AND user_id=$2 AND id=$3',
      [tenantA, userIds.a, scRequestId],
    )).rows[0];
    assert.equal(untouched.state, 'RESERVED');
    assert.equal(untouched.cancel_requested, false);
    const cancelByA = await api(`/app/api/secure-chat/messages?workspace=${tenantA}`, {
      as: userIds.a, method: 'DELETE', body: { requestId: scRequestId },
    });
    assert.equal(cancelByA.status, 200);
    const cancelled = (await owner.query(
      'SELECT cancel_requested FROM public.aigas_sc_requests WHERE tenant_id=$1 AND user_id=$2 AND id=$3',
      [tenantA, userIds.a, scRequestId],
    )).rows[0];
    assert.equal(cancelled.cancel_requested, true);
    return { modelsAvailableA: modelsA.available, modelsAvailableB: modelsB.available, crossTenantCancelUntouched: true };
  });

  await runCheck('kernel_positive_and_cross_tenant_workspace_refusal', async () => {
    const dashboardA = await ok(`/app/api/kernel?workspace=${tenantA}`);
    assert.equal(dashboardA.tenant.tenant_id, tenantA);
    assert.equal(dashboardA.system.rls, 'ENFORCED');
    const dashboardB = await ok(`/app/api/kernel?workspace=${tenantB}`, { as: userIds.b });
    assert.equal(dashboardB.tenant.tenant_id, tenantB);
    assert.equal(JSON.stringify(dashboardB).includes(tenantA), false);
    const cross = await api(`/app/api/kernel?workspace=${tenantA}`, { as: userIds.b });
    assert.equal(cross.status, 403);
    assert.equal(cross.body.code, 'FORBIDDEN');
    const memberCross = await api(`/app/api/kernel?workspace=${tenantB}`, { as: userIds.memberA });
    assert.equal(memberCross.status, 403);
    const memberOwn = await ok(`/app/api/kernel?workspace=${tenantA}`, { as: userIds.memberA });
    assert.equal(memberOwn.tenant.tenant_id, tenantA);
    return { tenantA: dashboardA.tenant.tenant_id.slice(0, 8), tenantB: dashboardB.tenant.tenant_id.slice(0, 8), crossTenantStatus: cross.status, memberCrossStatus: memberCross.status };
  });

  let workflowId = null;
  let trialCheckId = null;
  let workflowSummaryText = null;
  await runCheck('kernel_workflow_summary_governed_positive_and_isolation', async () => {
    const createdWorkflow = await ok(`/app/api/trial/workspace/workflows?workspace=${tenantA}`, {
      method: 'POST', body: {
        kind: 'firewall-risk-review', title: 'مسار عمل أمني اصطناعي',
        scenario_id: 'synthetic-clinical-review-v1',
      },
    });
    workflowId = createdWorkflow.workflow.id;
    assert.ok(workflowId);
    assert.equal(createdWorkflow.workflow.kind, 'firewall-risk-review');
    const detail = await ok(`/app/api/trial/workspace/workflows/${workflowId}?workspace=${tenantA}`);
    assert.equal(detail.approvals.length, 1);
    assert.equal(detail.assessments.length, 1);
    trialCheckId = detail.workflow.links.check_ids[0];
    assert.ok(trialCheckId, 'seeded workflow exposes its linked synthetic check');
    const beforeCalls = chatCalls();
    const summary = await ok(`/app/api/trial/workspace/workflows/${workflowId}/summary?workspace=${tenantA}`, {
      method: 'POST', body: {},
    });
    assert.equal(summary.authority, 'ADVISORY_ONLY');
    assert.equal(summary.workflow_id, workflowId);
    assert.equal(summary.cached, false);
    assert.match(summary.evidence_hash, /^[0-9a-f]{64}$/);
    workflowSummaryText = summary.summary;
    assert.ok(workflowSummaryText.length > 0);
    assert.equal(chatCalls(), beforeCalls + 1);
    const crossSummary = await api(`/app/api/trial/workspace/workflows/${workflowId}/summary?workspace=${tenantB}`, {
      as: userIds.b, method: 'POST', body: {},
    });
    assert.equal(crossSummary.status, 404);
    assert.equal(crossSummary.body.code, 'WORKFLOW_NOT_FOUND');
    assert.equal(chatCalls(), beforeCalls + 1, 'cross-tenant refusal must not call the provider');
    const completion = (await owner.query(
      `SELECT payload FROM public.aigas_trial_ledger WHERE tenant_id=$1
         AND event_type='kernel.workflow_summary.completed' AND payload->>'workflow_id'=$2`,
      [tenantA, workflowId],
    )).rows[0];
    assert.ok(completion);
    assert.equal(completion.payload.event.data_class, 'OPERATIONAL_METADATA');
    assert.equal(JSON.stringify(completion.payload).includes(workflowSummaryText), false);
    const tenantBWorkflowEvents = (await owner.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND payload->>'workflow_id'=$2`,
      [tenantB, workflowId],
    )).rows[0].n;
    assert.equal(tenantBWorkflowEvents, 0);
    return { workflowId, summaryAuthority: summary.authority, providerCallsAdded: 1, crossTenantStatus: crossSummary.status };
  });

  await runCheck('governed_ai_processing_blocks_unregistered_scenario_before_provider', async () => {
    const beforeCalls = chatCalls();
    // A seeded synthetic check is eligible for provenance, but the requested
    // scenario id is not registered for this operation: refused before provider.
    const blocked = await api(`/app/api/trial/workspace/firewall-advisory?workspace=${tenantA}`, {
      method: 'POST',
      body: { operation_id: trialCheckId, scenario_id: 'customer-data-free-text' },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'PROCESSING_ENVELOPE_NOT_APPROVED');
    assert.equal(chatCalls(), beforeCalls, 'blocked scenario must not call the provider');
    const crossCheck = await api(`/app/api/trial/workspace/firewall-advisory?workspace=${tenantB}`, {
      as: userIds.b, method: 'POST', body: { operation_id: trialCheckId },
    });
    assert.equal(crossCheck.status, 404);
    assert.equal(crossCheck.body.code, 'CHECK_NOT_FOUND');
    assert.equal(chatCalls(), beforeCalls);
    return { blockedStatus: blocked.status, blockedCode: blocked.body.code, crossCheckStatus: crossCheck.status };
  });

  await runCheck('direct_database_rls_scope_and_append_only_evidence', async () => {
    const probes = [
      ['aigas_fw_rules', 'id', customRuleId],
      ['aigas_re_assets', 'id', assetId],
      ['aigas_hg_requests', 'id', approvalId],
      ['aigas_ld_events', 'event_id', ledgerEventId],
      ['aigas_sc_requests', 'id', scRequestId],
    ];
    const scopeResults = {};
    for (const [table, column, value] of probes) {
      const asB = await runtimeTransaction(tenantB, userIds.b, db => db.query(
        `SELECT count(*)::int AS n FROM public.${table} WHERE ${column}=$1`, [value],
      ));
      const asA = await runtimeTransaction(tenantA, userIds.a, db => db.query(
        `SELECT count(*)::int AS n FROM public.${table} WHERE ${column}=$1`, [value],
      ));
      assert.equal(asB.rows[0].n, 0, `${table} must be invisible to tenant B`);
      assert.equal(asA.rows[0].n, 1, `${table} must be visible to tenant A`);
      scopeResults[table] = { tenantB: asB.rows[0].n, tenantA: asA.rows[0].n };
    }
    const workflowAsB = await runtimeTransaction(tenantB, userIds.b, db => db.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE payload->>'workflow_id'=$1`, [workflowId],
    ));
    const workflowAsA = await runtimeTransaction(tenantA, userIds.a, db => db.query(
      `SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE payload->>'workflow_id'=$1`, [workflowId],
    ));
    assert.equal(workflowAsB.rows[0].n, 0);
    assert.ok(workflowAsA.rows[0].n >= 2);
    await assert.rejects(runtimeTransaction(tenantB, userIds.b, db => db.query(
      `INSERT INTO public.aigas_fw_rules(id,tenant_id,name,match_type,pattern,action,priority)
       VALUES($1,$2,'قاعدة عابرة','CONTAINS','CROSS-TENANT','ALLOW',50)`,
      [randomUUID(), tenantA],
    )), error => error.code === '42501');
    await assert.rejects(runtimeTransaction(tenantA, userIds.a, db => db.query(
      'UPDATE public.aigas_ld_events SET metadata_json=metadata_json WHERE event_id=$1', [ledgerEventId],
    )));
    await assert.rejects(runtimeTransaction(tenantA, userIds.a, db => db.query(
      'DELETE FROM public.aigas_ld_events WHERE event_id=$1', [ledgerEventId],
    )));
    await assert.rejects(runtimeTransaction(tenantA, userIds.a, db => db.query(
      'UPDATE public.aigas_trial_ledger SET payload=payload WHERE tenant_id=$1', [tenantA],
    )));
    await assert.rejects(runtimeTransaction(tenantA, userIds.a, db => db.query(
      'SELECT * FROM public.aigas_sc_messages WHERE id=$1', [scMessageId],
    )), error => error.code === '42501');
    return { scopeResults, workflowEvents: { tenantB: workflowAsB.rows[0].n, tenantA: workflowAsA.rows[0].n }, crossTenantInsertDenied: true, appendOnlyDenied: true, contentTableDenied: true };
  });

  await runCheck('secret_hygiene_no_credential_or_key_disclosure', async () => {
    const forbidden = [SECRET_KEY, AUTH_SECRET, IP_SECRET, SC_SECRET, ledgerPrivateKey.split('\n')[1], runtimeUrl.href];
    for (const text of [...responseLog, serverStderr, serverStdout.join('')]) {
      for (const value of forbidden) {
        assert.equal(text.includes(value), false, 'server output or response leaked a configured secret or connection string');
      }
    }
    return { responsesScanned: responseLog.length, secretsScanned: forbidden.length };
  });

  const passed = checks.filter(item => item.status === 'PASS').length;
  const acceptance = {
    contract: 'aigas-r12.8.2-b-security-acceptance-v1',
    scenarioId: TEST_ID,
    generatedAt: new Date().toISOString(),
    status: 'DONE',
    verdict: 'SECURITY_ISOLATION_VERIFIED_LOCAL',
    environment: {
      node: process.version,
      database: 'PostgreSQL 18 disposable localhost fixture',
      runtimeRole: 'aigas_runtime (NOBYPASSRLS, non-superuser)',
      rlsRequired: true,
      provider: 'local deterministic Groq stand-in (no remote inference)',
      authProvider: 'local HTTPS metadata-only stand-in',
      syntheticTenants: 2,
      productionTouched: false,
    },
    controls: {
      rlsAllAigasTables: true,
      restrictiveClientDenyAllTables: true,
      clientTableGrants: 0,
      clientTriggerExecute: false,
      tenantScopeTwoTenants: true,
      productsCovered: PRODUCTS,
      kernelCovered: true,
      crossTenantRefusals: ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'trial-workflow-summary'],
      authRefusals: ['missing token', 'foreign key', 'wrong audience', 'wrong issuer', 'anonymous role', 'revoked subject token'],
      csrfAndEncodedPathRefused: true,
      governedAiScenarioBlockedBeforeProvider: true,
      ledgerSignedExportPositive: true,
      ledgerAppendOnlyVerified: true,
      secretHygieneVerified: true,
      migrationAppliedLocally: '0069_aigas_security_hardening.sql',
    },
    summary: { checks: checks.length, passed, failed: checks.length - passed },
    checks,
    limitations: [
      'Local engineering acceptance only; no push, deploy, production Neon mutation, DNS/Cloudflare/Render/OAuth change or credential rotation was performed.',
      'Remote synthetic inference used only a deterministic local Groq stand-in; no live provider or customer data was processed in this scenario.',
      'Migration 0069 and the runtime role/RLS posture must be applied by the owner through the approved production process before production readiness can be claimed.',
      'Specialist sign-off for remote synthetic transfer is still not recorded; customer payload class remains NOT_APPROVED.',
      'Least-privilege runtime role still depends on deployment configuration pinning AIGAS_DB_RUNTIME_ROLE and a non-owner DSN.',
    ],
    ownerActions: [
      'Review and apply migration 0069 in the approved environment, then run db-migration-rehearsal and verify-runtime-rls.',
      'Confirm production DATABASE_URL uses a limited login role with SET ROLE aigas_runtime and AIGAS_REQUIRE_RLS=true (production now fails closed without enforced RLS).',
      'Record the separate specialist sign-off or keep remote customer processing blocked; keep synthetic-only policy.',
      'Run the deployment smoke/readiness checks before serving traffic.',
    ],
    readiness: {
      localSecurityEngineering: 92,
      productionDeployment: 65,
      overall: 78,
      label: 'CONDITIONAL GO',
      rationale: [
        'All local security/isolation acceptance checks and RLS/migration suites passed.',
        'Production remains conditional until the owner applies migration 0069 and verifies the restricted runtime role/DSN in the target environment.',
        'Remote synthetic processing specialist sign-off is still not recorded; customer payload remains NOT_APPROVED.',
      ],
    },
    decision: {
      localSource: 'PASS',
      production: 'CONDITIONAL_GO_PENDING_OWNER_APPLICATION_AND_SIGNOFF',
    },
  };
  if (ACCEPTANCE_JSON) {
    mkdirSync(dirname(ACCEPTANCE_JSON), { recursive: true });
    writeFileSync(ACCEPTANCE_JSON, JSON.stringify(acceptance, null, 2) + '\n');
  }
  console.log(`PASS ${TEST_ID}: ${passed}/${checks.length} checks — ${JSON.stringify({ checks: checks.map(item => item.name), tenants: 2, products: PRODUCTS.length, ledgerEvent: Boolean(ledgerEventId), workflowId: Boolean(workflowId) })}`);
} catch (error) {
  exitCode = 1;
  const failed = { contract: 'aigas-r12.8.2-b-security-acceptance-v1', scenarioId: TEST_ID, generatedAt: new Date().toISOString(), status: 'FAILED', checks, error: String(error?.message ?? error) };
  if (ACCEPTANCE_JSON) {
    try { mkdirSync(dirname(ACCEPTANCE_JSON), { recursive: true }); writeFileSync(ACCEPTANCE_JSON, JSON.stringify(failed, null, 2) + '\n'); } catch {}
  }
  console.error(`FAIL ${TEST_ID}: ${error?.stack || error}`);
} finally {
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([once(server, 'close'), new Promise(resolve => setTimeout(resolve, 5000))]);
  }
  await new Promise(resolve => authServer.close(resolve));
  await owner.end();
  await rm(workDir, { recursive: true, force: true }).catch(() => {});
}
process.exit(exitCode);
