---
name: indexnow-workflow
description: Use when validating changed URLs or sending authorized IndexNow notifications for an owned website.
---

Use the IndexNow MCP tools to check the configured host and key ownership, then validate the specific changed URLs. Ask the user to authorize the exact URLs before submitting. Never submit merely because a sitemap exists. Do not expose the key or its file contents. Report HTTP status accurately. A 200 confirms receipt and a 202 means key validation is pending. Neither proves indexing. For 429, stop and retry later only with appropriate authorization. For 403 or 422, investigate ownership or host mismatch before retrying.
