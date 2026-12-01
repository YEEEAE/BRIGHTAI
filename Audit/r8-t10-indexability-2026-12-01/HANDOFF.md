# R8 T-10 — Indexability handoff

**Status: PARTIAL.** Base SHA `a91d4d02121ffef5567a3f61094226ec7828c2b6` plus the working-tree changes below; local macOS/Node build and Google Search Console property `https://brightai.live/`. No production configuration or data changed. This SHA identifies the base, not the uncommitted patch or deployed origin.

## Dependencies and evidence

T-01 / F-01 remains NOT VERIFIED: the previous `Audit/r8-t06-ga4-2026-12-01/HANDOFF.md` reports no T-01 handoff and unverified origin/deployment identity. No T-01 handoff was found. T-99 depends on T-10. R8 EV-005 measured 67/67 sitemap responses 200 in a 123 URL crawl; EV-019 measured Search Console performance for 2026-11-01–28 and reported sitemap submissions; EV-032 inspected all 67, with 57 indexed and 10 excluded. Accessibility is not indexing. Between R8 SHA `4bd4888d49fada2b6ac1c5ad9deb3fb1f0bf40c4` and base HEAD, the two named SEO files and redirects.json did not change; among src/pages and src/components only auth/sign-up changed.

## Modified Files

- `scripts/seo-build.mjs`: reject a Googlebot-specific `noindex` or `none` on an otherwise indexable built page.
- `tests/seo-build.test.mjs`: regression for the conflict and deliberate noindex pages.
- This new handoff preserves the requested evidence and follow-up. No files deleted; no HTTP API, DB, redirect or external integration contract changed. The build validation contract is stricter.

## Implemented Changes

The existing build already checks explicit robots, sitemap equality, one self canonical, and configured HTML aliases. The new guard closes a gap where a crawler-specific exclusion could override the general index directive. It is preventive; no evidence identifies this gap as the cause of the ten current Google results. Rollback: revert this guard and its test if it incorrectly excludes a legitimate page; investigate the specific directive first. No arbitrary redirect or noindex changes were warranted by Google statuses alone.

## Tests Executed

- `npm run test:seo`: PASS 18/18 on base SHA plus patch, including local Node HTTP sitemap and legacy redirects. Initial sandbox attempt: build passed, 3 HTTP cases cancelled by loopback `EPERM`; rerun with loopback permission passed. Build emitted an existing Vite `node:crypto` browser externalization warning.
- Local built HTML link traversal: all ten below index/follow, self-canonical, reachable from `/` in 1–2 links; incoming links counted by source HTML page, configured aliases counted from redirects.json. This is not a production crawl.
- Read-only Search Console URL Inspection via OpenSEO on 2026-12-01: all ten returned NEUTRAL. This reports Google's stored index state, not a live test. Direct production HTTP comparison BLOCKED: local DNS lookup failed. A web fetch of Kernel was cached and cannot establish current headers; two other web fetches failed. Consequently no full comparative live crawl or per-link live redirect chain was established.
- `git diff --check`: PASS before handoff creation; no test data sent to production.

## Acceptance Results

Historical exclusion → current inspection; local depth / incoming pages / configured alias count:

| Path | R8 → 2026-12-01 Google state | Local depth / incoming / aliases |
|---|---|---|
| `/docs/topics/ai-data-security/` | discovered → discovered | 2 / 8 / 2 |
| `/docs/topics/ai-governance/` | unknown → discovered | 2 / 8 / 3 |
| `/kernel/` | noindex → noindex | 1 / 79 / 3 |
| `/knowledge/ai-governance-saudi/` | unknown → unknown | 1 / 12 / 4 |
| `/knowledge/iso-42001-saudi/` | unknown → unknown | 2 / 4 / 2 |
| `/knowledge/prompt-injection/` | unknown → unknown | 2 / 6 / 2 |
| `/knowledge/saudi-ai-law-binding-vs-guidance/` | unknown → unknown | 2 / 8 / 2 |
| `/knowledge/saudi-ai-ethics-principles/` | unknown → discovered | 2 / 7 / 2 |
| `/knowledge/sdaia-ai-ethics-self-assessment/` | discovered → unknown | 2 / 4 / 2 |
| `/knowledge/sdaia-generative-ai-guidelines/` | discovered → unknown | 2 / 8 / 2 |

Google's Kernel noindex refers to its last crawl on 2026-11-13, with Google and declared canonical matching. The local current page is index/follow; neither proves the current live response nor that Google has recrawled it. Unknown/discovered states have no fetch or canonical verdict in this inspection. A snapshot on 2026-12-01 is not a completed monitoring window. Acceptance NOT VERIFIED: production redirect chains and canonical decisions per URL and subsequent observation remain open.

## Closed Requirements

None. R8 §23 and §24 remain open at their full scope; local guard and tests alone do not establish indexing.

## Remaining Requirements

Establish T-01 deployed origin and SHA; compare live HTTP status, robots headers/meta, canonical, internal links and each relevant historical alias with local decisions; correct only demonstrated discrepancies in an approved change; then repeat Search Console inspections after deployment across a documented window, retaining each date, Google crawl timestamp and result. Search Console does not guarantee recrawl or indexing. No recrawl request or external change was made.

## Score Changes

Not calculated: relevant criteria and final denominator were not remeasured. The historic 57/67 is not a current full-sample score; only the ten previously excluded URLs were reinspected.

## Next Task Dependencies

T-01 remains open; T-10 remains PARTIAL and T-99 depends on verified acceptance. An approved deployment and subsequent observation are necessary before attributing any Google outcome to this patch.
