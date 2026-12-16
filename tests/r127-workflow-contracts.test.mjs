// R12.7 — Workflow state machine and event envelope contracts (pure unit tests).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKFLOW_STATES, WORKFLOW_TERMINAL_STATES, WORKFLOW_TRANSITIONS, EVENT_TYPE_MAP,
  canTransitionWorkflow, assertWorkflowTransition, deriveWorkflow,
  buildEventEnvelope, validateEventEnvelope, canonicalJson, workflowEventTypeForState,
} from '../src/server/workflow/contracts.mjs';
import { originForEventType } from '../src/server/trial/ledger-store.mjs';

const tenant = '11111111-1111-4111-8111-111111111111';
const actor = '22222222-2222-4222-8222-222222222222';
const workflow = '33333333-3333-4333-8333-333333333333';
const correlation = '44444444-4444-4444-8444-444444444444';

test('the state machine has explicit terminal states with no outgoing transitions', () => {
  for (const state of WORKFLOW_TERMINAL_STATES) {
    assert.deepEqual(WORKFLOW_TRANSITIONS[state], [], state);
    assert.equal(canTransitionWorkflow(state, 'AUTHORIZED'), false);
  }
  assert.equal(WORKFLOW_STATES.length, 15);
  assert.equal(canTransitionWorkflow('CREATED', 'INSPECTING'), true);
  assert.equal(canTransitionWorkflow('INSPECTING', 'ASSESSING_RISK'), true);
  assert.equal(canTransitionWorkflow('ASSESSING_RISK', 'WAITING_FOR_APPROVAL'), true);
  assert.equal(canTransitionWorkflow('WAITING_FOR_APPROVAL', 'AUTHORIZED'), true);
  assert.equal(canTransitionWorkflow('WAITING_FOR_APPROVAL', 'REJECTED'), true);
  assert.equal(canTransitionWorkflow('AUTHORIZED', 'INFERENCING'), true);
  assert.equal(canTransitionWorkflow('INFERENCING', 'VALIDATING_OUTPUT'), true);
  assert.equal(canTransitionWorkflow('VALIDATING_OUTPUT', 'RECORDING_EVIDENCE'), true);
  assert.equal(canTransitionWorkflow('RECORDING_EVIDENCE', 'COMPLETED'), true);
  // Inference cannot start without authorization and approval cannot be skipped.
  assert.equal(canTransitionWorkflow('INSPECTING', 'INFERENCING'), false);
  assert.equal(canTransitionWorkflow('WAITING_FOR_APPROVAL', 'INFERENCING'), false);
  assert.equal(canTransitionWorkflow('COMPLETED', 'FAILED'), false);
});

test('invalid and post-terminal transitions raise stable codes', () => {
  assert.throws(() => assertWorkflowTransition('INSPECTING', 'COMPLETED'), { code: 'WORKFLOW_TRANSITION_NOT_ALLOWED' });
  assert.throws(() => assertWorkflowTransition('REJECTED', 'AUTHORIZED'), { code: 'WORKFLOW_TERMINAL' });
  assert.throws(() => assertWorkflowTransition('CREATED', 'UNKNOWN'), { code: 'WORKFLOW_STATE_UNKNOWN' });
});

test('workflow projection derives state, steps, links and evidence from ordered ledger rows', () => {
  const rows = [
    { id: 'a', sequence_no: 1, event_type: 'kernel.workflow.started', hash: 'h1', created_at: '2026-12-16T10:00:00.000Z',
      payload: { workflow_id: workflow, kind: 'governed-chat', state: 'CREATED', correlation_id: correlation, assessment_id: '55555555-5555-4555-8555-555555555555' } },
    { id: 'b', sequence_no: 2, event_type: 'firewall.checked', hash: 'h2', created_at: '2026-12-16T10:00:01.000Z',
      payload: { workflow_id: workflow, correlation_id: correlation, check_id: '66666666-6666-4666-8666-666666666666', action: 'ALLOW' } },
    { id: 'c', sequence_no: 3, event_type: 'kernel.workflow.step', hash: 'h3', created_at: '2026-12-16T10:00:02.000Z',
      payload: { workflow_id: workflow, state: 'INSPECTING', from: 'CREATED', step: 'input_firewall', product: 'firewall', correlation_id: correlation } },
    { id: 'd', sequence_no: 4, event_type: 'kernel.workflow.failed', hash: 'h4', created_at: '2026-12-16T10:00:03.000Z',
      payload: { workflow_id: workflow, state: 'BLOCKED', from: 'INSPECTING', step: 'input_blocked', reason_code: 'INPUT_BLOCKED', correlation_id: correlation } },
    { id: 'e', sequence_no: 5, event_type: 'other.event', hash: 'h5', created_at: '2026-12-16T10:00:04.000Z',
      payload: { workflow_id: '99999999-9999-4999-8999-999999999999' } },
  ];
  const projection = deriveWorkflow({ workflowId: workflow, rows });
  assert.equal(projection.exists, true);
  assert.equal(projection.kind, 'governed-chat');
  assert.equal(projection.state, 'BLOCKED');
  assert.equal(projection.terminal, true);
  assert.equal(projection.steps.length, 2);
  assert.deepEqual(projection.steps.map(step => step.state), ['INSPECTING', 'BLOCKED']);
  assert.equal(projection.steps[1].reason_code, 'INPUT_BLOCKED');
  assert.deepEqual(projection.links.check_ids, ['66666666-6666-4666-8666-666666666666']);
  assert.equal(projection.evidence_events.length, 4, 'foreign workflow rows must be excluded');
  assert.equal(deriveWorkflow({ workflowId: workflow, rows: [] }).exists, false);
});

