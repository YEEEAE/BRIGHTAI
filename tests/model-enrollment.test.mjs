// P22 enrollment contract: a model or provider entry is only complete when the
// owner evidence for approval, provider, residency, retention and tools exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { modelEnrollment, modelApprovalState, enrolledTools, CHAT_TOOL_CAPABILITIES } from '../src/server/secure-chat/models.mjs';
import { providerEnrollment } from '../src/server/firewall/provider.mjs';
import { syntheticChatModel } from './helpers/secure-chat-model.mjs';

test('a model with approval and retention still reports missing provider and tool evidence', () => {
  const model = syntheticChatModel();
  assert.equal(modelApprovalState(model), 'APPROVED');
  const enrollment = modelEnrollment(model);
  assert.equal(enrollment.approved, true);
  assert.equal(enrollment.complete, false);
  assert.deepEqual(enrollment.gaps, ['providerReference', 'toolCapabilities']);
  assert.deepEqual(enrollment.tools, []);
});

test('enrolled tools come only from the server-owned capability list', () => {
  const base = syntheticChatModel();
  const complete = { ...base, approval: { ...base.approval, providerReference: 'SYNTHETIC-PROVIDER',
    toolCapabilities: { tools: ['policy-check'], reference: 'SYNTHETIC-TOOL' } } };
  assert.deepEqual(modelEnrollment(complete).gaps, []);
  assert.equal(modelEnrollment(complete).complete, true);
  assert.deepEqual(enrolledTools(complete), ['policy-check']);

  const unknown = { ...complete, approval: { ...complete.approval,
    toolCapabilities: { tools: ['exec-shell'], reference: 'SYNTHETIC-TOOL' } } };
  assert.deepEqual(enrolledTools(unknown), []);
  assert.deepEqual(modelEnrollment(unknown).gaps, ['toolCapabilities']);

  const duplicate = { ...complete, approval: { ...complete.approval,
    toolCapabilities: { tools: ['policy-check', 'policy-check'], reference: 'SYNTHETIC-TOOL' } } };
  assert.deepEqual(enrolledTools(duplicate), []);
  assert.ok(CHAT_TOOL_CAPABILITIES.includes('policy-check'));
});

test('the local synthetic marker enrolls only the policy-check tool', () => {
  const local = { approval: { secureChatToolEvidence: 'local-synthetic-only' } };
  assert.deepEqual(enrolledTools(local), ['policy-check']);
  assert.deepEqual(enrolledTools({ approval: {} }), []);
  assert.deepEqual(enrolledTools({}), []);
});

test('provider enrollment requires residency, retention and tool capability evidence', () => {
  const complete = {
    tenantIds: ['t'], approvalReference: 'OWNER-REF', approvedUntil: '2099-01-01T00:00:00Z',
    providerReference: 'PROVIDER-REF', model: 'model', region: 'region', dataResidency: 'RESIDENCY-REF',
    retention: { contractReference: 'RETENTION-REF', maxContentDays: 30 },
    toolCapabilities: { tools: ['policy-check'], reference: 'TOOL-REF' },
    noTraining: true, external: true, generate: () => {},
  };
  assert.deepEqual(providerEnrollment(complete).gaps, []);
  assert.equal(providerEnrollment(complete).complete, true);
  assert.deepEqual(providerEnrollment({ ...complete, dataResidency: '' }).gaps, ['dataResidency']);
  assert.deepEqual(providerEnrollment({ ...complete, toolCapabilities: undefined }).gaps, ['toolCapabilities']);
  assert.deepEqual(providerEnrollment({ ...complete, retention: { contractReference: 'R' } }).gaps, ['retention']);
  assert.deepEqual(providerEnrollment({ ...complete, approvedUntil: '2000-01-01T00:00:00Z' }).gaps, ['approvalWindow']);
});
