# SEO-23 execution handoff — ready with documented limitations

**State: READY FOR OWNER PLANNING — with open external/owner items. SEO-23 was not started.**

## What SEO-23 can use now
- `SEO-23-CTR-OPPORTUNITIES.csv`: 487 GSC rows (world 265 / Saudi 222; date range per row up to 2026-12-26) enriched with resolved canonical, current `<title>` and meta description from the final build, search intent, snippet alignment heuristic, opportunity class, confidence and protected-query flag.
- `SEO-23-SNIPPET-BASELINE.json`: summary + list of 53 public pages with NO GSC data (distinct from ZERO_CLICKS) + `NO_DATA` vs `ZERO_CLICKS` rule + protected query matches.
- Opportunity classes: HIGH_IMPRESSION_ZERO_CLICK (43), LOW_IMPRESSION_ZERO_CLICK_RANKING_PAGE_2 (38), LOW_CTR_FOR_POSITION_REVIEW (34), RESOLVE_DESTINATION_FIRST (3, legacy `/404/` and unresolved `/hub/agentic-ai-governance/` if the export predates deploy), MONITOR (369).
- Protected queries: 29 (SEO-08 register). Title/H1/canonical of protected pages must not change without documented justification.
- Experiments and measurement windows: `EXPERIMENT-REGISTER.csv` (7/14/28/60/90 days, only after owner deploy).

## Limitations to carry into SEO-23
- No new GSC fetch in SEO-22.1 (connector unavailable). Rows reflect the SEO-22 export.
- Observed SERP snippets are `NOT_COLLECTED` (no live SERP capture). Snippet alignment is a query/title token heuristic only.
- No expected-CTR model or benchmark was invented.
- External AI visibility is UNKNOWN: 2 observations only (Gemini, Perplexity); see `EXTERNAL-MEASUREMENT-STATUS.json`.
- Do not start metadata rewrites until the owner accepts the baseline and the site is deployed.
