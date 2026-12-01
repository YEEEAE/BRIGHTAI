# T19 — Threat model: application, agents and supply chain

Status: **VERIFIED LOCALLY only.** Target (`brightai.live` / Render / staging) and
any external advisory feed are **NOT VERIFIED** from this workstation. Nothing in
this document is evidence of production readiness, penetration testing or
compliance certification.

Scope: the Node/SSR application, the `/app/api` product surface, the session and
JWT boundary, the agent runtime and its tool boundary, provider egress, and the
dependency chain built from `package-lock.json`.

Out of scope here (owned by other tasks or blocked): DNS/CDN configuration,
database migrations on a target environment, CI ruleset enforcement, and any
third-party penetration test.

## 1. Assets

| Asset | Where it lives | Impact if disclosed or corrupted |
| --- | --- | --- |
| Session bearer token (JWT) | `Authorization` header, `__Host-` cookie for the browser proxy | Full impersonation of one user inside one tenant |
| Tenant data (ledger, risk, human gate, firewall, chat) | PostgreSQL behind RLS + Kernel authorization | Cross-tenant disclosure or silent writes |
| Provider credentials (`GROQ_API_KEY`, private endpoint) | server process environment | Unbounded paid egress, provider impersonation |
| Model prompt/reply text | in-process, never persisted raw | Customer PII or secrets leaving the boundary |
| Agent tool results | Kernel-authorized handlers | Injection, fabricated "verified" evidence |
| Build artefacts / dependencies | `package-lock.json`, `node_modules` | Supply-chain compromise, unpatched advisories |

## 2. Actors and trust boundaries

- **Anonymous internet** → public pages and `POST /api/*` (enterprise inquiry, CSP report, observability). Untrusted.
- **Authenticated tenant member** → `/app/*` and `/app/api/*`. Identity comes only from a verified JWT; the tenant comes from server data, never a request body.
- **Tenant owner/admin** → Kernel administration. Role is re-read per transaction.
- **Agent runtime** → proposes tool calls. It holds no credential, no URL and no authority; Kernel authorizes each call before a server-owned handler runs.
- **Provider (Groq / private Ollama)** → untrusted reply. Every field is schema-validated; nothing from the reply becomes an action.
- **Deployment environment** → trusted for configuration, but every value is shape-validated and a malformed value narrows rather than widens permission.

## 3. Threats, controls and evidence

`PASS` below means the control was exercised by a repeatable local test in this
change. It does not mean the control was verified against a deployed environment.

