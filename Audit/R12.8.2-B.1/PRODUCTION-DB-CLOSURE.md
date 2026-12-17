# R12.8.2-B.1 — Production Database Security Closure

**Scenario:** `AIGAS-PRODUCTION-DB-SECURITY-E2E-001`
**Status:** DONE — production migration applied and independently verified
**Date:** 2026-12-18
**Repository commit:** `d8ac9ecc899511a7f61a8a7ec6ec1ccd64990cf0`
**Owner approval:** «نفذ الخطة» after the exact R12.8.2-B.1 approval request (2026-12-17/18)

## 1. Confirmed production target
- Neon organization: `org-weathered-leaf-02280732`
- Neon project: `young-frog-60183055` — «AIGAS Kernel» (PostgreSQL 18.7, `aws-us-east-2`)
- Branch: `br-young-bird-b43proeb` — `production` (default/primary)
- Database: `neondb` (compute `ep-quiet-resonance-b4ad4356`)
- Render service: `srv-dcgqkp8n74is73flf1dg` — `brightai-production`
- Production commit before change: `a6fe1440fd49135025ea9806247d3524a34f3027`
- No connection strings, passwords, tokens or customer data were printed or stored.

## 2. Original production database condition
- 52 migration receipts `0013…0066`; all 52 SHA-256 hashes matched the repository exactly (aggregate MD5 `bc3c1e488fd90b87f91ab8ed22027ec8`), so there was no schema drift through 0066.
- **Missing migrations:** `0067_aigas_contract_events.sql`, `0068_aigas_groq_budget.sql`, `0069_aigas_security_hardening.sql`.
- 76 `aigas_*` tables; RLS enabled on all; 0 tables with RLS disabled; 18 FORCE RLS; 63 tables with a restrictive `aigas_client_deny`; **13 tables missing `aigas_client_deny`**.
- `aigas_trial_ledger_reject_mutation()` was executable by `authenticated`, `anonymous`, `authenticator` (PUBLIC default EXECUTE).
- `authenticated`/`anonymous`/`authenticator` held zero table privileges on all `aigas_*` tables; no default client ACLs.
- Existing production data: 3 tenants, 3 Auth users, 3 memberships, 3 trial workspaces, 4 trial sessions, 81 trial ledger events.

## 3. Runtime role architecture (before and after)
- **Login role:** `aigas_app_login` — LOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION; member of `aigas_runtime` with `SET TRUE` only; no direct `aigas_*` table grants; not a member of `neondb_owner`.
- **Effective runtime role:** `aigas_runtime` — NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOLOGIN; owns zero AIGAS tables; activation uses transaction-local `SET LOCAL ROLE aigas_runtime` inside `BEGIN…COMMIT`.
- **Unchanged by this phase:** no roles were created, altered, or granted outside the migration statements; ownership remains `neondb_owner`.
- **Verified after change:** the new production readiness gate (commit `d8ac9ecc8`) returned `status=ready` only because the real production connection passed: runtime role config present, login role not privileged/owner, effective role restricted, `row_security=on`, 0069 client-deny posture present, and trigger/client privilege revocation present.

## 4. Migration execution status
Applied in order, each in its own atomic transaction with the `ops.aigas_migration_ledger` receipt inserted in the same transaction; `lock_timeout=5s`, `statement_timeout=60s`:

| Migration | SHA-256 | Status | Applied at (UTC) |
|---|---|---|---|
| `0067_aigas_contract_events.sql` | `bdf9ba93d168121c152e04569a46bd3f9499b7e3e8f2f30615cef4ac3fbc865d` | APPLIED | 2026-12-17T21:44:53.599Z |
| `0068_aigas_groq_budget.sql` | `981454a1963c5720d7924ef9b3ffd3dd4a1c92f7eb59d1dcb373fa8d9c905319` | APPLIED | 2026-12-17T21:45:58.099Z |
| `0069_aigas_security_hardening.sql` | `55a4b8c1ce7bd25611dadd8eb03f303e7d2d3e0165e7ac6cea6d273e6779b721` | APPLIED | 2026-12-17T21:46:57.777Z |

- Migration ledger now has **55 rows**, all `APPLIED`; no FAILED rows.
- `0067` added `original_read_only_until` (nullable) and the two new contract tables; `0068` added two new budget tables; `0069` added 17 missing restrictive policies and revoked client trigger execution.

## 5. Security policy verification (actual catalog)
- `aigas_*` tables: **80** (76 + 4 new) — `rls_off = 0`.
- FORCE RLS: **18** tables (unchanged); Secure Chat content tables remain FORCE RLS.
- `aigas_client_deny`: **80/80** tables, all RESTRICTIVE, `FOR ALL TO PUBLIC`; **0** non-conforming policies (USING and WITH CHECK contain `CURRENT_USER` and the `authenticated`/`anonymous`/`authenticator` deny list).
- `aigas_trial_ledger_reject_mutation()` EXECUTE: `authenticated=false`, `anonymous=false`, `authenticator=false`.
- New table privileges: `aigas_runtime` has **no** SELECT/INSERT/UPDATE/DELETE on `aigas_billing_operators`, `aigas_contract_events`, `aigas_groq_account`, `aigas_groq_usage`.
- New functions: `aigas_apply_contract`, `aigas_groq_reserve`, `aigas_groq_finish` are executable by `aigas_runtime` and **not** by client roles.
- `authenticated`/`anonymous` table grants on `aigas_*`: **0**.
- New tables contain 0 rows; no business data was created or modified.

