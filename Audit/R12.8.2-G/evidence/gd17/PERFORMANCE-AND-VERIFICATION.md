# G-D17 — Performance & Verification Evidence

- Run date: 2026-12-21
- HEAD when evidence was generated: `1f9c480de06d` plus working-tree G-D17 implementation (uncommitted)
- Environment: local macOS, Node v22.23.5, PostgreSQL 18.6 on `127.0.0.1:5455` (disposable local databases), built Astro output, authenticated browser E2E against local OAuth fixture, Groq advisory HTTP route stubbed in browser (no live provider call).

## Local performance measurements (authenticated browser, 390x844, headless Chrome)

From `GD17_PERF` in `gd17-e2e-run.log`:

| Measurement | Value |
|---|---:|
| Level 3 → Level 4 in-place switch | 67 ms |
| Metadata disclosure toggle (render + ARIA state) | 43 ms |
| Receipt inspection (COMMITTED receipt over HTTP) | 144 ms |
| Receipt HTTP requests during journey | 2 (1 committed, 1 injected failure; no automatic retry) |
| Advisory HTTP calls during entire journey | 2 (both explicitly clicked earlier in G-D15/G-D16; 0 from Level 4) |
| Verification inspector event rows on selected case | 9 |

These are local single-run measurements, not production latency claims.

## Verification runs

- `tests/human-gate-gd17-presentation.test.mjs`: 13 PASS, 0 FAIL (pure derivations + selection cleaner).
- `tests/human-gate-gd17-db.test.mjs`: 1 PASS, 0 FAIL on fresh local PostgreSQL 18 (`brightai_gd17_db_test`) — recorded fields, firewall anchor, verification coverage, tamper failure, receipts scoped to actor/workspace, sanitized metadata.
- Authenticated browser E2E (`node tests/auth-browser.e2e.mjs` with fresh `brightai_gd17_e2e_test`): PASS, including G-D17 Level-4 journey, invalid-key no-request, committed receipt, aborted receipt failure injection with no retry, persistence after reload, responsive 320–1920 light/dark, axe WCAG 2.2 AA scan of `[data-hg-level-view="4"]` (0 violations), and zero advisory calls from Level 4.
- Visual evidence: `gd17-technical-audit-{320,390,1024,1440,1920}-{light,dark}.png` in this directory.

## Status boundaries

- SOURCE IMPLEMENTATION: implemented in working tree, uncommitted.
- LOCAL OPERATIONAL ACCEPTANCE: presentation, DB, E2E and full unit/regression suite evidence collected.
- CRYPTOGRAPHIC VERIFICATION: only the server-returned tenant chain result is claimed; tamper test proves fail-closed presentation. No independent recomputation of ledger hashes is claimed by the UI beyond the server contract.
- VISUAL ACCEPTANCE: screenshots generated; human visual sign-off is separate from automated capture.
- STUB AI: advisory route stubbed; explicit clicks only; Level 4 makes no calls.
- LIVE GROQ: NOT RUN (no live provider call in this stage).
- PRODUCTION READINESS: NOT ASSESSED; nothing committed, pushed, deployed, or migrated on production.
