# Enterprise inquiry channel (T-10 / F-21 / A4)

## What the public page may claim

`/contact/` and the governance dialog only reveal the inquiry form after
`GET /api/enterprise-inquiry/` returns `{ available: true, channel: "TEST_INBOX" }`
from the same origin. Until then the form stays `hidden` and the page shows:

- the documented email fallback (`mailto:yzeed1job@gmail.com`), which does **not**
  store a request or issue a receipt;
- the WhatsApp channel.

A receipt is shown only when the server returns `201` with `status: "received"`,
the same `submissionId`, and a `receiptId`. Any other outcome is an error.

## Handler and field contract

| Item | Value |
| --- | --- |
| Handler | `src/server/contact/enterprise-inquiry.mjs` |
| HTTP surface | `src/pages/api/enterprise-inquiry.ts` → `GET`/`HEAD` availability, `POST` submit |
| Route registry | `/api/enterprise-inquiry` (`GET POST`), `src/server/api/routes.mjs` |
| Request schema | `enterpriseInquirySchema` in `src/server/api/request-schemas.mjs` |
| Response schema | `POST /api/enterprise-inquiry` in `src/server/api/response-schemas.mjs` |

Request body (`application/json`, strict object — any other field is rejected):

```json
{
  "submissionId": "uuid-v4",
  "email": "reply@example.test",
  "message": "1..2000 characters",
  "website": ""
}
```

`website` is a honeypot. A human never sees it; a non-empty value is refused with
`400` before the relay is called and is never forwarded.

A successful response:

```json
{
  "status": "received",
  "submissionId": "uuid-v4",
  "receiptId": "R-xxxxxxxx",
  "channel": "TEST_INBOX",
  "receivedAt": "2026-12-02T00:00:00.000Z"
}
```

## Storage and failure semantics

The approved destination is the named `TEST_INBOX` relay configured by:

| Variable | Meaning |
| --- | --- |
| `BRIGHTAI_INQUIRY_CHANNEL_KIND=TEST_INBOX` | selects the only approved channel |
| `BRIGHTAI_INQUIRY_CHANNEL_APPROVAL` | approval reference (≥ 2 chars) |
| `BRIGHTAI_INQUIRY_RELAY_URL` | HTTPS relay URL (loopback HTTP only when `NODE_ENV !== "production"`) |
| `BRIGHTAI_INQUIRY_RELAY_TOKEN` | bearer token for the relay |

If any of these is missing, `GET` reports `available: false` and `POST` returns
`503`; the form is never revealed.

The relay must persist the record and return `200`/`201` with `status: "received"`,
the same `submissionId`, and a non-empty `receiptId`. Any relay `5xx`, timeout,
malformed body, or missing receipt becomes `503` and **no** success is shown. The
browser also treats `503` as "not recorded".

Local abuse controls: 5 submissions / 10 minutes and 20 / 24 hours per client key,
plus honeypot rejection. These are per process; the relay remains the durable
enforcement point.

## Binding the form

The prerendered form deliberately has **no** `method` or `action`. A native POST
back to the static page would answer `200` HTML and lose the inquiry. The client
(`src/scripts/enterprise-inquiry.ts`) resolves an absolute endpoint and assigns
`form.action` only after the availability probe succeeds.

Default endpoint: `<current origin>/api/enterprise-inquiry/`.

To point the static site at a separate Node origin, set the public build variable:

```sh
PUBLIC_INQUIRY_ENDPOINT=https://<node-origin>/api/enterprise-inquiry/
```

That origin must accept `Origin: https://brightai.live` for this route. Do not
set it until that edge/origin contract exists; otherwise leave it unset and the
static site truthfully shows the email fallback.

## Verification

```sh
npm run build
node tests/enterprise-inquiry.test.mjs        # unit: contract, honeypot, 503
node tests/enterprise-inquiry-http.e2e.mjs    # real HTTP + durable loopback inbox
```

The e2e writes `Audit/t10-enterprise-inquiry-2026-12-02/EVIDENCE.{json,md}`,
the request, the response receipt, the exact stored bytes, and the forced
storage-failure response.

## Rollback to the documented email fallback

1. Remove the digital channel claim: delete the `#enterprise-inquiry` form block
   from `src/pages/contact.astro` (and the `enterprise-inquiry` form from the
   governance dialog), or keep it permanently `hidden`.
2. Keep the visible paragraph:
   `راسلنا مباشرة على yzeed1job@gmail.com` with the `mailto:` link.
3. Rebuild and redeploy. The page must state that email prepares a message but
   does not store a request or issue a receipt.

Rollback does not require any database or relay change; the relay configuration
can stay unset.
