// T21 — single governance entry acceptance.
//
// The synthetic journey proves both halves of the invariant:
//   refusal  → 403 with the one decision contract, zero provider calls, zero Ledger rows
//   approval → 403, zero effect
//   success  → a signed Ledger receipt, and the execution is allowed to start
//
// It also enforces the related rule statically: no agent execution route imports
// the raw runtime, and every production entry point goes through the governed
// facade. No network, database, real key or customer data is used.
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGovernanceGateway, createMemoryStore, authorizeGatewayRequest, DECISION_CONTRACT,
} from '../src/server/governance/gateway.mjs';
import { createAgentEntry, createReceiptJournal, RECEIPT_FORMAT } from '../src/server/governance/agent-entry.mjs';
import { createGovernedRuntime, GOVERNED_METHODS } from '../src/server/agents/execution.mjs';
import { parseKeyring, verifyEventSignatureDetailed } from '../src/server/ledger/signing.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const tenantId = '11111111-1111-4111-8111-111111111111';
const actorUserId = '22222222-2222-4222-8222-222222222222';

const { privateKey } = generateKeyPairSync('ed25519');
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const keyring = { keys: [{ key_id: 'gov-event-1', role: 'EVENT', status: 'ACTIVE', private_key: privatePem }] };
const registry = parseKeyring(keyring);

const rule = (name, pattern, action, priority) => ({
  id: randomUUID(), name, match_type: 'CONTAINS', pattern, action, priority, version: 1, enabled: true,
});
const policy = {
  version: 'gov-entry-policy-v1',
  rules: [
    rule('سماح اصطناعي', 'صياغة معتمدة', 'ALLOW', 1),
    rule('حجب اصطناعي', 'DEMO-BLOCK', 'DENY', 2),
    rule('تصعيد اصطناعي', 'نشر خارجي', 'ESCALATE', 3),
  ],
  risk: { high: 'ESCALATE' },
};
const clock = () => '2026-12-01T10:00:00.000Z';

function build({ withProvider = true, keyringValue = keyring, policyValue = policy } = {}) {
  const calls = [];
  const provider = withProvider ? { key: 'synthetic-provider', calls, async call(request) { calls.push(request); return { text: 'صياغة معتمدة: نتيجة اصطناعية' }; } } : null;
  const gateway = createGovernanceGateway({ store: createMemoryStore(), provider, mode: 'SYNTHETIC_LAB', now: clock });
  const receipts = createReceiptJournal({ keyring: () => keyringValue, now: clock });
  const entry = createAgentEntry({ gateway, receipts, policy: policyValue });
  return { gateway, receipts, entry, calls };
}

const request = (overrides = {}) => ({
  tenantId, actorUserId, requestId: randomUUID(), correlationId: randomUUID(),
  agentKey: 'secure-chat-agent', operation: 'agent.run.start',
  text: 'صياغة معتمدة: طلب اصطناعي', ...overrides,
});

test('a refused execution stops before any side effect and mints nothing', async () => {
  const { gateway, receipts, entry, calls } = build();
  await assert.rejects(() => entry.authorize(request({ text: 'DEMO-BLOCK: طلب اصطناعي' })), error => {
    assert.equal(error.status, 403);
    assert.equal(error.code, 'GOVERNANCE_DENIED');
    assert.equal(error.contract, DECISION_CONTRACT);
    assert.equal(error.decision.allowed, false);
    assert.equal(error.decision.execution, 'BLOCKED');
    assert.equal(error.decision.outcome, 'BLOCK');
    return true;
  });
  assert.equal(calls.length, 0, 'a refusal never reaches a provider');
  assert.equal(receipts.count(), 0, 'a refusal writes no Ledger receipt');
  assert.equal(gateway.stats().providerCalls, 0);
  assert.equal(gateway.verify().evidenceCount, 0, 'the gate itself persists no evidence');
});

