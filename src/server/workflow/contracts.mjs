// R12.7 — Cross-product workflow state machine and event envelope contracts.
//
// Pure module: no database, no network, no clock. The trial ledger is the
// durable event store; workflow state is an append-only projection over the
// `kernel.workflow.*` events that share one workflow_id inside a tenant scope.
// This keeps evidence continuity: a workflow cannot advance without leaving a
// hash-chained ledger event, and a failed or rejected branch stays visible.

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';

export const EVENT_ENVELOPE_VERSION = '1.0';
export const WORKFLOW_CONTRACT_VERSION = '1.0';

export const WORKFLOW_STATES = Object.freeze([
  'CREATED', 'VALIDATING', 'INSPECTING', 'ASSESSING_RISK', 'WAITING_FOR_APPROVAL',
  'AUTHORIZED', 'INFERENCING', 'VALIDATING_OUTPUT', 'RECORDING_EVIDENCE', 'COMPLETED',
  'BLOCKED', 'REJECTED', 'EXPIRED', 'FAILED', 'CANCELLED',
]);

export const WORKFLOW_TERMINAL_STATES = Object.freeze([
  'COMPLETED', 'BLOCKED', 'REJECTED', 'EXPIRED', 'FAILED', 'CANCELLED',
]);

export const WORKFLOW_KINDS = Object.freeze([
  'governed-chat', 'firewall-risk-review', 'risk-approval', 'ledger-investigation',
]);

// Explicit transition table. Forward edges are allowed to skip a purely
// descriptive state only where the product operation already proved it (for
// example a firewall check followed directly by an assessment), but no edge
// ever leaves a terminal state.
export const WORKFLOW_TRANSITIONS = Object.freeze({
  CREATED: Object.freeze(['VALIDATING', 'INSPECTING', 'ASSESSING_RISK', 'WAITING_FOR_APPROVAL', 'BLOCKED', 'FAILED', 'CANCELLED']),
  VALIDATING: Object.freeze(['INSPECTING', 'ASSESSING_RISK', 'BLOCKED', 'FAILED', 'CANCELLED']),
  INSPECTING: Object.freeze(['ASSESSING_RISK', 'WAITING_FOR_APPROVAL', 'AUTHORIZED', 'BLOCKED', 'FAILED', 'CANCELLED']),
  ASSESSING_RISK: Object.freeze(['WAITING_FOR_APPROVAL', 'AUTHORIZED', 'BLOCKED', 'FAILED', 'CANCELLED']),
  WAITING_FOR_APPROVAL: Object.freeze(['AUTHORIZED', 'REJECTED', 'EXPIRED', 'BLOCKED', 'FAILED', 'CANCELLED']),
  AUTHORIZED: Object.freeze(['INFERENCING', 'RECORDING_EVIDENCE', 'COMPLETED', 'BLOCKED', 'FAILED', 'CANCELLED']),
  INFERENCING: Object.freeze(['VALIDATING_OUTPUT', 'BLOCKED', 'FAILED', 'CANCELLED']),
  VALIDATING_OUTPUT: Object.freeze(['RECORDING_EVIDENCE', 'BLOCKED', 'FAILED', 'CANCELLED']),
  RECORDING_EVIDENCE: Object.freeze(['COMPLETED', 'FAILED']),
  COMPLETED: Object.freeze([]),
  BLOCKED: Object.freeze([]),
  REJECTED: Object.freeze([]),
  EXPIRED: Object.freeze([]),
  FAILED: Object.freeze([]),
  CANCELLED: Object.freeze([]),
});

export function isTerminalWorkflowState(state) {
  return WORKFLOW_TERMINAL_STATES.includes(state);
}

export function canTransitionWorkflow(from, to) {
  return Array.isArray(WORKFLOW_TRANSITIONS[from]) && WORKFLOW_TRANSITIONS[from].includes(to);
}

export function assertWorkflowTransition(from, to) {
  if (!WORKFLOW_STATES.includes(from) || !WORKFLOW_STATES.includes(to)) {
    throw new KernelError(422, 'WORKFLOW_STATE_UNKNOWN', 'حالة مسار العمل غير معروفة.');
  }
  if (isTerminalWorkflowState(from)) {
    throw new KernelError(409, 'WORKFLOW_TERMINAL', 'انتهى مسار العمل ولا يقبل خطوة جديدة.');
  }
  if (!canTransitionWorkflow(from, to)) {
    throw new KernelError(409, 'WORKFLOW_TRANSITION_NOT_ALLOWED', 'انتقال حالة مسار العمل غير مسموح.');
  }
}

