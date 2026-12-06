import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('TRIAL_TEST_DATABASE_URL');
const options = url ? { skip: false } : { skip: 'TRIAL_TEST_DATABASE_URL is not set' };

test('tenant A cannot read or write tenant B trial content', options, async () => {
  const db = new pg.Pool({ connectionString: url, max: 4 });
  const ownerA = randomUUID();
  const ownerB = randomUUID();
  try {
    await installSchema(db);
    await db.query(
      `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified")
       VALUES($1,'A','a@acme-sa.test',false,true),($2,'B','b@acme-sa.test',false,true)`,
      [ownerA, ownerB],
    );
    const tenantA = (await db.query('SELECT public.aigas_start_trial_workspace($1,$2,NULL,48,7) AS id', [ownerA, 'trial-consent-v1'])).rows[0].id;
    const tenantB = (await db.query('SELECT public.aigas_start_trial_workspace($1,$2,NULL,48,7) AS id', [ownerB, 'trial-consent-v1'])).rows[0].id;

    // Seed one asset in each tenant through the runtime role and its real scope.
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE aigas_runtime');
      await client.query("SELECT set_config('aigas.tenant_id',$1,true),set_config('aigas.user_id',$2,true)", [tenantA, ownerA]);
      await client.query(
        `INSERT INTO public.aigas_trial_assets(id,tenant_id,name,purpose,data_class,created_by)
         VALUES($1,$2,'A asset','synthetic','SYNTHETIC',$3)`,
        [randomUUID(), tenantA, ownerA],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const second = await db.connect();
    try {
      await second.query('BEGIN');
      await second.query('SET LOCAL ROLE aigas_runtime');
      await second.query("SELECT set_config('aigas.tenant_id',$1,true),set_config('aigas.user_id',$2,true)", [tenantB, ownerB]);
      await second.query(
        `INSERT INTO public.aigas_trial_assets(id,tenant_id,name,purpose,data_class,created_by)
         VALUES($1,$2,'B asset','synthetic','SYNTHETIC',$3)`,
        [randomUUID(), tenantB, ownerB],
      );
      await second.query('COMMIT');
    } finally {
      second.release();
    }

    // A scoped to tenant A cannot see B.
    const scoped = await db.connect();
    try {
      await scoped.query('BEGIN');
      await scoped.query('SET LOCAL ROLE aigas_runtime');
      await scoped.query("SELECT set_config('aigas.tenant_id',$1,true),set_config('aigas.user_id',$2,true)", [tenantA, ownerA]);
      const visible = (await scoped.query('SELECT tenant_id, name FROM public.aigas_trial_assets ORDER BY name')).rows;
      assert.deepEqual(visible.map(row => row.tenant_id), [tenantA]);
      await assert.rejects(
        () => scoped.query(
          `INSERT INTO public.aigas_trial_assets(id,tenant_id,name,purpose,data_class,created_by)
           VALUES($1,$2,'Foreign','synthetic','SYNTHETIC',$3)`,
          [randomUUID(), tenantB, ownerA],
        ),
        error => error.code === '42501',
      );
      await scoped.query('ROLLBACK');
    } finally {
      scoped.release();
    }

    // A cannot even select the other workspace or its consent row.
    const foreign = await db.connect();
    try {
      await foreign.query('BEGIN');
      await foreign.query('SET LOCAL ROLE aigas_runtime');
      await foreign.query("SELECT set_config('aigas.tenant_id',$1,true),set_config('aigas.user_id',$2,true)", [tenantA, ownerA]);
      assert.equal((await foreign.query('SELECT 1 FROM public.aigas_trial_workspaces WHERE tenant_id=$1', [tenantB])).rowCount, 0);
      assert.equal((await foreign.query('SELECT 1 FROM public.aigas_trial_consents WHERE tenant_id=$1', [tenantB])).rowCount, 0);
      await foreign.query('ROLLBACK');
    } finally {
      foreign.release();
    }

    // Purge removes content and leaves a content-free record. It runs as the
    // function owner, not as the runtime role.
    const counts = (await db.query('SELECT * FROM public.aigas_purge_trial_workspace($1)', [tenantB])).rows[0];
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_assets WHERE tenant_id=$1', [tenantB])).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1', [tenantB])).rows[0].n, 0);
    const deletion = (await db.query('SELECT * FROM public.aigas_trial_deletions WHERE tenant_id=$1', [tenantB])).rows[0];
    assert.ok(deletion);
    assert.equal(deletion.counts.assets, counts.assets);
    assert.equal(Object.keys(deletion).includes('content'), false);
    assert.equal((await db.query('SELECT state FROM public.aigas_trial_workspaces WHERE tenant_id=$1', [tenantB])).rows[0].state, 'purged');
  } finally {
    await db.end();
  }
});

