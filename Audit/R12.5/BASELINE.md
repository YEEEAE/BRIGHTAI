# Baseline — R12.5

- Repository: https://github.com/YEEEAE/BRIGHTAI · branch main.
- Start HEAD: `6ad2af24575aaf2632c4f8191bdb04f5319df41a` (clean working tree at start; equals requested baseline; newer commits retained: d5d86c69, 5fde9c85, 171434df, b17c3753).
- Production: https://brightai.live (Cloudflare -> Render static `srv-d7m5bcjbc2fs73826v20`, live commit 6ad2af24575aaf2632c4f8191bdb04f5319df41a).
- Stack verified from manifests: Astro 7.4.13, @astrojs/node 11.1.14, Node 22.23.5, npm 10.9.7 lockfile, Neon PostgreSQL 18, Render, Cloudflare.
- R12.4 baseline evidence retained: 988 PASS / 4 SKIP; local scorecard 28.5/100; production REJECTED; seven live lab routes 404.
- Tools actually available in this session:
  - Render MCP: UNAUTHORIZED (list_workspaces/list_services rejected). Render CLI v2.15.1 + Render REST read-only used instead.
  - Neon MCP: available; used READ-ONLY SQL/config/snapshot discovery. No Neon mutation performed.
  - Cloudflare MCP: NOT EXPOSED. DNS observed via dig; no Cloudflare API credential used.
  - Browser: local Playwright Chrome screenshots of local public pages only; production browser journey NOT RUN.
  - Real Google OAuth: NOT RUN (no owner account consent; production origin absent).
- Local changes made for R12.5: package.json + package-lock.json (css-what override), src/server/kernel/db.mjs (readiness schema markers), tests/healthz.test.mjs, tests/node-readiness.test.mjs, Audit/R12.5/*, .agents/mind/01-mind-latest.md.
- No external action performed: no git commit/push, no Render deploy/env change, no Neon branch/snapshot/migration, no DNS/Cloudflare change, no Google OAuth configuration change.
