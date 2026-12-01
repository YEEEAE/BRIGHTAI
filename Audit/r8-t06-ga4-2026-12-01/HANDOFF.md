# R8 T-06 — GA4 measurement handoff

**Status: PARTIAL.** Local macOS, base HEAD `4ebeb2e21dc368834a4a210af752d01a95d1beed` plus the uncommitted changes below. No production data or external configuration changed. No approved isolated GA4 property or receiving report was identified.

## Dependencies and evidence

The previous `Audit/r8-t02-migration-parity-2026-12-01/HANDOFF.md` identifies R8 T-01 as NOT VERIFIED; no T-01 handoff was found. R8 EV-004 reported the laboratory HTTP 200 but did not retain CSP headers; EV-028 reports historical aggregate events, not receipt of the observed interaction; EV-036 reports worker routes on both production hosts; EV-040 reports connection failures to analytics and google.com but explicitly does not establish the blocking cause. The local source files and tests named in T-06 have no committed changes between R8 closing SHA `4bd4888d49fada2b6ac1c5ad9deb3fb1f0bf40c4` and base HEAD. The deployed worker and origin identity remain unverified.

Local `connect-src` permits `*.google-analytics.com` but not `www.google.com`; that source-level observation does not prove the effective live CSP or why either request failed. The bootstrap configures GA4 and loads its script without an explicit analytics consent gate; the measurement status is an operational control, not user consent. Secure Chat's worker bypass and confidential policy are covered locally, but no test network capture establishes absence of transmission. Existing tests cover a single tag in representative HTML, not every deployed page or independently deployed worker version.

## Modified Files

- `cloudflare/workers/ga4-injector/index.mjs`: reject injection on hosts other than the two production domains, before HTML rewrite; no API or DB contract change.
- `tests/ga4-edge-worker.test.mjs`: regression for localhost, staging and deceptive suffix; synthetic responses only.
- This handoff is new to preserve the required evidence and open dependencies. No files deleted.

## Implemented Changes

Host guard prevents the local worker implementation from injecting the production tag into other hosts. No CSP relaxation, consent implementation, production integration or deployment was made. Rollback requires an approved operational decision to restore the prior injection/measurement rule.

## Tests Executed

`node --test tests/measurement.test.mjs tests/ga4-edge-worker.test.mjs`: PASS 17/17, 0 skipped; `git diff --check`: PASS (Git fsmonitor warning). Test network and receiving report: NOT RUN, no identified approved isolated stream; direct read-only DNS lookup for the live laboratory failed in this environment. The evidence applies to the base SHA plus working tree; SHA-256 of worker `9001f36e2e06c53462b405108ab730c015cec9ddd6e3e8e9d2551b291032302f`, worker test `fece3ffa401fa5096bf6b84383ad0f84e3f81cba615b0a0e31ae2aabf662b29e`.

## Acceptance Results

NOT VERIFIED: one allowed event after consent, network-to-receipt comparison, no private chat transmission, actual effective CSP and exact source of the observed failure. Local unit evidence alone does not establish any of these end-to-end results.

## Closed Requirements

None. R8-0012 is a LIVE criterion and remains open.

## Remaining Requirements

Identify an approved isolated property/stream and approved consent contract; inspect current response CSP and deployed worker identity; reproduce with sanitized browser network/console evidence; implement the smallest justified correction and consent gate; compare a single allowed event to the receiving report and verify no private-chat transmission. Preserve no-CSP-relaxation policy unless a supported and approved change is justified. R8 §25 is broader than this test.

## Score Changes

Not calculated: criteria and final denominator have not been remeasured. Historical R8 scorecard records R8-0012 as FAIL_VERIFIED; current live status is not verified.

## Next Task Dependencies

T-01 origin/deployment identity remains NOT VERIFIED. T-06 remains open; final gate T-99 depends on verified acceptance and associated gates.
