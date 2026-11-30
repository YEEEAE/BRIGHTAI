# GA4 Event Catalog

Measurement ID `G-9LMB4PGTWJ`. Public interaction code uses the current stop switch, fixed code lists and first-party event IDs. The confidential Secure Chat workspace and its unavailable response exclude Analytics and the measurement module.

| Event | Current source | Permitted context | Evidence |
|---|---|---|---|
| page_view | gtag config | Sanitized page location, referrer and title | Local attribution and duplicate initialization tests |
| session_start | GA4 session processing | GA4-generated | Observed in Saudi GA4 aggregate |
| site_click | measurement.mjs | Element type, page section and link type | Local measurement tests |
| lab_started | measurement-core.mjs | Product enum | Local measurement tests |
| scenario_completed | measurement-core.mjs | Product, fixed scenario code and demo evidence level | Local measurement tests |
| template_download_requested | measurement-core.mjs | Fixed asset code and format | Local measurement tests |
| contact_channel_opened | measurement-core.mjs | Email or WhatsApp channel code | Local measurement tests |

The Saudi aggregate shows 124 sessions, 802 views and 11 event names. It includes form_start and view_search_results, whose parameters still need validation. Custom dimensions, conversions, DebugView and Realtime are unverified. [Windsor.ai aggregate](GA4-SAUDI-BASELINE.json) Governance, chat, agent, approval and trial outcomes require a separate approved mapping from internal evidence. The existing client allowlist has no fields for prompts, message content, customer details, destinations or secrets.
