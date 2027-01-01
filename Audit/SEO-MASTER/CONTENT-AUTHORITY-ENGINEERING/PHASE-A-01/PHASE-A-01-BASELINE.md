# GSC Baseline — Phase A, Step 1

- Captured: 2027-01-01 15:01 UTC
- Property: `sc-domain:brightai.live` (exact property returned by connector)
- Search surface: `web`; analytics state: `final`; estimated finalized through `2026-12-29`.
- Full row evidence: [GSC-EVIDENCE.json](./GSC-EVIDENCE.json)

## Property totals

| Window | Clicks | Impressions | CTR | Avg. position |
|---|---:|---:|---:|---:|
| 90d current (2026-10-01–2026-12-29) | 42 | 3,216 | 1.31% | 15.14 |
| Previous equal 90d (2026-07-03–2026-09-30) | 0 | 205 | 0.00% | 11.68 |
| 28d current (2026-12-02–2026-12-29) | 16 | 1,109 | 1.44% | 13.78 |
| Previous equal 28d (2026-11-04–2026-12-01) | 14 | 850 | 1.65% | 15.50 |

## Saudi segment

| Window | Clicks | Impressions | CTR | Avg. position |
|---|---:|---:|---:|---:|
| 90d current | 15 | 1,909 | 0.79% | 17.49 |
| Previous equal 90d | 0 | 71 | 0.00% | 22.66 |
| 28d current | 3 | 620 | 0.48% | 15.95 |
| Previous equal 28d | 5 | 505 | 0.99% | 16.45 |

The complete country, device, page, and query comparison rows are retained in JSON. The 90d Saudi query sample has 76 rows, with `truncated=false`; that does not mean it includes anonymized queries.

## Generative AI scope

GSC-only generative AI reporting (AI Overviews/AI Mode and Discover AI features; data scope starts 2026-05-18):

| Window | Clicks | Impressions | CTR |
|---|---:|---:|---:|
| 90d current | 10 | 318 | 3.14% |
| Previous equal 90d | 0 | 13 | 0.00% |
| 28d current | 1 | 135 | 0.74% |
| Previous equal 28d | 6 | 68 | 8.82% |

These figures are not evidence of citations in external answer engines.

## Multi-page query evidence

For seven selected Saudi queries, the JSON stores daily `date × page` rows for 2026-10-01 through 2026-12-29. This distinguishes repeated URL appearances over time and retains legacy URL paths as returned. Do not aggregate the resulting paths as proof of active cannibalization: some are known redirect URLs and GSC row reporting is bounded. Review route status and Google-selected canonicals before classifying impact.

## Interpretation limits

- Query reports omit anonymized/rare searches and are not expected to sum to totals.
- GSC query-to-page combinations are bounded. A row on several URLs signals exposure across those URLs, not by itself a ranking conflict or loss.
- Data is a point-in-time export from the connector. Later Search Console revisions can change rows.
- GA4 is outside this GSC baseline; its connector access remains blocked by the account's current source limit, so this artifact does not claim sessions or conversions.

