# T-10 — Enterprise inquiry: stored delivery and receipt

- **Run:** 2026-12-02T19:38:44.913Z (synthetic only, loopback relay, no external provider).
- **Origin under test:** `http://127.0.0.1:63224` (built production server).
- **Channel:** `TEST_INBOX` with approval reference `DISPOSABLE_LOOPBACK_TEST_INBOX`.

## Result

| Check | Result | Evidence |
| --- | --- | --- |
| Contact form has no native POST/action | PASS | `<form id="enterprise-inquiry" hidden data-astro-cid-6bfsojfh>` |
| Availability returns the approved channel | PASS | {"available":true,"channel":"TEST_INBOX","approvalReferencePresent":true} |
| One real inquiry arrives and is stored | PASS | 201, `stored.json` 169B `sha256:ad84d88ec885fea95341e56a5275fad566ba635ef30a39b5470a9d4532450d98` |
| Receipt is returned | PASS | `receiptId=R-4cc74210`, `receivedAt=2026-12-02T19:38:44.901Z` |
| Storage failure returns 503 and no receipt | PASS | 503, body `{"code":"SERVICE_UNAVAILABLE","message":"الخدمة غير متاحة مؤقتًا.","dependencyStatus":"temporarily unavailable","requestId":"eb645826-c58b-4adb-bde3-37e042ab0ba4"}`, stored rows 1 |

## Files

- `request.json` — the synthetic request body.
- `response.json` — the returned receipt.
- `stored.json` — the exact bytes the durable inbox wrote before issuing the receipt.
- `failure-response.json` — the 503 body for the forced storage failure.
- `EVIDENCE.json` — machine-readable record with sizes and SHA-256 hashes.

## Limits

- This proves the source and the built server on loopback. It does not prove the public origin:
  `brightai.live` is still a static host (T-01) and answers 404 for `/api/enterprise-inquiry/`.
- The public form stays hidden and shows the email fallback whenever the availability probe fails,
  so no success is claimed on the static origin.
