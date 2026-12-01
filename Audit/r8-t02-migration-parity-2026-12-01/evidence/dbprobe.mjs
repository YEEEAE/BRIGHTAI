import pg from 'pg';
const dsn = process.env.PROBE_DSN;
if (!dsn) { console.log('NO_DSN'); process.exit(2); }
let u; try { u = new URL(dsn); } catch { console.log('BAD_DSN'); process.exit(2); }
const c = new pg.Client({ connectionString: dsn, application_name: 'aigas-probe', connectionTimeoutMillis: 10000, statement_timeout: 15000 });
try {
  await c.connect();
  const q = async s => (await c.query(s)).rows;
  const info = (await q('select current_database() db, current_user usr, version() v'))[0];
  const t = (await q("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'"))[0].n;
  const p = (await q("select count(*)::int n from pg_policies where schemaname='public'"))[0].n;
  const forced = (await q("select count(*)::int n from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relforcerowsecurity"))[0].n;
  const rr = (await q("select count(*)::int n from pg_roles where rolname='aigas_runtime'"))[0].n;
  let led;
  try { led = (await q("select count(*)::int n, count(*) filter (where status='APPLIED')::int a, max(filename) mx from ops.aigas_migration_ledger"))[0]; }
  catch { led = { n: null }; }
  console.log(JSON.stringify({ host: u.hostname, db: info.db, role: info.usr, version: String(info.v).split(' ').slice(0,2).join(' '), tables: t, policies: p, forceRls: forced, runtimeRole: rr, ledger: led }));
  await c.end();
} catch (e) {
  console.log(JSON.stringify({ host: u.hostname, error: `${e.code ?? ''} ${String(e.message).split('\n')[0]}`.trim() }));
  process.exit(1);
}