| # | Threat | Control (server-owned) | Negative test | Status |
| --- | --- | --- | --- | --- |
| T1 | **IDOR**: read or replay another tenant's record by id | Tenant is derived from the verified JWT + Kernel membership (`access.mjs`); RLS as a second gate; client-supplied references are checked with `assertReferenceTenant` and a foreign reference is `409`, never reused | `security-t19-boundary`: cross-tenant reference, malformed reference, guard unavailable | PASS (local) |
| T2 | **CSRF**: a foreign page submits a state-changing request | `harden()` rejects non-GET form-encoded/multipart/text posts without a trusted Origin (`middleware.ts`); every write handler re-checks Origin (`kernel/http.mjs`, firewall, ledger, human gate, risk engine) | `security-t19-boundary`: foreign/missing/`null` origin refused; `security-t19-auth`: origin matrix | PASS (local) |
| T3 | **XSS**: injected script or inline handler | Runtime CSP (`default-src 'self'`, `script-src-attr 'none'`, no `unsafe-eval`, no inline script), `X-Content-Type-Options`, confidential portal surface narrowed to `'self'` | `security-t19-boundary`: CSP assertions | PASS (local) |
| T4 | **SSRF**: make the server fetch an attacker-chosen host | One egress allowlist (`src/server/security/egress.mjs`): frozen purposes, exact origin, bounded path prefix, no credentials/fragments, no IP literals (metadata services denied by name too), `redirect: 'error'` on every provider call | `security-t19-egress`: 11-host refusal matrix, loopback rules, deployment list, "no socket on refusal" | PASS (local) |
| T5 | **SQL injection** | All values are bound parameters (`$1`, `$2`); table/column names are server literals; identifiers are UUID-validated before any query | `security-t19-boundary`: crafted tenant refused before the query; `$1/$2` and parameter arrays asserted | PASS (local) |
| T6 | **Session / JWT forgery** | EdDSA pinned (`algorithms: ['EdDSA']`), issuer + audience locked to one HTTPS origin, `maxTokenAge` 15 min, subject must be a UUID, anonymous role refused, sign-out revocation map | `security-t19-auth`: `alg:none`, HS256, expired, stale `iat`, wrong iss/aud, non-UUID, anonymous, foreign key | PASS (local) |
| T7 | **Auth bypass by path** | Measured: an encoded separator (`%2F`, `%5C`), NUL or double-encoded traversal does **not** reach a handler — the Astro router answers `404` and does not run middleware for the unmatched path (verified on the built standalone server). On top of that, a path that decodes into a separator or parent segment is refused with `400` at the first middleware decision, so the API boundary and the private no-store gate cannot be skipped if a future router starts matching such a path | `security-t19-auth`: encoded `/`, `\`, NUL, double-encoded traversal refused; legitimate encoded text still passes | PASS (local); no live bypass found |
| T8 | **Tool injection / forged tool protocol** | Tools and Zod schemas are server-owned; strict JSON-schema subset; duplicate names, permissive objects, extra keys, orphan tool results, reused call ids and oversized arguments are refused | `security-t19-egress`: schema and message matrices, `parseToolReply` | PASS (local) |
| T9 | **Output leakage** (secrets, PII, stack, internal path) | Baseline `protectText` before egress; Firewall v4 scans decoded views and returns matcher/version with no matched text; tool output is data and instruction-shaped text is replaced; **new:** an application-owned error message is dropped if it contains a newline, stack frame or internal locator, and is redacted as a secret otherwise | `security-t19-egress`, `security-t19-boundary`, existing `firewall-output` | PASS (local) |
| T10 | **Quota abuse** | Secure-chat quotas fail closed without an approved limit; Groq budget ledger reserves before egress and never auto-creates; circuit breaker and concurrency cap; per-process write window for administration | `security-t19-egress`: closed-by-default quota, invalid limit, missing budget store, sandbox disabled | PASS (local) |
| T11 | **Dependency / supply chain** | Committed lockfile is the only install input; SHA-512 integrity and `registry.npmjs.org` over HTTPS required; deterministic CycloneDX SBOM generated offline; static scan refuses credential-shaped strings in the tracked application surface | `supply-chain-t19`, `security-t19-secrets` | PASS (local) |
| T12 | **Origin / caching** | Private surface: `no-store` on browser, CDN and Cloudflare directives, `Vary: Authorization, Cookie`; API success responses default to `no-store` unless a route publishes its own directive; CORS headers stripped; forwarded host is never trusted | `security-t19-boundary`: CORS strip, cache directives, forwarded-host origin | PASS (local) |

## 4. Findings fixed in this change

1. **T4 — no single enforced egress boundary.** Provider destinations were hardcoded per transport with only local checks. Now one allowlist decides, and both AI transports (`ai/groq-gateway.mjs`, `secure-chat/ollama.mjs`) ask it immediately before dispatch. Deployment widening is explicit (`AIGAS_EGRESS_ALLOW`, strict `https://host[:port]`, invalid entry empties the list).
2. **T7 — encoded separators were not refused by the gate.** `decodeURI` leaves `%2F`/`%5C` encoded, so the gate and a later matcher could disagree about the path. Such requests are now `400` before any decision, and the unit test pins the invariant. **Measured limit:** on the built server those paths currently `404` before middleware runs and never reach a handler, so this is defense in depth, not a fix for an observed bypass. Ordinary encoded text (`%20`, `%25`) is unaffected.
3. **T9 — owned error messages were forwarded verbatim.** The API boundary keeps the owned *code* but now drops messages containing a newline, stack frame or internal path, and redacts baseline-protected secrets.
4. **T12 — API success responses had no cache directive.** They now default to `no-store`/`CDN-Cache-Control: no-store`; routes that intentionally publish caching keep it.

Repeatability repair (test-only, no assertion changed): the Ollama timeout test now
holds a referenced timer, because `AbortSignal.timeout` does not keep the event
loop alive and the runner cancelled the assertion; the circuit-breaker test now
resets process-shared breaker state before it runs.

## 5. Residual risk (not fixed here)

| Risk | Why it remains | Next action |
| --- | --- | --- |
| Revocation, write-rate windows and the circuit breaker are **per process** | In-memory maps; a second instance would not see them | Move to a shared store when the service runs more than one instance |
| `AIGAS_EGRESS_ALLOW` empty means the private Ollama endpoint is bounded only by enrollment + connectivity approval | Matches the documented T09 contract; requiring a list would break the approved private-endpoint path without an owner decision | Owner decision to make the list mandatory |
| Dependency **advisories** not evaluated | `npm audit` needs registry egress; this workstation has none | Run in CI (workflow included) and record the result |
| GitHub required checks / no-bypass ruleset not enabled | Administrative repository action; the implementing agent is not authorized to change rulesets or push | Administrator enables `security-t19` as a required check |
| Target/staging behaviour | No authorized deployment | Run the same suites against staging with synthetic data |

## 6. Reproduce

```bash
NODE_OPTIONS="--import=./tests/helpers/no-egress.mjs" \
  node --test tests/security-t19-auth.test.mjs tests/security-t19-boundary.test.mjs \
                tests/security-t19-egress.test.mjs tests/security-t19-secrets.test.mjs \
                tests/supply-chain-t19.test.mjs
node scripts/sbom.mjs --check
node scripts/sbom.mjs --out Audit/t19-security-closure-2026-12-01/sbom.cdx.json
```

The no-egress preload turns any accidental outbound socket into a test failure, so
a suite that passes cannot have reached a provider.
