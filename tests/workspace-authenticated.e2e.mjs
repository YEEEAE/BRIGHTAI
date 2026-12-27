// Run after npm run build. BRIGHTAI_PLAYWRIGHT_MODULE can point to a local Playwright installation.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, get as httpsGet } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { grantProduct, installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { measureHumanGate, inspectHumanGateAccessibility } from './helpers/human-gate-performance.mjs';

const { chromium } = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
const { default: AxeBuilder } = await import('@axe-core/playwright');
const dbUrl = localDatabaseUrl('KERNEL_AUTH_E2E_DATABASE_URL');
assert.ok(dbUrl, 'Set KERNEL_AUTH_E2E_DATABASE_URL to a fresh, disposable PostgreSQL 18 database on localhost.');
const db = new pg.Pool({ connectionString: dbUrl });
// The application never authenticates as the table owner. Migration 0047 provisions
// this least-privilege login with SET ROLE aigas_runtime and no direct grants; the
// owner connection above only prepares fixtures. A pre-provisioned credential can be
// supplied when the disposable cluster does not use trust authentication.
const appUrl = new URL(process.env.KERNEL_AUTH_E2E_APP_DATABASE_URL ?? dbUrl);
if (!process.env.KERNEL_AUTH_E2E_APP_DATABASE_URL) {
  appUrl.username = 'aigas_app_login';
  appUrl.password = '';
}
const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const otherPrivateKey = (await generateKeyPair('EdDSA')).privateKey;
const jwks = { keys: [{ ...await exportJWK(publicKey), kid: 'fixture-key', alg: 'EdDSA' }] };
const jwtIssuer = () => `https://127.0.0.1:${upstream.address().port}`;
const mintJwt = (userId, { key = privateKey, issuer = jwtIssuer(), audience = issuer, exp = '10m', iat } = {}) =>
  new SignJWT({}).setProtectedHeader({ alg: 'EdDSA', kid: 'fixture-key' })
    .setIssuer(issuer).setAudience(audience).setSubject(userId).setIssuedAt(iat).setExpirationTime(exp).sign(key);
const directory = await mkdtemp(join(tmpdir(), 'brightai-auth-browser-'));
const appProcesses = [];
const providerLog = join(directory, 'gd18-provider.ndjson');
const providerBudget = join(directory, 'gd18-budget.json');
await writeFile(providerLog, '');
await writeFile(providerBudget, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
const providerCalls = async () => (await readFile(providerLog, 'utf8')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));

const cookie = '__Secure-neon-auth.session_token';
const browserCookie = '__Host-brightai-auth.session_token';
const email = 'journey@example.test';
const password = randomBytes(24).toString('base64url');
const ownerEmail = 'owner@example.test';
const outsiderEmail = 'outsider@example.test';
const ownerPassword = randomBytes(24).toString('base64url');
const outsiderPassword = randomBytes(24).toString('base64url');
const id = '11111111-1111-4111-8111-111111111111';
const invitation = '22222222-2222-4222-8222-222222222222';
const workspace = '33333333-3333-4333-8333-333333333333';
const cookieHeader = `${cookie}=fixture-session; Path=/upstream; Domain=127.0.0.1; Max-Age=600; Secure; SameSite=None; Partitioned`;
const sessionHeader = token => `${cookie}=${token}; Path=/upstream; Domain=127.0.0.1; Max-Age=600; Secure; SameSite=None; Partitioned`;
const extraAccounts = new Map([[ownerEmail, { id: null, password: ownerPassword }], [outsiderEmail, { id: null, password: outsiderPassword }]]);
const sessions = new Map();
const sessionCreated = new Map();
const lastSignedOutSecond = new Map();
let created = false, verified = false, allowUnverified = false, expiresAt = 0, otpUses = 0, signupCalls = 0, nativeAccepts = 0;
const organization = randomUUID();
const inviter = randomUUID();
const outsider = randomUUID();
const googleId = randomUUID();
const googleEmail = 'google-journey@example.test';
const foreignWorkspace = randomUUID();
const jwts = new Map();
const googleFlows = new Map();
extraAccounts.get(ownerEmail).id = inviter;
extraAccounts.get(outsiderEmail).id = outsider;
let reloads = 0, upstreamOrigin, jwt, malformedSession = false;
const memberCount = async () => (await db.query('SELECT count(*)::int AS count FROM aigas_memberships WHERE user_id=$1 AND tenant_id=$2', [id, workspace])).rows[0].count;

async function seedInvitation() {
  await installSchema(db);
  await db.query('INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,false),($4,$5,$6,false,true),($7,$8,$9,false,true)', [id, 'Synthetic User', email, inviter, 'Synthetic Owner', ownerEmail, outsider, 'Synthetic Outsider', outsiderEmail]);
  await db.query('INSERT INTO aigas_tenants(id,name) VALUES($1,$2),($3,$4)', [workspace, 'Synthetic Workspace', foreignWorkspace, 'Foreign Workspace']);
  await db.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER'),($3,$4,'OWNER')", [workspace, inviter, foreignWorkspace, outsider]);
  await db.query('INSERT INTO neon_auth.organization(id,name) VALUES($1,$2)', [organization, 'Synthetic Workspace']);
  await db.query("INSERT INTO neon_auth.member(id,\"organizationId\",\"userId\",role) VALUES($1,$2,$3,'owner')", [randomUUID(), organization, inviter]);
  await db.query('INSERT INTO aigas_auth_organizations(tenant_id,organization_id,linked_by) VALUES($1,$2,$3)', [workspace, organization, inviter]);
  await db.query(`INSERT INTO neon_auth.invitation(id,email,status,"expiresAt","organizationId","inviterId",role)
    VALUES($1,$2,'pending',now()+interval '1 day',$3,$4,'member')`, [invitation, email, organization, inviter]);
  await db.query('INSERT INTO aigas_member_invitations(invitation_id,tenant_id,invited_by) VALUES($1,$2,$3)', [invitation, workspace, inviter]);
}
let browser, upstream;
const firstSignup = Promise.withResolvers();

const respond = (res, data, status = 200, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
  res.end(JSON.stringify(data));
};
const emailForId = new Map([[id, email], [inviter, ownerEmail], [outsider, outsiderEmail], [googleId, googleEmail]]);
const userFor = (userId, isVerified = verified) => ({ id: userId, email: emailForId.get(userId) ?? email, emailVerified: isVerified, name: 'Synthetic User' });
const user = () => userFor(id);
const issue = async (res, userId = id) => {
  const token = userId === id ? 'fixture-session' : randomBytes(16).toString('base64url');
  // JWT iat has second-level precision. The Kernel rejects tokens issued
  // within the revocation second, so fixture re-login starts after that boundary.
  const revokedAt = lastSignedOutSecond.get(userId);
  if (revokedAt !== undefined) {
    const remaining = (revokedAt + 1) * 1000 - Date.now();
    if (remaining > 0) await delay(remaining + 1);
  }
  sessions.set(token, userId);
  sessionCreated.set(token, new Date().toISOString());
  jwts.set(userId, await mintJwt(userId));
  if (userId === id) expiresAt = Date.now() + 600000;
  respond(res, { user: userFor(userId, userId === id ? verified : true), token: 'raw-fixture-session-token' }, 200, { 'Set-Cookie': sessionHeader(token) });
};

async function provider(req, res) {
  const url = new URL(req.url, 'https://fixture.invalid');
  if (url.pathname === '/branch/auth/jwks') return respond(res, jwks);
  if (url.pathname === '/branch/auth/.well-known/jwks.json') return respond(res, jwks);
  assert.equal(req.headers.origin, upstreamOrigin);
  assert.equal(req.headers['x-neon-auth-middleware'], 'true');
  assert.ok(!req.headers.cookie || /^__Secure-neon-auth\.(session_token|session_challenge)=[A-Za-z0-9_-]+$/.test(req.headers.cookie));
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const sessionToken = req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(cookie + '='))?.slice(cookie.length + 1);
  const sessionUserId = sessionToken ? sessions.get(sessionToken) : null;
  const signedIn = Boolean(sessionUserId) && (sessionUserId !== id || expiresAt > Date.now());

  switch (url.pathname) {
    case '/branch/auth/sign-in/social': {
      assert.equal(body.provider, 'google');
      assert.equal(req.headers.cookie, undefined);
      assert.equal(new URL(body.callbackURL).origin, upstreamOrigin);
      const state = randomUUID();
      googleFlows.set(state, { callback: body.callbackURL });
      const query = new URLSearchParams({
        state, response_type: 'code', redirect_uri: jwtIssuer() + '/branch/auth/callback/google',
        code_challenge_method: 'S256', code_challenge: 'F'.repeat(43),
      });
      return respond(res, { url: `https://accounts.google.com/o/oauth2/v2/auth?${query}`, redirect: true }, 200,
        { 'Set-Cookie': `__Secure-neon-auth.session_challenge=${state}; Max-Age=600; Secure; HttpOnly` });
    }
    case '/branch/auth/sign-up/email':
      signupCalls++;
      if (created) return respond(res, { code: 'USER_ALREADY_EXISTS', message: 'Email exists' }, 422);
      assert.equal(body.email, email);
      created = true;
      await firstSignup.promise;
      return respond(res, { user: user(), token: 'raw-fixture-token' });
    case '/branch/auth/email-otp/send-verification-otp':
      otpUses++;
      return body.email === email ? respond(res, { success: true }) : respond(res, { code: 'USER_NOT_FOUND' }, 400);
    case '/branch/auth/email-otp/verify-email':
      if (body.email !== email || body.otp !== '123456') return respond(res, { code: 'INVALID_OTP' }, 400);
      verified = true;
      await db.query('UPDATE neon_auth."user" SET "emailVerified"=true WHERE id=$1', [id]);
      return respond(res, { status: true, user: user() });
    case '/branch/auth/sign-in/email':
      if (body.email === 'mfa@example.test') return respond(res, { twoFactorRedirect: true }, 200, { 'Set-Cookie': sessionHeader('mfa-pending') });
      const extra = [...extraAccounts.entries()].find(([address]) => address === body.email);
      if (extra) {
        if (body.password !== extra[1].password) return respond(res, { code: 'INVALID_USER' }, 400);
        return issue(res, extra[1].id);
      }
      if (body.email !== email || body.password !== password) return respond(res, { code: 'INVALID_USER' }, 400);
      if (!verified && !allowUnverified) return respond(res, { code: 'EMAIL_NOT_VERIFIED' }, 403);
      return issue(res);
    case '/branch/auth/sign-in/email-otp':
      if (body.email !== email || body.otp !== '654321') return respond(res, { code: 'INVALID_OTP' }, 400);
      return issue(res);
    case '/branch/auth/get-session':
      if (url.searchParams.has('neon_auth_session_verifier')) {
        const state = req.headers.cookie?.split('=')[1];
        const flow = googleFlows.get(state);
        if (!flow || flow.verifier !== url.searchParams.get('neon_auth_session_verifier')) return respond(res, null, 401);
        googleFlows.delete(state);
        await db.query(`INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified")
          VALUES($1,'Synthetic Google User',$2,false,true) ON CONFLICT (id) DO NOTHING`, [googleId, googleEmail]);
        const token = randomBytes(20).toString('base64url');
        sessions.set(token, googleId);
        sessionCreated.set(token, new Date().toISOString());
        jwts.set(googleId, await mintJwt(googleId));
        return respond(res, {
          user: userFor(googleId, true),
          session: { id: randomUUID(), userId: googleId, expiresAt: new Date(Date.now() + 600000) },
        }, 200, { 'Set-Cookie': sessionHeader(token) });
      }
      assert.equal(url.searchParams.get('disableCookieCache'), 'true');
      reloads++;
      if (malformedSession) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end('<html>fixture outage</html>');
      }
      return respond(res, signedIn ? { user: userFor(sessionUserId, sessionUserId === id ? verified : true), session: { id: sessionUserId, userId: sessionUserId, createdAt: sessionCreated.get(sessionToken), expiresAt: new Date(expiresAt || Date.now() + 600000), token: 'raw-fixture-token' } } : null);
    case '/branch/auth/list-sessions':
      if (!signedIn) return respond(res, { code: 'NO_SESSION' }, 401);
      assert.equal(url.searchParams.has('view'), false);
      return respond(res, [{
        id: sessionUserId, userId: sessionUserId, createdAt: sessionCreated.get(sessionToken),
        expiresAt: new Date(Date.now() + 600000), token: 'raw-fixture-list-token',
      }]);
    case '/branch/auth/sign-out':
      if (sessionUserId === googleId) await delay(400);
      if (signedIn) lastSignedOutSecond.set(sessionUserId, Math.floor(Date.now() / 1000));
      if (sessionToken) {
        sessions.delete(sessionToken);
        sessionCreated.delete(sessionToken);
      }
      if (sessionUserId === id) expiresAt = 0;
      return respond(res, { success: true }, signedIn ? 200 : 401);
    case '/branch/auth/token':
      return signedIn ? respond(res, { token: jwts.get(sessionUserId) }) : respond(res, { code: 'NO_SESSION' }, 401);
    case '/branch/auth/organization/accept-invitation':
      assert.equal(body.invitationId, invitation);
      assert.ok(signedIn && verified);
      nativeAccepts++;
      // Model a request accepted by Neon whose response was lost.
      await db.query("UPDATE neon_auth.invitation SET status='accepted' WHERE id=$1", [invitation]);
      await db.query("INSERT INTO neon_auth.member(id,\"organizationId\",\"userId\",role) VALUES($1,$2,$3,'member')", [randomUUID(), organization, id]);
      return respond(res, { code: 'UPSTREAM_UNAVAILABLE' }, 503);
    default: return respond(res, { code: 'UNKNOWN_FIXTURE_ROUTE' }, 404);
  }
}