// Event types implemented by the ledger. Directive reference names are mapped
// here so an audit can see the exact implemented event for each contract.
export const EVENT_TYPE_MAP = Object.freeze({
  'firewall.inspection.completed': 'firewall.checked',
  'firewall.policy.blocked': 'firewall.checked:action=BLOCK',
  'firewall.review.required': 'approval.requested:source=firewall',
  'risk.assessment.completed': 'assessment.created',
  'risk.review.required': 'approval.requested:risk=HIGH',
  'human-gate.approval.requested': 'approval.requested',
  'human-gate.decision.approved': 'approval.decided:decision=APPROVE',
  'human-gate.decision.rejected': 'approval.decided:decision=REJECT',
  'human-gate.decision.expired': 'derived:approval.expires_at<=now (no mutation)',
  'secure-chat.message.received': 'secure_chat.preflight',
  'secure-chat.inference.completed': 'secure_chat.completion',
  'secure-chat.response.blocked': 'secure_chat.completion:decision=BLOCK',
  'ledger.evidence.appended': 'any ledgerAppend row (hash-chained)',
  'ledger.integrity.verified': 'verify() result / ledger.verify (computed, not written)',
  'kernel.workflow.started': 'kernel.workflow.started',
  'kernel.workflow.completed': 'kernel.workflow.completed',
  'kernel.workflow.failed': 'kernel.workflow.failed',
  'inference.requested': 'inference.attempted',
  'inference.completed': '*.advisory.completed / secure_chat.completion',
  'inference.failed': 'kernel.workflow.failed:reason_category=PROVIDER_*',
});

export const PRODUCT_ORIGINS = Object.freeze([
  'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'inference',
]);

export const DATA_CLASSES = Object.freeze([
  'SYNTHETIC', 'OPERATIONAL_METADATA', 'SECURITY_EVENT', 'EVIDENCE_METADATA',
]);

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const eventType = z.string().regex(/^[a-z][a-z0-9_.:-]{1,100}$/);
const timestamp = z.string().refine(value => Number.isFinite(Date.parse(value)), 'ISO timestamp required');

// The envelope is stored alongside the business payload under `payload.event`.
// Every field is server-owned; none of it is ever copied from model output.
export const eventEnvelopeSchema = z.strictObject({
  event_id: uuid,
  event_version: z.literal(EVENT_ENVELOPE_VERSION),
  event_type: eventType,
  tenant_id: uuid,
  actor_ref: z.string().trim().min(1).max(120),
  product_origin: z.enum(PRODUCT_ORIGINS),
  workflow_id: uuid.nullable(),
  correlation_id: uuid.nullable(),
  causation_id: uuid.nullable(),
  timestamp,
  policy_version: z.string().trim().min(1).max(160),
  data_class: z.enum(DATA_CLASSES),
  payload_digest: z.string().regex(/^[0-9a-f]{64}$/),
  idempotency_key: z.string().trim().min(1).max(200).nullable(),
});

// Minimal canonical JSON for the payload digest (stable key order, no crypto
// dependency beyond node:crypto in the caller module).
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(value).sort().filter(key => value[key] !== undefined && key !== 'event')
    .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

export function buildEventEnvelope({
  eventType: type, tenantId, actorRef, productOrigin, workflowId = null,
  correlationId = null, causationId = null, timestamp: at = new Date().toISOString(),
  policyVersion, dataClass = 'OPERATIONAL_METADATA', idempotencyKey = null,
  payloadDigest, eventId = randomUUID(),
} = {}) {
  const envelope = {
    event_id: eventId,
    event_version: EVENT_ENVELOPE_VERSION,
    event_type: type,
    tenant_id: tenantId,
    actor_ref: actorRef,
    product_origin: productOrigin,
    workflow_id: workflowId,
    correlation_id: correlationId,
    causation_id: causationId,
    timestamp: new Date(at).toISOString(),
    policy_version: policyVersion,
    data_class: dataClass,
    payload_digest: payloadDigest,
    idempotency_key: idempotencyKey,
  };
  const parsed = eventEnvelopeSchema.safeParse(envelope);
  if (!parsed.success) {
    throw new KernelError(500, 'INVALID_EVENT_ENVELOPE', 'تعذر بناء ظرف حدث صالح للخادم.');
  }
  return parsed.data;
}