test('the event envelope is server-owned, versioned and rejects malformed values', () => {
  const envelope = buildEventEnvelope({
    eventType: 'kernel.workflow.step', tenantId: tenant, actorRef: actor,
    productOrigin: 'firewall', workflowId: workflow, correlationId: correlation,
    causationId: null, policyVersion: 'firewall:policy-bypass@1',
    dataClass: 'SECURITY_EVENT', idempotencyKey: 'step-1', payloadDigest: 'b'.repeat(64),
    timestamp: '2026-12-16T10:00:00.000Z',
  });
  assert.equal(envelope.event_version, '1.0');
  assert.equal(envelope.workflow_id, workflow);
  assert.equal(validateEventEnvelope(envelope).event_id, envelope.event_id);
  assert.throws(() => validateEventEnvelope({ ...envelope, product_origin: 'unknown' }), { code: 'INVALID_EVENT_ENVELOPE' });
  assert.throws(() => validateEventEnvelope({ ...envelope, payload_digest: 'wrong' }), { code: 'INVALID_EVENT_ENVELOPE' });
  assert.throws(() => buildEventEnvelope({ ...envelope, tenantId: 'nope', eventType: 'kernel.workflow.step',
    actorRef: actor, productOrigin: 'kernel', policyVersion: 'v', payloadDigest: 'b'.repeat(64) }),
  { code: 'INVALID_EVENT_ENVELOPE' });
});

test('canonical payload digests are stable and exclude the envelope itself', () => {
  const a = canonicalJson({ b: 1, a: { y: 2, x: 1 }, event: { ignored: true } });
  const b = canonicalJson({ a: { x: 1, y: 2 }, b: 1, event: { different: true } });
  assert.equal(a, b);
  assert.equal(a.includes('ignored'), false);
});

test('terminal states choose the matching kernel event type', () => {
  assert.equal(workflowEventTypeForState('COMPLETED'), 'kernel.workflow.completed');
  assert.equal(workflowEventTypeForState('FAILED'), 'kernel.workflow.failed');
  assert.equal(workflowEventTypeForState('BLOCKED'), 'kernel.workflow.failed');
  assert.equal(workflowEventTypeForState('REJECTED'), 'kernel.workflow.step');
});

test('every directive reference event has an implemented mapping and product origin', () => {
  for (const reference of [
    'firewall.inspection.completed', 'firewall.policy.blocked', 'firewall.review.required',
    'risk.assessment.completed', 'risk.review.required', 'human-gate.approval.requested',
    'human-gate.decision.approved', 'human-gate.decision.rejected', 'human-gate.decision.expired',
    'secure-chat.message.received', 'secure-chat.inference.completed', 'secure-chat.response.blocked',
    'ledger.evidence.appended', 'ledger.integrity.verified', 'kernel.workflow.started',
    'kernel.workflow.completed', 'kernel.workflow.failed', 'inference.requested',
    'inference.completed', 'inference.failed',
  ]) assert.equal(typeof EVENT_TYPE_MAP[reference], 'string', reference);
  assert.equal(originForEventType('firewall.checked'), 'firewall');
  assert.equal(originForEventType('assessment.created'), 'risk-engine');
  assert.equal(originForEventType('approval.decided'), 'human-gate');
  assert.equal(originForEventType('secure_chat.completion'), 'secure-chat');
  assert.equal(originForEventType('inference.attempted'), 'inference');
  assert.equal(originForEventType('kernel.workflow.started'), 'kernel');
});
