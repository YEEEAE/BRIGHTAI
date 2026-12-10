# Worker source observation (read-only)

- Worker: `brightai-ga4-edge`, fetched from Cloudflare account `57d0d932a745121c290dceb9f1443f8a`, `GET /accounts/{account_id}/workers/scripts/{script_name}`.
- Source defines `originFetch = fetch`; `handleRequest(request)` calls `originFetch(request)` unchanged and retries GET HTML 304 without request validators; only status-200 GET text/html is parsed for GA4 script injection. It removes stale representation validators/content length if HTML modified; otherwise returns origin response unchanged.
- No explicit hard-coded origin/hostname rewrite was visible in this source. The `fetch(request)` behavior is expected to follow the public hostname's origin, but worker recursion/edge origin behavior has not been end-to-end tested after any DNS change. Worker route remains in place, and domain still reaches static today.
- Analytics path filters `/auth/*`, `/app/*`, `/api/*` to top-level roots; other short public paths are allowed. No credentials/secret exposed in this summary; the analytics measurement ID is omitted.
- Architecture probe discovered routes/settings/bindings; configuration evidence does not prove actual traffic or performance.
- This is code/config reading only; no Worker deployment/mutation was performed.
