import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { applyFixtureMigrations, installSchema, localDatabaseUrl, runtime } from './helpers/database.mjs';

const url = localDatabaseUrl('UNIFIED_TRIAL_TEST_DATABASE_URL');

test('legacy consent reuses the tenant and clock under concurrent requests', { skip: !url }, async () => {
  const db = new pg.Pool({ connectionString: url, max: 4 });
  const userId = randomUUID();

  async function asOwner(work) {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await runtime(client);
      await client.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
      const result = await work(client);
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const accept = () => asOwner(client => client.query(
    "SELECT public.aigas_start_trial_workspace($1,'trial-consent-v1',NULL) AS id", [userId],
  ));

  try {
    await installSchema(db, { through: '0062' });
    await db.query('INSERT INTO neon_auth."user"(id,"emailVerified") VALUES($1,true)', [userId]);
    const legacy = await asOwner(client => client.query(
      'SELECT public.aigas_start_self_service_trial() AS id',
    ));
    const before = (await db.query('SELECT started_at,expires_at FROM public.aigas_self_service_trials WHERE user_id=$1', [userId])).rows[0];
    await applyFixtureMigrations(db, { after: '0062' });
    assert.deepEqual(await Promise.all([accept(), accept()]), [legacy, legacy]);
    const after = (await db.query('SELECT tenant_id,started_at,expires_at FROM public.aigas_trial_workspaces WHERE owner_user_id=$1', [userId])).rows;
    assert.deepEqual(after, [{ tenant_id: legacy.id, ...before }]);
    const { rows: [consent] } = await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_consents WHERE user_id=$1', [userId]);
    assert.equal(consent.n, 1);
    const { rows: [membership] } = await db.query('SELECT role FROM public.aigas_memberships WHERE tenant_id=$1 AND user_id=$2', [legacy.id, userId]);
    assert.equal(membership.role, 'MEMBER');
  } finally {
    await db.end();
  }
});
