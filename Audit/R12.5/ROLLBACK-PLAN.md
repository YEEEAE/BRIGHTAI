# Rollback Plan — R12.5

Keep Render static `BRIGHTAI` (`srv-d7m5bcjbc2fs73826v20`) live as rollback target until production acceptance completes. Do not delete data or drop migration objects to roll back.

## 1. Before any approved change
- Record snapshots: production branch/commit/SHA, Render env names + non-secret values, custom domains, Cloudflare DNS/Worker/rules/config, Neon snapshot IDs/LSN/timestamps, staging ledger state.
- Confirm Neon snapshot restore rehearsal passed before production migration.
- Ensure approved release SHA and previous known-good SHA are documented.

## 2. Cloudflare/DNS rollback (fastest path for customer access)
1. Restore apex/www DNS/CNAME to `brightai-4x39.onrender.com` (proxied) or reattach custom domains to static `srv-d7m5bcjbc2fs73826v20`.
2. Restore previous Worker routes/config snapshot; ensure temporary `lab-public` not enabled.
3. Purge cache after DNS change.
4. Verify `curl -I https://brightai.live/` and that traffic reaches expected origin. Note: static rollback restores 404 state for lab/auth (lower availability, no data loss) and should only be used to stop harm.

## 3. Production Node release rollback
- Redeploy previous known-good production SHA (when one exists) with matching `AIGAS_RELEASE_SHA`/RENDER_GIT_COMMIT and `AIGAS_REQUIRE_PINNED_RELEASE=true`; never weaken provenance checks.
- If auth issue: set `AIGAS_GOOGLE_OAUTH_ENABLED=false` and redeploy/restart; this fails closed without touching users/sessions. If Google/Neon config error, restore prior Google/trusted-origin config recorded before change.
- If database/schema issue: stop writes/close portal (`AIGAS_APP_ENABLED=false`) if needed; do not delete migration receipts; restore pre-migration Neon snapshot/branch per recovery plan, verify 31 baseline tables + auth config before serving.

## 4. Staging rollback
- Restore staging snapshot or reset staging branch to pre-resume state per owner; previous build `69e872cc` can be redeployed if needed (though 404). Never use staging/audit as production fallback.

## 5. Role/env rollback
- Revoke/rotate `aigas_app_login` password or disable role if credential concern; do not modify `neondb_owner`.
- Revert only approved env variables to recorded prior values; remove new secrets from service if abandoned.

## 6. Success criteria after rollback
- DNS resolves to intended origin; no 5xx spike or redirect loop; private responses no-store; no cross-user leakage; documented incident timestamp/cause/decision in Audit.
- Migrations remain forward-only and receipts/data preserved; any schema reversal is via approved snapshot restore only.
