# تتبع معماري مختصر — R8.10

## المراجعة

- API contract: `docs/API-CONTRACT.md`، route registry، ومداخل Astro تحت `src/pages/app/api/`.
- Product registry: `src/demo/engine.mjs` يعلن بوضوح مسارات demo على أنها offline/synthetic؛ لا يخلط مع `src/server/trial/service.mjs` وواجهات API الفعلية.
- Trial lifecycle: `src/server/trial/service.mjs`، `src/pages/app/api/trial/workspace/[...resource].ts`، `src/shared/access-journey.mjs` ومخططات migrations.
- Governance/product engines: `src/server/governance/`, `src/server/firewall/`, `src/server/risk-engine/`, `src/server/human-gate/`, `src/server/ledger/`, `src/server/secure-chat/`.
- Shared navigation/layout: `src/layouts/`, shared session/workspace context and navigation components; R8.9 report is prior evidence only.
- Provider gate: `src/server/governance/provider-gate.mjs`, `src/server/secure-chat/ollama.mjs`, `src/server/ai/groq-gateway.mjs`.
- Migration order: `scripts/migration-order.mjs`, `migrations/0065_aigas_trial_approval_description.sql`.
- Privacy/security contracts: `docs/DATA-PROCESSING-ENVELOPE.md`, `docs/DATA-ENVELOPE-SIGNOFF.md`, `docs/DATA-PRIVACY-AND-SECURITY.md`, `docs/ENTERPRISE-TRIAL-POLICY.md`.

## الفجوات المكتشفة

1. `0065` كان موجودًا في migration files/fresh order لكن مستثنى من `DELTA_ORDER`؛ أضيف محليًا.
2. demo products are intentionally deterministic simulations; they must not be represented as real execution or inference.
3. Trial product provider calls reject while processing envelope is unapproved; no bypass introduced.
4. Current API/tenant/database runtime could not be independently traced end-to-end without permitted integration execution.

This is a targeted dependency trace, not an exhaustive line-by-line audit of all 496 files.