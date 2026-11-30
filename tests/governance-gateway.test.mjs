// T07 — governance gateway acceptance.
//
// All identifiers, rules, grants, models and provider replies are synthetic.
// Nothing here reaches a network, a database, a real provider or customer data.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  createGovernanceGateway, createMemoryStore, createFileStore, initializeFileStore,
  resolveMode, TRANSITIONS, SUCCESS_STATES, TERMINAL_STATES,
} from '../src/server/governance/gateway.mjs';

const tenantId = '11111111-1111-4111-8111-111111111111';
const actorUserId = '22222222-2222-4222-8222-222222222222';
const reviewerId = '33333333-3333-4333-8333-333333333333';

const rule = (name, pattern, action, priority) => ({
  id: randomUUID(), name, match_type: 'CONTAINS', pattern, action, priority, version: 1, enabled: true,
});
const rules = [
  rule('سماح اصطناعي', 'صياغة معتمدة', 'ALLOW', 1),
  rule('حجب اصطناعي', 'DEMO-BLOCK', 'DENY', 2),
  rule('تصعيد اصطناعي', 'نشر خارجي', 'ESCALATE', 3),
  rule('تحذير اصطناعي', 'تحذير اصطناعي', 'WARN', 4),
  rule('تنقيح اصطناعي', 'DEMO-ID-1234', 'REDACT', 5),
];
const policy = { version: 'gateway-policy-v1', rules, risk: { high: 'ESCALATE' } };
const blockHighPolicy = { ...policy, version: 'gateway-policy-block-v1', risk: { high: 'BLOCK' } };
const grant = {
  productSlug: 'secure-chat', approvalReference: 'GRANT-SYNTHETIC-1', accessKind: 'trial',
  approvedAt: '2026-11-01T00:00:00.000Z', expiresAt: '2027-01-01T00:00:00.000Z', revokedAt: null,
};
const model = {
  id: 'model-synthetic-1', providerModel: 'synthetic/provider-1',
  approvalReference: 'MODEL-SYNTHETIC-1', region: 'sa-central',
  approvalExpiresAt: '2027-01-01T00:00:00.000Z',
};

function clock(start = '2026-11-30T10:00:00.000Z') {
  let current = Date.parse(start);
  return () => new Date((current += 1000)).toISOString();
}

function providerWith(reply, { key = 'synthetic-provider' } = {}) {
  const calls = [];
  return {
    key, calls,
    async call(request) {
      calls.push(request);
      return typeof reply === 'function' ? reply(request) : reply;
    },
  };
}

const submitInput = (overrides = {}) => ({
  requestId: randomUUID(), tenantId, actorUserId,
  text: 'صياغة معتمدة: طلب اصطناعي',
  risk: { likelihood: 1, impact: 1 },
  policy, grant, model,
  ...overrides,
});

function liveGateway(store, provider, options = {}) {
  return createGovernanceGateway({ store, provider, mode: 'LIVE', now: clock(), ...options });
}

test('ALLOW crosses identity, risk, input firewall, provider and output firewall exactly once', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة: نتيجة اصطناعية', usage: { prompt_tokens: 4, completion_tokens: 6 } });
  const gateway = liveGateway(store, provider);
  const result = await gateway.submit(submitInput());

  assert.equal(result.state, 'COMPLETED');
  assert.equal(result.success, true);
  assert.equal(result.outcome, 'ALLOW');
  assert.equal(result.execution, 'PROVIDER_COMPLETED');
  assert.equal(result.providerCalls, 1);
  assert.equal(provider.calls.length, 1);
  assert.equal(gateway.stats().providerCalls, 1);
  assert.match(result.pins.request, /^[0-9a-f]{64}$/);
  assert.match(result.evidenceHead, /^[0-9a-f]{64}$/);
  assert.deepEqual(gateway.verify(), { ...gateway.verify(), valid: true, providerCalls: 1 });
});

