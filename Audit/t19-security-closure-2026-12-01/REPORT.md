# T19 — Security closure: application, agents, supply chain

- **Task:** T19 (P0) — أدلة E71-07, E71-10, E71-12, E71-17
- **Repository:** `/Users/yzydalshmry/Desktop/BRIGHTAI` (local, original working directory)
- **Branch / SHA:** `main` @ `0f5d885588ec63e8e1ade9879df349eab6911aa3` (unchanged; working tree only)
- **Environment:** macOS (darwin), Node `v22.23.5`, npm `10.9.7` — matches `package.json` engines
- **Process isolation used:** synthetic keys/fixtures, `tests/helpers/no-egress.mjs` preload, no provider call, no live database, no deployment
- **Operations not performed:** push, merge, deploy, GitHub ruleset/permission change, migration on any target, paid provider call

## 1. What changed and why

| File | Change | Reason |
| --- | --- | --- |
| `src/server/security/egress.mjs` (new) | Single server-owned egress allowlist: frozen purposes, exact origin + bounded path prefix, credential/fragment/IP-literal/metadata-service refusal, strict deployment widening, `guardedFetch` forcing `redirect: 'error'` | T4/SSRF: destinations were enforced separately in each transport |
| `src/server/secure-chat/ollama.mjs` | Endpoint configuration and every provider call pass through the allowlist | T4: one decision, and it runs on the final URL |
| `src/server/ai/groq-gateway.mjs` | Groq destination asserted through the same allowlist before `fetchImpl` | T4: a future literal edit or injected transport cannot retarget |
| `src/server/api/routes.mjs` | `encodedPathRejection()` — refuses paths that decode into `/`, `\`, NUL or `..` | T7: the gate and a later matcher must not disagree about the path |
| `src/middleware.ts` | Applies that rejection as `400` before any surface decision | T7: defense in depth, before API/portal classification |
| `src/server/api/boundary.mjs` | `publicMessage()`: an owned error message is dropped when it contains a newline, stack frame or internal locator, and secret-redacted otherwise. Success responses default to `no-store` + `CDN-Cache-Control: no-store` | T9/T12: owned messages were forwarded verbatim; API payloads could be cached without a directive |
| `scripts/sbom.mjs` (new) | Deterministic CycloneDX 1.5 SBOM from `package-lock.json`; `--check` enforces HTTPS registry, SHA-512 integrity, no credentials; EPIPE-safe CLI | T11: artefact + policy gate, offline |
| `tests/security-t19-auth.test.mjs` (new) | 10 tests: JWT/session/auth-bypass/origin | T6, T7, T2 |
| `tests/security-t19-boundary.test.mjs` (new) | 10 tests: CSRF, IDOR, SQL binding, XSS headers, caching, error-body leakage | T1, T2, T3, T5, T9, T12 |
| `tests/security-t19-egress.test.mjs` (new) | 13 tests: SSRF matrix, loopback rules, deployment list, tool injection, output leakage, quota gates | T4, T8, T9, T10 |
| `tests/security-t19-secrets.test.mjs` (new) | 3 tests: static credential scan over tracked application files; `.env` never tracked | T11 |
| `tests/supply-chain-t19.test.mjs` (new) | 5 tests: SBOM determinism/completeness, tampered-lockfile refusal | T11 |
| `tests/helpers/security-env.mjs` (new) | Env set/restore helper for synthetic test values | test support |
| `.github/workflows/security-t19.yml` (new) | CI job running the suites, lockfile policy and SBOM digest | T11 gate as code (not enabled — see §6) |
| `docs/security/THREAT-MODEL-T19.md` (new) | Threat matrix (12 threats), fixes, residual risk, reproduce steps | T19 threat model |
| `tests/ollama-t09-provider.test.mjs` | Repeatability only: referenced timer for the timeout assertion; breaker state reset; `NODE_ENV` restated per block | The suite was order/event-loop dependent, not repeatable |

No route, method or operation was added; the API denominator is unchanged
(71 paths / 118 methods / 90 operations as recorded in the project mind).

## 2. Verification (executed on the final working tree)

| Command | Result | Exit |
| --- | --- | --- |
| `NODE_OPTIONS=--import=./tests/helpers/no-egress.mjs node --test tests/security-t19-{auth,boundary,egress,secrets}.test.mjs tests/supply-chain-t19.test.mjs tests/ollama-t09-provider.test.mjs` | 50/50 pass (auth 10, boundary 10, egress 13, secrets 3, supply 5, ollama 9) | **0** |
| `NODE_OPTIONS=… node --test --test-concurrency=1 tests/*.test.mjs` | 771 tests: 748 pass, 1 fail, 22 skip | **1** (see §5) |
| `node scripts/sbom.mjs --check` | `{"check":"lockfile","result":"PASS","packages":417}` | **0** |
| `node scripts/sbom.mjs --out Audit/t19-security-closure-2026-12-01/sbom.cdx.json` | 417 components written | **0** |
| `npm run build` | `[build] Complete!`, 67 public pages, seo-coverage PASS | **0** |
| `git diff --check` | no whitespace errors | **0** |
| Built standalone server (`NODE_ENV=production node dist/server/entry.mjs`) probe | `/app%2Fapi%2Fkernel/`, `/app%5Capi%5Ckernel/`, double-encoded traversal → `404` without reaching a handler; `/app/api/kernel/` → `503 APP_UNAVAILABLE` with `Cache-Control: private, no-store`, `Vary: Authorization, Cookie`, `x-aigas-error-contract: aigas-error-v2` | n/a |

**SBOM digest:** `sha256:a2ff22e170ef82c3320f250c455b92484a594741e2c15131e81b5154e61a0cb9`
(`Audit/t19-security-closure-2026-12-01/sbom.cdx.json`, 417 components, no timestamp field).

## 3. Evidence references

| Reference | Where the supporting evidence is in this pack |
| --- | --- |
| E71-07 | §1 rows for `routes.mjs`/`middleware.ts` + `security-t19-auth` "encoded separators…"; measured 404 on the built server (§2) |
| E71-10 | §1 `egress.mjs` rows + `security-t19-egress` "only the approved Groq origin…", "cloud metadata…", "loopback…", "deployment allowlist…", "a refused destination never opens a socket" |
| E71-12 | §1 `boundary.mjs` rows + `security-t19-boundary` "application error body…", "thrown handler error…", "CORS/caching", and `security-t19-egress` "credentials never leave as text" |
| E71-17 | §1 `sbom.mjs`/workflow rows + `supply-chain-t19`, `security-t19-secrets`, SBOM digest |

The audit report `Audit/BRIGHTAI-R71-UNIFIED-AUDIT-AND-PROMPTS.html` was **not**
treated as an authorization for any operation, and its evidence wording was not
re-read or redefined here.

## 4. Criteria status (denominator unchanged)

Status vocabulary per project rules: `PASS` (local evidence), `PARTIAL`,
`NOT VERIFIED`, `BLOCKED`. No criterion was added or removed.

| Criterion | Status | Evidence / limit |
| --- | --- | --- |
| R7-04-01 | PASS (local) | Path/surface decisions pinned by `security-t19-auth`; encoded alias refused; built-server probe |
| R7-04-02 | PARTIAL | API boundary behavior PASS locally (228/228 contract suite + new negatives); target environment NOT VERIFIED |
| R7-14-03 | PARTIAL | Egress allowlist enforced in both AI transports; observability/inquiry transports keep their own HTTPS checks (documented residual) |
| SE-01 | PASS (local) | 12-threat model with controls, tests and residual risk |
| SE-02 | PASS (local) | Negative tests for IDOR, CSRF, XSS, SSRF, SQLi, session/JWT, auth bypass |
| SE-03 | PASS (local) | Egress allowlist + tool-injection and output-leakage refusals |
| SE-04 | PASS (local) | Quota gates closed by default; budget store failure closes egress |
| SE-05 | PARTIAL | Secrets/PII handling pinned by tests and `protectText`; no live DLP claim |
| SE-06 | BLOCKED | GitHub required checks / no-bypass ruleset needs repository administration (no push/permission change authorized) |
| QA-01 | PASS (local) | Suites are repeatable, isolated from network by preload |
| QA-02 | PASS (local) | 50/50 focused, exit 0 |
| QA-03 | PASS (local) | `git diff --check` 0; no secrets in diff (static scan) |
| QA-04 | PARTIAL | Full suite 748/771 with one environment-bound DB test (see §5) |
| QA-05 | PASS (local) | SBOM generated, policy check enforced |
| QA-06 | BLOCKED | Dependency advisories need registry egress; CI step provided, result NOT RUN here |
| R6-08 | PASS (local) | No secrets/PII in artefacts; SBOM and tests carry no credential-shaped value |

## 5. Known failures and their classification

- `tests/secure-chat-db.test.mjs` → `database "yzydalshmry" does not exist`.
  Environment: no PostgreSQL instance/database in this workstation. Not caused by
  this change (the test connects before touching any T19 code) and not fixed by
  weakening the test.
- All other suites pass. The five previously cancelled Ollama tests now pass; the
  cause was `AbortSignal.timeout` not holding the event loop plus process-shared
  breaker state, both repaired in the test file without changing assertions.

## 6. Blockers (not bypassed)

1. **GitHub ruleset / required checks** — requires repository administration and a
   remote write; not authorized. The workflow exists as code and is **not enforced**.
2. **Dependency advisories** — `npm audit` needs registry egress; this workspace has
   none (the test preload forbids it). The CI workflow runs the check; local result:
   `NOT RUN`.
3. **Target/staging/live verification** — no authorized deployment.
4. **Single-instance assumptions** — revocation map, write-rate window and provider
   circuit breaker are per process (recorded as residual risk).

## 7. Rollback

No data, schema, contract or deployment was changed, so rollback is file-local.

1. **Egress allowlist regression** (breaks T09/provider readiness): repair the
   allowlist; if it cannot be repaired, disable the provider route
   (`AIGAS_GROQ_DISABLED=true`, unset `AIGAS_SC_PROVIDER=ollama`) rather than
   restoring an unconstrained host. Do **not** reintroduce an open destination.
2. **Middleware `400` on encoded paths** (blocks a legitimate path): revert only
   `src/middleware.ts` and the `encodedPathRejection` call; the helper and its unit
   test can stay. The surface gates remain unchanged.
3. **Error-message sanitisation** hides a needed message: revert only
   `publicMessage` in `src/server/api/boundary.mjs`; never forward an unowned or
   stack-bearing message.
4. **Cache directive on API success**: revert the `no-store` default only for the
   specific route that needs caching, by setting its own directive.
5. **Full revert**: `git restore` the six modified files and delete the new files
   listed in §1; the working tree returns to `0f5d8855…`.
