# Neon Migration Plan — R12.5 (not executed; approval required)

## Preconditions to obtain approval
1. Owner approves grouped actions in `APPROVAL-REGISTER.md`: snapshot creation, isolated restore verification, staging resume, production delta, login role creation.
2. Verify Neon plan/history: production `history_retention_seconds=21600` (6h) and zero existing snapshots. **Create a manual snapshot before any change** (`r12.5-production-pre-migration`), then verify restore by restoring it into a temporary branch and checking table count/seed state; keep snapshot until acceptance; temporary branch only for verification (delete/retain per owner decision).
3. Confirm production baseline still exactly `LIVE_BASELINE_TABLES` (31 tables) and no ops ledger before delta. Staging ledger must remain 58 APPLIED receipts ending 0062.
4. Connection string for migration runner must be unpooled (`DATABASE_URL_UNPOOLED`), host/database pinned via `--expected-host` / `--expected-database`, never printed. Owner/table-owner role is used only by migration runner; web runtime uses `aigas_app_login`.
5. Never copy staging/audit rows into production. Do not drop the production `pg_session_jwt` extension.

## Staging — close D11 (4 pending steps)
Verified locally: staging ledger is a fresh-order prefix ending 0062; missing files are exactly 0063–0066:
`0063_aigas_unified_trial.sql`, `0064_aigas_trial_risk_details.sql`, `0065_aigas_trial_approval_description.sql`, `0066_aigas_abuse_table_rls.sql`.

Command shape (after approval; substitute host from Neon without echoing DSN):
```bash
DATABASE_URL_UNPOOLED="<staging unpooled owner DSN from approved secret store>" \
node scripts/apply-migrations.mjs --mode resume --confirm-existing-ledger \
  --expected-host "<staging-compute-host>" --expected-database neondb
```
Post-check (read-only):
- `public` tables = 76, tables without RLS = 0, policies = 152, FORCE RLS = 18, ledger = 62 APPLIED ending 0066.
- `ops.aigas_migration_ledger` contains 0063–0066 APPLIED with matching sha256.
- `aigas_trial_assessments.details` and `aigas_trial_approvals.description` exist.
- `aigas_runtime` NOLOGIN NOSUPERUSER NOBYPASSRLS; `aigas_app_login` member with set_option=true, inherit=false.
- Run `audit-runtime-posture.mjs` (read-only) against staging using an explicitly named staging DSN var; verify client deny + runtime policies and no secrets in output.

## Production — close D9 (52 delta steps)
Live production matches the reviewed 31-table baseline; `DELTA_ORDER` has 52 steps from `0013` through `0066` (fresh-order suffix identical for 0030+).

Command shape (only after snapshot + verified restore + approval):
```bash
DATABASE_URL_UNPOOLED="<production unpooled owner DSN from approved secret store>" \
node scripts/apply-migrations.mjs --mode delta --confirm-live-baseline \
  --expected-host "<production-compute-host>" --expected-database neondb
```
The runner creates `ops.aigas_migration_ledger`, applies each SQL file and receipt atomically, supports failure retry, and refuses wrong target shape/host.

### Least-privilege login role (after delta creates `aigas_runtime`)
Generate a strong random password inside Neon/Render secret store (never print):
```sql
CREATE ROLE aigas_app_login LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS PASSWORD '<generated-in-secret-store>';
GRANT aigas_runtime TO aigas_app_login;  -- verify set_option=true, inherit_option=false
```
Verify: `SELECT current_user, rolsuper, rolbypassrls` after `SET ROLE aigas_runtime` on a test session; `aigas_app_login` owns no tables; runtime grants 70 tables per audit posture. Set production Node `DATABASE_URL` to the `aigas_app_login` connection string only after verification.

### Post-migration production acceptance (read-only)
- 76 tables, 0 tables without RLS, 152 policies, 18 FORCE RLS, 55 functions, 30 triggers, 167 indexes, 1259 constraints; extension list includes `pg_session_jwt` preserved.
- `aigas_runtime` exists with NOBYPASSRLS/NOSUPERUSER; `aigas_app_login` login role exists without ownership/superuser/bypassrls.
- Run `audit-runtime-posture.mjs` / `verify-runtime-rls.mjs` with production read-only posture; confirm 0 content table leakage to client roles.
- Start production Node and verify `/readyz/` 200 with database READY and new schema markers.

## Failure handling / resume
- A failed migration leaves its receipt FAILED and preserves earlier APPLIED rows; inspect error, fix environment/forward cause, rerun resume only with matching hashes and verified ledger shape (staging resume; production delta retry semantics via runner). Never delete migration rows or tables to force pass.
- If post-state differs from expected, stop traffic and follow `RECOVERY-PLAN.md`.

## Rollback compatibility
Migrations are forward-only/additive; rollback of the app does not roll back schema. If schema must be reverted, restore the pre-migration Neon snapshot/branch (below), not a destructive manual drop.
