# Neon Recovery Plan — R12.5

## Current recoverability facts (live)
- Production `young-frog-60183055` / `production`: zero manual snapshots, `history_retention_seconds=21600` (6 hours), branch `protected=false`.
- Staging has an older manual snapshot `snap-misty-block-bef0av39` (r4-staging-before-0062, 2026-12-06) and 6h history; audit has no snapshots.
- Local rehearsal proved schema migration fresh/delta/resume/failure recovery, not cloud restore. Cloud restore is **NOT YET VERIFIED**.

## Required before approved migration
1. Create manual snapshot on production (`r12.5-production-pre-migration`) and keep it until acceptance + 7 days (owner decision).
2. Restore that snapshot into a temporary branch; verify it opens and shows 31 baseline tables and expected data footprint (read-only counts, no customer data printed). Record LSN/timestamp.
3. Verify point-in-time restore window and test a restore of the temporary branch to the snapshot timestamp; then dispose/retain temp branch per owner policy.
4. Confirm restore target is a disposable/test branch, never production, and no customer data is copied to audit/staging.

## Recovery scenarios
### A. Delta migration fails midway
- Stop. Do not run ad hoc DDL. Read `ops.aigas_migration_ledger` status and failing SQL error.
- Failed step transaction rolled back by runner; earlier steps remain. If transient/environment fixable, rerun approved runner/resume path with matching hashes.
- If schema integrity uncertain or repeated failure: restore production branch from the pre-migration snapshot to a new branch, verify 31 baseline tables + auth config + no data loss, then decide cutover/retry with owner.

### B. Migration applied but production Node fails readiness/rollout
- Keep DNS/static rollback available (CNAME to brightai-4x39) and set `AIGAS_APP_ENABLED=false` per rollback plan if portal must close.
- Diagnose from `/readyz/` fixed keys; do not log DSNs. Since migrations are additive/forward-only, app can stay on previous static while fix is prepared; do not drop tables or delete data to fail back.
- If a schema defect is confirmed, restore the pre-migration snapshot to a production replacement branch only with owner approval, after verifying auth users/config and table counts.

### C. Cloud restore verification checklist
- Neon project/branch state ready; identity matches expected branch/project id.
- `public` table count and `aigas_*` RLS coverage match expected pre-change state (31 for pre-migration production, 76/0 no-RLS for post-migration).
- `neon_auth."user"` count matches recorded pre-change count (production currently 0).
- `ops.aigas_migration_ledger` count/head matches expected (absent pre-migration; 62 APPLIED post 0066 when target has fresh ledger; production delta ledger has delta steps).
- Do not expose snapshot dumps or SQL output containing personal data in reports.

## RPO / RTO
- RPO bound by 6h history/snapshot creation time; snapshot immediately before migration reduces RPO to 0 for pre-migration state.
- RTO not yet measured; restore rehearsal required before approval. Record measured duration in `MIGRATION-REHEARSAL.json` / future evidence.