test('an accepted execution returns a signed Ledger receipt', async () => {
  const { receipts, entry, calls } = build();
  const result = await entry.authorize(request());

  assert.equal(result.decision.allowed, true);
  assert.equal(result.decision.execution, 'ALLOW');
  assert.equal(result.decision.outcome, 'ALLOW');
  assert.equal(result.decision.contract, DECISION_CONTRACT);
  assert.equal(result.receipt.verified, true);
  assert.equal(result.receipt.event.format, RECEIPT_FORMAT);
  assert.equal(result.receipt.event.contract, DECISION_CONTRACT);
  assert.equal(result.receipt.event.tenant_id, tenantId);
  assert.equal(result.receipt.event.agent_key, 'secure-chat-agent');
  assert.equal(result.receipt.event.operation, 'agent.run.start');
  assert.match(result.receipt.event.integrity_hash, /^[0-9a-f]{64}$/);
  assert.equal(result.receipt.event.previous_hash, null);

  const verified = verifyEventSignatureDetailed(result.receipt.event, result.receipt.receipt, registry);
  assert.deepEqual(verified, { ok: true, key_id: 'gov-event-1' });
  assert.equal(receipts.count(), 1);
  assert.equal(calls.length, 0, 'authorization is not execution; the provider is still untouched');
});

test('a missing policy is a 403 and never a partial run', async () => {
  const { receipts, entry, calls } = build({ policyValue: null });
  await assert.rejects(() => entry.authorize(request()), error => {
    assert.equal(error.status, 403);
    assert.equal(error.code, 'GATEWAY_POLICY_MISSING');
    return true;
  });
  assert.equal(receipts.count(), 0);
  assert.equal(calls.length, 0);
});

test('approval-required is refused closed with its own 403 and no receipt', async () => {
  const { receipts, entry, calls } = build();
  await assert.rejects(() => entry.authorize(request({ text: 'نشر خارجي: طلب اصطناعي' })), error => {
    assert.equal(error.status, 403);
    assert.equal(error.code, 'GOVERNANCE_APPROVAL_REQUIRED');
    assert.equal(error.decision.execution, 'APPROVAL_REQUIRED');
    return true;
  });
  assert.equal(receipts.count(), 0);
  assert.equal(calls.length, 0);
});

test('an acceptance without a signing key is refused instead of running unrecorded', async () => {
  const { receipts, entry } = build({ keyringValue: null });
  await assert.rejects(() => entry.authorize(request()), error => {
    assert.equal(error.status, 503);
    assert.equal(error.code, 'GOVERNANCE_RECEIPT_UNAVAILABLE');
    return true;
  });
  assert.equal(receipts.count(), 0);
});

test('the raw preflight is pure and fails closed without policy', () => {
  const store = createMemoryStore();
  const gateway = createGovernanceGateway({ store, mode: 'SYNTHETIC_LAB', now: clock });
  const decision = gateway.authorize({ ...request(), policy });
  assert.equal(decision.allowed, true);
  assert.equal(decision.format, 'aigas-governance-authorization-v1');
  assert.equal(gateway.verify().revision, 0, 'authorize never writes to the gateway store');
  assert.equal(gateway.verify().evidenceCount, 0);
  assert.throws(() => authorizeGatewayRequest({ ...request(), policy: null }, { mode: 'SYNTHETIC_LAB', now: clock }),
    error => error.status === 403 && error.code === 'GATEWAY_POLICY_MISSING');
});

