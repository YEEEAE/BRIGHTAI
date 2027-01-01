# First-party evidence records — January 1, 2027

## Google URL Inspection

Property `sc-domain:brightai.live`. Below are Google index/last-crawl records, not live tests. The Google-selected and declared canonicals matched the inspected URLs on all PASS rows. Every PASS row reported `MOBILE` as the crawler, `SUCCESSFUL` as fetch, and `ALLOWED` as robots.

| URL | January 1 inspection | Last Google crawl (UTC) | Console evidence |
|---|---|---|---|
| `/products/firewall/` | Submitted and indexed | Dec 27 20:47:37 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=_kY829Bg2BSYYCXmYK5Z6g) |
| `/products/risk-engine/` | Submitted and indexed | Dec 21 23:20:43 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=6xeLTVBWyDYlrSYhrm7RSA) |
| `/products/human-gate/` | Submitted and indexed | Dec 27 19:07:31 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=FOsLP-E43vxOzST66-1iow) |
| `/products/ledger/` | Submitted and indexed | Jan 1 07:17:26 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=T0Q1u0gGPOMaawXy8xv5gw) |
| `/products/secure-chat/` | Submitted and indexed | Dec 27 22:55:38 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=Pt7ffknKXWLIZ5jpEdA_Ig) |
| `/solutions/government/` | Submitted and indexed | Dec 16 21:20:04 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=PqWb7-Mf5nZFbBaWX8yhDQ) |
| `/solutions/finance/` | Submitted and indexed | Dec 26 15:21:42 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=lbw0qXqAztb8C-6ZvJMHww) |
| `/solutions/healthcare/` | Submitted and indexed | Dec 27 23:33:53 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=JcDEp9-sjyJbZDDvn2ifYA) |
| `/docs/` | Submitted and indexed | Dec 21 17:05:44 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=ZDSwsbdYsUeVNU_fNvq4nw) |
| `/governance-lab/approval-information/` | Blocked by robots.txt | Dec 25 18:52:18 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=xnU7TB34A21xcoEz2LbiTw) |
| `/governance-lab/evidence-verification/` | Blocked by robots.txt | Dec 25 19:51:46 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=4QjtKZowJfjbQISqsJ9S1w) |
| `/resources/saudi-ai-regulatory-tracker/` | Blocked by robots.txt | Dec 29 17:45:34 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=6cnUb32jhF7a9ffXWTmkvg) |
| `/resources/ai-governance-solutions-comparison/` | Blocked by robots.txt | Dec 30 07:02:15 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=JvYYx7-q71A9GCUagymZIQ) |
| `/resources/ai-risk-calculator/` | Blocked by robots.txt | Dec 31 01:35:13 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=jdoAzMiSNJSRJp5-ARZUTw) |
| `/governance-lab/` | Blocked by robots.txt | Dec 31 08:58:19 | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=4XG23KowJfjbQISqsJ9S1w) |
| `/resources/ai-governance-readiness/` | URL is unknown to Google | Not returned | [Inspect](https://search.google.com/search-console/inspect?resource_id=sc-domain:brightai.live&id=YrvU4aiUESIEUOYb5fYkRg) |

### Sitemap processing

| Submitted path | Last download UTC | Warnings / errors | Submitted web URLs |
|---|---|---|---:|
| `/sitemap-index.xml` | Dec 23 12:36:12.855 | 0 / 1 | 90 |
| `/sitemap-0.xml` | Dec 28 19:50:27.185 | 0 / 0 | 90 |
| `/sitemap.xml` | Dec 27 21:22:18.764 | 0 / 0 | 90 |

Source: `search_console_list_sitemaps` read-only. Web `indexed: 0` in that response is not an index count; nine URLs in the preceding table independently tested PASS. The current `/sitemap.xml` response is a 301 to `/sitemap-index.xml`. The index and child are 200.

### Live robots/Cloudflare

`/robots.txt` returned HTTP 200 and same body for generic audit UA, Googlebot UA string, and bingbot UA string from the test location. Wildcard disallows `/app/`, `/auth/`, `/api/`, `/demo/workshop-preview/`; none of the six affected public paths matches. Cloudflare’s active zone returned a cache ruleset, managed firewall/DDoS rule phases, and `brightai-ga4-edge` routes on apex and `www`. Bot Fight Mode off, AI bots protection disabled, crawler override disabled at retrieval. That is not historical data, does not verify how requests from Google infrastructure were treated, and does not establish a culprit.

### Browser public conversion path

| Observed URL | Draft seeded | Native form visible | Email/WhatsApp fallback available |
|---|---|---|---|
| `/contact/` | No | No | Yes |
| `/contact/?topic=finance` | No | No | Yes |
| `/contact/?access=production&product=ledger#contact` | Yes | No | Yes |

Chrome loaded 200 GET probes for `enterprise-inquiry` and `measurement-status` on all three. No POST, form submit or external application interaction. Human Gate `/request-access/?track=production&product=human-gate` exposed the product-specific contact continuation and trial option. No production effect.

### Bing public observations

Firecrawl SA browser returned the headings “لا توجد نتائج لـ site:brightai.live” and “There are no results for "brightai.live"” (Arabic and English probes, respectively). These are two observations, not proof the domain has no indexed URLs. Direct shell RSS attempt timed out. Use authenticated Bing Webmaster to distinguish lack of visibility from exclusions.

### Files used for historic evidence

- `Audit/SEO-MASTER/CONTENT-AUTHORITY-ENGINEERING/PHASE-A-01/GSC-EVIDENCE.json` — property/page/country/device comparisons, daily query × page rows and generative-AI data.
- `Audit/SEO-MASTER/SEO-30/GOOGLE-INDEXATION-STATUS.csv` — dated December 28 full URL Inspection baseline.
- `Audit/SEO-MASTER/SEO-32/PRODUCTION-LOCAL-PARITY.csv` — historical parity comparison; current comparison was rerun independently using the existing local generated output.
