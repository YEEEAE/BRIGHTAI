import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { beginSubjectRevocation, finishSubjectRevocation } from '../src/server/kernel/auth.mjs';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { useEnv } from './helpers/security-env.mjs';

const url = localDatabaseUrl('AUTH_REVOCATION_TEST_DATABASE_URL');

test('durable cutoffs are actor-scoped and an older sign-out cannot clear a newer pending cutoff', { skip: !url }, async t => {
  const admin = new pg.Pool({ connectionString: url });
  const app = new URL(url);
  app.username = 'aigas_app_login';
  app.password = '';
  useEnv(t, { DATABASE_URL: app.href, AIGAS_DB_RUNTIME_ROLE: 'aigas_runtime', AIGAS_REQUIRE_RLS: 'true' });
  const users = [randomUUID(), randomUUID()];
  try {
    await installSchema(admin);
    await admin.query('INSERT INTO neon_auth."user"(id) SELECT unnest($1::uuid[])', [users]);
    const [first, second] = await Promise.all(users.map(beginSubjectRevocation));
    assert.ok(first && second);
    const newer = await beginSubjectRevocation(users[0]);
    await finishSubjectRevocation(users[0], first);
    const snapshot = async id => (await admin.query(`SELECT pending_attempt, revoked_through,
      pending_through FROM public.aigas_auth_revocations WHERE user_id=$1`, [id])).rows[0];
    assert.equal((await snapshot(users[0])).pending_attempt, newer);
    await finishSubjectRevocation(users[0], newer);
    const ended = await snapshot(users[0]);
    assert.equal(ended.pending_attempt, null);
    assert.equal(ended.pending_through, null);
    assert.ok(Number(ended.revoked_through) >= Math.floor(Date.now() / 1000) - 5);
    assert.equal((await snapshot(users[1])).pending_attempt, second);

    const limited = new pg.Client({ connectionString: app.href });
    await limited.connect();
    try {
      await limited.query('BEGIN');
      await limited.query('SET LOCAL ROLE aigas_runtime');
      await limited.query("SELECT set_config('aigas.user_id',$1,true)", [users[0]]);
      assert.deepEqual((await limited.query('SELECT user_id FROM public.aigas_auth_revocations')).rows, [{ user_id: users[0] }]);
      assert.equal((await limited.query('UPDATE public.aigas_auth_revocations SET pending_attempt=NULL WHERE user_id=$1', [users[1]])).rowCount, 0);
      await limited.query('ROLLBACK');
    } finally { await limited.end(); }

    await admin.query('DELETE FROM neon_auth."user" WHERE id=$1', [users[1]]);
    assert.equal(await snapshot(users[1]), undefined);
  } finally {
    await admin.end();
    const { database } = await import('../src/server/kernel/db.mjs');
    await database().end();
  }
});
