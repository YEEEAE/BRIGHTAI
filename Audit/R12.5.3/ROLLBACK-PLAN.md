# R12.5.3 · ROLLBACK-PLAN

2026-12-15T22:54:01.175855+00:00 · Both domains verified on production Node. Full (strict) active. Chrome desktop and mobile widths reached Google. Real account callback, consent, persistence and trial operations pending. See CUTOVER-VERIFIED.json.

Rollback only on critical regression. Restore SSL Full if strict causes origin TLS errors. Restore the paired Render bindings, both proxied CNAMEs and previous TLS settings as documented below. No Worker change.

## Historical pre-transfer record


Public mapping unchanged. Preserve static srv-d7m5bcjbc2fs73826v20. Before switching capture full Worker version and Render domain mapping. On critical failure restore domain bindings, both proxied CNAMEs and prior edge settings from CLOUDFLARE-CUTOVER.json, verify public TLS and routes. Static restores the known auth outage. To stop extended operations unset the switch and redeploy after owner decision. Previous value unknown. Never restore over production.

2026-12-15T22:44:39.110197+00:00 · Node 645adc82e8a6abeae178b746e5e6954ace656818

## Transfer window
Before switching, Render verified both domains on srv-d7m5bcjbc2fs73826v20, www redirecting to apex. Both proxied records TTL auto, SSL Full, Worker 12999260-8fae-4585-a11a-62df22e4342f at 100%. Preserve both services. On attachment failure reattach apex immediately to static and check paired www. On persistent critical HTTP, readiness, OAuth or isolation failures detach the pair from Node, restore the static pair and batch restore both CNAME targets to brightai-4x39.onrender.com. Verify public HTTPS, www redirect, and no shared private cache. Static does not support authentication. Never roll back the database for a routing issue.
