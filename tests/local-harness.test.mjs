import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { contractDatabaseFixtures, fixtureKey, localDatabaseUrl } from './helpers/database.mjs';

test('local harness rejects remote/override DSNs and missing required fixtures', () => {
  const name = 'LOCAL_HARNESS_TEST_URL';
  const keys = [name, 'AIGAS_REQUIRE_DB_TESTS', 'AIGAS_TEST_SINGLE_DATABASE', 'AIGAS_TEST_DATABASE_URL'];
  const prior = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    delete process.env.AIGAS_TEST_SINGLE_DATABASE;
    delete process.env.AIGAS_TEST_DATABASE_URL;
    const asPostgresDsn = url => `postgresql:${url.href.slice(url.protocol.length)}`;
    for (const value of [
      asPostgresDsn(new URL('https://user@remote.invalid/test')),
      asPostgresDsn(new URL('https://user@localhost/test?host=remote.invalid')),
      'https://localhost/test',
    ]) {
      process.env[name] = value;
      assert.throws(() => localDatabaseUrl(name));
    }
    delete process.env[name];
    process.env.AIGAS_REQUIRE_DB_TESTS = 'true';
    assert.throws(() => localDatabaseUrl(name));
  } finally {
    for (const key of keys) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
});

test('no-egress preload rejects outbound sockets before DNS', () => {
  const child = spawnSync(process.execPath, [
    '--import', new URL('./helpers/no-egress.mjs', import.meta.url).href,
    '--input-type=module', '-e', `import assert from 'node:assert/strict';import net from 'node:net';import tls from 'node:tls';
      for(const host of ['example.invalid','192.0.2.1']){
        assert.throws(()=>net.connect({host,port:443}),/External network forbidden/);
        assert.throws(()=>tls.connect({host,port:443}),/External network forbidden/);
      }`,
  ], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
});

test('fixture contracts remain registered and single-database mode is explicit', async () => {
  const keys = new Set(contractDatabaseFixtures.map(name => fixtureKey(name)));
  const used = new Set();
  for (const file of await (await import('node:fs/promises')).readdir(new URL('.', import.meta.url))) {
    if (!file.endsWith('.test.mjs')) continue;
    const source = await (await import('node:fs/promises')).readFile(new URL(file, import.meta.url), 'utf8');
    for (const [, key] of source.matchAll(/localDatabaseUrl\(['"]([A-Z0-9_]+)['"]\)/g)) {
      assert.ok(keys.has(key), `${file} missing ${key}`);
      assert.ok(!used.has(key), `${file} shares ${key}`);
      used.add(key);
    }
  }

  if (process.env.AIGAS_TEST_SINGLE_DATABASE === 'true') {
    const restoreSourceKey = 'LEDGER_RESTORE_' + 'SOURCE_DATABASE_URL';
    const restoreTargetKey = 'LEDGER_RESTORE_' + 'TARGET_DATABASE_URL';
    const urls = [...used]
      .filter(key => !key.startsWith('LEDGER_RESTORE_'))
      .map(key => localDatabaseUrl(key));
    assert.equal(new Set(urls).size, 1, 'All single-database fixtures must share exactly one local database');
    assert.equal(localDatabaseUrl(restoreSourceKey), undefined);
    assert.equal(localDatabaseUrl(restoreTargetKey), undefined);
  }
});
