# Campaign Tracking Plan — SEO-18

> 2026-12-28. UTM applied only to links BRIGHT AI controls (own social/newsletter/partner campaigns). Never add UTM to editorial links chosen by publishers, and never edit a publisher's anchor.

## UTM convention
- Source: `utm_source=linkedin|newsletter|x|partner`
- Medium: `utm_medium=social|email|referral`
- Campaign: `utm_campaign=seo18-pr-<campaign-id>` (c01..c05)
- Content: `utm_content=<variant>`

## Tracked events (when GA4 is available)
- `referral_session` (landing page + source)
- `resource_download`
- `trial_start` (if event exists)
- `contact_submit` (if event exists)

## Attribution caution
- Do not claim a ranking change was caused by a backlink without time-series and causal evidence.
- Record first-seen date of each link in ACQUIRED-LINKS-REGISTER.csv.
