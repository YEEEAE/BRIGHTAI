# R12.8.2-A • Product Intelligence Coverage — Kernel Update (A.1)

- Baseline runtime proof remains historical: `evidence/groq-live-verification.json` (six product operations invoked through the real Groq gateway; it did **not** prove Kernel product/API/UI integration and is not modified here).
- Kernel product integration is now covered by `../R12.8.2-A.1/KERNEL-CLOSURE.md` and `../R12.8.2-A.1/KERNEL-ACCEPTANCE.json`.
- Added explicit authenticated operation: `POST /app/api/trial/workspace/workflows/[workflowId]/summary`; existing `GET` workflow behavior remains read-only and never triggers inference.
- Added Kernel governed UI in `/app/lab/kernel/`: action «تحليل مسار العمل بالذكاء الاصطناعي», loading/success/unavailable/blocked/error states, rich-output rendering and Ledger evidence link.
- Added verified cross-product workflow context, strict output/evidence validation, tenant-scoped revision-aware caching with duplicate-inference prevention, quota accounting via `inference.attempted`, and metadata-only Ledger event `kernel.workflow_summary.completed`.
- Live evidence: `../R12.8.2-A.1/evidence/kernel-inference-receipt.json` (one authorized live synthetic inference with `GROQ_MODEL=openai/gpt-oss-120b`; repeat served from cache).
- Local deterministic acceptance evidence: `../R12.8.2-A.1/evidence/kernel-intelligence-e2e.json` and `../R12.8.2-A.1/evidence/kernel-intelligence-ui.png`.
- Boundaries unchanged: synthetic-only remote processing policy, no new provider, no customer content to Groq, no push/deploy/production mutation, no R12.8.2-B work.
