# R10.7 — Migration Plan (staging first, owner-gated)

**Target:** project `rapid-smoke-85386515` ("BRIGHTAI Auth Staging"), branch `br-cold-fog-be0qasyy`, database `neondb`.
**Current head (observed 2026-12-11):** 0063. **Required head:** 0066.
**Authorization:** NOT GRANTED. Nothing below has been executed against a cloud database.

## Why this is needed

The current source writes `aigas_trial_assessments.details` (0064) and
`aigas_trial_approvals.description` (0065), and the readiness probe expects RLS on the two
abuse tables (0066). On the observed staging schema those statements fail with 42703/42501,
which the API maps to `TRIAL_SCHEMA_MISSING` (503). The application cannot be accepted on
staging until the schema matches the source.

## Dry run (no production effect)

1. Create a temporary branch from `br-cold-fog-be0qasyy` (Neon `create_branch`), never from production.
2. Apply 0064, 0065, 0066 on the temporary branch through `prepare_database_migration`.
3. Verify on the temporary branch:
   - `aigas_trial_assessments.details` exists (jsonb, nullable, object check);
   - `aigas_trial_approvals.description` exists (text, 2..500 check);
   - every `public.aigas_*` table has RLS enabled (2/76 -> 0/76 exceptions);
   - existing rows remain readable and counts are unchanged.
4. Run the application against the temporary branch endpoint and execute the trial lifecycle,
   the five product flows and the entitlement matrix.
5. Delete the temporary branch after the evidence is captured.

## Controlled apply (only after explicit owner approval naming project, branch and files)

```
0064_aigas_trial_risk_details.sql
0065_aigas_trial_approval_description.sql
0066_aigas_abuse_table_rls.sql
```

- Take a branch snapshot first (Neon snapshot or branch copy) and record its id.
- Apply in order, one file per statement batch, inside a transaction (each file already is).
- Record a receipt per file (filename + sha256) in `ops.aigas_migration_ledger` when that
  schema exists; otherwise attach the outputs to `Audit/R10.7/`.
- Re-run `npm run db:migration:rehearsal` locally and show parity before touching staging.

## Verification after apply

| Check | Expected |
|---|---|
| columns 0064/0065 | present, constraints valid |
| `aigas_*` tables without RLS | 0 |
| row counts before/after | identical |
| `/readyz/` | RLS posture accepted, dependencies READY |
| trial summary + addAsset + addApproval | 200 with current code |

## Rollback

Additive columns can be dropped, but they hold user data, so the preferred rollback is a
branch restore from the pre-apply snapshot. If a schema-only rollback is required:

```sql
ALTER TABLE public.aigas_trial_assessments DROP COLUMN IF EXISTS details;
ALTER TABLE public.aigas_trial_approvals DROP COLUMN IF EXISTS description;
ALTER TABLE public.aigas_trial_rate_limits DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_auth_events DISABLE ROW LEVEL SECURITY;
```

That last pair reopens the two-table gap; restore the snapshot instead of leaving it open.

## Production

Production is at 31 tables with 2 policies. It is not a candidate for these three files; it
needs a full schema convergence plan with a fresh database and a data migration. See
`PRODUCTION-CUTOVER-PLAN.md`.
