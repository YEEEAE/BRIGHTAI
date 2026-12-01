# T04 — partial / blocked

HEAD `9228c3923e3a1cff054b89950b67c431b8a99bc4`, branch `main`; local PostgreSQL 18.6, synthetic database, no customer data. Evidence references E71-04/E71-05 are inputs, not proof of current target state. Local evidence: `rehearsal.json` (T04-LOCAL-01). Neon project/branch inventory via read-only API (T04-NEON-01):

| Project | Branch | Region | Identity status |
|---|---|---|---|
| `young-frog-60183055` AIGAS Kernel | `br-young-bird-b43proeb` production | aws-us-east-2 | service/role binding unverified |
| `lucky-salad-43566291` aigas-staging | `br-rough-wind-bdkmg13n` staging | aws-us-east-2 | service/role binding unverified |
| `raspy-surf-09603889` aigas-r51-synthetic-audit | `br-noisy-frog-bdwi4d6d` audit | aws-us-east-2 | synthetic data provenance unverified this run |

Catalog/receipt comparison and verified mapping remain BLOCKED. No database query or branch write on Neon was made; compute use/cost is not authorized. Names do not prove service binding or data isolation. Independent approval, verified backup and explicit production authorization are absent. No rollout.

The source manifest yields fresh 51 migrations and delta 41, both ending 0048–0055. Local fresh 51 APPLIED, synthetic historical baseline plus delta 52 APPLIED; 16/16 rehearsal negative checks pass, including fresh/delta posture comparison, atomic receipt rollback and synthetic restore. This does not establish all-table cross-tenant write/read, hostile search_path, UUID trial function, or Neon parity acceptance. The 43 historical receipts through 0047 and their hashes have not been independently verified in Neon during this run. The local evidence contains hashes, not target receipts.

Runner change: initial fresh/delta plans reject any existing receipt before schema/ledger writes; resume validates the fresh prefix. This deliberately blocks legacy-delta recovery until a separately verified recovery plan is implemented. Schema and individual APPLIED receipt remain in one transaction; whole rollout is not one transaction.

| Criteria (unchanged IDs; no denominator change) | Status |
|---|---|
| R7-03-01, R7-03-02, R7-03-03 | BLOCKED: target mapping and catalog unverified |
| DB-01, DB-02, DB-03, DB-04, DB-05, DB-06, DB-07 | PARTIAL local; target parity, receipt equality and complete security acceptance not demonstrated |
| IN-01, IN-02, IN-03, IN-04, IN-05, IN-06 | NOT VERIFIED: target integrations and service bindings not measured |

Commands and exit codes: `TMPDIR=/private/tmp/brightai-t04-9228-rehearsal node scripts/db-migration-rehearsal.mjs --json /private/tmp/brightai-t04-9228-evidence.json` first exit 1 (sandbox denied shared memory), repeated with escalation exit 0; `node --test tests/migration-order.test.mjs` exit 0, 8/8; fresh and delta `node scripts/apply-migrations.mjs --mode <mode> --dry-run` exit 0; `node --check scripts/apply-migrations.mjs` and `git diff --check` exit 0. Runner's new live-target refusal branch has not been integration tested.

Rollback: restore a verified snapshot of the specifically approved target or apply an independently approved forward corrective migration under the recovery plan; no automatic destructive down migration. Revert the local runner change by reviewing its diff and restoring only that change. Before rollout establish service→project→branch→role→region, compare catalog and every receipt hash, complete isolated Neon rehearsal with synthetic data and all requested security tests, confirm backup/recovery and independent approval, and obtain explicit production authorization when applicable.
