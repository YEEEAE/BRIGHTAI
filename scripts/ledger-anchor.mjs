#!/usr/bin/env node
// Operator checkpointing for Ledger. This is deliberately a separate invocation
// from the append path and from HTTP. It never prints the DSN or key material.
//
//   AIGAS_LEDGER_ANCHOR_DSN=... AIGAS_LEDGER_KEYRING=... \
//   node scripts/ledger-anchor.mjs --tenant <uuid> --actor <uuid> [--apply]
//
// Without --apply it signs the current tail in memory and prints the checkpoint
// it would write. Only --apply opens a write transaction. A failed tail check,
// missing ANCHOR key or already-conflicting checkpoint exits non-zero.
import pg from 'pg';
import { createAnchor, signAnchor, verifyAnchorDetailed } from '../src/server/ledger/anchor.mjs';
import { verifyEvent } from '../src/server/ledger/core.mjs';
import { anchorKey, loadKeyring, verifyEventSignatureDetailed } from '../src/server/ledger/signing.mjs';
import { setTenantScope } from '../src/server/kernel/db.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function usage(message) {
  process.stderr.write(`${message}\nusage: node scripts/ledger-anchor.mjs --tenant <uuid> --actor <uuid> [--apply]\n`);
  process.exitCode = 2;
}
const args = process.argv.slice(2);
const flag = name => { const index = args.indexOf(name); return index === -1 ? null : args[index + 1]; };
const tenant = flag('--tenant'), actor = flag('--actor'), apply = args.includes('--apply');
const dsn = process.env.AIGAS_LEDGER_ANCHOR_DSN;
if (!UUID.test(tenant ?? '') || !UUID.test(actor ?? '')) usage('a valid --tenant and --actor are required.');
else if (!dsn) usage('AIGAS_LEDGER_ANCHOR_DSN is required; no default DSN is used.');
else {
  const client = new pg.Client({ connectionString: dsn });
  try {
    await client.connect();
    await client.query('BEGIN');
    await setTenantScope(client, tenant, actor);
    if (apply) {
      const anchor = await createAnchor(client, tenant, anchorKey());
      await client.query('COMMIT');
      process.stdout.write(`${JSON.stringify({ ...anchor, applied: true })}\n`);
    } else {
      const tail = (await client.query('SELECT event_id,tenant_id,sequence_no,integrity_hash,created_at,source,event_type,policy_version,metadata_json,created_by,hash_profile,previous_hash,idempotency_key FROM public.aigas_ld_events WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 1', [tenant])).rows[0];
      if (!tail) throw new Error('no event to anchor');
      const config = anchorKey();
      if (!config) throw new Error('no ACTIVE ANCHOR key');
      const registry = loadKeyring();
      const receipt = (await client.query('SELECT key_id,signature FROM public.aigas_ld_event_signatures WHERE tenant_id=$1 AND event_id=$2', [tenant, tail.event_id])).rows[0];
      if (verifyEvent(tail) !== 'MATCH' || !verifyEventSignatureDetailed(tail, receipt, registry).ok) throw new Error('tail signature unavailable');
      const time = new Date((await client.query('SELECT clock_timestamp() AS time')).rows[0].time).toISOString();
      const anchor = signAnchor({ tenant_id: tenant, sequence_no: tail.sequence_no, head_hash: tail.integrity_hash, anchored_at: time }, config);
      const check = verifyAnchorDetailed(anchor, registry);
      await client.query('ROLLBACK');
      if (!check.ok) throw new Error('self check failed');
      process.stdout.write(`${JSON.stringify({ ...anchor, applied: false })}\n`);
    }
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    process.stderr.write(`LEDGER_ANCHOR_FAILED: ${error?.code ?? 'unknown'}\n`);
    process.exitCode = 1;
  } finally { await client.end().catch(() => {}); }
}
