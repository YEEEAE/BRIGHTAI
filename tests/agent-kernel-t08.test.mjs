// T08 — Kernel-governed agent runs across all five products.
//
// Proves the acceptance set: 5/5 independent runs execute a product-specialized
// tool, a chained run carries tenant-bound handoffs, forged/replayed handoffs are
// blocked, resume and step idempotency do not re-execute, and every step leaves
// one evidence row plus one durable outbox event. All data here is synthetic and
// adapters are local; no provider, shell or MCP is invoked.

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createMemoryStore } from '../src/server/agents/repository.mjs';
import { createAgentRuntime } from '../src/server/agents/runtime.mjs';
import { createOrchestrator } from '../src/server/agents/orchestrator.mjs';
import { createProductTools } from '../src/server/agents/product-tools.mjs';
import { agentTools } from '../src/server/agents/instance.mjs';
import { manifestFor, toolFor, buildHandoff, LIMITS } from '../src/server/agents/contracts.mjs';
import { KernelError } from '../src/server/kernel/core.mjs';

const tenant = randomUUID();
const identity = { userId: randomUUID() };
const correlation = () => randomUUID();
const allow = async () => ({ decision: 'ALLOW', reason: 'POLICY_ALLOW', obligations: [] });
const SECRET = 'SYNTHETIC-SECRET-MARKER';

const AGENTS = Object.freeze(['firewall-agent', 'ledger-agent', 'human-gate-agent', 'risk-engine-agent', 'secure-chat-agent']);
const REPRESENTATIVE = Object.freeze({
  'firewall-agent': 'firewall-evaluate',
  'ledger-agent': 'ledger-verify',
  'human-gate-agent': 'human-gate-status',
  'risk-engine-agent': 'risk-assist',
  'secure-chat-agent': 'secure-chat-ready',
});
const ARGUMENTS = Object.freeze({
  'firewall-evaluate': { text: 'trusted marker ' + SECRET },
  'ledger-verify': { eventId: randomUUID() },
  'human-gate-status': { requestId: randomUUID() },
  'risk-assist': { assetId: randomUUID(), assetVersion: 2 },
  'secure-chat-ready': {},
});

const adapters = Object.freeze({
  'ledger-verify': async (_ctx, { eventId }) => ({ event_id: eventId, state: 'UNVERIFIED', integrity: 'MATCH', chain: 'MATCH',
    assurance: 'INTEGRITY_ONLY_NO_SIGNATURE', mismatch: false, reasons: 1 }),
  'human-gate-status': async () => ({ advisory_only: true, decision_authority: false, execution_authority: false,
    operation: 'INTERNAL_DEMO_NOTE', status: 'PENDING' }),
  'risk-assist': async () => ({ advisory_only: true, acceptance_authority: false, persisted: false,
    draft_level: 'MEDIUM', draft_score: 4, treatment_status: 'OPEN', proposal_only: true, review_required: false }),
  'secure-chat-ready': async () => ({ ready: false, approved_models: 0 }),
});

const firewallStub = async ({ message }) => ({
  outcome: message.arguments?.text === 'trusted marker ' + SECRET ? 'ALLOW' : 'DENY',
  summary: `Firewall: ALLOW · SYNTHETIC · firewall-v3:${'a'.repeat(64)}`,
  data: { action: 'ALLOW', reason: 'SYNTHETIC' },
});

const evidenceLog = () => {
  const rows = [];
  return { rows, fn: async (_tx, _id, _tenant, input) => { rows.push(input); return { auditId: randomUUID(), recorded: true }; } };
};

function harness({ revoked = new Set(), approval = async () => ({ approved: true, reason: 'APPROVAL_VERIFIED' }),
  now = () => new Date(), evidence = evidenceLog() } = {}) {
  const store = createMemoryStore();
  let authorizations = 0;
  const authorize = async (_tx, _identity, _tenant, product) => {
    authorizations += 1;
    if (revoked.has(product)) throw new KernelError(403, 'PRODUCT_NOT_ENABLED', 'منتج غير مسموح.');
    return { role: 'OWNER' };
  };
  const tools = { ...createProductTools(adapters), 'firewall-evaluate': firewallStub };
  const runtime = createAgentRuntime({ store, tools, authorize, evaluatePolicy: allow, appendEvidence: evidence.fn, verifyApproval: approval, now });
  const orchestrator = createOrchestrator({ runtime, authorize });
  return { store, runtime, orchestrator, evidence, revoked, get authorizations() { return authorizations; } };
}

const startBody = (agentKey, key, extra = {}) => ({ agentKey, objective: 'تشغيل اصطناعي محكوم داخل المؤسسة', synthetic: true,
  correlationId: correlation(), idempotencyKey: key, ...extra });

