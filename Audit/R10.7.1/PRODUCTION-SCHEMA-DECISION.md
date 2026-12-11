# R10.7.1 — Production Schema Decision (proposal for owner approval)

**Date:** 2026-12-11
**Status:** PROPOSED — no production resource was read beyond schema shape, and nothing was changed.
**Scope:** `young-frog-60183055 / br-young-bird-b43proeb / neondb`

---

## 1. Recorded facts

| Fact | Staging (`rapid-smoke`) | Production (`young-frog`) |
|---|---|---|
| Tables | 76 | 31 |
| Policies | 149 recorded; 152 on the fresh rehearsal | 2 |
| RLS-enabled tables | 74 recorded; 76 on the fresh rehearsal | not asserted |
| Migration head | 0063 | not asserted |
| Auth identities | Neon Auth | Neon Auth |

A difference of 45 tables is **not** the number of missing migrations. Several migrations add
columns, functions, policies or triggers without adding a table, and several add more than one.
The only reliable measure is a migration ledger, which production does not have.

## 2. What must be measured before choosing (not yet measured)

Run read-only, on production, before any decision:

```sql
-- row counts and on-disk size per table, no content
SELECT relname, n_live_tup, pg_size_pretty(pg_total_relation_size(oid))
FROM pg_stat_user_tables ORDER BY n_live_tup DESC;

-- auth identities that would have to be reconciled
SELECT count(*) FROM neon_auth."user";
SELECT count(*) FROM neon_auth.organization;

-- any table with a foreign key into a governance table
SELECT conrelid::regclass, confrelid::regclass, conname
FROM pg_constraint WHERE contype='f';
```

Without these three results, claims about data volume, downtime or reconciliation cost are
invented. None are estimated here.

## 3. Options

### A — New production database + verified data migration (recommended)

Build a fresh database from `migrations/` (the rehearsal proves this path: 76 tables, 76 with RLS,
18 FORCE RLS, 152 policies, zero failed migrations), then copy only the rows that still have a
source of truth, with row counts reconciled per table.

- **Why:** the current database has 2 policies. The governance model requires RLS on every
  tenant-scoped table; retrofitting 45 tables and their policies in place leaves mixed ownership,
  mixed grants and a period where both shapes coexist.
- **Requires:** a supported restore point, an explicit reconciliation table (source count → target
  count), and a freeze window. Duration is unknown until §2 is measured.
- **Risk:** any table whose rows cannot be recreated must be exported and imported. If such a table
  exists, option B may be safer for that table.

### B — Upgrade the current database in place

Apply the remaining migrations in order on a restored copy, verify, then repeat on production.

- **Why not now:** the production schema never had most governance tables. In-place upgrade would
  create them empty next to real data, and the `0018/0025` grant-hardening pair assumes a specific
  role/ACL posture that production has not been shown to have.
- **Acceptable if:** §2 shows the production data is small, every table has a migration owner, and a
  restore point is verified by an actual restore — not by the presence of a backup button.

### C — Defer cutover, keep the marketing site (current state)

No production change. `brightai.live` stays on the static build; `/app/lab/*` stays 404 there.

- **Why:** Production readiness is not asserted. A cutover without a database strategy would put a
  real login in front of a schema that cannot serve it.

## 4. Recommendation

**C now, then A.** Do not cut over until §2 is measured and a restore has been performed and
verified. Choose B only if the measurement shows in-place upgrade is materially cheaper and a
restore has been proven. This is a recommendation, not a decision; the owner decides.

## 5. Out of scope

- No production migration, no new production database, no DNS or Cloudflare change in R10.7.1.
