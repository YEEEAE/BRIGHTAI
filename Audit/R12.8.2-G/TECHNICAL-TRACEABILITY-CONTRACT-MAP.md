# G-D17 — Technical Traceability Contract Map

> Scope: R12.8.2-G-D17 Level-4 Technical Audit & Traceability inside the existing Human Gate (`/app/lab/human-gate/`).
> Rule: every value shown in Level 4 is copied from a recorded server field through a pure derivation. No fabricated identifiers, events, policies, hashes, receipts, verification results, compliance claims, or relationships.
> This map is a contract reference for reviewers; it is not a compliance certification.

## 1. UI surface → derivation → recorded source

| Level-4 fact / feature | UI marker | Pure derivation (`presentation.ts`) | Recorded source of truth | Persisted / transport contract | Verification evidence |
|---|---|---|---|---|---|
| Authorized identifiers | `[data-hg-ta-identifiers]` | `auditIdentifiers` | `approval.id`, `tenant_id`, `requested_by`, `decided_by`, `scenario`, `asset.id`, `assessment.id`, `firewall.check_id`, `firewall.evidence_event`, `events[].id`, `events[].payload.workflow_id`, advisory `payload.inference_id`, `information_requests[].id` | `listApprovals` view (`src/server/trial/service.mjs:1793`); IDs accepted only if `AUDIT_SAFE_ID` | `tests/human-gate-gd17-presentation.test.mjs`; `tests/human-gate-gd17-db.test.mjs` |
| Precise timestamps | `[data-hg-ta-timestamps]` | `auditTimestamps` | `approval.created_at`, `decided_at`, `expires_at`, `assessment.created_at`, `firewall.checked_at`, info-request timestamps, `events[].created_at` | Exact ISO-8601 string preserved; non-ISO/missing omitted | Presentation + DB tests; E2E checks ISO pattern |
| Policy versions | `[data-hg-ta-policies]` | `auditPolicyVersions` | `payload.event.policy_version` / `payload.policy_version`, `payload.event.event_version`, `assessment.method_version`, `firewall.rule_id` + `rule_version`, advisory `payload.prompt_version` / `prompt_library_version` | Envelope written by `ledgerAppend` (`src/server/trial/ledger-store.mjs:29` via `buildEventEnvelope`) | Presentation + DB tests (real `human-gate-v1`, `firewall:FW-RULE-1@2`) |
| Human decision & accountability | `[data-hg-ta-accountability]` | `auditAccountability` | `approval.status`, `derived_status`, `decision`, `decided_by`, `requested_by`, `decided_at`, `reason`, `review_block`, `can_decide`, `events[]` (`approval.decided`) | No decision/actor invented when absent; advisory recommendation never shown as a decision | Presentation + DB tests; E2E checks pending case |
| Ledger integrity references | `[data-hg-ta-integrity]` | `auditVerificationSummary` + `eventIntegrity` | `approval.ledger_integrity` (`state`, `reason`, `checked`, `index`, `head`, `event_coverage`) from server `verifyLedgerChain` | Only the server-returned tenant chain result is displayed; claim bounded to covered rows | Presentation blocked/verified/unavailable tests; DB tamper test |
| Verification inspector | `[data-hg-ta-verify-list]`, `[data-hg-ta-detail]` | `auditVerificationItems`, `eventIntegrity` | Each `events[]` row + exact `event_coverage` row (`id`, `hash`, `sequence_no`, `tenant_id`, `position`) | `VERIFIED` only when `position < checked`, `sequence_no === position + 1`, hash/tenant match; `VERIFICATION_FAILED` only at `position === index === checked` when `BLOCKED`; else `NOT_VERIFIED` | Presentation + DB tests; E2E selects an event and inspects hash/previous hash |
| Timeline & relationships | `[data-hg-ta-timeline]`, `[data-hg-ta-nodes]`, `[data-hg-ta-edges]`, `[data-hg-ta-unconfirmed]` | `auditRelationships` | `approval.asset.id`, `assessment.asset_id`, `firewall` anchor (`evidence_event` + `evidence_hash` + `tenant_id` + `event_type='firewall.checked'` + `payload.correlation_id` + `payload.check_id`), `information_requests[].approval_id`, event `payload.approval_id` / `correlation_id` / `assessment_id` / `information_request_id` / `workflow_id`, `previous_hash` | Edge emitted only for a recorded field; mismatched/isolated links go to `unconfirmed`, never drawn as confirmed; chain link adjacent-hash only | Presentation tests (mismatch + non-adjacent gap + foreign info); DB test (firewall/workflow/info edges) |
| Cross-product traceability | `[data-hg-ta-links]`, `[data-hg-ta-detail-links]` | `auditTraceabilityRefs` | Recorded assessment/firewall/event/workflow IDs | Links built only through `shared/contextual-navigation.ts` allowlist (`assessmentLink`, `firewallCheckLink`, `ledgerEventLink`, `kernelWorkflowLink`); no free-form paths | Source check + E2E link rendering |
| Advisory inference metadata | `[data-hg-ta-inference]` | `auditInferenceMetadata` | Only `approval.advisory.completed` / `*.advisory.completed` event payload fields (`inference_id`, `correlation_id`, `product`, `operation`, `prompt_version`, `prompt_id`, `prompt_library_version`, `prompt_digest`, `system_digest`, `requested_model`, `model`, `provider`, `latency_ms`, tokens, attempts, gateway/model digests, schema/validation, `decision_effect`, `authority`, `requires_human_review`, context/knowledge/retrieval/tool counters) | Read-only from `approval.events[]`; absent fields stay `null`; `advisoryOnly` only when recorded fields support it; no model call on open/select/copy/metadata/resize/inspector | Presentation tests; E2E `advisoryCalls` stays 2 from G-D15/G-D16 (0 from Level 4) |
| Receipt inspector | `[data-hg-ta-receipt-form]`, `[data-hg-ta-receipt-result]` | `receiptKeyValid`, `receiptView` | `GET /app/api/trial/workspace/receipts/[receiptId]` (`routes.mjs:63`, `response-schemas.mjs:230`) → `readCommandReceipt` (`service.mjs:885`) | UUID format validated client-side (invalid sends no request); read-only GET through `read: call` (`lab-app.ts:411`, `types.ts:142`); exact-key only; no list/search; `UNCOMMITTED`/`UNCONFIRMED` honest; response union `{state:'UNCONFIRMED'}` or `{state:'COMMITTED',operation,resource_id}` | Presentation receipt tests; DB actor/workspace isolation + malformed key 400; E2E invalid-key no request, committed receipt, aborted read no retry |
| Governed metadata inspector | `[data-hg-ta-metadata-toggle]`, `[data-hg-ta-metadata-body]` | `sanitizedAuditMetadata` (`AUDIT_SANITIZATION_VERSION = gd17-audit-metadata-v1`) | Same approval view + event envelope (`payload.event`) + allowlisted business payload keys | Strict allowlists for envelope/payload; non-allowlisted fields removed and counted; secret-shaped values and non-ASCII/free text removed; foreign-tenant events excluded; TR-only? no; `<pre tabindex="0">` scrollable-focusable | Presentation sanitize tests + DB real-row sanitize test; E2E parses JSON and checks no title/description + redaction count; axe 0 violations |
| Unknown outcome handling | `[data-hg-ta-unknown-outcome]` | controller state from `unconfirmedDecisions`, `unconfirmedInfo`, `unconfirmedCreation` | Client-side pending-write tracking (`interaction.ts`, `lab-app.ts`, `selection-store.ts`) | Never retries automatically; explains receipt inspection / refresh; applies to decision and information-request pending attempts | Existing GD15/GD16 flows + Level-4 display; E2E failure injection |
| Context persistence | `loadSelection` / `saveSelection` | `shared/selection-store.ts` human-gate cleaner | `localStorage`/session store namespaced per workspace (existing store) | Allows `level:'4'`, opaque `auditRef` (`event|approval|asset|assessment|firewall|info|workflow:` + safe id), `metadataOpen` boolean; drops malformed/foreign refs; never persists receipt keys or form drafts | Presentation selection test; E2E reload restores level, selected audit ref and metadata collapsed state |
| Motion / responsive / theme | `revealAigasSurface` on in-place surface switch; CSS breakpoints | `controller.ts` `setLevel`; `styles.css` G-D17 section | Existing AIGAS motion tokens (120ms state / 180ms enter / 120ms exit; reduced-motion disable) and existing color tokens | RTL, 320–1920 widths, light/dark; single-column at ≤1100px; no horizontal overflow | E2E responsive loop 320/360/390/768/1024/1440/1920 × light/dark; screenshots in `evidence/gd17/`; axe scan |

