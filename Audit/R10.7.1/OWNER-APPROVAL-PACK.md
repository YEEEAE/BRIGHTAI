# R10.7.1 — Owner Approval Pack

**Date:** 2026-12-11
**Baseline:** `a3efb94d3156fbe6e5efd95a6ec87b19e78f95a2` + local working-tree changes (not pushed).
**Rule:** each item below is a separate authorization. Approving one does not approve another.
Nothing in this pack has been executed. Production cutover is **not** requested.

---

## A — Push the R10.7.1 commit

| | |
|---|---|
| Resource | GitHub `YEEEAE/BRIGHTAI`, branch `main` |
| Action | Push the local commit(s) containing the R10.7.1 fixes |
| Why | Staging deploys from Git; an unpushed tree cannot be released |
| Rollback | None needed; the branch is additive. A revert commit restores prior state |
| Evidence | `git rev-parse HEAD`, CI run URL |
| Risk | Low. No production resource is touched by a push |
| Note | The agent is not authorized to push by default; this item exists because of that rule |

## B — Deploy a named SHA to staging `brightai-r51-audit`

| | |
|---|---|
| Resource | Render service `srv-dc400fk9v7es73df3cc0` |
| Action | Deploy the exact SHA from A; set `AIGAS_RELEASE_SHA` to that same full SHA |
| Why | The live staging build is `72050901…` from 2026-12-02 with the portal disabled |
| Keep | `AIGAS_REQUIRE_PINNED_RELEASE=true`, `AIGAS_DB_RUNTIME_ROLE=aigas_runtime`, RLS enforcement |
| Verify | `/healthz/` 200, `/readyz/` 200 with `commit == AIGAS_RELEASE_SHA`, portal ENABLED, `/app/lab/` 200 after sign-in, seven lab routes, runtime logs free of `KERNEL_SCHEMA_MISSING` |
| Rollback | Redeploy the previously recorded build and restore the prior `AIGAS_RELEASE_SHA` |
| Risk | Medium: until C is applied, the trial writes that need `0064/0065` columns will fail closed |
| Order | C may be applied before or after B; if B precedes C, expect a documented 503 `TRIAL_SCHEMA_MISSING` window |

## C — Apply `0064`, `0065`, `0066` to Neon staging only

| | |
|---|---|
| Resource | Neon `rapid-smoke-85386515` / `br-cold-fog-be0qasyy` / `neondb` |
| Action | Supported restore point, then apply the three migrations in order inside one transaction each |
| Why | Head is `0063`; the app writes `details` (0064) and `description`/expiry (0065); `0066` closes RLS on the two abuse tables |
| Rehearsal | PASS — see `NEON-MIGRATION-REHEARSAL.json`: 76 tables, 76 with RLS, 18 FORCE, 152 policies, zero failed migrations |
| Preflight | Confirm project/branch/database identity; confirm head = 0063; confirm no active long transaction |
| Verify | schema head = 0066; `aigas_trial_assessments.details` exists; `aigas_trial_approvals.description` exists; every `aigas_*` table has RLS; runtime role is `aigas_runtime` with `rolbypassrls = false` |
| Rollback | Restore the verified restore point; do not hand-edit rows |
| Risk | Low–medium. `0064/0065` are additive; `0066` enables RLS on two tables and can make an over-privileged client fail closed (intended) |

## D — Complete Google OAuth once in a secure browser

| | |
|---|---|
| Resource | Google Cloud OAuth client + Neon Auth |
| Action | Owner signs in to the Google consent screen with the approved test account |
| Why | A fixture proves the flow contract, not Google's real consent, callback and account linking |
| Never | Do not send a password or authorization code in chat |
| Evidence | Redirect chain screenshot, callback `200`, `emailVerified=true`, workspace created, ledger `trial.started` |
| Risk | Low. Uses a test account only |

## E — Choose how approved inference runs on staging

The local model is `qwen3.5:4b` via Ollama. `127.0.0.1:11434` inside Render does **not** reach the
owner's machine, and exposing Ollama to the internet is refused.

| Option | Security | Cost | Latency | Data location |
|---|---|---|---|---|
| E1 Private gateway (TLS, auth, allowlisted egress) to a co-located Ollama | Strong: one ingress, mTLS/token, no public model port | Gateway + host | +1 hop | Owner-controlled host |
| E2 Co-located inference sidecar on the same private network as the Render service | Strongest network isolation, no cross-provider egress | Highest compute | Lowest | Same provider as app |
| E3 Approved third-party provider under a signed processing envelope | Depends on contract; data leaves the owner's boundary | Per-token | Provider-dependent | Provider region |

- Default: **no action**. The provider stays `NOT_APPROVED` and the app fails closed with
  `PROCESSING_ENVELOPE_NOT_APPROVED`.
- Selecting an option also requires a separate staging data-processing approval; the local
  `LOCAL_SYNTHETIC_INFERENCE` permission does not cover staging.
- On selection, capture: provider identity, served-model identity, request correlation,
  structured-output validation, multi-turn, timeout, circuit breaker, rate limit, provider-failure
  and policy-denial evidence.

## F — Production schema path

See `PRODUCTION-SCHEMA-DECISION.md`. Recommendation: keep production deferred (option C) until the
three read-only measurements are taken, then build a fresh database (option A). No production
action is requested here.

## G — Close the CI gate for the new test job (separate, optional)

| | |
|---|---|
| Resource | `.github/workflows/security-t19.yml` |
| Gap | The `authentication-trial-regression` job runs `npm run test:trial:workspace` without `scripts/ci-reports.mjs`, so it produces no sanitized report and no release gate |
| Proposed change | Wrap that step as `ci-reports.mjs run --name authentication-trial-regression -- …` and add the name to that job's gate, plus an artifact upload |
| Why not done here | Editing `.github/workflows/` is outside this task's authorization |
| Risk | Low; it only adds reporting. Without it, that job can fail without closing a release gate |

---

## Not requested in this pack

- Production deploy, DNS, Cloudflare, or production data changes.
- Deleting or recreating any cloud resource.
- Purchasing any service.
