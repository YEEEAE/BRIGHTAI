import { env } from './env.mjs';
import pg from 'pg';
import { KernelError, isUuid } from './core.mjs';
let pool;
export function database() {
  if (!env('DATABASE_URL')) throw new KernelError(503, 'DB_SETUP_REQUIRED', 'يلزم إعداد اتصال قاعدة البيانات.', 'not configured');
  if (!pool) {
    pool = new pg.Pool({
      connectionString: env('DATABASE_URL'),
      application_name: 'brightai-aigas',
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
      statement_timeout: 8000,
      query_timeout: 8000,
    });
    // Idle clients can emit connection errors outside a request. Without a listener the
    // process would exit; never log the connection string or driver error details here.
    pool.on('error', () => {});
  }
  return pool;
}
// Fixed allowlist: never interpolate an environment value into SQL.
async function activateRuntimeRole(client) {
  const role = env('AIGAS_DB_RUNTIME_ROLE');
  if (!role) {
    // Production portal traffic must use the transaction-scoped runtime role.
    // Local tools and closed deployments may run without it.
    if (env('NODE_ENV') === 'production' && env('AIGAS_APP_ENABLED') === 'true') {
      throw new KernelError(503, 'RUNTIME_ROLE_REQUIRED', 'يلزم تحديد دور تشغيل قاعدة البيانات في الإنتاج.');
    }
    return;
  }
  if (role !== 'aigas_runtime') throw new KernelError(503, 'RUNTIME_ROLE_INVALID', 'إعداد دور التشغيل غير صالح.');
  // The application must never authenticate as the table owner or as any
  // privileged login role. session_user is stable across SET ROLE, so this
  // rejects such a DSN before any query runs. Missing catalog columns fail
  // closed through the explicit checks below.
  const login = (await client.query(`SELECT session_user AS login,
      r.rolsuper, r.rolbypassrls, r.rolcreaterole, r.rolcreatedb, r.rolreplication,
      EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND left(c.relname, 6) = 'aigas_'
          AND c.relkind IN ('r', 'p') AND pg_get_userbyid(c.relowner) = session_user
      ) AS owns_tables
    FROM pg_roles r WHERE r.rolname = session_user`)).rows[0];
  if (!login || login.rolsuper === true || login.rolbypassrls === true
      || login.rolcreaterole === true || login.rolcreatedb === true
      || login.rolreplication === true || login.owns_tables === true) {
    throw new KernelError(503, 'OWNER_DSN_REFUSED', 'اتصال قاعدة البيانات بمالك الجداول ممنوع؛ استخدم دور تسجيل الدخول المحدود.', 'owner dsn');
  }
  await client.query('SET LOCAL ROLE aigas_runtime');
  const row = (await client.query(`SELECT current_user AS role, r.rolsuper, r.rolbypassrls,
      r.rolcreaterole, r.rolcreatedb, r.rolreplication
    FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
  if (row?.role !== 'aigas_runtime' || row.rolsuper !== false || row.rolbypassrls !== false
      || row.rolcreaterole !== false || row.rolcreatedb !== false || row.rolreplication !== false) {
    throw new KernelError(503, 'RLS_NOT_ENFORCED', 'تعذر تأكيد دور التشغيل المحدود.');
  }
}
// Short-lived readiness probe. It deliberately does not reuse the request pool:
// while the database is down a platform health checker would otherwise open a
// new pooled connection on every attempt and starve real requests.
// Returns a state only; never a role name, host or driver message.
export async function probeDatabase(timeoutMs = 2000, { requireAuthRevocations = false } = {}) {
  if (!env('DATABASE_URL')) return { state: 'UNCONFIGURED' };
  let client;
  try {
    // Construction can throw synchronously for a malformed DSN. It stays inside
    // the try so readiness answers UNKNOWN/UNAVAILABLE instead of rejecting and
    // losing the fixed response schema.
    client = new pg.Client({
      connectionString: env('DATABASE_URL'),
      application_name: 'brightai-readiness',
      connectionTimeoutMillis: timeoutMs,
      statement_timeout: timeoutMs,
      query_timeout: timeoutMs,
    });
    await client.connect();
    await client.query('BEGIN');
    if (requireAuthRevocations && !env('AIGAS_DB_RUNTIME_ROLE')) return { state: 'PRIVILEGE_DENIED' };
    await activateRuntimeRole(client);
    const row = (await client.query("SELECT to_regclass('public.aigas_tenants') IS NOT NULL AS kernel_schema")).rows[0] ?? {};
    if (row.kernel_schema === true && requireAuthRevocations) {
      const { rows: [revocation] } = await client.query(`SELECT relrowsecurity AND relforcerowsecurity AS enforced,
        has_table_privilege(oid, 'SELECT') AND has_table_privilege(oid, 'INSERT') AND has_table_privilege(oid, 'UPDATE') AS writable
        FROM pg_class WHERE oid = to_regclass('public.aigas_auth_revocations')`);
      if (!revocation) return { state: 'SCHEMA_MISSING' };
      if (!revocation.enforced || !revocation.writable) return { state: 'PRIVILEGE_DENIED' };
      const { rows: [trial] } = await client.query(`SELECT
        to_regclass('public.aigas_trial_workspaces') IS NOT NULL AS workspace,
        to_regprocedure('public.aigas_run_trial_retention(boolean)') IS NOT NULL AS retention,
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
          AND table_name='aigas_auth_revocation_attempts' AND column_name='resolved_at') AS recovery,
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
          AND table_name='aigas_trial_assessments' AND column_name='details') AS risk_details,
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
          AND table_name='aigas_trial_approvals' AND column_name='description') AS approval_description,
        COALESCE((SELECT relrowsecurity FROM pg_class
          WHERE oid = to_regclass('public.aigas_trial_rate_limits')), false) AS rate_limits_rls,
        COALESCE((SELECT relrowsecurity FROM pg_class
          WHERE oid = to_regclass('public.aigas_trial_auth_events')), false) AS auth_events_rls,
        (SELECT count(*)::int FROM pg_policies WHERE schemaname='public'
          AND tablename IN ('aigas_trial_rate_limits','aigas_trial_auth_events')
          AND policyname='aigas_client_deny') = 2 AS abuse_client_deny,
        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
          AND tablename='aigas_trial_auth_events' AND policyname='aigas_runtime_append') AS abuse_append_policy`);
      if (!trial.workspace || !trial.retention || !trial.recovery) return { state: 'SCHEMA_MISSING' };
      // Readiness must refuse a schema that lacks the migrations the portal
      // contract depends on (0064 risk details, 0065 approval description,
      // 0066 abuse-table RLS). Staging at 0062 answered ready despite these
      // gaps; the platform health check is the last gate before traffic.
      if (!trial.risk_details || !trial.approval_description || !trial.rate_limits_rls
        || !trial.auth_events_rls || !trial.abuse_client_deny || !trial.abuse_append_policy) {
        return { state: 'SCHEMA_MISSING' };
      }
      const { rows: [acl] } = await client.query(`SELECT
        has_table_privilege('public.aigas_trial_workspaces', 'SELECT')
          AND has_column_privilege('public.aigas_auth_revocation_attempts', 'resolved_at', 'UPDATE')
          AND has_function_privilege(current_user, 'public.aigas_sc_usage_window_v2(uuid,uuid)', 'EXECUTE')
          AND has_function_privilege(current_user, 'public.aigas_is_trial_workspace(uuid)', 'EXECUTE')
          AND NOT has_function_privilege(current_user, 'public.aigas_purge_trial_workspace(uuid)', 'EXECUTE')
          AND NOT has_function_privilege(current_user, 'public.aigas_run_trial_retention(boolean)', 'EXECUTE') AS ready`);
      if (!acl.ready) return { state: 'PRIVILEGE_DENIED' };
      // Readiness must also fail closed for the least-privilege runtime posture
      // and migration 0069: a privileged/bypassing role, an owner-capable role,
      // missing RLS/client-deny policies, or a trigger function executable by a
      // client role cannot answer READY. This is one bounded catalog query, not
      // a row scan.
      const { rows: [posture] } = await client.query(`SELECT
        current_user = 'aigas_runtime' AS runtime_effective,
        NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication AS role_limited,
        current_setting('row_security') = 'on' AS row_security_on,
        NOT EXISTS (
          SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND left(c.relname,6)='aigas_' AND c.relkind IN ('r','p')
            AND pg_has_role(r.oid, c.relowner, 'USAGE')
        ) AS owns_no_aigas_table,
        NOT EXISTS (
          SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND left(c.relname,6)='aigas_' AND c.relkind IN ('r','p')
            AND (
              c.relrowsecurity IS NOT TRUE OR NOT EXISTS (
                SELECT 1 FROM pg_policy p
                WHERE p.polrelid=c.oid AND p.polname='aigas_client_deny'
                  AND p.polpermissive=false AND p.polcmd='*'
                  AND 0 = ANY(p.polroles)
                  AND pg_get_expr(p.polqual,p.polrelid) LIKE '%CURRENT_USER%'
                  AND pg_get_expr(p.polqual,p.polrelid) LIKE '%authenticated%'
                  AND pg_get_expr(p.polqual,p.polrelid) LIKE '%anonymous%'
                  AND pg_get_expr(p.polqual,p.polrelid) LIKE '%authenticator%'
                  AND pg_get_expr(p.polwithcheck,p.polrelid) LIKE '%CURRENT_USER%'
                  AND pg_get_expr(p.polwithcheck,p.polrelid) LIKE '%authenticated%'
                  AND pg_get_expr(p.polwithcheck,p.polrelid) LIKE '%anonymous%'
                  AND pg_get_expr(p.polwithcheck,p.polrelid) LIKE '%authenticator%'
              )
            )
        ) AS security_posture_ready,
        NOT (
          has_function_privilege('authenticated','public.aigas_trial_ledger_reject_mutation()','EXECUTE')
          OR has_function_privilege('anonymous','public.aigas_trial_ledger_reject_mutation()','EXECUTE')
          OR has_function_privilege('authenticator','public.aigas_trial_ledger_reject_mutation()','EXECUTE')
        ) AS trigger_client_denied
        FROM pg_roles r WHERE r.rolname=current_user`);
      if (!posture || !posture.runtime_effective || !posture.role_limited
          || !posture.row_security_on || !posture.owns_no_aigas_table) return { state: 'PRIVILEGE_DENIED' };
      if (!posture.security_posture_ready) return { state: 'SCHEMA_MISSING' };
      if (!posture.trigger_client_denied) return { state: 'PRIVILEGE_DENIED' };
    }
    await client.query('COMMIT');
    return { state: row.kernel_schema === true ? 'READY' : 'SCHEMA_MISSING' };
  } catch (error) {
    const denied = ['42501', 'RUNTIME_ROLE_REQUIRED', 'RUNTIME_ROLE_INVALID', 'OWNER_DSN_REFUSED', 'RLS_NOT_ENFORCED'].includes(error?.code);
    return { state: denied ? 'PRIVILEGE_DENIED' : 'UNAVAILABLE' };
  } finally {
    if (client) {
      try { await client.end(); } catch {}
    }
  }
}

export async function transaction(work) {
  const client = await database().connect();
  try {
    await client.query('BEGIN');
    await activateRuntimeRole(client);
    await requireRlsPosture(client);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // A broken connection must not replace the original error and turn it into a false 500.
    try { await client.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    client.release();
  }
}
// Share the existing Human Gate lock with governance transitions that need to
// serialize even when RLS hides the tenant row from SELECT FOR UPDATE.
export function lockGovernance(db, tenantId) {
  return db.query("SELECT pg_advisory_xact_lock(hashtextextended('human-gate:' || $1,0))", [tenantId]);
}

// `set_config(..., true)` is transaction-local. Outside an explicit transaction it is
// discarded with the implicit transaction, so the next query would run unscoped while the
// caller believes it is scoped. SAVEPOINT is only valid inside a transaction block, which
// makes that mistake fail closed instead of silently dropping the tenant predicate.
async function requireTransactionBlock(db) {
  try {
    await db.query('SAVEPOINT aigas_scope_guard');
    await db.query('RELEASE SAVEPOINT aigas_scope_guard');
  } catch {
    throw new KernelError(503, 'TENANT_SCOPE_UNAVAILABLE', 'تعذر تأكيد نطاق المؤسسة داخل معاملة؛ لم تُنفذ العملية.');
  }
}
// Transaction-local tenant context for RLS policies on a least-privilege runtime role.
// Callers must have verified membership in this exact tenant first. The set values are
// read back so a pooler or driver that ignores set_config cannot produce a false scope.
export async function setTenantScope(db, tenantId, userId) {
  if (!isUuid(tenantId) || !isUuid(userId)) throw new KernelError(503, 'TENANT_SCOPE_UNAVAILABLE', 'تعذر تأكيد نطاق المؤسسة؛ لم تُنفذ العملية.');
  await requireTransactionBlock(db);
  const row = (await db.query(
    "SELECT set_config('aigas.tenant_id',$1,true) AS tenant_id,set_config('aigas.user_id',$2,true) AS user_id",
    [tenantId, userId],
  )).rows[0] ?? {};
  if (row.tenant_id !== tenantId || row.user_id !== userId) throw new KernelError(503, 'TENANT_SCOPE_UNAVAILABLE', 'تعذر تأكيد نطاق المؤسسة؛ لم تُنفذ العملية.');
}
// Actor-only scope, used before a tenant is selected (membership discovery). It still comes
// from the verified bearer token, never from a request body. The tenant GUC is explicitly
// cleared so an actor-scope query cannot inherit a previous tenant inside the same session.
export async function setActorScope(db, userId) {
  if (!isUuid(userId)) throw new KernelError(401, 'UNAUTHORIZED', 'يلزم حساب مستخدم موثّق.');
  await requireTransactionBlock(db);
  const row = (await db.query(
    "SELECT set_config('aigas.tenant_id','',true) AS tenant_id,set_config('aigas.user_id',$1,true) AS user_id",
    [userId],
  )).rows[0] ?? {};
  if (row.tenant_id !== '' || row.user_id !== userId) throw new KernelError(503, 'TENANT_SCOPE_UNAVAILABLE', 'تعذر تأكيد نطاق المؤسسة؛ لم تُنفذ العملية.');
}
// Current membership role for the transaction scoped actor. Used by memory ACL so
// a role change is observed from the database and not only from a cached grant.
// Returns a role name only, never a membership row.
export async function currentTenantRole(db, tenantId) {
  if (!isUuid(tenantId)) throw new KernelError(400, 'INVALID_WORKSPACE', 'حدد مؤسسة صالحة.');
  const row = (await db.query('SELECT public.aigas_actor_role($1) AS role', [tenantId])).rows[0] ?? {};
  return typeof row.role === 'string' ? row.role : null;
}
// When configured, refuse transactions on roles that bypass RLS. Production is
// fail-closed: the flag is required there regardless of whether it was set, so a
// deployment that forgot AIGAS_REQUIRE_RLS cannot silently run as the table owner.
export async function requireRlsPosture(db = database()) {
  const production = env('NODE_ENV') === 'production';
  if (env('AIGAS_REQUIRE_RLS') !== 'true' && !production) return;
  const posture = await connectionPrivilege(db);
  if (!posture.rlsEnforced) throw new KernelError(503, 'RLS_NOT_ENFORCED', 'اتصال قاعدة البيانات يتجاوز RLS؛ لم تُنفذ العملية.');
}
// Inspect the effective role of this transaction, including ownership or membership
// in a table-owning role. A missing catalog row fails closed.
export async function connectionPrivilege(db = database()) {
  const { rows: [row] } = await db.query(`SELECT NOT r.rolsuper AND NOT r.rolbypassrls
    AND current_setting('row_security') = 'on'
    AND NOT EXISTS (
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND left(c.relname, 6) = 'aigas_'
        AND c.relkind IN ('r', 'p')
        AND pg_has_role(r.oid, c.relowner, 'USAGE')
    ) AS enforced
    FROM pg_roles r WHERE r.rolname = current_user`);
  return Object.freeze({ rlsEnforced: row?.enforced === true });
}
