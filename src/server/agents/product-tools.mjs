// T08 — product-specialized agent tools. These are server-owned, bounded
// handlers: an agent proposes a tool call, Kernel authorizes and policy-checks
// it, and this module returns metadata. No handler accepts content, credentials,
// a tenant, a handler or a network target from the caller, and none performs an
// agent-directed write. A missing dependency fails closed; it never fabricates an
// execution or a positive verification. The Human Gate adapter reuses its
// authorized service, which may apply that service's own audited expiry while
// listing; the agent still has no decision or execution authority.

import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { listApprovedModels, ensureGroqModel } from '../secure-chat/models.mjs';

const ledgerArguments = z.strictObject({ eventId: z.uuid() });
const humanGateArguments = z.strictObject({ requestId: z.uuid() });
const riskArguments = z.strictObject({
  assetId: z.uuid(),
  assetVersion: z.number().int().min(1).max(1000000),
});
const secureChatArguments = z.strictObject({});

const unavailable = code => new KernelError(503, code, 'الاعتماد المطلوب للأداة غير مهيأ؛ لم تُعد نتيجة.');

// Default adapters run inside the caller's tenant-scoped Kernel transaction, so
// RLS and the existing product authorization remain the final authority. The
// product services are imported lazily to keep this module free of import
// cycles with the Human Gate service (which composes the agent runtime).
async function ledgerVerify({ tx, identity, tenantId }, { eventId }) {
  if (!tx?.db?.query) throw unavailable('LEDGER_UNAVAILABLE');
  const { createLedgerService } = await import('../ledger/service.mjs');
  const detail = await createLedgerService(work => work(tx.db))(identity, tenantId, 'detail', {}, new URLSearchParams(), eventId);
  if (!detail?.event || detail.event.event_id !== eventId) throw unavailable('LEDGER_EVIDENCE_UNAVAILABLE');
  return Object.freeze({
    event_id: eventId,
    state: detail.state ?? 'UNVERIFIED',
    integrity: detail.integrity ?? 'INDETERMINATE',
    chain: detail.chain?.result ?? 'INDETERMINATE',
    assurance: detail.assurance ?? 'UNVERIFIED_SIGNATURE',
    anchoring: detail.anchoring ?? 'UNANCHORED',
    signature_authority: false,
    mismatch: detail.mismatch === true,
    reasons: Array.isArray(detail.reasons) ? detail.reasons.length : 0,
  });
}

async function humanGateStatus({ tx, identity, tenantId }, { requestId }) {
  if (!tx?.db?.query) throw unavailable('HUMAN_GATE_UNAVAILABLE');
  const [{ createHumanGateService }, { summarizeHumanGateRequest }] = await Promise.all([
    import('../human-gate/service.mjs'),
    import('../human-gate/human-gate-agent.mjs'),
  ]);
  const summary = await summarizeHumanGateRequest(identity, tenantId, requestId, createHumanGateService(work => work(tx.db)));
  return Object.freeze({
    advisory_only: summary.advisory_only === true,
    decision_authority: false,
    execution_authority: false,
    operation: summary.summary?.operation ?? null,
    status: summary.summary?.status ?? null,
  });
}

async function riskAssist({ tx, tenantId }, { assetId, assetVersion }) {
  if (!tx?.db?.query) throw unavailable('RISK_ENGINE_UNAVAILABLE');
  const { readRiskSnapshot, runRiskTools } = await import('../risk-engine/risk-agent.mjs');
  const snapshot = await readRiskSnapshot(tx.db, tenantId, assetId, assetVersion);
  const result = runRiskTools(snapshot);
  const assessment = result.steps.find(step => step.tool === 'assess')?.result ?? {};
  const treatment = result.steps.find(step => step.tool === 'propose_treatment')?.result ?? {};
  return Object.freeze({
    advisory_only: true,
    acceptance_authority: false,
    persisted: false,
    draft_level: assessment.draft_level ?? null,
    draft_score: assessment.draft_score ?? null,
    methodology_state: assessment.method_state ?? null,
    controls_adjustment: assessment.controls_adjustment ?? 'NONE',
    evidence_matches: result.json_advisory?.evidence?.matches ?? 0,
    evidence_content_returned: false,
    treatment_status: treatment.status ?? 'NOT_PLANNED',
    proposal_only: treatment.proposal_only === true,
    review_required: treatment.review_required === true,
  });
}

async function secureChatReady({ tenantId }) {
  await ensureGroqModel();
  const models = listApprovedModels(tenantId);
  return Object.freeze({ ready: models.length > 0, approved_models: models.length });
}

export const DEFAULT_PRODUCT_ADAPTERS = Object.freeze({
  'ledger-verify': ledgerVerify,
  'human-gate-status': humanGateStatus,
  'risk-assist': riskAssist,
  'secure-chat-ready': secureChatReady,
});

const summaries = Object.freeze({
  'ledger-verify': data => `Ledger: ${data.state} · ${data.integrity} · ${data.chain}`,
  'human-gate-status': data => `Human Gate: ${data.status ?? 'UNKNOWN'} · advisory only`,
  'risk-assist': data => `Risk: ${data.draft_level ?? 'NO_DRAFT'} · proposal only`,
  'secure-chat-ready': data => `Secure Chat: ${data.ready ? 'READY' : 'NOT_READY'} · ${data.approved_models} model(s)`,
});

// A caller may inject adapters for synthetic tests. The schema, outcome and
// fail-closed wrapper stay here, so an injected adapter cannot widen a tool's
// contract or turn a missing dependency into a success.
export function createProductTools(adapters = {}) {
  const resolved = { ...DEFAULT_PRODUCT_ADAPTERS, ...adapters };
  const tools = {};
  const schemas = {
    'ledger-verify': ledgerArguments,
    'human-gate-status': humanGateArguments,
    'risk-assist': riskArguments,
    'secure-chat-ready': secureChatArguments,
  };
  for (const [name, schema] of Object.entries(schemas)) {
    tools[name] = async ({ tx, identity, tenantId, message }) => {
      const parsed = schema.safeParse(message?.arguments ?? {});
      if (!parsed.success) {
        return Object.freeze({ outcome: 'DENY', summary: 'بيانات الأداة لا تطابق عقدها.', data: null });
      }
      const data = await resolved[name]({ tx, identity, tenantId, message }, parsed.data);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw unavailable('TOOL_RESULT_CONTRACT');
      return Object.freeze({ outcome: 'ALLOW', summary: summaries[name](data), data });
    };
  }
  return Object.freeze(tools);
}
