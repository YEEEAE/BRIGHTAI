import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createMemoryStore } from '../src/server/agents/repository.mjs';
import { createAgentRuntime } from '../src/server/agents/runtime.mjs';
import { createOrchestrator } from '../src/server/agents/orchestrator.mjs';
import { manifestFor, LIMITS } from '../src/server/agents/contracts.mjs';
import { KernelError } from '../src/server/kernel/core.mjs';

const tenant = randomUUID();
const identity = { userId: randomUUID() };
const correlation = () => randomUUID();
const allow = async () => ({ decision: 'ALLOW', reason: 'POLICY_ALLOW', obligations: [] });
const evidenceLog = () => {
  const rows = [];
  return { rows, fn: async (_tx, _id, _tenant, input) => { rows.push(input); return { auditId: randomUUID(), recorded: true }; } };
};
const agents = ['firewall-agent', 'ledger-agent', 'human-gate-agent', 'risk-engine-agent', 'secure-chat-agent'];
const startBody = (agentKey, key) => ({ agentKey, objective: 'تشغيل اصطناعي مستقل داخل المؤسسة', synthetic: true,
  correlationId: correlation(), idempotencyKey: key });

function harness({ revoked = new Set(), evidence = evidenceLog() } = {}) {
  const store = createMemoryStore();
  const authorize = async (_tx, _identity, _tenant, product) => {
    if (revoked.has(product)) throw new KernelError(403, 'PRODUCT_NOT_ENABLED', 'منتج غير مسموح.');
    return { role: 'OWNER' };
  };
  const runtime = createAgentRuntime({ store, authorize, evaluatePolicy: allow, appendEvidence: evidence.fn, outboxWorkerId: 'flow' });
  const orchestrator = createOrchestrator({ runtime, authorize });
  return { store, runtime, orchestrator, evidence, revoked };
}

test('each of the five agents runs independently with bounded steps and one evidence chain', async () => {
  for (const agentKey of agents) {
    const { runtime, store, evidence } = harness();
    const run = await runtime.start(identity, tenant, startBody(agentKey, 'ind-' + agentKey));
    assert.equal(run.agent_key, agentKey);
    const result = await runtime.step(identity, tenant, run.run_id, {
      kind: 'RESULT', note: 'إغلاق مستقل', correlationId: correlation(), idempotencyKey: 'result-' + agentKey,
    });
    assert.equal(result.status, 'COMPLETED');
    const view = await runtime.get(identity, tenant, run.run_id);
    assert.equal(view.status, 'COMPLETED');
    assert.ok(view.steps <= Math.min(manifestFor(agentKey).maxSteps, LIMITS.maxSteps));
    assert.ok(view.elapsed_ms >= 0);
    const actions = evidence.rows.map(row => row.action);
    assert.deepEqual(actions, ['kernel.agent.run.started', 'kernel.agent.step.completed']);
    const events = await store.transact(tx => tx.listOutbox(tenant));
    assert.equal(events.filter(row => row.aggregate_id === run.run_id).length, 2);
    assert.equal(events.every(row => row.status === 'PENDING'), true);
  }
});

test('the five agents compose through Kernel with tenant-bound handoffs and no duplicate events', async () => {
  const { orchestrator, store, evidence } = harness();
  const plan = { plan: agents.map(agentKey => ({ agentKey, objective: 'تدفق اصطناعي كامل بين الخمسة' })),
    correlationId: correlation(), idempotencyKey: 'full-flow-1' };
  const first = await orchestrator.execute(identity, tenant, plan);
  assert.equal(first.status, 'COMPLETED');
  assert.equal(first.runs.length, 5);
  assert.equal(first.mode, 'chain');
  assert.ok(first.elapsed_ms >= 0);
  assert.equal(first.runs.every(run => run.status === 'COMPLETED'), true);
  for (const [index, run] of first.runs.entries()) {
    assert.equal(run.handoff.tenant_id, tenant);
    assert.equal(run.handoff.agent_key, agents[index]);
    if (index > 0) assert.equal(run.handoff.parent_run_id, first.runs[index - 1].run_id);
  }
  const events = (await store.transact(tx => tx.listOutbox(tenant))).filter(row => row.status === 'PENDING');
  assert.equal(events.length, 10);
  assert.equal(new Set(events.map(row => row.event_id)).size, 10);
  assert.equal(events.length, new Set(events.map(row => row.idempotency_key)).size);

  // Replaying the same plan is idempotent: same runs, same evidence and the
  // same event ids (no new outbox row).
  const replay = await orchestrator.execute(identity, tenant, plan);
  assert.deepEqual(replay.runs.map(run => run.run_id), first.runs.map(run => run.run_id));
  assert.equal(evidence.rows.length, 10);
  const afterReplay = await store.transact(tx => tx.listOutbox(tenant));
  assert.equal(afterReplay.length, 10);
  assert.deepEqual(afterReplay.map(row => row.event_id).sort(), events.map(row => row.event_id).sort());
});

test('integration is optional: a revoked product stops a chain but not independent runs', async () => {
  const revoked = new Set(['ledger']);
  const { orchestrator, store } = harness({ revoked });
  const chain = await orchestrator.execute(identity, tenant, {
    plan: [
      { agentKey: 'firewall-agent', objective: 'أول وكيل في السلسلة' },
      { agentKey: 'ledger-agent', objective: 'وكيل غير متاح' },
      { agentKey: 'risk-engine-agent', objective: 'لن يصل' },
    ],
    correlationId: correlation(), idempotencyKey: 'chain-revoked',
  });
  assert.equal(chain.status, 'PARTIAL');
  assert.deepEqual(chain.runs.map(run => run.status), ['COMPLETED', 'DENIED']);

  const independent = await orchestrator.execute(identity, tenant, {
    plan: [
      { agentKey: 'firewall-agent', objective: 'أول وكيل مستقل' },
      { agentKey: 'ledger-agent', objective: 'وكيل غير متاح' },
      { agentKey: 'risk-engine-agent', objective: 'وكيل مستقل ثالث' },
    ],
    mode: 'independent',
    correlationId: correlation(), idempotencyKey: 'independent-revoked',
  });
  assert.equal(independent.status, 'PARTIAL');
  assert.equal(independent.mode, 'independent');
  assert.deepEqual(independent.runs.map(run => run.status), ['COMPLETED', 'DENIED', 'COMPLETED']);
  assert.equal(independent.runs.every(run => !run.handoff || run.handoff.tenant_id === tenant), true);
  // Only the two completed independent runs exist as durable runs.
  const runs = [...store.inspect().runs.values()].filter(row => row?.status);
  assert.equal(runs.filter(row => row.status === 'COMPLETED').length, 3);
});
