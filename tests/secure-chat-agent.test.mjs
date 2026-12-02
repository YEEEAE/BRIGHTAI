import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSecureChatAgent } from '../src/server/agents/secure-chat-agent.mjs';

test('standalone text cannot call the provider when governance refuses', async () => {
  let calls = 0;
  const agent = createSecureChatAgent({
    runtime: { authorizeStandaloneProvider: async () => { throw Object.assign(new Error('denied'), { status: 403 }); } },
    textRequest: async () => { calls++; return { reply: 'synthetic' }; },
  });
  await assert.rejects(agent({ identity: { userId: randomUUID() }, tenantId: randomUUID(),
    requestId: randomUUID(), model: {}, messages: [], signal: new AbortController().signal }), { status: 403 });
  assert.equal(calls, 0);
});

test('Secure Chat releases a registered tool receipt only for the current tenant', async () => {
  const tenantId = randomUUID();
  for (const owner of [tenantId, randomUUID()]) {
    const steps = [];
    const runtime = {
      start: async () => ({ run_id: randomUUID(), status: 'RUNNING' }),
      cancel: async () => {},
      step: async (_identity, _tenant, _run, step) => {
        steps.push(step.kind);
        if (step.kind === 'PLAN') return { status: 'RUNNING' };
        return step.kind === 'RESULT' ? { status: 'COMPLETED' } : {
          status: 'RUNNING', tool: { status: 'EXECUTED', result_ref: `aigas://${owner}/tool/${randomUUID()}` },
        };
      },
    };
    const agent = createSecureChatAgent({ runtime, request: async () => ({
      type: 'tool_calls', calls: [{ name: 'policy-check', arguments: { scope: 'metadata' } }], usage: {},
    }) });
    const result = agent({
      tenantId, requestId: randomUUID(), model: { approval: { secureChatToolEvidence: 'synthetic-fixture' } },
      signal: new AbortController().signal, recheck: async () => true, gateOutput: async () => {},
    });
    if (owner === tenantId) {
      assert.equal((await result).agentRun.status, 'COMPLETED');
      assert.deepEqual(steps, ['PLAN', 'TOOL', 'RESULT']);
    } else {
      await assert.rejects(result, { code: 'CHAT_TOOL_INCOMPLETE' });
      assert.deepEqual(steps, ['PLAN', 'TOOL']);
    }
  }
});

test('context receipts bind the exact turns to tenant, participant and session', async () => {
  const { contextReceipt, requireOwnedContext } = await import('../src/server/secure-chat/context.mjs');
  const scope = { tenantId: randomUUID(), userId: randomUUID(), sessionId: randomUUID() };
  const history = [{ role: 'assistant', content: 'Verified reply' }];
  const opts = { key: 'synthetic-test-key-'.repeat(3), now: Date.now() };
  const receipt = contextReceipt(scope, history, opts);
  requireOwnedContext(scope, history, receipt, opts);
  for (const field of Object.keys(scope)) {
    assert.throws(() => requireOwnedContext({ ...scope, [field]: randomUUID() }, history, receipt, opts),
      { code: 'CHAT_CONTEXT_UNVERIFIED' });
  }
  assert.throws(() => requireOwnedContext(scope, [{ ...history[0], content: 'Changed' }], receipt, opts),
    { code: 'CHAT_CONTEXT_UNVERIFIED' });
  assert.throws(() => requireOwnedContext(scope, history, receipt, { ...opts, now: opts.now + 900000 }),
    { code: 'CHAT_CONTEXT_UNVERIFIED' });
});

test('a paused plan preserves the checkpoint and makes no provider request', async () => {
  let dispatched = 0;
  let cancelled = 0;
  const agent = createSecureChatAgent({
    runtime: {
      start: async () => ({ run_id: randomUUID(), status: 'RUNNING' }),
      step: async () => ({ status: 'PAUSED' }),
      cancel: async () => { cancelled++; },
    },
    request: async () => { dispatched++; },
  });
  await assert.rejects(agent({
    requestId: randomUUID(), model: { approval: { secureChatToolEvidence: 'synthetic-fixture' } },
    signal: new AbortController().signal,
  }), { code: 'CHAT_APPROVAL_REQUIRED' });
  assert.equal(dispatched, 0);
  assert.equal(cancelled, 0);
});
