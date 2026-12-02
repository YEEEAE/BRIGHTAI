# BRIGHT-AI — 90-Day SEO & GEO Roadmap
Generated: 2026-12-02 | Market: Saudi Arabia | Language: ar-SA

> Internal execution plan. It is not a ranking guarantee. Every claim below needs evidence from the named source.

## Days 0–7 — Publish gate and baseline
- Owner review of the local diff; approve deploy only after `npm run test:seo` and accessibility smoke pass on the final tree.
- Deploy the reviewed build; verify 67 URLs return 200 and canonical/H1 match the local inventory.
- Export GSC Query × Page for SA, Arabic interface, 16 months; replace the query-only mapping with page-attributed data.
- Confirm GA4 property, events, and no duplicate tags.

**Exit evidence:** deployment SHA, live crawl JSON, GSC query-page export, GA4 realtime check.

## Days 8–21 — Fix evidence gaps
- Desktop Saudi SERP is verified for 15/15; collect mobile SERP and re-check the two pages where intent differs from our target (منصة حوكمة الذكاء الاصطناعي and ai compliance software).
- Resolve the price/SLA and availability conflicts in the business brief vs the commercial offer register. Do not publish 500 SAR or “ready for trial” until the owner records the decision.
- Add page-level GSC mapping and a 30-day baseline snapshot for impressions, clicks, CTR, average position, organic sessions, trial events.

**Exit evidence:** SERP CSV with dates/competitors/features; owner decision record; GSC snapshot.

## Days 22–45 — Content depth and intent completion
- Review the 13 PAA records still MAPPED; add direct answers only where the page lacks one. Keep MERGED_DUPLICATE and REQUIRES_OWNER_APPROVAL decisions.
- Strengthen the weakest commercial pages with verified capability evidence, not new claims: Firewall evaluation scenarios, Human Gate approval failure tests, Ledger evidence verification, Risk Engine methodology status.
- Add one original, evidence-backed guide only if a real gap persists (candidate: AI governance maturity model), with sources and reviewer status.

**Exit evidence:** PAA map status changes with page diff; claim review notes; content QA.

## Days 46–70 — Authority and internal linking
- Build topic clusters around the 7 clusters in `BRIGHT-AI-TOPICAL-AUTHORITY-MAP.json`; every new guide must link to its hub, a product role, and a sector page where relevant.
- Add contextual links from the highest-impression GSC pages to the commercial page that answers the next decision.
- Audit orphan/deep pages monthly; keep max depth ≤ 3 for money pages.

**Exit evidence:** updated link graph with 0 orphans/0 broken; cluster coverage table.

## Days 71–90 — Measure, prune, and decide
- Compare 30/60/90-day GSC: impressions, clicks, CTR, average position by query and page; separate branded vs non-branded.
- Review trial/contact events in GA4; do not treat impressions as commercial success.
- Prune or merge pages that cannibalize; do not delete a published URL without a 301 plan and owner approval.
- Decide next investments from evidence: SERP tool, GSC page-level access, CWV field data, or content production.

**Exit evidence:** before/after report, cannibalization re-check, next-quarter backlog.

## Guardrails
- No keyword stuffing, hidden text, fake reviews, invented clients, certifications, or compliance claims.
- No indexing of /app/, /auth/, /api/, /demo/, /status/, /request-access/, complaints, or private docs.
- No publishing of raw CSV sources or personal data.
