# Live Infrastructure Map — R12.5

Captured 2026-12-15 (UTC). Sources: Render CLI/REST read-only, Neon MCP read-only, dig, curl. No secret values reproduced.

## Request path (current)
```text
Customer Browser
  -> Cloudflare proxy (NS celeste/brad.ns.cloudflare.com; apex/www A 172.67.169.70 / 104.21.27.121; factually proxied)
  -> Render static site BRIGHTAI (srv-d7m5bcjbc2fs73826v20, brightai-4x39.onrender.com; publishes dist/client only)
  -> static files; no Node SSR, no /auth, no /app/lab, no /healthz or /readyz
```
Prior R12.3/R12.4 evidence identifies the proxied CNAME origin as `brightai-4x39.onrender.com`; `dig` shows Cloudflare A records.

## Live HTTP observation
| Path | Live status | Notes |
|---|---:|---|
| `/` | 200 | static HTML, `cache-control: public, max-age=0, s-maxage=300`, only `x-content-type-options: nosniff` security header |
| `/healthz/` | 404 | static origin |
| `/readyz/` | 404 | static origin |
| `/app/lab/` and all 6 product/kernel routes | 404 | static origin |
| `/auth/sign-in/`, `/auth/sign-up/`, `/app/api/kernel/` | 404 | static origin |
| `/lab/`, `/lab/*`, `/demo/governance/` | 200 | legacy static pages that conflict with official /app/lab routes |
| `/robots.txt` | 200 | `Allow: /` + sitemap-index reference |

Candidate Node `https://brightai-r51-audit.onrender.com` serves all seven `/app/lab/*` routes 200 no-store with full CSP/HSTS headers; `/lab/` -> 301 `/app/lab/`; `/healthz/` and `/readyz/` 200; restart-safe process. It runs commit `b17c3753…` (older than HEAD) on the Neon **audit** project and has missing production env flags; it must not become production.

Staging `https://brightai-auth-staging.onrender.com` runs `69e872cc…` (2026-12-10), answers `/healthz/` and `/readyz/` 200, but `/app/lab/` 404. New local readiness code would classify its schema as `SCHEMA_MISSING`.

## Render services (live, names only for secrets)
| Service | ID | Type | Live commit | autoDeploy | Domains | Relevant env names |
|---|---|---|---|---|---:|---|
| BRIGHTAI | `srv-d7m5bcjbc2fs73826v20` | static_site | `6ad2af24575aaf2632c4f8191bdb04f5319df41a` (dep-dcgom5gn74is739out90) | yes | brightai.live, www.brightai.live (verified) | deepseekai_MODEL, GEMINI_API_KEY, GEMINI_MODEL, GROQ_API_KEY, GROQ_MODEL, NODE_ENV, NODE_VERSION |
| brightai-r51-audit | `srv-dc400fk9v7es73df3cc0` | web_service Node (free/ohio) | `b17c37536f2338129ff5ad306c85ae4566d4f3de` | no | none | AIGAS_API_ORIGINS, AIGAS_APP_ENABLED=true, AIGAS_DB_RUNTIME_ROLE=aigas_runtime, AIGAS_HEALTH_AUTH_PROBE=true, AIGAS_RELEASE_SHA=b17c3753…(40), AIGAS_REQUIRE_RLS=true, AIGAS_TRIAL_AUTH_SECRET, AIGAS_TRIAL_IP_HASH_SECRET, AIGAS_TRIAL_OPERATIONS=extended, BRIGHTAI_STAGING_ORIGIN=https://brightai-r51-audit.onrender.com, DATABASE_URL (audit), HOST, NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL, NODE_VERSION |
| brightai-auth-staging | `srv-dc95jn8m7kps73fek4ng` | web_service Node (free/ohio) | `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` | no | none | AIGAS_API_ORIGINS, AIGAS_APP_ENABLED=true, AIGAS_DB_RUNTIME_ROLE=aigas_runtime, AIGAS_GOOGLE_OAUTH_ENABLED=true, AIGAS_HEALTH_AUTH_PROBE=true, AIGAS_REQUIRE_PINNED_RELEASE=true, AIGAS_REQUIRE_RLS=true, AIGAS_TRIAL_AUTH_SECRET, AIGAS_TRIAL_IP_HASH_SECRET, BRIGHTAI_STAGING_ORIGIN=staging, HOST, NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL, NODE_VERSION; DATABASE_URL from /etc/secrets |
| Production Node | — | — | **MISSING** | — | — | Decision: create independent production Node service; update render.yaml canonical name at approval time. |

## Neon projects (live read-only)
| Project | Branch | Tables | Policies | No-RLS tables | FORCE RLS | Runtime role | Ledger head | Auth observed |
|---|---|---:|---:|---|---:|---|---|---|
| Production `young-frog-60183055` | `production` br-young-bird-b43proeb | 31 | 2 | 0 | 0 | **absent** | absent | Google standard provider configured (client id/secret present, values hidden), trusted `https://brightai.live`, allow_localhost=false, require_email_verification=true; 0 auth users; no snapshots; history retention 6h |
| Staging `rapid-smoke-85386515` | `staging` br-cold-fog-be0qasyy | 76 | 149 | **2** (aigas_trial_rate_limits, aigas_trial_auth_events) | 18 | present (aigas_runtime + aigas_app_login + aigas_trial_lifecycle) | 58 receipts ending 0062 | shared provider (not production Google proof), allow_localhost=true, trusted staging origin, 2 auth users |
| Audit `raspy-surf-09603889` | `audit` br-noisy-frog-bdwi4d6d | 76 | 152 | 0 | 18 | present | 62 receipts ending 0066 | shared provider, allow_localhost=true, 3 auth users |

Schema semantic diff details: `NEON/SCHEMA-DIFF.json`. Delta rehearsal PASS on PG18: `NEON/MIGRATION-REHEARSAL.json`.

## Cloudflare
Repo worker source `cloudflare/workers/ga4-injector` declares routes `brightai.live/*` and `www.brightai.live/*` and emits identical six headers to Node plus GA4 injection/scrubbing, verified by `tests/security-headers-edge.test.mjs`. Live responses do not show those headers, so the deployed worker is absent/stale; verify and deploy only with approval. Temporary `cloudflare/workers/lab-public` must not be active for production.
