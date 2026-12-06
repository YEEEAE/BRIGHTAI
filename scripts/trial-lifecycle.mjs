// Scheduled trial lifecycle. Default is a dry run; `--apply` mutates.
// It connects with an operator DSN (DATABASE_ADMIN_URL or DATABASE_URL) because
// the runtime role has no cross-tenant read. It never prints content.
import pg from 'pg';
import { advance } from '../src/server/trial/lifecycle.mjs';

const apply = process.argv.includes('--apply');
const nowArg = process.argv.find(argument => argument.startsWith('--now='))?.slice(6);
const now = nowArg ? new Date(nowArg) : new Date();
if (!Number.isFinite(now.getTime())) {
  console.error('Invalid --now value');
  process.exit(2);
}
const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_ADMIN_URL or DATABASE_URL is required');
  process.exit(2);
}

const client = new pg.Client({ connectionString, application_name: 'brightai-trial-lifecycle' });
await client.connect();
try {
  await client.query('BEGIN');
  const rows = (await client.query(
    `SELECT tenant_id, state, started_at, expires_at, expiring_at, read_only_until, config
       FROM public.aigas_trial_workspaces
      WHERE state <> 'purged'
      ORDER BY expires_at`,
  )).rows;
  const changes = [];
  for (const row of rows) {
    const next = advance(row, now.getTime());
    if (!next.changed) continue;
    changes.push({ tenant_id: row.tenant_id, from: row.state, to: next.state, at: now.toISOString() });
    if (!apply) continue;
    if (next.state === 'purged') {
      await client.query('SELECT * FROM public.aigas_purge_trial_workspace($1)', [row.tenant_id]);
    } else {
      await client.query(
        'UPDATE public.aigas_trial_workspaces SET state=$2, updated_at=$3 WHERE tenant_id=$1 AND state=$4',
        [row.tenant_id, next.state, now.toISOString(), row.state],
      );
    }
  }
  if (apply) await client.query('COMMIT'); else await client.query('ROLLBACK');
  console.log(JSON.stringify({ apply, at: now.toISOString(), transitions: changes }, null, 2));
} catch (error) {
  try { await client.query('ROLLBACK'); } catch {}
  console.error(JSON.stringify({ ok: false, code: error?.code ?? 'TRIAL_LIFECYCLE_FAILED' }));
  process.exitCode = 1;
} finally {
  await client.end();
}
