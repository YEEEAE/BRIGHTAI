// R12.8.2-E.1 — Bounded model-assisted tool selection (E-SC-03 / D-08).
//
// The model may only choose a tool identifier from the server-filtered
// allowlist. Arguments are never model-authored: they are derived on the server
// from the authorized resource id before the centralized tool registry
// re-checks schema, tenant, role and timeout.

import { KernelError } from '../kernel/core.mjs';

export const TOOL_SELECTION_VERSION = 'aigas-tool-selection-v1';

export const TOOL_ARGUMENT_KEYS = Object.freeze({
  'firewall-findings': 'checkId',
  'risk-assessment': 'assessmentId',
  'approval-state': 'approvalId',
  'ledger-evidence': 'eventId',
  'workflow-state': 'workflowId',
  'knowledge-search': 'query',
  'workspace-metadata': 'scope',
});

export function buildToolArguments(toolId, resourceId) {
  const key = TOOL_ARGUMENT_KEYS[toolId];
  if (!key) throw new KernelError(422, 'TOOL_NOT_REGISTERED', 'الأداة غير مسجلة.');
  if (typeof resourceId !== 'string' || !resourceId.trim() || resourceId.length > 200) {
    throw new KernelError(422, 'TOOL_ARGUMENT_INVALID', 'معرّف المورد المصرح مطلوب لبناء معلمات الأداة.');
  }
  return Object.freeze({ [key]: resourceId.trim() });
}

export function assertAllowedToolId(proposal, permittedToolIds) {
  const allowed = new Set(permittedToolIds);
  if (typeof proposal?.tool_id !== 'string' || !allowed.has(proposal.tool_id)) {
    throw new KernelError(403, 'TOOL_NOT_AUTHORIZED', 'اختيار الأداة من النموذج خارج القائمة المصرح بها.');
  }
  return proposal.tool_id;
}

// Bounded execution plan for the dynamic tool capability: one planning
// inference, at most two tool executions, one synthesis inference. No loops.
export const DYNAMIC_TOOL_BUDGET = Object.freeze({
  maxInferenceCalls: 2,
  maxToolCalls: 2,
  maxPlanningAttempts: 1,
});

export function toolSelectionManifest() {
  return Object.freeze({
    contract: TOOL_SELECTION_VERSION,
    argumentKeys: TOOL_ARGUMENT_KEYS,
    budget: DYNAMIC_TOOL_BUDGET,
  });
}
