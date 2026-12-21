# Human Gate security evidence

The local server isolation suite ran 15/15 checks on PostgreSQL 18 with two synthetic tenants. Its report is `SECURITY-ISOLATION.json`. Browser and unit evidence below have narrower scopes.

| Concern | Evidence | Scope |
| --- | --- | --- |
| Cross-tenant access | security-isolation.e2e.mjs, human-gate-gd17-db.test.mjs | Server and RLS |
| Cross-workspace access | security-isolation.e2e.mjs, human-gate-gd17-db.test.mjs | Server and RLS |
| Session revocation | security-isolation.e2e.mjs, auth-revocation-db.test.mjs | Server |
| Permission revocation | auth-revocation-db.test.mjs, human-gate-authority.test.mjs | Server and unit |
| Receipt enumeration | human-gate-gd17-db.test.mjs, r127-workflow-db.test.mjs | Exact lookup and actor isolation |
| Unauthorized metadata | human-gate-gd17-presentation.test.mjs | Unit, hostile values and types |
| Stored markup in audit response | workspace-authenticated.e2e.mjs | Browser response injection with synthetic markup |
| DOM XSS | workspace-authenticated.e2e.mjs | Browser execution sentinel and governed JSON |
| Unsafe URLs | human-gate-gd17-presentation.test.mjs, product-navigation.test.mjs | Unit |
| Fabricated evidence references | human-gate-gd17-presentation.test.mjs, human-gate-gd17-db.test.mjs | Unit and database |
| Stale context substitution | workspace-authenticated.e2e.mjs | Browser journey |
| Indirect prompt injection | human-gate-gd17-presentation.test.mjs | Metadata rejection only |
| Fabricated citations | groq-tools.test.mjs, groq-gateway.test.mjs | Provider contract coverage requires criterion review |
| Sensitive field leakage | human-gate-gd17-presentation.test.mjs, security-isolation.e2e.mjs | Unit and server |

A response injection does not establish protection against persisted content in every server path. Live provider behavior and a comprehensive indirect prompt injection evaluation remain unverified.
