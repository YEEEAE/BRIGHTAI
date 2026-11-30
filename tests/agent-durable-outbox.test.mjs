import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createMemoryStore } from '../src/server/agents/repository.mjs';
import { createAgentRuntime } from '../src/server/agents/runtime.mjs';
import { createOutboxDispatcher } from '../src/server/agents/outbox.mjs';
import { validateAgentEvent } from '../src/server/kernel/events.mjs';
import {
  OUTBOX_CONTRACT_VERSION, OUTBOX_LIMITS, eventRetrySafe, outboxEventSpec, isUuid, shortReference,
} from '../src/server/agents/contracts.mjs';
import { KernelError } from '../src/server/kernel/core.mjs';

const tenant = randomUUID(), actor = randomUUID();
const identity = { userId: actor };
const correlation = () => randomUUID();
const allow = async () => ({ decision: 'ALLOW', reason: 'POLICY_ALLOW', obligations: [] });
const evidenceLog = () => {
  const rows = [];
  return { rows, fn: async (_tx, _id, _tenant, input) => { rows.push(input); return { auditId: randomUUID(), recorded: true }; } };
};
const toolMessage = (overrides = {}) => ({ tool: 'policy-check', action: 'evaluate', resource: 'kernel:policy:synthetic',
  capability: 'kernel.policy.evaluate', version: 1, arguments: { scenario: 'synthetic' }, ...overrides });

function harness({ tools = {}, policy = allow, approval = async () => ({ approved: true }), dispatch = null,
  quotaCheck = null, revoked = new Set(), clock = { now: new Date() }, evidence = evidenceLog() } = {}) {
  const store = createMemoryStore({ now: () => clock.now });
  const authorize = async () => {
    if (revoked.size) throw new KernelError(403, 'PRODUCT_NOT_ENABLED', 'إتاحة المنتج غير سارية.');
    return { role: 'OWNER' };
  };
  const runtime = createAgentRuntime({ store, tools, authorize, evaluatePolicy: policy, appendEvidence: evidence.fn,
    verifyApproval: approval, dispatch, quotaCheck, now: () => clock.now, outboxWorkerId: 'worker-test' });
  return { store, runtime, evidence, clock, revoked };
}
const startBody = (overrides = {}) => ({ agentKey: 'firewall-agent', objective: 'تقييم نص اصطناعي داخل المؤسسة', synthetic: true,
  correlationId: correlation(), idempotencyKey: 'run-' + randomUUID(), ...overrides });
const stepBody = (overrides = {}) => ({ kind: 'PLAN', note: 'خطوة اصطناعية', correlationId: correlation(),
  idempotencyKey: 'step-' + randomUUID(), ...overrides });

test('outbox events are versioned and provider events are not retry-safe', () => {
  assert.equal(eventRetrySafe('agent.run.started'), true);
  assert.equal(outboxEventSpec('agent.provider.started').retrySafe, false);
  assert.equal(OUTBOX_CONTRACT_VERSION, 'aigas-agent-event-v1');
  const event = { event_id: randomUUID(), aggregate_type: 'AGENT_RUN', event_type: 'agent.provider.started',
    schema_version: 1, contract_version: OUTBOX_CONTRACT_VERSION, correlation_id: randomUUID(), causation_id: null };
  assert.equal(validateAgentEvent(event).retrySafe, false);
  assert.throws(() => validateAgentEvent({ ...event, schema_version: 2 }), { code: 'UNVERSIONED_AGENT_EVENT' });
  assert.throws(() => validateAgentEvent({ ...event, contract_version: 'stale' }), { code: 'UNVERSIONED_AGENT_EVENT' });
});

test('a committed run event is recovered and dispatched by a new runtime after restart', async () => {
  const sink = [];
  const { store, clock } = harness();
  const first = createAgentRuntime({ store, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now, outboxWorkerId: 'worker-a' });
  const run = await first.start(identity, tenant, startBody());
  const pending = await store.transact(tx => tx.listOutbox(tenant));
  assert.equal(pending.filter(event => event.aggregate_id === run.run_id).length, 1);
  assert.equal(pending.every(event => event.status === 'PENDING'), true);

  // Crash between COMMIT and dispatch: nothing was sent. A restarted process
  // sees the same durable row and dispatches it exactly once.
  const restarted = createAgentRuntime({ store, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now, outboxWorkerId: 'worker-b',
    dispatch: async event => { sink.push(event.event_id); return { dispatched: true }; } });
  const result = await restarted.dispatchOutbox(tenant);
  assert.equal(result.dispatched, 1);
  assert.equal(sink.length, 1);
  const settled = await store.transact(tx => tx.listOutbox(tenant));
  assert.equal(settled.find(event => event.aggregate_id === run.run_id).status, 'DISPATCHED');
});

