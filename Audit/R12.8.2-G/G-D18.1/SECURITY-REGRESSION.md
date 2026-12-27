# G-D18.1 — Security regression

- Public Chromium checked seven scenarios and observed zero private API requests.
- Authenticated Chromium ran four existing Firewall fixtures through the actual deterministic inspection endpoint. Transfer did not send a request. Explicit inspect sent one request per example and did not increase provider dispatch count. The result links passed the existing contextual URL validator and contained the returned check UUID.
- Existing PostgreSQL/HTTP security isolation passed 15 of 15 checks. This includes tenant and workspace separation, revoked tokens, least-privilege policy posture and refusal of unregistered inference scenarios.
- The Generative UI Stub runtime passed contextual authorization, confirmation and stale-output checks. Security headers smoke passed on the local build.
- Human Gate guide actions open levels only. Approval writes continue through the existing editor and authorization flow.
- Gates still open for story-specific delayed and out-of-order requests, persisted HTML, indirect prompt injection, citation fabrication, invalid provider output, logout during a request and complete entitlement-state replay. This evidence does not close PS-27, PS-36, PS-37 or PS-38.