test('BLOCK and WARN stop before the provider with zero upstream calls', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة' });
  const gateway = liveGateway(store, provider);

  const blocked = await gateway.submit(submitInput({ text: 'DEMO-BLOCK: طلب اصطناعي' }));
  assert.equal(blocked.state, 'BLOCKED');
  assert.equal(blocked.outcome, 'BLOCK');
  assert.equal(blocked.success, false);
  assert.equal(blocked.providerCalls, 0);
  assert.equal(blocked.failure.code, 'INPUT_FIREWALL_BLOCK');

  const warned = await gateway.submit(submitInput({ text: 'تحذير اصطناعي: طلب اصطناعي' }));
  assert.equal(warned.state, 'WARNED');
  assert.equal(warned.outcome, 'WARN');
  assert.equal(warned.success, false);
  assert.equal(warned.providerCalls, 0);

  assert.equal(provider.calls.length, 0);
  assert.equal(gateway.stats().providerCalls, 0);
  assert.equal(gateway.verify().providerCalls, 0);
});

test('ESCALATE waits for an independent human gate, and approval alone never calls the provider', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة: نتيجة اصطناعية' });
  const gateway = liveGateway(store, provider);
  const input = submitInput({ text: 'نشر خارجي: طلب اصطناعي' });

  const pending = await gateway.submit(input);
  assert.equal(pending.state, 'AWAITING_APPROVAL');
  assert.equal(pending.outcome, 'ESCALATE');
  assert.equal(pending.execution, 'PENDING_HUMAN_REVIEW');
  assert.equal(pending.providerCalls, 0);
  assert.equal(provider.calls.length, 0);

  await assert.rejects(() => gateway.approve(input.requestId, { reviewerId: actorUserId }),
    error => error.code === 'GATEWAY_SEPARATION_OF_DUTIES');

  const approved = await gateway.approve(input.requestId, { reviewerId });
  assert.equal(approved.state, 'APPROVED');
  assert.equal(approved.execution, 'APPROVAL_RECORDED_NOT_EXECUTED');
  assert.equal(approved.providerCalls, 0);
  assert.equal(provider.calls.length, 0);

  // An approval is not an execution: altered text must be refused.
  await assert.rejects(() => gateway.execute(input.requestId, {
    text: 'صياغة معتمدة: طلب مختلف', policy,
  }), error => error.code === 'GATEWAY_REQUEST_CONFLICT');
  assert.equal(provider.calls.length, 0);

  const executed = await gateway.execute(input.requestId, { text: input.text, policy });
  assert.equal(executed.state, 'COMPLETED');
  assert.equal(executed.providerCalls, 1);
  assert.equal(provider.calls.length, 1);
  assert.equal(executed.providerCalls, 1, 'a second approval cannot be replayed');
  await assert.rejects(() => gateway.execute(input.requestId, { text: input.text, policy }),
    error => error.code === 'GATEWAY_APPROVAL_REQUIRED');
});

test('REJECT is terminal with zero upstream calls', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة' });
  const gateway = liveGateway(store, provider);
  const input = submitInput({ text: 'نشر خارجي: طلب اصطناعي' });
  await gateway.submit(input);
  const rejected = await gateway.reject(input.requestId, { reviewerId });

  assert.equal(rejected.state, 'REJECTED');
  assert.equal(rejected.outcome, 'REJECT');
  assert.equal(rejected.success, false);
  assert.equal(rejected.providerCalls, 0);
  assert.equal(provider.calls.length, 0);
  assert.equal(TERMINAL_STATES.includes(rejected.state), true);
});

test('REDACT sends only the redacted text to the provider', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة: نتيجة اصطناعية' });
  const gateway = liveGateway(store, provider);
  const result = await gateway.submit(submitInput({ text: 'DEMO-ID-1234 صياغة معتمدة' }));

  assert.equal(result.state, 'COMPLETED');
  assert.equal(result.outcome, 'REDACT');
  assert.equal(result.output.redacted, true);
  assert.equal(provider.calls.length, 1);
  assert.doesNotMatch(provider.calls[0].text, /DEMO-ID-1234/);
  assert.match(provider.calls[0].text, /\[نص منقّح\]/);
});