test('a crash after send and before settle redelivers the same event_id; an idempotent sink keeps one effect', async () => {
  const { store, clock } = harness();
  const runtime = createAgentRuntime({ store, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now });
  const run = await runtime.start(identity, tenant, startBody());
  const [event] = (await store.transact(tx => tx.listOutbox(tenant))).filter(row => row.aggregate_id === run.run_id);

  const sink = new Map();
  const deliver = row => { if (!sink.has(row.event_id)) sink.set(row.event_id, 0); sink.set(row.event_id, sink.get(row.event_id) + 1); };
  // Worker claims, sends, then "crashes" without settling.
  const claimed = await store.transact(tx => tx.claimOutbox(tenant, { workerId: 'crashed', limit: 5, leaseMs: 1000 }));
  assert.equal(claimed.length, 1);
  deliver(claimed[0]);

  clock.now = new Date(clock.now.getTime() + 2000);
  const dispatcher = createOutboxDispatcher({ store, now: () => clock.now, workerId: 'recovery', dispatch: async row => {
    deliver(row); return { dispatched: true, replay: sink.get(row.event_id) > 1 };
  } });
  const recovered = await dispatcher.recover(tenant);
  assert.equal(recovered.leases_recovered, 1);
  const result = await dispatcher.dispatch(tenant);
  assert.equal(result.dispatched, 1);
  assert.equal(sink.get(event.event_id), 2, 'the event id is redelivered, the effect stays keyed to it');
  assert.equal([...sink.keys()].length, 1);
  const settled = await store.transact(tx => tx.listOutbox(tenant));
  assert.equal(settled.find(row => row.aggregate_id === run.run_id).status, 'DISPATCHED');
});

test('a retry never redelivers a non-retry-safe provider event', async () => {
  const { store, clock } = harness();
  let providerDeliveries = 0;
  const failing = createAgentRuntime({ store, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now, outboxWorkerId: 'provider-send',
    dispatch: async event => { if (event.event_type === 'agent.provider.started') providerDeliveries += 1; throw new Error('sink down'); } });
  const run = await failing.start(identity, tenant, startBody());
  const attemptId = randomUUID();
  const begun = await failing.beginProviderAttempt(identity, tenant, run.run_id, {
    attemptId, correlationId: correlation(), provider: 'groq', model: 'fixture-model',
  });
  assert.equal(begun.should_call, true);
  await failing.dispatchOutbox(tenant);
  clock.now = new Date(clock.now.getTime() + 2000);
  const before = providerDeliveries;
  const retried = await createAgentRuntime({ store, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now, outboxWorkerId: 'provider-send',
    dispatch: async () => ({ dispatched: true }) }).dispatchOutbox(tenant);
  assert.equal(providerDeliveries, before, 'no second provider delivery attempt was sent');
  assert.equal(retried.uncertain, 1);
});

test('a PENDING tool row after restart is never re-executed for an unsafe tool', async () => {
  const { store, clock } = harness();
  const runtime = createAgentRuntime({ store, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now });
  const run = await runtime.start(identity, tenant, startBody({ agentKey: 'risk-engine-agent' }));
  const message = toolMessage({ tool: 'risk-assist', action: 'assist', resource: 'risk-engine:assist', capability: 'risk.engine.assist' });
  const correlationId = correlation();
  // Simulate a crashed invocation whose handler had not settled: the row exists
  // with the same key and fingerprint the retried step will use.
  await store.transact(tx => tx.appendTool({ tenantId: tenant, runId: run.run_id, stepId: null,
    toolName: message.tool, toolVersion: '1', status: 'PENDING', idempotencyKey: 'crashed-tool',
    requestFingerprint: shortReference([run.run_id, message, correlationId]), expiresAt: run.expires_at }));
  let calls = 0;
  const restarted = createAgentRuntime({ store, tools: { 'risk-assist': async () => { calls += 1; return { outcome: 'ALLOW' }; } },
    authorize: async () => ({}), evaluatePolicy: allow, appendEvidence: evidenceLog().fn, now: () => clock.now });
  const result = await restarted.step(identity, tenant, run.run_id, {
    kind: 'TOOL', message, correlationId, idempotencyKey: 'crashed-tool',
  });
  assert.equal(result.tool.reason, 'TOOL_EXECUTION_UNCERTAIN');
  assert.equal(calls, 0);
});

