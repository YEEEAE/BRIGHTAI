// T16 — quota reservation atomicity on PostgreSQL 18. Two workers reserving for
// the same tenant are serialized, so a quota cannot be oversubscribed and a
// duplicate client request id can never become a second provider send.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { grantProduct, installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { reserve } from '../src/server/secure-chat/requests.mjs';
import { database } from '../src/server/kernel/db.mjs';

test('concurrent reservations are atomic per tenant', async t => {
  const connectionString = localDatabaseUrl('CHAT_T16_TEST_DATABASE_URL');
  if (!connectionString) return t.skip('CHAT_T16_TEST_DATABASE_URL is not configured');
  const owner = new pg.Client({ connectionString });
  await owner.connect();
  const saved = Object.fromEntries(['DATABASE_URL', 'AIGAS_DB_RUNTIME_ROLE', 'AIGAS_SC_LIMITS_APPROVAL_REF',
    'AIGAS_SC_USER_REQUESTS_PER_DAY'].map(key => [key, process.env[key]]));
  let poolStarted = false;
  try {
    await installSchema(owner);
    const tenant = randomUUID();
    const identity = { userId: randomUUID() };
    await owner.query('INSERT INTO neon_auth."user"(id) VALUES($1)', [identity.userId]);
    await owner.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'T16 atomic quota fixture')", [tenant]);
    await owner.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER')", [tenant, identity.userId]);
    await grantProduct(owner, tenant, 'secure-chat');
    // Cluster roles are shared across fixtures; create only when absent so a
    // rerun on the same disposable cluster does not fail on a leftover role.
    if (!(await owner.query('SELECT 1 FROM pg_roles WHERE rolname=$1', ['secure_chat_t16_login'])).rowCount) {
      await owner.query('CREATE ROLE secure_chat_t16_login LOGIN NOINHERIT');
    }
    await owner.query('GRANT aigas_runtime TO secure_chat_t16_login');
    const runtimeUrl = new URL(connectionString);
    runtimeUrl.username = 'secure_chat_t16_login';
    runtimeUrl.password = '';
    Object.assign(process.env, {
      DATABASE_URL: runtimeUrl.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime',
      AIGAS_SC_LIMITS_APPROVAL_REF: 'T16-SYNTHETIC-LOCAL', AIGAS_SC_USER_REQUESTS_PER_DAY: '100',
    });
    poolStarted = true;
    const model = { id: 'T16_FIXTURE_MODEL', maxRequestTokens: 1000 };

    // The same client request id submitted by two workers is one reservation.
    const duplicate = randomUUID();
    const same = await Promise.allSettled([reserve(identity, tenant, duplicate, model), reserve(identity, tenant, duplicate, model)]);
    assert.equal(same.filter(item => item.status === 'fulfilled').length, 1);
    const conflict = same.find(item => item.status === 'rejected');
    assert.equal(conflict.reason.code, 'REQUEST_ALREADY_SEEN');

    // With one request already stored and a daily limit of three, four concurrent
    // workers may reserve exactly two more. Nothing above the limit is admitted.
    process.env.AIGAS_SC_USER_REQUESTS_PER_DAY = '3';
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => reserve(identity, tenant, randomUUID(), model)));
    assert.equal(results.filter(item => item.status === 'fulfilled').length, 2);
    for (const item of results.filter(entry => entry.status === 'rejected')) assert.equal(item.reason.code, 'USAGE_LIMIT_REACHED');
    const stored = (await owner.query('SELECT count(*)::int AS n FROM aigas_sc_requests WHERE tenant_id=$1', [tenant])).rows[0].n;
    assert.equal(stored, 3);
  } finally {
    if (poolStarted) await database().end();
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await owner.end();
  }
});
