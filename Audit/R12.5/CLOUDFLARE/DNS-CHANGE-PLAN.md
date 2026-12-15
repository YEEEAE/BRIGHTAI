# Cloudflare DNS / Edge Change Plan — R12.5 (not executed)

## Preconditions
- Production Node service exists, passes pre-DNS origin contract with the exact approved commit, and ENV/DB readiness verified.
- Owner approval recorded in `APPROVAL-REGISTER.md` (F). Cloudflare API/MCP not available to the agent; owner/operator executes with saved snapshot.

## 1. Capture current state (before any change)
- Export DNS zone records (apex/www CNAME/A target `brightai-4x39.onrender.com`, proxied status, NS, TXT).
- Export Worker routes (expected `brightai.live/*`, `www.brightai.live/*` -> `brightai-ga4-edge`; confirm `lab-public` is not deployed), Cache Rules, Redirect Rules, Transform/Origin Rules, SSL/TLS mode (Full Strict), minimum TLS, Always Use HTTPS, WAF/rate limits, Security headers config.
- Record current live headers and statuses in a timestamped snapshot (no secrets).

## 2. Prepare Worker
- Deploy the current repo worker `cloudflare/workers/ga4-injector` (tests/security-headers-edge.test.mjs passes locally: identical six headers to Node, GA4 injection/scrubbing, private no-store/noindex, lab path handling).
- Confirm it does not route lab/auth to the static site or audit candidate; `cloudflare/workers/lab-public` must not be active.
- Verify worker preserves Google OAuth navigation allowlist and GA4 host restrictions.

## 3. Target binding (after approval)
- Point apex and www hostnames (CNAME/Cloudflare custom domain) to the production Node service hostname (e.g. `<production-service>.onrender.com`), keeping Cloudflare proxy enabled.
- Keep TLS full strict and HTTPS enforcement; confirm origin certificate readiness.
- Purge cache for `/`, `/lab/*`, `/demo/*`, `/app/*`, `/auth/*` and purge Worker cache after binding.

## 4. Verification
- `curl -sS https://brightai.live/` public 200; all seven `/app/lab/*` 200 with no-store and canonical/robots correct; `/healthz/` 200; `/readyz/` 200 commit == approved SHA, release.consistent true; `/auth/sign-in/` not 404; API 401 unauthenticated; legacy `/lab/*` and `/demo/*` 301 to `/app/lab/*`.
- Security headers all six on public/private/404/5xx; private responses no-store/noindex; check no cross-user cache leakage by comparing responses with two sessions/cookies.
- Run `npm run verify:origin -- https://brightai.live --expect-commit=<SHA> --dns-target=<production-host> --require-dns` (verify CLI flags from script help), `npm run smoke:healthz -- --base https://brightai.live --expect-commit=<SHA>`, and SEO recrawl comparing 75 pages.
- Observe 24–48h: 5xx/404/auth failures/rate limits.

## 5. Rollback trigger/action
- If readiness commit mismatch, login loop, private cache leak, missing routes, or RLS failure: restore DNS/CNAME to `brightai-4x39.onrender.com` (static) and previous worker route config from snapshot. Keep static service alive until acceptance. See `ROLLBACK-PLAN.md`.