test('a settled tool invocation is replayed without a second side effect', async () => {
  let calls = 0;
  const { runtime } = harness({ tools: { 'policy-check': async () => { calls += 1; return { outcome: 'ALLOW', summary: 'ok' }; } } });
  const run = await runtime.start(identity, tenant, startBody());
  const body = { kind: 'TOOL', message: toolMessage(), correlationId: correlation(), idempotencyKey: 'same-tool' };
  const first = await runtime.step(identity, tenant, run.run_id, body);
  assert.equal(first.tool.status, 'EXECUTED');
  assert.equal(calls, 1);
  const second = await runtime.step(identity, tenant, run.run_id, body);
  assert.equal(second.tool.status, 'EXECUTED');
  assert.equal(second.tool.reason, 'TOOL_REPLAYED');
  assert.equal(calls, 1, 'the handler is not called again for the same idempotency key');
});

test('cancel and revoke block a tool before its handler runs', async () => {
  let calls = 0;
  const { runtime, revoked } = harness({ tools: { 'policy-check': async () => { calls += 1; return { outcome: 'ALLOW' }; } } });
  const run = await runtime.start(identity, tenant, startBody());
  await runtime.cancel(identity, tenant, run.run_id, { reason: 'CANCELLED_BY_REQUESTER', correlationId: correlation(), idempotencyKey: 'cancel' });
  await assert.rejects(runtime.step(identity, tenant, run.run_id, { kind: 'TOOL', message: toolMessage(), correlationId: correlation(), idempotencyKey: 'after-cancel' }), { code: 'AGENT_NOT_RUNNING' });
  assert.equal(calls, 0);

  const other = await runtime.start(identity, tenant, startBody({ idempotencyKey: 'run-revoked' }));
  revoked.add('firewall');
  await assert.rejects(runtime.step(identity, tenant, other.run_id, { kind: 'TOOL', message: toolMessage(), correlationId: correlation(), idempotencyKey: 'after-revoke' }), { status: 403 });
  assert.equal(calls, 0);
});

test('a revoke that lands during a handler discards the result as cancelled', async () => {
  let calls = 0;
  const revoked = new Set();
  const { store, clock } = harness();
  const runtime = createAgentRuntime({ store, tools: { 'policy-check': async () => { calls += 1; revoked.add('firewall'); return { outcome: 'ALLOW', summary: 'ok' }; } },
    authorize: async () => { if (revoked.size) throw new KernelError(403, 'PRODUCT_NOT_ENABLED', 'منتج غير مسموح.'); return { role: 'OWNER' }; },
    evaluatePolicy: allow, appendEvidence: evidenceLog().fn, now: () => clock.now });
  const run = await runtime.start(identity, tenant, startBody());
  const result = await runtime.step(identity, tenant, run.run_id, { kind: 'TOOL', message: toolMessage(), correlationId: correlation(), idempotencyKey: 'revoke-during' });
  assert.equal(calls, 1);
  assert.equal(result.tool.status, 'CANCELLED');
  assert.equal(result.status, 'CANCELLED');
  const stored = [...store.inspect().runs.values()].find(row => row?.id === run.run_id);
  assert.equal(stored.status, 'CANCELLED');
});

test('deadline expiry stops a run before a tool and keeps cost metrics bounded', async () => {
  const clock = { now: new Date() };
  let calls = 0;
  const { runtime } = harness({ clock, tools: { 'policy-check': async () => { calls += 1; return { outcome: 'ALLOW' }; } } });
  const run = await runtime.start(identity, tenant, startBody({ deadlineMs: 1000 }));
  await runtime.step(identity, tenant, run.run_id, stepBody({ kind: 'PLAN' }));
  clock.now = new Date(clock.now.getTime() + 1500);
  await assert.rejects(runtime.step(identity, tenant, run.run_id, { kind: 'TOOL', message: toolMessage(), correlationId: correlation(), idempotencyKey: 'expired-tool' }), { code: 'AGENT_NOT_RUNNING' });
  assert.equal(calls, 0);
  const view = await runtime.get(identity, tenant, run.run_id);
  assert.equal(view.status, 'EXPIRED');
  assert.equal(view.steps, 1);
  assert.equal(view.tools, 0);
  assert.ok(view.elapsed_ms >= 0);
});

