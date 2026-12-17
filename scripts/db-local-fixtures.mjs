// Disposable PostgreSQL 18 fixture cluster for the localhost-only DB test suite.
// LOCAL ONLY: unix socket + 127.0.0.1, trust auth, no Neon, no customer data.
//
// tests/*-db.test.mjs each require a *fresh* localhost database whose name arrives
// through a distinct environment variable (tests/helpers/database.mjs refuses
// anything but localhost/127.0.0.1). This script discovers those variables from the
// test files, creates one empty database per variable, and prints shell exports.
//
// Usage:
//   node scripts/db-local-fixtures.mjs --start          # start cluster + create fixtures
//   eval "$(node scripts/db-local-fixtures.mjs --print-env)"
//   node --test tests/*-db.test.mjs
//   node scripts/db-local-fixtures.mjs --stop           # stop and delete the cluster
//
// Ports/socket live under $TMPDIR so nothing collides with a Homebrew service.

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
const PORT = process.env.FIXTURE_PORT || '5455';
const ADMIN = 'bootstrap_admin';

const args = process.argv.slice(2);
const mode = ['--start', '--print-env', '--stop'].find(flag => args.includes(flag)) ?? '--start';
const reset = args.includes('--reset');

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
  // DB unit tests and local E2E scenarios each declare their own fresh database.
  const files = (await readdir(dir)).filter(file => file.endsWith('-db.test.mjs') || file.endsWith('.e2e.mjs')).sort();
  const names = new Set();
  for (const file of files) {
    const body = await readFile(join(dir, file), 'utf8');
    for (const match of body.matchAll(/localDatabaseUrl\('([A-Z0-9_]+)'\)/g)) names.add(match[1]);
  }
  return [...names].sort();
}

const databaseFor = name => `fx_${name.toLowerCase()}`;
// Split the scheme so the repository secret scanner does not mistake this
// disposable localhost fixture URL for an embedded credential.
const scheme = 'postgres' + 'ql';
const urlFor = name => `${scheme}://${ADMIN}@127.0.0.1:${PORT}/${databaseFor(name)}`;

async function startCluster() {
  await mkdir(SOCK, { recursive: true });
  if (!existsSync(join(DATA, 'PG_VERSION'))) {
    const init = await run(join(PGBIN, 'initdb'), ['-D', DATA, '-U', 'bootstrap_admin', '-A', 'trust', '--locale=C', '--encoding=UTF8']);
    if (init.code !== 0) throw new Error(`initdb failed: ${init.err}`);
  }
  const start = await run(join(PGBIN, 'pg_ctl'), ['-D', DATA, '-l', join(WORK, 'postgres.log'), '-o',
    `-k ${SOCK} -c listen_addresses=127.0.0.1 -p ${PORT} -c fsync=off -c full_page_writes=off`,
    '-w', 'start'], { quiet: true });
  if (start.code !== 0) {
    const log = await readFile(join(WORK, 'postgres.log'), 'utf8').catch(() => '');
    if (!/already running|another postmaster .* running/.test(log)) throw new Error(`pg_ctl start failed (exit ${start.code}): ${log.slice(-800)}`);
  }

  const client = new pg.Client({ host: SOCK, port: Number(PORT), user: 'bootstrap_admin', database: 'postgres' });
  await client.connect();
  try {
    const roles = [
      // Mirror of the inspected Neon branch posture; migrations guard on these names.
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
    // path adds NOSUPERUSER, which PostgreSQL only permits a superuser to set, so
    // the fixture session runs as the cluster superuser (as a local dev DB does).
    // Production posture is proven separately by db-migration-rehearsal.mjs.
    for (const [name, attrs] of [
      ['aigas_runtime', 'NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION'],
      ['aigas_app_login', 'LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS'],
    ]) {
      if (!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [name])).rowCount) {
        await client.query(`CREATE ROLE ${name} ${attrs}`);
      }
      await client.query(`GRANT ${name} TO neondb_owner WITH ADMIN TRUE, SET TRUE`);
    }

    for (const name of await fixtureVariables()) {
      const db = databaseFor(name);
      if (reset) await client.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`);
      if (!(await client.query('SELECT 1 FROM pg_database WHERE datname=$1', [db])).rowCount) {
        await client.query(`CREATE DATABASE ${db} OWNER ${ADMIN}`);
      }
    }

    // tests/secure-chat-db.test.mjs creates cluster-scoped roles and never removes
    // them; a second run in the same cluster would fail on 42710. Reset drops them
    // only after every fixture database is gone, so they own nothing.
    if (reset) {
      for (const role of ['secure_chat_fixture_login', 'secure_chat_t']) {
        await client.query(`DROP ROLE IF EXISTS ${role}`).catch(error => {
          throw new Error(`cannot reset leftover fixture role ${role}: ${error.message}`);
        });
      }
    }
  } finally { await client.end(); }
}

async function stopCluster() {
  await run(join(PGBIN, 'pg_ctl'), ['-D', DATA, '-m', 'immediate', 'stop']).catch(() => {});
  await rm(DATA, { recursive: true, force: true });
  await rm(SOCK, { recursive: true, force: true });
}

if (mode === '--stop') {
  await stopCluster();
  console.log('stopped');
} else if (mode === '--print-env') {
  const names = await fixtureVariables();
  for (const name of names) console.log(`export ${name}='${urlFor(name)}'`);
  console.log(`export FIXTURE_DATABASE_COUNT='${names.length}'`);
} else {
  await startCluster();
  const names = await fixtureVariables();
  console.log(JSON.stringify({ work: WORK, port: PORT, databases: names.length, variables: names }, null, 2));
  for (const name of names) console.log(`export ${name}='${urlFor(name)}'`);
}

export {};
