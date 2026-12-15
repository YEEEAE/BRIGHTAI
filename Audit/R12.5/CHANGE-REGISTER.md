# Change Register — R12.5 (local only)

No external or production change was executed.

| # | File(s) | Change | Reason | Verification |
|---|---|---|---|---|
| 1 | `package.json`, `package-lock.json` | `overrides.css-what = 8.1.0` | Close D12 advisory chain without downgrading Astro | `npm audit` 0 vulnerabilities (was 5 moderate); `npm run build` exit 0 (75 pages); `npm run typecheck` 0 errors; full suite PASS |
| 2 | `src/server/kernel/db.mjs` | Readiness requires 0064 risk-details column, 0065 approval description, 0066 RLS/client-deny/append policy on abuse tables when portal enabled | Prevent false READY on incomplete schema (observed staging at 0062) | New/extended tests in `tests/healthz.test.mjs` cover each missing marker → 503 blocked/SCHEMA_MISSING; complete markers → 200 ready |
| 3 | `tests/healthz.test.mjs` | Added portal readiness incomplete/complete schema tests | Regression protection for the readiness fix | 14/14 tests pass |
| 4 | `tests/node-readiness.test.mjs` | Stub updated to include new required schema markers (assertions unchanged) | Keep existing JWKS/release-claim coverage aligned with stricter schema contract | Full suite 994 tests / 965 pass / 0 fail / 29 skip |
| 5 | `Audit/R12.5/**` | R12.5 evidence, plans, approvals, scorecard | Traceability and approval gate | Files reflect only observed evidence; NOT-RUN items explicit |
| 6 | `.agents/mind/01-mind-latest.md` | Compact current state + ledger entry | Continuity rule | n/a |

Local probes after changes:
- Built local server (no DB): `/` and seven `/app/lab/*` routes 200; `/auth/sign-in/` 302; `/lab/` and `/demo/governance/` 301; `/healthz/` 200 commit=6ad2af24575aaf2632c4f8191bdb04f5319df41a; `/readyz/` 503 without DB.
- Local screenshots: `BROWSER/screenshots/local-home-1440.png`, `local-lab-1440.png`, `local-lab-390.png`.
