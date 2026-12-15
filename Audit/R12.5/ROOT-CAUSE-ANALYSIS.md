# Root Cause Analysis — R12.5

## D8 — Production static origin
- **Cause:** apex/www custom domains and proxied DNS point to Render static `srv-d7m5bcjbc2fs73826v20`. That service publishes `dist/client` only; it never starts `scripts/server.mjs`, so SSR lab/auth/API/health surfaces are absent (404), legacy static `/lab/*` remains reachable 200, and only `nosniff` is emitted by the static host.
- **Not a stale build:** autoDeploy published current HEAD `6ad2af24575aaf2632c4f8191bdb04f5319df41a` as static at 18:47Z; a newer static deploy cannot fix the origin type.
- **Fix path:** independent production Node service + approved pinned release + production env + Cloudflare cutover/worker (APPROVAL-REGISTER D/F).

## D9 — Production schema/runtime gap
- **Cause:** Neon production branch never received the delta migrations 0037–0066; live query shows 31 baseline tables, 2 policies, no `aigas_runtime`, no ops ledger. Audit/staging already contain the trial/recovery/agent tables.
- **Semantic diff:** 45 missing tables, 7 baseline tables with missing columns, 511→1259 constraints, 75→167 indexes, 10→55 functions; production extra extension `pg_session_jwt` must be preserved.
- **Runtime role:** must be created by the delta (0025) plus a separate least-privilege login role `aigas_app_login` member of `aigas_runtime` with SET option true/inherit false; never point `DATABASE_URL` at `neondb_owner`.
- **Rehearsal proves plan:** local PG18 fresh/delta/resume/failure-recovery PASS with 76 tables, 0 tables without RLS, 18 FORCE, 16 negative checks.

## D10 — Staging lab 404
- **Cause:** staging Render service runs commit `69e872cc…` from 2026-12-10, before the R10.6/R10.7 lab SSR/auth integration. README/probes show `/app/lab/` 404 with old headers; `/healthz` and `/readyz` 200. Current HEAD locally serves all seven routes 200.
- **Fix path:** apply 0063–0066 (D11) then deploy approved HEAD to staging with updated release identity; verify routes, readiness, DB parity.

## D11 — Staging two tables without RLS
- **Cause:** staging migration ledger stops at 0062 (58 receipts); 0066 RLS backfill is not applied. Affected tables are abuse/system metadata without a tenant column:
  - `aigas_trial_rate_limits`: only reachable through SECURITY DEFINER function; 0066 adds RLS + restrictive client deny.
  - `aigas_trial_auth_events`: append-only abuse telemetry; 0066 adds RLS + restrictive client deny + INSERT-only runtime policy.
- **Additional finding fixed locally:** readiness previously checked only revocation/trial workspace/retention markers, so staging answered 200 READY despite missing 0064/0065/0066. `db.mjs` now requires all these markers and policies when portal enabled, returning SCHEMA_MISSING/blocked.

## D12 — Dependency advisory chain
- **Cause:** transitive `css-what@7.0.0` via `astro > svgo > css-select` matched three GHSA advisories (code injection / stack exhaustion); npm reported five moderate entries across the chain. npm's suggested "fix" was a major downgrade of Astro, not applied.
- **Fix:** `overrides.css-what = 8.1.0` (compatible Node >=20.19; project 22.23.5). `npm audit` now reports 0; build (uses svgo on assets) and full suite pass. No --force, no assertion weakening.

## Release provenance `RELEASE_SOURCE_UNVERIFIED:release_sha_mismatch`
- **Cause:** manual Render dashboard variable `AIGAS_RELEASE_SHA` is stale relative to a new commit (candidate retains b17c3753 while HEAD is 6ad2af24575a). `scripts/build-version.mjs` correctly fails closed when an operator claim disagrees with the checked-out commit; `server.mjs` also refuses an artifact whose commit differs from the claim.
- **Fix (operational):** at release time set `AIGAS_RELEASE_SHA` to the exact approved 40-char commit or remove it and rely on Render-injected `RENDER_GIT_COMMIT`. Do not weaken verification. Verify equality across Git commit, Render deploy, version.json build metadata, and /readyz runtime identity.

## Remaining root cause of acceptance failure
Everything above that remains open is gated by missing owner authorization for external mutations (D8, D9, D10, D11), not by unapplied local code. Local Gate A is PASS; external Gates B–F are blocked.
