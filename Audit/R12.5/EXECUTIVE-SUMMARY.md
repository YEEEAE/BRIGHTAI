# R12.5 — Production Activation & Infrastructure Closure

**Status: LOCAL PREPARATION PASS · PRODUCTION ACCEPTANCE 0/100 · BLOCKED ON EXPLICIT OWNER APPROVAL**

## What was executed locally and verified
- Closed D12: pinned `css-what` override 8.1.0; `npm audit` now reports **0 vulnerabilities** (previously 5 moderate). No `--force`, no Astro downgrade. Build, typecheck and tests pass.
- Hardened `/readyz/`: portal readiness now requires 0064 risk-details column, 0065 approval description and 0066 RLS/client-deny/append policy on abuse tables. This removes the false-READY behavior observed on staging (which still reports 200 under old code despite missing schema).
- Full regression: **994 tests / 965 pass / 0 fail / 29 skipped** (exit 0). Build exit 0 (75 public pages in sitemap/llms). Typecheck 0 errors. PG18 migration rehearsal PASS (76 tables, 0 no-RLS, 16 negative probes, fresh/delta/resume/failure recovery). Local server serves all seven `/app/lab/*` 200, legacy 301, health 200, ready 503 without DB, full security headers.
- Live discovery completed with read-only tools: Render static remains the production origin; candidate Node on audit DB is older (b17c3753) and staging (69e872cc) 404s; Neon production still 31 tables/no `aigas_runtime`, staging ends at 0062 with two no-RLS abuse tables, audit is at 0066.

## What remains blocked (external mutations require explicit approval)
1. **D8 P0:** create/bind independent production Node service (not audit) with approved pinned commit/env, and cut over Cloudflare DNS + current edge worker.
2. **D9 P0:** snapshot/restore-verify Neon production, apply 52-step delta migration 0013–0066, create least-privilege `aigas_app_login` member of `aigas_runtime`.
3. **D10/D11 P1:** snapshot + apply 0063–0066 on staging then deploy approved HEAD; verify seven routes and 0 no-RLS.
4. **D12 verify on production Node** after deploy.
5. **Real Google OAuth & real customer journey:** NOT TESTED; requires production origin + owner Google consent. Local fixture runs are not counted.
6. **AI runtime boundary preserved:** local Ollama `qwen3.5:4b` result from R12.4 retained; production provider remains fail-closed/not approved; no localhost from Render.

No git push, Render deploy/env change, Neon migration/branch/snapshot, DNS/Cloudflare change, or Google config change was performed. See `APPROVAL-REGISTER.md` for the single grouped approval request.
