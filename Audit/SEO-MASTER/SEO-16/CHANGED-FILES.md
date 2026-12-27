# SEO-16 — Changed Files

> Local only. HEAD `2b6c5aadbf0c5497569f4b8cf21ac385de2bd19c`. No commit/push/deploy.

## Source (implementation)
- `src/data/entity-identity.ts` (new) — central identity register + withheld fields.
- `src/data/organization.ts` — derived from register; `brand` ref + `knowsAbout`; unverified keys still absent.
- `src/layouts/BaseLayout.astro` — `Brand` node in @graph; WebSite.about → brand.
- `src/pages/about.astro` — visible identity-boundaries section.
- `src/pages/trust.astro` — brand disambiguation + editorial standards sections.
- `scripts/seo-brand-consistency-gate.mjs` (new).
- `scripts/seo-claim-integrity-gate.mjs` (new).
- `tests/brand-consistency.test.mjs` (new).
- `tests/claim-integrity.test.mjs` (new).
- `tests/editorial-schema.test.mjs` — include `entity-identity` in copied modules.
- `package.json` — add both new tests to `test:seo`.

## Audit deliverables
All files under `Audit/SEO-MASTER/SEO-16/` (see list in acceptance / evidence index).

## Not changed
No product pages, pricing, trial policy, runtime, API, DB, auth, CSP, provider, routes, titles/descriptions/H1 of protected pages, or redirects.
