# R10.7 — Rollback Plan

No rollback was executed. This is the prepared procedure.

## Code / deploy

1. Render: roll back `brightai-r51-audit` to the previous deploy id in the dashboard, or
   redeploy the previous commit with its matching `AIGAS_RELEASE_SHA`.
2. Do not change `AIGAS_REQUIRE_PINNED_RELEASE`; supply the correct commit instead.
3. Verify `/readyz/` reports the rolled-back commit and `consistent: true`.

## DNS / edge

1. Restore the `brightai.live` DNS record to the static origin; the static site is untouched.
2. Purge the Cloudflare cache for `/`, `/app/*` and `/products/*` if any HTML was cached.
3. Confirm the 404 matrix for `/app/*` returns to the previous known state.

## Database

1. Staging: restore the pre-migration branch/snapshot taken immediately before apply.
2. Production: restore the named snapshot; do not attempt a reverse migration under pressure.
3. Verify table/policy counts and the trial workspace count against the pre-change record.

## Application toggles

- `AIGAS_APP_ENABLED=false` closes the portal with the 503 contract (rollback documented in render.yaml).
- Provider: unset `AIGAS_SC_PROVIDER` to keep inference closed.

## Verification after rollback

- 9/9 private routes behave as before (302 or 503 per toggle).
- API returns the contract 401/503, never product content.
- No orphaned trial rows; `aigas_trial_workspaces` count matches the snapshot.
