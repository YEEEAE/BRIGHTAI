import test from 'node:test';
import assert from 'node:assert/strict';
import { POV_POLICY, povLifecycle } from '../src/server/kernel/trial.mjs';

const base = { configured: true, trialId: '11111111-1111-4111-8111-111111111111', products: ['firewall'], dataMode: 'SYNTHETIC' };
const now = Date.parse('2026-11-30T12:00:00.000Z');

test('PoV defaults to synthetic data and never creates a charge or renewal', () => {
  const pov = povLifecycle({ ...base, state: 'ACTIVATED', activatedAt: '2026-11-30T00:00:00.000Z', expiresAt: '2026-12-01T23:59:59.000Z' }, now);
  assert.equal(pov.syntheticData, true);
  assert.equal(pov.customerContentIncluded, false);
  assert.equal(pov.automaticCharge, false);
  assert.equal(pov.automaticRenewal, false);
  assert.equal(pov.automaticConversion, false);
  assert.equal(POV_POLICY.syntheticDataDefault, true);
  assert.equal(POV_POLICY.customerContentIncluded, false);
});

test('the expiry alert is scheduled inside the window and becomes due', () => {
  const activated = { ...base, state: 'ACTIVATED', activatedAt: '2026-11-30T00:00:00.000Z', expiresAt: '2026-12-02T00:00:00.000Z' };
  const scheduled = povLifecycle(activated, now);
  assert.equal(scheduled.stage, 'IN_PROGRESS');
  assert.equal(scheduled.alert.state, 'SCHEDULED');
  assert.equal(scheduled.alert.at, '2026-12-01T00:00:00.000Z');
  assert.equal(scheduled.alert.channel, 'OPERATOR_REVIEW');
  const due = povLifecycle(activated, Date.parse('2026-12-01T12:00:00.000Z'));
  assert.equal(due.alert.state, 'DUE');
});

test('a finished PoV exposes a report draft but deletes and exports only under an approved policy', () => {
  const expired = povLifecycle({ ...base, state: 'EXPIRED', activatedAt: '2026-11-29T00:00:00.000Z', expiresAt: '2026-11-30T00:00:00.000Z' }, now);
  assert.equal(expired.stage, 'RESULT_READY');
  assert.equal(expired.deletion.policy, 'PENDING_APPROVAL');
  assert.equal(expired.deletion.executed, false);
  assert.equal(expired.deletion.scheduledFor, null);
  assert.equal(expired.deletion.reason, 'NO_APPROVED_RETENTION_POLICY');
  assert.equal(expired.export.policy, 'PENDING_APPROVAL');
  assert.equal(expired.export.prepared, false);
  assert.equal(expired.alert.state, 'FIRED');
});

test('a missing or unapproved PoV never claims a result', () => {
  assert.equal(povLifecycle({ configured: false, reason: 'TRIAL_SCHEMA_NOT_APPLIED' }, now).stage, 'NOT_CONFIGURED');
  assert.equal(povLifecycle({ ...base, state: 'REQUESTED' }, now).stage, 'REQUESTED');
  assert.equal(povLifecycle({ ...base, state: 'APPROVED' }, now).stage, 'READY_FOR_ACTIVATION');
  assert.equal(povLifecycle({ ...base, state: 'CANCELLED' }, now).stage, 'NOT_STARTED');
  assert.equal(povLifecycle({ ...base, state: 'INVALID_CONFIGURATION' }, now).stage, 'BLOCKED');
});
