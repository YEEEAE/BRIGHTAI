// R12.7 — Durable workflow service over the tenant trial ledger.
//
// Every workflow transition is an appended ledger row inside the caller's
// tenant transaction (which already holds the per-tenant advisory lock), so
// transitions are serialized, hash-chained and evidence-continuous without a
// new table or migration. Idempotency is enforced by the server-generated
// idempotency key stored in the event envelope.

import { randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { ledgerAppend } from '../trial/ledger-store.mjs';
import {
  WORKFLOW_KINDS, WORKFLOW_STATES, assertWorkflowTransition, deriveWorkflow,
  isTerminalWorkflowState, workflowEventTypeForState,
} from './contracts.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function workflowRows(db, tenantId, workflowId) {
  return (await db.query(
    `SELECT id, sequence_no, event_type, payload, hash, created_at
       FROM public.aigas_trial_ledger
      WHERE tenant_id=$1 AND payload->>'workflow_id'=$2
      ORDER BY sequence_no`,
    [tenantId, workflowId],
  )).rows;
}

export async function projectWorkflow(db, tenantId, workflowId) {
  if (!UUID_RE.test(String(workflowId ?? ''))) {
    throw new KernelError(400, 'INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.');
  }
  const rows = await workflowRows(db, tenantId, workflowId);
  return deriveWorkflow({ workflowId, rows });
}

export async function startWorkflowRecord(db, {
  tenantId, userId, now, kind, correlationId = null, assessmentId = null,
  title = null, entryProduct = 'kernel', policyVersion = 'aigas-workflow-v1',
}) {
  if (!WORKFLOW_KINDS.includes(kind)) {
    throw new KernelError(422, 'INVALID_WORKFLOW_KIND', 'نوع مسار العمل غير مدعوم.');
  }
  const workflowId = randomUUID();
  const business = {
    workflow_id: workflowId,
    kind,
    state: 'CREATED',
    correlation_id: correlationId ?? workflowId,
    entry_product: entryProduct,
    ...(assessmentId ? { assessment_id: assessmentId } : {}),
    ...(title ? { title: String(title).slice(0, 200) } : {}),
  };
  await ledgerAppend(db, {
    tenantId, userId, now, eventType: 'kernel.workflow.started', payload: business,
    event: {
      productOrigin: 'kernel', workflowId, correlationId: business.correlation_id,
      policyVersion, dataClass: 'OPERATIONAL_METADATA', idempotencyKey: `workflow.started:${workflowId}`,
    },
  });
  return { workflow_id: workflowId, state: 'CREATED', kind, correlation_id: business.correlation_id };
}

// Appends a validated state transition. Idempotent for a repeated key; refuses
// unknown workflows, terminal workflows and disallowed transitions.
export async function recordWorkflowTransition(db, {
  tenantId, userId, now, workflowId, nextState, step, product, operationId = null,
  correlationId = null, causationId = null, policyVersion = 'aigas-workflow-v1',
  idempotencyKey = null, reasonCode = null, extra = {},
}) {
  if (!WORKFLOW_STATES.includes(nextState)) {
    throw new KernelError(422, 'WORKFLOW_STATE_UNKNOWN', 'حالة مسار العمل غير معروفة.');
  }
  const rows = await workflowRows(db, tenantId, workflowId);
  const projection = deriveWorkflow({ workflowId, rows });
  if (!projection.exists) throw new KernelError(404, 'WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.');
  if (idempotencyKey) {
    const existing = rows.find(row => row.payload?.event?.idempotency_key === idempotencyKey);
    if (existing) {
      return { state: projection.state, idempotent: true, event: existing };
    }
  }
  if (projection.state === nextState) {
    return { state: projection.state, unchanged: true, event: null };
  }
  assertWorkflowTransition(projection.state, nextState);
  const business = {
    workflow_id: workflowId,
    state: nextState,
    from: projection.state,
    step,
    product,
    ...(operationId ? { operation_id: operationId } : {}),
    ...(correlationId ? { correlation_id: correlationId } : {}),
    ...(reasonCode ? { reason_code: reasonCode } : {}),
    ...extra,
  };
  const entry = await ledgerAppend(db, {
    tenantId, userId, now, eventType: workflowEventTypeForState(nextState), payload: business,
    event: {
      productOrigin: product ?? 'kernel', workflowId,
      correlationId: correlationId ?? projection.links.correlation_ids[0] ?? null,
      causationId: causationId ?? null, policyVersion,
      dataClass: 'OPERATIONAL_METADATA', idempotencyKey,
    },
  });
  return { state: nextState, event: entry };
}

