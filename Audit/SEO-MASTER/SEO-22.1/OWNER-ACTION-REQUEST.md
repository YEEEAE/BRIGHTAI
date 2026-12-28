# SEO-22.1 — Owner action request

No commit, push, deploy, Blogger write, outreach or paid action was done. The items below need the owner.

## 1. Review and deploy local changes
- 12 files changed (11 website product/test files + `redirects.json`); see `CHANGED-FILES.md`.
- Run after approval: commit, push, deploy. Then start the REC-77 windows (7/14/28/60/90 days).

## 2. Blogger changeset (read-only audit retained)
- File: `Audit/SEO-MASTER/SEO-22/BLOGGER-PROPOSED-CHANGESET.json`.
- Open items: legacy `/demo/governance/` links (301 to authenticated `/app/lab/`), legacy domain text in 47 older posts, missing labels, 245 `target="_blank"` links without explicit `noopener` in 21 posts (not a confirmed vulnerability).
- Blogger MCP was not available in the SEO-22.1 session; the 2026-12-28 read-only evidence was retained.

## 3. Commercial approvals
- Individual licence price, suite price, SLA/support/retention, final licence terms, deployment options and pilot availability are `NOT_APPROVED` in `src/data/commercial-offer.mjs`.
- The public starting prices must stay labelled as non-binding marketing figures until approved.

## 4. Identity fields
- Legal name, organization type, contactPoint and `sameAs` profiles are withheld from structured data because they are unverified (`src/data/entity-identity.ts`). Provide written evidence to publish them.

## 5. Accessibility fixture
- Enabled registration and authenticated states were not tested. Provide an isolated test database and runtime environment (never production credentials) so the controlled browser sweep can run in those states.

## 6. External data
- Run the 30 prompts in `Audit/SEO-MASTER/SEO-22/MANUAL-AI-BENCHMARK-PACK.md` and return the capture sheet.
- Export the latest finalized GSC query-page-device data; the SEO-23 CTR baseline will merge it.
- Connect a backlink source (GSC Links API / Ahrefs / Semrush) if available.

## 7. Bookmarkable outcomes to verify after deploy
- New FAQ anchors (e.g. `#faq-shadow-ai-detection-1`, `#faq-ai-governance-1`, `#faq-pdpl-and-ai-1`).
- `/hub/agentic-ai-governance/` returns 301 to `/docs/topics/ai-governance/`.
- `/solutions/enterprise/` and `/solutions/manufacturing/` no longer repeat the same question twice.
