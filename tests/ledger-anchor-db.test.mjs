import { localDatabaseUrl, installSchema, grantProduct, runtime } from './helpers/database.mjs';
// Disposable local PostgreSQL only. Never reads .env or changes remote databases.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
import { createLedgerService } from '../src/server/ledger/service.mjs';
import { createAnchor, verifyAnchorDetailed } from '../src/server/ledger/anchor.mjs';
import { anchorKey, signExport } from '../src/server/ledger/signing.mjs';
import { setTenantScope } from '../src/server/kernel/db.mjs';

const url = localDatabaseUrl('LEDGER_ANCHOR_TEST_DATABASE_URL');
const pem = pair => pair.privateKey.export({ type:'pkcs8', format:'pem' });
const pub = pair => pair.publicKey.export({ type:'spki', format:'pem' });

test('Postgres: operator checkpoint, append concurrency, rotation, revocation and offline verification', { skip: !url }, async () => {
  const savedKeyring = process.env.AIGAS_LEDGER_KEYRING;
  const savedPrivate = process.env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY;
  const savedId = process.env.AIGAS_LEDGER_SIGNING_KEY_ID;
  const savedRetention = process.env.AIGAS_LEDGER_RETENTION_POLICY_REF;
  const eventA = generateKeyPairSync('ed25519'), eventB = generateKeyPairSync('ed25519'), anchorPair = generateKeyPairSync('ed25519');
  const keyring = (anchorStatus = 'ACTIVE', eventSecond = false) => ({
    keys: [
      { key_id:'event-a', role:'EVENT', status: eventSecond ? 'RETIRED' : 'ACTIVE', private_key:pem(eventA) },
      ...(eventSecond ? [{ key_id:'event-b', role:'EVENT', status:'ACTIVE', private_key:pem(eventB) }] : []),
      { key_id:'anchor-a', role:'ANCHOR', status:anchorStatus, private_key:pem(anchorPair) },
    ],
  });
  process.env.AIGAS_LEDGER_KEYRING = JSON.stringify(keyring());
  process.env.AIGAS_LEDGER_RETENTION_POLICY_REF = 'SYNTHETIC-TEST-POLICY';
  delete process.env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY;
  delete process.env.AIGAS_LEDGER_SIGNING_KEY_ID;
  const db = new pg.Client({ connectionString:url });
  await db.connect();
  try {
    await installSchema(db);
    const owner = { userId: randomUUID() }, tenant = randomUUID();
    await db.query('INSERT INTO neon_auth."user"(id) VALUES($1)', [owner.userId]);
    await db.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Synthetic Anchor')", [tenant]);
    await db.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER')", [tenant, owner.userId]);
    await grantProduct(db, tenant, 'ledger');
    const transact = async work => { await db.query('BEGIN'); await runtime(db); try { await setTenantScope(db, tenant, owner.userId); const result = await work(db); await db.query('COMMIT'); return result; } catch (error) { await db.query('ROLLBACK'); throw error; } };
    const service = createLedgerService(transact);
    const input = () => ({ event_type:'synthetic.test.created', scenario:'integrity-check', idempotency_key:randomUUID() });
    const first = await service(owner, tenant, 'create', input());
    const second = await service(owner, tenant, 'create', input());
    const third = await service(owner, tenant, 'create', input());
    // Concurrent appends keep one sequence; the anchor is a separate operator run.
    const transactSeparate = async work => { const client = new pg.Client({ connectionString:url }); await client.connect(); try { await client.query('BEGIN'); await runtime(client); const value = await work(client); await client.query('COMMIT'); return value; } catch (error) { await client.query('ROLLBACK'); throw error; } finally { await client.end(); } };
    const concurrent = createLedgerService(transactSeparate);
    const writes = await Promise.all(Array.from({ length:4 }, () => concurrent(owner, tenant, 'create', input())));
    assert.equal(new Set(writes.map(row => row.event.sequence_no)).size, 4);
    const anchored = await transact(c => createAnchor(c, tenant, anchorKey()));
    assert.equal(anchored.key_id, 'anchor-a');
    const tail = (await db.query('SELECT max(sequence_no) AS n FROM aigas_ld_events WHERE tenant_id=$1', [tenant])).rows[0].n;
    assert.equal(String(anchored.sequence_no), String(tail));
    assert.equal(verifyAnchorDetailed(anchored, keyring()).ok, true);
    const replay = await transact(c => createAnchor(c, tenant, anchorKey()));
    assert.equal(replay.replayed, true); assert.equal(replay.sequence_no, anchored.sequence_no);
    // The operator CLI is a separate invocation, not part of the append path.
    const cli = (...extra) => spawnSync(process.execPath, [new URL('../scripts/ledger-anchor.mjs', import.meta.url).pathname, '--tenant', tenant, '--actor', owner.userId, ...extra], { encoding:'utf8', env:{ PATH:process.env.PATH, USER:process.env.USER, NODE_OPTIONS:process.env.NODE_OPTIONS, ...(process.env.PGPASSWORD ? { PGPASSWORD:process.env.PGPASSWORD } : {}), AIGAS_LEDGER_ANCHOR_DSN:url, AIGAS_LEDGER_KEYRING:process.env.AIGAS_LEDGER_KEYRING } });
    const dryRun = cli(); assert.equal(dryRun.status, 0, dryRun.stderr);
    const dry = JSON.parse(dryRun.stdout); assert.equal(dry.applied, false); assert.equal(dry.sequence_no, String(anchored.sequence_no));
    const applied = cli('--apply'); assert.equal(applied.status, 0, applied.stderr);
    assert.equal(JSON.parse(applied.stdout).replayed, true);
    await assert.rejects(db.query('UPDATE aigas_ld_anchors SET head_hash=repeat(chr(97),64) WHERE tenant_id=$1', [tenant]), /append-only/);
    await assert.rejects(db.query('DELETE FROM aigas_ld_anchors WHERE tenant_id=$1', [tenant]), /append-only/);
    const newestId = (await db.query('SELECT event_id FROM aigas_ld_events WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 1', [tenant])).rows[0].event_id;
    const detail = await service(owner, tenant, 'detail', {}, new URLSearchParams(), newestId);
    assert.equal(detail.assurance, 'SIGNED_EVENTS');
    assert.equal(detail.anchoring, 'ANCHORED');
    assert.equal(detail.anchors_verified, 1);
    const exported = await service(owner, tenant, 'export', {}, new URLSearchParams(), newestId);
    assert.equal(exported.bundle.verification.anchoring, 'ANCHORED');
    assert.equal(exported.bundle.anchors.length, 1);
    const portable = await mkdtemp(join(tmpdir(), 'aigas-ledger-anchor-'));
    try {
      const file = join(portable, 'bundle.json'), eventKey = join(portable, 'event.pem'), anchorPublic = join(portable, 'anchor.pem');
      await writeFile(eventKey, pub(eventA)); await writeFile(anchorPublic, pub(anchorPair));
      const verify = (payload, withAnchor = true) => {
        const args = [new URL('../public/downloads/aigas-ledger-signed-verifier.mjs', import.meta.url).pathname, file, eventKey, 'event-a'];
        if (withAnchor) args.push(anchorPublic, 'anchor-a');
        return spawnSync(process.execPath, args, { encoding:'utf8', env:{ PATH:process.env.PATH, NODE_OPTIONS:process.env.NODE_OPTIONS } });
      };
      await writeFile(file, JSON.stringify(exported));
      const valid = verify(); assert.equal(valid.status, 0, valid.stderr);
      const parsed = JSON.parse(valid.stdout);
      assert.equal(parsed.result, 'MATCH'); assert.deepEqual(parsed.anchors, { count:1, verified:1, scope:'OPERATOR_LOCAL' });
      const noAnchorTrust = verify(null, false); assert.equal(noAnchorTrust.status, 1); assert.equal(JSON.parse(noAnchorTrust.stdout).reason, 'ANCHOR_TRUST_MISSING');
      const tamperedAnchor = structuredClone(exported);
      tamperedAnchor.bundle.anchors[0].head_hash = 'a'.repeat(64);
      await writeFile(file, JSON.stringify(signExport(tamperedAnchor.bundle, { id:'event-a', key:eventA.privateKey })));
      const tampered = verify(); assert.equal(tampered.status, 1); assert.equal(JSON.parse(tampered.stdout).reason, 'ANCHOR_SIGNATURE_INVALID');
      // Restore-equivalent: the serialised export still verifies after a JSON round trip.
      await writeFile(file, JSON.stringify(JSON.parse(JSON.stringify(exported))));
      assert.equal(verify().status, 0);
    } finally { await rm(portable, { recursive:true }); }
    // Rotation: historical receipts stay valid; new appends use the new ACTIVE key.
    process.env.AIGAS_LEDGER_KEYRING = JSON.stringify(keyring('ACTIVE', true));
    const maxBeforeRotation = writes.map(row => row.event.sequence_no).sort((a,b) => a < b ? 1 : a > b ? -1 : 0)[0];
    const rotated = await service(owner, tenant, 'create', input());
    assert.equal(rotated.event.sequence_no, String(BigInt(maxBeforeRotation) + 1n));
    const rotatedReceipt = (await db.query('SELECT key_id FROM aigas_ld_event_signatures WHERE tenant_id=$1 AND event_id=$2', [tenant, rotated.event.event_id])).rows[0];
    assert.equal(rotatedReceipt.key_id, 'event-b');
    const stillSigned = await service(owner, tenant, 'detail', {}, new URLSearchParams(), rotated.event.event_id);
    assert.equal(stillSigned.assurance, 'SIGNED_EVENTS');
    assert.equal(stillSigned.anchoring, 'ANCHORED');
    // Revocation is not rotation: the anchored prefix is no longer displayed as trusted.
    process.env.AIGAS_LEDGER_KEYRING = JSON.stringify(keyring('REVOKED'));
    const revoked = await service(owner, tenant, 'detail', {}, new URLSearchParams(), rotated.event.event_id);
    assert.notEqual(revoked.state, 'VERIFIED');
    assert.equal(revoked.assurance, 'UNVERIFIED_SIGNATURE');
    await assert.rejects(service(owner, tenant, 'export', {}, new URLSearchParams(), rotated.event.event_id), { status:409 });
    // A revoked anchor key also fails directly at the verifier boundary.
    assert.equal(verifyAnchorDetailed(anchored, keyring('REVOKED')).reason, 'KEY_REVOKED');
    // A revoked signing key cannot append a new event.
    process.env.AIGAS_LEDGER_KEYRING = JSON.stringify({ keys:[{ key_id:'event-a', role:'EVENT', status:'REVOKED', private_key:pem(eventA) }] });
    await assert.rejects(service(owner, tenant, 'create', input()), { status:503 });
  } finally {
    await db.end();
    if (savedKeyring === undefined) delete process.env.AIGAS_LEDGER_KEYRING; else process.env.AIGAS_LEDGER_KEYRING = savedKeyring;
    if (savedPrivate === undefined) delete process.env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY; else process.env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY = savedPrivate;
    if (savedId === undefined) delete process.env.AIGAS_LEDGER_SIGNING_KEY_ID; else process.env.AIGAS_LEDGER_SIGNING_KEY_ID = savedId;
    if (savedRetention === undefined) delete process.env.AIGAS_LEDGER_RETENTION_POLICY_REF; else process.env.AIGAS_LEDGER_RETENTION_POLICY_REF = savedRetention;
  }
});
