import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, get } from 'node:https';
import { createServer as reservePort } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { installSchema } from './database.mjs';

export const labPath = '/app/lab/secure-chat/';
export const workspaceApi = '/app/api/trial/workspace/';
export const chatApi = `${workspaceApi}secure-chat/`;
export const loopback = '127.0.0.1';

export function seo15Database(variable) {
  assert.notEqual(process.env.AIGAS_TEST_SINGLE_DATABASE, 'true', 'Schema reset is forbidden');
  const value = process.env[variable];
  assert.ok(value, `Set ${variable} to an empty disposable PG18 database`);
  const url = new URL(value);
  assert.equal(url.protocol, 'postgresql:');
  assert.equal(url.hostname, loopback);
  assert.ok(url.port && /^\/brightai_seo15_[a-z0-9_]+$/.test(url.pathname), 'Dedicated local fixture database required');
  assert.ok(!url.search && !url.hash, 'Fixture connection overrides are forbidden');
  return url;
}

export async function startSecureChatLab(t) {
  const dbUrl = seo15Database('CHAT_LAB_TEST_DATABASE_URL');
  const db = new pg.Client({ connectionString: dbUrl.href });
  await db.connect();
  t.after(() => db.end());
  await installSchema(db);
  const dir = await mkdtemp(join(tmpdir(), 'seo15-secure-chat-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const key = join(dir, 'local.key');
  const cert = join(dir, 'local.crt');
  const budget = join(dir, 'budget.json');
  const providerLog = join(dir, 'transport.ndjson');
  await writeFile(budget, '{"days":{},"months":{},"active":0,"failures":0,"openUntil":0}');
  await writeFile(providerLog, '');
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', `/CN=${loopback}`, '-addext', `subjectAltName=IP:${loopback}`],
  { stdio: 'ignore' });
  const ca = await readFile(cert);
  const { privateKey, publicKey } = await generateKeyPair('EdDSA');
  const user = { id: randomUUID(), name: 'Synthetic Lab User', email: 'seo15-lab@example.test', emailVerified: true };
  const sessionId = randomUUID(), sessionToken = randomUUID();
  const challenge = randomUUID(), initToken = randomUUID(), verifier = randomUUID();
  const createdAt = new Date().toISOString();
  const authCalls = { signIn: 0, verifiedSession: 0, jwks: 0 };
  await db.query('INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)',
    [user.id, user.name, user.email]);
  let issuer, token, callback, appOrigin;
  let initialized = false, issued = false;
  const session = () => ({
    user, session: { id: sessionId, userId: user.id, createdAt, expiresAt: new Date(Date.now() + 600000).toISOString() },
  });
  const upstream = createServer({ key: await readFile(key), cert: ca }, async (req, res) => {
    const url = new URL(req.url, issuer);
    const json = (status, data, headers = {}) =>
      res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(data));
    if (url.pathname === '/auth/jwks') {
      authCalls.jwks++;
      return json(200, { keys: [{ ...await exportJWK(publicKey), kid: 'seo15-local', alg: 'EdDSA' }] });
    }
    const cookie = '__Secure-neon-auth.session_token';
    if (url.pathname === '/auth/sign-in/social' && req.method === 'POST') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw);
      const target = new URL(body.callbackURL);
      if (body.provider !== 'google' || target.origin !== appOrigin || target.pathname !== '/auth/google/callback/' || callback) {
        return json(400, { code: 'INVALID_FIXTURE_FLOW' });
      }
      callback = target;
      return json(200, { url: `${issuer}/auth/sign-in/social/init?token=${initToken}` },
        { 'Set-Cookie': `__Secure-neon-auth.session_challenge=${challenge}; Max-Age=600; Secure; HttpOnly` });
    }
    // The local IdP models a completed upstream exchange without any request to Google.
    if (url.pathname === '/auth/sign-in/social/init' && url.searchParams.get('token') === initToken && callback && !initialized) {
      initialized = true;
      callback.searchParams.set('neon_auth_session_verifier', verifier);
      return res.writeHead(302, { Location: callback.href }).end();
    }
    if (url.pathname === '/auth/get-session' && url.searchParams.has('neon_auth_session_verifier')) {
      if (!initialized || issued || url.searchParams.get('neon_auth_session_verifier') !== verifier ||
          req.headers.cookie !== `__Secure-neon-auth.session_challenge=${challenge}` ||
          url.searchParams.get('disableCookieCache') !== 'true') return json(401, { code: 'INVALID_FIXTURE_FLOW' });
      issued = true;
      authCalls.signIn++;
      return json(200, session(), { 'Set-Cookie': `${cookie}=${sessionToken}; Path=/auth; Max-Age=600; Secure; HttpOnly` });
    }
    const signedIn = issued && req.headers.cookie?.split(';').some(pair => pair.trim() === `${cookie}=${sessionToken}`);
    if (url.pathname === '/auth/get-session' && url.searchParams.get('disableCookieCache') === 'true') {
      if (signedIn) authCalls.verifiedSession++;
      return json(200, signedIn ? session() : null);
    }
    if (url.pathname === '/auth/token') return signedIn ? json(200, { token }) : json(401, { code: 'NO_SESSION' });
    return json(404, { code: 'UNEXPECTED_FIXTURE_ROUTE' });
  }).listen(0, loopback);
  await once(upstream, 'listening');
  t.after(() => new Promise(resolve => upstream.close(resolve)));
  issuer = `https://${loopback}:${upstream.address().port}`;
  token = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'EdDSA', kid: 'seo15-local' })
    .setIssuer(issuer).setAudience(issuer).setSubject(user.id).setIssuedAt().setExpirationTime('10m').sign(privateKey);

  const probe = reservePort().listen(0, loopback);
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const origin = `https://${loopback}:${port}`;
  appOrigin = origin;
  dbUrl.username = 'aigas_app_login';
  dbUrl.password = '';
  const child = spawn(process.execPath, ['scripts/server.mjs'], {
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', HOST: loopback, PORT: String(port),
      NODE_OPTIONS: `--import=${new URL('./no-egress.mjs', import.meta.url).href} --import=${new URL('./secure-chat-lab-transport.mjs', import.meta.url).href}`,
      ...(process.env.PGPASSWORD ? { PGPASSWORD: process.env.PGPASSWORD } : {}),
      SERVER_CERT_PATH: cert, SERVER_KEY_PATH: key, NODE_EXTRA_CA_CERTS: cert,
      DATABASE_URL: dbUrl.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      NEON_AUTH_BASE_URL: `${issuer}/auth`, NEON_AUTH_JWKS_URL: `${issuer}/auth/jwks`,
      AIGAS_APP_ENABLED: 'true', AIGAS_GOOGLE_OAUTH_ENABLED: 'true', AIGAS_API_ORIGINS: origin, AIGAS_ENVIRONMENT: 'local',
      AIGAS_SC_PROVIDER: 'groq', AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
      AIGAS_TRIAL_INFERENCE_LIMIT: '20',
      AIGAS_TRIAL_IP_HASH_SECRET: randomBytes(32).toString('hex'),
      AIGAS_SC_CONTEXT_KEY: randomBytes(32).toString('hex'),
      GROQ_API_KEY: 'synthetic-seo15-transport-only', GROQ_MODEL: 'openai/gpt-oss-120b',
      AIGAS_GROQ_BUDGET_FILE: budget, AIGAS_GROQ_DAILY_BUDGET_USD: '5', AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
      FAKE_GROQ_ADVANCED_LOG: providerLog,
    },
    stdio: 'ignore',
  });
  const exited = once(child, 'exit');
  t.after(async () => { child.kill(); await exited; });
  for (let attempt = 0; attempt < 100; attempt++) {
    assert.equal(child.exitCode, null, 'Built server exited during fixture startup');
    const ready = await new Promise(resolve => {
      get(`${origin}/healthz/`, { ca }, res => { res.resume(); resolve(res.statusCode === 200); })
        .on('error', () => resolve(false));
    });
    if (ready) return {
      origin, issuer, db, authCalls,
      providerCalls: async () => (await readFile(providerLog, 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse),
    };
    await delay(50);
  }
  throw new Error('Run npm run build before starting the Secure Chat fixture');
}

