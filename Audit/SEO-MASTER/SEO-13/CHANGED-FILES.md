# SEO-13 Changed Files

HEAD: `ab6cc27aca9f9d31114938ed8d35eaa29958ddfe` (changes are local working tree only; no commit/push/deploy).

| State | Path | Purpose |
|---|---|---|
| M | `src/content/product-marketing/ledger.md` | Rewrote AI capability claims to verified scope; corrected Secure Chat statement; added lifecycle, positioning, integrity, control matrix, privacy, regulatory, sector, limits, resource sections. |
| M | `src/pages/products/ledger.astro` | Added #evidence-lifecycle, #capability-boundaries, #evidence-resources sections and supporting CSS; Title/H1/canonical unchanged. |
| M | `src/data/paa-faqs.ts` | Added 8 verified Ledger FAQ answers (total 12), feeding visible FAQ + FAQPage schema. |
| A | `src/data/evidence-context-links.ts` | Added 6 secondary editorial links from evidence-heavy guides to Ledger/checklist. |
| M | `src/pages/knowledge/[article].astro` | Renders optional evidence-context link paragraph in guide. |
| A | `public/resources/ai-evidence-register-checklist.md` | New downloadable Arabic evidence register checklist (no login). |
| M | `public/measurement-core.mjs` | Allow ledger in fixed public interaction event contract. |
| M | `public/measurement.mjs` | Instrument ledger product page demo radio and CTA events with existing schema only. |
| M | `tests/measurement.test.mjs` | Assert ledger events accepted and extra properties rejected. |
| M | `tests/product-search-journey.mjs` | Extend browser journey to ledger product page. |
| A | `scripts/seo13-visual-capture.mjs` | Reusable responsive/visual capture script used for before/after evidence. |
| A | `Audit/SEO-MASTER/SEO-12/LOCAL-VERIFICATION-CLOSURE.json` | SEO-12 closure gate evidence. |
| M | `.agents/mind/01-mind-latest.md` | One-line SEO-13 state entry for next session continuity. |
| A | `Audit/SEO-MASTER/SEO-13/**` | Audit deliverables and evidence. |

## Verification of changed files

- `npm run build`: PASS
- `npm run typecheck`: 0 errors / 0 warnings / 21 hints
- `npm run test:seo`: 48/48 PASS
- `npm run seo:verify`: 83 routes, 1192 links, 0 blocking
- `npm run test:links`: 20/20 PASS
- Product marketing acceptance: 5 products PASS after change
- Ledger DB tests on PG18.6: 18 pass, 1 skip (restore rerun PASS separately)
- Security smoke, accessibility smoke, performance budget, visual capture: PASS

No API, schema, migration, pricing, auth, retention, or evidence-integrity code changed.