test('HIGH risk escalates or blocks deterministically before the input firewall', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة' });
  const gateway = liveGateway(store, provider);

  const escalated = await gateway.submit(submitInput({ risk: { likelihood: 3, impact: 3 } }));
  assert.equal(escalated.state, 'AWAITING_APPROVAL');
  assert.equal(escalated.risk.level, 'HIGH');
  assert.equal(escalated.providerCalls, 0);

  const blocking = liveGateway(store, provider);
  const blocked = await blocking.submit(submitInput({ policy: blockHighPolicy, risk: { likelihood: 3, impact: 3 } }));
  assert.equal(blocked.state, 'BLOCKED');
  assert.equal(blocked.failure.code, 'RISK_HIGH_BLOCK');
  assert.equal(blocked.providerCalls, 0);
  assert.equal(provider.calls.length, 0);
});

test('an evidence failure never becomes a success and never calls the provider', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة' });
  const evidence = { append: async () => { throw Object.assign(new Error('down'), { code: 'EVIDENCE_DOWN' }); } };
  const gateway = liveGateway(store, provider, { evidence });
  const result = await gateway.submit(submitInput());

  assert.equal(result.success, false);
  assert.equal(result.evidenceFailed, true);
  assert.equal(result.state, 'EVIDENCE_FAILED');
  assert.equal(result.providerCalls, 0);
  assert.equal(provider.calls.length, 0);
  assert.equal(gateway.stats().providerCalls, 0);
});

test('request id and idempotency key never replay a different request', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة' });
  const gateway = liveGateway(store, provider);
  const input = submitInput({ idempotencyKey: 'synthetic-key-1' });

  const first = await gateway.submit(input);
  const replay = await gateway.submit(input);
  assert.equal(first.state, 'COMPLETED');
  assert.deepEqual(replay.pins, first.pins);
  assert.equal(provider.calls.length, 1);

  await assert.rejects(() => gateway.submit({ ...input, idempotencyKey: 'synthetic-key-2' }),
    error => error.code === 'GATEWAY_REQUEST_CONFLICT');
  await assert.rejects(() => gateway.submit({ ...input, text: 'صياغة معتمدة: نص مختلف' }),
    error => error.code === 'GATEWAY_REQUEST_CONFLICT');
  assert.equal(provider.calls.length, 1);
});

test('cancellation is durable and stops a pending request before any provider call', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'صياغة معتمدة' });
  const gateway = liveGateway(store, provider);
  const input = submitInput({ text: 'نشر خارجي: طلب اصطناعي' });
  await gateway.submit(input);

  const cancelled = await gateway.cancel(input.requestId, { actorUserId });
  assert.equal(cancelled.state, 'CANCELLED');
  assert.equal(cancelled.providerCalls, 0);
  assert.equal(provider.calls.length, 0);

  const again = await gateway.cancel(input.requestId, { actorUserId });
  assert.equal(again.state, 'CANCELLED');
  await assert.rejects(() => gateway.execute(input.requestId, { text: input.text, policy }),
    error => error.code === 'GATEWAY_APPROVAL_REQUIRED');
});

test('a retry after restart succeeds only for a retryable failure with zero prior provider calls', async () => {
  const store = createMemoryStore();
  const input = submitInput();
  const offline = liveGateway(store, null);
  const failed = await offline.submit(input);
  assert.equal(failed.state, 'FAILED');
  assert.equal(failed.failure.code, 'PROVIDER_NOT_CONFIGURED');
  assert.equal(failed.failure.retryable, true);
  assert.equal(failed.providerCalls, 0);

  const provider = providerWith({ text: 'صياغة معتمدة: نتيجة اصطناعية' });
  const restarted = liveGateway(store, provider);
  const retried = await restarted.retry(input.requestId, { text: input.text, policy });

  assert.equal(retried.state, 'COMPLETED');
  assert.equal(retried.attempts, 2);
  assert.equal(retried.providerCalls, 1);
  assert.equal(provider.calls.length, 1);
  assert.equal(restarted.verify().providerCalls, 1);
});

