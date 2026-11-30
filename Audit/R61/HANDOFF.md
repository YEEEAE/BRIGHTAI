# R6.1 HANDOFF

**PARTIAL / NO-GO** · 2026-11-30 · Base HEAD `c3ceb762db521fe2abd6113fd7721d908b001032` · Changes in working tree.

## Changes and contracts

- `src/server/secure-chat/ollama.mjs` enforces a process-local concurrency limit and rejects excess submissions before network I/O. It bounds configuration, payload and token usage, distinguishes timeout from provider failure, and releases the slot after success, rejection or cancellation.
- `src/server/secure-chat/adapter.mjs` validates Ollama limits as part of provider readiness. Local traffic goes to the fixed loopback chat endpoint with redirects refused. Errors have no automatic fallback to Groq.
- `.env.example` documents optional settings. Defaults are 90 seconds, one concurrent request per Node process, 3584 input tokens and 512 output tokens within the 4096 combined limit. The adapter additionally applies a conservative serialized byte limit. The production model enrollment gate remains closed.
- `tests/ollama-adapter.test.mjs` verifies zero upstream calls after a denied tool preflight, concurrent excess rejection, malformed reply handling, slot release, exclusion of reasoning, bad configuration and production closure.

## Evidence register

| Evidence | Scope | Result |
|---|---|---|
| Ollama 0.40.18, list/show and GET /v1/models | Local loopback | PASS · qwen3.5:4b, digest prefix 7f3251fa6878 |
| Synthetic text via the application adapter | Local loopback | PASS · expected reply, 16 input and 396 output tokens, 26.64 s including startup |
| Synthetic tool proposal via the application adapter | Local loopback | PASS · policy-check proposal validated by Zod, both policy callbacks reached |
| Structured JSON Schema via response_format and native format | Local loopback capability probes | FAIL · HTTP 501 from both tested interfaces |
| Astro build and HTTP API contract | Local | PASS · 67 public pages and 200/200 HTTP cases |
| Focused Kernel/product suite | Local | 81 PASS, 3 FAIL, 1 SKIP. All three Firewall failures reproduced from a clean archive of base HEAD. The skipped case requires a database fixture. |
| Target Backend connectivity, PostgreSQL acceptance and signing key custody | Staging / production | NOT VERIFIED |

## Product and release status

| Component | R6.1 status |
|---|---|
| Secure Chat | Local inference and tool proposal verified at adapter level. Authenticated inference, tool execution, and resume through real Human Gate remain unverified. |
| Firewall | Existing product and agent remain in place. Three tool-policy fixtures fail on base HEAD. End-to-end zero-call BLOCK and ESCALATE through the target stack remain unverified. |
| Risk Engine | Existing deterministic and advisory layers present. Gateway preflight wiring, structured semantic output and formal matrix acceptance remain open. |
| Human Gate | Existing independent review flow. Live expiry, concurrency, cancellation and resumption through the target provider remain unverified. |
| Ledger | Existing signing and verification tests exercised locally. Key custody, independent anchors and signed evidence across the complete gateway journey remain open. |
| Kernel and Governance Gateway | Existing agent runtime present. A unified production ingress and persistent end-to-end governance lifecycle remain open. |
| Deployment and database | No new migration or deployment in this change. Same-host loopback is the topology exercised. The Render candidate and its target provider connectivity remain unverified. |

R5.1's 34-entry execution order is an inventory of planned work. Product and deployment acceptance still requires direct evidence against the target stack. Existing R5.1 LIVE scores carry forward without remeasurement.
