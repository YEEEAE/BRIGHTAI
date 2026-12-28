# SEO-21.1 — Master Report

**As of:** 2026-12-28  
**Baseline HEAD:** `96eff657c5c70b36f1c0f0de5882e6b990ccc323` (`main`)  
**Status:** PARTIAL — local verification completed for the current build; the original GEO-01..GEO-60 acceptance definitions and independent answer-engine evidence remain unavailable.

## Executive result

- Rebuilt and ran `npm run seo:verify`: **PASS**, 90 routes served 200, 90 sitemap entries, 1,297 links, 523 redirects, 7 gone routes, 5 product checks, 0 blocking issues.
- Local regression checks: `test:seo` 70/70, `typecheck` 0 errors (existing warnings), `test:resources` 9/9, `test:links` 20/20, and `test:security:smoke` PASS.
- Accessibility evidence is mixed and disclosed: the combined run initially failed on the sign-up route's contrast/touch-target checks; a later standalone rerun against the current build passed all 10 pages with 0 axe violations and passed the mobile touch-target and dialog checks. No source edit occurred between those runs, so the cause of the discrepancy is unconfirmed.
- The prior sitewide snapshot's `//` homepage route is a reporting-path artifact, not a reproduced canonical defect: the current build prerendered `/index.html`, and `seo:verify` completed with 0 blockers. No canonical was changed.
- Re-read GSC through 2026-12-25. Returned totals differ from the SEO-20 snapshot for 7d, 28d, and 90d; 180d/365d/maximum match. See `SEO-21.1-GSC-BASELINE.json`.
- The SEO-20 question bank has 300 distinct rows: 153 local-source answer records and 147 candidates (49 each at P0/P1/P2). The 153 are not external engine validation. All 147 candidate owner routes are checked against the current local build; their exact-answer and independent-engine states remain `NOT_VALIDATED` and `NOT_RUN`.
- Prepared 150 product benchmark rows (30 per product) from the existing 180-row benchmark, preserving 50 semantic topic families with three query-intent variants each. All are unexecuted.
- Browser probes: Google Search returned a challenge page; ChatGPT and Perplexity returned HTTP 403. No answer or citation was captured. Gemini, Copilot, and Claude were not probed. No visibility score or citation-rate claim is made.
- Read all 60 live Blogger posts. Observed 47 older posts with `brightaii.com`/legacy brand references and no labels; 2 newer posts link to legacy `/demo/governance/`; 245 links across older articles use `target="_blank"` without `noopener`. Blogger was not modified.

## Evidence and remaining gates

| Area | Result | Evidence |
|---|---|---|
| Build, route/canonical, sitemap, robots, llms, link graph, product schema smoke | PASS locally; not production verification | `SEO-21.1-LOCAL-VERIFICATION.json` |
| SEO/accessibility/security regression checks | PASS on recorded runs, with one initial accessibility failure and a later clean rerun | `SEO-21.1-LOCAL-VERIFICATION.json` |
| GSC totals | Refreshed read-only through 2026-12-25 | `SEO-21.1-GSC-BASELINE.json` |
| 153 answer records | Local provenance retained; external claim support not independently audited | `SEO-21.1-ANSWER-REVIEW.csv` |
| 147 candidates | Owner routes checked in local build; answers and citations not validated | `SEO-21.1-CANDIDATE-REVIEW.csv` |
| 150-question benchmark | Prepared, 5 products × 30, 50 semantic families × 3 variants; no live results | `SEO-21.1-GEO-BENCHMARK-150.csv` |
| Engine accessibility | Google challenge; ChatGPT/Perplexity 403; others not run | `SEO-21.1-ENGINE-PROBE-LOG.csv` |
| Blogger | 60/60 content records read, read-only; findings are indicators requiring owner review | `SEO-21.1-BLOGGER-READONLY-AUDIT.json` |
| Official-source/legal claim review | PARTIAL; source references are not claim validation, no legal opinion | candidate and answer registers |
| GEO-01..GEO-60 criteria | BLOCKED: original definitions unavailable; no invented checklist | `SEO-21.1-ACCEPTANCE.json` |
| Deploy/re-crawl/post-deploy impact | NOT RUN; deployment not authorized | no production changes |

## Important limitations

1. GSC query totals are privacy-filtered; total property metrics are not a complete demand inventory.
2. Search Console results do not establish AI Overviews, ChatGPT Search, Perplexity, Gemini, Copilot, or Claude citations.
3. The 150 benchmark rows are a prepared test set, not observations. Three rows in each semantic family are query-intent variants, not independent topics.
4. Owner-route existence does not prove that a candidate question has a complete, accurate, page-visible answer.
5. Blogger findings do not authorize edits. Older Blogger content contains legal/product assertions that need source and owner review before republishing or updating.
6. No source-code content edits were made in this phase because the available evidence did not establish a specific safe code/content correction; the observed homepage `//` issue did not reproduce.

## Scope control

SEO-22 has not started. No remote write, commit, push, deployment, outreach, paid probe, or Blogger mutation occurred.
