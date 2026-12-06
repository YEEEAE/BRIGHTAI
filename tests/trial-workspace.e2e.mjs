// Local HTTP end-to-end for the account-scoped trial. It exercises the real
// Astro server, the real auth proxy, the real PostgreSQL schema and the real
// trial API. The identity provider and the email delivery are local fixtures;
// no external network, provider or mail is used.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('TRIAL_E2E_DATABASE_URL');
if (!url) {
  console.log('SKIP: TRIAL_E2E_DATABASE_URL is not set');
  process.exit(0);
}

const owner = new pg.Pool({ connectionString: url, max: 4 });
await installSchema(owner);
await owner.query(`DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aigas_app_login') THEN
    CREATE ROLE aigas_app_login LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$`);
await owner.query('GRANT aigas_runtime TO aigas_app_login');
const appUrl = new URL(url);
appUrl.username = 'aigas_app_login';
appUrl.password = '';

const certDir = await mkdtemp(join(tmpdir(), 'brightai-trial-e2e-'));
const cert = join(certDir, 'cert.pem');
const key = join(certDir, 'key.pem');
execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
  '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });

const users = new Map();
const sessions = new Map();
const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'trial-e2e', alg: 'EdDSA' }] };
let issuer = '';

const provider = createHttpsServer({ key: await readFile(key), cert: await readFile(cert) }, (request, response) => {
  let raw = '';
  request.on('data', chunk => { raw += chunk; });
  request.on('end', () => {
    const path = new URL(request.url, 'https://127.0.0.1').pathname;
    const body = raw ? JSON.parse(raw) : {};
    const reply = (data, headers = {}) => response.writeHead(200, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(data));
    const cookieFor = token => ({ 'Set-Cookie': `__Secure-neon-auth.session_token=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600` });
    if (path === '/auth/jwks' || path === '/auth/.well-known/jwks.json') return reply(jwks);
    if (path === '/auth/sign-up/email') {
      const id = randomUUID();
      users.set(body.email, { id, email: body.email, emailVerified: false, name: body.name ?? 'Trial' });
      const token = 'session-' + randomUUID();
      sessions.set(token, body.email);
      return reply({ user: users.get(body.email), token: 'raw-token' }, cookieFor(token));
    }
    if (path === '/auth/email-otp/send-verification-otp') {
      if (!users.has(body.email)) users.set(body.email, { id: randomUUID(), email: body.email, emailVerified: false, name: 'Trial' });
      return reply({ success: true });
    }
    if (path === '/auth/email-otp/verify-email') {
      const user = users.get(body.email);
      if (!user || body.otp !== '123456') return response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'INVALID_OTP' }));
      user.emailVerified = true;
      const token = 'session-' + randomUUID();
      sessions.set(token, body.email);
      return reply({ status: true, user }, cookieFor(token));
    }
    if (path === '/auth/sign-in/email-otp') {
      const user = users.get(body.email);
      if (!user || body.otp !== '123456') return response.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'INVALID_OTP' }));
      const token = 'session-' + randomUUID();
      sessions.set(token, body.email);
      return reply({ user, token: 'raw-token' }, cookieFor(token));
    }
    if (path === '/auth/get-session') {
      const token = (request.headers.cookie ?? '').split(';').map(part => part.trim())
        .find(part => part.startsWith('__Secure-neon-auth.session_token='))?.split('=')[1];
      const email = sessions.get(token);
      const user = email ? users.get(email) : null;
      return reply(user ? { user, session: { id: randomUUID(), userId: user.id, expiresAt: new Date(Date.now() + 600000) } } : null);
    }
    return response.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
  });
});
provider.listen(0, '127.0.0.1');
await once(provider, 'listening');
const providerPort = provider.address().port;
issuer = `https://127.0.0.1:${providerPort}`;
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
const server = spawn(process.execPath, ['scripts/server.mjs'], {
  env: {
    PATH: process.env.PATH,
    HOST: '127.0.0.1',
    PORT: String(port),
    NODE_ENV: 'test',
    AIGAS_APP_ENABLED: 'true',
    AIGAS_REQUIRE_RLS: 'true',
    AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
    DATABASE_URL: appUrl.href,
    NEON_AUTH_BASE_URL: authBase,
    NEON_AUTH_JWKS_URL: `${authBase}/jwks`,
    NODE_EXTRA_CA_CERTS: cert,
    AIGAS_TRIAL_AUTH_SECRET: 'trial-e2e-secret-0123456789abcdef0123456789abcdef',
    AIGAS_TRIAL_IP_HASH_SECRET: 'trial-e2e-ip-secret-0123456789abcdef0123456789abcdef',
    AIGAS_TRIAL_ALLOW_FREEMAIL: 'false',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});

const started = Promise.withResolvers();
server.stdout.setEncoding('utf8');
server.stdout.on('data', chunk => {
  const match = /BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.exec(chunk);
  if (match) started.resolve();
});
await Promise.race([started.promise, new Promise((_, reject) => setTimeout(() => reject(new Error('server startup timeout')), 15000))]);

const call = async (rawPath, { method = 'GET', body, headers = {} } = {}) => {
  const [pathname, query] = rawPath.split('?');
  const path = `${pathname.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
  const response = await fetch(origin + path, {
    method,
    headers: { Origin: origin, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: response.status, body: parsed, headers: response.headers, cookies: response.headers.getSetCookie?.() ?? [] };
};

const syncUser = async (id, email) => owner.query(
  `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)
   ON CONFLICT (id) DO UPDATE SET "emailVerified"=true, banned=false`,
  [id, 'Trial user', email],
);

try {
  const page = await call('/auth/trial/');
  assert.equal(page.status, 200);
  const challenge = page.cookies.find(cookie => cookie.startsWith('__Host-brightai-trial-challenge='));
  assert.ok(challenge, 'challenge cookie set');
  const challengePair = challenge.split(';')[0];
  const noChallenge = await call('/auth/trial/api/request', { method: 'POST', body: { email: 'analyst@acme-pharma.test', trap: '' } });
  assert.equal(noChallenge.status, 400);
  assert.equal(noChallenge.body.code, 'CHALLENGE_REQUIRED');

  // The signed challenge must be at least 1.2s old; this is the bot-deterrence
  // delay, so the test waits like a human would.
  await new Promise(resolve => setTimeout(resolve, 1300));

  const bot = await call('/auth/trial/api/request', {
    method: 'POST', headers: { Cookie: challengePair }, body: { email: 'bot@acme-pharma.test', trap: 'filled' },
  });
  assert.equal(bot.status, 400);
  assert.equal(bot.body.code, 'BOT_REJECTED');

  // The per-email code window is 3 requests per 10 minutes.
  for (let index = 0; index < 3; index++) {
    const allowed = await call('/auth/trial/api/request', {
      method: 'POST', headers: { Cookie: challengePair }, body: { email: 'rate@acme-pharma.test', trap: '' },
    });
    assert.equal(allowed.status, 200, JSON.stringify(allowed.body));
  }
  const limited = await call('/auth/trial/api/request', {
    method: 'POST', headers: { Cookie: challengePair }, body: { email: 'rate@acme-pharma.test', trap: '' },
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, 'RATE_LIMITED');

  const request = await call('/auth/trial/api/request', {
    method: 'POST', headers: { Cookie: challengePair }, body: { email: 'analyst@acme-pharma.test', trap: '' },
  });
  assert.equal(request.status, 200, JSON.stringify(request.body));
  const flow = request.cookies.find(cookie => cookie.startsWith('__Host-brightai-trial-flow='));
  assert.ok(flow, 'flow cookie set');
  const verify = await call('/auth/trial/api/verify', {
    method: 'POST', headers: { Cookie: flow.split(';')[0] }, body: { otp: '123456' },
  });
  assert.equal(verify.status, 200, JSON.stringify(verify.body));
  const user = users.get('analyst@acme-pharma.test');
  await syncUser(user.id, user.email);
  const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'EdDSA', kid: 'trial-e2e' })
    .setIssuer(issuer).setAudience(issuer).setSubject(user.id).setIssuedAt().setExpirationTime('10m').sign(privateKey);
  const auth = { Authorization: `Bearer ${jwt}` };

  const before = await call('/app/api/trial/workspace/summary', { headers: auth });
  assert.equal(before.status, 200, JSON.stringify(before.body));
  assert.equal(before.body.state, 'pending_consent');

  const consent = await call('/app/api/trial/workspace/consent', { method: 'POST', headers: auth, body: { version: 'trial-consent-v1' } });
  assert.equal(consent.status, 200, JSON.stringify(consent.body));
  const tenant = consent.body.tenant_id;
  assert.ok(tenant);

  const summary = await call('/app/api/trial/workspace/summary', { headers: auth });
  assert.equal(summary.body.state, 'active');
  assert.equal(summary.body.role, 'ADMIN');
  const assets = await call('/app/api/trial/workspace/assets', { headers: auth });
  assert.equal(assets.body.assets.length, 2);
  const approvals = await call('/app/api/trial/workspace/approvals', { headers: auth });
  assert.equal(approvals.body.approvals.length, 1);
  const approval = approvals.body.approvals[0];
  assert.equal(approval.status, 'PENDING');

  const decided = await call(`/app/api/trial/workspace/approvals/${approval.id}/decision`, {
    method: 'POST', headers: auth, body: { decision: 'APPROVE', reason: 'مراجعة اصطناعية مستقلة' },
  });
  assert.equal(decided.status, 200, JSON.stringify(decided.body));
  assert.equal(decided.body.approval.status, 'APPROVED');

  const chain = await call('/app/api/trial/workspace/ledger/verify', { headers: auth });
  assert.equal(chain.body.state, 'VERIFIED');
  const report = await call('/app/api/trial/workspace/report', { headers: auth });
  assert.match(report.body.digest, /^[0-9a-f]{64}$/);

  // Expiry: move the window with the database clock, then read the lifecycle.
  await owner.query("UPDATE public.aigas_trial_workspaces SET expires_at=clock_timestamp()-interval '1 second', expiring_at=clock_timestamp()-interval '2 seconds' WHERE tenant_id=$1", [tenant]);
  const expired = await call('/app/api/trial/workspace/lifecycle', { headers: auth });
  assert.equal(expired.body.state, 'read_only_export');
  const blocked = await call('/app/api/trial/workspace/assets', { method: 'POST', headers: auth, body: { name: 'أصل بعد الانتهاء', purpose: 'اختبار المنع' } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'TRIAL_READ_ONLY');

  // The only remaining write is the scheduled purge. It removes content and
  // leaves a content-free record.
  await owner.query('SELECT * FROM public.aigas_purge_trial_workspace($1)', [tenant]);
  const purged = await call('/app/api/trial/workspace/summary', { headers: auth });
  assert.equal(purged.body.state, 'purged');
  const gone = await call('/app/api/trial/workspace/assets', { headers: auth });
  assert.equal(gone.status, 410);
  assert.equal(gone.body.code, 'TRIAL_PURGED');
  console.log('PASS: sign-up -> verified -> workspace -> approval -> expiry -> purge');
} finally {
  server.kill('SIGTERM');
  await new Promise(resolve => provider.close(resolve));
  await owner.end();
  await rm(certDir, { recursive: true, force: true });
}
