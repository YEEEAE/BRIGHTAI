# Cutover Plan — R12.5 (prepared, NOT executed)

Order: Bundle 1 (release+staging) → Bundle 2 (production DB) → Bundle 3 (production Node) → Bundle 4 (Cloudflare) → Bundle 5 (real OAuth acceptance).

## 0. Release candidate
1. Owner reviews local diff, commits and pushes; capture full 40-char SHA `<SHA>`. Confirm clean tree.
2. Update `render.yaml` canonical Node service name to the new production service name in the approved commit (do not point canonical name at audit).
3. Confirm `AIGAS_RELEASE_SHA` equals `<SHA>` on the production service (or remove variable; `RENDER_GIT_COMMIT` remains mandatory claim). Never use a short SHA or stale value.

## 1. Staging closure (D10/D11)
1. Verify staging ledger 58 APPLIED end 0062; create fresh snapshot; run approved resume 0063–0066 with expected host/database; verify 76 tables, 0 no-RLS, 152 policies, 18 FORCE.
2. Deploy `<SHA>` to `brightai-auth-staging` with `AIGAS_RELEASE_SHA=<SHA>` (or unset) and `AIGAS_REQUIRE_PINNED_RELEASE=true`; wait for `/readyz/` 200 commit=<SHA>.
3. Verify seven routes 200 with session/public behavior, auth/account routes, APIs contract, local no-store/noindex headers. Staging Google uses shared provider; do not record it as production Google proof.

## 2. Neon production closure (D9)
Follow `NEON/MIGRATION-PLAN.md`: snapshot + restore-verify → delta 52 steps with host/database pinning → verify schema/RLS/runtime → create `aigas_app_login` (secret in store) → set production Node `DATABASE_URL` to that login role only. Keep `pg_session_jwt`. No data copy/deletion.

## 3. Production Node (D8 part 1)
1. Create independent `brightai-production` service (not audit). Build `npm ci && npm run build`; start `npm start`; health `/readyz/`; autoDeploy off; plan/region per owner.
2. Configure env from `ENVIRONMENT-READINESS.json`: `AIGAS_APP_ENABLED=true`, `AIGAS_REQUIRE_RLS=true`, `AIGAS_DB_RUNTIME_ROLE=aigas_runtime`, `AIGAS_REQUIRE_PINNED_RELEASE=true`, `AIGAS_REQUIRE_CANONICAL_ORIGIN=true`, `AIGAS_GOOGLE_OAUTH_ENABLED=true`, `AIGAS_HEALTH_AUTH_PROBE=true`, `AIGAS_API_ORIGINS` includes brightai.live/www (+ production onrender for pre-DNS), new trial secrets, new `AIGAS_SC_CONTEXT_KEY`, `AIGAS_RELEASE_SHA=<SHA>` or unset, **no** `BRIGHTAI_STAGING_ORIGIN`.
3. Optional only per owner: `AIGAS_TRIAL_OPERATIONS=extended`. Keep AI provider vars unset (fail-closed) until R12.6 approval.
4. Deploy and verify pre-DNS on production host:
```bash
curl -sS https://<production-host>/healthz/ | jq -e '.status=="ok" and .commit=="<SHA>"'
curl -sS https://<production-host>/readyz/ | jq -e '.status=="ready" and .state=="ready" and .commit=="<SHA>" and .release.consistent==true and .dependencies.database=="READY" and .dependencies.auth=="READY"'
for p in /app/lab/ /app/lab/firewall/ /app/lab/risk-engine/ /app/lab/human-gate/ /app/lab/ledger/ /app/lab/secure-chat/ /app/lab/kernel/; do curl -sS -o /dev/null -w "%{http_code} $p\n" "https://<production-host>$p"; done
curl -sS -D - -o /dev/null https://<production-host>/auth/sign-in/ | head -20
curl -sS -o /dev/null -w "%{http_code} %{redirect_url}\n" https://<production-host>/lab/
```
All seven 200/no-store/index-follow; auth routes not 404; legacy 301; readiness commit matches; headers all six; no secret in body/logs.

## 4. Cloudflare cutover (D8 part 2)
Follow `CLOUDFLARE/DNS-CHANGE-PLAN.md`: snapshot, deploy current worker, bind apex/www to production Node host (proxied, TLS full strict), remove lab-public, purge cache.

## 5. Post-cutover acceptance
1. Run `npm run verify:origin -- https://<production-host> --expect-commit=<SHA> --dns-target=<production-host> --require-dns` and smoke scripts against https://brightai.live.
2. Verify all seven official routes, legacy 301s, public SEO 75 pages/canonicals/robots/sitemap/llms, security headers on public/private/404/5xx, private no-store/noindex and two-session cache isolation, APIs 401 unauthenticated.
3. Owner runs real Google OAuth on https://brightai.live with authorized account; verify direct redirect (no intermediate login), callback, session cookie, 48h trial provisioning, five products + Kernel, deterministic operations + Neon persistence/Ledger, profile/settings, logout/re-login preserving trial window, unauthorized denial after logout, mobile. Capture evidence in AUTH/BROWSER.
4. Observe 24–48h (errors, auth failures, DB pool, latency, cold starts, rate limits, GA4 journey without tokens/PII).

## Expected downtime / verification window
- Expected downtime: minutes of DNS propagation; keep static service live as rollback target.
- Verification window: immediate smoke + 24–48h monitoring before final acceptance.
- Kill/rollback triggers and steps in `ROLLBACK-PLAN.md`; no schema deletion during rollback.
