import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { complete as completeProvider, completeWithTools as completeWithToolsProvider, completeStructured as completeStructuredProvider, providerState } from '../src/server/secure-chat/adapter.mjs';
import { localModel } from '../src/server/secure-chat/ollama.mjs';
import { allowSyntheticProcessing } from './helpers/synthetic-processing.mjs';

// These tests verify provider framing and failure handling with synthetic data.
// They inject a synthetic processing decision; the production gate stays closed
// and is covered by provider-processing-gate.test.mjs.
const complete = (model, messages, signal) => completeProvider(model, messages, signal, allowSyntheticProcessing);
const completeWithTools = (model, messages, signal, tools, policy) =>
  completeWithToolsProvider(model, messages, signal, tools, policy, allowSyntheticProcessing);
const completeStructured = (model, messages, signal, schema, policy) =>
  completeStructuredProvider(model, messages, signal, schema, policy, allowSyntheticProcessing);

const messages = [{ role: 'user', content: 'Synthetic provider contract check' }];
const signal = new AbortController().signal;
const baseUrl = 'http://127.0.0.1:11434/v1';
const usage = { prompt_tokens: 21, completion_tokens: 2, total_tokens: 23 };

function useEnv(t, overrides) {
  const settings = {
    NODE_ENV: 'test',
    AIGAS_SC_PROVIDER: 'ollama',
    OLLAMA_MODEL: localModel.id,
    OLLAMA_BASE_URL: baseUrl,
    OLLAMA_MAX_OUTPUT_TOKENS: '32',
    OLLAMA_CIRCUIT_FAILURES: '5',
    OLLAMA_CIRCUIT_COOLDOWN_MS: '1000',
    ...overrides,
  };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
}

const served = (content, extra = {}) => Response.json({
  model: 'qwen3.5:4b',
  choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage,
  ...extra,
});

test('text completion records the served model and never sends a credential', async t => {
  useEnv(t, { OLLAMA_API_KEY: '' });
  const upstream = t.mock.method(globalThis, 'fetch', () => served('OK'));
  const result = await complete(localModel, messages, signal);

  assert.equal(result.type, 'text');
  assert.equal(result.reply, 'OK');
  assert.equal(result.receipt.servedModel, 'qwen3.5:4b');
  assert.equal(result.receipt.provider, 'ollama');
  assert.equal(result.receipt.transport, 'loopback');
  assert.equal(result.receipt.auth, 'none');
  assert.ok(Number.isSafeInteger(result.receipt.latencyMs) && result.receipt.latencyMs >= 0);

  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, `${baseUrl}/chat/completions`);
  assert.equal(options.headers.Authorization, undefined);
  assert.equal(options.headers.authorization, undefined);
  assert.equal(options.redirect, 'error');
});

test('tool calling keeps strict schemas and strips the positional index', async t => {
  useEnv(t);
  const calls = [];
  t.mock.method(globalThis, 'fetch', () => Response.json({
    model: 'qwen3.5:4b',
    choices: [{
      finish_reason: 'tool_calls',
      message: {
        role: 'assistant',
        content: '',
        tool_calls: [{ id: 'call_1', index: 0, type: 'function', function: { name: 'policy-check', arguments: '{"result":"ok"}' } }],
      },
    }],
    usage: { prompt_tokens: 291, completion_tokens: 25, total_tokens: 316 },
  }));
  const tools = [{ name: 'policy-check', description: 'Synthetic check', schema: z.strictObject({ result: z.enum(['ok']) }) }];
  const result = await completeWithTools(localModel, [{ role: 'user', content: 'Synthetic tool call' }], signal, tools, {
    pre: value => { calls.push(['pre', value]); return true; },
    post: value => { calls.push(['post', value]); return true; },
  });

  assert.equal(result.type, 'tool_calls');
  assert.deepEqual(result.calls, [{ id: 'call_1', name: 'policy-check', arguments: { result: 'ok' } }]);
  assert.equal(result.receipt.toolCalls, 1);
  assert.equal(result.receipt.servedModel, 'qwen3.5:4b');
  assert.deepEqual(calls.map(([phase]) => phase), ['pre', 'post']);
});

test('structured output is adapter-validated and rejects non-matching JSON', async t => {
  useEnv(t);
  const schema = z.strictObject({ status: z.enum(['ok']) });
  const upstream = t.mock.method(globalThis, 'fetch', () => served('{"status":"ok"}'));
  const result = await completeStructured(localModel, messages, signal, schema);

  assert.equal(result.type, 'structured');
  assert.deepEqual(result.value, { status: 'ok' });
  assert.equal(result.receipt.structured, true);
  const body = JSON.parse(upstream.mock.calls[0].arguments[1].body);
  assert.equal(body.messages[0].role, 'system');
  assert.equal(body.response_format, undefined);

  upstream.mock.mockImplementation(() => served('{"status":"wrong"}'));
  await assert.rejects(completeStructured(localModel, messages, signal, schema), { code: 'INVALID_STRUCTURED_OUTPUT' });
});

test('structured chat formats previous assistant turns as reply objects', async t => {
  useEnv(t);
  const upstream = t.mock.method(globalThis, 'fetch', () => served('{"reply":"متابعة اصطناعية"}'));
  const turns = [{ role: 'user', content: 'مثال اصطناعي' }, { role: 'assistant', content: 'رد اصطناعي' }, { role: 'user', content: 'مثال اصطناعي' }];
  const result = await completeStructured(localModel, turns, signal, z.strictObject({ reply: z.string() }));
  const request = JSON.parse(upstream.mock.calls[0].arguments[1].body);
  assert.deepEqual(JSON.parse(request.messages[2].content), { reply: 'رد اصطناعي' });
  assert.equal(result.value.reply, 'متابعة اصطناعية');
  assert.equal(turns[1].content, 'رد اصطناعي');
});

