// Disposable local PostgreSQL 18 harness for the direct Google OAuth browser
// test. LOCAL ONLY: creates a loopback cluster under $TMPDIR, never loads .env,
// never connects to Neon, and destroys the cluster unless --keep.
//
// Usage: node scripts/verify-google-direct-local.mjs [--keep]
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { join } from 'node:path';
import pg from 'pg';

const PGBIN = process.env.P06_PG_BIN || '/opt/homebrew/opt/postgresql@18/bin';
const WORK = await mkdtemp(join(process.env.TMPDIR || '/tmp', 'brightai-google-direct-pg-'));
const DATA = join(WORK, 'data');
const SOCK = join(WORK, 'sock');
const keep = process.argv.includes('--keep');

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
    let out = '';
    let err = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.stderr.on('data', chunk => { err += chunk; });
    child.on('error', reject);
    child.on('exit', code => resolve({ code, out, err }));
  });
}

const probe = createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const PORT = String(probe.address().port);
await new Promise(resolve => probe.close(resolve));

const bootstrap = async () => {
  await mkdir(SOCK, { recursive: true });
  if (!existsSync(join(DATA, 'PG_VERSION'))) {
    const init = await run(join(PGBIN, 'initdb'), ['-D', DATA, '-U', 'postgres', '-A', 'trust', '--locale=C', '--encoding=UTF8']);
    if (init.code !== 0) throw new Error(`initdb failed: ${init.err}`);
  }
  const log = join(WORK, 'postgres-start.log');
  const start = await run(join(PGBIN, 'pg_ctl'), ['-D', DATA, '-l', log, '-o',
    `-k ${SOCK} -c listen_addresses=127.0.0.1 -p ${PORT} -c fsync=off`, '-w', 'start']);
  if (start.code !== 0 && !/already running/.test(start.err)) {
    throw new Error(`pg_ctl start failed: ${start.err}${await readFile(log, 'utf8').catch(() => '')}`);
  }
  const client = new pg.Client({ host: '127.0.0.1', port: Number(PORT), user: 'postgres', database: 'postgres' });
  await client.connect();
  try {
    const roles = [
      ['neondb_owner', 'LOGIN NOSUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS'],
      ['neon_superuser', 'NOLOGIN NOSUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS'],
      ['cloud_admin', 'LOGIN SUPERUSER INHERIT CREATEROLE CREATEDB REPLICATION BYPASSRLS'],
      ['neon_auth', 'LOGIN NOSUPERUSER NOINHERIT'],
      ['authenticated', 'NOLOGIN NOSUPERUSER INHERIT'],
      ['anonymous', 'NOLOGIN NOSUPERUSER INHERIT'],
      ['authenticator', 'LOGIN NOSUPERUSER NOINHERIT'],
      ['aigas_runtime', 'LOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS'],
    ];
    for (const [name, attributes] of roles) {
      if (!(await client.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [name])).rowCount) {
        await client.query(`CREATE ROLE ${name} ${attributes}`);
      }
    }
    await client.query('GRANT neon_superuser, authenticated, anonymous, neon_auth TO neondb_owner');
    await client.query('CREATE DATABASE google_auth_e2e');
  } finally {
    await client.end();
  }
};

let code = 1;
try {
  await bootstrap();
  const child = spawn(process.execPath, ['tests/google-direct-auth.e2e.mjs'], {
    env: {
      ...process.env,
      KERNEL_AUTH_E2E_DATABASE_URL: `postgres://postgres@127.0.0.1:${PORT}/google_auth_e2e`,
    },
    stdio: 'inherit',
  });
  code = await new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', value => resolve(value ?? 1));
  });
} finally {
  if (!keep) {
    await run(join(PGBIN, 'pg_ctl'), ['-D', DATA, '-m', 'immediate', 'stop']).catch(() => {});
    await rm(WORK, { recursive: true, force: true }).catch(() => {});
  } else {
    console.log(`kept cluster at ${WORK} port ${PORT}`);
  }
}
process.exitCode = code;