function messageFor(agentKey) {
  const name = REPRESENTATIVE[agentKey];
  const definition = toolFor(name);
  return { tool: name, action: definition.actions[0], resource: definition.resources[0],
    capability: definition.capability, version: Number(definition.version), arguments: ARGUMENTS[name] };
}

test('every manifest has a registered server-owned handler; five independent runs execute a specialized tool', async () => {
  for (const agentKey of AGENTS) {
    const name = REPRESENTATIVE[agentKey];
    assert.ok(manifestFor(agentKey).tools.includes(name), `${agentKey} must declare ${name}`);
    assert.equal(typeof agentTools[name], 'function', `${name} must be registered on the instance`);
  }

  for (const agentKey of AGENTS) {
    const h = harness();
    const run = await h.runtime.start(identity, tenant, startBody(agentKey, 'independent-' + agentKey));
    assert.equal(run.status, 'RUNNING');
    const tool = await h.runtime.step(identity, tenant, run.run_id, {
      kind: 'TOOL', message: messageFor(agentKey), correlationId: correlation(), idempotencyKey: 'tool-' + agentKey,
    });
    assert.equal(tool.tool.status, 'EXECUTED', `${agentKey} specialized tool must execute`);
    assert.equal(tool.status, 'RUNNING');
    const final = await h.runtime.step(identity, tenant, run.run_id, {
      kind: 'RESULT', note: 'إغلاق محكوم', correlationId: correlation(), idempotencyKey: 'result-' + agentKey,
    });
    assert.equal(final.status, 'COMPLETED');

    const view = await h.runtime.get(identity, tenant, run.run_id);
    assert.equal(view.status, 'COMPLETED');
    assert.equal(view.steps, 2);
    assert.ok(view.steps <= Math.min(manifestFor(agentKey).maxSteps, LIMITS.maxSteps));

    // One evidence row per durable action, in order, and no tool argument or
    // secret is persisted anywhere in the store.
    assert.deepEqual(h.evidence.rows.map(row => row.action), [
      'kernel.agent.run.started', 'kernel.agent.tool.started', 'kernel.agent.step.completed', 'kernel.agent.step.completed',
    ]);
    const events = await h.store.transact(tx => tx.listOutbox(tenant));
    assert.equal(events.length, 4);
    assert.equal(new Set(events.map(row => row.event_id)).size, 4);
    assert.equal(events.every(row => row.status === 'PENDING'), true);
    assert.equal(JSON.stringify(h.store.inspect()).includes(SECRET), false);
    // Authorization is re-read for start, step load, and before/after the tool.
    assert.ok(h.authorizations >= 5, 'authorization must be re-evaluated per step and around the tool');
  }
});

test('a five-agent chain carries tenant-bound handoffs and replays without duplicate evidence or events', async () => {
  const h = harness();
  const plan = {
    plan: AGENTS.map(agentKey => ({ agentKey, objective: 'تدفق اصطناعي محكوم بين الخمسة', messages: [messageFor(agentKey)] })),
    correlationId: correlation(), idempotencyKey: 't08-chain-1',
  };
  const first = await h.orchestrator.execute(identity, tenant, plan);
  assert.equal(first.status, 'COMPLETED');
  assert.equal(first.mode, 'chain');
  assert.equal(first.runs.length, 5);
  assert.equal(first.runs.every(item => item.status === 'COMPLETED'), true);
  for (const [index, run] of first.runs.entries()) {
    assert.equal(run.handoff.tenant_id, tenant);
    assert.equal(run.handoff.agent_key, AGENTS[index]);
    if (index > 0) assert.equal(run.handoff.parent_run_id, first.runs[index - 1].run_id);
  }
  assert.equal(h.evidence.rows.length, 20);

  const before = await h.store.transact(tx => tx.listOutbox(tenant, 50));
  assert.equal(before.length, 20);
  assert.equal(new Set(before.map(row => row.event_id)).size, 20);
  const replay = await h.orchestrator.execute(identity, tenant, plan);
  assert.deepEqual(replay.runs.map(item => item.run_id), first.runs.map(item => item.run_id));
  assert.equal(h.evidence.rows.length, 20);
  const after = await h.store.transact(tx => tx.listOutbox(tenant, 50));
  assert.equal(after.length, 20);
  assert.deepEqual(after.map(row => row.event_id).sort(), before.map(row => row.event_id).sort());
});

