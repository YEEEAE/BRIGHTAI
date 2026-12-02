# A3 — Internal link graph: zero broken targets

**Date:** 2026-12-02
**Scope:** built output (`dist/client` HTML + `dist/server/entry.mjs` route manifest)
**Result:** 0 broken targets, 0 broken anchors. Source-level; live HTTP still blocked by T-01/T-06.

## Method

`scripts/internal-link-graph.mjs` walks every prerendered `.html` in `dist/client`
(skipping duplicated `" N"` build artifacts), strips `<script>`, `<style>` and HTML
comments, and collects each same-origin `<a|area href>`. `https:`, `mailto:`, `tel:`,
`javascript:`, protocol-relative and same-page `#` links are excluded by design.

A target resolves when either:

1. a file exists in `dist/client` (`/page/` → `page/index.html`, `/asset.png`), or
2. the built Node route table contains it (`"route"` entries or `"pattern"` regexes
   serialized into `dist/server/entry.mjs`).

Server-rendered routes (`/status/`, `/app/*`, `/auth/*`, `/api/*`) have no HTML file in
`dist/client` **by design**. The previous scanner treated them as missing; that produced
the false "9 broken targets" set. All nine are exact routes in the built manifest.

## Measured graph

| Metric | Value |
| --- | --- |
| Prerendered HTML pages | 84 |
| Unique internal link targets | 269 |
| Unique server routes in manifest | 121 (from 199 route entries/patterns) |
| Broken targets | **0** |
| Broken `#fragment` targets | **0** |

## The nine previously flagged targets

| Target | Links | Resolution |
| --- | --- | --- |
| `/status/` | 80 | exact route (`prerender: false`) |
| `/app/trial/` | 5 | exact route |
| `/app/firewall/` | 1 | exact route |
| `/app/human-gate/` | 1 | exact route |
| `/app/kernel/` | 2 | exact route |
| `/app/ledger/` | 1 | exact route |
| `/app/risk-engine/` | 1 | exact route |
| `/app/secure-chat/` | 1 | exact route |
| `/auth/sign-up/` | 1 | exact route |

No link was removed: every one of the nine resolves to a route the Node origin serves.
The earlier "185 unique targets" baseline came from a different scan scope/commit; the
current build measures 269 internal targets across query/fragment variants. The
acceptance figure that matters is **0 broken**, and the test enforces it.

## Evidence

- `node --test tests/internal-link-graph.test.mjs` → 8/8 PASS; console line:
  `link graph: 84 pages, 269 unique targets, 121 server routes, 0 broken`.
- RED: injecting `<a href="/a3-missing-target/">` into `dist/client/index.html` made test
  #7 fail with `broken internal targets`; restoring the file returned 8/8 PASS.
- `node scripts/ci-reports.mjs run --name internal-links -- node --test tests/internal-link-graph.test.mjs`
  → PASS; `gate --require internal-links` → `PASS internal-links sha=73d028b…`.
- `package.json` and the workflow YAML parse (`JSON.parse`, `yaml.safe_load`), and
  `node --check` passes on both new files.

## CI

`.github/workflows/accessibility-performance.yml` runs the link graph after `npm run build`
and before the browser smoke job, reported through `scripts/ci-reports.mjs`. The release
gate now requires `accessibility-performance,internal-links`, so a broken target fails the
job and the gate.

## Limits

- The graph proves build/repository reachability, not live responses. Live 200 for
  `/app/*`, `/auth/sign-up/` and `/status/` still depends on T-01 (origin bound to the
  Node service) and T-06 (`AIGAS_APP_ENABLED=true`, already set in `render.yaml`).
- Server-rendered destinations are not anchor-checked (no HTML to inspect); static
  anchors are checked and currently 0 are broken.
- GitHub Actions remains blocked by the account billing lock (T-07); the workflow is
  committed but NOT ENFORCED until the repository administrator enables it.

## Files

- `scripts/internal-link-graph.mjs`
- `tests/internal-link-graph.test.mjs`
- `package.json` (`test:links`)
- `.github/workflows/accessibility-performance.yml`
