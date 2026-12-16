# API boundary

[Generated OpenAPI](OPENAPI.json) includes the request and response schemas. For a provisioned operator send a unique eventId, opaque contract and decision references, and lines containing product, action, version and relevant dates. Use product slugs in [catalog](PRODUCT-CATALOG.json). Retry identical bodies with the same event ID. A changed body conflicts. Read current status through GET /app/api/kernel/ using authenticated membership. A successful event does not override disabled product switches.

No customer API-key lifecycle, key-based enforcement or five externally accepted integrations. Browser sessions cannot be treated as durable machine credentials.
