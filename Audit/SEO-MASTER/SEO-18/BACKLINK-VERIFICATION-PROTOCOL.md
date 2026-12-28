# Backlink Verification Protocol — SEO-18

> 2026-12-28. Applies to links acquired after this phase. A link is EARNED only after the checks below pass; a planned check is never recorded as executed.

## Checks per link
1. Source page exists and returns 200
2. HTTP status recorded
3. Link appears in main content (not nav/footer only — record placement)
4. `href` value captured
5. Final destination resolves (no redirect) and is the intended target
6. Anchor text captured
7. `rel` attributes captured (nofollow/ugc/sponsored)
8. Position in content (paragraph, resource list, etc.)
9. Public accessibility without login
10. Source canonical URL
11. Source `robots` directives (indexable)
12. First-seen date
13. Last-seen date
14. Retention status
15. Referral visits (if analytics available)

## Re-check schedule
- +7 days, +30 days, +60 days, +90 days. Future checks are scheduled, not done.

## States
EARNED → VERIFIED (checks pass) → RETAINED (re-check still present) / LOST (re-check absent).
