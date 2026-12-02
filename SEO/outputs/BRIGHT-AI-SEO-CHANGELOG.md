# BRIGHT-AI — SEO Change Log
Date: 2026-12-02 | Scope: local workspace only | Deployed: no

## Source ingestion
- Parsed all 10 CSV/TXT sources with a UTF-8, quote-aware parser. Counts: 57 keywords, 15 candidates, 59 observed queries, 73 PAA records, 5 product files.
- Built `SEO/outputs/sources.json` as the normalized working copy; originals untouched.

## Discovery
- Built 84 HTML artifacts: 67 indexable, 17 excluded by policy.
- Crawled the live sitemap: 67/67 URLs return 200, canonical matches, one H1 each.

## On-page
- Homepage title separated from the governance guide to reduce cannibalization.
- Product index H1: “مختبرات AIGAS” → “منتجات حوكمة وأمان الذكاء الاصطناعي AIGAS”.
- Product H1s now carry the Arabic search intent and product name instead of the English product name alone.
- Sector titles now start with “حلول حوكمة الذكاء الاصطناعي…” while H1 keeps the sector query; solution vs guide intent split documented.
- H1/metadata updates: /solutions/, /resources/, /compliance/, /pricing/, /trust/, /contact/, /kernel/, the three pillar pages, and the responsibility/evidence matrix title.
- 5 product pages and 4 sector pages gained visible PAA FAQs + FAQPage schema.
- 14 knowledge slugs gained AnswerUnits PAA answers; 9 legacy static guides now render AnswerUnits.
- New guide pages render their existing `related` field as an internal-link block.

## Entity & schema
- Organization schema adds `areaServed: Saudi Arabia` and `knowsLanguage`. No address/legalName/sameAs/credentials were added because they are unverified and the project test forbids them.

## SERP verification
- OpenSEO get_serp_results, locationCode 2682 (Saudi Arabia), desktop, top 5 organic, 2026-12-02: 15/15 candidates verified. AI Overview present on all 15. Mobile SERP not run.
- Two intent mismatches documented: منصة حوكمة الذكاء الاصطناعي (regulatory/data-governance intent) and ai compliance software (compliance-software comparison intent).

## Validation
- `npm run build`: PASS (67 indexable).
- `npm run test:seo`: PASS 22/22 (includes new `tests/seo-keyword-coverage.test.mjs`).
- `npm run test:accessibility:smoke`: PASS, failures [].
- Internal link graph: 0 orphans, 0 broken, max depth 3.
- No deployment, commit, push, DNS, database, GSC, GA4, or pricing change.

## Files changed
- `src/pages/index.astro`, `src/pages/products/index.astro`, `src/pages/products/[product].astro`, `src/pages/solutions/[sector].astro`, `src/pages/solutions/index.astro`, `src/pages/resources/index.astro`, `src/pages/compliance.astro`, `src/pages/pricing.astro`, `src/pages/trust.astro`, `src/pages/knowledge/[article].astro` + 9 knowledge pages.
- `src/components/LabShell.astro`, `src/components/ProductCatalog.astro`, new `src/components/FaqAnswers.astro`.
- New `src/data/paa-faqs.ts`; extended `src/data/answer-units.json`; `src/data/organization.ts`.
- New `tests/seo-keyword-coverage.test.mjs`; `package.json` test:seo includes it.
