# Groq accounting

The five real synthetic receipts total 13,226 tokens. Estimated cost is USD 0.0141328 at the repository rate snapshot. This is one sample per product. See UNIT-ECONOMICS.json. No provider invoice was reconciled.

The default file store requires shared durable storage and exclusive file locking. It cannot establish cross-instance consistency on ephemeral Render storage. Migration 0068 adds an opt-in PostgreSQL store. Provision the singleton disabled, reconcile old UTC month/day spend and pending reservations, agree limits, then enable and set AIGAS_GROQ_BUDGET_STORE=postgres consistently on all instances. Daily and monthly environment caps still apply. Do not run both stores for one account. Absence of an enabled row blocks dispatch. Synchronous readiness checks configuration only. Crash or settlement failure leaves the reservation outstanding. Reconcile against provider evidence before releasing any slot.