async function startApp({ enabled, configured, cert, key }) {
  const probe = createTcpServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  const origin = `${key ? 'https' : 'http'}://127.0.0.1:${port}`;
  const endpoint = `https://127.0.0.1:${upstream.address().port}/branch/auth`;
  const ca = key ? await readFile(cert) : null;
  const proc = spawn(process.execPath, ['scripts/server.mjs'], {
    env: {
      NODE_OPTIONS: `--import=${new URL('./helpers/no-egress.mjs', import.meta.url).href} --import=${new URL('./helpers/fake-groq-advanced.mjs', import.meta.url).href}`,
      FAKE_GROQ_ADVANCED_LOG: providerLog,
      GROQ_API_KEY: 'synthetic-gd18-fixture-key', GROQ_MODEL: 'openai/gpt-oss-120b',
      AIGAS_ENVIRONMENT: 'local', AIGAS_SC_PROVIDER: 'groq', AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic',
      AIGAS_TRIAL_INFERENCE_LIMIT: '20',
      AIGAS_TRIAL_IP_HASH_SECRET: 'synthetic-gd18-ip-binding-0123456789abcdef0123456789abcdef',
      AIGAS_SC_CONTEXT_KEY: 'synthetic-gd18-context-0123456789abcdef0123456789abcdef',
      AIGAS_GROQ_DAILY_BUDGET_USD: '5', AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
      AIGAS_GROQ_BUDGET_FILE: providerBudget,
      PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
      AIGAS_APP_ENABLED: String(enabled), NODE_EXTRA_CA_CERTS: cert,
      ...(key ? { SERVER_CERT_PATH: cert, SERVER_KEY_PATH: key, AIGAS_GOOGLE_OAUTH_ENABLED: 'true' } : {}),
      DATABASE_URL: appUrl.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      NEON_AUTH_BASE_URL: configured ? endpoint : '', NEON_AUTH_JWKS_URL: configured ? `${endpoint}/jwks` : '',
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  appProcesses.push(proc);
  for (let attempt = 0; attempt < 100; attempt++) {
    if (proc.exitCode !== null) throw new Error('BRIGHTAI server exited');
    if (key) {
      const ready = await new Promise(resolve => {
        httpsGet(origin + '/auth/sign-up/', { ca }, response => { response.resume(); resolve(true); })
          .on('error', () => resolve(false));
      });
      if (ready) return origin;
    } else if (await fetch(`${origin}/auth/sign-up/`).catch(() => null)) return origin;
    await delay(50);
  }
  throw new Error('BRIGHTAI server did not start');
}

try {
  await seedInvitation();
  const key = join(directory, 'localhost.key');
  const cert = join(directory, 'localhost.crt');
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1', '-keyout', key, '-out', cert,
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  upstream = createServer({ key: await readFile(key), cert: await readFile(cert) }, (req, res) => {
    provider(req, res).catch(error => { process.stderr.write(`${error.stack}\n`); respond(res, { code: 'FIXTURE_ERROR' }, 500); });
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const issuer = jwtIssuer();
  for (const userId of [id, inviter, outsider]) jwts.set(userId, await mintJwt(userId));
  jwt = jwts.get(id);
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const newInstance = await startApp({ enabled: true, configured: true, cert, key });
  upstreamOrigin = newInstance;
  const googleContext = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  const googlePage = await googleContext.newPage();
  const images = process.env.AUTH_EVIDENCE_DIR;
  const gd16Images = process.env.GD16_EVIDENCE_DIR ?? images;
  const gd17Images = process.env.GD17_EVIDENCE_DIR ?? images;
  if (gd16Images) await mkdir(gd16Images, { recursive: true });
  if (gd17Images) await mkdir(gd17Images, { recursive: true });
  if (images) await mkdir(images, { recursive: true });
  const screenshot = name => images && googlePage.screenshot({ path: join(images, `${name}.png`), fullPage: true });
  const accessibilityFailures = [];
  const audit = async name => {
    const result = await new AxeBuilder({ page: googlePage }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    if (result.violations.length) {
      console.error('Axe', name, JSON.stringify(result.violations.map(({ id, nodes }) => ({
        id, nodes: nodes.map(node => ({ target: node.target, summary: node.failureSummary })),
      }))));
      accessibilityFailures.push({ name, violations: result.violations.map(({ id, nodes }) => ({
        id, nodes: nodes.map(node => ({ target: node.target, summary: node.failureSummary })),
      })) });
    } else console.log('PASS axe', name);
  };
  let cancelGoogle = false;
  await googleContext.route('https://accounts.google.com/o/oauth2/v2/auth?**', async route => {
    const state = new URL(route.request().url()).searchParams.get('state');
    const flow = googleFlows.get(state);
    assert.ok(flow);
    const callback = new URL(flow.callback);
    if (cancelGoogle) callback.searchParams.set('error', 'access_denied');
    else {
      flow.verifier = randomUUID();
      callback.searchParams.set('neon_auth_session_verifier', flow.verifier);
    }
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  const entry = newInstance + '/auth/sign-up/?trial=48h&product=ledger';
  const googleButton = googlePage.getByRole('button', { name: 'المتابعة باستخدام Google' });
  await googlePage.goto(newInstance + '/products/ledger/');
  const publicStory = googlePage.getByRole('region', { name: 'استكشف رحلة الحوكمة' });
  await publicStory.locator('summary').first().click();
  const publicHref = await publicStory.getByRole('link', { name: 'افتح مختبر Ledger' }).first().getAttribute('href');
  const gated = await googlePage.request.get(new URL(publicHref, newInstance).href, { maxRedirects: 0 });
  assert.equal(gated.status(), 302);
  assert.equal(new URL(gated.headers().location, newInstance).searchParams.get('returnTo'), '/app/lab/ledger/');
  await googlePage.goto(entry);
  await googleButton.waitFor();
  await audit('Google entry');
  await screenshot('sign-in-390');
  for (const width of [360, 768, 1024, 1440, 1920]) {
    await googlePage.setViewportSize({ width, height: 900 });
    assert.equal(await googlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `sign-in at ${width}px`);
    if (width === 1440) await screenshot('sign-in-1440');
  }
  await googlePage.setViewportSize({ width: 390, height: 844 });
  const exchanged = googlePage.waitForResponse(response => new URL(response.url()).pathname === '/auth/google/callback/');
  await googleButton.click();
  const returned = await exchanged;
  assert.equal(returned.status(), 303);
  assert.match(await returned.headerValue('cache-control'), /no-store/);
  assert.equal(await returned.headerValue('referrer-policy'), 'no-referrer');
  assert.equal(await returned.headerValue('location'), '/app/lab/ledger/');
  await googlePage.goto(newInstance + '/app/trial/?product=ledger');
  await googlePage.locator('[data-lab-consent]').waitFor();
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_workspaces WHERE owner_user_id=$1', [googleId])).rows[0].n, 0);
  await screenshot('trial-before-activation');
  const googleToken = jwts.get(googleId);
  await googlePage.locator('[data-lab-consent-check]').check();
  await googlePage.locator('[data-lab-consent-accept]').click();
  await googlePage.locator('[data-lab-workspace]').waitFor();

  // Exercise the actual HTTP boundary and durable receipt after a simulated
  // lost response. Replaying the same key must preserve the resource identity.
  const commandResults = await googlePage.evaluate(async () => {
    const tokenResponse = await fetch('/auth/api/token/', { headers: { 'X-Force-Fetch': 'true' } });
    const token = (await tokenResponse.json()).token;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const key = crypto.randomUUID();
    const body = JSON.stringify({ name: 'أصل اختبار المتصفح', purpose: 'تقييم اصطناعي محلي.' });
    const post = async payload => {
      const response = await fetch('/app/api/trial/workspace/assets/', {
        method: 'POST', headers: { ...headers, 'Idempotency-Key': key }, body: payload,
      });
      return { status: response.status, body: await response.json() };
    };
    const first = await post(body);
    const replay = await post(body);
    const receiptResponse = await fetch(`/app/api/trial/workspace/receipts/${key}/`, { headers });
    const conflict = await post(JSON.stringify({ name: 'أصل مختلف', purpose: 'تقييم اصطناعي محلي.' }));
    return { first, replay, receipt: { status: receiptResponse.status, body: await receiptResponse.json() }, conflict };
  });
  assert.equal(commandResults.first.status, 200);
  assert.equal(commandResults.replay.status, 200);
  assert.equal(commandResults.first.body.asset.id, commandResults.replay.body.asset.id);
  assert.equal(commandResults.receipt.status, 200);
  assert.equal(commandResults.receipt.body.state, 'COMMITTED');
  assert.equal(commandResults.receipt.body.resource_id, commandResults.first.body.asset.id);
  assert.equal(commandResults.conflict.status, 409);

  if (process.env.GD19_DESKTOP_EVIDENCE_DIR) {
    const { auditDesktopWorkspace } = await import('./helpers/desktop-workspace.mjs');
    await auditDesktopWorkspace(googleContext, newInstance, process.env.GD19_DESKTOP_EVIDENCE_DIR, {
      baseline: process.env.GD19_DESKTOP_BASELINE === 'true',
    });
    console.log('PASS GD19 desktop browser matrix and seven keyboard story cycles');
  }

  if (process.env.GD20_TABLET_EVIDENCE_DIR) {
    const { auditTabletWorkspace } = await import('./helpers/tablet-workspace.mjs');
    const callsBeforeLayoutAudit = (await providerCalls()).length;
    await auditTabletWorkspace(googleContext, newInstance, process.env.GD20_TABLET_EVIDENCE_DIR, {
      baseline: process.env.GD20_TABLET_BASELINE === 'true',
    });
    assert.equal((await providerCalls()).length, callsBeforeLayoutAudit, 'Tablet layout and deterministic simulation never invoke the provider');
    console.log('Completed GD20 tablet browser matrix');
  }

  async function openStory(page, id) {
    const story = page.locator(`[data-governance-scenario="${id}"]`);
    await story.locator('summary').click();
    await story.locator('[data-story-start]').click();
    await story.locator('[data-story-next]').click();
    return story;
  }
  async function storyEvidence(story, expected) {
    await story.locator('[data-story-next]').click();
    assert.match(await story.locator('[data-story-status]').innerText(), /3 من 4/);
    assert.match(await story.locator('[data-story-status]').innerText(), expected);
  }

  const paths = ['', 'kernel/', 'firewall/', 'risk-engine/', 'human-gate/', 'ledger/', 'secure-chat/'];
  for (const path of paths) {
    const assetRead = Promise.withResolvers();
    if (path === 'risk-engine/') {
      await googlePage.route('**/app/api/trial/workspace/assets/', async route => {
        await assetRead.promise;
        await route.abort();
      }, { times: 1 });
    }
    await googlePage.goto(newInstance + '/app/lab/' + path);
    await googlePage.locator('[data-lab-app]').waitFor();
    try { await googlePage.locator('[data-lab-workspace]').waitFor(); }
    catch (error) {
      console.error('Workspace state', path, googlePage.url(), await googlePage.locator('[data-lab-app]').innerText());
      throw error;
    }
    if (path === 'risk-engine/') {
      await googlePage.locator('[data-risk-resource-recovery] .aigas-skeleton-group:not([hidden])').first().waitFor({ state: 'visible' });
      assetRead.resolve();
      const retryAssets = googlePage.getByRole('button', { name: 'أعد قراءة الأصول' });
      await retryAssets.waitFor();
      await retryAssets.click();
      await retryAssets.waitFor({ state: 'hidden' });
      await googlePage.locator('[data-risk-register] button[data-assessment-id]').first().click();
      const story = await openStory(googlePage, 'risk-assessment');
      const beforeSimulation = (await providerCalls()).length;
      await story.locator('[data-story-risk]').click();
      await googlePage.locator('[data-sim-form] select[name=likelihood]').selectOption('2');
      await googlePage.locator('[data-sim-form] select[name=impact]').selectOption('3');
      await googlePage.locator('[data-sim-form] [type=submit]').click();
      await googlePage.locator('[data-sim-results]').waitFor({ state: 'visible' });
      assert.ok(await googlePage.locator('[data-sim-comparison] table').count());
      await googlePage.locator('[data-sim-form] select[name=likelihood]').selectOption('1');
      await googlePage.locator('[data-sim-status][data-presentation-state=stale]').waitFor();
      await story.locator('[data-story-next]').click();
      assert.match(await story.locator('[data-story-status]').innerText(), /2 من 4/);
      await googlePage.locator('[data-sim-form] select[name=likelihood]').selectOption('2');
      await storyEvidence(story, /المحاكاة الحتمية/);
      assert.equal((await providerCalls()).length, beforeSimulation);
      if (images) await googlePage.locator('[data-sim-results]').screenshot({ path: join(images, 'gd181-risk-comparison.png') });
      await story.locator('[data-story-exit]').click();
      await googlePage.locator('[data-sim-reset]').click();
      console.log('PASS GD181 guided Risk Engine comparison rejects stale draft and uses no inference');
    }
    if (path === 'human-gate/') {
      const form = googlePage.locator('[data-approval-form]');
      const submit = form.locator('[type=submit]');
      await form.locator('[name=title]').fill('مراجعة اصطناعية لاختبار التسوية');
      await googlePage.route('**/app/api/trial/workspace/approvals/', async route => {
        const response = await route.fetch();
        assert.equal(response.status(), 200);
        await route.abort('failed'); // Commit succeeds, but the browser loses the response.
      }, { times: 1 });
      await submit.click();
      await googlePage.locator('[data-lab-write-recovery]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-lab-manage] summary').click();
      await googlePage.locator('[data-lab-refresh]').click();
      await googlePage.locator('[data-lab-write-recovery]').filter({ hasText: 'أكد الخادم حفظ العملية' }).waitFor();
      await googlePage.waitForFunction(() => !document.querySelector('[data-approval-form] [type=submit]')?.disabled);
      await googlePage.locator('[data-lab-manage] summary').click();
      // Restricted state: the requester's own approval cannot be decided.
      if (images) await googlePage.screenshot({ path: join(images, 'human-gate-restricted-self-review-390.png') });
      await googlePage.locator('[data-hg-search]').fill('لا-طلب-بهذا-الاسم');
      await googlePage.locator('[data-hg-empty]').waitFor({ state: 'visible' });
      if (images) await googlePage.screenshot({ path: join(images, 'human-gate-empty-queue-390.png') });
      await googlePage.locator('[data-hg-clear]').click();
      // G-D14 Level-1 overview: case header, governance indicators, executive
      // summary and the human authority panel render from recorded data.
      await googlePage.locator('[data-hg-indicators] .hg-indicator').first().waitFor({ state: 'visible' });
      assert.equal(await googlePage.locator('[data-hg-indicators] .hg-indicator').count(), 4);
      await googlePage.locator('[data-hg-summary-facts]').filter({ hasText: 'سبب المراجعة' }).waitFor();
      await googlePage.locator('[data-hg-authority-facts]').filter({ hasText: 'سلطة القرار البشري' }).waitFor().catch(() => undefined);
      assert.ok(await googlePage.locator('[data-hg-authority]').innerText().then(text => text.includes('سلطة القرار البشري')));
      assert.ok(await googlePage.locator('[data-hg-case-header]').innerText().then(text => text.includes('نظرة عامة للمراجعة')));
      // Decision confirmation dialog on a seeded, decidable approval: open,
      // verify the summarized identity, then cancel (posts nothing).
      await googlePage.locator('[data-hg-scenario="high-risk-review-v1"]').click();
      await googlePage.locator('#hg-dec-approve').check();
      await googlePage.locator('#hg-rationale').fill('مراجعة اصطناعية لاختبار حوار التأكيد.');
      await googlePage.locator('#hg-submit').click();
      await googlePage.locator('[data-hg-confirm-dialog]').waitFor({ state: 'visible' });
      await audit('human-gate decision dialog');
      if (images) await googlePage.screenshot({ path: join(images, 'human-gate-decision-dialog-390.png') });
      await googlePage.locator('[data-hg-confirm-cancel]').click();
      await googlePage.waitForFunction(() => document.activeElement?.id === 'hg-submit');
      // --- R12.8.2-G-D15 Level-2 Decision Context journey -------------------
      const gd15Perf = {};
      const caseIdBefore = await googlePage.locator('[data-hg-case-id]').innerText();
      let advisoryCalls = 0;
      let advisoryStubSuccess = false;
      await googlePage.route('**/approvals/**/advisory**', async route => {
        advisoryCalls += 1;
        if (advisoryStubSuccess) {
          const rich = {
            schema_version: 'aigas-rich-output-v2',
            title: 'شرح استشاري اصطناعي',
            summary: 'شرح استشاري اصطناعي لاختبار المستوى الثالث',
            blocks: [
              { type: 'summary', text: 'شرح استشاري اصطناعي لاختبار المستوى الثالث' },
              { type: 'evidence_gap', gaps: ['معلومة اصطناعية ناقصة للاختبار'] },
            ],
            limitations: ['استشاري فقط؛ لا يتحقق تشفيريًا من الأدلة.'],
          };
          await route.fulfill({
            status: 200, contentType: 'application/json',
            body: JSON.stringify({
              advisory: { recommendation: 'شرح استشاري اصطناعي لاختبار المستوى الثالث', considerations: 'اعتبارات اصطناعية للاختبار' },
              inference_id: '99999999-8888-4777-8666-555555555555',
              model: 'stub-model', evidence_hash: 'a'.repeat(64), authority: 'ADVISORY_ONLY',
              intelligence: { rich_output: rich },
              generative_ui: {
                schema_version: 'aigas-generative-ui-v1', contract: 'aigas-generative-ui-v1',
                capability_id: 'E-HG-02', status: 'COMPLETED',
                presentation: { intent: 'advise', layout: 'single', components: ['summary'] },
                rich_output: rich, evidence_refs: [], limitations: [],
              },
            }),
          });
          return;
        }
        await route.continue();
      });
      const switchStart = await googlePage.evaluate(() => performance.now());
      await googlePage.locator('[data-hg-level-btn="2"]').click();
      await googlePage.locator('[data-hg-level-view="2"]').waitFor({ state: 'visible' });
      gd15Perf.levelSwitchMs = Math.round((await googlePage.evaluate(() => performance.now())) - switchStart);
      assert.equal(await googlePage.locator('[data-hg-level-view="1"]').isHidden(), true);
      // Shared case header identity is preserved across levels.
      assert.equal(await googlePage.locator('[data-hg-case-id]').innerText(), caseIdBefore);
      assert.ok(await googlePage.locator('[data-hg-dc-intelligence]').innerText().then(text => text.includes('حقائق مسجّلة')));
      assert.ok(await googlePage.locator('[data-hg-dc-info-state]').innerText().then(text => text.length > 0));
      assert.ok(await googlePage.locator('[data-hg-dc-auth-state]').innerText().then(text => text.length > 0));
      // Risk context: recorded assessment or an honest missing note.
      const riskVizVisible = await googlePage.locator('[data-hg-dc-risk-viz]').isVisible();
      if (riskVizVisible) {
        assert.equal(await googlePage.locator('[data-hg-dc-matrix] [data-hg-risk-cell]').count(), 9);
        const inherent = googlePage.locator('[data-hg-dc-matrix] [data-inherent="true"]').first();
        await inherent.click();
        assert.ok(await googlePage.locator('[data-hg-dc-risk-inspector]').innerText().then(text => text.includes('الخطر الكامن')));
        await googlePage.locator('[data-hg-dc-risk-clear]').click();
        assert.ok(await googlePage.locator('[data-hg-dc-risk-inspector]').innerText().then(text => text.includes('لم يُختر')));
      } else {
        assert.ok(await googlePage.locator('[data-hg-dc-risk-missing]').innerText().then(text => text.length > 0));
      }
      assert.ok(await googlePage.locator('[data-hg-dc-missing]').innerText().then(text => text.length > 0));
      assert.ok((await googlePage.locator('[data-hg-dc-evidence] li').count()) > 0);
      // Alternative preview is local: decision radios stay untouched.
      const checkedBefore = await googlePage.evaluate(() =>
        Array.from(document.querySelectorAll('[data-hg-decision]')).map(input => input.checked));
      await googlePage.locator('[data-hg-alt-toggle="approve"]').click();
      assert.equal(await googlePage.locator('[data-hg-alt-toggle="approve"]').getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await googlePage.evaluate(() =>
        Array.from(document.querySelectorAll('[data-hg-decision]')).map(input => input.checked)), checkedBefore);
      assert.ok(await googlePage.locator('[data-hg-dc-selected-alt]').innerText().then(text => text.includes('الموافقة')));
      assert.ok(await googlePage.locator('[data-hg-dc-compare-body]').innerText().then(text => text.includes('الموافقة')));
      if (images) await googlePage.screenshot({ path: join(images, 'gd15-decision-context-390-light.png'), fullPage: true });
      // Explicit advisory request only; local interaction must not re-infer.
      await googlePage.locator('[data-hg-advisory-l2]').click();
      await googlePage.waitForFunction(() => {
        const el = document.querySelector('[data-hg-dc-advisory-result]');
        return el && !el.getAttribute('aria-busy') && el.textContent !== 'لم تُطلب توصية بعد.';
      });
      assert.equal(advisoryCalls, 1);
      if (riskVizVisible) {
        await googlePage.locator('[data-hg-dc-matrix] [data-inherent="true"]').first().click();
        await googlePage.locator('[data-hg-dc-risk-clear]').click();
      }
      await googlePage.locator('[data-hg-alt-toggle="reject"]').click();
      assert.equal(advisoryCalls, 1, 'local interaction must not call the model again');
      if (images) await googlePage.screenshot({ path: join(images, 'gd15-advisory-unavailable-390-light.png'), fullPage: true });
      // --- R12.8.2-G-D16 Level-3 Evidence Investigation journey --------------
      const gd16Perf = {};
      const gd16SwitchStart = await googlePage.evaluate(() => performance.now());
      await googlePage.locator('[data-hg-level-btn="3"]').click();
      await googlePage.locator('[data-hg-level-view="3"]').waitFor({ state: 'visible' });
      gd16Perf.levelSwitchMs = Math.round((await googlePage.evaluate(() => performance.now())) - gd16SwitchStart);
      assert.equal(await googlePage.locator('[data-hg-level-view="1"]').isHidden(), true);
      assert.equal(await googlePage.locator('[data-hg-level-view="2"]').isHidden(), true);
      assert.equal(await googlePage.locator('[data-hg-case-id]').innerText(), caseIdBefore);
      const evidenceCount = await googlePage.locator('[data-hg-ev-list] [data-hg-evidence-item]').count();
      assert.ok(evidenceCount > 0, 'evidence inventory renders linked evidence');
      assert.equal(advisoryCalls, 1, 'entering investigation must not call the model');
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-investigation-390-light.png'), fullPage: true });
      if (gd16Images) {
        for (const width of [320, 360, 375, 390, 768, 1024, 1440, 1920]) {
          await googlePage.setViewportSize({ width, height: 900 });
          for (const theme of ['light', 'dark']) {
            await googlePage.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
            await googlePage.evaluate(value => { document.body.dataset.aigasTheme = value; }, theme);
            assert.equal(await googlePage.evaluate(() =>
              document.documentElement.scrollWidth <= innerWidth), true, `investigation ${width} ${theme}`);
            await googlePage.screenshot({ path: join(gd16Images, `gd16-overview-${width}-${theme}.png`) });
          }
        }
        await googlePage.setViewportSize({ width: 390, height: 844 });
        await googlePage.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
        await googlePage.evaluate(() => { document.body.dataset.aigasTheme = 'light'; });
      }
      const investigationAxe = await new AxeBuilder({ page: googlePage })
        .include('[data-hg-level-view="3"]').analyze();
      assert.deepEqual(investigationAxe.violations.map(({ id }) => id), []);
      console.log('PASS axe Human Gate investigation');
      const searchEvidence = googlePage.locator('[data-hg-ev-search]');
      await searchEvidence.fill('G-D16 fixture with no matching result');
      assert.equal(await googlePage.locator('[data-hg-ev-list] [data-hg-evidence-item]').count(), 0);
      await searchEvidence.clear();
      const kindFilter = googlePage.locator('[data-hg-ev-kind]');
      await kindFilter.selectOption('event');
      const filteredEvidence = await googlePage.locator('[data-hg-ev-list] [data-hg-evidence-item]')
        .evaluateAll(buttons => buttons.map(button => button.getAttribute('data-hg-evidence-item')));
      assert.ok(filteredEvidence.length && filteredEvidence.every(ref => ref?.startsWith('event:')));
      await kindFilter.selectOption('');
      const firstEvidence = googlePage.locator('[data-hg-ev-list] [data-hg-evidence-item]').first();
      const firstEvidenceRef = await firstEvidence.getAttribute('data-hg-evidence-item');
      const inspectorStart = await googlePage.evaluate(() => performance.now());
      await firstEvidence.click();
      assert.equal(await googlePage.locator(`[data-hg-evidence-item="${firstEvidenceRef}"]`).getAttribute('aria-current'), 'true');
      assert.equal(advisoryCalls, 1, 'evidence selection must not call the model');
      await googlePage.locator('[data-hg-inspector-dialog]').waitFor({ state: 'visible' });
      gd16Perf.selectionAndInspectorMs = Math.round(await googlePage.evaluate(() => performance.now()) - inspectorStart);
      assert.ok(await googlePage.locator('[data-hg-inspector]').innerText()
        .then(text => text.includes('حالة السلامة') && text.includes('حدث ضمن نطاق التحقق')));
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-inspector-390-light.png'), fullPage: true });
      // Evidence comparison: pick a base, then a second evidence to compare.
      await googlePage.locator('[data-hg-insp-compare]').click();
      assert.ok(await googlePage.locator('[data-hg-ev-compare]').innerText()
        .then(text => text.includes('أساس المقارنة محدد')));
      await googlePage.locator('[data-hg-insp-close]').click();
      await googlePage.locator('[data-hg-inspector-dialog]').waitFor({ state: 'hidden' });
      await googlePage.waitForFunction(ref => {
        const active = document.activeElement;
        return active?.getAttribute?.('data-hg-evidence-item') === ref;
      }, firstEvidenceRef);
      await googlePage.locator('[data-hg-ev-list] [data-hg-evidence-item]').nth(1).click();
      await googlePage.locator('[data-hg-ev-compare] table tbody tr').first().waitFor();
      assert.ok((await googlePage.locator('[data-hg-ev-compare] table tbody tr').count()) >= 6);
      await googlePage.locator('[data-hg-insp-close]').click();
      await googlePage.locator('[data-hg-inspector-dialog]').waitFor({ state: 'hidden' });
      if (gd16Images) await googlePage.locator('[data-hg-ev-compare]').screenshot({ path: join(gd16Images, 'gd16-comparison-390-light.png') });
      // Related event timeline: recorded order, selectable, no model call.
      assert.ok((await googlePage.locator('[data-hg-timeline] [data-hg-timeline-item]').count()) > 0);
      await googlePage.locator('[data-hg-timeline] [data-hg-timeline-item]').first().click();
      assert.ok(await googlePage.locator('[data-hg-event-detail]').innerText()
        .then(text => text.includes('التسلسل المسجل')));
      assert.equal(advisoryCalls, 1);
      assert.ok((await googlePage.locator('[data-hg-ei-missing] li').count()) > 0);
      // Contextual prefill drafts a question for human review; nothing sends.
      await googlePage.locator(`[data-hg-evidence-item="${firstEvidenceRef}"]`).click();
      await googlePage.locator('[data-hg-inspector-dialog]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-hg-insp-ask]').click();
      await googlePage.waitForFunction(() =>
        (document.querySelector('[data-hg-ei-questions]')?.value?.trim().length ?? 0) > 2);
      await googlePage.locator('[data-hg-ei-draft-note]').waitFor({ state: 'visible' });
      assert.equal(advisoryCalls, 1);
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-info-form-390-light.png'), fullPage: true });
      await googlePage.locator('[data-hg-ei-rationale]').fill('مبرر اصطناعي لاختبار طلب المعلومات في المستوى الثالث.');
      await googlePage.locator('[data-hg-ei-submit]').click();
      await googlePage.locator('[data-hg-info-confirm-dialog]').waitFor({ state: 'visible' });
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-info-confirm-390-light.png'), fullPage: true });
      await googlePage.locator('[data-hg-info-confirm-cancel]').click();
      await googlePage.waitForFunction(() =>
        document.activeElement?.getAttribute?.('data-hg-ei-submit') !== null
        || document.activeElement?.dataset?.hgEiSubmit === '' || document.activeElement === document.querySelector('[data-hg-ei-submit]'));
      assert.ok(await googlePage.locator('[data-hg-ei-state]').innerText()
        .then(text => text.includes('لم يُرسل طلب')));
      // Confirmed governed submission, then a recorded human response.
      await googlePage.locator('[data-hg-ei-submit]').click();
      await googlePage.locator('[data-hg-info-confirm-dialog]').waitFor({ state: 'visible' });
      const submissionStart = await googlePage.evaluate(() => performance.now());
      await googlePage.locator('[data-hg-info-confirm-ok]').click();
      try {
        await googlePage.locator('[data-hg-ei-requests]').filter({ hasText: 'مفتوح' }).waitFor();
      } catch (error) {
        console.log('GD16_INFO_DIAG', JSON.stringify(await googlePage.evaluate(() => ({
          state: document.querySelector('[data-hg-ei-state]')?.textContent ?? null,
          error: document.querySelector('[data-hg-ei-error]')?.textContent ?? null,
          eligibility: document.querySelector('[data-hg-ei-eligibility]')?.textContent ?? null,
          requests: document.querySelector('[data-hg-ei-requests]')?.textContent?.slice(0, 600) ?? null,
          submitDisabled: document.querySelector('[data-hg-ei-submit]')?.disabled ?? null,
          level3Hidden: document.querySelector('[data-hg-level-view="3"]')?.hidden ?? null,
        }))));
        if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-after-submit-failure-390-light.png'), fullPage: true });
        throw error;
      }
      gd16Perf.submissionMs = Math.round(await googlePage.evaluate(() => performance.now()) - submissionStart);
      assert.ok(await googlePage.locator('[data-hg-ei-state]').innerText()
        .then(text => text.includes('تم إنشاء طلب المعلومات المسجل')));
      if (gd16Images) await googlePage.locator('[data-hg-ei-requests]').screenshot({ path: join(gd16Images, 'gd16-open-390-light.png') });
      const responseStatus = await googlePage.evaluate(async () => {
        const token = (await (await fetch('/auth/api/token/', { headers: { 'X-Force-Fetch': 'true' } })).json()).token;
        const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
        const caseText = document.querySelector('[data-hg-case-id]')?.textContent?.trim() ?? '';
        const list = await (await fetch('/app/api/trial/workspace/approvals/', { cache: 'no-store', headers })).json();
        const byCase = (list.approvals ?? []).find(item =>
          `REQ-${item.id.slice(0, 8).toUpperCase()}` === caseText && item.information_request);
        const pending = byCase
          ?? (list.approvals ?? []).find(item => item.derived_status === 'PENDING' && item.information_request);
        if (!pending) return 'NO_PENDING_REQUEST';
        const response = await fetch(
          `/app/api/trial/workspace/approvals/${pending.id}/information-requests/${pending.information_request.id}/response/`,
          {
            method: 'POST', cache: 'no-store', headers,
            body: JSON.stringify({ response: 'رد اصطناعي مسجل لاختبار استجابة المستوى الثالث.' }),
          },
        );
        return response.status;
      });
      assert.equal(responseStatus, 200);
      await googlePage.locator('[data-hg-refresh]').click();
      await googlePage.locator('[data-hg-ei-requests]').filter({ hasText: 'تم الرد' }).waitFor();
      assert.ok(await googlePage.locator('[data-hg-ei-requests]').innerText()
        .then(text => text.includes('رد اصطناعي مسجل لاختبار استجابة المستوى الثالث')));
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-responded-390-light.png'), fullPage: true });
      // One explicit governed advisory via isolated stub; interaction never recalls.
      advisoryStubSuccess = true;
      await googlePage.locator('[data-hg-advisory-l3]').click();
      await googlePage.waitForFunction(() => {
        const el = document.querySelector('[data-hg-ei-advisory-result]');
        return el && !el.getAttribute('aria-busy') && (el.textContent ?? '').includes('شرح استشاري اصطناعي');
      });
      assert.equal(advisoryCalls, 2);
      await googlePage.locator('[data-hg-evidence-item]:not([aria-current="true"])').first().click();
      await googlePage.locator('[data-hg-inspector-dialog]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-hg-insp-close]').click();
      await googlePage.locator('[data-hg-inspector-dialog]').waitFor({ state: 'hidden' });
      await googlePage.locator('[data-hg-timeline] [data-hg-timeline-item]').first().click();
      assert.equal(advisoryCalls, 2, 'local interaction must not call the model again');
      await googlePage.locator('[data-hg-ei-advisory-stale]').waitFor({ state: 'visible' });
      if (gd16Images) await googlePage.locator('[data-hg-ei-advisory-stale]').screenshot({ path: join(gd16Images, 'gd16-stale-advisory-390-light.png') });
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-advisory-stub-390-light.png'), fullPage: true });
      await googlePage.setViewportSize({ width: 1440, height: 900 });
      assert.equal(await googlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'level-3 at 1440px');
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-investigation-1440-light.png'), fullPage: true });
      await googlePage.setViewportSize({ width: 390, height: 844 });
      await googlePage.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await googlePage.evaluate(() => { document.body.dataset.aigasTheme = 'dark'; });
      if (gd16Images) await googlePage.screenshot({ path: join(gd16Images, 'gd16-investigation-390-dark.png'), fullPage: true });
      await googlePage.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await googlePage.evaluate(() => { document.body.dataset.aigasTheme = 'light'; });
      // Reload: level, selection and responded lifecycle persist from records.
      await googlePage.reload();
      await googlePage.locator('[data-hg-case-header]').filter({ hasText: 'التحقيق في الأدلة' }).waitFor();
      await googlePage.locator('[data-hg-level-view="3"]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-hg-ei-requests]').filter({ hasText: 'تم الرد' }).waitFor();
      assert.ok(await googlePage.locator('[data-hg-ei-requests]').innerText()
        .then(text => text.includes('رد اصطناعي مسجل لاختبار استجابة المستوى الثالث')));
      gd16Perf.advisoryCalls = advisoryCalls;
      gd16Perf.evidenceCount = evidenceCount;
      console.log('GD16_PERF', JSON.stringify(gd16Perf));
      // --- R12.8.2-G-D17 Level-4 Technical Audit & Traceability journey ------
      const gd17Perf = {};
      let receiptRequests = 0;
      googlePage.on('request', request => {
        if (request.url().includes('/app/api/trial/workspace/receipts/')) receiptRequests += 1;
      });
      const gd17SwitchStart = await googlePage.evaluate(() => performance.now());
      await googlePage.locator('[data-hg-level-btn="4"]').click();
      await googlePage.locator('[data-hg-level-view="4"]').waitFor({ state: 'visible' });
      gd17Perf.levelSwitchMs = Math.round((await googlePage.evaluate(() => performance.now())) - gd17SwitchStart);
      assert.equal(await googlePage.locator('[data-hg-ta-heading]').evaluate(el => el === document.activeElement), true);
      assert.match(await googlePage.locator('[data-hg-ta-summary]').innerText(), /التحقق الحتمي/);
      assert.equal(await googlePage.locator('[data-hg-level-view="1"]').isHidden(), true);
      assert.equal(await googlePage.locator('[data-hg-level-view="2"]').isHidden(), true);
      assert.equal(await googlePage.locator('[data-hg-level-view="3"]').isHidden(), true);
      assert.equal(await googlePage.locator('[data-hg-case-id]').innerText(), caseIdBefore);
      assert.equal(advisoryCalls, 2, 'opening technical audit must not call the model');
      const identifiersText = await googlePage.locator('[data-hg-ta-identifiers]').innerText();
      assert.match(identifiersText, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
      assert.ok(identifiersText.includes(caseIdBefore.replace('REQ-', '').toLowerCase()));
      assert.ok(await googlePage.locator('[data-hg-ta-timestamps]').innerText().then(text => /\d{4}-\d{2}-\d{2}T/.test(text)));
      assert.ok((await googlePage.locator('[data-hg-ta-policies]').innerText()).length > 0);
      assert.equal(await googlePage.locator('[data-hg-ta-integrity]').getAttribute('data-integrity'), 'VERIFIED');
      assert.ok(await googlePage.locator('[data-hg-ta-accountability]').innerText().then(text => text.includes('القرار البشري')));
      const verifyButtons = googlePage.locator('[data-hg-ta-verify-list] [data-hg-ta-event]');
      const verifyCount = await verifyButtons.count();
      assert.ok(verifyCount > 0, 'verification inspector lists recorded events');
      if (verifyCount > 1) {
        await verifyButtons.first().focus();
        await googlePage.keyboard.press('ArrowDown');
        assert.equal(await verifyButtons.nth(1).evaluate(el => el === document.activeElement), true);
        await googlePage.keyboard.press('Home');
        assert.equal(await verifyButtons.first().evaluate(el => el === document.activeElement), true);
      }
      await verifyButtons.first().focus();
      await googlePage.keyboard.press('Enter');
      await googlePage.locator('[data-hg-ta-detail]').waitFor({ state: 'visible' });
      const selectedAuditRef = await googlePage.locator('[data-hg-ta-detail-ref]').innerText();
      assert.ok(/^event:/.test(selectedAuditRef));
      const eventHref = await googlePage.locator('[data-hg-ta-detail-links] a[href*="/ledger/?event="]').getAttribute('href');
      const eventUrl = new URL(eventHref, newInstance);
      const eventId = selectedAuditRef.slice('event:'.length);
      assert.equal(eventUrl.searchParams.get('event'), eventId);
      const evidencePage = await googleContext.newPage();
      try {
        await evidencePage.goto(eventUrl.href);
        const selected = evidencePage.locator(`[data-ledger-event="${eventId}"][aria-pressed="true"]`);
        await selected.waitFor({ state: 'visible' });
        await evidencePage.reload();
        await selected.waitFor({ state: 'visible' });
        const investigation = await openStory(evidencePage, 'event-investigation');
        await storyEvidence(investigation, /نوع الحدث المسجل/);
        if (images) await evidencePage.locator('[data-ledger-context]').screenshot({ path: join(images, 'gd181-ledger-investigation.png') });
        await investigation.locator('[data-story-exit]').click();
        console.log('PASS GD181 guided Ledger event investigation');
        if (images) await evidencePage.screenshot({ path: join(images, 'gd18-recorded-event.png'), fullPage: true });
        console.log('PASS GD18 recorded Human Gate event opens in Ledger and survives reload');
      } finally {
        await evidencePage.close();
      }
      assert.ok(await googlePage.locator('[data-hg-ta-detail-facts]').innerText().then(text => text.includes('معرّف الحدث')));
      assert.equal(await googlePage.locator('[data-hg-ta-copy-hash]').isDisabled(), false);
      await googlePage.locator('[data-hg-ta-copy-hash]').click();
      await googlePage.waitForFunction(() => (document.querySelector('[data-hg-ta-copy-status]')?.textContent ?? '').length > 0);
      assert.equal(advisoryCalls, 2, 'copy must not call the model');
      if (gd17Images) {
        for (const [name, selector] of [
          ['identifiers', '[data-hg-ta-identifiers]'],
          ['policy-versions', '[data-hg-ta-policies]'],
          ['accountability', '[data-hg-ta-accountability]'],
          ['event-inspector', '[data-hg-ta-detail]'],
          ['verification', '[data-hg-ta-integrity]'],
          ['inference', '[data-hg-ta-inference]'],
        ]) await googlePage.locator(selector).screenshot({ path: join(gd17Images, `gd171-${name}.png`) });
      }
      const timelineButtons = googlePage.locator('[data-hg-ta-timeline] [data-hg-ta-node]');
      assert.ok(await timelineButtons.count() > 0, 'timeline renders recorded events');
      assert.ok((await googlePage.locator('[data-hg-ta-nodes] [data-hg-ta-node]').count()) > 0);
      assert.ok((await googlePage.locator('[data-hg-ta-edges] li').count()) > 0);
      // The configured provider may have recorded the earlier explicit level-2
      // request. Compare the audit panel with the selected approval's events.
      const recordedAdvisories = await googlePage.evaluate(async caseLabel => {
        const token = (await (await fetch('/auth/api/token/', { headers: { 'X-Force-Fetch': 'true' } })).json()).token;
        const response = await fetch('/app/api/trial/workspace/approvals/', {
          cache: 'no-store', headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error('Could not read approval audit events');
        const { approvals } = await response.json();
        const approval = approvals.find(item => `REQ-${item.id.slice(0, 8).toUpperCase()}` === caseLabel);
        if (!approval) throw new Error('Selected approval missing from authorized list');
        return (approval.events ?? []).filter(event => event.tenant_id === approval.tenant_id
          && (event.event_type === 'approval.advisory.completed' || /\.advisory\.completed$/.test(event.event_type))).length;
      }, caseIdBefore.trim());
      assert.equal(await googlePage.locator('[data-hg-ta-inference] .hg-ta-inference-card').count(), recordedAdvisories);
      if (!recordedAdvisories) {
        assert.match(await googlePage.locator('[data-hg-ta-inference]').innerText(), /لا استدلال اصطناعي مسجّل/);
      }
      // Governed metadata disclosure: allowlisted JSON, persisted state.
      const metadataBody = googlePage.locator('[data-hg-ta-metadata-body]');
      const metadataToggle = googlePage.locator('[data-hg-ta-metadata-toggle]');
      assert.equal(await metadataToggle.getAttribute('aria-expanded'), 'true');
      const metadataParsed = JSON.parse(await metadataBody.innerText());
      assert.equal(metadataParsed.sanitization.version, 'gd17-audit-metadata-v1');
      assert.ok(!('title' in metadataParsed.case) && !('description' in metadataParsed.case));
      assert.ok(metadataParsed.sanitization.redacted_field_count > 0);
      const metadataSearch = googlePage.locator('[data-hg-ta-metadata-search]');
      await metadataSearch.fill('approval_id');
      assert.match(await googlePage.locator('[data-hg-ta-metadata-status]').innerText(), /الحقول المطابقة/);
      assert.ok(await googlePage.locator('[data-hg-ta-metadata-groups] details[open]').count() > 0);
      if (gd17Images) await googlePage.locator('[data-hg-ta-metadata-explorer]').screenshot({ path: join(gd17Images, 'gd171-metadata-search.png') });
      await metadataSearch.fill('no-such-recorded-field');
      assert.equal(await googlePage.locator('[data-hg-ta-metadata-groups] details').count(), 0);
      await metadataSearch.fill('');
      const metadataStart = await googlePage.evaluate(() => performance.now());
      await metadataToggle.focus();
      await googlePage.keyboard.press('Space');
      assert.equal(await metadataToggle.getAttribute('aria-expanded'), 'false');
      assert.equal(await metadataBody.isHidden(), true);
      gd17Perf.metadataToggleMs = Math.round((await googlePage.evaluate(() => performance.now())) - metadataStart);
      await metadataToggle.focus();
      await googlePage.keyboard.press('Enter');
      assert.equal(await metadataToggle.getAttribute('aria-expanded'), 'true');
      const switching = await googlePage.evaluate(() => {
        const samples = [];
        const level3 = document.querySelector('[data-hg-level-btn="3"]');
        const level4 = document.querySelector('[data-hg-level-btn="4"]');
        for (let i = 0; i < 5; i++) {
          const start = performance.now();
          level3.click();
          level4.click();
          samples.push(performance.now() - start);
        }
        return samples;
      });
      assert.equal(switching.length, 5);
      console.log('GD171_SWITCH_CYCLE_MS', JSON.stringify(switching));
      assert.equal(await metadataBody.isVisible(), true);
      // Receipt inspector: invalid key sends no request; committed receipt
      // resolves; a lost response stays unknown without automatic retry.
      const receiptInput = googlePage.locator('[data-hg-ta-receipt-key]');
      const receiptResult = googlePage.locator('[data-hg-ta-receipt-result]');
      await receiptInput.fill('not-a-uuid');
      await googlePage.locator('[data-hg-ta-receipt-check]').click();
      await googlePage.waitForFunction(() => (document.querySelector('[data-hg-ta-receipt-result]')?.textContent ?? '').includes('UUID'));
      assert.equal(receiptRequests, 0, 'invalid receipt key must not hit the server');
      const receiptKey = await googlePage.evaluate(async () => {
        const tokenResponse = await fetch('/auth/api/token/', { headers: { 'X-Force-Fetch': 'true' } });
        const token = (await tokenResponse.json()).token;
        const key = crypto.randomUUID();
        const response = await fetch('/app/api/trial/workspace/assets/', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify({ name: 'أصل إيصال GD17', purpose: 'تحقق من الإيصال في المستوى الرابع.' }),
        });
        return { key, status: response.status, body: await response.json() };
      });
      assert.equal(receiptKey.status, 200);
      await receiptInput.fill(receiptKey.key);
      const receiptStart = await googlePage.evaluate(() => performance.now());
      await googlePage.locator('[data-hg-ta-receipt-check]').click();
      await googlePage.waitForFunction(() => (document.querySelector('[data-hg-ta-receipt-result]')?.textContent ?? '').includes('COMMITTED'));
      gd17Perf.receiptCheckMs = Math.round((await googlePage.evaluate(() => performance.now())) - receiptStart);
      const receiptText = await receiptResult.innerText();
      assert.ok(receiptText.includes('إنشاء أصل'));
      assert.ok(receiptText.includes(receiptKey.body.asset.id));
      assert.equal(receiptRequests, 1);
      const failedReceiptKey = randomUUID();
      let failedReceiptRequests = 0;
      await googlePage.route('**/app/api/trial/workspace/receipts/**', async route => {
        failedReceiptRequests += 1;
        await route.abort('failed');
      }, { times: 1 });
      await receiptInput.fill(failedReceiptKey);
      await googlePage.locator('[data-hg-ta-receipt-check]').click();
      await googlePage.waitForFunction(() => /غير مؤكدة|تعذر قراءة الإيصال|تعذر الاتصال/.test(
        document.querySelector('[data-hg-ta-receipt-result]')?.textContent ?? ''));
      assert.equal(await receiptResult.getAttribute('data-state'), 'ERROR');
      assert.equal(failedReceiptRequests, 1);
      await delay(400);
      assert.equal(failedReceiptRequests, 1, 'receipt read is not retried automatically');
      assert.ok(!(await receiptResult.innerText()).includes('COMMITTED'));
      assert.equal(advisoryCalls, 2, 'receipt inspection must not call the model');
      if (process.env.HG_PERFORMANCE_JSON) {
        const measurements = await measureHumanGate(googlePage, receiptKey.key);
        measurements.accessibility = await inspectHumanGateAccessibility(googlePage);
        assert.equal(measurements.receiptRequests, 5, 'one read per explicit lookup');
        assert.equal(advisoryCalls, 2, 'inspection must not invoke a model');
        const { writeFile } = await import('node:fs/promises');
        await writeFile(process.env.HG_PERFORMANCE_JSON, JSON.stringify(measurements, null, 2));
      }
      // Visual evidence + responsive + axe for Level 4.
      if (gd17Images) await googlePage.screenshot({ path: join(gd17Images, 'gd17-technical-audit-390-light.png'), fullPage: true });
      const auditAxe = await new AxeBuilder({ page: googlePage })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .include('[data-hg-level-view="4"]').analyze();
      assert.deepEqual(auditAxe.violations.flatMap(({ id, nodes }) => nodes.map(({ target }) => [id, target])), []);
      console.log('PASS axe Human Gate technical audit');
      for (const width of [320, 360, 375, 390, 768, 1024, 1440, 1920]) {
        await googlePage.setViewportSize({ width, height: 900 });
        for (const theme of ['light', 'dark']) {
          await googlePage.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
          await googlePage.evaluate(value => { document.body.dataset.aigasTheme = value; }, theme);
          assert.equal(await googlePage.evaluate(() =>
            document.documentElement.scrollWidth <= innerWidth), true, `technical audit ${width} ${theme}`);
          if (gd17Images) {
            await googlePage.screenshot({ path: join(gd17Images, `gd17-technical-audit-${width}-${theme}.png`), fullPage: true });
          }
        }
      }
      await googlePage.setViewportSize({ width: 390, height: 844 });
      await googlePage.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await googlePage.evaluate(() => { document.body.dataset.aigasTheme = 'light'; });
      // Context persistence: level, selected audit reference and metadata state.
      await googlePage.locator('[data-hg-ta-metadata-toggle]').click();
      await googlePage.locator('[data-hg-ta-verify-list] [data-hg-ta-event]').first().click();
      const persistedAuditRef = await googlePage.locator('[data-hg-ta-detail-ref]').innerText();
      await googlePage.reload();
      await googlePage.locator('[data-hg-level-view="4"]').waitFor({ state: 'visible' });
      await googlePage.waitForFunction(expected =>
        document.querySelector('[data-hg-case-id]')?.textContent !== '—'
        && document.querySelector('[data-hg-ta-detail-ref]')?.textContent === expected, persistedAuditRef);
      assert.equal(await googlePage.locator('[data-hg-case-id]').innerText(), caseIdBefore);
      assert.equal(await googlePage.locator('[data-hg-ta-detail-ref]').innerText(), persistedAuditRef);
      await googlePage.waitForFunction(() =>
        document.querySelector('[data-hg-ta-metadata-toggle]')?.getAttribute('aria-expanded') === 'false');
      assert.equal(await googlePage.locator('[data-hg-ta-metadata-toggle]').getAttribute('aria-expanded'), 'false');
      assert.equal(advisoryCalls, 2, 'reload restores Level 4 without calling the model');
      await googlePage.locator('[data-hg-ta-metadata-toggle]').click();
      assert.equal(await googlePage.locator('[data-hg-ta-metadata-toggle]').getAttribute('aria-expanded'), 'true');
      gd17Perf.receiptRequests = receiptRequests;
      gd17Perf.advisoryCalls = advisoryCalls;
      gd17Perf.verifyCount = verifyCount;
      console.log('GD17_PERF', JSON.stringify(gd17Perf));
      // Reload resets the transient decision form; restore the GD15
      // precondition (selected decision + rationale) through the UI itself,
      // then return to Level 2 so the shared GD15 journey continues unchanged.
      await googlePage.locator('[data-hg-level-btn="1"]').click();
      await googlePage.locator('[data-hg-level-view="1"]').waitFor({ state: 'visible' });
      await googlePage.locator('#hg-dec-approve').check();
      await googlePage.locator('#hg-rationale').fill('مراجعة اصطناعية لاختبار حوار التأكيد.');
      await googlePage.locator('[data-hg-level-btn="2"]').click();
      await googlePage.locator('[data-hg-level-view="2"]').waitFor({ state: 'visible' });
      await googlePage.setViewportSize({ width: 1440, height: 900 });
      assert.equal(await googlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'level-2 at 1440px');
      if (images) await googlePage.screenshot({ path: join(images, 'gd15-decision-context-1440-light.png'), fullPage: true });
      await googlePage.setViewportSize({ width: 390, height: 844 });
      await googlePage.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await googlePage.evaluate(() => { document.body.dataset.aigasTheme = 'dark'; });
      if (images) await googlePage.screenshot({ path: join(images, 'gd15-decision-context-390-dark.png'), fullPage: true });
      await googlePage.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
      await googlePage.evaluate(() => { document.body.dataset.aigasTheme = 'light'; });
      await googlePage.setViewportSize({ width: 320, height: 800 });
      assert.equal(await googlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'level-2 at 320px');
      if (images) await googlePage.screenshot({ path: join(images, 'gd15-decision-context-320-light.png'), fullPage: true });
      await googlePage.setViewportSize({ width: 390, height: 844 });
      // Back to Level 1 through the governed decision handoff.
      await googlePage.locator('[data-hg-goto-decision]').click();
      await googlePage.locator('[data-hg-level-view="1"]').waitFor({ state: 'visible' });
      await googlePage.waitForFunction(() => document.activeElement?.id === 'hg-req-title');
      assert.deepEqual(await googlePage.evaluate(() =>
        Array.from(document.querySelectorAll('[data-hg-decision]')).map(input => input.checked)), checkedBefore);
      // HG-22 completion: unknown-outcome presentation with a lost response,
      // then the recorded decision after reconciliation and reload.
      let decisionIntercepts = 0;
      await googlePage.route('**/approvals/**/decision**', async route => {
        decisionIntercepts += 1;
        const response = await route.fetch();
        assert.equal(response.status(), 200, 'decision committed before response loss');
        console.log('GD15_DECISION_INTERCEPT', response.status());
        await route.abort('failed'); // Decision commits; the browser loses the response.
      }, { times: 1 });
      await googlePage.locator('#hg-submit').click();
      await googlePage.locator('[data-hg-confirm-dialog]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-hg-confirm-ok]').click();
      try {
        await googlePage.waitForFunction(() => {
          const el = document.querySelector('[data-hg-error]');
          // The lost response surfaces the unknown-outcome message; a fast
          // reconciliation may re-label the state while keeping that text.
          return el?.dataset.presentationState === 'unknown-outcome'
            || /تعذر تأكيد نتيجة العملية|غير مؤكدة/.test(el?.textContent ?? '');
        }, null, { timeout: 15000 });
      } catch {
        console.log('GD15_UNKNOWN_DIAG', JSON.stringify({
          intercepts: decisionIntercepts,
          errorText: await googlePage.locator('[data-hg-error]').innerText().catch(() => ''),
          errorState: await googlePage.evaluate(() => document.querySelector('[data-hg-error]')?.dataset.presentationState ?? null),
          outcome: await googlePage.locator('[data-hg-outcome]').innerText().catch(() => ''),
          caseStatus: await googlePage.locator('[data-hg-case-status]').innerText().catch(() => ''),
        }));
        throw new Error('unknown-outcome state not presented');
      }
      if (images) await googlePage.screenshot({ path: join(images, 'human-gate-unknown-outcome-390.png'), fullPage: true });
      if (gd17Images) await googlePage.screenshot({ path: join(gd17Images, 'gd171-unknown-outcome.png'), fullPage: true });
      await googlePage.locator('[data-hg-outcome]').filter({ hasText: 'القرار المسجّل' }).waitFor();
      assert.equal(decisionIntercepts, 1, 'lost response must not replay the decision');
      if (images) await googlePage.screenshot({ path: join(images, 'human-gate-recorded-decision-390.png'), fullPage: true });
      if (gd17Images) await googlePage.screenshot({ path: join(gd17Images, 'gd171-recorded-decision.png'), fullPage: true });
      await googlePage.reload();
      await googlePage.locator('[data-hg-case-header]').filter({ hasText: 'نظرة عامة للمراجعة' }).waitFor();
      await googlePage.locator('[data-hg-level-btn="1"]').click();
      await googlePage.locator('[data-hg-level-view="1"]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-hg-outcome]').filter({ hasText: 'القرار المسجّل' }).waitFor();
      assert.ok(await googlePage.evaluate(() =>
        document.querySelector('[data-hg-outcome]')?.textContent.includes('القرار المسجّل')));
      // A request lost before dispatch stays unconfirmed across a reload.
      // No server write is made by this interception.
      await googlePage.locator('[data-hg-level-btn="4"]').click();
      let uncommittedAttempts = 0;
      await googlePage.route('**/app/api/trial/workspace/approvals/', async route => {
        if (route.request().method() !== 'POST') return route.continue();
        uncommittedAttempts += 1;
        await route.abort('failed');
      });
      await googlePage.locator('[data-lab-manage] summary').click();
      await googlePage.locator('[data-approval-form] [name=title]').fill('طلب اصطناعي لم يصل للخادم');
      await googlePage.locator('[data-approval-form] [type=submit]').click();
      await googlePage.locator('[data-lab-write-recovery]').filter({ hasText: 'غير مؤكدة' }).waitFor();
      if (gd17Images) await googlePage.screenshot({ path: join(gd17Images, 'gd171-unconfirmed-operation.png'), fullPage: true });
      await googlePage.reload();
      await googlePage.locator('[data-hg-level-view="4"]').waitFor({ state: 'visible' });
      await googlePage.locator('[data-lab-write-recovery]').filter({ hasText: 'غير مؤكدة' }).waitFor();
      assert.equal(uncommittedAttempts, 1, 'reload must not replay an uncommitted write');
      await googlePage.unroute('**/app/api/trial/workspace/approvals/');
      gd15Perf.advisoryCalls = advisoryCalls;
      gd15Perf.riskVizVisible = riskVizVisible;
      console.log('GD15_PERF', JSON.stringify(gd15Perf));
    }
    if (path === 'ledger/') {
      const decisions = await openStory(googlePage, 'decision-trace');
      await decisions.locator('[data-story-decisions]').click();
      await googlePage.locator('[data-ledger-type]').evaluate(el => {
        if (el.value !== 'approval.decided') throw new Error('Decision fixture is missing from Ledger');
      });
      await googlePage.locator('[data-ledger-list] [data-ledger-event]').first().click();
      await storyEvidence(decisions, /نوع الحدث المسجل/);
      if (images) await googlePage.locator('[data-ledger-context]').screenshot({ path: join(images, 'gd181-ledger-decision.png') });
      console.log('PASS GD181 guided Ledger recorded decision trace');
      await decisions.locator('[data-story-exit]').click();
    }
    if (path === 'kernel/') {
      const story = await openStory(googlePage, 'enterprise-use');
      const map = googlePage.locator('[data-kernel-map]');
      await map.locator('button[aria-controls="relation-risk-engine"]').click();
      await map.locator('[data-kernel-map-access="risk-engine"]').click();
      const product = googlePage.locator('[data-kernel-admin] [data-product="risk-engine"]');
      assert.equal(await product.evaluate(el => el === document.activeElement), true);
      await storyEvidence(story, /علاقة المنتج المحدد/);
      if (images) await map.screenshot({ path: join(images, 'gd181-kernel-relationships.png') });
      await story.locator('[data-story-exit]').click();
      await googlePage.locator('[data-kernel-admin] > summary').click();
      console.log('PASS GD181 guided Kernel relationship opens the selected entitlement card');
    }
    if (path === 'firewall/') {
      const storyPage = await googlePage.context().newPage();
      try {
        await storyPage.goto(googlePage.url());
        const story = storyPage.locator('[data-governance-scenario="sensitive-data"]');
        await story.locator('summary').click();
        await story.locator('[data-story-start]').click();
        const callsBefore = (await providerCalls()).length;
        let inspections = 0;
        storyPage.on('request', request => {
          if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/firewall-checks/')) inspections++;
        });
        for (const [index, example] of ['normal', 'pii', 'policy', 'review'].entries()) {
          await story.locator(`input[value="${example}"]`).check();
          await story.locator('[data-story-next]').click();
          await story.locator('[data-story-transfer]').click();
          if (index === 0) assert.match(await storyPage.locator('#check-text').inputValue(), /تقرير الأداء/);
          assert.equal(inspections, index, 'transfer must not dispatch a check');
          assert.equal(await story.locator('[data-story-next]').isDisabled(), true);
          await storyPage.locator('#inspectBtn').click();
          const result = story.locator('[data-story-firewall-result]');
          await result.waitFor();
          assert.match(await result.getAttribute('href'), /^\/app\/lab\/firewall\/\?check=[0-9a-f-]{36}/);
          assert.match(await story.locator('[data-story-status]').innerText(), /القرار المسجل/);
          assert.equal(inspections, index + 1);
          if (images) await story.screenshot({ path: join(images, `gd181-firewall-${example}-result.png`) });
          await story.locator('[data-story-next]').click();
          await story.locator('[data-story-reset]').click();
          assert.equal(await result.isVisible(), false);
        }
        assert.equal((await providerCalls()).length, callsBefore);
        console.log('PASS GD181 Firewall transfers a fixture and records an explicit engine outcome without inference');
      } finally {
        await storyPage.close();
      }

    }
    if (path) {
      const scenario = googlePage.getByRole('region', { name: 'استكشف رحلة الحوكمة' }).locator('details').first();
      await scenario.locator('summary').focus();
      await googlePage.keyboard.press('Enter');
      assert.notEqual(await scenario.getAttribute('open'), null);
      const target = await scenario.getByRole('link', { name: 'انتقل إلى مساحة المنتج' }).getAttribute('href');
      assert.equal(target, path === 'kernel/' ? '#health-title' : `#${path.slice(0, -1)}`);
      await googlePage.locator(target).waitFor({ state: 'visible' });
      await scenario.locator('[data-story-start]').click();
      await scenario.locator('[data-story-next]').click();
      assert.match(await scenario.locator('[data-story-status]').innerText(), /2 من 4/);
      await scenario.locator('[data-story-back]').click();
      assert.match(await scenario.locator('[data-story-status]').innerText(), /1 من 4/);
      if (images) await scenario.screenshot({ path: join(images, `gd181-${path.slice(0, -1)}-progress.png`) });
      await scenario.locator('[data-story-exit]').click();
      assert.equal(await scenario.getAttribute('open'), null);
      await scenario.locator('summary').focus();
      await googlePage.keyboard.press('Enter');
      if (images) await scenario.screenshot({ path: join(images, `gd18-${path.slice(0, -1)}-scenario.png`) });
      await googlePage.keyboard.press('Enter');
      assert.equal(await scenario.getAttribute('open'), null);
    }
    for (const width of [320, 360, 375, 390, 768, 1024, 1440, 1920]) {
      await googlePage.setViewportSize({ width, height: 900 });
      for (const colorScheme of ['light', 'dark']) {
        await googlePage.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await googlePage.evaluate(theme => {
          document.body.dataset.aigasTheme = theme;
        }, colorScheme);
        assert.equal(await googlePage.evaluate(() => document.documentElement.dir), 'rtl');
        assert.equal(await googlePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, path + width + colorScheme);
        if (images && path) {
          await googlePage.evaluate(() => window.scrollTo(0, 0));
          await googlePage.screenshot({
            path: join(images, `${path.replace('/', '')}-${width}-${colorScheme}-viewport.png`),
            animations: 'disabled',
          });
        }
      }
    }
    await googlePage.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['light', 'dark']) {
      await googlePage.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await googlePage.evaluate(value => { document.body.dataset.aigasTheme = value; }, theme);
      await audit('workspace ' + (path || 'kernel') + ' ' + theme);
      if (images) await googlePage.screenshot({ path: join(images, (path.replace('/', '') || 'kernel') + '-390-' + theme + '.png'), fullPage: true });
    }
    const dialogControls = {
      'kernel/': ['[data-ops-palette-open]', '[data-ops-palette]'],
      'firewall/': ['[data-fwi-inspector-open]', '#fwi-inspector-dialog'],
      'ledger/': ['[data-export-report]', '[data-export-dialog]'],
      'secure-chat/': ['#toggleEvidenceBtn', '#evidenceDrawer'],
    };
    const dialogControl = dialogControls[path];
    if (dialogControl) {
      const opener = googlePage.locator(dialogControl[0]);
      const dialog = googlePage.locator(dialogControl[1]);
      for (const theme of ['light', 'dark']) {
        await googlePage.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await googlePage.evaluate(value => { document.body.dataset.aigasTheme = value; }, theme);
        await opener.click();
        await dialog.waitFor({ state: 'visible' });
        await audit('dialog ' + (path || 'kernel') + ' ' + theme);
        await googlePage.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        await googlePage.waitForFunction(selector => document.activeElement === document.querySelector(selector), dialogControl[0]);
      }
    }
    if (path === 'risk-engine/') {
      const cell = googlePage.locator('[data-risk-choice]').first();
      await cell.click();
      assert.equal(await cell.getAttribute('aria-pressed'), 'true');
      const toggle = googlePage.locator('[data-risk-inspector-toggle]');
      if (await toggle.isVisible()) {
        await toggle.click();
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        const drawer = googlePage.locator('[data-risk-drawer]');
        await googlePage.setViewportSize({ width: 1440, height: 900 });
        await drawer.waitFor({ state: 'hidden' });
        assert.equal(await googlePage.locator('[data-risk-register] [aria-current="true"]').count(), 1);
        await googlePage.setViewportSize({ width: 390, height: 844 });
        await drawer.waitFor({ state: 'visible' });
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        await googlePage.keyboard.press('Escape');
        await googlePage.waitForFunction(() => document.querySelector('[data-risk-inspector-toggle]')?.getAttribute('aria-expanded') === 'false');
      }
    }
    if (path === 'firewall/') {
      const toggle = googlePage.locator('[data-fwi-inspector-open]');
      const drawer = googlePage.locator('#fwi-inspector-dialog');
      await toggle.click();
      await drawer.waitFor({ state: 'visible' });
      await googlePage.setViewportSize({ width: 1440, height: 900 });
      await drawer.waitFor({ state: 'hidden' });
      await googlePage.setViewportSize({ width: 390, height: 844 });
      await drawer.waitFor({ state: 'visible' });
      await googlePage.keyboard.press('Escape');
      await drawer.waitFor({ state: 'hidden' });
      await googlePage.setViewportSize({ width: 1440, height: 900 });
      await googlePage.setViewportSize({ width: 390, height: 844 });
      assert.equal(await drawer.isVisible(), false);
    }
    if (images) await googlePage.screenshot({ path: join(images, (path.replace('/', '') || 'kernel') + '.png'), fullPage: true });
    console.log('PASS workspace', path || 'kernel');
  }
  // Inject an untrusted stored event into the local response. The governed
  // inspector must discard its values and must never execute markup.
  let injectedEvents = 0;
  const attack = '<img src=x onerror="window.__hgInjected=true">';
  const approvalsRoute = /\/app\/api\/trial\/workspace\/approvals\/(?:\?|$)/;
  await googlePage.route(approvalsRoute, async route => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    for (const approval of body.approvals ?? []) {
      for (const event of approval.events ?? []) {
        event.payload = { ...event.payload, provider: attack,
          event: { ...event.payload?.event, actor_ref: attack } };
        injectedEvents++;
      }
    }
    await route.fulfill({ response, json: body });
  });
  const injectedResponse = googlePage.waitForResponse(response =>
    approvalsRoute.test(response.url()) && response.request().method() === 'GET');
  await googlePage.goto(newInstance + '/app/lab/human-gate/');
  await injectedResponse;
  await googlePage.locator('[data-hg-level-btn="4"]').click();
  await googlePage.locator('[data-hg-level-view="4"]').waitFor({ state: 'visible' });
  assert.ok(injectedEvents > 0, 'stored metadata injection must reach the browser');
  const metadataDisclosure = googlePage.locator('[data-hg-ta-metadata-toggle]');
  if (await metadataDisclosure.getAttribute('aria-expanded') === 'false') await metadataDisclosure.click();
  await googlePage.locator('[data-hg-ta-metadata-body]').waitFor({ state: 'visible' });
  await googlePage.waitForFunction(() =>
    (document.querySelector('[data-hg-ta-metadata-body]')?.textContent ?? '').includes('"sanitization"'));
  const governed = await googlePage.locator('[data-hg-ta-metadata-body]').innerText();
  assert.ok(JSON.parse(governed).events.length > 0, 'governed event projection is present');
  assert.ok(!governed.includes(attack), 'governed JSON must exclude injected markup');
  assert.equal(await googlePage.evaluate(() => window.__hgInjected === true), false);
  await googlePage.unroute(approvalsRoute);
  async function createJourneyResource(resource, body) {
    const response = await googlePage.request.post(newInstance + '/app/api/trial/workspace/' + resource + '/', {
      headers: { Authorization: `Bearer ${googleToken}`, Origin: newInstance },
      data: body,
    });
    assert.equal(response.status(), 200, await response.text());
    return response.json();
  }
  const chatAssessment = (await createJourneyResource('assessments', {
    asset_id: commandResults.first.body.asset.id, likelihood: 1, impact: 1,
  })).assessment;
  assert.equal(chatAssessment.risk_level, 'LOW');

  const journeyWorkflow = (await createJourneyResource('workflows', {
    kind: 'firewall-risk-review', title: 'رحلة أدلة اصطناعية G-D18', scenario_id: 'synthetic-clinical-review-v1',
  })).workflow;
  assert.equal(journeyWorkflow.state, 'WAITING_FOR_APPROVAL');
  const journeyResponse = await googlePage.request.get(newInstance + '/app/api/trial/workspace/workflows/' + journeyWorkflow.id + '/', {
    headers: { Authorization: `Bearer ${googleToken}` },
  });
  assert.equal(journeyResponse.status(), 200);
  const journey = await journeyResponse.json();
  const journeyAssessment = journey.assessments[0].id;
  const journeyApproval = journey.approvals[0].id;

  const journeyWorkspace = await googlePage.locator('html').getAttribute('data-lab-authorized-workspace');
  assert.ok(journeyWorkspace);
  const riskJourneyUrl = new URL('/app/lab/risk-engine/', newInstance);
  riskJourneyUrl.search = new URLSearchParams({ assessment: journeyAssessment, workspace: journeyWorkspace }).toString();
  const journeyPage = await googleContext.newPage();
  try {
    await journeyPage.goto(riskJourneyUrl.href);
    const reviewLink = journeyPage.locator(`#risk-product-links a[href*="approval=${journeyApproval}"]`);
    const assessmentRow = journeyPage.locator(`[data-risk-register] button[data-assessment-id="${journeyAssessment}"]`);
    await assessmentRow.click();
    const inspector = journeyPage.locator('[data-risk-inspector-toggle]');
    if (await inspector.isVisible()) await inspector.click();
    await reviewLink.click();
    await journeyPage.locator('[data-hg-case-id]').filter({ hasText: journeyApproval.slice(0, 8).toUpperCase() }).waitFor();
    const reviewStory = await openStory(journeyPage, 'human-review');
    const reviewId = await journeyPage.locator('[data-hg-case-id]').innerText();
    for (const level of [1, 2, 3, 4]) {
      await reviewStory.locator(`[data-story-review="${level}"]`).click();
      await journeyPage.locator(`[data-hg-level-view="${level}"]`).waitFor({ state: 'visible' });
      assert.equal(await journeyPage.locator('[data-hg-case-id]').innerText(), reviewId);
    }
    await storyEvidence(reviewStory, /التدقيق التقني مفتوح/);
    if (images) await reviewStory.screenshot({ path: join(images, 'gd181-human-gate-audit.png') });
    console.log('PASS GD181 guided Human Gate traverses all four views of the same recorded request');
    if (images) await journeyPage.screenshot({ path: join(images, 'gd18-risk-human-gate.png'), fullPage: true });
    console.log('PASS GD18 recorded Risk Engine assessment links to its exact Human Gate approval');

    const firewallCheck = journey.workflow.links.check_ids[0];
    const firewallUrl = new URL('/app/lab/firewall/', newInstance);
    firewallUrl.search = new URLSearchParams({ check: firewallCheck, workspace: journeyWorkspace }).toString();
    await journeyPage.goto(firewallUrl.href);
    const kernelLink = journeyPage.locator(`[data-fwi-context-workflow] a[href*="workflow=${journeyWorkflow.id}"]`);
    const riskLink = journeyPage.locator(`[data-fwi-context-risk] a[href*="assessment=${journeyAssessment}"]`);
    await kernelLink.waitFor();
    await riskLink.waitFor();
    if (images) await journeyPage.screenshot({ path: join(images, 'gd18-firewall-recorded-context.png'), fullPage: true });
    await kernelLink.click();
    await journeyPage.locator(`[data-workflow-id="${journeyWorkflow.id}"][aria-pressed="true"]`).waitFor({ state: 'attached' });
    await journeyPage.goto(firewallUrl.href);
    await Promise.all([
      journeyPage.waitForURL(url => url.pathname === '/app/lab/risk-engine/' && url.searchParams.get('assessment') === journeyAssessment),
      riskLink.click(),
    ]);
    await reviewLink.waitFor({ state: 'attached' });
    console.log('PASS GD18 recorded Firewall check links to its Risk assessment and Kernel workflow');

    const ledgerResponse = await googlePage.request.get(
      newInstance + '/app/api/trial/workspace/ledger/?workspace=' + journeyWorkspace,
      { headers: { Authorization: `Bearer ${googleToken}` } },
    );
    assert.equal(ledgerResponse.status(), 200);
    const { entries } = await ledgerResponse.json();
    const firewallEvent = entries.find(event => event.event_type === 'firewall.checked' && event.payload?.check_id === firewallCheck);
    assert.ok(firewallEvent?.id);
    const ledgerUrl = new URL('/app/lab/ledger/', newInstance);
    ledgerUrl.search = new URLSearchParams({ event: firewallEvent.id, workspace: journeyWorkspace }).toString();
    await journeyPage.goto(ledgerUrl.href);
    const ledgerContext = journeyPage.locator(`[data-ledger-context-body][data-event-id="${firewallEvent.id}"]`);
    const recordedCheckLink = ledgerContext.locator(`a[href*="check=${firewallCheck}"]`);
    await Promise.all([
      journeyPage.waitForURL(url => url.pathname === '/app/lab/firewall/' && url.searchParams.get('check') === firewallCheck),
      recordedCheckLink.click(),
    ]);
    await kernelLink.waitFor();
    console.log('PASS GD18 recorded Ledger event opens its source Firewall check');

    for (const failure of [403, 404, 429, 500, 503, 'offline', 'invalid-schema']) {
      const endpoint = /\/app\/api\/trial\/workspace\/assessments\/?(?:\?|$)/;
      const failRead = route => failure === 'offline' ? route.abort('internetdisconnected')
        : failure === 'invalid-schema' ? route.fulfill({ status: 200, json: { assessments: null } })
        : route.fulfill({ status: failure, json: { error: 'GD18_FIXTURE_FAILURE' } });
      await journeyPage.route(endpoint, failRead);
      const injectedRead = journeyPage.waitForRequest(request => endpoint.test(request.url()));
      await journeyPage.goto(riskJourneyUrl.href);
      await injectedRead;
      await journeyPage.locator('[data-risk-resource-recovery] [data-presentation-state="restricted"], [data-risk-resource-recovery] [data-presentation-state="failed"]').filter({ hasText: 'التقييمات' }).first().waitFor();
      await journeyPage.locator('[data-risk-register-status][data-state="restricted"], [data-risk-register-status][data-state="unavailable"], [data-risk-register-status][data-state="failed"]').waitFor({ state: 'attached' });
      await journeyPage.locator('#risk-product-links a').first().waitFor({ state: 'detached' });
      assert.equal(await journeyPage.locator('#risk-product-links a').count(), 0);
      if (images && failure === 503) await journeyPage.screenshot({ path: join(images, 'gd18-risk-recovery-503.png'), fullPage: true });
      await journeyPage.unroute(endpoint, failRead);
      await journeyPage.reload();
      await reviewLink.waitFor({ state: 'attached' });
      console.log('PASS GD18 assessment recovery', failure);
    }
    console.log('PASS GD18 risk evidence read failure suppresses links and reload restores the recorded assessment');
  } finally {
    await journeyPage.close();
  }

  const callsBefore = (await providerCalls()).length;
  const tabletEvidence = process.env.GD20_TABLET_EVIDENCE_DIR;
  if (tabletEvidence) await googlePage.setViewportSize({ width: 820, height: 1180 });
  await googlePage.goto(newInstance + '/app/lab/secure-chat/?assessment=' + chatAssessment.id);
  await googlePage.locator('#chatAssessmentContext').filter({ hasText: 'التقييم المرتبط:' }).waitFor();
  const chatStory = await openStory(googlePage, 'governed-chat');
  await chatStory.locator('[data-story-next]').click();
  assert.match(await chatStory.locator('[data-story-status]').innerText(), /2 من 4/);
  await googlePage.locator('#chatAssessment').selectOption(chatAssessment.id);
  const catalog = JSON.parse(await googlePage.locator('#chatComposer').getAttribute('data-chat-scenario-catalog'));
  await googlePage.locator('#chatTopic').selectOption('governance');
  await googlePage.locator('#chatDetail').selectOption('standard');
  await googlePage.locator('#composerInput').fill(catalog.messages.governance.standard);
  const preflight = googlePage.waitForResponse(response => {
    return new URL(response.url()).pathname.endsWith('/workspace/secure-chat/')
      && response.request().method() === 'POST' && response.request().postDataJSON()?.phase === 'review';
  }, { timeout: 15000 });
  await googlePage.locator('#sendBtn').click();
  const reviewed = await preflight;
  assert.equal(reviewed.status(), 200, await reviewed.text());
  assert.equal((await reviewed.json()).mode, 'PREFLIGHT');
  const send = googlePage.getByRole('button', { name: /إرسال بعد المراجعة|متابعة بالمحتوى الآمن/ });
  await send.waitFor();
  assert.equal((await providerCalls()).length, callsBefore);
  if (tabletEvidence) {
    const draft = await googlePage.locator('#composerInput').inputValue();
    await googlePage.setViewportSize({ width: 1180, height: 820 });
    assert.equal(await googlePage.locator('#composerInput').inputValue(), draft);
    assert.equal((await providerCalls()).length, callsBefore, 'Rotation cannot confirm a reviewed request');
  }
  let reply;
  try {
    [reply] = await Promise.all([
      googlePage.waitForResponse(response => new URL(response.url()).pathname.endsWith('/workspace/secure-chat/') &&
        response.request().method() === 'POST' && response.request().postDataJSON()?.phase === 'send'),
      send.click({ timeout: 8000 }),
    ]);
  } catch (error) {
    if (images) await googlePage.screenshot({ path: join(images, 'gd181-chat-confirmation-failure.png') });
    throw error;
  }
  assert.equal(reply.status(), 200, await reply.text());
  const result = await reply.json();
  assert.equal(result.intelligence.authority, 'ADVISORY_ONLY');
  assert.equal(result.generative_ui.contract, 'aigas-generative-ui-v1');
  await googlePage.getByText('هذه إجابة استشارية محكومة.', { exact: false }).first().waitFor();
  await googlePage.locator('.sc-structured').first().waitFor();
  if (tabletEvidence) {
    await googlePage.setViewportSize({ width: 820, height: 1180 });
    const structured = googlePage.locator('.sc-structured').first();
    await structured.waitFor();
    await structured.scrollIntoViewIfNeeded();
    await googlePage.screenshot({ path: join(tabletEvidence, 'secure-chat-structured-after-rotation.png') });
  }
  await storyEvidence(chatStory, /ردًا استشاريًا منظمًا/);
  if (images) await chatStory.screenshot({ path: join(images, 'gd181-secure-chat-structured.png') });
  console.log('PASS GD181 guided Secure Chat advances after structured Stub output');
  const dispatched = (await providerCalls()).slice(callsBefore);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].operation, 'secure-chat/trial-completion');
  await googlePage.locator('#toggleEvidenceBtn').click();
  const contextLink = googlePage.locator(`#evidenceDrawer a[href*="assessment=${chatAssessment.id}"]`);
  await contextLink.waitFor();
  assert.equal(new URL(await contextLink.getAttribute('href'), newInstance).pathname, '/app/lab/risk-engine/');
  if (images) await googlePage.screenshot({ path: join(images, 'gd18-secure-chat-evidence.png') });
  await googlePage.keyboard.press('Escape');
  if (images) await googlePage.screenshot({ path: join(images, 'gd18-secure-chat-stub.png'), fullPage: true });
  await googlePage.locator('#toggleEvidenceBtn').click();
  await contextLink.click();
  const connectedAssessment = googlePage.locator(`[data-risk-register] [data-assessment-id="${chatAssessment.id}"][aria-current="true"]`);
  await connectedAssessment.waitFor();
  const riskInspector = googlePage.locator('[data-risk-inspector-toggle]');
  if (await riskInspector.isVisible()) await riskInspector.click();
  const chatReturn = googlePage.locator(`#risk-product-links a[href*="/app/lab/secure-chat/?assessment=${chatAssessment.id}"]`);
  await chatReturn.click();
  await googlePage.locator('#chatAssessmentContext').filter({ hasText: 'التقييم المرتبط:' }).waitFor();
  assert.equal((await providerCalls()).length, callsBefore + 1);
  console.log('PASS GD18 structured Secure Chat provider stub after explicit review');
  console.log('PASS GD18 Secure Chat and Risk Engine preserve the recorded assessment in both directions');


  const accountMenu = googlePage.locator('[data-workspace-account]:visible').first();
  await accountMenu.locator('summary').click();
  const requestSignOut = accountMenu.locator('[data-account-sign-out]');
  await requestSignOut.click();
  const dialog = googlePage.getByRole('dialog', { name: 'تسجيل الخروج' });
  await dialog.getByRole('button', { name: 'إلغاء' }).click();
  assert.ok(await requestSignOut.evaluate(button => button === document.activeElement));
  await requestSignOut.click();
  await dialog.getByRole('button', { name: 'تأكيد تسجيل الخروج' }).click();
  await googlePage.waitForURL(newInstance + '/products/#lab');
  assert.equal((await googleContext.cookies()).some(item => item.name === browserCookie), false);
  assert.deepEqual(accessibilityFailures, []);
  await googleContext.close();
} finally {
  firstSignup.resolve();
  await browser?.close();
  for (const proc of appProcesses) proc.kill();
  await new Promise(resolve => upstream ? upstream.close(resolve) : resolve());
  await db.end();
  await rm(directory, { recursive: true, force: true });
}
