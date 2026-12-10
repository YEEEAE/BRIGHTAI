import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APPROVAL_STATUSES, APPROVAL_TRANSITIONS, DECISION_STATUS, REVIEW_BLOCKS,
  approvalAccess, approvalExpired, approvalExpiresAt, bindingIsValid,
  decisionStatus, derivedApprovalStatus, reviewReasonCodes, transitionAllowed,
} from '../src/server/trial/approval-authority.mjs';

const NOW = Date.parse('2026-12-08T10:00:00.000Z');
const lifecycle = (over = {}) => ({
  can_write: true,
  expires_at: '2026-12-08T12:00:00.000Z',
  ...over,
});
const pending = (over = {}) => ({
  id: 'a1', status: 'PENDING', requested_by: null, asset_id: null, assessment_id: null,
  expires_at: '2026-12-08T11:00:00.000Z', seeded: true, ...over,
});

test('READ-ONLY status vocabulary: the engine only writes two decisions', () => {
  assert.deepEqual([...APPROVAL_STATUSES], ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED']);
  assert.deepEqual(Object.keys(DECISION_STATUS).sort(), ['APPROVE', 'REJECT']);
  assert.equal(decisionStatus('APPROVE'), 'APPROVED');
  assert.equal(decisionStatus('REJECT'), 'REJECTED');
  assert.equal(decisionStatus('EXECUTE'), null);
});

test('transition allow-list permits only PENDING -> APPROVED/REJECTED', () => {
  assert.equal(transitionAllowed('PENDING', 'APPROVED'), true);
  assert.equal(transitionAllowed('PENDING', 'REJECTED'), true);
  assert.equal(transitionAllowed('PENDING', 'EXECUTED'), false);
  assert.equal(transitionAllowed('APPROVED', 'REJECTED'), false);
  assert.equal(transitionAllowed('REJECTED', 'PENDING'), false);
  assert.equal(transitionAllowed('EXPIRED', 'APPROVED'), false);
  for (const [from, targets] of Object.entries(APPROVAL_TRANSITIONS)) {
    if (from !== 'PENDING') assert.deepEqual([...targets], [], `${from} must be terminal`);
  }
});

test('authorised reviewer can decide a pending request', () => {
  assert.deepEqual(
    approvalAccess({ role: 'APPROVER', userId: 'reviewer', approval: pending(), lifecycle: lifecycle(), now: NOW }),
    { canDecide: true, block: null },
  );
  assert.deepEqual(
    approvalAccess({ role: 'ADMIN', userId: 'owner', approval: pending(), lifecycle: lifecycle(), now: NOW }),
    { canDecide: true, block: null },
  );
});

test('roles without decide authority are refused', () => {
  for (const role of ['ANALYST', 'VIEWER', null, undefined]) {
    assert.deepEqual(
      approvalAccess({ role, userId: 'u', approval: pending(), lifecycle: lifecycle(), now: NOW }),
      { canDecide: false, block: 'ROLE_NOT_PERMITTED' },
    );
  }
});

test('separation of duties blocks the requester from deciding their own request', () => {
  assert.deepEqual(
    approvalAccess({
      role: 'ADMIN', userId: 'requester', approval: pending({ requested_by: 'requester' }),
      lifecycle: lifecycle(), now: NOW,
    }),
    { canDecide: false, block: 'SELF_REVIEW' },
  );
  assert.equal(REVIEW_BLOCKS.SELF_REVIEW.includes('فصل المهام'), true);
});

test('closed and expired requests are blocked before any role check matters', () => {
  for (const status of ['APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED']) {
    assert.deepEqual(
      approvalAccess({ role: 'APPROVER', userId: 'u', approval: pending({ status }), lifecycle: lifecycle(), now: NOW }),
      { canDecide: false, block: 'REQUEST_CLOSED' },
    );
  }
  const expired = pending({ expires_at: '2026-12-08T09:00:00.000Z' });
  assert.equal(approvalExpired(expired, lifecycle(), NOW), true);
  assert.deepEqual(
    approvalAccess({ role: 'APPROVER', userId: 'u', approval: expired, lifecycle: lifecycle(), now: NOW }),
    { canDecide: false, block: 'REQUEST_EXPIRED' },
  );
});

test('lifecycle expiry and read-only window block decisions', () => {
  assert.equal(approvalExpiresAt({ status: 'PENDING' }, lifecycle()), Date.parse('2026-12-08T12:00:00.000Z'));
  assert.equal(approvalExpiresAt({ status: 'PENDING', expires_at: '2026-12-08T11:30:00.000Z' }, lifecycle()), Date.parse('2026-12-08T11:30:00.000Z'));
  assert.equal(approvalExpiresAt({ status: 'PENDING' }, null), null);

  const later = Date.parse('2026-12-08T12:00:01.000Z');
  assert.deepEqual(
    approvalAccess({ role: 'APPROVER', userId: 'u', approval: pending(), lifecycle: lifecycle(), now: later }),
    { canDecide: false, block: 'REQUEST_EXPIRED' },
  );
  assert.deepEqual(
    approvalAccess({ role: 'APPROVER', userId: 'u', approval: pending(), lifecycle: lifecycle({ can_write: false }), now: NOW }),
    { canDecide: false, block: 'REQUEST_EXPIRED' },
  );
  assert.deepEqual(
    approvalAccess({ role: 'APPROVER', userId: 'u', approval: pending(), lifecycle: { expires_at: '2026-12-08T12:00:00.000Z' }, now: NOW }),
    { canDecide: false, block: 'TRIAL_READ_ONLY' },
  );
  assert.equal(derivedApprovalStatus(pending(), lifecycle({ can_write: false }), NOW), 'EXPIRED');
});

test('binding must resolve inside the same workspace and match the asset', () => {
  const approval = pending({ asset_id: 'asset-1', assessment_id: 'assessment-1' });
  const asset = { id: 'asset-1' };
  assert.equal(bindingIsValid(approval, asset, { id: 'assessment-1', asset_id: 'asset-1' }), true);
  assert.equal(bindingIsValid(approval, asset, null), false);
  assert.equal(bindingIsValid(approval, asset, { id: 'assessment-1', asset_id: 'asset-2' }), false);
  assert.equal(bindingIsValid(approval, null, { id: 'assessment-1', asset_id: 'asset-1' }), false);

  assert.deepEqual(
    approvalAccess({
      role: 'APPROVER', userId: 'u', approval, lifecycle: lifecycle(), now: NOW,
      asset, assessment: { id: 'assessment-1', asset_id: 'asset-2' },
    }),
    { canDecide: false, block: 'BINDING_INVALID' },
  );
  assert.deepEqual(
    approvalAccess({
      role: 'APPROVER', userId: 'u', approval, lifecycle: lifecycle(), now: NOW,
      asset, assessment: { id: 'assessment-1', asset_id: 'asset-1' },
    }),
    { canDecide: true, block: null },
  );
});

test('review reason codes are derived from persisted evidence only', () => {
  assert.deepEqual(
    [...reviewReasonCodes({
      approval: { seeded: true },
      assessment: { risk_level: 'HIGH', details: { residual: { risk_level: 'HIGH' } } },
      firewall: { action: 'ESCALATE' },
    })],
    ['SYNTHETIC_SCENARIO', 'HIGH_RISK_ASSESSMENT', 'FIREWALL_ESCALATION'],
  );
  assert.deepEqual([...reviewReasonCodes({ assessment: { risk_level: 'LOW' }, firewall: { action: 'WARN' } })], ['FIREWALL_WARNING']);
  assert.deepEqual([...reviewReasonCodes({})], ['MANUAL_REQUEST']);
});

test('no decision is produced for missing or malformed input', () => {
  assert.deepEqual(approvalAccess({}), { canDecide: false, block: 'REQUEST_CLOSED' });
  assert.equal(derivedApprovalStatus(null, lifecycle(), NOW), 'PENDING');
  assert.equal(approvalExpired(null, lifecycle(), NOW), false);
});
