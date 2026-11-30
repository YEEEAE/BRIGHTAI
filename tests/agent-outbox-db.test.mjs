// T11 — Postgres proof for the durable outbox substrate: unique idempotency,
// tenant-scoped RLS, expiry invisibility and an exclusive dispatch lease.
// Disposable localhost PostgreSQL 18 only; no provider, network or production DB.
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('KERNEL_AGENT_OUTBOX_TEST_DATABASE_URL');

const eventRow = (tenantId, { idempotencyKey, eventId = randomUUID(), expiresAt = null }) => ({
  id: randomUUID(), tenant_id: tenantId, aggregate_type: 'AGENT_RUN', aggregate_id: randomUUID(),
  event_id: eventId, event_type: 'agent.run.started', schema_version: 1, correlation_id: randomUUID(),
  payload_ref: 'aigas://' + tenantId + '/run/' + randomUUID(), idempotency_key: idempotencyKey,
  expires_at: expiresAt,
});

async function seed(db, tenantId, row) {
  await db.query(`INSERT INTO public.aigas_outbox
    (id,tenant_id,aggregate_type,aggregate_id,event_id,event_type,schema_version,correlation_id,causation_id,payload_ref,status,attempts,idempotency_key,next_attempt_at,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9,'PENDING',0,$10,now(),COALESCE($11, now()+interval '7 days'))`,
    [row.id, row.tenant_id, row.aggregate_type, row.aggregate_id, row.event_id, row.event_type,
      row.schema_version, row.correlation_id, row.payload_ref, row.idempotency_key, row.expires_at]);
}

async function scoped(client, tenant, user) {
  await client.query('BEGIN');
  await client.query("SELECT set_config('aigas.tenant_id',$1,true) AS t, set_config('aigas.user_id',$2,true) AS u", [tenant, user]);
}

