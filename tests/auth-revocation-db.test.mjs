import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { beginSubjectRevocation, finishSubjectRevocation, abortSubjectRevocation, assertNotRevoked } from '../src/server/kernel/auth.mjs';
import { proxyAuth } from '../src/server/kernel/auth-proxy.mjs';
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

    const a = await beginSubjectRevocation(users[0]);
    const b = await beginSubjectRevocation(users[0]);
    await admin.query(`UPDATE public.aigas_auth_revocations SET
      revoked_through=floor(extract(epoch from clock_timestamp()))::bigint-60,
      pending_through=floor(extract(epoch from clock_timestamp()))::bigint-30 WHERE user_id=$1`, [users[0]]);
    await finishSubjectRevocation(users[0], a);
    const delayed = await snapshot(users[0]);
    assert.equal(delayed.pending_attempt, b);
    assert.ok(Number(delayed.pending_through) >= Number(delayed.revoked_through));
    await finishSubjectRevocation(users[0], b);
    const unresolved = await beginSubjectRevocation(users[0]);
    const completed = await beginSubjectRevocation(users[0]);
    await finishSubjectRevocation(users[0], completed);
    await admin.query("UPDATE public.aigas_auth_revocation_attempts SET created_at=now()-interval '60 seconds' WHERE user_id=$1 AND attempt_id=$2", [users[0], unresolved]);
    const futureIdentity = { userId: users[0], issuedAt: Math.floor(Date.now() / 1000) + 60 };
    await assert.rejects(assertNotRevoked(futureIdentity), error => error.status === 401);
    await finishSubjectRevocation(users[0], unresolved);
    await assertNotRevoked(futureIdentity);

    useEnv(t, { NEON_AUTH_BASE_URL: 'https://auth.example.test/auth', NEON_AUTH_JWKS_URL: 'https://auth.example.test/jwks', AIGAS_APP_ENABLED: 'true' });
    const request = new Request('https://brightai.live/auth/api/revoke-other-sessions', {
      method: 'POST', headers: { origin: 'https://brightai.live', 'content-type': 'application/json', cookie: '__Host-brightai-auth.session_token=synthetic' }, body: '{}',
    });
    const response = await proxyAuth(request.clone(), 'revoke-other-sessions', async url => {
      if (new URL(url).pathname.endsWith('/get-session')) return Response.json({ user: { id: users[0] }, session: { userId: users[0] } });
      throw new Error('provider timeout');
    });
    assert.equal(response.status, 503);
    await admin.query("UPDATE public.aigas_auth_revocation_attempts SET created_at=now()-interval '60 seconds' WHERE user_id=$1", [users[0]]);
    await assert.rejects(assertNotRevoked(futureIdentity), error => error.status === 401);

    const recovered = await proxyAuth(request, 'revoke-other-sessions', async url => {
      if (new URL(url).pathname.endsWith('/get-session')) {
        return Response.json({
          user: { id: users[0], emailVerified: true },
          session: { id: 'reauthenticated-fixture', userId: users[0], createdAt: new Date().toISOString() },
        });
      }
      return Response.json({ status: true });
    });
    assert.equal(recovered.status, 200);
    const history = await admin.query(`SELECT resolution FROM public.aigas_auth_revocation_attempts
      WHERE user_id=$1 ORDER BY created_at`, [users[0]]);
    assert.ok(history.rows.some(row => row.resolution === 'RECONCILED'));
    await assert.rejects(assertNotRevoked({ userId: users[0], issuedAt: Math.floor(Date.now() / 1000)-1 }), error => error.status === 401);
    await assertNotRevoked(futureIdentity);

    // If the newer provider call finishes first, the older operation must
    // advance the cutoff again when it later finishes.
    const older = await beginSubjectRevocation(users[0]);
    const latest = await beginSubjectRevocation(users[0]);
    await finishSubjectRevocation(users[0], latest);
    await admin.query('UPDATE public.aigas_auth_revocations SET revoked_through=0 WHERE user_id=$1', [users[0]]);
    await finishSubjectRevocation(users[0], older);
    const lateFinish = await snapshot(users[0]);
    assert.equal(lateFinish.pending_attempt, null);
    assert.ok(Number(lateFinish.revoked_through) >= Math.floor(Date.now() / 1000) - 5);

    // A definitive rejection releases its fence without advancing the cutoff,
    // and aborting a stale attempt cannot clear a newer pending fence.
    await finishSubjectRevocation(users[1], second);
    const baseline = await snapshot(users[1]);
    const stale = await beginSubjectRevocation(users[1]);
    const newest = await beginSubjectRevocation(users[1]);
    await abortSubjectRevocation(users[1], stale);
    assert.equal((await snapshot(users[1])).pending_attempt, newest);
    await abortSubjectRevocation(users[1], newest);
    const afterAbort = await snapshot(users[1]);
    assert.equal(afterAbort.pending_attempt, null);
    assert.equal(afterAbort.pending_through, null);
    assert.equal(afterAbort.revoked_through, baseline.revoked_through);
    await assertNotRevoked({ userId: users[1], issuedAt: Math.floor(Date.now() / 1000) + 60 });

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
