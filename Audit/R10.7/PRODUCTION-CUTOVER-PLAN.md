# R10.7 — Production Cutover Plan (not executed)

**Status: NO-GO.** Nothing here has been run. Every step requires explicit owner authorization
naming the service, environment and change.

## Current facts

- `https://brightai.live` is a Cloudflare-fronted static build. `/healthz/`, `/readyz/`, `/app/*` and `/api/kernel/` return 404.
- The Node candidate `brightai-r51-audit` is alive and ready but runs commit `72050901` (built 2026-12-02) with the portal disabled.
- Production Neon (`young-frog` / `br-young-bird-b43proeb`) has 31 tables and 2 policies; the application needs 76 tables, 149 policies.
- Staging Neon (`rapid-smoke` / `br-cold-fog-be0qasyy`) is at schema head 0063; the application needs 0066.

## Preconditions (all must be true)

1. Staging accepted: 7/7 routes, 5/5 products, Google OAuth, real DB, trial lifecycle, entitlements, provider, kernel integration, zero leaks, zero simulation.
2. `AIGAS_RELEASE_SHA` updated to the exact commit to deploy (or unset), without disabling `AIGAS_REQUIRE_PINNED_RELEASE`.
3. Staging schema converged and its receipts recorded.
4. Production schema plan approved (see below).
5. Edge cache rules and headers reviewed for `/app/*` private no-store.
6. Rollback rehearsed on staging.

## Production schema options (owner decision)

- **A. Fresh production database + data migration.** Create a new Neon project/branch, apply 0001..0066, migrate the small existing production dataset, verify counts, then switch the service DSN. Safest for a 31 -> 76 table jump.
- **B. In-place convergence.** Apply the missing ~45 migrations on the existing production branch behind a snapshot. Higher risk: historical migrations may assume a clean baseline.
- **C. Keep the static site and postpone the app.** The app stays local/staging only. No production claim.

Option A is recommended; B needs a full per-migration rehearsal first; C remains the honest fallback.

## Ordered cutover (after approval)

1. Freeze writes; take a named Neon snapshot.
2. Deploy the approved commit to `brightai-r51-audit`; wait for `/readyz/` to report the new commit with portal READY.
3. Run the smoke matrix against the service URL (9 private routes 302, API 401, 5 products with a real session).
4. Point `brightai.live` DNS to the service per `docs/ORIGIN-CONTRACT.md`; keep the static origin intact for rollback.
5. Verify edge headers, cache and the 410/301 legacy matrix.
6. Monitor `/readyz/`, auth failures and 5xx for 60 minutes.

## Do not

- Do not disable the release pin to force a build.
- Do not point staging at production data.
- Do not run DDL on production without a named snapshot and a written approval.
