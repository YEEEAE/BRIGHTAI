// Real-browser verification of the direct Google OAuth CTA journey.
// Run after `npm run build` against a fresh, disposable localhost PostgreSQL 18
// database:
//   KERNEL_AUTH_E2E_DATABASE_URL=postgres://postgres@127.0.0.1:55444/google_auth_e2e \
//     node tests/google-direct-auth.e2e.mjs
// The Neon Auth provider and Google are HTTPS fixtures on 127.0.0.1; no real
// account, provider or external service is contacted.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createHttpsServer, get as httpsGet } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const { chromium } = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
const dbUrl = localDatabaseUrl('KERNEL_AUTH_E2E_DATABASE_URL');
assert.ok(dbUrl, 'Set KERNEL_AUTH_E2E_DATABASE_URL to a fresh, disposable PostgreSQL 18 database on localhost.');
const db = new pg.Pool({ connectionString: dbUrl });
const appDbUrl = new URL(dbUrl);
if (!process.env.KERNEL_AUTH_E2E_APP_DATABASE_URL) {
  appDbUrl.username = 'aigas_app_login';
  appDbUrl.password = '';
} else {
  appDbUrl.href = process.env.KERNEL_AUTH_E2E_APP_DATABASE_URL;
}

const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'fixture-key', alg: 'EdDSA' }] };
const directory = await mkdtemp(join(tmpdir(), 'brightai-google-direct-'));
const appProcesses = [];
const desktopEmail = 'desktop.trial@example.test';
const mobileEmail = 'mobile.trial@example.test';
const users = new Map();
const sessions = new Map();
const googleFlows = new Map();
const verifierUsers = new Map();
const socialFailures = { remaining: 0 };
let appOrigin = '';
let issuer = '';
let upstream;
let browser;

const providerJson = (res, data, status = 200, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(data));
};

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw;
}

function sessionToken(req) {
  const cookie = req.headers.cookie ?? '';
  return /(?:^|;\s*)__Secure-neon-auth\.session_token=([^;]+)/.exec(cookie)?.[1] ?? null;
}

function challengeState(req) {
  const cookie = req.headers.cookie ?? '';
  return /(?:^|;\s*)__Secure-neon-auth\.session_challenge=([^;]+)/.exec(cookie)?.[1] ?? null;
}

async function ensureUser(email) {
  if (!users.has(email)) {
    const entry = { id: randomUUID(), email };
    users.set(email, entry);
    await db.query(
      `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified")
       VALUES($1,'Synthetic Google User',$2,false,true)
       ON CONFLICT (id) DO UPDATE SET "emailVerified"=true, banned=false`,
      [entry.id, email],
    );
  }
  return users.get(email);
}

const userPayload = user => ({ id: user.id, name: 'Synthetic Google User', email: user.email, emailVerified: true });