export function validateEventEnvelope(envelope) {
  const parsed = eventEnvelopeSchema.safeParse(envelope);
  if (!parsed.success) {
    throw new KernelError(422, 'INVALID_EVENT_ENVELOPE', 'ظرف الحدث لا يطابق العقد.');
  }
  return parsed.data;
}

// Derives the current workflow state and ordered step history from ledger rows.
// Rows must be ordered by sequence_no. Only `kernel.workflow.*` events move the
// state; product events carrying the same workflow_id are attached as evidence.
export function deriveWorkflow({ workflowId, rows = [] } = {}) {
  const workflowRows = rows
    .filter(row => row?.payload?.workflow_id === workflowId)
    .sort((left, right) => Number(left.sequence_no) - Number(right.sequence_no));
  const startRow = workflowRows.find(row => row.event_type === 'kernel.workflow.started');
  const workflowEvents = workflowRows.filter(row => row.event_type.startsWith('kernel.workflow.'));
  const steps = [];
  let state = null;
  let kind = null;
  let created_at = null;
  let updated_at = null;
  const links = { assessment_ids: [], approval_ids: [], check_ids: [], inference_ids: [], correlation_ids: [] };
  const pushUnique = (list, value) => { if (typeof value === 'string' && value && !list.includes(value)) list.push(value); };
  for (const row of workflowRows) {
    const payload = row.payload ?? {};
    pushUnique(links.correlation_ids, payload.correlation_id);
    pushUnique(links.assessment_ids, payload.assessment_id);
    pushUnique(links.approval_ids, payload.approval_id);
    pushUnique(links.check_ids, payload.check_id);
    pushUnique(links.inference_ids, payload.inference_id ?? payload.inferenceId);
    if (!row.event_type.startsWith('kernel.workflow.')) continue;
    if (row.event_type === 'kernel.workflow.started') {
      if (state === null) {
        kind = payload.kind ?? null;
        state = payload.state ?? 'CREATED';
        created_at = row.created_at;
      }
      updated_at = row.created_at;
      continue;
    }
    if (typeof payload.state === 'string' && WORKFLOW_STATES.includes(payload.state)) state = payload.state;
    updated_at = row.created_at;
    steps.push(Object.freeze({
      state: payload.state ?? null,
      from: payload.from ?? null,
      step: payload.step ?? null,
      product: payload.product ?? payload.product_origin ?? null,
      operation_id: payload.operation_id ?? null,
      reason_code: payload.reason_code ?? null,
      event_id: row.id ?? null,
      sequence_no: row.sequence_no ?? null,
      hash: row.hash ?? null,
      created_at: row.created_at ?? null,
    }));
  }
  return Object.freeze({
    id: workflowId,
    exists: Boolean(startRow),
    kind,
    state,
    terminal: state !== null && isTerminalWorkflowState(state),
    created_at,
    updated_at,
    steps: Object.freeze(steps),
    evidence_events: Object.freeze(workflowRows.map(row => Object.freeze({
      id: row.id, sequence_no: row.sequence_no, event_type: row.event_type,
      hash: row.hash, created_at: row.created_at,
      product: row.payload?.product ?? row.payload?.event?.product_origin ?? null,
      state: row.event_type.startsWith('kernel.workflow.') ? (row.payload?.state ?? null) : null,
      correlation_id: row.payload?.correlation_id ?? null,
      operation_id: row.payload?.operation_id ?? row.payload?.check_id ?? row.payload?.assessment_id ?? row.payload?.approval_id ?? null,
    }))),
    links: Object.freeze({
      assessment_ids: Object.freeze(links.assessment_ids),
      approval_ids: Object.freeze(links.approval_ids),
      check_ids: Object.freeze(links.check_ids),
      inference_ids: Object.freeze(links.inference_ids),
      correlation_ids: Object.freeze(links.correlation_ids),
    }),
  });
}

export function workflowEventTypeForState(state) {
  if (state === 'COMPLETED') return 'kernel.workflow.completed';
  if (['FAILED', 'BLOCKED'].includes(state)) return 'kernel.workflow.failed';
  return 'kernel.workflow.step';
}

export const TERMINAL_REASON_CODES = Object.freeze([
  'INPUT_BLOCKED', 'OUTPUT_BLOCKED', 'APPROVAL_REJECTED', 'APPROVAL_EXPIRED',
  'TRIAL_EXPIRED', 'POLICY_CHANGED', 'PROVIDER_FAILED', 'QUOTA_EXCEEDED',
  'SESSION_REVOKED', 'CANCELLED_BY_USER',
]);