test('a plan is bounded: too many agents or tool proposals are rejected before any run', async () => {
  const h = harness();
  await assert.rejects(h.orchestrator.execute(identity, tenant, {
    plan: [...AGENTS, 'firewall-agent'].map(agentKey => ({ agentKey, objective: 'خطة تتجاوز الحد' })),
    correlationId: correlation(), idempotencyKey: 'too-many-agents',
  }), { status: 400 });
  await assert.rejects(h.orchestrator.execute(identity, tenant, {
    plan: [{ agentKey: 'firewall-agent', objective: 'رسائل تتجاوز الحد',
      messages: Array.from({ length: LIMITS.maxToolsPerStep + 1 }, () => messageFor('firewall-agent')) }],
    correlationId: correlation(), idempotencyKey: 'too-many-messages',
  }), { status: 400 });
  assert.equal(h.store.inspect().runs.size, 0);
});

test('forged, stale or replayed handoffs are rejected at run creation', async () => {
  const h = harness();
  const parent = await h.runtime.start(identity, tenant, startBody('firewall-agent', 'parent-a'));
  const otherParent = await h.runtime.start(identity, tenant, startBody('firewall-agent', 'parent-b'));
  const childCorrelation = correlation();
  const good = buildHandoff({ runId: parent.run_id, tenantId: tenant, agentKey: 'ledger-agent', correlationId: childCorrelation });

  const child = await h.runtime.start(identity, tenant, startBody('ledger-agent', 'child-good', {
    parentRunId: parent.run_id, handoff: good, correlationId: childCorrelation,
  }));
  assert.equal(child.status, 'RUNNING');

  // The handoff names the wrong parent: a replay of an earlier hop.
  await assert.rejects(h.runtime.start(identity, tenant, startBody('ledger-agent', 'child-replayed', {
    parentRunId: otherParent.run_id, handoff: good, correlationId: childCorrelation,
  })), { code: 'HANDOFF_REJECTED' });

  // The handoff belongs to another tenant.
  await assert.rejects(h.runtime.start(identity, randomUUID(), startBody('ledger-agent', 'child-tenant', {
    parentRunId: parent.run_id, handoff: good, correlationId: childCorrelation,
  })), { code: 'HANDOFF_REJECTED' });

  // The handoff was minted for another agent.
  const wrongAgent = buildHandoff({ runId: parent.run_id, tenantId: tenant, agentKey: 'firewall-agent', correlationId: childCorrelation });
  await assert.rejects(h.runtime.start(identity, tenant, startBody('ledger-agent', 'child-agent', {
    parentRunId: parent.run_id, handoff: wrongAgent, correlationId: childCorrelation,
  })), { code: 'HANDOFF_REJECTED' });

  // The handoff was minted for another plan: a stale replay from a prior run.
  await assert.rejects(h.runtime.start(identity, tenant, startBody('ledger-agent', 'child-stale', {
    parentRunId: parent.run_id, handoff: good, correlationId: correlation(),
  })), { code: 'HANDOFF_REJECTED' });

  // A forged parent id that does not exist in this tenant is refused even
  // without a handoff.
  const missing = randomUUID();
  await assert.rejects(h.runtime.start(identity, tenant, startBody('ledger-agent', 'child-missing', {
    parentRunId: missing,
  })), { code: 'PARENT_RUN_REJECTED' });
  // A parent from another tenant cannot be attached.
  await assert.rejects(h.runtime.start(identity, randomUUID(), startBody('ledger-agent', 'child-cross', {
    parentRunId: parent.run_id,
  })), { code: 'PARENT_RUN_REJECTED' });
});

test('resume and step idempotency do not re-execute a tool and preserve evidence per step', async () => {
  const h = harness();
  let calls = 0;
  const counting = { ...adapters, 'ledger-verify': async (ctx, args) => { calls += 1; return adapters['ledger-verify'](ctx, args); } };
  const runtime = createAgentRuntime({ store: h.store, tools: { ...createProductTools(counting) }, authorize: async () => ({ role: 'OWNER' }),
    evaluatePolicy: allow, appendEvidence: h.evidence.fn, verifyApproval: async () => ({ approved: true, reason: 'APPROVAL_VERIFIED' }) });

  const run = await runtime.start(identity, tenant, startBody('ledger-agent', 'resume-run'));
  const body = { kind: 'TOOL', message: messageFor('ledger-agent'), correlationId: correlation(), idempotencyKey: 'resume-tool' };
  const first = await runtime.step(identity, tenant, run.run_id, body);
  assert.equal(first.tool.status, 'EXECUTED');
  assert.equal(calls, 1);
  const evidenceAfterTool = h.evidence.rows.length;

  // Same idempotency key is a replay: no second handler call and no new evidence.
  const replay = await runtime.step(identity, tenant, run.run_id, body);
  assert.equal(replay.replayed, true);
  assert.equal(replay.tool.reason, 'TOOL_REPLAYED');
  assert.equal(calls, 1);
  assert.equal(h.evidence.rows.length, evidenceAfterTool);

  const paused = await runtime.step(identity, tenant, run.run_id, {
    kind: 'HUMAN_GATE', correlationId: correlation(), idempotencyKey: 'resume-hg',
  });
  assert.equal(paused.status, 'PAUSED');
  const resumed = await runtime.resume(identity, tenant, run.run_id, {
    approvalRef: randomUUID(), correlationId: correlation(), idempotencyKey: 'resume-approval',
  });
  assert.equal(resumed.status, 'RUNNING');
  const final = await runtime.step(identity, tenant, run.run_id, {
    kind: 'RESULT', note: 'إغلاق بعد الاستئناف', correlationId: correlation(), idempotencyKey: 'resume-result',
  });
  assert.equal(final.status, 'COMPLETED');
  assert.equal(calls, 1);
  assert.deepEqual(h.evidence.rows.map(row => row.action), [
    'kernel.agent.run.started', 'kernel.agent.tool.started', 'kernel.agent.step.completed',
    'kernel.agent.step.paused', 'kernel.agent.run.resumed', 'kernel.agent.step.completed',
  ]);
});

