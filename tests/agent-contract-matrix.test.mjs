// P22 contract matrix: every agent's declared tool must accept a schema-valid
// call, return a schema-valid result, stop on cancellation and execute nothing
// when policy denies. All handlers here are local stubs; no provider is called.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { CAPABILITIES, manifestFor, toolFor } from '../src/server/agents/contracts.mjs';
import { createToolExecutor } from '../src/server/agents/tool-executor.mjs';
import { KernelError } from '../src/server/kernel/core.mjs';

const identity = Object.freeze({ userId: randomUUID() });
const tenantId = randomUUID();
const allow = async () => ({ decision: 'ALLOW', reason: 'POLICY_ALLOW', obligations: [] });
const deny = async () => ({ decision: 'BLOCK', reason: 'POLICY_BLOCKED', obligations: [] });

// One representative tool per agent (all are server-owned registry entries).
const REPRESENTATIVE = Object.freeze({
  'firewall-agent': 'firewall-evaluate',
  'ledger-agent': 'ledger-verify',
  'human-gate-agent': 'human-gate-status',
  'risk-engine-agent': 'risk-assist',
  'secure-chat-agent': 'policy-check',
});

function messageFor(name) {
  const definition = toolFor(name);
  return Object.freeze({
    tool: name, action: definition.actions[0], resource: definition.resources[0],
    capability: definition.capability, version: Number(definition.version), arguments: {},
  });
}

function execute(executor, agentKey, message, extra = {}) {
  return executor.execute({ tx: {}, identity, tenantId, agentKey, toolId: randomUUID(), message, ...extra });
}

for (const { agent_key, tools } of CAPABILITIES) {
  test(`${agent_key}: schema, tool call, result, cancellation and deny`, async () => {
    const name = REPRESENTATIVE[agent_key];
    assert.ok(tools.includes(name), `${agent_key} must declare ${name}`);
    const manifest = manifestFor(agent_key);
    assert.ok(manifest.tools.every(tool => toolFor(tool)), 'manifest tools must exist in the registry');

    let calls = 0;
    const handler = async () => { calls++; return { outcome: 'ALLOW', summary: 'ok', data: { synthetic: true } }; };
    const executor = createToolExecutor({ tools: { [name]: handler }, evaluatePolicy: allow });

    // A schema-valid call reaches the handler and produces a contract-valid result.
    const result = await execute(executor, agent_key, messageFor(name));
    assert.equal(result.tool, name);
    assert.equal(result.status, 'EXECUTED');
    assert.equal(result.outcome, 'ALLOW');
    assert.equal(executor.schemas.result.safeParse(result).success, true);
    assert.equal(calls, 1);

    // A message outside the declared capability/action schema never reaches the handler.
    const wrongCapability = await execute(executor, agent_key, { ...messageFor(name), capability: 'kernel.policy.other' });
    assert.equal(wrongCapability.status, 'DENIED');
    assert.equal(wrongCapability.reason, 'TOOL_NOT_ALLOWED');
    assert.equal(calls, 1);

    // Structurally invalid messages are rejected before any policy or handler call.
    await assert.rejects(execute(executor, agent_key, { ...messageFor(name), extra: true }),
      { code: 'INVALID_TOOL_MESSAGE' });
    assert.equal(calls, 1);

    // Policy denial is a no-execution path: this is the local proxy for "no egress".
    const blocked = createToolExecutor({ tools: { [name]: handler }, evaluatePolicy: deny });
    const deniedResult = await execute(blocked, agent_key, messageFor(name));
    assert.equal(deniedResult.status, 'DENIED');
    assert.equal(deniedResult.reason, 'POLICY_BLOCKED');
    assert.equal(calls, 1);

    // Cancellation is re-read before the handler; a cancelled run never executes it.
    const cancelled = await execute(executor, agent_key, messageFor(name), {
      isActive: async () => { throw new KernelError(409, 'RUN_CANCELLED', 'cancelled'); },
    });
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(cancelled.outcome, 'UNAVAILABLE');
    assert.equal(calls, 1);

    // A malformed handler result fails closed instead of being reported as executed.
    const malformed = createToolExecutor({
      tools: { [name]: async () => ({ outcome: 'MAYBE', summary: 'bad' }) }, evaluatePolicy: allow,
    });
    const malformedResult = await execute(malformed, agent_key, messageFor(name));
    assert.equal(malformedResult.status, 'FAILED');
    assert.equal(malformedResult.reason, 'INVALID_TOOL_RESULT');
  });
}
