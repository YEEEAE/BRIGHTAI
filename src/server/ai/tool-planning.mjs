// R12.8.2-E — Deterministic server-side tool planning for product operations.
//
// The model never selects a tool here. Every operation has one bounded,
// read-only evidence tool whose identifier and arguments are derived on the
// server from the authorized resource id. The tool still passes the central
// registry's schema, tenant, role and timeout checks before execution.

import { KernelError } from '../kernel/core.mjs';
import { createIntelligenceToolExecutor } from './tool-registry.mjs';

export const TOOL_PLAN_VERSION = 'aigas-operation-tool-plan-v1';

export const OPERATION_TOOL_PLAN = Object.freeze({
  'firewall/trial-explanation': Object.freeze({ toolId: 'firewall-findings', argument: 'checkId' }),
  'risk-engine/trial-explanation': Object.freeze({ toolId: 'risk-assessment', argument: 'assessmentId' }),
  'human-gate/trial-advisory': Object.freeze({ toolId: 'approval-state', argument: 'approvalId' }),
  'ledger/trial-explanation': Object.freeze({ toolId: 'ledger-evidence', argument: 'eventId' }),
  'kernel/workflow-summary': Object.freeze({ toolId: 'workflow-state', argument: 'workflowId' }),
});

const TRIAL_TO_TOOL_ROLE = Object.freeze({
  ADMIN: 'OWNER', OWNER: 'OWNER', APPROVER: 'REVIEWER', REVIEWER: 'REVIEWER', ANALYST: 'ANALYST',
});

export function toolRoleForTrialRole(role) {
  return TRIAL_TO_TOOL_ROLE[role] ?? null;
}

export function planOperationTool({ product, operation, resourceId } = {}) {
  const plan = OPERATION_TOOL_PLAN[`${product}/${operation}`];
  if (!plan) return null;
  if (typeof resourceId !== 'string' || !resourceId.trim()) {
    throw new KernelError(400, 'TOOL_PLAN_RESOURCE_REQUIRED', 'تخطيط الأداة يتطلب معرّف المورد المصرح به.');
  }
  return Object.freeze({
    contract: TOOL_PLAN_VERSION,
    toolId: plan.toolId,
    arguments: Object.freeze({ [plan.argument]: resourceId }),
    selectionMode: 'SERVER_DETERMINISTIC',
    modelSelectable: false,
  });
}

// Executes the planned tool inside the caller's tenant-scoped transaction.
// Returns a safe audit object only; raw tool data stays in memory and is not
// copied into the Ledger payload.
export async function executeOperationEvidenceTool({
  db, tenantId, userId, trialRole, product, operation, resourceId, signal,
} = {}) {
  const plan = planOperationTool({ product, operation, resourceId });
  if (!plan) return null;
  const role = toolRoleForTrialRole(trialRole);
  if (!role) {
    throw new KernelError(403, 'TOOL_NOT_AUTHORIZED', 'الدور الحالي لا يسمح بتنفيذ الأداة المحكومة.');
  }
  const executor = createIntelligenceToolExecutor({ db });
  const result = await executor.execute({
    toolId: plan.toolId,
    rawArguments: { ...plan.arguments },
    scope: { tenantId, userId, role, product, operation },
    tx: db,
    ...(signal ? { signal } : {}),
    budget: { maxToolCallsPerRequest: 1 },
  });
  if (result.status !== 'ALLOWED' || !result.data) {
    throw new KernelError(
      result.status === 'DENIED' ? 403 : 502,
      result.status === 'DENIED' ? 'TOOL_NOT_AUTHORIZED' : 'TOOL_EXECUTION_FAILED',
      'تعذر تأكيد الدليل عبر الأداة المحكومة؛ لم يُستكمل الاستدلال.',
    );
  }
  return Object.freeze({
    contract: TOOL_PLAN_VERSION,
    toolId: plan.toolId,
    selectionMode: plan.selectionMode,
    modelSelectable: false,
    data: result.data,
    audit: result.audit,
  });
}

export function toolPlanManifest() {
  return Object.freeze({
    contract: TOOL_PLAN_VERSION,
    selection: 'SERVER_DETERMINISTIC',
    modelSelectable: false,
    operations: Object.freeze(Object.fromEntries(
      Object.entries(OPERATION_TOOL_PLAN).map(([key, plan]) => [key, Object.freeze({ ...plan })]),
    )),
  });
}