test('a run past its deadline refuses further steps and revoking a product blocks the step', async () => {
  let clock = new Date(Date.now() + 60_000);
  const h = harness({ now: () => clock });
  const run = await h.runtime.start(identity, tenant, startBody('risk-engine-agent', 'deadline-run', { deadlineMs: 1000 }));
  clock = new Date(clock.getTime() + 1001);
  await assert.rejects(h.runtime.step(identity, tenant, run.run_id, {
    kind: 'TOOL', message: messageFor('risk-engine-agent'), correlationId: correlation(), idempotencyKey: 'after-deadline',
  }), { code: 'AGENT_NOT_RUNNING' });

  const h2 = harness();
  const live = await h2.runtime.start(identity, tenant, startBody('ledger-agent', 'revoke-run'));
  h2.revoked.add('ledger');
  await assert.rejects(h2.runtime.step(identity, tenant, live.run_id, {
    kind: 'TOOL', message: messageFor('ledger-agent'), correlationId: correlation(), idempotencyKey: 'after-revoke',
  }), { status: 403 });
});

test('product tools deny malformed arguments and fail closed when their dependency is absent', async () => {
  const h = harness();
  const run = await h.runtime.start(identity, tenant, startBody('ledger-agent', 'contract-run'));
  const definition = toolFor('ledger-verify');
  const malformed = await h.runtime.step(identity, tenant, run.run_id, {
    kind: 'TOOL', correlationId: correlation(), idempotencyKey: 'malformed',
    message: { tool: 'ledger-verify', action: definition.actions[0], resource: definition.resources[0],
      capability: definition.capability, version: Number(definition.version),
      // Wrong shape plus an injected tenant/SQL field: the server-owned schema
      // must reject it before the adapter and never let extra fields through.
      arguments: { eventId: 'not-a-uuid', tenantId: randomUUID(), sql: 'select * from secrets' } },
  });
  assert.equal(malformed.tool.status, 'FAILED');
  assert.equal(malformed.tool.reason, 'TOOL_DENIED');
  assert.equal(malformed.status, 'FAILED');
  assert.equal(malformed.tool.result_ref, null);
  assert.equal(JSON.stringify(h.store.inspect()).includes('not-a-uuid'), false);
  assert.equal(h.evidence.rows.at(-1).action, 'kernel.agent.step.failed');

  // No adapter is injected, and the memory transaction exposes no `db`: every
  // default adapter must fail closed instead of returning a fabricated success.
  const store = createMemoryStore();
  const evidence = evidenceLog();
  const runtime = createAgentRuntime({ store, tools: createProductTools(),
    authorize: async () => ({ role: 'OWNER' }), evaluatePolicy: allow, appendEvidence: evidence.fn,
    verifyApproval: async () => ({ approved: true, reason: 'APPROVAL_VERIFIED' }) });
  const failing = await runtime.start(identity, tenant, startBody('risk-engine-agent', 'missing-run'));
  const risk = toolFor('risk-assist');
  const step = await runtime.step(identity, tenant, failing.run_id, {
    kind: 'TOOL', correlationId: correlation(), idempotencyKey: 'missing-dependency',
    message: { tool: 'risk-assist', action: risk.actions[0], resource: risk.resources[0],
      capability: risk.capability, version: Number(risk.version),
      arguments: { assetId: randomUUID(), assetVersion: 3 } },
  });
  assert.equal(step.tool.status, 'FAILED');
  assert.equal(step.tool.outcome, 'UNAVAILABLE');
  assert.equal(step.tool.reason, 'TOOL_EXECUTION_FAILED');
  assert.equal(step.status, 'FAILED');
  assert.equal(step.tool.result_ref, null);
  assert.deepEqual(evidence.rows.map(row => row.action),
    ['kernel.agent.run.started', 'kernel.agent.tool.started', 'kernel.agent.step.failed']);
});
