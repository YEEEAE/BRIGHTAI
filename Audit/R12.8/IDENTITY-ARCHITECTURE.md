# Identity and authorization

The Google CTA browser run used local HTTPS identity fixtures. See EVIDENCE/google-fixture.json. Kernel checks live membership, workspace SSO requirements and product access. Explicit workspace selectors now narrow owned and invited trial workspaces and enterprise memberships. The server locks the membership and maps MEMBER to ANALYST. A contract event takes no tenant selector. A named billing mandate resolves the target under a separate operator check. See RBAC-ABAC-MATRIX.json. MFA enrollment and live enterprise identity federation remain unverified.
