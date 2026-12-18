// R12.8.2-D — Authorized cross-product intelligence context.
//
// Products remain independently useful. Cross-product context is assembled
// only from server-verified records linked through the same tenant workflow,
// using existing workflow/ledger contracts. It never reads another tenant's
// records and carries only classifications, counts, identifiers and evidence
// references — no free text, no titles and no content fields.

import { KernelError } from '../kernel/core.mjs';
import { getWorkflowSummaryContext } from '../workflow/service.mjs';

export const CROSS_PRODUCT_CONTEXT_VERSION = 'aigas-cross-product-context-v1';

// Builds a typed cross-product facts object from the already verified workflow
// summary context. The caller must have resolved the workflow inside the
// tenant transaction; `getWorkflowSummaryContext` enforces synthetic provenance
// and tenant scoping before any context is returned.
export function crossProductFactsFromWorkflowContext(summaryContext) {
  if (!summaryContext || typeof summaryContext !== 'object') {
    throw new KernelError(409, 'CROSS_PRODUCT_CONTEXT_INVALID', 'سياق مسار العمل غير صالح.');
  }
  const deterministic = summaryContext.deterministicResult ?? {};
  const facts = {
    workflow: {
      workflow_id: deterministic.workflow_id,
      workflow_kind: deterministic.workflow_kind,
      workflow_state: deterministic.workflow_state,
      terminal: deterministic.terminal === true,
      step_count: deterministic.step_count ?? 0,
      ledger_event_count: deterministic.ledger_event_count ?? 0,
    },
    products: {
      firewall: {
        actions: [...(deterministic.firewall_actions ?? [])],
      },
      'risk-engine': {
        assessment_count: deterministic.assessment_count ?? 0,
        highest_risk_level: deterministic.highest_risk_level ?? null,
        highest_risk_score: deterministic.highest_risk_score ?? null,
        residual_risk_level: deterministic.residual_risk_level ?? null,
      },
      'human-gate': {
        approval_count: deterministic.approval_count ?? 0,
        pending_approval_count: deterministic.pending_approval_count ?? 0,
        approval_statuses: [...(deterministic.approval_statuses ?? [])],
        latest_approval_status: deterministic.latest_approval_status ?? null,
      },
      'secure-chat': {
        chat_decisions: [...(deterministic.chat_decisions ?? [])],
        latest_chat_decision: deterministic.latest_chat_decision ?? null,
      },
      ledger: {
        event_count: deterministic.ledger_event_count ?? 0,
        evidence_hash: deterministic.evidence_hash ?? null,
      },
      kernel: {
        product_origins: [...(deterministic.product_origins ?? [])],
        reason_codes: [...(deterministic.reason_codes ?? [])],
      },
    },
    inference_event_count: deterministic.inference_event_count ?? 0,
    related_operations: Array.isArray(deterministic.related)
      ? deterministic.related.map(item => ({
        product: item.product, operation: item.operation,
        ...(item.evidence_ref ? { evidence_ref: item.evidence_ref } : {}),
      }))
      : [],
    evidence_references: [...new Set([
      ...(deterministic.evidence_hash ? [deterministic.evidence_hash] : []),
      ...(Array.isArray(deterministic.related) ? deterministic.related.map(item => item.evidence_ref).filter(Boolean) : []),
    ])],
  };
  return Object.freeze({
    contract: CROSS_PRODUCT_CONTEXT_VERSION,
    facts: Object.freeze(facts),
    evidenceReferences: Object.freeze(facts.evidence_references),
  });
}

// Convenience entry point used by Kernel intelligence: resolves the workflow
// through the authoritative workflow service inside the caller's tenant
// transaction, then returns the typed cross-product facts and evidence refs.
export async function buildCrossProductWorkflowContext({ db, tenantId, workflowId }) {
  const summary = await getWorkflowSummaryContext(db, { tenantId, workflowId });
  if (!summary) return null;
  const cross = crossProductFactsFromWorkflowContext(summary);
  return Object.freeze({
    summary,
    crossProduct: cross.facts,
    evidenceReferences: cross.evidenceReferences,
  });
}
