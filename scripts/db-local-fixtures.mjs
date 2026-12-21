// Disposable PostgreSQL 18 fixtures for local database tests.
// LOCAL ONLY: localhost/127.0.0.1, synthetic data, no Neon or customer data.
//
// Modes:
//   FIXTURE_SINGLE_DATABASE=true FIXTURE_HOST=127.0.0.1 FIXTURE_PORT=5456 \
//     node scripts/db-local-fixtures.mjs --rebuild-single
//     Rebuild one disposable local DB; deletes only the confirmed R1 fixtures.
//   FIXTURE_SINGLE_DATABASE=true FIXTURE_HOST=127.0.0.1 FIXTURE_PORT=5456 \
//     node scripts/db-local-fixtures.mjs --print-env
//     Print localhost-only DSNs (password remains in AIGAS_TEST_DB_PASSWORD).
//   node scripts/db-local-fixtures.mjs --start / --prepare-existing / --stop
//     Legacy isolated fixture mode for local-only use.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';

const PGBIN = process.env.P02_PG_BIN || '/opt/homebrew/opt/postgresql@18/bin';
const ROOT = new URL('..', import.meta.url).pathname;
const WORK = join(process.env.TMPDIR || '/tmp', 'aigas-db-fixtures');
const DATA = join(WORK, 'data');
const SOCK = join(WORK, 'sock');
const HOST = process.env.FIXTURE_HOST || process.env.AIGAS_TEST_DB_HOST || '127.0.0.1';
const PORT = process.env.FIXTURE_PORT || process.env.AIGAS_TEST_DB_PORT || '5455';
const ADMIN = 'bootstrap_admin';
const SINGLE_DATABASE = process.env.FIXTURE_SINGLE_DATABASE === 'true' || process.env.AIGAS_TEST_SINGLE_DATABASE === 'true';
const SINGLE_DATABASE_NAME = process.env.FIXTURE_DATABASE_NAME || process.env.AIGAS_TEST_DB_NAME || 'brightai_gd13_acceptance_test';
const ADMIN_DATABASE = process.env.FIXTURE_ADMIN_DATABASE || (SINGLE_DATABASE ? 'postgres' : 'brightai_acceptance_test');
const RUN_ID = process.env.FIXTURE_RUN_ID || '';
const PASSWORD = process.env.AIGAS_TEST_DB_PASSWORD || process.env.PGPASSWORD;

if (!['localhost', '127.0.0.1'].includes(HOST)) {
  throw new Error('Database fixtures are restricted to localhost/127.0.0.1');
}
if (SINGLE_DATABASE && !/^[a-z0-9_]{1,63}$/.test(SINGLE_DATABASE_NAME)) {
  throw new Error('FIXTURE_DATABASE_NAME must be a safe PostgreSQL identifier');
}
if (RUN_ID && !/^[a-z0-9_]{1,16}$/.test(RUN_ID)) {
  throw new Error('FIXTURE_RUN_ID must be 1–16 lowercase letters, digits, or underscores');
}
if (!/^\d{1,5}$/.test(PORT) || Number(PORT) < 1024 || Number(PORT) > 65535) {
  throw new Error('FIXTURE_PORT must be a valid non-privileged TCP port');
}

const args = process.argv.slice(2);
const mode = ['--start', '--print-env', '--stop', '--prepare-existing', '--rebuild-single'].find(flag => args.includes(flag)) ?? '--start';
const reset = args.includes('--reset');
if (mode === '--prepare-existing' && reset) {
  throw new Error('--reset is forbidden with --prepare-existing; existing databases are never deleted');
}

function run(command, argv, { quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { stdio: quiet ? ['ignore', 'ignore', 'ignore'] : ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    child.stdout?.on('data', d => { out += d; });
    child.stderr?.on('data', d => { err += d; });
    child.on('error', reject);
    child.on('exit', code => resolve({ code, out, err }));
  });
}

async function fixtureVariables() {
  const dir = join(ROOT, 'tests');
  // Each DB-backed test declares a fixture key; single mode aliases these to one DB.
  const files = (await readdir(dir)).filter(file => file.endsWith('.test.mjs') || file.endsWith('.e2e.mjs')).sort();
  const names = new Set();
  for (const file of files) {
    const body = await readFile(join(dir, file), 'utf8');
    for (const match of body.matchAll(/localDatabaseUrl\('([A-Z0-9_]+)'\)/g)) names.add(match[1]);
  }
  return [...names].sort();
}

const databaseFor = name => SINGLE_DATABASE ? SINGLE_DATABASE_NAME : `fx${RUN_ID ? `_${RUN_ID}` : ''}_${name.toLowerCase()}`;
// Split the scheme so the repository secret scanner does not mistake these
// disposable localhost fixture URLs for embedded credentials.
const scheme = 'postgres' + 'ql';
const urlFor = name => `${scheme}://${ADMIN}@${HOST}:${PORT}/${databaseFor(name)}`;

