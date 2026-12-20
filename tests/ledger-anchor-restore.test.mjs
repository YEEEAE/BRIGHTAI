import { localDatabaseUrl, installSchema, grantProduct } from './helpers/database.mjs';
// Disposable local PostgreSQL pair only. Single-database mode skips this contract.
// Requires LEDGER_RESTORE_SOURCE_DATABASE_URL and LEDGER_RESTORE_TARGET_DATABASE_URL
// (both fresh localhost databases) plus pg_dump/pg_restore from the matching major
// version (set LEDGER_PG_BIN when they are not on PATH). Run this file alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
import { createLedgerService } from '../src/server/ledger/service.mjs';
import { createAnchor } from '../src/server/ledger/anchor.mjs';
import { anchorKey, parseKeyring, signExport } from '../src/server/ledger/signing.mjs';
import { setTenantScope } from '../src/server/kernel/db.mjs';

const sourceUrl = localDatabaseUrl('LEDGER_RESTORE_SOURCE_DATABASE_URL');
const targetUrl = localDatabaseUrl('LEDGER_RESTORE_TARGET_DATABASE_URL');
const bin = name => process.env.LEDGER_PG_BIN ? join(process.env.LEDGER_PG_BIN, name) : name;
const pgToolEnv = {
  PATH: process.env.PATH,
  USER: process.env.USER,
  ...(process.env.PGPASSWORD ? { PGPASSWORD: process.env.PGPASSWORD } : {}),
};

