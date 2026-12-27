# SEO-15 — Local non-editing verification (current working tree)

- Date (local): 2026-12-27 21:13–21:16 UTC (00:13–00:16 +03).
- Tree: HEAD `4796412d7` + SEO-15 working-tree changes (no commit/push/deploy). No source, package, or mind edits by this run; only files under `Audit/SEO-MASTER/SEO-15/evidence/verification/` were added.
- Built `dist/` used as-is; this run did NOT invoke `npm run build`. **Limitation:** `dist/` mtimes changed mid-run (`dist/server/entry.mjs` 00:15:50 local, `dist/client/index.html` 00:15:51 local) during tests 06–07, likely a concurrent build by another session. Every result below ran against built `dist`; logs 08–14 started after 00:15:47, and 13-re-run order was: onpage (00:13:33), product-marketing (00:14:25–32), before-baseline journey (00:14:48–00:15:19), current journey (00:15:24–44), then remaining unit/evidence checks. See `command`, `startedAt`, `exitCode` per log.
- Loopback only (`127.0.0.1`); no production/DB writes; no PG18 suite (parent ran separately).
- Sanitized logs: `*.log` (tail ≤160 lines) and `full/*.full.log` (full sanitized output) for tests 06–15; screenshots in `product-marketing/` (20 PNGs, 5 products × 390/1440 page + workbench, captured against built `dist` at 00:14:25–32).

| # | Gate | Exit | Summary | Log |
|---|---|---|---|---|
| 01 | `npm run test:links` | 0 | 20/20 PASS (internal link graph + quality gate on built site) | `01-test-links.log` |
| 02 | `node scripts/seo-onpage-audit.mjs --check` | 0 | 84 indexable pages, **0 blocking**, 2 warnings (pre-existing `primary-keyword-h1` for `/` and `/compliance/`) | `02-seo-onpage-audit-check.log` |
| 03 | `npm run test:security:smoke` | 0 | PASS: 88 built documents, auth, app, Secure Chat, API GET/POST/OPTIONS, GA4 fixture, Astro assets, CSP reporting | `03-test-security-smoke.log` |
| 04 | `npm run test:accessibility:smoke` | 0 | PASS: axe/landmarks/headings/keyboard/reduced-motion; `failures: []` (20:13:47–21:14:06 UTC) | `04-test-accessibility-smoke.log` |
| 05 | `PRODUCT_ACCEPTANCE_EVIDENCE=… node tests/product-marketing-acceptance.mjs` | 0 | 5/5 products × 390/1440 PASS: firewall 5118, risk-engine 5476, human-gate 5049, ledger 6878, secure-chat 6485 Arabic words; 51 internal hrefs; all five lab gates verified | `05-product-marketing-acceptance.log` |
| 06 | `BEFORE_DIST=<current-hash baseline dist/client> node tests/product-search-journey.mjs` | 0 | Current baseline used: `/private/var/folders/.../T/seo15.szYQgD/baseline` (built from current HEAD `4796412d7` per `BASELINE-FREEZE.json` method: "Clean HEAD marketing build"). 4 products × 6 widths: overflow 0, `firstScreenRGBDelta: 0`; events fire once each; stop switch holds; contact OK | `06-product-search-journey-before-baseline.log`, `full/…` |
| 07 | `node tests/product-search-journey.mjs` (current `dist/client`) | 0 | Same 4 products: overflow 0, delta 0 (see caveat: `dist` mtime may have changed during 06; 07 started 00:15:24) | `07-product-search-journey.log`, `full/…` |
| 08 | `node --test measurement.test.mjs privacy-measurement.test.mjs measurement-status-contract.test.mjs ga4-attribution.test.mjs ga4-edge-worker.test.mjs privacy-envelope.test.mjs access-journey.test.mjs` | 0 | 73 tests: 72 pass, 1 skip (`MEASUREMENT_STATUS_LIVE_URL` not configured — external, not counted as pass) | `08-measurement-privacy-tests.log` |
| 09 | `node --test human-gate*.test.mjs human-gate-gd14..gd17-presentation + seo12-human-gate-content` | 0 | 89/89 PASS | `09-human-gate-unit.log` |
| 10 | `node --test ledger.test.mjs ledger-agent ledger-signed-export ledger-signing-keys` | 0 | 16/16 PASS | `10-ledger-unit.log` |
| 11 | `node --test security-headers-edge security-t19-{auth,boundary,egress,secrets} supply-chain-t19 product-navigation product-readiness seo-page-registry` | 0 | 61/61 PASS | `11-security-relevant-unit.log` |
| 12 | `node tests/seo12-human-gate-responsive.e2e.mjs` | 0 | PASS: 6 widths (320–1920) no overflow, authority visible, checklist link; decision demo interaction + console errors PASS | `12-human-gate-responsive-e2e.log` |
| 13 | `node --test` 10-file test:seo set **without build** (`sitemap-regression…seo-topical-quality`) | 0 | 61/61 PASS (includes `evidence-index-integrity` + `seo-topical-quality`) | `13-seo-unit-tests-no-build.log` |
| 14 | `npm run evidence:check` (`seo-evidence-index --phase SEO-14 --check`) | 0 | `ok:true`, historical mode bound to `4796412d7`; checked 90 (49 deliverables + 41 evidence); `historicalMissing: 309`; snapshot matches archived Git tree | `14-evidence-check-no-write.log` |
| 15 | `verifyIndex('SEO-15')` probe | **1** | Expected blocker: `EVIDENCE-INDEX.json` not yet written for SEO-15 (`Missing Audit/SEO-MASTER/SEO-15/EVIDENCE-INDEX.json`); SEO-14 verify in same probe returned `ok:true` | `15-evidence-index-temp-phase.log` |

## Notes / limitations
- **BEFORE_DIST label (honest):** the baseline used is the current-HEAD clean baseline (built 2026-12-27 23:58–23:59 local, hash `4796412d7`, archived in `evidence/baseline-public-html.tgz`). It is the only pre-change build available; there is no separate pre-SEO-07 historical baseline dist on this machine. The "BEFORE_DIST" names in logs 06/07 therefore mean *baseline (current HEAD build) vs current working-tree build*, and the pixel delta of 0 shows the four product first screens are unchanged by the working-tree changes. This is a first-screen 320×200 downsample heuristic (channel delta >15), not full-page or human approval.
- Test 14 verifies SEO-14 history, not a new SEO-15 index (SEO-15 manifest `mode:current`, `requiredArtifacts: EVIDENCE-FRAMEWORK-VALIDATION.json, evidence/evidence-framework-verified.log`; `EVIDENCE-INDEX.json` is not yet present).
- `npm run test:product:marketing` does not exist in `package.json`; its invocation exits 1 (no test run). Product marketing acceptance was run directly with `node tests/product-marketing-acceptance.mjs`.
- `dist/` changed during the run (see date caveat above); if a rebuild happened after 00:15:50 local, tests 08–14 ran on the rebuilt artifact while 01–07 ran on the earlier build. Re-run summary: all local gates above were PASS on the artifact tested; no build was performed by this subagent.
- Not run here: slow full PG18 suite (parent ran it), secure-chat e2e (pre-existing drift documented in SEO-14), live/external measurements, GSC/GEO/GA4/backlinks/CWV.
- No service left listening on 4321/4379 after the run; all spawned servers exited at test end.