export async function provisionChatAssessment(context, { origin, issuer }) {
  const start = await context.post(`${origin}/auth/google/start/`, {
    headers: { Origin: origin }, data: { destination: new URLSearchParams({ returnTo: labPath }).toString() },
  });
  assert.equal(start.status(), 200, 'Synthetic sign-in through the real auth proxy');
  const upstream = new URL((await start.json()).url);
  assert.equal(upstream.origin, issuer);
  assert.equal(upstream.pathname, '/auth/sign-in/social/init');
  const initialized = await context.get(upstream.href, { maxRedirects: 0 });
  assert.equal(initialized.status(), 302);
  const callback = new URL(initialized.headers().location);
  assert.equal(callback.origin, origin);
  assert.equal(callback.pathname, '/auth/google/callback/');
  const signIn = await context.get(callback.href, { maxRedirects: 0 });
  assert.equal(signIn.status(), 303);
  assert.equal(new URL(signIn.headers().location, origin).pathname, labPath);
  const tokenResponse = await context.get(`${origin}/auth/api/token/`, { headers: { 'X-Force-Fetch': 'true' } });
  assert.equal(tokenResponse.status(), 200, 'Token issued only for the fixture session');
  const { token } = await tokenResponse.json();
  assert.ok(typeof token === 'string' && token.length > 0);
  const post = (path, data) => context.post(`${origin}${workspaceApi}${path}/`, {
    headers: {
      Authorization: `Bearer ${token}`, Origin: origin,
      ...(['assets', 'assessments'].includes(path) ? { 'Idempotency-Key': randomUUID() } : {}),
    }, data,
  });
  const result = async (path, data) => {
    const response = await post(path, data);
    const body = await response.json();
    assert.equal(response.status(), 200, `${path}: ${body.code ?? 'UNEXPECTED_RESPONSE'}`);
    return body;
  };
  await result('consent', { version: 'trial-consent-v1' });
  const { asset } = await result('assets', { name: 'أصل اصطناعي', purpose: 'تقييم محلي باستخدام بيانات اختبار فقط.' });
  const { assessment } = await result('assessments', { asset_id: asset.id, likelihood: 1, impact: 1 });
  assert.equal(assessment.risk_level, 'LOW');
  return { assessment, post };
}
