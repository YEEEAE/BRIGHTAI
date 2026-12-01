# R8 T-02 — Migration parity handoff

**Status: PARTIAL / F-02 open.** Base HEAD `4ebeb2e21dc368834a4a210af752d01a95d1beed`, main, plus working-tree changes in this handoff. Local macOS, Node v22.23.5; no external environment or production data changed. Prior unrelated changes in `tests/security-t19-secrets.test.mjs` and `Audit/r8-t13-secret-scan-2026-12-01/` preserved.

## Dependencies and evidence

T-13 handoff explicitly identifies T-02 and its T-01 dependency. An R8 T-01 handoff for F-01 was not found in the workspace; the similarly named product-claims T01 is a different task. T-01 deployment-origin acceptance and origin/database mapping are therefore NOT VERIFIED. R8 EV-024 is a local synthetic PG18.6 catalog (53 fresh migrations), EV-026 is configuration metadata only, and EV-029 is historical read-only catalog evidence: the local production label had 31 AIGAS tables, no runtime role or receipts; the test label had 32 matching receipts through 0036. These labels do not prove deployment binding. No actual approved source name can be asserted from these artifacts. R8-0018 is a LIVE criterion requiring that binding and receipt comparison. No migration, order, runner, or migration-order test committed changes exist between R8 closing SHA `4bd4888d49fada2b6ac1c5ad9deb3fb1f0bf40c4` and base HEAD; this task's working-tree edits are separate.

## Modified Files

- `scripts/apply-migrations.mjs`: adds optional `--ledger-json` for an offline resume dry run; rejects it outside this mode. Existing dry run without it remains available and explicitly requires a ledger read.
- `tests/migration-order.test.mjs`: regression checks matching prefix, exact remaining plan and tampered hash refusal.
- Created this handoff to document evidence, decisions and limitations; no files deleted. No migration SQL, DB schema, HTTP API or integration contract changed. CLI adds an optional argument and JSON `ledgerSource` only when used.

## Implemented Changes

`resumeOrder` verifies filename, SHA-256, status and contiguous fresh-order prefix before generating remaining steps. The new offline snapshot option uses that same verifier; it does not connect to a database and explicitly warns that target identity and snapshot freshness remain unverified. The historical 31-table delta guard checks table shape and a confirmation flag, not historical migration fingerprints; it cannot establish APPLIED for missing historical receipts. Do not infer receipts or approve a delta from shape alone. A verified deployment-to-database map and reconciliation against a current authorized catalog are required before any target plan.

## Tests Executed

- `node --test tests/migration-order.test.mjs`: PASS 9/9, includes altered-hash rejection and existing consumer cases.
- Offline dry run against a synthetic JSON snapshot of 32 source-derived APPLIED receipts through 0036: PASS, 21 pending steps 0037–0057. This is synthetic, not an exported remote receipt or an approved target plan.
- Disposable local PostgreSQL rehearsal: BLOCKED at `initdb`: `shmget` operation not permitted. No local database was started; isolation, dump and restore were not rerun. Prior R8 EV-024 and EV-045 are historical evidence only.
- `git diff --check`: PASS (Git fsmonitor IPC warning).

## Acceptance Results

PARTIAL: offline receipt validation and synthetic plan PASS. Actual origin-to-approved-data-source mapping, all required target APPLIED fingerprints, restricted access, synthetic two-tenant isolation, and approved restore are NOT VERIFIED. The 32 synthetic rows cannot prove target application. No external write or deployment occurred.

## Closed Requirements

None of F-02 or R8-0018 closed. The local planning regression is addressed only.

## Remaining Requirements

Resolve T-01 origin identity and document redacted approved source mapping. Obtain an authorized current read-only catalog/receipt snapshot, reconcile each required source hash and investigate the legacy baseline without fabricating receipts. On an approved isolated synthetic environment, verify restricted credentials and two-tenant negative isolation, then backup and restore and compare data, schema and receipts. Obtain explicit authorization and operational approvals before any external changes.

## Rollback and stop decision

Before any approved data plan, operator must record a verified recoverable backup or point-in-time reference, timestamp, environment identity, restore destination and successful restore evidence; stop application writes and obtain the owner's explicit go/no-go. No approved restore point or stop decision exists here, so no data plan is authorized. On any unknown hash, missing/extra receipt, catalog mismatch, failed isolation or restore, stop; do not fabricate APPLIED rows. Roll back this local CLI change by reverting the two code/test edits only, preserving unrelated user changes.

## Score Changes

Not calculated: R8 candidate criteria require reconciliation to a final denominator, and relevant LIVE criteria were not remeasured. No release or score improvement claimed.

## Next Task Dependencies

T-01 remains unverified and blocks origin binding. T-05 and T-08 list T-02 as a dependency; T-99 requires all gates. Handoff is evidence of partial local preparation, not closure of those dependencies.