## 2. Server contracts relied on

1. `listApprovals` (`src/server/trial/service.mjs:1793`) enriches each approval with `asset`, `assessment`, `firewall`, `events[]`, `ledger_integrity`, `information_request(s)`, `review_reasons`, `derived_status`, `can_decide`, `review_block`.
2. `ledgerAppend` (`src/server/trial/ledger-store.mjs:29`) stores the server-owned envelope under `payload.event` (`event_id`, `event_version`, `event_type`, `tenant_id`, `actor_ref`, `product_origin`, `workflow_id`, `correlation_id`, `causation_id`, `timestamp`, `policy_version`, `data_class`, `payload_digest`, `idempotency_key`).
3. `readCommandReceipt` (`src/server/trial/service.mjs:885`) reads `aigas_command_idempotency` scoped by `tenant_id`, `actor_id`, `request_key`; returns `UNCONFIRMED` when no row exists; validates UUID (400 `INVALID_RECEIPT`).
4. `explainTrialApproval` (`service.mjs:1896`) appends `approval.advisory.completed` with advisory metadata; Level 4 only reads it and never calls it.

## 3. EI-F01..F05 preservation

- **EI-F01** full-chain success requires exact, current event coverage: unchanged. `eventIntegrity` remains the single integrity gate; `auditVerificationItems/Summary` reuse it and never upgrade a state from hash presence alone.
- **EI-F02** firewall anchor requires all anchors (event id, hash, tenant, `firewall.checked`, `payload.correlation_id`, `payload.check_id`): unchanged. `auditRelationships` repeats the same anchor test for the firewall node; failure produces an unconfirmed relation, never a VERIFIED firewall node.
- **EI-F03** advisory staleness snapshot: unchanged; `approval.advisory.completed` is still excluded from context-change staleness in the existing snapshot logic.
- **EI-F04** distinct same-kind events support fieldwise inspection only: unchanged.
- **EI-F05** missing/unknown/conflicting request state cannot enable submission: unchanged.

