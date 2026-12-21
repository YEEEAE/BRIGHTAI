// Authenticated HTTP end-to-end for the 48-hour trial contract.
//
// This exercises the real server entry (dist/server/entry.mjs) over HTTP with a
// signed EdDSA bearer token, a disposable PostgreSQL 18 database and a loopback
// JWKS fixture. It covers the enterprise trial cycle exposed by
// /app/api/kernel/trials and /app/api/operator/trials, the self-service synthetic
// trial on /app/api/trial, metering atomicity on the approved quota, the expiry
// boundary through an isolated clock fixture, and the availability endpoint.
//
// Explicitly local: no external provider, no mail, no payment, no deployment.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('KERNEL_TRIAL_HTTP_TEST_DATABASE_URL');
const RELEASE = await (async () => {
  // Readiness requires the claimed release to match the built artifact. Use the
  // artifact commit so this test is not blocked by a version mismatch, and fall
  // back to a synthetic 40-hex value only when no artifact exists.
  try {
    const artifact = JSON.parse(await readFile(new URL('../dist/server/version.json', import.meta.url), 'utf8'));
    if (/^[0-9a-f]{40}$/.test(artifact.commit ?? '')) return artifact.commit;
  } catch { /* Fall through to the synthetic value. */ }
  return 'b'.repeat(40);
})();
const DIRECTORY = await mkdtemp(join(tmpdir(), 'brightai-trial-http-'));
const owner = url ? new pg.Pool({ connectionString: url, max: 6 }) : null;
// Server and in-process metering use the least-privilege login, exactly like
// production: aigas_app_login (LOGIN) -> SET ROLE aigas_runtime (NOBYPASSRLS).
const appUrl = url ? new URL(url) : null;
if (appUrl) appUrl.username = 'aigas_app_login';
const servers = [];

const freePort = async () => {
  const server = createTcpServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
};