test('the feature flag closes the live gateway and returns to the synthetic lab without deleting evidence', async () => {
  const store = createMemoryStore();
  const liveProvider = providerWith({ text: 'صياغة معتمدة: نتيجة اصطناعية' });
  const live = liveGateway(store, liveProvider);
  const liveResult = await live.submit(submitInput());
  assert.equal(liveResult.state, 'COMPLETED');
  const evidenceBefore = live.verify();
  assert.equal(evidenceBefore.evidenceCount > 0, true);

  assert.equal(resolveMode('live'), 'LIVE');
  assert.equal(resolveMode('off'), 'SYNTHETIC_LAB');
  assert.equal(resolveMode(undefined), 'SYNTHETIC_LAB');

  const lab = createGovernanceGateway({
    store, provider: providerWith({ text: 'must not be called' }), env: { AIGAS_GOVERNANCE_GATEWAY: 'off' }, now: clock(),
  });
  const labResult = await lab.submit(submitInput());
  assert.equal(labResult.state, 'LAB_COMPLETED');
  assert.equal(labResult.success, true);
  assert.equal(labResult.execution, 'SYNTHETIC_LAB_NOT_SENT');
  assert.equal(labResult.providerCalls, 0);
  assert.equal(liveProvider.calls.length, 1, 'the lab never calls the live provider');
  assert.equal(lab.verify().evidenceCount > evidenceBefore.evidenceCount, true, 'evidence is preserved, not deleted');
});

test('the durable file store survives a restart and detects tampering', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aigas-gateway-'));
  const path = join(directory, 'gateway.json');
  try {
    initializeFileStore(path);
    const store = createFileStore(path);
    const gateway = createGovernanceGateway({ store, mode: 'SYNTHETIC_LAB', now: clock() });
    const result = await gateway.submit(submitInput());
    assert.equal(result.state, 'LAB_COMPLETED');

    const restarted = createGovernanceGateway({ store: createFileStore(path), mode: 'SYNTHETIC_LAB', now: clock() });
    assert.equal(restarted.status(result.requestId).state, 'LAB_COMPLETED');
    assert.equal(restarted.verify().valid, true);

    const state = JSON.parse(await readFile(path, 'utf8'));
    state.records[result.requestId].outcome = 'FORGED';
    await writeFile(path, JSON.stringify(state));
    assert.throws(() => createFileStore(path).read(), error => error.code === 'GATEWAY_INTEGRITY_FAILED');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('the output firewall blocks a prohibited provider reply after exactly one call', async () => {
  const store = createMemoryStore();
  const provider = providerWith({ text: 'DEMO-BLOCK: نتيجة مزود اصطناعية' });
  const gateway = liveGateway(store, provider);
  const result = await gateway.submit(submitInput());

  assert.equal(result.state, 'OUTPUT_BLOCKED');
  assert.equal(result.outcome, 'BLOCK');
  assert.equal(result.success, false);
  assert.equal(result.providerCalls, 1);
  assert.equal(result.failure.code, 'OUTPUT_BLOCKED');
  assert.equal(provider.calls.length, 1);
  assert.equal(gateway.verify().providerCalls, 1);
});

test('the transition table and success states are explicit, with no inferred terminal', () => {
  assert.deepEqual([...SUCCESS_STATES], ['COMPLETED', 'LAB_COMPLETED']);
  for (const [from, targets] of Object.entries(TRANSITIONS)) {
    assert.equal(Array.isArray(targets), true, `${from} must list its edges`);
    for (const target of targets) assert.equal(Object.hasOwn(TRANSITIONS, target), true, `${from} → ${target} must exist`);
  }
  assert.equal(TRANSITIONS.EVIDENCE_FAILED.length, 0, 'evidence failure has no forward edge');
  assert.equal(TRANSITIONS.AWAITING_APPROVAL.includes('COMPLETED'), false, 'pending cannot jump to success');
  assert.equal(TRANSITIONS.BLOCKED.includes('CALLING_PROVIDER'), false, 'blocked cannot reach a provider');
  assert.equal(TRANSITIONS.REJECTED.includes('CALLING_PROVIDER'), false, 'rejected cannot reach a provider');
});
