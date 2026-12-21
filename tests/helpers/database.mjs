import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

export const contractDatabaseFixtures = [
  'KERNEL_AGENT_MEMORY', 'KERNEL_AGENT_OUTBOX', 'API_IDEMPOTENCY', 'AUTH_REVOCATION',
  'KERNEL_ENTITLEMENT', 'REGISTRY', 'REGISTRY_T10', 'LEDGER_ANCHOR',
  'LEDGER_RESTORE_SOURCE', 'LEDGER_RESTORE_TARGET', 'CHAT_T16',
  'TRIAL_ENTITLEMENT', 'TRIAL', 'UNIFIED_TRIAL',
  'KERNEL', 'FIREWALL', 'HUMAN_GATE', 'HUMAN_GATE_GD16', 'HUMAN_GATE_GD17', 'LEDGER', 'RISK_ENGINE',
  'RISK_ENGINE_RESIDUAL', 'KERNEL_IDENTITY', 'KERNEL_INVITATION',
  'KERNEL_TRIAL', 'CHAT', 'EXPLORATION', 'FIREWALL_REVIEW', 'TRIAL_INFERENCE_QUOTA',
  'R127_WORKFLOW', 'R128_BUDGET', 'R128_CONTRACT',
];

export function fixtureKey(name) {
  return name.startsWith('LEDGER_RESTORE_') ? `${name}_DATABASE_URL` : `${name}_TEST_DATABASE_URL`;
}

// Local-only fixtures. Single-DB mode resets user schemas before each DB test;
// the configured database must be the dedicated disposable acceptance database.
const SINGLE_DATABASE_NAME = 'brightai_gd13_acceptance_test';
const MULTI_DATABASE_FIXTURES = new Set([
  'LEDGER_RESTORE_SOURCE_DATABASE_URL',
  'LEDGER_RESTORE_TARGET_DATABASE_URL',
]);
const singleDatabaseMode = () => process.env.AIGAS_TEST_SINGLE_DATABASE === 'true';

export function localDatabaseUrl(name) {
  if (singleDatabaseMode() && MULTI_DATABASE_FIXTURES.has(name)) return undefined;
  const value = singleDatabaseMode() ? process.env.AIGAS_TEST_DATABASE_URL : process.env[name];
  if (!value) {
    if (process.env.AIGAS_REQUIRE_DB_TESTS === 'true') throw new Error(`Required local fixture missing: ${name}`);
    return undefined;
  }
  const url = new URL(value);
  assert(['postgres:', 'postgresql:'].includes(url.protocol));
  assert(['localhost', '127.0.0.1'].includes(url.hostname), 'Disposable localhost DB required');
  assert(!url.search, 'Connection overrides are forbidden in test DSNs');
  if (singleDatabaseMode()) {
    assert.equal(url.hostname, '127.0.0.1', 'Single database mode requires loopback IPv4');
    assert.equal(url.port, '5456', 'Single database mode requires the dedicated local PostgreSQL port');
    assert.equal(url.username, 'bootstrap_admin', 'Single database mode requires the local test administrator');
    assert.equal(url.password, '', 'Keep the local password in PGPASSWORD, not in the DSN');
    assert.equal(url.pathname, `/${SINGLE_DATABASE_NAME}`, 'Refusing a non-fixture database');
  }
  return value;
}

async function resetSingleDatabaseSchemas(db) {
  assert.equal(process.env.AIGAS_TEST_SINGLE_DATABASE_RESET_SCHEMA, 'true',
    'Single database mode requires explicit schema-reset permission');
  const identity = (await db.query(`SELECT current_database() AS database, current_user AS user,
    current_setting('server_version_num') AS version_num,
    (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser`)).rows[0];
  assert.equal(identity.database, SINGLE_DATABASE_NAME, 'Refusing to reset an unapproved database');
  assert.equal(identity.user, 'bootstrap_admin', 'Schema reset requires the dedicated local administrator');
  assert.equal(identity.version_num.slice(0, 2), '18', 'PostgreSQL 18 is required');
  assert.equal(identity.is_superuser, true, 'Schema reset requires the dedicated local superuser');

  const schemas = (await db.query(`SELECT nspname FROM pg_namespace
    WHERE nspname NOT IN ('information_schema', 'public') AND nspname !~ '^pg_'
    ORDER BY nspname`)).rows;
  for (const { nspname } of schemas) {
    const identifier = `"${nspname.replaceAll('"', '""')}"`;
    await db.query(`DROP SCHEMA ${identifier} CASCADE`);
  }
  await db.query('DROP SCHEMA IF EXISTS public CASCADE');
  await db.query('CREATE SCHEMA public AUTHORIZATION bootstrap_admin');
}

export async function installSchema(db, { through = '9999' } = {}) {
  if (singleDatabaseMode()) await resetSingleDatabaseSchemas(db);
  assert.equal((await db.query('SHOW server_version_num')).rows[0].server_version_num.slice(0,2), '18');
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname IN ('public','neon_auth')")).rows[0].n, 0, 'Fresh database required');
  // Local stand-in for the managed Auth catalog, not an Auth runtime simulation.
  await db.query(`CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user" (id uuid PRIMARY KEY, name text NOT NULL DEFAULT 'Synthetic User', email text NOT NULL DEFAULT 'synthetic@example.test', banned boolean, role text, "emailVerified" boolean);
    CREATE TABLE neon_auth.organization (id uuid PRIMARY KEY, name text);
    CREATE TABLE neon_auth.invitation (id uuid PRIMARY KEY, email text, status text, "expiresAt" timestamptz, "organizationId" uuid, "inviterId" uuid, role text);
    CREATE TABLE neon_auth.member (id uuid PRIMARY KEY, "organizationId" uuid, "userId" uuid, role text);`);
  await applyFixtureMigrations(db, { through });
}

export async function applyFixtureMigrations(db, { after = '0000', through = '9999' } = {}) {
  const directory = new URL('../../migrations/', import.meta.url);
  // Current 0002/0003 replace legacy upgrades 0011–0013; 0025 supersedes 0019; order 0018 before 0025 is mandatory.
  const files = (await readdir(directory)).filter(file => {
    const version = file.slice(0, 4);
    return file.endsWith('.sql') && version > after && version <= through &&
      !['0011', '0012', '0013', '0019'].includes(version);
  });
  for (const file of files.sort()) {
    await db.query(await readFile(new URL(file, directory), 'utf8'));
  }
}
export async function grantProduct(db, tenant, slug) {
  await db.query(`INSERT INTO aigas_product_access(tenant_id,product_slug,status) VALUES($1,$2,'ENABLED')
    ON CONFLICT(tenant_id,product_slug) DO UPDATE SET status='ENABLED'`, [tenant, slug]);
  await db.query(`INSERT INTO aigas_product_grants(tenant_id,product_slug,approval_reference,expires_at)
    VALUES($1,$2,'LOCAL_SYNTHETIC_FIXTURE',now()+interval '1 day')`, [tenant, slug]);
}
export async function runtime(db) {
  await db.query('SET LOCAL ROLE aigas_runtime');
  const row=(await db.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
  assert.equal(row.rolsuper,false); assert.equal(row.rolbypassrls,false);
}