async function startServer(env) {
  const child = spawn(process.execPath, ['scripts/server.mjs'], {
    env: { PATH: process.env.PATH, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  servers.push(child);
  const started = Promise.withResolvers();
  child.once('exit', code => started.reject(new Error(`server exited (${code})`)));
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    const match = /BRIGHTAI listening on 127\.0\.0\.1:(\d+)/.exec(chunk);
    if (match) started.resolve();
  });
  await started.promise;
}

const ids = {
  owner: randomUUID(), admin: randomUUID(), member: randomUUID(),
  outsider: randomUUID(), operator: randomUUID(),
};
let base;
let jwks;
const keys = await generateKeyPair('EdDSA');
const mintJwt = async (userId, issuer) => new SignJWT({})
  .setProtectedHeader({ alg: 'EdDSA', kid: 'trial-http' })
  .setIssuer(issuer).setAudience(issuer).setSubject(userId)
  .setIssuedAt().setExpirationTime('10m').sign(keys.privateKey);
const tokens = new Map();

const call = async (path, { as = 'owner', method = 'GET', body } = {}) => {
  const [pathname, query] = path.split('?');
  const safePath = `${pathname.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
  const headers = { Authorization: `Bearer ${tokens.get(as)}` };
  if (body !== undefined) headers.Origin = base, headers['Content-Type'] = 'application/json';
  const response = await fetch(base + safePath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  return { status: response.status, body: parsed, headers: response.headers };
};
const ok = async (path, options) => {
  const response = await call(path, options);
  assert.ok(response.status < 400, `${options?.method ?? 'GET'} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
  return response.body;
};
const refused = async (path, status, code, options) => {
  const response = await call(path, options);
  assert.equal(response.status, status, `${options?.method ?? 'GET'} ${path}: ${JSON.stringify(response.body)}`);
  if (code) assert.equal(response.body.code, code, `${path}: ${JSON.stringify(response.body)}`);
  return response.body;
};

// Move the recorded 48-hour window into the past without waiting. Trigger
// guards make the window immutable for the runtime role on purpose; only this
// isolated fixture disables them briefly and always re-enables them.
async function shiftWindow(trialId, hoursAgo) {
  await owner.query('ALTER TABLE aigas_trial_requests DISABLE TRIGGER aigas_trial_transition_guard');
  await owner.query('ALTER TABLE aigas_trial_requests DISABLE TRIGGER aigas_trial_readiness_guard');
  await owner.query('ALTER TABLE aigas_trial_entitlements DISABLE TRIGGER aigas_trial_entitlement_guard');
  try {
    const { rows: [row] } = await owner.query(
      `WITH t AS (SELECT clock_timestamp() AS now)
       UPDATE aigas_trial_requests r
       SET activated_at = t.now - ($2 || ' hours')::interval,
           expires_at = t.now - ($2 || ' hours')::interval + interval '48 hours'
       FROM t WHERE r.id=$1 RETURNING r.activated_at,r.expires_at`, [trialId, String(hoursAgo)]);
    await owner.query(
      `UPDATE aigas_trial_entitlements e
       SET starts_at=r.activated_at, ends_at=r.expires_at
       FROM aigas_trial_requests r
       WHERE e.trial_id=$1 AND r.id=$1`, [trialId]);
    return row;
  } finally {
    await owner.query('ALTER TABLE aigas_trial_requests ENABLE TRIGGER aigas_trial_transition_guard');
    await owner.query('ALTER TABLE aigas_trial_requests ENABLE TRIGGER aigas_trial_readiness_guard');
    await owner.query('ALTER TABLE aigas_trial_entitlements ENABLE TRIGGER aigas_trial_entitlement_guard');
  }
}

const eventCount = async (tenant, as = 'owner') => (await ok(`/app/api/kernel/trials?workspace=${tenant}`, { as })).lifecycle.events.length;

async function main() {
try {
  // The readiness catalog checks the managed Auth roles even on a standalone
  // fixture cluster. Mirror the local fixture roles before applying migrations.
  await owner.query(`DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neondb_owner') THEN
        CREATE ROLE neondb_owner LOGIN NOSUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser') THEN
        CREATE ROLE neon_superuser NOLOGIN NOSUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_auth') THEN
        CREATE ROLE neon_auth LOGIN NOSUPERUSER NOINHERIT;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        CREATE ROLE authenticated NOLOGIN NOSUPERUSER INHERIT;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
        CREATE ROLE anonymous NOLOGIN NOSUPERUSER INHERIT;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN
        CREATE ROLE authenticator LOGIN NOSUPERUSER NOINHERIT;
      END IF;
    END $$;
    GRANT neon_superuser, authenticated, anonymous, neon_auth TO neondb_owner;
    GRANT authenticated, anonymous TO authenticator;`);
  await installSchema(owner);
  for (const [key, id] of Object.entries(ids)) {
    await owner.query('INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified") VALUES($1,$2,$3,false,true)',
      [id, `Synthetic ${key}`, `${key}@example.test`]);
  }
  await owner.query("INSERT INTO aigas_trial_operators(user_id,status,approval_reference) VALUES($1,'ACTIVE','LOCAL_SYNTHETIC_OPERATOR')", [ids.operator]);

  // Loopback JWKS fixture on HTTPS: the server verifies the same EdDSA key it
  // would receive from the identity provider.
  const key = join(DIRECTORY, 'tls.key');
  const cert = join(DIRECTORY, 'tls.crt');
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1', '-keyout', key, '-out', cert,
    '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  jwks = { keys: [{ ...await exportJWK(keys.publicKey), kid: 'trial-http', alg: 'EdDSA' }] };
  const jwksPort = await freePort();
  const issuer = `https://127.0.0.1:${jwksPort}`;
  const jwksServer = createHttpsServer({ key: await readFile(key), cert: await readFile(cert) }, (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(jwks));
  }).listen(jwksPort, '127.0.0.1');
  servers.push(jwksServer);
  for (const id of Object.values(ids)) tokens.set(Object.keys(ids).find(key => ids[key] === id), await mintJwt(id, issuer));

  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  await startServer({
    NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), AIGAS_APP_ENABLED: 'true',
    DATABASE_URL: appUrl.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime', AIGAS_REQUIRE_RLS: 'true',
    AIGAS_ENVIRONMENT: 'local', AIGAS_RELEASE_SHA: RELEASE,
    NEON_AUTH_BASE_URL: issuer, NEON_AUTH_JWKS_URL: `${issuer}/jwks`, NODE_EXTRA_CA_CERTS: cert,
  });
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await fetch(`${base}/healthz`).catch(() => null))?.status === 200) break;
    await delay(50);
  }

  // The two public invitation targets answer their own contract. A static
  // origin answers 404 for both; an SSR origin with the portal closed answers
  // 503 for /app/trial/. Both are regressions this test must catch.
  // The legacy private redirect and the anonymous lab have different cache contracts.
  for (const slug of ['', 'firewall']) {
    const entry = '/app/lab/' + (slug ? slug + '/' : '');
    const redirect = await fetch(base + '/app/trial/' + (slug ? '?product=' + slug : ''), { redirect: 'manual' });
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('cache-control'), 'private, no-store, max-age=0');
    assert.match(redirect.headers.get('x-robots-tag') ?? '', /noindex/);
    assert.equal(new URL(redirect.headers.get('location'), base).href, base + entry);
    const page = await fetch(base + entry, { redirect: 'manual' });
    assert.equal(page.status, 302);
    assert.equal(page.headers.get('location'), '/auth/sign-in/?returnTo=' + encodeURIComponent(entry));
    assert.match(page.headers.get('cache-control'), /no-store/);
    assert.match(page.headers.get('x-robots-tag'), /noindex/);
    assert.equal(await page.text(), '');
  }

  const signUp = await fetch(`${base}/auth/sign-up/?trial=48h`);
  assert.equal(signUp.status, 200, 'Sign-up page must render');
  assert.equal(signUp.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.match(signUp.headers.get('x-robots-tag') ?? '', /noindex/);
  const signUpHtml = await signUp.text();
  assert.ok(signUpHtml.includes('data-auth-form'), 'Sign-up form contract');
  assert.ok(!signUpHtml.includes('التسجيل غير متاح الآن'), 'Auth configuration must be read, not missing');
  assert.ok(signUpHtml.includes('data-workspace-path="/app/lab/"'), 'Trial destination preserved');

  // A missing bearer token is refused before any tenant read.
  assert.equal((await fetch(`${base}/app/api/kernel/trials/`)).status, 401);

  // Authenticated workspace creation is the first real step of the journey.
  const workspaceResponse = await ok('/app/api/kernel', { as: 'owner', method: 'POST', body: { name: 'Synthetic Trial Enterprise' } });
  const workspace = workspaceResponse.tenantId;
  assert.equal(typeof workspace, 'string', `workspace response: ${JSON.stringify(workspaceResponse).slice(0, 400)}`);
  assert.match(workspace, /^[0-9a-f-]{36}$/);
  await owner.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'ADMIN'),($1,$3,'MEMBER')", [workspace, ids.admin, ids.member]);
  const outsiderWorkspace = (await ok('/app/api/kernel', { as: 'outsider', method: 'POST', body: { name: 'Synthetic Trial Outsider' } })).tenantId;

  // Status before any request: configured, no trial, activation closed.
  const initial = await ok(`/app/api/kernel/trials?workspace=${workspace}`);
  assert.equal(initial.configured, true);
  assert.equal(initial.lifecycle.state, 'NONE');
  assert.equal(initial.activationClosed, true);

  // Creation happens once. A second request is refused, and no second row exists.
  const goal = 'Synthetic evaluation of policy and evidence flow';
  const created = await ok(`/app/api/kernel/trials?workspace=${workspace}`, {
    method: 'POST', body: { products: ['firewall', 'ledger'], deploymentMode: 'SAAS', businessGoal: goal },
  });
  assert.equal(created.state, 'REQUESTED');
  const trialId = created.trialId;
  const duplicate = await refused(`/app/api/kernel/trials?workspace=${workspace}`, 409, 'TRIAL_ALREADY_OPEN', {
    method: 'POST', body: { products: ['firewall'], deploymentMode: 'SAAS', businessGoal: goal },
  });
  assert.match(duplicate.message, /تجربة مفتوحة/);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM aigas_trial_requests WHERE tenant_id=$1', [workspace])).rows[0].n, 1);
  // A member cannot request a trial; only an owner/admin manager may.
  await refused(`/app/api/kernel/trials?workspace=${workspace}`, 403, 'FORBIDDEN', {
    as: 'member', method: 'POST', body: { products: ['firewall'], deploymentMode: 'SAAS', businessGoal: goal },
  });

  assert.equal(await eventCount(workspace), 1);
  const submitted = await ok(`/app/api/kernel/trials/${trialId}/submit?workspace=${workspace}`, { method: 'POST', body: {} });
  assert.equal(submitted.state, 'ELIGIBILITY_REVIEW');
  await refused(`/app/api/kernel/trials/${trialId}/submit?workspace=${workspace}`, 409, null, { method: 'POST', body: {} });
  assert.equal(await eventCount(workspace), 2);

  // The operator channel is a separate identity, provisioned as a row, never a claim.
  await refused('/app/api/operator/trials', 403, 'OPERATOR_REQUIRED', { as: 'owner' });
  const operatorList = await ok('/app/api/operator/trials', { as: 'operator' });
  assert.equal(operatorList.operator, true);
  assert.equal(operatorList.activation, 'READY_CHECK_REQUIRED');
  assert.ok(operatorList.trials.some(trial => trial.trialId === trialId && trial.state === 'ELIGIBILITY_REVIEW'));

  const approved = await ok(`/app/api/operator/trials/${trialId}/decide`, {
    as: 'operator', method: 'POST', body: { decision: 'APPROVE' },
  });
  assert.equal(approved.state, 'APPROVED');
  // Approval is not activation and not access.
  const approvedView = await ok(`/app/api/kernel/trials?workspace=${workspace}`);
  assert.equal(approvedView.lifecycle.state, 'APPROVED');
  const approvedDashboard = await ok(`/app/api/kernel?workspace=${workspace}`);
  assert.equal(approvedDashboard.products.find(product => product.slug === 'firewall').enabled, false);

  // Activation is refused until acknowledgement, readiness and approved quota exist.
  await refused(`/app/api/operator/trials/${trialId}/activate`, 400, 'CUSTOMER_ACKNOWLEDGEMENT_REQUIRED', {
    as: 'operator', method: 'POST', body: {},
  });
  await refused(`/app/api/operator/trials/${trialId}/activate`, 409, 'ACTIVATION_READINESS_REQUIRED', {
    as: 'operator', method: 'POST', body: { customerAcknowledged: true },
  });
  for (const slug of ['firewall', 'ledger']) {
    await owner.query(`INSERT INTO aigas_release_readiness
      (environment,release_sha,product_slug,status,verified_at,verified_by,evidence_reference,expires_at)
      VALUES('local',$1,$2,'PASS',now(),$3,'LOCAL_SYNTHETIC_READINESS',now()+interval '1 hour')`, [RELEASE, slug, ids.operator]);
  }
  await refused(`/app/api/operator/trials/${trialId}/activate`, 409, 'ACTIVATION_QUOTA_REQUIRED', {
    as: 'operator', method: 'POST', body: { customerAcknowledged: true },
  });
  // The approved quota is a recorded decision with a reference, not an invented number.
  for (const [slug, limit] of [['firewall', 5], ['ledger', 3]]) {
    await owner.query(`INSERT INTO aigas_trial_quota_limits
      (product_slug,limit_units,approval_reference,approved_by,effective_from)
      VALUES($1,$2,'LOCAL_SYNTHETIC_QUOTA',$3,now()-interval '1 minute')`, [slug, limit, ids.operator]);
  }

  const activated = await ok(`/app/api/operator/trials/${trialId}/activate`, {
    as: 'operator', method: 'POST', body: { customerAcknowledged: true },
  });
  assert.equal(activated.state, 'ACTIVATED');
  assert.equal(activated.durationSeconds, 172800);
  assert.equal(new Date(activated.expiresAt) - new Date(activated.activatedAt), 172_800_000);
  assert.equal(activated.environment, 'local');
  assert.equal(activated.releaseSha, RELEASE);
  assert.deepEqual(activated.products, ['firewall', 'ledger']);
  // The recorded window and the per-product entitlement are the same row-owned window.
  const recorded = (await owner.query(`SELECT (r.expires_at = r.activated_at + interval '48 hours') AS exact_window,
    e.product_slug,e.status,(e.starts_at = r.activated_at AND e.ends_at = r.expires_at) AS window_matches
    FROM aigas_trial_requests r JOIN aigas_trial_entitlements e ON e.trial_id=r.id
    WHERE r.id=$1 ORDER BY e.product_slug`, [trialId])).rows;
  assert.ok(recorded.every(row => row.exact_window === true && row.window_matches === true && row.status === 'ACTIVE'));
  assert.deepEqual(recorded.map(row => row.product_slug), ['firewall', 'ledger']);

  const activeView = await ok(`/app/api/kernel/trials?workspace=${workspace}`);
  assert.equal(activeView.lifecycle.state, 'ACTIVATED');
  assert.equal(activeView.lifecycle.durationSeconds, 172800);
  assert.equal(activeView.lifecycle.dataMode, 'SYNTHETIC');
  // No price, invoice, renewal or automatic conversion is created by activation.
  assert.deepEqual(activeView.lifecycle.commercial, {
    automaticConversion: false, automaticCharge: false, automaticRenewal: false,
    checkoutAvailable: false, billingEnabled: false, paymentMethodStored: false,
  });
  assert.equal(activeView.lifecycle.policy.conversion.price, null);
  assert.equal(activeView.lifecycle.policy.conversion.automatic, false);

  // An activated trial is a separate access source. Enabling the product row is
  // an explicit owner decision that reads the trial; it creates no subscription.
  const beforeEnable = await ok(`/app/api/kernel?workspace=${workspace}`);
  const firewallRow = beforeEnable.products.find(product => product.slug === 'firewall');
  assert.equal(firewallRow?.trial, 'ACTIVE', `product: ${JSON.stringify(firewallRow).slice(0, 400)}`);
  const enabled = await ok(`/app/api/kernel/products?workspace=${workspace}`, {
    as: 'owner', method: 'PATCH', body: { slug: 'firewall', status: 'ENABLED', version: firewallRow.version },
  });
  assert.equal(enabled.status, 'ENABLED');
  assert.equal(enabled.accessSource, 'TRIAL_48H');
  assert.equal(enabled.administrativeState, 'NOT_APPROVED');
  assert.equal(enabled.trialState, 'ACTIVE');

  const enabledDashboard = await ok(`/app/api/kernel?workspace=${workspace}`);
  const enabledFirewall = enabledDashboard.products.find(product => product.slug === 'firewall');
  assert.equal(enabledFirewall.enabled, true);
  assert.equal(enabledFirewall.accessSource, 'TRIAL_48H');
  assert.equal(enabledFirewall.commercial.automaticCharge, false);
  assert.equal(enabledFirewall.commercial.automaticConversion, false);
  assert.equal(enabledDashboard.products.find(product => product.slug === 'ledger').enabled, false);
  // The product route is actually open while the entitlement is active.
  await ok(`/app/api/firewall/rules?workspace=${workspace}`);

  // Metering is atomic and idempotent on the approved quota. There is no public
  // metering route by design, so this runs the same server module the product
  // routes call, against the same database and the same authenticated identity.
  process.env.DATABASE_URL = appUrl.href;
  process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
  process.env.AIGAS_REQUIRE_RLS = 'true';
  const { consumeTrialQuota } = await import('../src/server/kernel/trial-service.mjs');
  const consume = (product, units, key) => consumeTrialQuota({ userId: ids.owner }, workspace, {
    trialId, product, units, idempotencyKey: key,
  });
  const firstConsume = await consume('firewall', 2, 'trial-http-key-0001');
  assert.deepEqual({ allowed: firstConsume.allowed, used: firstConsume.used, limit: firstConsume.limitUnits, remaining: firstConsume.remaining },
    { allowed: true, used: 2, limit: 5, remaining: 3 });
  const replay = await consume('firewall', 2, 'trial-http-key-0001');
  assert.deepEqual([replay.allowed, replay.used], [true, 2]);
  assert.equal((await consume('firewall', 3, 'trial-http-key-0002')).used, 5);
  assert.equal((await consume('firewall', 1, 'trial-http-key-0003')).reason, 'QUOTA_EXCEEDED');
  // A product without an approved profile is denied, never treated as unlimited.
  assert.equal((await consume('human-gate', 1, 'trial-http-key-0004')).reason, 'QUOTA_NOT_APPROVED');
  // Concurrent consumption of the last two units: exactly one may commit.
  const race = await Promise.allSettled([consume('ledger', 2, 'trial-http-race-0001'), consume('ledger', 2, 'trial-http-race-0002')]);
  const raceResults = race.map(result => result.status === 'fulfilled' ? result.value : result.reason);
  assert.equal(raceResults.filter(row => row.allowed === true).length, 1);
  assert.equal(raceResults.filter(row => row.allowed === false && row.reason === 'QUOTA_EXCEEDED').length, 1);
  assert.equal(Number((await owner.query("SELECT units FROM aigas_trial_quota_usage WHERE trial_id=$1 AND product_slug='ledger'", [trialId])).rows[0].units), 2);

  // Self-service synthetic trial is a different product surface and must never
  // stand in for the enterprise trial or touch its rows.
  const beforeSelfService = await ok('/app/api/trial', { as: 'owner' });
  assert.equal(beforeSelfService.status, 'NOT_STARTED');
  assert.equal(beforeSelfService.tenantId, null);
  const selfService = await ok('/app/api/trial', { as: 'owner', method: 'POST', body: { operation: 'start' } });
  assert.notEqual(selfService.tenantId, workspace);
  const selfHome = await ok('/app/api/trial', { as: 'owner' });
  assert.equal(selfHome.tenantId, selfService.tenantId);
  assert.equal(selfHome.status, 'ACTIVE');
  assert.equal(selfHome.activationSource, 'SELF_SERVICE');
  assert.equal(Date.parse(selfHome.expiresAt) - Date.parse(selfHome.startedAt), 172_800_000);
  assert.equal(selfHome.products.length, 5);
  // 100 units per product is the approved self-service browse grant in 0040.
  assert.ok(selfHome.products.every(product => product.status === 'READ_ONLY' && product.remaining === 100));
  await refused(`/app/api/trial?workspace=${workspace}`, 403, 'TRIAL_WORKSPACE_UNAVAILABLE', { as: 'owner' });
  // The enterprise trial is unchanged by the synthetic self-service trial.
  assert.equal((await ok(`/app/api/kernel/trials?workspace=${workspace}`)).lifecycle.state, 'ACTIVATED');

  // Clock fixture: move the recorded window to the past, then read the real
  // expiry derivation from the server (no artificial wait).
  const beforeExpiry = await eventCount(workspace);
  const shifted = await shiftWindow(trialId, 49);
  const expiredView = await ok(`/app/api/kernel/trials?workspace=${workspace}`);
  assert.equal(expiredView.lifecycle.state, 'EXPIRED');
  assert.equal(expiredView.lifecycle.recordedState, 'ACTIVATED');
  assert.equal(expiredView.lifecycle.expiresAt, shifted.expires_at.toISOString());
  const expiredDashboard = await ok(`/app/api/kernel?workspace=${workspace}`);
  const expiredFirewall = expiredDashboard.products.find(product => product.slug === 'firewall');
  assert.equal(expiredFirewall.enabled, false);
  assert.equal(expiredFirewall.state, 'EXPIRED');
  assert.equal(expiredFirewall.accessReason, 'TRIAL_WINDOW_ENDED');
  // The product can no longer be opened, and it was never converted to a paid source.
  const blockedProduct = await refused(`/app/api/firewall/rules?workspace=${workspace}`, 403, 'PRODUCT_NOT_ENABLED');
  assert.match(blockedProduct.message, /انتهت صلاحية/);
  assert.equal((await consume('firewall', 1, 'trial-http-key-0005')).reason, 'TRIAL_WINDOW_ENDED');

  // Expiry is a SYSTEM transition with exactly one event and no re-activation.
  const expired = await ok(`/app/api/operator/trials/${trialId}/expire`, { as: 'operator', method: 'POST', body: {} });
  assert.equal(expired.state, 'EXPIRED');
  assert.equal(await eventCount(workspace), beforeExpiry + 1);
  const expiryRow = (await owner.query(`SELECT actor_source FROM aigas_trial_events WHERE trial_id=$1 AND to_state='EXPIRED'`, [trialId])).rows;
  assert.deepEqual(expiryRow.map(row => row.actor_source), ['SYSTEM']);
  assert.equal((await owner.query("SELECT count(*)::int AS n FROM aigas_trial_entitlements WHERE trial_id=$1 AND status='EXPIRED'", [trialId])).rows[0].n, 2);
  await refused(`/app/api/operator/trials/${trialId}/activate`, 409, null, { as: 'operator', method: 'POST', body: { customerAcknowledged: true } });

  // Closing the trial (operator revoke) removes access and keeps one event.
  const beforeClose = await eventCount(workspace);
  const closed = await ok(`/app/api/operator/trials/${trialId}/close`, { as: 'operator', method: 'POST', body: {} });
  assert.equal(closed.state, 'CLOSED');
  assert.equal(await eventCount(workspace), beforeClose + 1);
  assert.equal((await owner.query('SELECT closed_at FROM aigas_trial_requests WHERE id=$1', [trialId])).rows[0].closed_at != null, true);
  await refused(`/app/api/firewall/rules?workspace=${workspace}`, 403, 'PRODUCT_NOT_ENABLED');
  // The trail is evidence, never deleted.
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM aigas_trial_requests WHERE id=$1', [trialId])).rows[0].n, 1);

  // Tenant cancel is tenant-scoped, needs a reason, and records one CANCELLED event.
  const outsiderTrial = await ok(`/app/api/kernel/trials?workspace=${outsiderWorkspace}`, {
    as: 'outsider', method: 'POST', body: { products: ['human-gate'], deploymentMode: 'SAAS', businessGoal: goal },
  });
  await ok(`/app/api/kernel/trials/${outsiderTrial.trialId}/submit?workspace=${outsiderWorkspace}`, { as: 'outsider', method: 'POST', body: {} });
  const canary = 'synthetic private cancellation reason marker';
  await refused(`/app/api/kernel/trials/${outsiderTrial.trialId}/cancel?workspace=${workspace}`, 404, 'TRIAL_NOT_FOUND', {
    as: 'owner', method: 'POST', body: { reason: canary },
  });
  const outsiderBeforeCancel = await eventCount(outsiderWorkspace, 'outsider');
  const cancelled = await ok(`/app/api/kernel/trials/${outsiderTrial.trialId}/cancel?workspace=${outsiderWorkspace}`, {
    as: 'outsider', method: 'POST', body: { reason: canary },
  });
  assert.equal(cancelled.state, 'CANCELLED');
  assert.equal(await eventCount(outsiderWorkspace, 'outsider'), outsiderBeforeCancel + 1);
  const cancelledView = await ok(`/app/api/kernel/trials?workspace=${outsiderWorkspace}`, { as: 'outsider' });
  assert.equal(cancelledView.lifecycle.events.at(-1).reason, 'CANCELLED_BY_TENANT');
  // The reason text is not projected back to the client.
  assert.ok(!JSON.stringify(cancelledView).includes(canary));
  // Cancelling closes the window for a new request only after the row is no
  // longer open; a fresh request and an operator rejection are both recorded once.
  const second = await ok(`/app/api/kernel/trials?workspace=${outsiderWorkspace}`, {
    as: 'outsider', method: 'POST', body: { products: ['human-gate'], deploymentMode: 'SAAS', businessGoal: goal },
  });
  await ok(`/app/api/kernel/trials/${second.trialId}/submit?workspace=${outsiderWorkspace}`, { as: 'outsider', method: 'POST', body: {} });
  const beforeReject = await eventCount(outsiderWorkspace, 'outsider');
  const rejected = await ok(`/app/api/operator/trials/${second.trialId}/decide`, {
    as: 'operator', method: 'POST', body: { decision: 'REJECT', reason: 'LOCAL_SYNTHETIC_ELIGIBILITY_REJECTION' },
  });
  assert.equal(rejected.state, 'REJECTED');
  assert.equal(await eventCount(outsiderWorkspace, 'outsider'), beforeReject + 1);
  assert.equal((await ok(`/app/api/operator/trials/${second.trialId}/close`, { as: 'operator', method: 'POST', body: {} })).state, 'CLOSED');

  // Availability mirrors the real dependency state, not a hard-coded true.
  assert.deepEqual(await ok('/api/trial-availability'), { available: true });
  await owner.query('REVOKE EXECUTE ON FUNCTION public.aigas_start_self_service_trial(uuid) FROM aigas_runtime');
  try {
    assert.deepEqual(await ok('/api/trial-availability'), { available: false });
  } finally {
    await owner.query('GRANT EXECUTE ON FUNCTION public.aigas_start_self_service_trial(uuid) TO aigas_runtime');
  }
  assert.deepEqual(await ok('/api/trial-availability'), { available: true });

  console.log('PASS trial HTTP E2E: enterprise cycle, quotas, expiry, cancel/reject/close, self-service separation, availability');
} finally {
  for (const server of servers) {
    if (typeof server.close === 'function' && server.listening !== false) await new Promise(resolve => server.close(resolve));
    else if (typeof server.kill === 'function' && server.exitCode === null) { server.kill(); await once(server, 'exit').catch(() => {}); }
  }
  await owner.end().catch(() => {});
  await rm(DIRECTORY, { recursive: true, force: true }).catch(() => {});
}
}

if (!url) console.log('SKIP trial HTTP E2E: set KERNEL_TRIAL_HTTP_TEST_DATABASE_URL to a fresh local PostgreSQL 18 database.');
else await main();
