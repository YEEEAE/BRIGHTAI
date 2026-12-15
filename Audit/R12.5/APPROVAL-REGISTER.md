# Approval Register — R12.5 (single grouped request)

The agent is authorized only for local edits/tests/read-only discovery. The following external actions need **explicit owner approval** per the project instructions. Nothing below was executed.

## Requested approval bundle

### Bundle 1 — Release + Staging (P1)
- **A1:** commit and push the approved local working tree to main (records full SHA).
- **B1:** create/verify a fresh staging snapshot, apply pending migrations 0063–0066 to Neon staging project `rapid-smoke-85386515` (58→62 receipts), create/update staging release env `AIGAS_RELEASE_SHA` to the approved SHA (or remove; keep `AIGAS_REQUIRE_PINNED_RELEASE=true`), deploy approved HEAD to Render `brightai-auth-staging` (srv-dc95jn8m7kps73fek4ng), and verify seven `/app/lab/*` routes 200, readiness ready, 0 no-RLS tables.
- **Not approved by this bundle:** any production DNS/DB change.

### Bundle 2 — Production database (P0)
- **C1:** create Neon production snapshot `r12.5-production-pre-migration` on `young-frog-60183055` / `br-young-bird-b43proeb`; restore into a temporary branch to prove restore, verify 31 baseline tables and auth config; keep snapshot.
- **C2:** apply 52-step delta migration (`DELTA_ORDER`, 0013–0066) to production with `--mode delta --confirm-live-baseline` and expected host/database pinning; verify 76 tables, 0 no-RLS, 152 policies, 18 FORCE, runtime role, ledger.
- **C3:** create least-privilege login role `aigas_app_login` (LOGIN NOINHERIT NOBYPASSRLS) granted `aigas_runtime`, generate password in secret store only, verify privileges; store production `DATABASE_URL` in Render dashboard only.
- **Blast radius:** production database schema; no data deletion; no copy of staging/audit data. **Rollback:** pre-migration snapshot/temp branch restore; forward-only receipts remain; app stays on static until cutover.

### Bundle 3 — Production Node origin (P0)
- **A2/3:** create independent Render Node web service `brightai-production` (id plan/region per owner; do not repurpose `brightai-r51-audit`), update `render.yaml` canonical service name in the approved release commit, configure env per `ENVIRONMENT-READINESS.json` (secrets entered in dashboard, never printed), set `AIGAS_RELEASE_SHA` to approved 40-char SHA (or remove relying on `RENDER_GIT_COMMIT`) atomically, set `AIGAS_REQUIRE_PINNED_RELEASE=true`, `AIGAS_REQUIRE_CANONICAL_ORIGIN=true`, `AIGAS_GOOGLE_OAUTH_ENABLED=true`, no `BRIGHTAI_STAGING_ORIGIN`, deploy approved commit; verify on its onrender host: `/healthz/` 200, `/readyz/` 200 commit==SHA, seven routes 200/no-store, legacy 301, APIs 401, headers present.
- **Rollback:** delete/suspend new service; static BRIGHTAI remains live until Bundle 4.

### Bundle 4 — Cloudflare domain cutover (P0)
- **D1:** after Bundle 3 passes pre-DNS checks, snapshot DNS/Worker/rules; deploy current `cloudflare/workers/ga4-injector` (and ensure temporary `lab-public` is not active); switch apex/www to the production Node origin with proxy + TLS full strict; purge cache; verify headers/cache isolation/SEO/redirects/SSL; run origin contract and smoke scripts.
- **Rollback:** restore CNAME to `brightai-4x39.onrender.com` and previous worker routes/config.

### Bundle 5 — Real OAuth + decisions (P0/P1)
- **E1:** owner manually completes real Google OAuth test on https://brightai.live with an authorized account after Bundle 4; capture real evidence (no fixtures counted). Owner confirms Google Console redirect URI matches Neon Auth callback.
- **F1:** owner decisions for `AIGAS_TRIAL_OPERATIONS` (extended vs unset), production AI provider (remain fail-closed until R12.6 private HTTPS approval), and removing legacy unused secrets from static `BRIGHTAI` service.

## Decision state
- **APPROVED:** none of the above; local work only.
- **PENDING:** Bundles 1–5.
- Use approval wording that names the bundles/items; no implicit authorization is assumed.
