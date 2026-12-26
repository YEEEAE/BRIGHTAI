# G-D18 — PARTIAL

Baseline commit: `93b6dce4ea52674dd244255e08971975c8e036c2`.

Seven synthetic scenarios render in the public product pages and in the gated lab. The workspace version links to the existing product controls. The authenticated Chromium fixture verified guest redirection from the Ledger story, OAuth return to Ledger, access to all six workspaces, keyboard operation for scenario disclosures, and navigation between a recorded Human Gate event and its exact Ledger selection, including reload.

G-D17.1 now records the later 1253/1258 regression as a separate observation. TA-02, TA-03 and TA-04 were rechecked as documentary criteria. The deferred register identifies remaining criterion-specific evidence and the authenticated paths it affects.

The PS-01–PS-42 matrix records current coverage. Outstanding areas include the complete end-to-end journey across all products, D18-specific structured inference and failure injection, full TA reconciliation, full visual and assistive-technology coverage, and comparable performance measurements. Live inference remains outside the observed evidence.

Final local regression on PostgreSQL 18: 1257 passed, 0 failed, 4 skipped (1261 total). Readiness passed separately. Both live Ollama cases and the deployed-target check remain unrun. Ledger restore, the workspace browser suite, security isolation (15/15), public scenario discovery, SEO verification, build and typecheck passed.

## Follow-up acceptance

The authenticated fixture covers recorded Firewall links to Risk Engine and Kernel, Risk Engine to Human Gate, Ledger to its original Firewall check, and Human Gate to its exact Ledger event. Secure Chat completed one structured advisory response via an explicitly confirmed Stub call. The browser verified no provider request before confirmation. The standalone generated-UI test also passed its confirmation and stale-response checks.

Seven assessment read failures were verified across HTTP, network and invalid schema cases. The browser withheld resource links during each failure and restored them after a successful authorized read.

## Final authenticated replay

The final rebuilt Chromium run exited 0. It followed recorded resource links across Firewall, Risk Engine, Human Gate, Ledger, Kernel and Secure Chat, including exact assessment continuity and Ledger reload. The structured Secure Chat response used a local Stub after explicit confirmation, with zero dispatches during review and one after confirmation. Seven injected assessment read failures passed recovery checks. The Risk Engine now suppresses related links until the assessment resource is available.

The previous replay exposed an incorrect empty-inference assumption in the Human Gate test and a timing-sensitive Risk Engine link state. The test now compares the audit panel to the authorized recorded events. The final replay passed after both corrections.

Evidence: [Chromium receipt](../evidence/gd18/closure/final/CHROMIUM-RECEIPT.json), [visual index](VISUAL-EVIDENCE-INDEX.json), [PS matrix](INTERACTION-ACCEPTANCE.json), [TA register](../DEFERRED-ACCEPTANCE-REGISTER.json).

The PS matrix currently has 10 verified closed and 32 partial criteria. The TA register reconciles all 47 criteria, with 3 documentary and 10 technical criteria verified closed and 34 partial. Partial criteria retain their individual evidence and gaps. Open acceptance includes the complete per-scenario failure matrix, live provider verification, comprehensive visual and human assistive-technology review, and comparable performance measurements. Local synthetic acceptance does not establish production readiness. G-D19 has not started.

## Final source regression

The final source passed 1,258 tests with 0 failures and 4 skips out of 1,262. Readiness passed separately. The skips cover the readiness environment, two live Ollama checks and the deployed target. The first attempt selected PostgreSQL 14 client tools and omitted the local runtime-role password variable. A fresh-fixture rerun with PostgreSQL 18 tools and the required local fixture variable passed without source changes.

[Regression receipt](../evidence/gd18/closure/final/REGRESSION-RECEIPT.json) · [Source manifest](../evidence/gd18/closure/final/SOURCE-MANIFEST.json)
