// T16 — Secure Chat completion contract. These tests prove the envelope checks
// that stand between a provider reply and any disclosure or quota settlement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSecureChatAgent } from '../src/server/agents/secure-chat-agent.mjs';
import { providerMode } from '../src/server/secure-chat/adapter.mjs';
import { localModel, localStructured, localTrialStructured } from '../src/server/secure-chat/ollama.mjs';
import { z } from 'zod';
import { completionEvidence, validateCompletion } from '../src/server/secure-chat/service.mjs';
import { syntheticChatModel } from './helpers/secure-chat-model.mjs';

const usage = { inputTokens: 10, outputTokens: 5, totalTokens: 15 };

test('a well-formed completion is accepted and returns bounded usage only', () => {
  const model = syntheticChatModel();
  const checked = validateCompletion(model, {
    type: 'text', reply: 'synthetic reply', usage,
    receipt: { provider: 'groq', requestedModel: model.id, servedModel: model.providerModel, totalTokens: 15 },
  });
  assert.deepEqual(checked, usage);
  assert.equal(Object.isFrozen(checked), true);
});

test('malformed replies and inconsistent usage close as INVALID_PROVIDER_REPLY', () => {
  const model = syntheticChatModel();
  const base = { type: 'text', reply: 'synthetic reply', usage };
  for (const bad of [
    null,
    { ...base, reply: '' },
    { ...base, reply: 'x'.repeat(16001) },
    { ...base, type: 'tool_calls' },
    { ...base, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 16 } },
    { ...base, usage: { inputTokens: -1, outputTokens: 5, totalTokens: 4 } },
    { ...base, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 4000 } },
    { ...base, usage: { inputTokens: 10, outputTokens: model.maxOutputTokens + 1, totalTokens: 10 + model.maxOutputTokens + 1 } },
    { ...base, receipt: { provider: 'groq', requestedModel: 'another-model' } },
    { ...base, receipt: { provider: 'groq', requestedModel: model.id, totalTokens: 14 } },
    { ...base, receipt: { provider: 'groq', requestedModel: model.id, servedModel: 'another-served-model' } },
  ]) assert.throws(() => validateCompletion(model, bad), { code: 'INVALID_PROVIDER_REPLY' });
});

test('completion evidence names mode, model, tokens and correlation without content', () => {
  const evidence = completionEvidence(localModel, 'request-1', {
    receipt: { provider: 'ollama', protocol: 'CHAT_COMPLETIONS_V1', requestedModel: localModel.id, servedModel: 'qwen3.5:4b' },
  }, usage);
  assert.deepEqual(evidence, {
    mode: 'SYNTHETIC_LOCAL', provider: 'ollama', requestedModel: 'qwen3.5:4b', servedModel: 'qwen3.5:4b',
    protocol: 'CHAT_COMPLETIONS_V1', inputTokens: 10, outputTokens: 5, totalTokens: 15,
    correlationId: 'request-1', outputValidated: true, streamed: false,
  });
  assert.equal(Object.isFrozen(evidence), true);
  assert.doesNotMatch(JSON.stringify(evidence), /synthetic reply|request-1.*content/);
  assert.equal(providerMode(localModel), 'SYNTHETIC_LOCAL');
  assert.equal(providerMode(syntheticChatModel()), 'LIVE_APPROVED');
});

test('text-only agent attests the contract envelope and keeps its correlation', async () => {
  const requestId = randomUUID();
  const agent = createSecureChatAgent({
    runtime: { authorizeStandaloneProvider: async () => {}, start: async () => { throw new Error('runtime must not start for text-only'); } },
    textRequest: async () => ({ type: 'text', reply: 'synthetic reply', usage }),
  });
  const result = await agent({
    tenantId: randomUUID(), requestId, model: { approval: {} },
    signal: new AbortController().signal, recheck: async () => true, gateOutput: async () => {},
  });
  assert.equal(result.reply, 'synthetic reply');
  assert.deepEqual(result.executionReceipt, {
    agent: 'secure-chat-agent', correlationId: requestId, mode: 'LIVE_APPROVED',
    contract: 'VALIDATED', runId: null, tool: null, toolReference: null,
  });
});

test('text-only agent refuses a malformed provider envelope and a tool-shaped reply', async () => {
  for (const reply of [null, {}, { reply: '' }, { type: 'tool_calls', reply: 'synthetic' }]) {
    const agent = createSecureChatAgent({ runtime: { authorizeStandaloneProvider: async () => {} }, textRequest: async () => reply });
    await assert.rejects(agent({
      tenantId: randomUUID(), requestId: randomUUID(), model: { approval: {} },
      signal: new AbortController().signal, recheck: async () => true, gateOutput: async () => {},
    }), { code: 'INVALID_PROVIDER_REPLY' });
  }
});

test('an aborted request never yields a completion receipt', async () => {
  const controller = new AbortController();
  let attempts = 0;
  const agent = createSecureChatAgent({
    runtime: { authorizeStandaloneProvider: async () => {} },
    textRequest: async (_model, _messages, signal) => new Promise((_, reject) => {
      attempts++;
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
    }),
  });
  const running = agent({
    tenantId: randomUUID(), requestId: randomUUID(), model: { approval: {} },
    signal: controller.signal, recheck: async () => true, gateOutput: async () => {},
  });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(running, error => error.name === 'AbortError');
  assert.equal(attempts, 1);
});

test('unknown or over-wide tool proposals are rejected before any tool step or output gate', async () => {
  for (const call of [
    { name: 'exec-shell', arguments: { scope: 'metadata' } },
    { name: 'policy-check', arguments: { scope: 'metadata', extra: true } },
  ]) {
    const tenantId = randomUUID();
    const steps = [];
    let gated = 0, cancelled = 0;
    const agent = createSecureChatAgent({
      runtime: {
        start: async () => ({ run_id: randomUUID(), status: 'RUNNING' }),
        step: async (_identity, _tenant, _run, step) => {
          steps.push(step.kind);
          return { status: 'RUNNING' };
        },
        cancel: async () => { cancelled++; },
      },
      request: async () => ({ type: 'tool_calls', calls: [call], usage }),
    });
    await assert.rejects(agent({
      tenantId, requestId: randomUUID(), model: { approval: { secureChatToolEvidence: 'synthetic-fixture' } },
      signal: new AbortController().signal, recheck: async () => true, gateOutput: async () => { gated++; },
    }), { code: 'INVALID_TOOL_CONTRACT' });
    assert.deepEqual(steps, ['PLAN']);
    assert.equal(gated, 0);
    assert.equal(cancelled, 1);
  }
});

test('trial and shared structured paths deny unapproved private and loopback processing', async t => {
  const settings = {
    NODE_ENV: 'test', AIGAS_SC_PROVIDER: 'ollama', OLLAMA_MODEL: localModel.id,
    OLLAMA_BASE_URL: 'https://ollama.internal/v1', AIGAS_EGRESS_ALLOW: 'https://ollama.internal',
  };
  const previous = new Map(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected provider call'); });
  try {
    const signal = new AbortController().signal;
    const schema = z.object({ reply: z.string() });
    const messages = [{ role: 'user', content: 'رسالة اختبار اصطناعية.' }];
    await assert.rejects(localTrialStructured(localModel, messages, signal, schema),
      { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1';
    await assert.rejects(localTrialStructured(localModel, messages, signal, schema),
      { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
    await assert.rejects(localStructured(localModel, messages, signal, schema),
      { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
    assert.equal(network.mock.callCount(), 0);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