async function provider(req, res) {
  const url = new URL(req.url, 'https://fixture.invalid');
  if (url.pathname === '/branch/auth/jwks' || url.pathname === '/branch/auth/.well-known/jwks.json') {
    return providerJson(res, jwks);
  }
  if (url.pathname === '/branch/auth/sign-in/social') {
    if (socialFailures.remaining > 0) {
      socialFailures.remaining--;
      return providerJson(res, { code: 'SOCIAL_UNAVAILABLE' }, 503);
    }
    const body = JSON.parse((await readBody(req)) || '{}');
    assert.equal(body.provider, 'google');
    assert.equal(req.headers.cookie, undefined);
    const state = randomUUID();
    googleFlows.set(state, { callback: body.callbackURL });
    const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    google.searchParams.set('state', state);
    google.searchParams.set('response_type', 'code');
    google.searchParams.set('redirect_uri', `${issuer}/branch/auth/callback/google`);
    google.searchParams.set('code_challenge_method', 'S256');
    google.searchParams.set('code_challenge', 'F'.repeat(43));
    return providerJson(res, { url: google.href, redirect: true }, 200, {
      'Set-Cookie': `__Secure-neon-auth.session_challenge=${state}; Max-Age=600; Secure; HttpOnly`,
    });
  }
  if (url.pathname === '/branch/auth/get-session') {
    const verifier = url.searchParams.get('neon_auth_session_verifier');
    if (verifier) {
      assert.equal(url.searchParams.get('disableCookieCache'), 'true');
      const state = challengeState(req);
      const entry = verifierUsers.get(verifier);
      if (!state || !googleFlows.has(state) || !entry || entry.state !== state) {
        return providerJson(res, null, 401);
      }
      verifierUsers.delete(verifier);
      googleFlows.delete(state);
      const user = await ensureUser(entry.email);
      const token = randomBytes(24).toString('base64url');
      const now = new Date();
      const session = {
        id: randomUUID(), userId: user.id, createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
      };
      sessions.set(token, { ...session, email: user.email });
      return providerJson(res, { user: userPayload(user), session }, 200, {
        'Set-Cookie': `__Secure-neon-auth.session_token=${token}; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax`,
      });
    }
    assert.equal(url.searchParams.get('disableCookieCache'), 'true');
    const token = sessionToken(req);
    const session = token ? sessions.get(token) : null;
    if (!session || Date.parse(session.expiresAt) <= Date.now()) return providerJson(res, null);
    const user = await ensureUser(session.email);
    return providerJson(res, {
      user: userPayload(user),
      session: { id: session.id, userId: user.id, createdAt: session.createdAt, expiresAt: session.expiresAt },
    });
  }
  if (url.pathname === '/branch/auth/token') {
    const token = sessionToken(req);
    const session = token ? sessions.get(token) : null;
    if (!session) return providerJson(res, { code: 'NO_SESSION' }, 401);
    const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'EdDSA', kid: 'fixture-key' })
      .setIssuer(issuer).setAudience(issuer).setSubject(session.userId).setIssuedAt().setExpirationTime('10m').sign(privateKey);
    return providerJson(res, { token: jwt });
  }
  if (url.pathname === '/branch/auth/sign-out') {
    const token = sessionToken(req);
    if (token) sessions.delete(token);
    return providerJson(res, { success: true });
  }
  return providerJson(res, { code: 'UNKNOWN_FIXTURE_ROUTE' }, 404);
}