## 6. Readiness gate correction
- Local source change (`src/server/kernel/db.mjs`, commit `d8ac9ecc8`) closes the readiness/probe gap:
  - Production portal readiness now requires `AIGAS_DB_RUNTIME_ROLE` and rejects a privileged or owner login role.
  - `activateRuntimeRole` rejects login roles with SUPERUSER/BYPASSRLS/CREATEDB/CREATEROLE/REPLICATION or AIGAS table ownership.
  - Portal readiness checks effective runtime role, `row_security=on`, non-ownership, 0069 client-deny policy definitions for every `aigas_*` table, client trigger EXECUTE revocation, and required legitimate runtime function/table privileges.
  - Local proof: schema at 0066 returns `SCHEMA_MISSING`; schema at 0069 returns `READY`. Existing health/readiness suites updated and passing.
- Deployed after migration via commit/push (Render auto-deploy): production `/readyz/` returned `200 ready` with:
  - `commit = d8ac9ecc899511a7f61a8a7ec6ec1ccd64990cf0`
  - `dependencies.database = READY`, `auth = READY`, `portal = ENABLED`
  - `release.consistent = true`, `service.id = srv-dcgqkp8n74is73flf1dg`.

## 7. Owner-approved operations
1. Recovery preparation: snapshot request was refused by Neon (`snapshots limit exceeded`); created an equivalent no-compute recovery branch `r12.8.2-b.1-pre-0067` (`br-morning-voice-b42a3zmr`) at parent LSN `0/3B9DD30`, timestamp `2026-12-17T21:42:20Z`, state `ready`. Existing manual snapshot `snap-misty-block-b4wxsmb8` and 6-hour PITR window remain available.
2. Applied 0067, 0068, 0069 atomically with ledger receipts on production.
3. Verified production catalog and readiness, then committed/pushed readiness correction `d8ac9ecc8` and waited for Render production deployment.
4. No Render environment variables, roles, DNS, Cloudflare, OAuth or AI provider configuration were changed.

## 8. Recovery capability and rollback
- **Verified capability:** Neon PITR history window `21600s` (6h), manual snapshot `snap-misty-block-b4wxsmb8`, and pre-migration recovery branch `br-morning-voice-b42a3zmr` at LSN `0/3B9DD30`.
- **Failure before commit:** each migration transaction rolls back atomically (including ledger row).
- **Post-commit rollback:** if required, create a new branch from the pre-migration recovery point for diagnosis/selective recovery; do not overwrite production routinely. Narrow reverse SQL is available for `0069` (remove only the newly added `aigas_client_deny` policies and restore the prior function ACL) and for `0067`/`0068` (new objects are empty); restoration of the pre-0067 branch is the last resort and must preserve post-migration customer data by export/merge rather than raw overwrite.

## 9. Application availability and operational evidence
- Before deploy: `/healthz/` 200 and `/readyz/` 200 on old commit; no downtime observed during migration transactions.
- After deploy: `/healthz/` 200 (`commit=d8ac9ecc8`), `/readyz/` 200 ready, home `/` 200, `/products/firewall/` 200.
- Data counts preserved exactly: tenants 3, Auth users 3, memberships 3, trial workspaces 3, sessions 4, trial ledger 81; `contract_events=0`, `groq_account=0`, `groq_usage=0`.

## 10. Remaining risks and limits
- Render MCP remains `unauthorized`; dashboard environment values were not directly read. Production readiness on committed code verifies the effective runtime posture, and `render.yaml` defines `AIGAS_REQUIRE_RLS=true` / `AIGAS_DB_RUNTIME_ROLE=aigas_runtime`; owner should confirm dashboard values remain as declared.
- Existing production `aigas_client_deny` definitions on older tables include an extra `aigas_app_login` deny entry; all are restrictive and conform to the required client deny semantics. New policies from 0069 follow the 0025 definition; no weakening.
- Specialist sign-off for external AI processing remains outside this assignment and was not fabricated; customer payload class stays `NOT_APPROVED`.
- Snapshot creation was unavailable due plan snapshot limit; recovery relies on the verified pre-0067 branch and 6h PITR. Consider retaining the branch until owner accepts closure.

## 11. Final acceptance decision
- **B-01 (Migration 0069 not applied): CLOSED** — applied with 0067/0068 prerequisites, ledger recorded, catalog verified.
- **B-02 (production runtime role not verified): CLOSED** — restricted login/effective role verified via production catalog and the deployed fail-closed readiness gate.
- **Phase R12.8.2-B.1 decision: GO** for database security closure.
- This does not declare overall BRIGHT AI production security readiness or close the separate specialist AI-processing sign-off.
