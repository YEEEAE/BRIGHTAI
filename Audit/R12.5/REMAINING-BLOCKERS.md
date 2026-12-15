# Remaining Blockers — R12.5

## P0
1. **D8 — Production static origin.** No production Node service exists; brightai.live apex/www point to Render static. Needs Bundle 3 + 4 approval/execution.
2. **D9 — Production DB schema/runtime role.** 31 tables vs expected 76; no `aigas_runtime`; no snapshot/restore rehearsal. Needs Bundle 2 approval/execution.

## P1
3. **D10 — Staging lab 404.** Old build 69e872cc; needs approved deploy after migrations.
4. **D11 — Staging 2 tables without RLS.** 0063–0066 pending; 0066 rehearsed PASS locally; new readiness fails closed until applied.

## Verification/acceptance gaps (not yet tested)
5. **Real Google OAuth** on production: NOT TESTED; owner Google consent needed; production Neon provider config verified read-only.
6. **Cloudflare edge**: MCP unavailable; live headers lack CSP/HSTS/etc; Worker source passes local tests but deployment/attachment not verified; DNS/rules snapshot must be exported before cutover.
7. **Customer journey / five products / Kernel / 48h trial / logout re-login**: blocked by production origin; all NOT TESTED in production.
8. **D12 production build verification**: local npm audit 0/build PASS; must rerun on approved production release service.
9. **Observability**: no production Node runtime; Sentry/PostHog env absent; GA4 edge not verified live; 24–48h stability not proven.
10. **AI runtime boundary**: local Ollama `qwen3.5:4b` result preserved from R12.4; production provider NOT APPROVED and Secure Chat remains fail-closed (no localhost from Render; needs private HTTPS gateway in R12.6). Do not claim full production lab until provider approved and verified.

## Non-blocking hygiene
- Static Render service still carries unused legacy secrets (`GEMINI_API_KEY`, `GROQ_API_KEY`, etc.) and `deepseekai_MODEL`; remove under Bundle 5 approval after cutover; do not print values.
- Production Neon branch `protected=false` and no manual snapshots; enable protection/retention policy per owner (Bundle 2).
- Temporary `cloudflare/workers/lab-public` source remains in repo; do not deploy; remove/archive after cutover.
