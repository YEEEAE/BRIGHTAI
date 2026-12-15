# Security Acceptance — R12.5

## Verified locally
- **D12 closure:** override `css-what@8.1.0`; `npm audit` = 0 vulnerabilities (was 5 moderate). No `--force`, no Astro downgrade. Build/typecheck/full suite pass.
- **Headers:** local and candidate Node emit CSP/HSTS/XFO/Referrer/Permissions/nosniff; `tests/security-headers-edge.test.mjs` proves worker/Node parity; local smoke has full headers.
- **Cache isolation local/candidate:** `/app/*` and `/auth/*` carry private no-store + CDN-Cache-Control no-store + noindex; API 401 private no-store on candidate.
- **Origin contract:** tests prove one canonical Node origin, static origin blocked, commit/readiness identity required; `build-version` fails closed on stale/mismatched SHA and dirty tree.
- **Readiness fail-closed:** new schema marker checks return 503 blocked/SCHEMA_MISSING when 0064–0066 are absent (previously false ready).
- **RLS/posture:** PG18 rehearsal 76 tables, 0 no-RLS, 16 negative probes PASS; audit live 152 policies, 0 no-RLS; staging gap identified (2 tables).
- **No secrets in reports/screenshots/logs:** env names only; no secret values printed or stored; local screenshots contain only public UI.

## Open / not verified
- Production real Google OAuth, session lifecycle, tenant isolation after migration, cache isolation at live Cloudflare edge, headers on live brightai.live, production RLS/runtime role, live Sentry/PostHog/GA4 events: **NOT TESTED / BLOCKED** until approvals executed.
- Live apex currently lacks HSTS/CSP/XFO/Referrer/Permissions headers and returns public cache headers on static 404s; low immediate data risk because static has no sessions, but must be closed before accepting customer traffic.
- No exhaustive penetration test or ASVS claim; no exploitability finding established for the fixed css-what chain.
