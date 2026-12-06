// Internal trial administration. Operator-only; never exposed by the app.
// Usage:
//   node scripts/trial-admin.mjs list
//   node scripts/trial-admin.mjs create --user <uuid>
//   node scripts/trial-admin.mjs extend --tenant <uuid> --hours 24
//   node scripts/trial-admin.mjs expire --tenant <uuid>
//   node scripts/trial-admin.mjs delete --tenant <uuid>
import pg from 'pg';
import { seedTrialWorkspace } from '../src/server/trial/service.mjs';

const [command, ...rest] = process.argv.slice(2);
const flags = Object.fromEntries(rest.reduce((pairs, value, index, list) => {
  if (!value.startsWith('--')) return pairs;
  const next = list[index + 1];
  pairs.push([value.slice(2), next && !next.startsWith('--') ? next : 'true']);
  return pairs;
}, []));
const connectionString = process.env.DATABASE_ADMIN_URL || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_ADMIN_URL or DATABASE_URL is required');
  process.exit(2);
}
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const client = new pg.Client({ connectionString, application_name: 'brightai-trial-admin' });
await client.connect();
try {
  await client.query('BEGIN');
  if (command === 'list') {
    const rows = (await client.query(
      `SELECT w.tenant_id, w.owner_user_id, w.state, w.started_at, w.expires_at, w.read_only_until,
              u.email, greatest(0, ceil(extract(epoch FROM (w.expires_at - clock_timestamp()))))::int AS remaining_seconds
         FROM public.aigas_trial_workspaces w
         LEFT JOIN neon_auth."user" u ON u.id = w.owner_user_id
        ORDER BY w.created_at DESC`,
    )).rows;
    console.log(JSON.stringify({ trials: rows.map(row => ({ ...row, email: row.email ?? null })) }, null, 2));
  } else if (command === 'create') {
    if (!uuid(flags.user)) throw Object.assign(new Error('INVALID_USER'), { code: 'INVALID_USER' });
    const tenant = (await client.query(
      'SELECT public.aigas_start_trial_workspace($1,$2,NULL,$3,$4) AS tenant_id',
      [flags.user, 'trial-consent-v1', Number(flags.hours ?? 48), Number(flags.readOnlyDays ?? 7)],
    )).rows[0].tenant_id;
    await seedTrialWorkspace(client, { userId: flags.user }, tenant, new Date().toISOString());
    console.log(JSON.stringify({ tenant_id: tenant, state: 'active', seeded: true }));
  } else if (command === 'extend') {
    if (!uuid(flags.tenant)) throw Object.assign(new Error('INVALID_TENANT'), { code: 'INVALID_TENANT' });
    const hours = Number(flags.hours);
    if (!Number.isFinite(hours) || hours < 1 || hours > 168) throw Object.assign(new Error('INVALID_HOURS'), { code: 'INVALID_HOURS' });
    const result = await client.query(
      `UPDATE public.aigas_trial_workspaces
          SET expires_at = expires_at + make_interval(hours => $2),
              expiring_at = expires_at + make_interval(hours => $2) - interval '6 hours',
              read_only_until = read_only_until + make_interval(hours => $2),
              updated_at = clock_timestamp()
        WHERE tenant_id=$1 AND state IN ('active','expiring')
        RETURNING tenant_id, expires_at`,
      [flags.tenant, hours],
    );
    if (!result.rowCount) throw Object.assign(new Error('TRIAL_NOT_EXTENDABLE'), { code: 'TRIAL_NOT_EXTENDABLE' });
    console.log(JSON.stringify({ extended: result.rows[0] }));
  } else if (command === 'expire') {
    if (!uuid(flags.tenant)) throw Object.assign(new Error('INVALID_TENANT'), { code: 'INVALID_TENANT' });
    const result = await client.query(
      `UPDATE public.aigas_trial_workspaces
          SET expires_at = clock_timestamp() - interval '1 second',
              expiring_at = clock_timestamp() - interval '2 seconds',
              read_only_until = clock_timestamp(),
              updated_at = clock_timestamp()
        WHERE tenant_id=$1 AND state <> 'purged'
        RETURNING tenant_id`,
      [flags.tenant],
    );
    if (!result.rowCount) throw Object.assign(new Error('TRIAL_NOT_FOUND'), { code: 'TRIAL_NOT_FOUND' });
    console.log(JSON.stringify({ expired: result.rows[0].tenant_id }));
  } else if (command === 'delete') {
    if (!uuid(flags.tenant)) throw Object.assign(new Error('INVALID_TENANT'), { code: 'INVALID_TENANT' });
    const result = (await client.query('SELECT * FROM public.aigas_purge_trial_workspace($1)', [flags.tenant])).rows[0];
    console.log(JSON.stringify({ purged: flags.tenant, counts: result }));
  } else {
    throw Object.assign(new Error('UNKNOWN_COMMAND'), { code: 'UNKNOWN_COMMAND' });
  }
  await client.query('COMMIT');
} catch (error) {
  try { await client.query('ROLLBACK'); } catch {}
  console.error(JSON.stringify({ ok: false, code: error?.code ?? 'TRIAL_ADMIN_FAILED' }));
  process.exitCode = 1;
} finally {
  await client.end();
}
