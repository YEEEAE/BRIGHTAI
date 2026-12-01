# BRIGHTAI GA4 edge injector

This Worker forwards requests to the existing origin, adds the approved GA4 bootstrap to successful `text/html` GET responses that do not already have both the GA4 config and loader, and applies the six security headers to **every** HTML response — including 404 and 5xx error documents. Assets, other methods, non-HTML responses and non-2xx non-HTML payloads are passed through. HTML is not copied into this repository. Existing query/referrer minimization is kept in parity with `src/components/GoogleAnalytics.astro` and covered by tests.

## Security headers

`hardenEdgeResponse` sets the same values as `src/server/observability/security-policy.mjs`:

- `Content-Security-Policy` (with `report-uri /api/security/csp-report/`, hashes for the site and edge GA bootstraps)
- `Strict-Transport-Security: max-age=15552000`
- `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`
- `Cross-Origin-Resource-Policy`, `Cross-Origin-Opener-Policy`, `X-Permitted-Cross-Domain-Policies`

The policy is duplicated rather than imported so the Worker stays deployable as one file. `tests/security-headers-edge.test.mjs` compares both implementations byte-for-byte for public, portal and confidential surfaces, so drift fails CI. `/app` and `/auth` take the private policy; `/app/secure-chat` takes the strict no-GA policy.

## Production activation state

As of 2026-11-24, Worker `brightai-ga4-edge` is deployed, `workers.dev` and Preview URLs are disabled, both `brightai.live` and `www.brightai.live` CNAME records are proxied while retaining the Render origin target, and both routes in `wrangler.toml` are active. These production changes were explicitly authorized. The four-URL live sample is documented in `Audit/ga4-live-coverage-2026-11-24.md`; it is not a complete crawl of the legacy inventory and does not prove GA4 property ingestion.

As of 2026-12-02 the deployed version still serves the pre-header revision, so `brightai.live` sends only `nosniff`. The header change is in source and verified locally; it reaches production only with an authorized Worker deployment.

For a future zone/origin change, verify the CNAME targets and proxy status before attaching these routes. Do not change production DNS or routing without authorization.

## Local checks

Run `node --test tests/ga4-edge-worker.test.mjs tests/security-headers-edge.test.mjs tests/csp-report.test.mjs tests/ga4-attribution.test.mjs`. Tag presence on representative live URLs does not establish full inventory coverage or GA4 property ingestion; report those separately unless verified.

Against a deployed origin:

```bash
npm run test:security:smoke -- https://brightai.live
```

This records status, `content-type`, the six headers, and the CSP report POST result in `ci-reports/security-headers-<host>.json`, then exits non-zero if any HTML response lacks a header or the report endpoint does not answer `204`.