test('the governed runtime refuses before the state machine and allows after authorization', async () => {
  const calls = [];
  const runtime = {
    calls,
    async start(...args) { calls.push(['start', ...args]); return { run_id: randomUUID(), status: 'RUNNING' }; },
    async step(...args) { calls.push(['step', ...args]); return { status: 'RUNNING' }; },
    async resume(...args) { calls.push(['resume', ...args]); return { status: 'RUNNING' }; },
    async retry(...args) { calls.push(['retry', ...args]); return { status: 'OK' }; },
    async beginProviderAttempt(...args) { calls.push(['beginProviderAttempt', ...args]); return {}; },
    async providerEvidence(...args) { calls.push(['providerEvidence', ...args]); return { recorded: true }; },
    async settleProviderAttempt(...args) { calls.push(['settleProviderAttempt', ...args]); return {}; },
    async get() { return { run_id: 'read-only' }; },
    async cancel() { return { status: 'CANCELLED' }; },
    store: {}, executor: {}, schemas: {},
  };
  const identity = { userId: actorUserId };

  const denied = build();
  const deniedRuntime = createGovernedRuntime({ runtime, entry: denied.entry });
  await assert.rejects(() => deniedRuntime.start(identity, tenantId, {
    agentKey: 'firewall-agent', objective: 'DEMO-BLOCK: طلب اصطناعي', correlationId: randomUUID(),
  }), error => error.status === 403 && error.code === 'GOVERNANCE_DENIED');
  assert.deepEqual(calls, [], 'a refused start never reaches the runtime');
  assert.equal(denied.receipts.count(), 0);

  const allowed = build();
  const governed = createGovernedRuntime({ runtime, entry: allowed.entry });
  await governed.start(identity, tenantId, {
    agentKey: 'firewall-agent', objective: 'صياغة معتمدة: طلب اصطناعي', correlationId: randomUUID(),
  });
  assert.deepEqual(calls.map(call => call[0]), ['start']);
  assert.equal(allowed.receipts.count(), 1, 'an allowed start has one signed receipt');

  // Reads and cancellation are not executions: they pass through ungoverned.
  await governed.get(identity, tenantId, randomUUID());
  await governed.cancel(identity, tenantId, randomUUID(), { reason: 'REQUEST_STOPPED' });
  assert.equal(allowed.receipts.count(), 1);
});

test('no agent execution path bypasses the single entry', () => {
  const routesDir = join(root, 'src/pages/app/api/agents');
  const routes = readdirSync(routesDir, { recursive: true }).filter(path => String(path).endsWith('.ts'));
  assert.ok(routes.length >= 6, 'agent routes must be discovered');
  for (const path of routes) {
    const source = readFileSync(join(routesDir, String(path)), 'utf8');
    assert.match(source, /server\/agents\/instance\.mjs/, `${path} must use the shared governed instance`);
    assert.doesNotMatch(source, /server\/agents\/runtime\.mjs/, `${path} must not import the raw runtime`);
  }

  const instance = read('src/server/agents/instance.mjs');
  assert.match(instance, /createGovernedRuntime\(\{ runtime: createAgentRuntime/, 'the exported runtime must be governed');
  assert.match(instance, /entry: agentEntry/, 'the governed runtime must receive the single entry');

  const facade = read('src/server/agents/execution.mjs');
  assert.match(facade, /entry\.authorize\(/, 'the facade must call the entry');
  for (const method of GOVERNED_METHODS) {
    assert.match(facade, new RegExp(`async ${method}\\(`), `${method} must be guarded`);
  }

  const humanGate = read('src/server/human-gate/service.mjs');
  assert.match(humanGate, /createGovernedRuntime\(\{ entry:agentEntry, runtime:createAgentRuntime/, 'resume execution must be governed');

  for (const agent of ['src/server/agents/firewall-agent.mjs', 'src/server/agents/secure-chat-agent.mjs', 'src/server/agents/orchestrator.mjs']) {
    assert.doesNotMatch(read(agent), /\bcreateAgentRuntime\b/, `${agent} must receive the governed runtime, not create one`);
  }
  for (const agent of ['src/server/agents/firewall-agent.mjs', 'src/server/agents/secure-chat-agent.mjs']) {
    assert.doesNotMatch(read(agent), /from '\.\/runtime\.mjs'/, `${agent} must not import the raw runtime`);
  }
});