test('resume rechecks policy and quota after a pause', async () => {
  let allowed = true;
  const quotaCheck = async () => ({ allowed });
  const { runtime } = harness({ quotaCheck });
  const run = await runtime.start(identity, tenant, startBody());
  const paused = await runtime.step(identity, tenant, run.run_id, stepBody({ kind: 'HUMAN_GATE' }));
  assert.equal(paused.status, 'PAUSED');
  allowed = false;
  const resumeBody = () => ({ approvalRef: randomUUID(), correlationId: correlation(), idempotencyKey: 'resume-' + randomUUID() });
  await assert.rejects(runtime.resume(identity, tenant, run.run_id, resumeBody()), { code: 'AGENT_QUOTA_EXCEEDED' });
  assert.equal((await runtime.get(identity, tenant, run.run_id)).status, 'PAUSED');
  allowed = true;
  const resumed = await runtime.resume(identity, tenant, run.run_id, resumeBody());
  assert.equal(resumed.status, 'RUNNING');
});

test('provider attempts are single-call and reconcile uncertainty without a paid retry', async () => {
  const { runtime } = harness();
  const run = await runtime.start(identity, tenant, startBody());
  const attemptId = randomUUID();
  const begin = () => runtime.beginProviderAttempt(identity, tenant, run.run_id, {
    attemptId, correlationId: correlation(), provider: 'groq', model: 'fixture-model',
  });
  assert.equal((await begin()).should_call, true);
  const replay = await begin();
  assert.equal(replay.should_call, false);
  assert.equal(replay.uncertain, true);

  const settled = await runtime.settleProviderAttempt(identity, tenant, run.run_id, {
    attemptId, correlationId: correlation(), phase: 'completed',
    usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
  });
  assert.equal(settled.status, 'COMPLETED');
  assert.equal((await begin()).should_call, false);
  const view = await runtime.get(identity, tenant, run.run_id);
  assert.deepEqual(view.usage, { input: 4, output: 2, total: 6, provider_calls: 1 });

  const second = randomUUID();
  await runtime.beginProviderAttempt(identity, tenant, run.run_id, { attemptId: second, correlationId: correlation(), provider: 'groq', model: 'fixture-model' });
  const reconciled = await runtime.reconcileProvider(identity, tenant, run.run_id, { attemptId: second, correlationId: correlation() });
  assert.equal(reconciled.status, 'UNCERTAIN');
  assert.equal(reconciled.should_call, false);
  assert.equal((await runtime.get(identity, tenant, run.run_id)).usage.provider_calls, 1);
});

test('a DB failure while claiming dispatch stops safely and leaves the event retryable', async () => {
  const { store, clock } = harness();
  let failing = false;
  const flaky = {
    transact: work => {
      if (failing) throw new KernelError(503, 'DB_UNAVAILABLE', 'قاعدة البيانات غير متاحة؛ لم يُرسل الحدث.');
      return store.transact(work);
    },
  };
  let called = 0;
  const runtime = createAgentRuntime({ store: flaky, authorize: async () => ({}), evaluatePolicy: allow,
    appendEvidence: evidenceLog().fn, now: () => clock.now, outboxWorkerId: 'db-down',
    dispatch: async () => { called += 1; return { dispatched: true }; } });
  const run = await runtime.start(identity, tenant, startBody());
  failing = true;
  await assert.rejects(runtime.dispatchOutbox(tenant), { code: 'DB_UNAVAILABLE' });
  assert.equal(called, 0);
  failing = false;
  const row = (await store.transact(tx => tx.listOutbox(tenant))).find(event => event.aggregate_id === run.run_id);
  assert.equal(row.status, 'PENDING');
  assert.equal(row.attempts, 0);
  const recovered = await runtime.dispatchOutbox(tenant);
  assert.equal(recovered.dispatched, 1);
  assert.equal(called, 1);
});

test('evidence order matches the step sequence and each step has one outbox event', async () => {
  const { runtime, evidence, store } = harness();
  const run = await runtime.start(identity, tenant, startBody());
  await runtime.step(identity, tenant, run.run_id, stepBody({ kind: 'PLAN', idempotencyKey: 's1' }));
  await runtime.step(identity, tenant, run.run_id, stepBody({ kind: 'RESULT', idempotencyKey: 's2' }));
  const actions = evidence.rows.map(row => row.action.replace('kernel.agent.', ''));
  assert.deepEqual(actions, ['run.started', 'step.completed', 'step.completed']);
  assert.equal(actions.filter(action => action === 'run.started').length, 1);
  const events = (await store.transact(tx => tx.listOutbox(tenant))).filter(row => row.aggregate_id === run.run_id);
  assert.equal(events.length, new Set(events.map(row => row.idempotency_key)).size);
  assert.equal(events.length, 3);
  assert.equal(events.every(row => isUuid(row.event_id)), true);
  const steps = await store.transact(tx => tx.listSteps(tenant, run.run_id));
  assert.deepEqual(steps.map(step => step.step_no), [1, 2]);
});