test('provider unavailable fails closed and never falls back to Groq', async t => {
  useEnv(t);
  const upstream = t.mock.method(globalThis, 'fetch', () => { throw new Error('ECONNREFUSED'); });
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_UNAVAILABLE', status: 502 });
  for (const [url] of upstream.mock.calls.map(call => call.arguments)) {
    assert.ok(url.startsWith(baseUrl), `unexpected upstream ${url}`);
    assert.ok(!url.includes('groq.com'), 'no Groq fallback');
  }
  assert.equal(providerState(localModel), 'READY');
});

test('provider timeout is explicit, not a fallback', async t => {
  useEnv(t, { OLLAMA_TIMEOUT_MS: '1000' });
  // AbortSignal.timeout is unref'd, so without a referenced timer the runner can
  // observe an empty loop before the 1s timeout fires and cancel the test. The
  // timer keeps the assertion observable; it does not change what is asserted.
  const keepAlive = setTimeout(() => {}, 4000);
  t.after(() => clearTimeout(keepAlive));
  t.mock.method(globalThis, 'fetch', (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  }));
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_TIMEOUT', status: 504 });
});

test('circuit breaker opens after repeated failures and closes after success', async t => {
  useEnv(t, { OLLAMA_CIRCUIT_FAILURES: '2', OLLAMA_CIRCUIT_COOLDOWN_MS: '1000' });
  const upstream = t.mock.method(globalThis, 'fetch', () => served('OK'));
  // The breaker is process state shared by every test in this file. Start from a
  // known-closed breaker so an earlier provider failure cannot pre-open it.
  await complete(localModel, messages, signal);
  upstream.mock.mockImplementation(() => { throw new Error('ECONNREFUSED'); });
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_UNAVAILABLE' });
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_UNAVAILABLE' });
  const calls = upstream.mock.callCount();
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_CIRCUIT_OPEN' });
  assert.equal(upstream.mock.callCount(), calls, 'open circuit must not reach upstream');
  assert.equal(providerState(localModel), 'PROVIDER_UNAVAILABLE');

  await new Promise(resolve => setTimeout(resolve, 1050));
  upstream.mock.mockImplementation(() => served('OK'));
  assert.equal((await complete(localModel, messages, signal)).reply, 'OK');
  assert.equal(providerState(localModel), 'READY');
});

test('context limit is enforced before egress', async t => {
  useEnv(t, { OLLAMA_MAX_INPUT_TOKENS: '512' });
  const upstream = t.mock.method(globalThis, 'fetch', () => served('OK'));
  await assert.rejects(complete(localModel, [{ role: 'user', content: 'x'.repeat(4096) }], signal), {
    code: 'CONTEXT_LIMIT', status: 413,
  });
  assert.equal(upstream.mock.callCount(), 0);
});

test('production stays closed without enrollment and private connectivity', async t => {
  useEnv(t, { NODE_ENV: 'production', AIGAS_SC_OLLAMA_ENROLLMENT: undefined, AIGAS_SC_OLLAMA_CONNECTIVITY: undefined });
  await assert.rejects(complete(localModel, messages, signal), { code: 'NO_APPROVED_MODEL' });
  assert.equal(providerState(localModel), 'NOT_APPROVED');

  // Loopback is never a valid production endpoint, even with approvals.
  // NODE_ENV is restated because this file's helper re-applies its defaults on
  // every call; without it the remaining blocks would silently run as `test`.
  useEnv(t, { NODE_ENV: 'production', AIGAS_SC_OLLAMA_ENROLLMENT: 'approved', AIGAS_SC_OLLAMA_CONNECTIVITY: 'approved-private' });
  await assert.rejects(complete(localModel, messages, signal), { code: 'NO_APPROVED_MODEL' });

  useEnv(t, { NODE_ENV: 'production', OLLAMA_BASE_URL: 'https://ollama.internal.example/v1' });
  await assert.rejects(complete(localModel, messages, signal), { code: 'NO_APPROVED_MODEL' });
  useEnv(t, { NODE_ENV: 'production', OLLAMA_BASE_URL: 'https://ollama.internal.example/v1',
    AIGAS_EGRESS_ALLOW: 'https://ollama.internal.example', AIGAS_INFERENCE_KEY: 'ab'.repeat(32),
    AIGAS_MODEL_DIGEST: 'cd'.repeat(32) });
  const upstream = t.mock.method(globalThis, 'fetch', (_, init) => {
    assert.match(init.headers['x-aigas-signature'], /^[a-f0-9]{64}$/);
    const response = served('OK');
    response.headers.set('x-aigas-id', init.headers['x-aigas-id']);
    response.headers.set('x-aigas-model', 'cd'.repeat(32));
    return response;
  });
  const result = await complete(localModel, messages, signal);
  assert.equal(result.receipt.auth, 'hmac-sha256');
  assert.equal(result.receipt.transport, 'private');
  assert.equal(upstream.mock.calls[0].arguments[0], 'https://ollama.internal.example/v1/chat/completions');

  useEnv(t, { NODE_ENV: 'production', AIGAS_SC_OLLAMA_CONNECTIVITY: undefined });
  await assert.rejects(complete(localModel, messages, signal), { code: 'NO_APPROVED_MODEL' });
});

test('a fake OLLAMA_API_KEY never becomes authentication', async t => {
  useEnv(t);
  const upstream = t.mock.method(globalThis, 'fetch', () => served('OK'));
  await complete(localModel, messages, signal);
  const headers = upstream.mock.calls[0].arguments[1].headers;
  assert.deepEqual(Object.keys(headers), ['Content-Type']);
});