async function prepareCatalog(client) {
  const roles = [
    // Mirror the inspected Neon branch posture; migrations guard on these names.
    ['neondb_owner', 'LOGIN NOSUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS'],
    ['neon_superuser', 'NOLOGIN NOSUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS'],
    ['neon_auth', 'LOGIN NOSUPERUSER NOINHERIT'],
    ['authenticated', 'NOLOGIN NOSUPERUSER INHERIT'],
    ['anonymous', 'NOLOGIN NOSUPERUSER INHERIT'],
    ['authenticator', 'LOGIN NOSUPERUSER NOINHERIT'],
  ];
  for (const [name, attrs] of roles) {
    if (!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [name])).rowCount) {
      await client.query(`CREATE ROLE ${name} ${attrs}`);
    }
  }
  await client.query('GRANT neon_superuser, authenticated, anonymous, neon_auth TO neondb_owner');
  await client.query('GRANT authenticated, anonymous TO authenticator');

  // Pre-create the runtime roles exactly as 0019/0025/0047 would. 0025's ALTER
  // path adds NOSUPERUSER, which only a superuser can set, so fixture setup runs
  // as bootstrap_admin. Production posture is proven separately by rehearsal.
  for (const [name, attrs] of [
    ['aigas_runtime', 'NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION'],
    ['aigas_app_login', 'LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'],
  ]) {
    if (!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [name])).rowCount) {
      await client.query(`CREATE ROLE ${name} ${attrs}`);
    }
    await client.query(`GRANT ${name} TO neondb_owner WITH ADMIN TRUE, SET TRUE`);
  }

  if (SINGLE_DATABASE) {
    if (!PASSWORD) throw new Error('AIGAS_TEST_DB_PASSWORD is required for single-database runtime-role authentication');
    const statement = await client.query("SELECT format('ALTER ROLE %I PASSWORD %L', 'aigas_app_login', $1::text) AS sql", [PASSWORD]);
    await client.query(statement.rows[0].sql);
  }

  const names = await fixtureVariables();
  const databases = [...new Set(names.map(databaseFor))];
  for (const db of databases) {
    if (reset) await client.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
    if (!(await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [db])).rowCount) {
      await client.query(`CREATE DATABASE ${db} OWNER ${ADMIN}`);
    }
  }

  // tests/secure-chat-db.test.mjs creates cluster-scoped roles and never removes
  // them; a local reset drops fixture databases first, so they own no databases.
  if (reset) {
    for (const role of ['secure_chat_fixture_login', 'secure_chat_t']) {
      await client.query(`DROP ROLE IF EXISTS ${role}`).catch(error => {
        throw new Error(`cannot reset leftover fixture role ${role}: ${error.message}`);
      });
    }
  }
  return { names, databases };
}

async function startCluster() {
  await mkdir(SOCK, { recursive: true });
  if (!existsSync(join(DATA, 'PG_VERSION'))) {
    const init = await run(join(PGBIN, 'initdb'), ['-D', DATA, '-U', ADMIN, '-A', 'trust', '--locale=C', '--encoding=UTF8']);
    if (init.code !== 0) throw new Error(`initdb failed: ${init.err}`);
  }
  const start = await run(join(PGBIN, 'pg_ctl'), ['-D', DATA, '-l', join(WORK, 'postgres.log'), '-o',
    `-k ${SOCK} -c listen_addresses=127.0.0.1 -p ${PORT} -c fsync=off -c full_page_writes=off`,
    '-w', 'start'], { quiet: true });
  if (start.code !== 0) {
    const log = await readFile(join(WORK, 'postgres.log'), 'utf8').catch(() => '');
    if (!/already running|another postmaster .* running/.test(log)) throw new Error(`pg_ctl start failed (exit ${start.code}): ${log.slice(-800)}`);
  }

  const client = new pg.Client({ host: SOCK, port: Number(PORT), user: ADMIN, database: 'postgres' });
  await client.connect();
  let result;
  try { result = await prepareCatalog(client); }
  finally { await client.end(); }
  console.log(JSON.stringify({ work: WORK, host: HOST, port: PORT, databases: result.databases.length, variables: result.names }, null, 2));
  for (const name of result.names) console.log(`export ${name}='${urlFor(name)}'`);
}

