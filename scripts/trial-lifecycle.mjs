// Run from an isolated scheduler using a login granted aigas_trial_lifecycle.
import pg from 'pg';

const apply = process.argv.includes('--apply');
const connectionString = process.env.AIGAS_TRIAL_LIFECYCLE_DATABASE_URL;
if (!connectionString || process.argv.slice(2).some(argument => argument !== '--apply')) {
  console.error('AIGAS_TRIAL_LIFECYCLE_DATABASE_URL is required. The only option is --apply.');
  process.exit(2);
}

const client = new pg.Client({
  connectionString,
  application_name: 'brightai-trial-lifecycle',
  connectionTimeoutMillis: 10000,
  statement_timeout: 60000,
});
try {
  await client.connect();
  await client.query('BEGIN');
  const { rows: [login] } = await client.query(`SELECT
    NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
      AND NOT has_table_privilege(session_user, 'public.aigas_trial_workspaces', 'UPDATE')
      AND NOT has_table_privilege(session_user, 'public.aigas_trial_assets', 'SELECT') AS allowed
    FROM pg_roles WHERE rolname=session_user`);
  if (!login?.allowed) {
    throw Object.assign(new Error('Dedicated lifecycle login required'), { code: 'TRIAL_OPERATOR_REQUIRED' });
  }
  await client.query('SET LOCAL ROLE aigas_trial_lifecycle');
  const { rows: [result] } = await client.query(
    'SELECT public.aigas_run_trial_retention($1) AS workspaces', [apply],
  );
  await client.query('COMMIT');
  console.log(JSON.stringify({ ok: true, apply, workspaces: result.workspaces }));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(JSON.stringify({ ok: false, code: error?.code ?? 'TRIAL_LIFECYCLE_FAILED' }));
  process.exitCode = 1;
} finally {
  await client.end();
}