test('Postgres dump/restore: restored events and operator checkpoints still verify offline', {
  skip: process.env.AIGAS_TEST_SINGLE_DATABASE === 'true'
    ? 'requires distinct source and target databases'
    : !sourceUrl || !targetUrl,
}, async () => {
  const savedKeyring = process.env.AIGAS_LEDGER_KEYRING, savedRetention = process.env.AIGAS_LEDGER_RETENTION_POLICY_REF;
  const eventPair = generateKeyPairSync('ed25519'), anchorPair = generateKeyPairSync('ed25519');
  const privatePem = pair => pair.privateKey.export({ type:'pkcs8', format:'pem' });
  const publicPem = pair => pair.publicKey.export({ type:'spki', format:'pem' });
  const keyring = { keys:[
    { key_id:'event-a', role:'EVENT', status:'ACTIVE', private_key:privatePem(eventPair) },
    { key_id:'anchor-a', role:'ANCHOR', status:'ACTIVE', private_key:privatePem(anchorPair) },
  ] };
  process.env.AIGAS_LEDGER_KEYRING = JSON.stringify(keyring);
  process.env.AIGAS_LEDGER_RETENTION_POLICY_REF = 'SYNTHETIC-RESTORE';
  const workspace = await mkdtemp(join(tmpdir(), 'aigas-ledger-restore-'));
  const source = new pg.Client({ connectionString:sourceUrl });
  const target = new pg.Client({ connectionString:targetUrl });
  try {
    await source.connect(); await target.connect();
    assert.equal((await target.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname IN ('public','neon_auth')")).rows[0].n, 0, 'Restore target must be a fresh database');
    await installSchema(source);
    const owner = { userId:randomUUID() }, tenant = randomUUID();
    await source.query('INSERT INTO neon_auth."user"(id) VALUES($1)', [owner.userId]);
    await source.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Restore Tenant')", [tenant]);
    await source.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER')", [tenant, owner.userId]);
    await grantProduct(source, tenant, 'ledger');
    const transact = client => async work => { await client.query('BEGIN'); await client.query('SET LOCAL ROLE aigas_runtime'); try { await setTenantScope(client, tenant, owner.userId); const value = await work(client); await client.query('COMMIT'); return value; } catch (error) { await client.query('ROLLBACK'); throw error; } };
    const service = createLedgerService(transact(source));
    await service(owner, tenant, 'create', { event_type:'synthetic.test.created', scenario:'integrity-check', idempotency_key:randomUUID() });
    const second = await service(owner, tenant, 'create', { event_type:'synthetic.review.recorded', scenario:'access-check', idempotency_key:randomUUID() });
    const anchor = await transact(source)(client => createAnchor(client, tenant, anchorKey()));
    assert.equal(anchor.sequence_no, '2');
    const dump = join(workspace, 'ledger.dump');
    const dumped = spawnSync(bin('pg_dump'), ['-Fc', '-d', sourceUrl, '-f', dump], { encoding:'utf8', env:pgToolEnv });
    assert.equal(dumped.status, 0, dumped.stderr);
    const restored = spawnSync(bin('pg_restore'), ['--no-owner', '--exit-on-error', '-d', targetUrl, dump], { encoding:'utf8', env:pgToolEnv });
    assert.equal(restored.status, 0, restored.stderr);
    assert.deepEqual((await target.query('SELECT (SELECT count(*)::int FROM aigas_ld_events) AS events, (SELECT count(*)::int FROM aigas_ld_event_signatures) AS signatures, (SELECT count(*)::int FROM aigas_ld_anchors) AS anchors')).rows[0], { events:2, signatures:2, anchors:1 });
    const restoredService = createLedgerService(transact(target));
    const detail = await restoredService(owner, tenant, 'detail', {}, new URLSearchParams(), second.event.event_id);
    assert.equal(detail.state, 'VERIFIED'); assert.equal(detail.assurance, 'SIGNED_EVENTS');
    assert.equal(detail.anchoring, 'ANCHORED'); assert.equal(detail.anchors_verified, 1);
    const exported = await restoredService(owner, tenant, 'export', {}, new URLSearchParams(), second.event.event_id);
    assert.equal(exported.bundle.anchors.length, 1);
    const bundleFile = join(workspace, 'bundle.json'), eventKey = join(workspace, 'event.pem'), anchorKeyFile = join(workspace, 'anchor.pem');
    await writeFile(bundleFile, JSON.stringify(exported));
    await writeFile(eventKey, publicPem(eventPair)); await writeFile(anchorKeyFile, publicPem(anchorPair));
    const verify = file => spawnSync(process.execPath, [new URL('../public/downloads/aigas-ledger-signed-verifier.mjs', import.meta.url).pathname, file, eventKey, 'event-a', anchorKeyFile, 'anchor-a'], { encoding:'utf8', env:{ PATH:process.env.PATH, USER:process.env.USER, NODE_OPTIONS:process.env.NODE_OPTIONS } });
    const valid = verify(bundleFile); assert.equal(valid.status, 0, valid.stderr);
    assert.deepEqual(JSON.parse(valid.stdout).anchors, { count:1, verified:1, scope:'OPERATOR_LOCAL' });
    const tampered = structuredClone(exported);
    tampered.bundle.anchors[0].head_hash = 'a'.repeat(64);
    const tamperedFile = join(workspace, 'tampered.json');
    await writeFile(tamperedFile, JSON.stringify(signExport(tampered.bundle, { id:'event-a', key:parseKeyring(process.env.AIGAS_LEDGER_KEYRING).byId.get('event-a').privateKey })));
    const rejected = verify(tamperedFile); assert.equal(rejected.status, 1); assert.equal(JSON.parse(rejected.stdout).reason, 'ANCHOR_SIGNATURE_INVALID');
    await assert.rejects(target.query('UPDATE aigas_ld_anchors SET head_hash=repeat(chr(97),64) WHERE tenant_id=$1', [tenant]), /append-only/);
  } finally {
    await source.end().catch(() => {}); await target.end().catch(() => {});
    await rm(workspace, { recursive:true, force:true });
    if (savedKeyring === undefined) delete process.env.AIGAS_LEDGER_KEYRING; else process.env.AIGAS_LEDGER_KEYRING = savedKeyring;
    if (savedRetention === undefined) delete process.env.AIGAS_LEDGER_RETENTION_POLICY_REF; else process.env.AIGAS_LEDGER_RETENTION_POLICY_REF = savedRetention;
  }
});
