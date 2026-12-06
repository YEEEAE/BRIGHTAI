import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { applyFixtureMigrations, installSchema, localDatabaseUrl, runtime } from './helpers/database.mjs';

const url = localDatabaseUrl('TRIAL_TEST_DATABASE_URL');
const options = url ? { skip: false } : { skip: 'TRIAL_TEST_DATABASE_URL is not set' };

test('tenant A cannot read or write tenant B trial content', options, async () => {
  const db = new pg.Pool({ connectionString: url, max: 4 });
  const ownerA = randomUUID();
  const ownerB = randomUUID();
  try {
    await installSchema(db, { through: '0060' });
    await applyFixtureMigrations(db, { after: '0060' });
    await db.query(
      `INSERT INTO neon_auth."user"(id,name,email,banned,"emailVerified")
       VALUES($1,'A','a@acme-sa.test',false,true),($2,'B','b@acme-sa.test',false,true)`,
      [ownerA, ownerB],
    );
    const create = async userId => {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await runtime(client);
        await client.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
        const { rows: [row] } = await client.query(
          'SELECT public.aigas_start_trial_workspace($1,$2,NULL) AS id', [userId, 'trial-consent-v1'],
        );
        await client.query('COMMIT');
        return row.id;
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    const tenantA = await create(ownerA);
    const tenantB = await create(ownerB);
    assert.equal(await create(ownerA), tenantA);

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

    const catalog = await db.query(`SELECT
      has_function_privilege('aigas_runtime','public.aigas_purge_trial_workspace(uuid)','EXECUTE') AS runtime_purge,
      has_function_privilege('aigas_runtime','public.aigas_run_trial_retention(boolean)','EXECUTE') AS runtime_schedule,
      has_table_privilege('aigas_runtime','public.aigas_trial_workspaces','UPDATE') AS runtime_window,
      has_table_privilege('aigas_trial_lifecycle','public.aigas_trial_assets','SELECT') AS operator_reads_content`);
    assert.deepEqual(catalog.rows[0], {
      runtime_purge: false, runtime_schedule: false, runtime_window: false, operator_reads_content: false,
    });
    const operator = await db.connect();
    try {
      await operator.query('BEGIN');
      await operator.query('SET LOCAL ROLE aigas_trial_lifecycle');
      const run = async apply => (await operator.query(
        'SELECT public.aigas_run_trial_retention($1) AS n', [apply],
      )).rows[0].n;
      assert.equal(await run(true), 0);
      await operator.query('COMMIT');
      await db.query(`UPDATE public.aigas_trial_workspaces
        SET started_at=now()-interval '10 days', expires_at=now()-interval '8 days',
            expiring_at=now()-interval '8 days 6 hours', read_only_until=now()-interval '1 day'
        WHERE tenant_id=$1`, [tenantB]);
      await operator.query('BEGIN');
      await operator.query('SET LOCAL ROLE aigas_trial_lifecycle');
      assert.equal(await run(false), 1);
      assert.equal(await run(true), 1);
      await operator.query('COMMIT');
      await operator.query('BEGIN');
      await operator.query('SET LOCAL ROLE aigas_trial_lifecycle');
      assert.equal(await run(true), 0);
      await operator.query('COMMIT');
    } finally {
      await operator.query('ROLLBACK');
      operator.release();
    }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_assets WHERE tenant_id=$1', [tenantB])).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1', [tenantB])).rows[0].n, 0);
    const deletion = (await db.query('SELECT * FROM public.aigas_trial_deletions WHERE tenant_id=$1', [tenantB])).rows[0];
    assert.ok(deletion);
    assert.equal(deletion.counts.assets, 1);
    assert.equal((await db.query('SELECT 1 FROM public.aigas_trial_deletions WHERE tenant_id=$1', [tenantB])).rowCount, 1);
    assert.equal((await db.query('SELECT 1 FROM public.aigas_trial_assets WHERE tenant_id=$1', [tenantA])).rowCount, 1);
    assert.equal(Object.keys(deletion).includes('content'), false);
    assert.equal((await db.query('SELECT state FROM public.aigas_trial_workspaces WHERE tenant_id=$1', [tenantB])).rows[0].state, 'purged');
  } finally {
    await db.end();
  }
});
