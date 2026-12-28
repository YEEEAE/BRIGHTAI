# SEO-22.1 — Changed files

All changes are local working-tree edits. No commit, push or deploy.

| File | Change | Reason |
|---|---|---|
| `src/pages/knowledge/[article].astro` | FAQ items get `faq-<slug>-<n>` section id and heading id | 44 answers on 21 knowledge guides resolved only to `#main` |
| `src/pages/docs/topics/[topic].astro` | FAQ items get `faq-<hub>-<n>` anchors | 3 answers on `/docs/topics/ai-governance/` resolved only to `#main` |
| `src/pages/knowledge/ai-governance-saudi.astro` | FAQ anchors (2) | answers resolved only to `#faq` |
| `src/pages/knowledge/pdpl-and-ai.astro` | FAQ anchors (5) | answers resolved only to `#faq` |
| `src/pages/knowledge/saudi-ai-law-binding-vs-guidance.astro` | FAQ anchors (5) | answers resolved only to `#faq` |
| `src/pages/knowledge/iso-42001-saudi.astro` | FAQ anchors (5) | answers resolved only to `#faq` |
| `src/pages/knowledge/sdaia-ai-adoption-framework.astro` | FAQ anchors (5 hard-coded articles) | answers resolved only to `#faq` |
| `src/data/paa-faqs.ts` | Removed the two FAQ entries that duplicated the sector direct answers; added optional `id` and explicit ids for the remaining enterprise/manufacturing FAQ items | duplicate question headings on two sector pages; keep existing anchors stable |
| `src/components/FaqAnswers.astro` | Uses `item.id` when present | keep `faq-solutions-enterprise-2/3` and `faq-solutions-manufacturing-2/3` anchors unchanged |
| `src/pages/solutions/[sector].astro` | Direct answer is added to the page FAQPage schema (`faqSchema(..., extra)`) | FAQPage keeps the question after removing the duplicate FAQ item |
| `redirects.json` | Added `/hub/agentic-ai-governance/` → `/docs/topics/ai-governance/` | GSC-observed legacy URL had no route and no redirect (1 impression, avg position 7) |
| `tests/seo-redirects.test.mjs` | One assertion row for the new redirect | regression guard for the fix |

Audit outputs are in `Audit/SEO-MASTER/SEO-22.1/` (new phase directory). `Audit/SEO-MASTER/SEO-22/` historical evidence was not modified.
