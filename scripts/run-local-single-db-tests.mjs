import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const databaseUrl = process.env.AIGAS_TEST_DATABASE_URL;
const password = process.env.AIGAS_TEST_DB_PASSWORD;
assert.equal(process.versions.node, '22.23.5', 'Use the project-pinned Node 22.23.5 runtime');
assert.equal(process.env.AIGAS_TEST_SINGLE_DATABASE, 'true', 'Single-database mode must be explicitly enabled');
assert.equal(process.env.AIGAS_TEST_SINGLE_DATABASE_RESET_SCHEMA, 'true', 'Schema reset must be explicitly enabled');
assert.equal(process.env.AIGAS_REQUIRE_DB_TESTS, 'true', 'DB-backed tests must fail closed when configuration is missing');
assert.ok(password, 'AIGAS_TEST_DB_PASSWORD must be loaded from the ignored local .env file');
assert.ok(databaseUrl, 'AIGAS_TEST_DATABASE_URL must be loaded from the ignored local .env file');

const url = new URL(databaseUrl);
assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.port, '5456');
assert.equal(url.username, 'bootstrap_admin');
assert.equal(url.password, '', 'Do not put credentials in the DSN');
assert.equal(url.pathname, '/brightai_gd13_acceptance_test');
assert.equal(url.search, '');

const noEgress = new URL('../tests/helpers/no-egress.mjs', import.meta.url).href;
const testEnv = { ...process.env, PGPASSWORD: password };
const result = spawnSync(process.execPath, ['--import', noEgress, '--test', '--test-concurrency=1'], {
  cwd: root,
  env: testEnv,
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