test('outbox uniqueness, tenant RLS, expiry and an exclusive dispatch lease', { skip: !url }, async () => {
  const owner = new pg.Pool({ connectionString: url, max: 2 });
  const runtimeUrl = new URL(url);
  runtimeUrl.username = 'aigas_app_login';
  const runtimePool = new pg.Pool({ connectionString: runtimeUrl.href, max: 4, options: '-c role=aigas_runtime' });
  const claim = `WITH candidate AS (
      SELECT id FROM public.aigas_outbox
      WHERE tenant_id=$1 AND status IN ('PENDING','FAILED') AND next_attempt_at<=now()
        AND expires_at>now() AND (lease_expires_at IS NULL OR lease_expires_at<=now())
      ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE public.aigas_outbox o
    SET lease_owner=$2, lease_expires_at=now()+interval '30 seconds'
    FROM candidate c WHERE o.id=c.id RETURNING o.id`;
  try {
    await installSchema(owner);
    const userA = randomUUID(), userB = randomUUID();
    for (const [id, name] of [[userA, 'a'], [userB, 'b']]) {
      await owner.query('INSERT INTO neon_auth."user"(id,name,email) VALUES($1,$2,$3)', [id, 'Synthetic ' + name, name + '@example.test']);
    }
    const tenantA = randomUUID(), tenantB = randomUUID();
    await owner.query("INSERT INTO public.aigas_tenants(id,name) VALUES($1,'Synthetic A'),($2,'Synthetic B')", [tenantA, tenantB]);
    await owner.query('INSERT INTO public.aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3),($4,$5,$6)',
      [tenantA, userA, 'OWNER', tenantB, userB, 'OWNER']);

    // --- durable run lineage (0056) ----------------------------------------
    const runId = randomUUID(), correlationId = randomUUID();
    const handoff = { handoff_version: 'aigas-handoff-v1', handoff_id: 'b'.repeat(64),
      run_id: runId, tenant_id: tenantA, agent_key: 'ledger-agent' };
    await owner.query(`INSERT INTO public.aigas_agent_runs
      (id,tenant_id,actor_id,agent_key,policy_version,status,idempotency_key,request_fingerprint,expires_at,correlation_id,agent_version,handoff)
      VALUES($1,$2,$3,'ledger-agent','kernel-policy-v1:0123456789abcdef','QUEUED',$4,$5,now()+interval '1 hour',$6,'1.0.0:0123456789abcdef',$7)`,
      [runId, tenantA, userA, 'run:t11-lineage', 'a'.repeat(32), correlationId, JSON.stringify(handoff)]);
    const lineage = await owner.query('SELECT correlation_id,agent_version,handoff FROM public.aigas_agent_runs WHERE id=$1', [runId]);
    assert.equal(lineage.rows[0].correlation_id, correlationId);
    assert.equal(lineage.rows[0].agent_version, '1.0.0:0123456789abcdef');
    assert.equal(lineage.rows[0].handoff.tenant_id, tenantA);
    assert.equal(lineage.rows[0].handoff.run_id, runId);

    // --- unique idempotency -------------------------------------------------
    const first = eventRow(tenantA, { idempotencyKey: 't11:unique' });
    await seed(owner, tenantA, first);
    // Same idempotency key with another event id: one durable event per key.
    await assert.rejects(seed(owner, tenantA, { ...eventRow(tenantA, { idempotencyKey: 't11:unique' }), event_id: randomUUID() }),
      error => error.code === '23505');
    // Same event id with another key: a redelivery cannot create a second row.
    await assert.rejects(seed(owner, tenantA, { ...eventRow(tenantA, { idempotencyKey: 't11:other' }), event_id: first.event_id }),
      error => error.code === '23505');
    await seed(owner, tenantA, eventRow(tenantA, { idempotencyKey: 't11:live' }));
    await seed(owner, tenantA, eventRow(tenantA, { idempotencyKey: 't11:expired', expiresAt: new Date(Date.now() - 1000) }));
    await seed(owner, tenantB, eventRow(tenantB, { idempotencyKey: 't11:tenant-b' }));

    // --- tenant RLS and expiry invisibility --------------------------------
    const client = await runtimePool.connect();
    try {
      await scoped(client, tenantA, userA);
      const seen = await client.query('SELECT tenant_id FROM public.aigas_outbox ORDER BY idempotency_key');
      assert.equal(seen.rowCount, 2, 'only live rows of the selected tenant are visible');
      assert.equal(seen.rows.every(row => row.tenant_id === tenantA), true);
      await client.query('COMMIT');

      await scoped(client, tenantB, userB);
      const foreign = await client.query('SELECT tenant_id FROM public.aigas_outbox');
      assert.equal(foreign.rowCount, 1);
      assert.equal(foreign.rows[0].tenant_id, tenantB);
      await client.query('COMMIT');
    } finally { client.release(); }

    // --- one durable row, one lease owner ----------------------------------
    await owner.query('DELETE FROM public.aigas_outbox');
    await seed(owner, tenantA, eventRow(tenantA, { idempotencyKey: 't11:lease' }));
    const leaseOwner = await runtimePool.connect();
    const contender = await runtimePool.connect();
    try {
      await scoped(leaseOwner, tenantA, userA);
      const claimed = await leaseOwner.query(claim, [tenantA, 'worker-one']);
      assert.equal(claimed.rowCount, 1);

      // A concurrent claim cannot own the row held by worker-one.
      await scoped(contender, tenantA, userA);
      const blocked = await contender.query(claim, [tenantA, 'worker-two']);
      assert.equal(blocked.rowCount, 0, 'FOR UPDATE SKIP LOCKED refuses a second owner');
      await leaseOwner.query('COMMIT');

      // The committed lease is still live: the event is not claimable yet.
      const leased = await contender.query(claim, [tenantA, 'worker-two']);
      assert.equal(leased.rowCount, 0, 'a live lease is exclusive');

      // After expiry the same row is recoverable without creating a new event.
      await contender.query("UPDATE public.aigas_outbox SET lease_expires_at=now()-interval '1 second' WHERE tenant_id=$1", [tenantA]);
      const recovered = await contender.query(claim, [tenantA, 'worker-two']);
      assert.equal(recovered.rowCount, 1);
      const total = await contender.query('SELECT count(*)::int AS n FROM public.aigas_outbox WHERE tenant_id=$1', [tenantA]);
      assert.equal(total.rows[0].n, 1, 'recovery reuses the one durable row');
      await contender.query('COMMIT');
    } finally {
      leaseOwner.release();
      contender.release();
    }
  } finally {
    await runtimePool.end().catch(() => {});
    await owner.end().catch(() => {});
  }
});