Evidence: existing `tests/human-gate-gd16-presentation.test.mjs` still passes in the full regression run.

## 4. Security, tenant isolation, and fail-closed rules

- No new mutation endpoint, no new table, no new engine. Level 4 is read-only on recorded data.
- Receipts require exact UUID and are actor + workspace scoped server-side; there is no receipt list/search endpoint.
- Cross-product links use only allowlisted routes and validated identifiers; a link never grants access.
- Sanitized metadata excludes free text (`title`, `description`, `reason`, `response`, `questions`, etc.), secret-shaped values, and foreign-tenant events.
- On chain failure, presentation flips to `VERIFICATION_FAILED` at the break point; prefix rows stay `VERIFIED` only if they fall inside the server-verified prefix; later rows are `NOT_VERIFIED`.
- On tampered hash or unverifiable links the UI exposes the failure and never renders a confirmed relationship.

## 5. AI non-invocation contract

Level 4 does not call Groq or any model. Opening the level, selecting an event/node, copying hash/id, toggling metadata, resizing, inspecting receipts, or reloading only renders recorded data. The only advisory calls in the E2E journey are the two explicit clicks in earlier stages; `advisoryCalls` remains `2` through the entire G-D17 journey.

## 6. Acceptance status buckets (kept separate)

- SOURCE IMPLEMENTATION: implemented in working tree (uncommitted) — `Workspace.astro`, `controller.ts`, `presentation.ts`, `styles.css`, `selection-store.ts`, `types.ts`, `lab-app.ts`.
- LOCAL OPERATIONAL ACCEPTANCE: presentation tests, DB integration on fresh local PostgreSQL 18, authenticated browser E2E, failure injection, security/tenant regression, full local suite executed; see evidence logs.
- CRYPTOGRAPHIC VERIFICATION: limited to the server-returned tenant chain result; UI does not claim independent cryptographic recomputation. `VERIFIED` only for covered rows; tamper test fails closed.
- VISUAL ACCEPTANCE: screenshots generated at 320/390/1024/1440/1920 light/dark plus 360/768 overflow checks; human visual sign-off remains separate.
- STUB AI: advisory HTTP route stubbed; explicit clicks only; Level 4 makes zero calls.
- LIVE GROQ: NOT RUN in this stage.
- PRODUCTION READINESS: NOT ASSESSED; no commit, push, deploy, production migration, or production data access.
