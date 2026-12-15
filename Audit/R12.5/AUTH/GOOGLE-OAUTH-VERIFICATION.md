# Google OAuth Verification — R12.5

## Decision implemented in source
Non-authenticated visitors pressing «جرّب» must go directly to Google OAuth with no mandatory intermediate login page. Source: `src/components/Header.astro` + `src/scripts/google-start.ts` (POST `/auth/google/start/`), safe return target allowlist, Origin/Sec-Fetch-Site checks, duplicate-click prevention, and `/auth/sign-in/` session check with redirect. Local R12.2/R12.3 tests cover this; `tests/header-static.e2e.mjs`, `tests/google-oauth-target.test.mjs`, `tests/google-auth.test.mjs` pass in current full suite.

## Production Neon Auth (live read-only verification)
`get_neon_auth_config` on project `young-frog-60183055`, branch `br-young-bird-b43proeb`:
- OAuth provider: `standard` with `client_id` and `client_secret` present (values not printed); matches production Google provider requirement.
- `trusted_origins`: `["https://brightai.live"]`
- `allow_localhost`: `false`
- email/password: `require_email_verification`: `true`
- `base_url`: `https://ep-quiet-resonance-b4ad4356.neonauth.c-6.us-east-2.aws.neon.tech/neondb/auth`; JWKS URL present.
- Auth users: 0 (no production users yet).
Owner must still confirm in Google Console that the authorized redirect URI is the Neon Auth provider callback URI (not `/auth/google/callback/`).

## What is NOT proven
Real Google OAuth on production is **NOT TESTED**. It is blocked by D8 (static origin 404 for auth routes), D9 (production DB migration/runtime role), and cutover approval. Local Chrome runs with Google fixture are evidence of app behavior only and are explicitly not counted as real Google authentication.

## Required post-approval real test
1. After Node production origin + Cloudflare cutover, open https://brightai.live in a clean browser profile.
2. Click «جرّب» → must land on Google directly.
3. Owner completes Google login/consent manually for an authorized test account; no password/MFA relayed to agent.
4. Capture: redirect flow, callback status, session cookie flags (redacted), /app/lab/ 200, trial workspace/consent rows in Neon production, 48h window, five products + Kernel, profile/settings, logout/re-login preserving trial clock, unauthorized access after logout.
5. Repeat for returning user/cancel/denial/invalid callback/state replay/duplicate clicks/mobile/direct product link.
6. Record results in `REAL-OAUTH-EVIDENCE.json` replacing NOT TESTED only with actual evidence; do not use fixture screenshots.
