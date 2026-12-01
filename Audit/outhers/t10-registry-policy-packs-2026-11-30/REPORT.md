# T10 — Registry and versioned Policy Packs (2026-11-30)

Status: **PARTIAL / local verification**. No deployment, no target database migration, no push.

## Implemented

- `persistent-contract.mjs`: registry entries require at least one capability and at least one
  requirement/control/finding/evidence link; duplicate capabilities and duplicate requirement
  references are rejected. The existing Secure Chat product enum is unchanged and asserted.
- `persistent-registry.mjs`: `registryAuthorization` is the single allow/deny read for the latest
  revision. `GET` now returns `authorized` and `denial`; `REVOKED` is `REGISTRY_VERSION_REVOKED`
  and an expired approval is `REGISTRY_VERSION_STALE`. Draft, pending and expired records never
  read as allow.
- `kernel/policies.mjs`: adds `rollback` (OWNER, optimistic `expectedVersion`, target must be a
  previously published/approved older version, the current version's creator or approver cannot
  perform it, stale target rejected, mandatory/HARD_DENY current version cannot be softened).
  Evaluation now distinguishes `POLICY_VERSION_STALE` (published but outside its effective window)
  and `POLICY_VERSION_REVOKED` (retired current pointer) from `POLICY_UNAVAILABLE`; all three
  still return BLOCK/DENY.
- `request-schemas.mjs`: `rollback` is part of the published policy request contract.
- `contract.mjs`: optional unique `capabilities` on the synthetic in-memory asset contract.
- `tests/governance-registry-t10.test.mjs`: UI contract, product-scope contract, and real PG18
  registry/policy lifecycle.

## Evidence

| ID | Environment | Observation |
| --- | --- | --- |
| T10-LOCAL-01 | LOCAL PG18.6 disposable | T10 suite 3/3; registry kinds ASSET/MODEL/THIRD_PARTY_AGENT/VENDOR created, owner-approved, revised, revoked and expired. |
| T10-LOCAL-02 | LOCAL PG18.6 disposable | Policy publish → stricter v2 → rollback to approved v1; mandatory rollback blocked; stale and revoked versions deny. |
| T10-LOCAL-03 | LOCAL Node 22.23.5 | UI contract reads `entry.status`, calls `/app/api/kernel/registry/` and `policies` GET/POST. |
| T10-LOCAL-04 | LOCAL | `requestSchemaFor` rejects unknown product, unscoped PRODUCT policy and empty/duplicate links or capabilities. |
| T10-REG-01 | LOCAL PG18.6 disposable | Existing `governance-registry-db` regression 1/1 PASS. |
| T10-POL-01 | LOCAL PG18.6 disposable | Existing `identity-runtime-db` policy lifecycle regression 1/1 PASS. |
| T10-CON-01 | LOCAL | API contract suite 228/228 PASS; build 67 pages. |

Commands and exit codes are recorded in the task handoff. Test data is synthetic; the temporary
PG18 cluster is under the session temp directory and was not pointed at Neon, staging or production.

## Environment and commands

- Source HEAD: `bc514a0e00ae53e403e4a2a887b82e106ecd9d6f` (branch `main`), Node `v22.23.5`.
- Disposable local cluster: PostgreSQL `18.6`, port `55432`, trust auth, synthetic rows only.
- `REGISTRY_TEST_DATABASE_URL=... node --test tests/governance-registry-t10.test.mjs` → exit 0 (3/3).
- `REGISTRY_TEST_DATABASE_URL=... node --test tests/governance-registry-db.test.mjs` → exit 0 (1/1).
- `KERNEL_IDENTITY_TEST_DATABASE_URL=... node --test tests/identity-runtime-db.test.mjs` → exit 0 (1/1).
- `node --test tests/api-contract.test.mjs tests/api-contract-coverage.test.mjs tests/api-contract-catalog.test.mjs tests/api-contract-status.test.mjs` → exit 0 (228/228).
- `npm run build` → exit 0, 67 pages. `git diff --check` → exit 0.
- Full-suite observation outside T10: 3 unrelated failures in `firewall-agent` (only under parallel full-suite) and Ollama tests without a local Ollama service; both PASS/are environmental when isolated. Not attributed to T10.

## Standards

- R7-05-01 / RG-01 / RG-03: local source and DB proof only; target E2E NOT VERIFIED.
- R7-05-02: local registry lifecycle + DB now PASS; no claim about target.
- R7-05-03: target-approved and enforced policies NOT VERIFIED.
- RG-02: local lifecycle for assets/models/agents/vendors with owner/mandate/capability PASS.
- RG-04: review, self-approval rejection, delegated approval and rollback PASS locally.
- RG-05: Secure Chat remains in the governance product enum and is asserted locally.
- Denominator is unchanged: 71 paths / 118 methods / 90 operations.

## Rollback

- Code: `git revert` of the T10 commit (when one is made) or restore the five source files from
  `HEAD`; the new test file may stay unreferenced.
- Policy data: call `rollback` to the last approved version with `expectedVersion` equal to the
  current pointer and an independent owner; `retire` pending versions; pending grants and
  delegations affected by the change must be withdrawn by the owner.
- No migration was added, so no DB down-migration is required.