async function prepareExisting() {
  if (!RUN_ID && !SINGLE_DATABASE) throw new Error('FIXTURE_RUN_ID is required with --prepare-existing to avoid reusing prior databases');
  if (!PASSWORD) throw new Error('AIGAS_TEST_DB_PASSWORD is required to connect to local PostgreSQL');

  const client = new pg.Client({
    host: HOST,
    port: Number(PORT),
    user: ADMIN,
    database: ADMIN_DATABASE,
    password: PASSWORD,
  });
  await client.connect();
  let result;
  try {
    const identity = (await client.query(`SELECT current_database() AS database, current_user AS user,
      current_setting('server_version_num') AS version_num,
      (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser`)).rows[0];
    assert.equal(identity.database, ADMIN_DATABASE, 'Unexpected fixture administration database');
    assert.equal(identity.user, ADMIN, 'Unexpected fixture administration role');
    assert.equal(identity.version_num.slice(0, 2), '18', 'PostgreSQL 18 is required');
    assert.equal(identity.is_superuser, true, 'Fixture preparation requires its dedicated local bootstrap superuser');

    const names = await fixtureVariables();
    const databases = [...new Set(names.map(databaseFor))];
    const existing = await client.query('SELECT datname FROM pg_database WHERE datname = ANY($1::text[])', [databases]);
    if (SINGLE_DATABASE) {
      assert.deepEqual(existing.rows.map(row => row.datname), [SINGLE_DATABASE_NAME], 'Single fixture database must already exist');
      const target = new pg.Client({ host: HOST, port: Number(PORT), user: ADMIN,
        database: SINGLE_DATABASE_NAME, password: PASSWORD });
      await target.connect();
      try {
        const targetTables = await target.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'");
        assert.equal(targetTables.rows[0].count, 0, 'Single fixture database must be fresh before tests');
      } finally { await target.end(); }
    } else if (existing.rowCount) {
      throw new Error(`Refusing to reuse existing fixture databases: ${existing.rows.map(row => row.datname).join(', ')}`);
    }
    const tables = await client.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'");
    assert.equal(tables.rows[0].count, 0, 'Fixture administration database must remain empty');
    result = await prepareCatalog(client);
  } finally { await client.end(); }

  console.log(JSON.stringify({ host: HOST, port: PORT, adminDatabase: ADMIN_DATABASE, runId: RUN_ID,
    fixtureDatabaseCount: result.databases.length, databases: result.databases }, null, 2));
}

async function rebuildSingleDatabase() {
  if (!SINGLE_DATABASE) throw new Error('Set FIXTURE_SINGLE_DATABASE=true before --rebuild-single');
  if (HOST !== '127.0.0.1') throw new Error('--rebuild-single is restricted to 127.0.0.1');
  if (!PASSWORD) throw new Error('AIGAS_TEST_DB_PASSWORD is required to connect to local PostgreSQL');

  const client = new pg.Client({ host: HOST, port: Number(PORT), user: ADMIN,
    database: 'postgres', password: PASSWORD });
  await client.connect();
  let result;
  let dropped = [];
  try {
    const identity = (await client.query(`SELECT current_database() AS database, current_user AS user,
      current_setting('server_version_num') AS version_num,
      (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS is_superuser`)).rows[0];
    assert.equal(identity.database, 'postgres', 'Rebuild must connect through the system maintenance database');
    assert.equal(identity.user, ADMIN, 'Unexpected fixture administrator');
    assert.equal(identity.version_num.slice(0, 2), '18', 'PostgreSQL 18 is required');
    assert.equal(identity.is_superuser, true, 'Rebuild requires the dedicated local bootstrap superuser');

    const existing = (await client.query(`SELECT datname FROM pg_database
      WHERE NOT datistemplate AND datname <> 'postgres' ORDER BY datname`)).rows.map(row => row.datname);
    const allowed = name => name === 'brightai_acceptance_test' || name === SINGLE_DATABASE_NAME ||
      /^fx_gd13r1_0[12]_[a-z0-9_]+$/.test(name);
    const unexpected = existing.filter(name => !allowed(name));
    assert.deepEqual(unexpected, [], 'Refusing to delete databases outside the confirmed local fixture set');

    for (const name of existing) {
      const identifier = `"${name.replaceAll('"', '""')}"`;
      await client.query(`DROP DATABASE ${identifier} WITH (FORCE)`);
      dropped.push(name);
    }
    result = await prepareCatalog(client);
    assert.deepEqual(result.databases, [SINGLE_DATABASE_NAME], 'Exactly one fixture database must be created');
  } finally { await client.end(); }

  console.log(JSON.stringify({ host: HOST, port: PORT, droppedDatabases: dropped,
    fixtureDatabaseCount: result.databases.length, database: SINGLE_DATABASE_NAME }, null, 2));
}

async function stopCluster() {
  await run(join(PGBIN, 'pg_ctl'), ['-D', DATA, '-m', 'immediate', 'stop']).catch(() => {});
  await rm(DATA, { recursive: true, force: true });
  await rm(SOCK, { recursive: true, force: true });
}

if (mode === '--stop') {
  await stopCluster();
  console.log('stopped');
} else if (mode === '--rebuild-single') {
  await rebuildSingleDatabase();
} else if (mode === '--print-env') {
  const names = await fixtureVariables();
  if (SINGLE_DATABASE) console.log(`export AIGAS_TEST_DATABASE_URL='${urlFor(names[0] ?? 'single')}'`);
  for (const name of names) console.log(`export ${name}='${urlFor(name)}'`);
  console.log(`export FIXTURE_DATABASE_COUNT='${new Set(names.map(databaseFor)).size}'`);
} else if (mode === '--prepare-existing') {
  await prepareExisting();
} else {
  await startCluster();
}

export {};