async function startApp({ cert, key }) {
  const probe = createTcpServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const origin = `https://127.0.0.1:${port}`;
  const endpoint = `https://127.0.0.1:${upstream.address().port}/branch/auth`;
  const proc = spawn(process.execPath, ['scripts/server.mjs'], {
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
      AIGAS_APP_ENABLED: 'true', AIGAS_GOOGLE_OAUTH_ENABLED: 'true',
      NODE_EXTRA_CA_CERTS: cert, SERVER_CERT_PATH: cert, SERVER_KEY_PATH: key,
      DATABASE_URL: appDbUrl.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      NEON_AUTH_BASE_URL: endpoint, NEON_AUTH_JWKS_URL: `${endpoint}/jwks`,
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  appProcesses.push(proc);
  const ca = await readFile(cert);
  for (let attempt = 0; attempt < 150; attempt++) {
    if (proc.exitCode !== null) throw new Error(`BRIGHTAI server exited with ${proc.exitCode}`);
    const ready = await new Promise(resolve => {
      httpsGet(`${origin}/auth/sign-up/`, { ca }, response => { response.resume(); resolve(true); })
        .on('error', () => resolve(false));
    });
    if (ready) return origin;
    await delay(80);
  }
  throw new Error('BRIGHTAI server did not start');
}

async function expectNoOverflow(page, label) {
  for (const width of [390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label} at ${width}px`);
  }
}

const trialRow = async userId => (await db.query(
  `SELECT w.tenant_id, w.started_at, w.expires_at, w.state, m.role
   FROM public.aigas_trial_workspaces w
   JOIN public.aigas_memberships m ON m.tenant_id = w.tenant_id AND m.user_id = w.owner_user_id
   WHERE w.owner_user_id = $1`, [userId])).rows[0] ?? null;

const workspaceCount = async userId => (await db.query(
  'SELECT count(*)::int AS n FROM public.aigas_trial_workspaces WHERE owner_user_id=$1', [userId])).rows[0].n;

async function api(page, path) {
  return page.evaluate(async target => {
    const tokenResponse = await fetch('/auth/api/token/', {
      headers: { Accept: 'application/json', 'X-Force-Fetch': 'true' }, credentials: 'same-origin', cache: 'no-store',
    });
    const token = tokenResponse.ok ? (await tokenResponse.json().catch(() => null))?.token : null;
    const response = await fetch(target, {
      headers: { Accept: 'application/json', ...(typeof token === 'string' ? { Authorization: `Bearer ${token}` } : {}) },
      credentials: 'same-origin', cache: 'no-store',
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, path);
}

try {
  await installSchema(db);
  const keyPath = join(directory, 'localhost.key');
  const certPath = join(directory, 'localhost.crt');
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-keyout', keyPath, '-out', certPath, '-subj', '/CN=127.0.0.1',
    '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const key = await readFile(keyPath);
  const cert = await readFile(certPath);
  upstream = createHttpsServer({ key, cert }, (req, res) => {
    provider(req, res).catch(error => {
      process.stderr.write(`${error.stack}\n`);
      providerJson(res, { code: 'FIXTURE_ERROR' }, 500);
    });
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  issuer = `https://127.0.0.1:${upstream.address().port}`;
  appOrigin = await startApp({ cert: certPath, key: keyPath });

  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  context.setDefaultTimeout(45000);
  const page = await context.newPage();
  const notFound = [];
  page.on('response', response => {
    if (response.status() === 404 && response.url().startsWith(appOrigin)) notFound.push(response.url());
  });
  for (const pattern of ['https://www.googletagmanager.com/**', 'https://*.google-analytics.com/**',
    'https://*.analytics.google.com/**', 'https://*.googletagmanager.com/**']) {
    await context.route(pattern, route => route.abort());
  }
  const googleRequests = [];
  let googleOutcome = 'success';
  let googleEmail = desktopEmail;
  await context.route('https://accounts.google.com/**', async route => {
    const url = new URL(route.request().url());
    assert.equal(url.origin, 'https://accounts.google.com');
    assert.equal(url.pathname, '/o/oauth2/v2/auth');
    const state = url.searchParams.get('state');
    const flow = state ? googleFlows.get(state) : null;
    assert.ok(flow, 'Google request must belong to an initiated server flow');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(url.searchParams.get('redirect_uri'), `${issuer}/branch/auth/callback/google`);
    googleRequests.push(url.href);
    const callback = new URL(flow.callback);
    if (googleOutcome === 'cancel') {
      callback.searchParams.set('error', 'access_denied');
    } else {
      const verifier = randomUUID();
      verifierUsers.set(verifier, { email: googleEmail, state });
      callback.searchParams.set('neon_auth_session_verifier', verifier);
    }
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });

  // 1. Cancellation: the CTA goes directly to Google and returns to the account
  //    page without creating a session or workspace.
  googleOutcome = 'cancel';
  googleEmail = desktopEmail;
  await page.goto(`${appOrigin}/`);
  const cta = page.locator('[data-google-cta]');
  await cta.waitFor({ state: 'visible' });
  await expectNoOverflow(page, 'home');
  await cta.click();
  await page.waitForURL(/\/auth\/sign-up\//);
  await page.locator('[data-auth-status]').filter({ hasText: /أُلغيت المتابعة/ }).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('google'), 'cancelled');
  assert.equal((await context.cookies()).some(item => item.name === '__Host-brightai-auth.session_token'), false);
  assert.equal(await workspaceCount(users.get(desktopEmail)?.id ?? randomUUID()), 0);
  const cancelResponse = await context.request.get(`${appOrigin}/auth/sign-in/?returnTo=%2Fapp%2Flab%2F`, { maxRedirects: 0 });
  assert.equal(cancelResponse.status(), 200);
  assert.match(cancelResponse.headers()['cache-control'], /private, no-store/);
  assert.match(cancelResponse.headers()['cloudflare-cdn-cache-control'] ?? '', /no-store/);

  // 2. Provider failure: the header CTA falls back to the account page, which
  //    surfaces a retryable status instead of a raw JSON error.
  await page.goto(`${appOrigin}/`);
  socialFailures.remaining = 2;
  await cta.click();
  await page.waitForURL(/\/auth\/sign-in\//);
  await page.locator('[data-google-status]').filter({ hasText: /تعذر بدء تسجيل الدخول/ }).waitFor();
  socialFailures.remaining = 0;

  // 3. New desktop user: home -> Google -> callback -> /app/lab/ -> explicit
  //    consent -> workspace + 48h trial + five products + Kernel.
  googleOutcome = 'success';
  googleEmail = desktopEmail;
  await page.goto(`${appOrigin}/`);
  const desktopCallback = page.waitForResponse(response => new URL(response.url()).pathname === '/auth/google/callback/');
  await cta.click();
  const callbackResponse = await desktopCallback;
  assert.equal(callbackResponse.status(), 303);
  assert.equal(callbackResponse.headers()['location'], '/app/lab/');
  assert.match(callbackResponse.headers()['cache-control'], /private, no-store/);
  assert.match(callbackResponse.headers()['cloudflare-cdn-cache-control'] ?? '', /no-store/);
  await page.waitForURL(`${appOrigin}/app/lab/`);
  assert.equal(googleRequests.length >= 2, true);
  await page.locator('[data-lab-consent]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-lab-workspace]').isVisible(), false);
  const desktopBeforeConsent = await ensureUser(desktopEmail);
  assert.equal(await workspaceCount(desktopBeforeConsent.id), 0, 'workspace must not exist before consent');
  const pendingSummary = await api(page, '/app/api/trial/workspace/summary/');
  assert.equal(pendingSummary.status, 200);
  assert.equal(pendingSummary.body.state, 'pending_consent');
  assert.equal(pendingSummary.body.tenant_id, null);
  for (const slug of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    assert.equal(pendingSummary.body.products[slug].enabled, false, `no product before consent: ${slug}`);
  }
  await expectNoOverflow(page, 'consent');
  const consentResponsePromise = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/app/api/trial/workspace/consent/' && response.request().method() === 'POST');
  await page.locator('[data-lab-consent-check]').check();
  await page.locator('[data-lab-consent-accept]').click();
  const consentResponse = await consentResponsePromise;
  assert.equal(consentResponse.status(), 200, await consentResponse.text());
  await page.locator('[data-lab-workspace]').waitFor({ state: 'visible' });
  await page.locator('[data-lab-status]').filter({ hasText: 'مساحة العمل جاهزة' }).waitFor();
  await expectNoOverflow(page, 'workspace');
  const labHeaders = await context.request.get(`${appOrigin}/app/lab/`, { maxRedirects: 0 });
  assert.equal(labHeaders.status(), 200);
  assert.match(labHeaders.headers()['cache-control'], /private, no-store/);
  assert.match(labHeaders.headers()['cdn-cache-control'] ?? '', /no-store/);
  assert.match(labHeaders.headers()['cloudflare-cdn-cache-control'] ?? '', /no-store/);
  const sessionHeaders = await context.request.get(`${appOrigin}/auth/api/get-session/?disableCookieCache=true`, { maxRedirects: 0 });
  assert.equal(sessionHeaders.status(), 200);
  assert.match(sessionHeaders.headers()['cache-control'], /private, no-store/);

  const desktopUser = await ensureUser(desktopEmail);
  const desktopTrial = await trialRow(desktopUser.id);
  assert.ok(desktopTrial, 'trial workspace created after consent');
  assert.equal(desktopTrial.state, 'active');
  assert.equal(desktopTrial.role, 'ADMIN');
  assert.equal(new Date(desktopTrial.expires_at) - new Date(desktopTrial.started_at), 48 * 60 * 60 * 1000);
  const consentRecord = (await db.query(
    'SELECT text_version FROM public.aigas_trial_consents WHERE tenant_id=$1 AND user_id=$2',
    [desktopTrial.tenant_id, desktopUser.id])).rows[0];
  assert.equal(consentRecord?.text_version, 'trial-consent-v1');

  const summary = await api(page, '/app/api/trial/workspace/summary/');
  assert.equal(summary.status, 200);
  assert.equal(summary.body.state, 'active');
  assert.equal(summary.body.tenant_id, desktopTrial.tenant_id);
  for (const slug of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    assert.equal(summary.body.products[slug].enabled, true, slug);
  }
  assert.equal(new Date(summary.body.lifecycle.expires_at) - new Date(summary.body.lifecycle.started_at), 48 * 60 * 60 * 1000);
  const kernel = await api(page, '/app/api/kernel/');
  assert.equal(kernel.status, 200, JSON.stringify(kernel.body));
  // Kernel services answer for the signed-in account; the eligibility policy
  // keeps the synthetic trial workspace out of enterprise tenant selection.
  assert.equal(kernel.body.memberships.some(item => item.tenant_id === desktopTrial.tenant_id), false);
  assert.equal(desktopTrial.role, 'ADMIN');

  for (const slug of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    await page.locator(`[data-lab-nav="${slug}"]`).click();
    await page.waitForURL(`${appOrigin}/app/lab/${slug}/`);
    await page.locator(`#${slug}`).waitFor({ state: 'visible' });
    await page.locator('[data-lab-status]').filter({ hasText: 'مساحة العمل جاهزة' }).waitFor();
  }
  await page.goto(`${appOrigin}/app/lab/kernel/`);
  await page.locator('[data-kernel]').waitFor({ state: 'visible' });

  // 4. Session reuse: a valid session reaches the lab or selected product
  //    without contacting Google again.
  const googleCount = googleRequests.length;
  await page.goto(`${appOrigin}/`);
  await cta.click();
  await page.waitForURL(`${appOrigin}/app/lab/`);
  await page.locator('[data-lab-workspace]').waitFor({ state: 'visible' });
  assert.equal(googleRequests.length, googleCount, 'existing session must not restart Google');
  await page.goto(`${appOrigin}/auth/sign-in/?returnTo=%2Fapp%2Flab%2Fledger%2F`);
  await page.waitForURL(`${appOrigin}/app/lab/ledger/`);
  await page.locator('#ledger').waitFor({ state: 'visible' });
  assert.equal(googleRequests.length, googleCount);
  const restored = await page.context().newPage();
  await restored.goto(`${appOrigin}/app/lab/risk-engine/`);
  await restored.locator('#risk-engine').waitFor({ state: 'visible' });
  await restored.close();

  // 5. Mobile new user completes the same direct journey at 390px.
  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  mobileContext.setDefaultTimeout(45000);
  for (const pattern of ['https://www.googletagmanager.com/**', 'https://*.google-analytics.com/**',
    'https://*.analytics.google.com/**', 'https://*.googletagmanager.com/**']) {
    await mobileContext.route(pattern, route => route.abort());
  }
  let mobileGoogleRequests = 0;
  await mobileContext.route('https://accounts.google.com/**', async route => {
    const url = new URL(route.request().url());
    const state = url.searchParams.get('state');
    const flow = state ? googleFlows.get(state) : null;
    assert.ok(flow);
    const callback = new URL(flow.callback);
    const verifier = randomUUID();
    verifierUsers.set(verifier, { email: mobileEmail, state });
    callback.searchParams.set('neon_auth_session_verifier', verifier);
    mobileGoogleRequests++;
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  const mobilePage = await mobileContext.newPage();
  await mobilePage.goto(`${appOrigin}/`);
  await mobilePage.locator('[data-google-cta]').waitFor({ state: 'visible' });
  assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await mobilePage.locator('[data-google-cta]').click();
  await mobilePage.waitForURL(`${appOrigin}/app/lab/`);
  await mobilePage.locator('[data-lab-consent]').waitFor({ state: 'visible' });
  assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await workspaceCount((await ensureUser(mobileEmail)).id), 0);
  await mobilePage.locator('[data-lab-consent-check]').check();
  await mobilePage.locator('[data-lab-consent-accept]').click();
  await mobilePage.locator('[data-lab-workspace]').waitFor({ state: 'visible' });
  await mobilePage.locator('[data-lab-status]').filter({ hasText: ' مساحة العمل جاهزة' }).waitFor();
  assert.equal(await mobilePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const mobileTrial = await trialRow((await ensureUser(mobileEmail)).id);
  assert.ok(mobileTrial);
  assert.equal(new Date(mobileTrial.expires_at) - new Date(mobileTrial.started_at), 48 * 60 * 60 * 1000);
  assert.equal(mobileGoogleRequests, 1);
  await mobileContext.close();

  // 6. Returning user: sign out, then start again from the home CTA. The same
  //    trial workspace is reused with its original clock (never reset).
  await page.goto(`${appOrigin}/app/lab/`);
  await page.locator('[data-workspace-account] summary').click();
  await page.locator('[data-account-sign-out]').click();
  await page.locator('[data-confirm-sign-out]').click();
  await page.waitForURL(`${appOrigin}/products/#lab`);
  assert.equal((await context.cookies()).some(item => item.name === '__Host-brightai-auth.session_token'), false);
  const beforeRelogin = await trialRow(desktopUser.id);
  await page.goto(`${appOrigin}/`);
  await cta.click();
  await page.waitForURL(`${appOrigin}/app/lab/`);
  await page.locator('[data-lab-workspace]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-lab-consent]').isVisible(), false);
  const afterRelogin = await trialRow(desktopUser.id);
  assert.equal(afterRelogin.tenant_id, beforeRelogin.tenant_id);
  assert.equal(new Date(afterRelogin.started_at).toISOString(), new Date(beforeRelogin.started_at).toISOString());
  assert.equal(new Date(afterRelogin.expires_at).toISOString(), new Date(beforeRelogin.expires_at).toISOString());
  assert.equal(await workspaceCount(desktopUser.id), 1);

  // 6b. Anonymous deep-link entry auto-starts Google and returns to the exact
  //     selected product route, not the overview.
  await page.locator('[data-workspace-account] summary').click();
  await page.locator('[data-account-sign-out]').click();
  await page.locator('[data-confirm-sign-out]').click();
  await page.waitForURL(`${appOrigin}/products/#lab`);
  assert.equal((await context.cookies()).some(item => item.name === '__Host-brightai-auth.session_token'), false);
  googleOutcome = 'success';
  googleEmail = desktopEmail;
  const productCallback = page.waitForResponse(response => new URL(response.url()).pathname === '/auth/google/callback/');
  await page.goto(`${appOrigin}/auth/sign-in/?returnTo=%2Fapp%2Flab%2Fledger%2F`);
  const productReturn = await productCallback;
  assert.equal(productReturn.status(), 303);
  assert.equal(productReturn.headers()['location'], '/app/lab/ledger/');
  await page.waitForURL(`${appOrigin}/app/lab/ledger/`);
  await page.locator('[data-lab-workspace]').waitFor({ state: 'visible' });
  await page.locator('#ledger').waitFor({ state: 'visible' });
  await page.locator('[data-lab-status]').filter({ hasText: 'مساحة العمل جاهزة' }).waitFor();

  // 7. Expired session: invalidate the provider session; the protected API
  //    refuses it and the lab shows the anonymous public entry, not workspace data.
  for (const [token, session] of sessions) if (session.email === desktopEmail) sessions.delete(token);
  const expired = await api(page, '/app/api/trial/workspace/summary/');
  assert.equal(expired.status, 401);
  await page.goto(`${appOrigin}/app/lab/`);
  await page.locator('[data-lab-public]').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-lab-app]').count(), 0);
  assert.equal(await page.locator('[data-lab-workspace]').count(), 0);

  assert.deepEqual(notFound, [], 'no 404 response on the direct auth journey');
  console.log(JSON.stringify({
    result: 'PASS',
    desktopUser: desktopEmail,
    mobileUser: mobileEmail,
    products: ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat'],
    kernelPolicyRespected: true,
    consentEnforced: true,
    sessionReuse: true,
    mobileAndDesktop: true,
    reLoginPreservedTrialWindow: true,
    expiredSessionRejected: true,
    no404: true,
  }, null, 2));
} finally {
  await browser?.close().catch(() => {});
  for (const proc of appProcesses) if (proc.exitCode === null) proc.kill('SIGTERM');
  await new Promise(resolve => upstream?.close(resolve) ?? resolve());
  await db.end().catch(() => {});
  await rm(directory, { recursive: true, force: true }).catch(() => {});
}
