# SEO-14 Changed Files

> Working tree only; no commit/push/deploy. Evidence logs sanitized and tracked via the new Audit evidence exception.

## Source / product content
- `src/content/product-marketing/secure-chat.md` — added #capability-boundaries, #conversation-lifecycle, #privacy-boundaries, #ledger-boundary, #control-matrix, #enterprise-adoption, #saudi-regulatory, #sector-use-cases, #positioning-boundaries, #evaluation-checklist; 5038 -> 6485 Arabic words.
- `src/pages/products/secure-chat.astro` — synthetic-only scope notes, lab/RAG limits, evaluation checklist/lab CTAs; protected title/description/H1/canonical unchanged.
- `src/data/paa-faqs.ts` — Secure Chat FAQ 3 -> 12 (visible + FAQPage schema).
- `src/data/product-answer-briefs.ts` — corrected Secure Chat audit/retention answer to match code.
- `src/data/knowledge-hubs.ts`, `src/pages/knowledge/[article].astro`, `src/pages/knowledge/protect-company-data-chatgpt.astro`, `src/pages/knowledge/prompt-injection.astro`, `src/pages/knowledge/ai-use-policy-employees.astro`, `src/pages/governance-lab/[guide].astro` — contextual links to Secure Chat boundaries and checklist; protect guide title/H1/canonical unchanged.
- `src/data/resources.json`, `public/resources/v1.0-2026-12-27/*`, `src/pages/resources/[slug].astro`, `src/pages/resources/index.astro`, `src/data/page-discovery.ts` — new Arabic evaluation checklist resource (template/example/README, no login).
- `src/server/seo/page-registry.mjs`, `redirects.json` — registered `/resources/secure-chat-evaluation/` + aliases (83 -> 84 public pages, manifest redirects 499 -> 501).
- `public/measurement-core.mjs`, `public/measurement.mjs` — secure-chat product events and evaluation asset in fixed contract; demo selector.
- `tests/measurement.test.mjs`, `tests/product-search-journey.mjs`, `tests/internal-link-quality.test.mjs` — updated contract coverage, secure-chat journey, baseline page-addition handling without weakening protection.

## Evidence integrity
- `.gitignore` — added `!Audit/**/evidence/*.log` and nested exception for reviewed evidence logs (no env/DB/secret files affected).
- `scripts/seo-evidence-index.mjs` — SHA-256 evidence index builder/verifier, source digests, historical-missing classification, secret-shaped scan.
- `scripts/run-with-evidence.mjs` — sanitized log runner with exit code.
- `tests/evidence-index-integrity.test.mjs` — evidence index integrity test.
- `package.json` — added test:evidence / evidence:index / evidence:check and appended evidence test to test:seo.

## Phase outputs
- `Audit/SEO-MASTER/SEO-14/*` — 50+ deliverables, interactive Arabic RTL report, sanitized evidence logs, visual before/after summaries.
- `.agents/mind/01-mind-latest.md` — updated Current State + Ledger (brief).

## Not changed (constraints)
- No Secure Chat runtime, provider/model, encryption, APIs, database, auth/roles, retention policy, pricing, or trial policy changed.
- No Ledger event type/source added; no production settings modified; no external messages sent; no credits purchased.