export async function cancelWorkflowRecord(db, { tenantId, userId, now, workflowId }) {
  const projection = await projectWorkflow(db, tenantId, workflowId);
  if (!projection.exists) throw new KernelError(404, 'WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.');
  if (projection.terminal) return { workflow_id: workflowId, state: projection.state, already_terminal: true };
  const result = await recordWorkflowTransition(db, {
    tenantId, userId, now, workflowId, nextState: 'CANCELLED', step: 'cancel',
    product: 'kernel', reasonCode: 'CANCELLED_BY_USER', idempotencyKey: `workflow.cancel:${workflowId}`,
  });
  return { workflow_id: workflowId, state: result.state };
}

export async function listWorkflowRecords(db, { tenantId }) {
  const rows = (await db.query(
    `SELECT id, sequence_no, event_type, payload, hash, created_at
       FROM public.aigas_trial_ledger
      WHERE tenant_id=$1 AND event_type IN ('kernel.workflow.started','kernel.workflow.step','kernel.workflow.completed','kernel.workflow.failed')
      ORDER BY sequence_no`,
    [tenantId],
  )).rows;
  const ids = [...new Set(rows.map(row => row.payload?.workflow_id).filter(Boolean))];
  const workflows = [];
  for (const id of ids) {
    const project = deriveWorkflow({ workflowId: id, rows: rows.filter(row => row.payload?.workflow_id === id) });
    if (!project.exists) continue;
    workflows.push({
      id, kind: project.kind, state: project.state, terminal: project.terminal,
      created_at: project.created_at, updated_at: project.updated_at,
      steps: project.steps.length, links: project.links,
    });
  }
  workflows.sort((left, right) => String(right.updated_at).localeCompare(String(left.updated_at)));
  return { workflows };
}

export async function getWorkflowRecord(db, { tenantId, workflowId }) {
  const projection = await projectWorkflow(db, tenantId, workflowId);
  if (!projection.exists) return null;
  const approvalIds = projection.links.approval_ids;
  const assessmentIds = projection.links.assessment_ids;
  const approvals = approvalIds.length
    ? (await db.query(
      `SELECT id, status, decision, assessment_id, requested_by, decided_by, expires_at, decided_at, created_at
         FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id = ANY($2::uuid[]) ORDER BY created_at`,
      [tenantId, approvalIds],
    )).rows
    : [];
  const assessments = assessmentIds.length
    ? (await db.query(
      `SELECT id, asset_id, likelihood, impact, score, risk_level, created_at
         FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id = ANY($2::uuid[]) ORDER BY created_at`,
      [tenantId, assessmentIds],
    )).rows
    : [];
  return {
    workflow: projection,
    approvals: approvals.map(row => ({ ...row, expires_at: row.expires_at ? new Date(row.expires_at).toISOString() : null, decided_at: row.decided_at ? new Date(row.decided_at).toISOString() : null, created_at: new Date(row.created_at).toISOString() })),
    assessments: assessments.map(row => ({ ...row, created_at: new Date(row.created_at).toISOString() })),
  };
}

// Finds the workflow linked to an approval (or preflight correlation) so a
// human decision advances exactly that workflow. Tenant-scoped query only.
export async function workflowIdForApproval(db, tenantId, approvalId) {
  const row = (await db.query(
    `SELECT payload->>'workflow_id' AS workflow_id
       FROM public.aigas_trial_ledger
      WHERE tenant_id=$1
        AND event_type IN ('approval.requested','secure_chat.preflight')
        AND (payload->>'approval_id'=$2 OR payload->>'correlation_id'=$2)
        AND payload->>'workflow_id' IS NOT NULL
      ORDER BY sequence_no DESC LIMIT 1`,
    [tenantId, approvalId],
  )).rows[0];
  return row?.workflow_id ?? null;
}

export { isTerminalWorkflowState };
