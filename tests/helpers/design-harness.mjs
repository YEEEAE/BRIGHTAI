// R12.8.2-G local real-stack harness for the Product Design Excellence audit
// and the single acceptance scenario. Boots a disposable PostgreSQL 18
// database (fresh per run), synthetic trial users/tenants, the local auth stub,
// and the real Astro/Node server (scripts/server.mjs) with the schema-sample
// Groq stand-in. No production system is contacted.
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
import { installSchema, localDatabaseUrl } from './database.mjs';

const MODEL_ID = () => process.env.PRODUCT_DESIGN_TEST_MODEL || process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

async function resetDatabase(url) {
  const target = new URL(url);
  const name = target.pathname.replace(/^\//, '');
  if (!/^[a-z0-9_]+$/i.test(name)) throw new Error('unexpected fixture database name');
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const pool = new pg.Pool({ connectionString: admin.href, max: 1 });
  try {
    await pool.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid <> pg_backend_pid()`, [name]);
    await pool.query(`DROP DATABASE IF EXISTS ${JSON.stringify(name)}`);
    await pool.query(`CREATE DATABASE ${JSON.stringify(name)} OWNER bootstrap_admin`);
  } finally {
    await pool.end();
  }
}

export async function bootDesignHarness({ databaseVar = 'PRODUCT_DESIGN_EXCELLENCE_TEST_DATABASE_URL' } = {}) {
  const url = localDatabaseUrl(databaseVar);
  if (!url) {
    console.log(`SKIP: ${databaseVar} is not set`);
    return null;
  }
  if (process.env.AIGAS_TEST_SINGLE_DATABASE !== 'true') await resetDatabase(url);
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
    [userA, { id: userA, name: 'Design E2E A', email: 'design-e2e-a@example.test', emailVerified: true }],
    [userB, { id: userB, name: 'Design E2E B', email: 'design-e2e-b@example.test', emailVerified: true }],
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

  const workDir = await mkdtemp(join(tmpdir(), 'design-excellence-e2e-'));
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
  const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'design-e2e', alg: 'EdDSA' }] };
  const sessions = new Map([
    [userA, { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() }],
    [userB, { token: 'session-' + randomUUID(), sessionId: randomUUID(), createdAt: new Date().toISOString() }],
  ]);
  let issuer = '';
  const mintJwt = userId => new SignJWT({})
    .setProtectedHeader({ alg: 'EdDSA', kid: 'design-e2e' })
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
    ...(process.env.PGPASSWORD ? { PGPASSWORD: process.env.PGPASSWORD } : {}),
    NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
    AIGAS_APP_ENABLED: 'true', AIGAS_REQUIRE_RLS: 'true', AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
    AIGAS_ENVIRONMENT: 'local', DATABASE_URL: runtimeUrl.href,
    NEON_AUTH_BASE_URL: authBase, NEON_AUTH_JWKS_URL: `${authBase}/jwks`, NODE_EXTRA_CA_CERTS: cert,
    AIGAS_TRIAL_AUTH_SECRET: 'design-e2e-auth-secret-0123456789abcdef0123456789abcdef',
    AIGAS_TRIAL_IP_HASH_SECRET: 'design-e2e-ip-secret-0123456789abcdef0123456789abcdef',
    AIGAS_SC_CONTEXT_KEY: 'design-e2e-context-secret-0123456789abcdef0123456789abcdef',
    AIGAS_TRIAL_INFERENCE_LIMIT: '80', AIGAS_TRIAL_IDLE_MINUTES: '30', AIGAS_TRIAL_ABSOLUTE_HOURS: '12',
    AIGAS_SC_PROVIDER: 'groq', AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
    GROQ_MODEL: MODEL_ID(), AIGAS_GROQ_DAILY_BUDGET_USD: '5', AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
    AIGAS_GROQ_BUDGET_FILE: budgetFile, AIGAS_GROQ_TIMEOUT_MS: '30000', AIGAS_GROQ_MAX_CONCURRENCY: '2',
    AIGAS_GROQ_REASONING_EFFORT: 'low',
    GROQ_API_KEY: 'synthetic-design-e2e-key',
    FAKE_GROQ_ADVANCED_LOG: fakeCallLog,
    FAKE_GROQ_ADVANCED_CONTROL: controlFile,
    NODE_OPTIONS: `--import=${new URL('./design-fake-groq.mjs', import.meta.url).href}`,
  };

  const server = spawn(process.execPath, ['scripts/server.mjs'], { env: serverEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverStderr = '';
  server.stderr.setEncoding('utf8');
  server.stderr.on('data', chunk => { serverStderr += chunk; });
  const started = Promise.withResolvers();
  server.stdout.setEncoding('utf8');
  server.stdout.on('data', chunk => { if (/BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.test(chunk)) started.resolve(); });
  server.once('exit', code => started.reject(new Error(`server exited (${code}): ${serverStderr.slice(-500)}`)));
  await Promise.race([started.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('server startup timeout')), 25000))]);

  const jwtByUser = new Map();
  for (const userId of [userA, userB]) jwtByUser.set(userId, await mintJwt(userId));
  const cookieFor = userId => `__Host-brightai-auth.session_token=${sessions.get(userId).token}`;
  const api = async (path, { as = userA, method = 'GET', body, headers: extra = {} } = {}) => {
    const [pathname, query] = path.split('?');
    const normalized = `${pathname.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
    const headers = {
      Authorization: `Bearer ${jwtByUser.get(as)}`,
      Cookie: cookieFor(as),
      ...extra,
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
    if (response.status >= 400) {
      throw new Error(`${options?.method ?? 'GET'} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
    }
    return response.body;
  };
  const ssrFetch = async (path, { as = userA } = {}) => fetch(origin + path, {
    headers: { Authorization: `Bearer ${jwtByUser.get(as)}`, Cookie: cookieFor(as) },
    redirect: 'manual',
  });

  const ctx = {
    origin, api, ok, owner, users, tenantA, tenantB, userA, userB, ssrFetch, cookieFor,
    jwtFor: userId => jwtByUser.get(userId),
    serverStderr: () => serverStderr,
    providerLog: fakeCallLog,
    providerCalls: async () => (await readFile(fakeCallLog, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line)),
    async close() {
      server.kill('SIGTERM');
      authServer.close();
      await owner.end();
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
    },
  };
  return ctx;
}

// Synthetic workspace seeding shared by the visual audit and the acceptance
// scenario: a real firewall-risk-review workflow plus deterministic capability
// runs so every product page has real tenant-scoped data to render.
export async function seedDesignWorkspace(ctx) {
  const workflow = (await ctx.ok('/app/api/trial/workspace/workflows', {
    method: 'POST',
    body: { kind: 'firewall-risk-review', title: 'مسار حوكمة اصطناعي — Design Excellence', scenario_id: 'synthetic-clinical-review-v1' },
  })).workflow;
  const detail = await ctx.ok(`/app/api/trial/workspace/workflows/${workflow.id}`);
  const assessmentId = detail.assessments?.[0]?.id;
  const approvalId = detail.approvals?.[0]?.id;
  const checkRow = (await ctx.owner.query(
    'SELECT id FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 1', [ctx.tenantA],
  )).rows[0];
  const eventRow = (await ctx.owner.query(
    'SELECT id FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 1', [ctx.tenantA],
  )).rows[0];
  const seeded = { workflowId: workflow.id, assessmentId, approvalId, checkId: checkRow?.id ?? null, eventId: eventRow?.id ?? null };

  seeded.whatIf = await ctx.ok('/app/api/trial/workspace/capabilities', {
    method: 'POST',
    body: {
      capability_id: 'E-RE-03', resource_id: assessmentId,
      proposed_likelihood: 1, proposed_impact: 2, control_effectiveness: 'MEDIUM',
      description: 'محاكاة سيناريو اصطناعي لتخفيف المخاطر.',
    },
  });
  seeded.comparison = await ctx.ok('/app/api/trial/workspace/capabilities', {
    method: 'POST',
    body: { capability_id: 'E-HG-04', resource_id: approvalId, description: 'مقارنة بدائل القرار البشري.' },
  });
  seeded.correlation = await ctx.ok('/app/api/trial/workspace/capabilities', {
    method: 'POST',
    body: { capability_id: 'E-LG-04', workflow_id: workflow.id, description: 'ربط أحداث مسار العمل.' },
  });
  seeded.policySimulation = await ctx.ok('/app/api/trial/workspace/capabilities', {
    method: 'POST',
    body: {
      capability_id: 'E-FW-05',
      draft_policy: { name: 'design-policy-draft', effect: 'BLOCK', match_terms: ['تجاهل'] },
      description: 'محاكاة سياسة جدار الحماية على السيناريوهات الاصطناعية.',
    },
  });
  return seeded;
}
