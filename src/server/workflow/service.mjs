// R12.7 — Durable workflow service over the tenant trial ledger.
//
// Every workflow transition is an appended ledger row inside the caller's
// tenant transaction (which already holds the per-tenant advisory lock), so
// transitions are serialized, hash-chained and evidence-continuous without a
// new table or migration. Idempotency is enforced by the server-generated
// idempotency key stored in the event envelope.

import { createHash, randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { ledgerAppend, originForEventType } from '../trial/ledger-store.mjs';
import {
  hasSeededSyntheticProvenance, syntheticProvenanceError,
} from '../governance/synthetic-provenance.mjs';
import {
  TERMINAL_REASON_CODES, WORKFLOW_KINDS, WORKFLOW_STATES, assertWorkflowTransition,
  deriveWorkflow, isTerminalWorkflowState, workflowEventTypeForState,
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
  provenance = null,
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
    // Only a server-owned synthetic scenario generator may pass provenance.
    ...(provenance?.scenario ? {
      synthetic: true, provenance: 'SEED_SCENARIO', scenario: provenance.scenario,
    } : {}),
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

const SUMMARY_EVENT_TYPES = new Set(['kernel.workflow_summary.completed']);
const SUMMARY_PRODUCTS = Object.freeze([
  'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'inference',
]);
const RISK_RANK = Object.freeze({ LOW: 1, MEDIUM: 2, HIGH: 3 });
const FIREWALL_ACTIONS = new Set(['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK']);
const APPROVAL_STATUSES = new Set(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED']);
const CHAT_DECISIONS = new Set(['ALLOW', 'REDACT', 'BLOCK']);

const summaryProduct = value => (SUMMARY_PRODUCTS.includes(value) ? value : null);
const summaryState = value => (WORKFLOW_STATES.includes(value) ? value : null);
const summaryKind = value => (WORKFLOW_KINDS.includes(value) ? value : null);
const summaryUuid = value => (UUID_RE.test(String(value ?? '')) ? value : null);
const summaryIso = value => {
  if (value == null) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};
const uniqueValues = values => [...new Set(values.filter(value => typeof value === 'string' && value))];

// Verified, bounded workflow context for the Kernel advisory summary. Only
// server-derived classifications, counts, timestamps and tenant-scoped ledger
// references are returned; no titles, descriptions, free text or secrets are
// exposed to the model. The revision digest covers workflow evidence excluding
// prior summary events, so repeated summaries for the same workflow history
// reuse the same revision while any new workflow evidence invalidates it.
export async function getWorkflowSummaryContext(db, { tenantId, workflowId }) {
  if (!UUID_RE.test(String(workflowId ?? ''))) {
    throw new KernelError(400, 'INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.');
  }
  const rows = await workflowRows(db, tenantId, workflowId);
  const projection = deriveWorkflow({ workflowId, rows });
  if (!projection.exists) return null;
  const sourceRows = rows.filter(row => !SUMMARY_EVENT_TYPES.has(row.event_type));
  const revision = createHash('sha256')
    .update(sourceRows.map(row => `${row.sequence_no}:${row.id}:${row.event_type}:${row.hash}`).join('\n'))
    .digest('hex');

  const assessmentIds = projection.links.assessment_ids;
  const approvalIds = projection.links.approval_ids;
  const checkIds = projection.links.check_ids;
  const assessments = assessmentIds.length
    ? (await db.query(
      `SELECT id, likelihood, impact, score, risk_level, details, created_at
         FROM public.aigas_trial_assessments WHERE tenant_id=$1 AND id = ANY($2::uuid[]) ORDER BY created_at, id`,
      [tenantId, assessmentIds],
    )).rows
    : [];
  const approvals = approvalIds.length
    ? (await db.query(
      `SELECT id, status, decision, assessment_id, expires_at, decided_at, created_at
         FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id = ANY($2::uuid[]) ORDER BY created_at, id`,
      [tenantId, approvalIds],
    )).rows
    : [];
  const checks = checkIds.length
    ? (await db.query(
      `SELECT id, action, rule_id, rule_version, created_at
         FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 AND id = ANY($2::uuid[]) ORDER BY created_at, id`,
      [tenantId, checkIds],
    )).rows
    : [];

  // R12.8.2-C (B-09): a workflow is eligible for external advisory dispatch only
  // when it was started by the server seed generator and every linked product
  // record originates from an authorised synthetic scenario definition.
  const startPayload = sourceRows.find(row => row.event_type === 'kernel.workflow.started')?.payload ?? null;
  if (!hasSeededSyntheticProvenance(startPayload)) {
    throw syntheticProvenanceError('مسار العمل هذا غير نشأ من سيناريو اصطناعي معتمد؛ لم يُرسل أي محتوى إلى مزوّد خارجي.');
  }
  const linkedProvenance = (await db.query(
    `SELECT event_type, payload FROM public.aigas_trial_ledger
      WHERE tenant_id=$1 AND (
        (event_type='firewall.checked' AND (payload->>'check_id'=ANY($2::text[]) OR payload->>'operation_id'=ANY($2::text[])))
        OR (event_type='assessment.created' AND payload->>'assessment_id'=ANY($3::text[]))
        OR (event_type='approval.requested' AND (payload->>'approval_id'=ANY($4::text[]) OR payload->>'correlation_id'=ANY($4::text[])))
      )`,
    [tenantId, checkIds, assessmentIds, approvalIds],
  )).rows;
  const proven = { check: new Set(), assessment: new Set(), approval: new Set() };
  for (const row of linkedProvenance) {
    if (!hasSeededSyntheticProvenance(row.payload ?? {})) continue;
    const payload = row.payload ?? {};
    if (row.event_type === 'firewall.checked') {
      if (payload.check_id) proven.check.add(payload.check_id);
      if (payload.operation_id) proven.check.add(payload.operation_id);
    } else if (row.event_type === 'assessment.created' && payload.assessment_id) {
      proven.assessment.add(payload.assessment_id);
    } else if (row.event_type === 'approval.requested') {
      if (payload.approval_id) proven.approval.add(payload.approval_id);
      if (payload.correlation_id) proven.approval.add(payload.correlation_id);
    }
  }
  if (checkIds.some(id => !proven.check.has(id)) ||
      assessmentIds.some(id => !proven.assessment.has(id)) ||
      approvalIds.some(id => !proven.approval.has(id))) {
    throw syntheticProvenanceError('مسار العمل يرتبط بسجلات غير مثبتة المصدر الاصطناعي؛ لم يُرسل أي محتوى إلى مزوّد خارجي.');
  }

  const productSet = new Set();
  const reasonCodes = new Set();
  const firewallActions = [];
  const chatDecisions = [];
  let inferenceEventCount = 0;
  for (const row of sourceRows) {
    const payload = row.payload ?? {};
    const origin = summaryProduct(payload.event?.product_origin)
      ?? summaryProduct(originForEventType(row.event_type)) ?? 'kernel';
    productSet.add(origin);
    if (typeof payload.reason_code === 'string' && TERMINAL_REASON_CODES.includes(payload.reason_code)) {
      reasonCodes.add(payload.reason_code);
    }
    if (row.event_type === 'inference.attempted'
      || row.event_type === 'secure_chat.completion'
      || String(row.event_type).endsWith('.advisory.completed')) {
      inferenceEventCount += 1;
    }
    if (row.event_type === 'firewall.checked' && FIREWALL_ACTIONS.has(payload.action)) {
      firewallActions.push(payload.action);
    }
    if (row.event_type === 'secure_chat.completion' && CHAT_DECISIONS.has(payload.decision)) {
      chatDecisions.push(payload.decision);
    }
  }
  for (const check of checks) if (FIREWALL_ACTIONS.has(check.action)) firewallActions.push(check.action);

  let highestRiskLevel = null;
  let highestRiskScore = null;
  let residualRiskLevel = null;
  for (const assessment of assessments) {
    const level = RISK_RANK[assessment.risk_level] ? assessment.risk_level : null;
    const score = Number.isSafeInteger(assessment.score) ? assessment.score : null;
    if (level && (!highestRiskLevel
      || RISK_RANK[level] > RISK_RANK[highestRiskLevel]
      || (RISK_RANK[level] === RISK_RANK[highestRiskLevel] && (score ?? 0) > (highestRiskScore ?? 0)))) {
      highestRiskLevel = level;
      highestRiskScore = score;
    }
    const residual = assessment.details?.residual?.risk_level;
    if (RISK_RANK[residual] && (!residualRiskLevel || RISK_RANK[residual] > RISK_RANK[residualRiskLevel])) {
      residualRiskLevel = residual;
    }
    const firewallAction = assessment.details?.firewall?.action;
    if (FIREWALL_ACTIONS.has(firewallAction)) firewallActions.push(firewallAction);
  }

  const approvalStatuses = uniqueValues(approvals.map(row => (APPROVAL_STATUSES.has(row.status) ? row.status : null))).sort();
  const pendingApprovalCount = approvals.filter(row => row.status === 'PENDING').length;
  const latestApprovalStatus = approvals.length && APPROVAL_STATUSES.has(approvals.at(-1).status)
    ? approvals.at(-1).status : null;

  const transitions = projection.steps.slice(-24).map(step => ({
    from: summaryState(step.from),
    to: summaryState(step.state),
    product: summaryProduct(step.product),
  })).filter(step => step.to);
  const events = sourceRows.slice(-20).map(row => {
    const payload = row.payload ?? {};
    const isWorkflow = row.event_type.startsWith('kernel.workflow.');
    const from = isWorkflow ? summaryState(payload.from) : null;
    const state = isWorkflow ? summaryState(payload.state) : null;
    return {
      sequence_no: Number.isSafeInteger(row.sequence_no) ? row.sequence_no : null,
      event_type: row.event_type,
      hash: row.hash,
      created_at: summaryIso(row.created_at),
      product: summaryProduct(payload.event?.product_origin) ?? summaryProduct(originForEventType(row.event_type)) ?? 'kernel',
      state,
      from,
      step: isWorkflow && typeof payload.step === 'string' ? payload.step.slice(0, 80) : null,
      reason_code: typeof payload.reason_code === 'string' && TERMINAL_REASON_CODES.includes(payload.reason_code)
        ? payload.reason_code : null,
      label: isWorkflow ? `${from ?? '—'} → ${state ?? '—'}` : row.event_type,
    };
  });
  const productOrigins = SUMMARY_PRODUCTS.filter(product => productSet.has(product));
  const uniqueFirewallActions = uniqueValues(firewallActions).slice(0, 5);
  const uniqueChatDecisions = uniqueValues(chatDecisions).slice(-5);
  const evidenceHashes = sourceRows.map(row => row.hash).filter(hash => typeof hash === 'string');

  const related = [];
  const relatedLabels = Object.freeze({
    firewall: ['inspection', 'فحص جدار الحماية'],
    'risk-engine': ['risk-assessment', 'تقييم المخاطر'],
    'human-gate': ['approval-review', 'مراجعة بشرية'],
    'secure-chat': ['governed-chat', 'محادثة محكومة'],
    ledger: ['evidence', 'دليل سجل التدقيق'],
    kernel: ['workflow', 'حالة مسار العمل'],
  });
  for (const product of ['firewall', 'risk-engine', 'human-gate', 'secure-chat', 'ledger', 'kernel']) {
    const latest = [...sourceRows].reverse().find(row => {
      const payload = row.payload ?? {};
      return (summaryProduct(payload.event?.product_origin) ?? summaryProduct(originForEventType(row.event_type)) ?? 'kernel') === product;
    });
    if (!latest) continue;
    const [operation, label] = relatedLabels[product];
    related.push({
      product, operation, label, workflow_id: workflowId,
      correlation_id: summaryUuid(latest.payload?.correlation_id),
      evidence_ref: latest.hash,
    });
  }

  const workflowState = summaryState(projection.state);
  const workflowKind = summaryKind(projection.kind);
  const stepCount = projection.steps.length;
  const ledgerEventCount = sourceRows.length;
  // Prompt context keeps only the most recent bounded transitions so the
  // request stays inside the measured model byte budget; the deterministic
  // result below retains the full bounded transition list for presentation.
  const promptTransitions = transitions.slice(-8);
  const parameters = {
    workflow_state: workflowState,
    workflow_kind: workflowKind,
    step_count: stepCount,
    transitions: promptTransitions,
    product_origins: productOrigins,
    ledger_event_count: ledgerEventCount,
    reason_codes: [...reasonCodes],
    firewall_actions: uniqueFirewallActions,
    assessment_count: assessments.length,
    highest_risk_level: highestRiskLevel,
    highest_risk_score: highestRiskScore,
    residual_risk_level: residualRiskLevel,
    approval_count: approvals.length,
    pending_approval_count: pendingApprovalCount,
    approval_statuses: approvalStatuses,
    latest_approval_status: latestApprovalStatus,
    chat_decisions: uniqueChatDecisions,
    inference_event_count: inferenceEventCount,
  };
  if (!workflowState || !workflowKind) {
    throw new KernelError(409, 'WORKFLOW_CONTEXT_INVALID', 'مخطط مسار العمل غير مكتمل؛ تعذر التحقق من السياق.');
  }
  return Object.freeze({
    workflow: projection,
    revision,
    parameters,
    evidenceHashes,
    deterministicResult: {
      workflow_id: workflowId,
      workflow_kind: workflowKind,
      workflow_state: workflowState,
      terminal: projection.terminal === true,
      created_at: summaryIso(projection.created_at),
      updated_at: summaryIso(projection.updated_at),
      step_count: stepCount,
      ledger_event_count: ledgerEventCount,
      product_origins: productOrigins,
      reason_codes: [...reasonCodes],
      transitions,
      events,
      firewall_actions: uniqueFirewallActions,
      assessment_count: assessments.length,
      highest_risk_level: highestRiskLevel,
      highest_risk_score: highestRiskScore,
      residual_risk_level: residualRiskLevel,
      approval_count: approvals.length,
      pending_approval_count: pendingApprovalCount,
      approval_statuses: approvalStatuses,
      latest_approval_status: latestApprovalStatus,
      chat_decisions: uniqueChatDecisions,
      latest_chat_decision: uniqueChatDecisions.at(-1) ?? null,
      inference_event_count: inferenceEventCount,
      evidence_hash: sourceRows.at(-1)?.hash ?? null,
      related,
    },
  });
}
