// Run after npm run build. BRIGHTAI_PLAYWRIGHT_MODULE can point to a local Playwright installation.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, get as httpsGet } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { grantProduct, installSchema, localDatabaseUrl } from './helpers/database.mjs';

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
const cookie = '__Secure-neon-auth.session_token';
const browserCookie = '__Host-brightai-auth.session_token';
const email = 'journey@example.test';
const password = 'fixture-password';
const ownerEmail = 'owner@example.test';
const outsiderEmail = 'outsider@example.test';
const ownerPassword = 'fixture-owner-password';
const outsiderPassword = 'fixture-outsider-password';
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
  const base = await startApp({ enabled: true, configured: true, cert });
  upstreamOrigin = base;
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route(/^https:\/\//, route => route.abort());
  const page = await context.newPage();
  const status = page.locator('[data-auth-status]');
  const waitStatus = async pattern => {
    await status.filter({ hasText: pattern }).waitFor({ timeout: 5000 });
    return status.textContent();
  };
  const fillCredentials = async (address, secret = password) => {
    await page.locator('#auth-email').fill(address);
    await page.locator('#auth-password').fill(secret);
    await page.locator('[data-submit]').click();
  };
  const logout = async () => {
    await page.locator('[data-sign-out]').click();
    await waitStatus(/تم تسجيل الخروج/);
    assert.equal((await context.cookies()).some(item => item.name === browserCookie), false);
  };

  const checkWidths = async widths => {
    const original = page.viewportSize();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px: ${page.url()}`);
    }
    await page.setViewportSize(original);
  };
  const widths = [390, 1024, 1440];
  await page.goto(`${base}/auth/sign-up/`);
  await waitStatus(/أكمل الحقول/);
  await checkWidths(widths);
  await page.locator('#auth-name').fill('Synthetic User');
  await fillCredentials(email);
  await waitStatus(/جارٍ إرسال طلب التسجيل/);
  assert.equal(await page.locator('[data-submit]').isDisabled(), true);
  firstSignup.resolve();
  const signupMessage = await waitStatus(/إذا أمكن إكمال التسجيل/);
  assert.equal(signupCalls, 1);
  await page.locator('[data-switch]').click();
  await fillCredentials(email);
  assert.equal(await waitStatus(/إذا أمكن إكمال التسجيل/), signupMessage);
  assert.equal(signupCalls, 2);
  assert.equal((await context.cookies()).some(item => item.name === browserCookie), false);

  await fillCredentials(email);
  const credentialMessage = await waitStatus(/تعذر تسجيل الدخول/);
  await fillCredentials('unknown@example.test');
  assert.equal(await waitStatus(/تعذر تسجيل الدخول/), credentialMessage);

  await page.locator('[data-otp-panel] summary').click();
  await page.locator('#verify-email').fill('unknown@example.test');
  await page.locator('[data-send-otp]').click();
  const otpMessage = await waitStatus(/إذا أمكن إرسال رمز/);
  await page.locator('#verify-email').fill(email);
  await page.locator('[data-send-otp]').click();
  assert.equal(await waitStatus(/إذا أمكن إرسال رمز/), otpMessage);
  assert.equal(otpUses, 2);
  await page.locator('#verify-otp').fill('000000');
  await page.locator('[data-verify-form] [type=submit]').click();
  await waitStatus(/تعذر التحقق من الرمز/);
  await page.locator('#verify-otp').fill('123456');
  await page.locator('[data-verify-form] [type=submit]').click();
  await waitStatus(/تم توثيق البريد/);

  await fillCredentials('mfa@example.test');
  await waitStatus(/يتطلب الدخول خطوة تحقق إضافية/);
  assert.equal(await page.locator('[data-auth-session]').isVisible(), false);
  assert.equal((await context.cookies()).some(item => item.name === browserCookie), false);

  const cookieResponse = page.waitForResponse(response => response.url().includes('/auth/api/sign-in/email') && response.ok());
  await fillCredentials(email);
  const loginResponse = await cookieResponse;
  assert.deepEqual(await loginResponse.json(), { user: user() });
  await waitStatus(/جلسة الدخول نشطة/);
  const currentCookie = (await context.cookies()).find(item => item.name === browserCookie);
  assert.ok(currentCookie);
  assert.deepEqual([currentCookie.domain, currentCookie.path, currentCookie.secure, currentCookie.httpOnly, currentCookie.sameSite], ['127.0.0.1', '/', true, true, 'Lax']);
  assert.ok(!(await page.evaluate(() => document.cookie)).includes(browserCookie));
  await page.reload();
  await waitStatus(/جلسة الدخول نشطة/);
  const previousReloads = reloads;
  await page.locator('[data-refresh]').click();
  await waitStatus(/جلسة الدخول نشطة/);
  assert.ok(reloads > previousReloads);
  malformedSession = true;
  await page.locator('[data-refresh]').click();
  await waitStatus(/خدمة الحسابات غير متاحة مؤقتًا/);
  malformedSession = false;
  await page.locator('[data-refresh]').click();
  await waitStatus(/جلسة الدخول نشطة/);
  const rejectedOrigin = await fetch(`${base}/auth/api/sign-out/`, {
    method: 'POST', headers: { Origin: 'https://other.example.test', 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(rejectedOrigin.status, 403);
  assert.equal((await fetch(`${base}/auth/api/sign-out/`, { method: 'POST' })).status, 403);
  assert.equal((await fetch(`${base}/auth/api/sign-out/`, {
    method: 'POST', headers: { Origin: base, 'Content-Type': 'text/plain' }, body: '{}',
  })).status, 415);
  assert.equal((await fetch(`${base}/auth/api/token/`, { headers: { 'Sec-Fetch-Site': 'same-site' } })).status, 403);
  assert.match((await fetch(`${base}/auth/api/get-session/`)).headers.get('cache-control'), /no-store/);
  expiresAt = 0;
  await page.locator('[data-refresh]').click();
  await waitStatus(/انتهت جلسة الدخول/);

  if (!await page.locator('[data-otp-panel]').evaluate(el => el.open)) await page.locator('[data-otp-panel] summary').click();
  await page.locator('#verify-email').fill(email);
  await page.locator('#otp-purpose').selectOption('sign-in');
  await page.locator('[data-send-otp]').click();
  await waitStatus(/إذا أمكن إرسال رمز/);
  await page.locator('#verify-otp').fill('654321');
  await page.locator('[data-verify-form] [type=submit]').click();
  await waitStatus(/جلسة الدخول نشطة/);
  const secondTab = await context.newPage();
  await secondTab.goto(`${base}/auth/sign-up/`);
  await secondTab.locator('[data-auth-session]').waitFor();
  await logout();
  await secondTab.locator('[data-auth-status]').filter({ hasText: /انتهت جلسة الدخول/ }).waitFor();
  await secondTab.close();
  assert.equal((await fetch(`${base}/auth/api/sign-out/`, {
    method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: '{}',
  })).status, 200);

  await page.goto(`${base}/auth/accept-invitation/?invitationId=${invitation}`);
  await page.getByRole('link', { name: 'تسجيل الدخول أو توثيق البريد' }).click();
  await waitStatus(/سجّل الدخول بكلمة المرور/);
  await fillCredentials(email);
  await page.waitForURL(`${base}/auth/accept-invitation/?invitationId=${invitation}`);
  const accept = page.getByRole('button', { name: 'قبول الانضمام بدور عضو' });
  try {
    await accept.waitFor();
  } catch (error) {
    const status = await page.locator('[data-accept-status]').textContent();
    throw new Error(`Invitation acceptance control unavailable. Page status: ${status}`, { cause: error });
  }
  assert.equal(await memberCount(), 0);
  await accept.click();
  await page.locator('[data-accept-status]').filter({ hasText: /اعتمد الخادم عضويتك/ }).waitFor();
  assert.equal(nativeAccepts, 1);
  assert.equal(await memberCount(), 1);
  jwt = jwts.get(id);
  const acceptAgain = await fetch(`${base}/app/api/kernel/members/`, {
    method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
    body: JSON.stringify({ operation: 'accept', invitationId: invitation }),
  });
  assert.deepEqual(await acceptAgain.json(), { persisted: true, tenantId: workspace, role: 'MEMBER', idempotent: true });
  assert.equal(await memberCount(), 1);
  assert.ok((await page.locator('[data-open-workspace]').getAttribute('href')).endsWith(workspace));
  await page.locator('[data-reload]').click();
  await page.locator('[data-accept-status]').filter({ hasText: /لا توجد دعوة مؤهلة/ }).waitFor();

  // Real browser sessions for every applicable role: owner of A, member of A and
  // owner of an unrelated workspace B. No claim from a URL is trusted.
  const signInAs = async (address, secret) => {
    const roleContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await roleContext.route(/^https:\/\//, route => route.abort());
    const rolePage = await roleContext.newPage();
    await rolePage.goto(`${base}/auth/sign-up/?mode=sign-in`);
    await rolePage.locator('#auth-email').fill(address);
    await rolePage.locator('#auth-password').fill(secret);
    await rolePage.locator('[data-submit]').click();
    await rolePage.locator('[data-auth-session]').waitFor({ timeout: 5000 });
    const response = await rolePage.request.get(`${base}/auth/api/token/`);
    assert.ok(response.ok());
    return { roleContext, rolePage, token: (await response.json()).token };
  };
  const kernelGet = (token, target) => fetch(`${base}/app/api/kernel/members/?workspace=${target}`, { headers: { Authorization: `Bearer ${token}` } });
  const kernelWrite = (token, target, payload) => fetch(`${base}/app/api/kernel/members/?workspace=${target}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const owner = await signInAs(ownerEmail, ownerPassword);
  const foreign = await signInAs(outsiderEmail, outsiderPassword);
  const ownerRoster = await kernelGet(owner.token, workspace);
  assert.equal(ownerRoster.status, 200);
  assert.equal((await ownerRoster.json()).canManage, true);
  const memberRoster = await kernelGet(jwt, workspace);
  assert.equal(memberRoster.status, 200);
  const memberBody = await memberRoster.json();
  assert.equal(memberBody.canManage, false);
  assert.ok(memberBody.members.every(item => item.userId === id || !item.email));
  const selfRole = await kernelWrite(jwt, workspace, { operation: 'set-role', userId: id, role: 'ADMIN' });
  assert.equal(selfRole.status, 409);
  assert.equal((await selfRole.json()).code, 'SELF_ROLE_CHANGE_REJECTED');
  const escalation = await kernelWrite(jwt, workspace, { operation: 'set-role', userId: inviter, role: 'MEMBER' });
  assert.equal(escalation.status, 403);
  const crossTenant = await kernelGet(jwt, foreignWorkspace);
  assert.equal(crossTenant.status, 403);
  assert.equal((await crossTenant.json()).code, 'FORBIDDEN');
  const ownerCross = await kernelWrite(owner.token, workspace, { operation: 'set-role', userId: outsider, role: 'MEMBER' });
  assert.equal(ownerCross.status, 404);
  assert.equal((await ownerCross.json()).code, 'MEMBER_NOT_FOUND');
  assert.equal((await kernelWrite(owner.token, workspace, { operation: 'set-role', userId: id, role: 'ADMIN' })).status, 200);
  assert.equal((await kernelWrite(owner.token, workspace, { operation: 'set-role', userId: id, role: 'MEMBER' })).status, 200);
  assert.equal((await kernelGet(foreign.token, foreignWorkspace)).status, 200);
  assert.equal((await kernelGet(foreign.token, workspace)).status, 403);

  // The JWT must carry Neon's issuer/audience and bounded lifetime.
  const claims = decodeJwt(foreign.token);
  assert.equal(claims.iss, issuer);
  assert.equal(claims.aud, issuer);
  assert.equal(claims.sub, outsider);
  assert.ok(claims.exp - claims.iat <= 900);
  const forged = [
    await mintJwt(outsider, { key: otherPrivateKey }),
    await mintJwt(outsider, { exp: '-1s' }),
    await mintJwt(outsider, { issuer: 'https://evil.example.test' }),
    await mintJwt(outsider, { audience: 'https://evil.example.test' }),
  ];
  for (const token of forged) assert.equal((await kernelGet(token, foreignWorkspace)).status, 401);

  // Sign-out revokes the already issued bearer token, not only the browser cookie.
  await foreign.rolePage.locator('[data-sign-out]').click();
  await foreign.rolePage.locator('[data-auth-status]').filter({ hasText: /تم تسجيل الخروج/ }).waitFor();
  assert.equal((await kernelGet(foreign.token, foreignWorkspace)).status, 401);
  await foreign.roleContext.close();
  await owner.roleContext.close();

  await grantProduct(db, workspace, 'firewall');
  await page.goto(`${base}/app/firewall/?workspace=${workspace}`);
  await page.locator('[data-private]').waitFor();
  await page.locator('#fw-text').fill('Synthetic dependency fixture');
  await page.locator('[data-synthetic]').check();
  await page.locator('[data-eval-submit]').click();
  const firewallResult = page.locator('[data-result]');
  await firewallResult.getByRole('list', { name: 'حالات الاعتماد' }).waitFor();
  assert.match(await firewallResult.innerText(), /Ledger — غير مهيأ/);
  assert.match(await firewallResult.innerText(), /سياسة Kernel — خارج مسار العملية/);
  for (const [action, expected] of [['read','ALLOW'],['publish','ESCALATE'],['delete','BLOCK']]) {
    await page.locator('[data-tool]').selectOption(action);
    assert.equal(await page.locator('#fw-text').isVisible(),false);
    await page.locator('[data-eval-submit]').click();
    await firewallResult.getByText(expected,{exact:true}).waitFor();
    assert.match(await firewallResult.innerText(), new RegExp(`agent-${action}.*النسخة 1`));
  }
  await page.locator('[data-tool]').selectOption('');
  await page.locator('[data-eval-mode]').selectOption('GUARD');
  const guardedResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/app/api/firewall/guarded-executions/' && response.request().method() === 'POST');
  await page.locator('[data-eval-submit]').click();
  const guardHttp = await guardedResponse;
  const guardBody = await guardHttp.json();
  assert.equal(guardBody.decision?.action, 'DENY', `unexpected guarded HTTP ${guardHttp.status()} ${guardBody.code}`);
  await firewallResult.getByText('BLOCK',{exact:true}).waitFor();
  assert.match(await firewallResult.innerText(), /منعت سياسة Kernel/);
  console.log('Firewall browser: LAB tools and Kernel-blocked GUARD verified');
  await checkWidths(widths);

  await page.goto(`${base}/auth/sign-up/?returnTo=%2Fapp%2Ffirewall%2F`);
  await page.waitForURL(`${base}/app/lab/kernel/?returnTo=%2Fapp%2Flab%2Ffirewall%2F`);
  await page.goto(`${base}/products/firewall/#lab`);
  await page.getByRole('navigation', { name: 'مسار الوصول' }).getByRole('link', { name: 'طلب الوصول' }).click();
  await page.waitForURL(`${base}/request-access/?product=firewall`);
  await page.getByRole('link', { name: 'تابع إلى تجربة 48 ساعة' }).click();
  await page.waitForURL(`${base}/app/trial/workspace/?product=firewall`);
  assert.equal(await page.locator('[data-trial-workspace]').getAttribute('data-product'), 'firewall');
  for (const target of ['%2F%2Fevil.example.test', 'https%3A%2F%2Fevil.example.test', '%2F%2F%5Cevil.example.test']) {
    await page.goto(`${base}/auth/sign-up/?returnTo=${target}`);
    await waitStatus(/جلسة الدخول نشطة/);
    assert.match(page.url(), /\/auth\/sign-up/);
    assert.equal(new URL(page.url()).origin, new URL(base).origin);
  }

  await logout();
  verified = false;
  allowUnverified = true;
  await page.goto(`${base}/auth/sign-in/?trial=48h`);
  await waitStatus(/سجّل الدخول بكلمة المرور/);
  await fillCredentials(email);
  await waitStatus(/وثّق بريدك بالرمز/);
  assert.equal(await page.locator('[data-continue]').isVisible(), false);
  assert.equal(await page.locator('[data-verify-form]').isVisible(), true);
  assert.match(page.url(), /\/auth\/sign-up/);
  const emailProfile = await page.context().newPage();
  await emailProfile.setViewportSize({ width: 390, height: 850 });
  const emailProfilePath = base + '/app/profile/';
  const accountEvidence = process.env.AUTH_EVIDENCE_DIR;
  if (accountEvidence) await mkdir(accountEvidence, { recursive: true });
  const checkEmailProfile = async (selector, label, image) => {
    await emailProfile.goto(emailProfilePath);
    await emailProfile.locator(selector).filter({ hasText: label }).waitFor();
    if (image && accountEvidence) await emailProfile.screenshot({ path: join(accountEvidence, image + '.png'), fullPage: true });
  };
  await checkEmailProfile('[data-profile-email-status]', 'بانتظار التوثيق', 'email-unverified');
  await page.locator('#verify-otp').fill('123456');
  await page.locator('[data-verify-form] [type=submit]').click();
  await page.waitForURL(`${base}/app/trial/workspace/`);
  await checkEmailProfile('[data-profile-trial]', 'بانتظار الموافقة', 'email-pre-activation');
  const count = await emailProfile.request.get(base + '/auth/api/list-sessions/?view=count');
  assert.ok(count.ok(), `Session count response: ${count.status()} ${(await count.json()).code ?? ''}`);
  assert.deepEqual(await count.json(), { count: 1 });
  assert.doesNotMatch(await count.text(), /raw-fixture-list-token/);
  await emailProfile.locator('[data-profile-sessions]').filter({ hasText: '1' }).waitFor();
  const fullList = await emailProfile.request.get(base + '/auth/api/list-sessions/');
  assert.equal((await fullList.json())[0].token, 'raw-fixture-list-token');
  jwt = jwts.get(id);
  const trialStatus = page.locator('[data-trial-status]');
  const consentCard = page.locator('[data-consent-card]');
  await consentCard.waitFor();
  assert.equal(await page.locator('[data-trial-content]').isVisible(), false);
  assert.equal(await page.locator('[data-consent-accept]').isDisabled(), true);
  await page.route('**/app/api/trial/workspace/summary/', route => route.abort(), { times: 1 });
  await page.reload();
  await trialStatus.filter({ hasText: /تعذر/ }).waitFor();
  assert.equal(await consentCard.isVisible(), false);
  await page.locator('[data-trial-retry]').click();
  await consentCard.waitFor();
  const writeResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname === '/app/api/trial/workspace/consent/' && response.request().method() === 'POST');
  await page.locator('[data-consent-check]').check();
  await page.locator('[data-consent-accept]').click();
  const write = await writeResponse;
  assert.ok(write.ok(), await write.text());
  assert.match(await write.headerValue('content-security-policy'), /frame-ancestors 'none'/);
  await trialStatus.filter({ hasText: /مساحة التجربة جاهزة/ }).waitFor();
  assert.equal(await page.locator('[data-lab-product]').count(), 5);
  await checkWidths(widths);
  assert.match(await page.locator('[data-trial-clock]').textContent(), /المتبقي:/);
  const summaryPath = '/app/api/trial/workspace/summary/';
  async function readTrial() {
    const response = await page.request.get(base + summaryPath, { headers: { Authorization: `Bearer ${jwt}` } });
    assert.ok(response.ok(), await response.text());
    return response.json();
  }
  const active = await readTrial();
  assert.equal(new Date(active.lifecycle.expires_at) - new Date(active.lifecycle.started_at), 172800000);
  await checkEmailProfile('[data-profile-trial]', /نشطة|تنتهي قريبًا/, 'email-active');
  assert.equal(await emailProfile.locator('[data-profile-products] a').count(), 5);
  assert.equal(await emailProfile.locator('[data-profile-clock]').isVisible(), true);
  const navOpen = page.locator('[data-nav-open]');
  if (await navOpen.isVisible()) await navOpen.click();
  await page.locator('[data-lab-product="firewall"]').click();
  await page.locator('#firewall').waitFor();
  await page.goto(`${base}/app/trial/`);
  await page.waitForURL(`${base}/app/trial/workspace/`);
  await trialStatus.filter({ hasText: /مساحة التجربة جاهزة/ }).waitFor();
  assert.equal(await consentCard.isVisible(), false);
  assert.equal((await readTrial()).tenant_id, active.tenant_id);
  await db.query("UPDATE public.aigas_trial_workspaces SET expires_at=clock_timestamp()-interval '1 second', expiring_at=clock_timestamp()-interval '2 seconds' WHERE tenant_id=$1", [active.tenant_id]);
  await page.reload();
  await trialStatus.filter({ hasText: /نافذة الكتابة انتهت/ }).waitFor();
  assert.equal((await readTrial()).state, 'read_only_export');
  await checkEmailProfile('[data-profile-trial]', 'للقراءة والتصدير فقط', 'email-read-only');
  assert.equal(await emailProfile.locator('[data-profile-products]').isVisible(), true);
  const secondWorkspace = randomUUID();
  await db.query('INSERT INTO aigas_tenants(id,name) VALUES($1,$2)', [secondWorkspace, 'Second Profile Workspace']);
  await db.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER')", [secondWorkspace, id]);
  await checkEmailProfile('[data-member-name]', 'Second Profile Workspace', 'email-multiple-memberships');
  assert.equal(await emailProfile.locator('[data-member-name]').count(), 2);
  const otherMembership = emailProfile.locator('[data-member-extra]').last();
  await emailProfile.getByRole('button', { name: 'تفاصيل العضوية' }).last().press('Enter');
  await otherMembership.locator('[data-member-member-admin]').filter({ hasText: 'متاحة وفق ضوابط المساحة' }).waitFor();
  if (accountEvidence) await emailProfile.screenshot({ path: join(accountEvidence, 'email-membership-capabilities.png'), fullPage: true });
  await db.query("UPDATE public.aigas_trial_workspaces SET read_only_until=clock_timestamp()-interval '1 second' WHERE tenant_id=$1", [active.tenant_id]);
  await checkEmailProfile('[data-profile-trial]', 'انتهت فترة الإتاحة', 'email-expired-unconfirmed');
  assert.equal((await readTrial()).purge_confirmed, false);
  const scheduler = await db.connect();
  try {
    await scheduler.query('BEGIN');
    await scheduler.query('SET LOCAL ROLE aigas_trial_lifecycle');
    const result = await scheduler.query('SELECT public.aigas_run_trial_retention(true) AS processed');
    assert.ok(result.rows[0].processed > 0);
    await scheduler.query('COMMIT');
  } finally {
    await scheduler.query('ROLLBACK');
    scheduler.release();
  }
  await checkEmailProfile('[data-profile-trial]', 'حُذفت محتويات المساحة', 'email-purge-confirmed');
  const purged = await readTrial();
  assert.equal(purged.purge_confirmed, true);
  assert.ok(Object.values(purged.counts).every(value => value === 0));
  assert.equal(await emailProfile.locator('[data-profile-email]').textContent(), email);
  assert.equal(await emailProfile.locator('[data-profile-products]').isVisible(), false);
  const priorExpiry = expiresAt;
  expiresAt = Date.now() - 1000;
  await checkEmailProfile('[data-profile-state-message]', 'سجّل الدخول', 'email-session-expired');
  assert.equal(await emailProfile.locator('[data-profile-email]').textContent(), '');
  expiresAt = priorExpiry;
  malformedSession = true;
  try {
    await checkEmailProfile('[data-profile-state-message]', 'تعذر التحقق من الحساب', 'email-account-error');
  } finally {
    malformedSession = false;
  }
  await emailProfile.close();
  console.log('PASS profile through email auth, safe session count, memberships, read-only, real retention purge and expired session');


  const closed = await startApp({ enabled: false, configured: true, cert });
  await page.goto(`${base}/request-access/?product=firewall`);
  const trialOption = page.getByRole('link', { name: 'تابع إلى تجربة 48 ساعة' });
  await trialOption.waitFor();
  assert.equal(await trialOption.getAttribute('href'), '/auth/sign-up/?trial=48h&product=firewall');
  await db.query('REVOKE EXECUTE ON FUNCTION public.aigas_start_self_service_trial(uuid) FROM aigas_runtime');
  try {
    assert.equal((await fetch(`${base}/readyz/`)).status, 200);
    assert.deepEqual(await (await fetch(`${base}/api/trial-availability/`)).json(), { available: false });
  } finally {
    await db.query('GRANT EXECUTE ON FUNCTION public.aigas_start_self_service_trial(uuid) TO aigas_runtime');
  }

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/products/', '/products/firewall/', '/request-access/?product=firewall', '/auth/sign-up/?trial=48h', '/app/trial/', '/status/']) {
      const response = await page.goto(closed + path, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), path.startsWith('/app/') ? 503 : 200, path);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${width}px: ${path}`);
      if (path.startsWith('/products/')) {
        assert.ok(await page.locator('[data-release-stage="demo"]').first().isVisible(), path);
        assert.ok(await page.getByRole('link', { name: 'استفسر عن نطاق التقييم', exact: true }).first().isVisible(), path);
      } else if (path.startsWith('/request-access/')) {
        assert.ok(await page.getByRole('link', { name: 'جهّز طلب التواصل' }).isVisible(), path);
      } else if (path === '/status/') {
        assert.ok(await page.locator('[data-access-status="unavailable"]').isVisible(), path);
        assert.ok(await page.getByRole('link', { name: 'إعادة الفحص' }).isVisible(), path);
      } else {
        assert.ok(await page.locator('[data-access-status]').first().isVisible(), path);
      }
    }
  }
  await page.goto(`${closed}/request-access/?product=firewall`);
  const access = page.locator('main');
  assert.ok(await access.getByRole('heading', { name: 'طلب تجربة مؤسسية' }).isVisible());
  assert.equal(await access.getByRole('link', { name: 'تابع إلى تجربة 48 ساعة' }).count(), 0);
  await access.getByRole('link', { name: 'جهّز طلب التواصل' }).click();
  await page.waitForFunction(() =>
    /طلب مراجعة للتشغيل المؤسسي لمنتج Firewall/.test(document.querySelector('#contact-draft')?.value ?? ''));
  await page.goto(`${closed}/auth/sign-up/?trial=48h`);
  assert.match(await page.locator('.auth-unavailable').textContent(), /التسجيل مغلق/);
  assert.match(page.url(), /\/auth\/sign-up/);
  assert.equal((await fetch(`${closed}/app/trial/`)).status, 503);
  assert.equal((await fetch(`${closed}/auth/api/get-session/`)).status, 503);
  const missing = await startApp({ enabled: true, configured: false, cert });
  await page.goto(`${missing}/auth/sign-up/`);
  assert.match(await page.locator('.auth-unavailable').textContent(), /خدمة الحسابات غير مهيأة/);
  await page.goto(`${missing}/auth/accept-invitation/`);
  assert.match(await page.locator('.accept-unavailable').textContent(), /خدمة الحسابات غير مهيأة/);
  assert.equal((await (await fetch(`${missing}/auth/api/get-session/`)).json()).code, 'AUTH_SETUP_REQUIRED');
  const newInstance = await startApp({ enabled: true, configured: true, cert, key });
  upstreamOrigin = newInstance;
  const googleContext = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  const googlePage = await googleContext.newPage();
  // The retired complaint simulation is gone; every one of its URLs is a
  // permanent redirect and never a second session-gated lab.
  for (const slug of ['firewall', 'human-gate', 'risk-engine', 'ledger', 'secure-chat']) {
    const retired = await googleContext.request.get(`${newInstance}/products/${slug}/complaint/`, { maxRedirects: 0 });
    assert.equal(retired.status(), 301, slug);
    assert.equal(new URL(retired.headers().location, newInstance).pathname, `/products/${slug}/`);
  }
  // /app/lab/* itself serves public product content to an anonymous visitor.
  const publicLab = await googleContext.request.get(newInstance + '/app/lab/firewall/', { maxRedirects: 0 });
  assert.equal(publicLab.status(), 200);
  assert.match(publicLab.headers()['cache-control'], /max-age=0|no-store/);
  const labPaths = ['/app/lab/', ...['firewall', 'human-gate', 'risk-engine', 'ledger', 'secure-chat']
    .map(slug => `/app/lab/${slug}/`)];

  const images = process.env.AUTH_EVIDENCE_DIR;
  if (images) await mkdir(images, { recursive: true });
  const screenshot = name => images && googlePage.screenshot({ path: join(images, `${name}.png`), fullPage: true });
  const audit = async name => {
    const result = await new AxeBuilder({ page: googlePage }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    assert.deepEqual(result.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), [], name);
    console.log('PASS axe', name);
  };
  let cancelGoogle = true;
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
  const startRoute = newInstance + '/auth/google/start/';
  await googlePage.route(startRoute, route => route.abort('internetdisconnected'));
  await googleButton.click();
  await googlePage.getByRole('status').filter({ hasText: /تحقق من الشبكة/ }).waitFor();
  await screenshot('google-network-error');
  await googlePage.unroute(startRoute);
  await googleButton.click();
  await googlePage.getByRole('status').filter({ hasText: /أُلغيت المتابعة/ }).waitFor();
  await screenshot('google-cancelled');
  cancelGoogle = false;
  const exchanged = googlePage.waitForResponse(response => new URL(response.url()).pathname === '/auth/google/callback/');
  await googleButton.click();
  const returned = await exchanged;
  assert.equal(returned.status(), 303);
  assert.match(await returned.headerValue('cache-control'), /no-store/);
  assert.equal(await returned.headerValue('referrer-policy'), 'no-referrer');
  assert.equal(await returned.headerValue('location'), '/app/trial/?product=ledger');
  await googlePage.waitForURL(/\/app\/trial\/workspace\/\?product=ledger/);
  await googlePage.locator('[data-consent-card]').waitFor();
  assert.equal((await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_workspaces WHERE owner_user_id=$1', [googleId])).rows[0].n, 0);
  await screenshot('trial-before-activation');
  const googleToken = jwts.get(googleId);
  await googlePage.locator('[data-consent-check]').check();
  await googlePage.locator('[data-consent-accept]').click();
  await googlePage.locator('[data-trial-status]').filter({ hasText: /مساحة التجربة جاهزة/ }).waitFor();
  const trialWindow = async () => (await db.query(
    'SELECT started_at, expires_at FROM public.aigas_trial_workspaces WHERE owner_user_id=$1', [googleId],
  )).rows[0];
  const activatedWindow = await trialWindow();
  assert.ok(activatedWindow);
  for (const slug of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    const navTrigger = googlePage.locator('[data-nav-open]');
    if (await navTrigger.isVisible()) await navTrigger.click();
    await googlePage.locator(`[data-lab-product="${slug}"]`).click();
    await googlePage.locator(`#${slug}`).waitFor();
  }
  await screenshot('trial-active');
  const menu = googlePage.locator('[data-workspace-account]');
  await menu.locator('summary').focus();
  await googlePage.keyboard.press('Enter');
  await menu.locator('[data-account-trial]').filter({ hasText: /متبقي/ }).waitFor();
  assert.equal(await menu.locator('[data-account-email]').textContent(), googleEmail);
  await googlePage.emulateMedia({ reducedMotion: 'reduce' });
  await audit('Account menu');
  await googlePage.emulateMedia({ reducedMotion: 'no-preference' });
  await screenshot('account-menu');
  const workspaceLink = menu.locator('[data-account-workspace]');
  assert.equal(await workspaceLink.evaluate(element => element.hidden), false);
  assert.ok((await workspaceLink.getAttribute('href'))?.startsWith('/app/lab/kernel/'));
  const profileHref = await menu.locator('a[href="/app/profile/"]').first().getAttribute('href');
  await menu.evaluate(el => { el.open = false; });
  assert.equal(await menu.evaluate(el => el.open), false);
  const profile = await googleContext.newPage();
  const profileResponse = await profile.goto(new URL(profileHref, newInstance).href);
  assert.ok(profileResponse.ok());
  assert.match(await profileResponse.headerValue('cache-control'), /private.*no-store/);
  assert.equal(await profileResponse.headerValue('referrer-policy'), 'no-referrer');
  const profileEmail = profile.locator('[data-profile-email]');
  await profileEmail.filter({ hasText: googleEmail }).waitFor();
  assert.equal((await profileResponse.text()).includes(googleEmail), false);
  for (const path of labPaths) {
    const admitted = await googleContext.request.get(newInstance + path, { maxRedirects: 0 });
    assert.equal(admitted.status(), 200, path);
    assert.equal(admitted.headers()['x-brightai-lab-session'], 'verified');
    assert.match(admitted.headers()['cache-control'], /private.*no-store/);
    assert.doesNotMatch(await admitted.text(), /googletagmanager\.com\/gtag\/js/);
  }
  const profilePath = '/app/profile/';
  await googlePage.setViewportSize({ width: 1440, height: 900 });
  await googlePage.goto(newInstance + '/app/lab/kernel/');
  await menu.locator('summary').waitFor({ state: 'visible' });
  await menu.locator('summary').click();
  await menu.locator('[data-account-trial]').filter({ hasText: /متبقي/ }).waitFor();
  assert.equal(await menu.locator('[data-account-email]').textContent(), '');
  await menu.getByRole('link', { name: 'الملف الشخصي' }).click();
  await googlePage.waitForURL(newInstance + profilePath);
  await googlePage.locator('[data-profile-email]').filter({ hasText: googleEmail }).waitFor();
  await audit('Account profile');
  await screenshot('account-profile');

  const signOutUrl = newInstance + '/auth/api/sign-out/';
  await googlePage.route(signOutUrl, route => route.fulfill({ status: 200, json: {} }), { times: 1 });
  const signOutDialog = googlePage.getByRole('dialog', { name: 'تسجيل الخروج' });
  const confirmSignOut = signOutDialog.getByRole('button', { name: 'تأكيد تسجيل الخروج' });
  await googlePage.locator('[data-profile] [data-request-sign-out]').click();
  await signOutDialog.getByRole('button', { name: 'إلغاء' }).click();
  assert.equal(await signOutDialog.isVisible(), false);
  assert.ok(await googlePage.locator('[data-profile] [data-request-sign-out]').evaluate(button => button === document.activeElement));
  await menu.locator('summary').click();
  const signOut = menu.getByRole('button', { name: 'تسجيل الخروج' });
  await signOut.click();
  await googlePage.keyboard.press('Escape');
  assert.equal(await signOutDialog.isVisible(), false);
  assert.ok(await signOut.evaluate(button => button === document.activeElement));
  await signOut.click();
  await confirmSignOut.click();
  await signOutDialog.getByRole('status').filter({ hasText: /تعذر تأكيد تسجيل الخروج/ }).waitFor();
  assert.equal(googlePage.url(), newInstance + profilePath);
  assert.ok(await confirmSignOut.isEnabled());
  assert.ok(await googlePage.locator('[data-profile-details]').isVisible());
  await screenshot('sign-out-unconfirmed');
  let releaseSignOut;
  const signOutPending = new Promise(resolve => { releaseSignOut = resolve; });
  await googlePage.route(signOutUrl, async route => {
    await signOutPending;
    await route.continue();
  }, { times: 1 });
  try {
    await confirmSignOut.click();
    await signOutDialog.getByRole('status').filter({ hasText: /جارٍ إنهاء الجلسة/ }).waitFor({ timeout: 5000 });
    assert.ok(await confirmSignOut.isDisabled());
    if (images) await googlePage.screenshot({ path: join(images, 'sign-out-pending.png') });
  } finally {
    releaseSignOut();
  }
  await googlePage.waitForURL(newInstance + '/products/#lab');
  assert.equal((await googleContext.cookies()).some(item => item.name === browserCookie), false);
  await profile.locator('[data-profile-status]').filter({ hasText: 'انتهت الجلسة.' }).waitFor();
  assert.equal(await profileEmail.textContent(), '');
  await profile.reload();
  const profileLogin = profile.locator('[data-profile-login]');
  await profileLogin.waitFor();
  assert.equal(new URL(await profileLogin.getAttribute('href'), newInstance).searchParams.get('returnTo'), '/app/profile/');
  await profile.close();
  await screenshot('signed-out');
  // A second already-running app instance must independently refuse the stale JWT.
  assert.equal((await fetch(base + '/app/api/trial/', { headers: { Authorization: `Bearer ${googleToken}` } })).status, 401);
  const coldInstance = await startApp({ enabled: true, configured: true, cert });
  assert.equal((await fetch(coldInstance + '/app/api/trial/', { headers: { Authorization: `Bearer ${googleToken}` } })).status, 401);
  // The retired lab-session gate no longer intercepts anonymous visits, so the
  // deep link lives in the public lab surface: its sign-in link carries the
  // exact returnTo the member came from.
  await googlePage.goto(newInstance + '/app/lab/firewall/');
  const labSignIn = googlePage.locator('a[href^="/auth/sign-in/"]').first();
  await labSignIn.waitFor();
  assert.equal(new URL(await labSignIn.getAttribute('href'), newInstance).searchParams.get('returnTo'), '/app/lab/firewall/');
  assert.equal(await googlePage.locator('#governance-lab').count(), 0);
  assert.equal(await googlePage.locator('[data-trial-status]').count(), 0);
  await googlePage.goto(newInstance + '/app/trial/');
  await googlePage.locator('[data-trial-status]').filter({ hasText: /مساحة التجربة جاهزة/ }).waitFor();
  assert.deepEqual(await trialWindow(), activatedWindow);
  const flags = (await db.query(`SELECT
    (SELECT count(*) FROM neon_auth."user" WHERE id=$1)::int AS users,
    count(*)::int AS trials, bool_and(expires_at-started_at=interval '48 hours') AS duration
    FROM public.aigas_trial_workspaces WHERE owner_user_id=$1`, [googleId])).rows[0];
  assert.deepEqual(flags, { users: 1, trials: 1, duration: true });
  await googlePage.emulateMedia({ reducedMotion: 'reduce' });
  await menu.locator('summary').click();
  await menu.getByRole('button', { name: 'تسجيل الخروج' }).click();
  await confirmSignOut.click();
  await googlePage.waitForURL(newInstance + '/products/#lab');
  assert.equal((await googleContext.cookies()).some(item => item.name === browserCookie), false);
  await googleContext.close();
  console.log('PASS synthetic Google exchange, product return, one 48h trial, account Escape, sign-out and replica revocation');
  process.stdout.write('PASS: registration and authentication, invitation, product selection, trial loading and retry, activation and expiry, closed portal, public inquiry, accessibility tree and responsive layouts\n');
} finally {
  firstSignup.resolve();
  await browser?.close();
  for (const proc of appProcesses) proc.kill();
  await new Promise(resolve => upstream ? upstream.close(resolve) : resolve());
  await db.end();
  await rm(directory, { recursive: true, force: true });
}
