# Cross-product journey

| Origin | Destination | Relationship source |
|---|---|---|
| Firewall context | Risk Engine / Human Gate / Ledger | Recorded check, workflow or evidence association returned by the existing context |
| Risk Engine result | Human Gate | Approval tied to the selected assessment |
| Risk Engine evidence | Secure Chat | Recorded preflight event with assessment reference |
| Human Gate technical audit | Ledger | Recorded event reference |
| Ledger event | Firewall / Risk Engine / Human Gate / Kernel | Allowlisted event type and typed payload identifier |
| Secure Chat evidence | Risk Engine / Human Gate / Ledger | Assessment, approval or evidence reference from the governed response |

Public product links are discovery links. A missing recorded resource relationship is handled by the existing product states. Acceptance across all edges still requires a dedicated authenticated journey.

## Authenticated closure evidence

The result of creating the synthetic workflow supplied the recorded check, assessment, approval and workflow IDs. Chromium followed the Firewall context links to the selected assessment and Kernel workflow, and followed the assessment link to the exact Human Gate case. It also opened the Firewall check from its recorded Ledger event, and retained the Human Gate event selection after Ledger reload.

Canonical private-path redirects now preserve UUID selectors only on their destination products. The application still authorizes the workspace and record at the destination. The browser regression exercises this contract through actual links.

The final rebuilt Chromium replay passed these recorded transitions and the Secure Chat ↔ Risk assessment return path. It verified the destination identifiers and Ledger reload on local synthetic data. See the [final receipt](../evidence/gd18/closure/final/CHROMIUM-RECEIPT.json).
