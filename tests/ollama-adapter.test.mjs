import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { complete as completeProvider, completeWithTools as completeWithToolsProvider, providerState } from '../src/server/secure-chat/adapter.mjs';
import { localModel } from '../src/server/secure-chat/ollama.mjs';
import { allowSyntheticProcessing } from './helpers/synthetic-processing.mjs';

// Transport tests exercise payload framing, so they inject a synthetic
// processing decision. Production callers never do; the real envelope gate is
// closed and is asserted separately in provider-processing-gate.test.mjs.
const complete = (model, messages, signal) => completeProvider(model, messages, signal, allowSyntheticProcessing);
const completeWithTools = (model, messages, signal, tools, policy) =>
  completeWithToolsProvider(model, messages, signal, tools, policy, allowSyntheticProcessing);

const messages = [{ role: 'user', content: 'Synthetic check' }];
const signal = new AbortController().signal;

test('local Ollama fails closed and releases its concurrency slot', async t => {
  const settings = {
    NODE_ENV: 'test',
    AIGAS_SC_PROVIDER: 'ollama',
    OLLAMA_MODEL: localModel.id,
    OLLAMA_BASE_URL: 'http://127.0.0.1:11434/v1',
    OLLAMA_MAX_CONCURRENCY: '1',
    OLLAMA_MAX_OUTPUT_TOKENS: '16',
  };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  let resolveResponse;
  const pending = new Promise(resolve => { resolveResponse = resolve; });
  const upstream = t.mock.method(globalThis, 'fetch', () => pending);
  const tools = [{ name: 'policy-check', description: 'Synthetic check', schema: z.strictObject({ result: z.enum(['ok']) }) }];
  await assert.rejects(completeWithTools(localModel, messages, signal, tools, { pre: () => false }), {
    code: 'POLICY_DENIED',
  });
  assert.equal(upstream.mock.callCount(), 0);

  const first = complete(localModel, messages, signal);
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_BUSY' });
  assert.equal(upstream.mock.callCount(), 1);
  const [url, options] = upstream.mock.calls[0].arguments;
  assert.equal(url, settings.OLLAMA_BASE_URL + '/chat/completions');
  assert.equal(JSON.parse(options.body).max_tokens, 16);
  assert.equal(JSON.parse(options.body).reasoning_effort, 'none');
  assert.equal(options.redirect, 'error');
  resolveResponse(Response.json(null));
  await assert.rejects(first, { code: 'INVALID_PROVIDER_REPLY' });

  upstream.mock.mockImplementation(() => Response.json({
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: 'ok', reasoning: 'private' } }],
    usage: { prompt_tokens: 8, completion_tokens: 2, total_tokens: 10 },
  }));
  const completed = await complete(localModel, messages, signal);
  assert.equal(completed.type, 'text');
  assert.equal(completed.reply, 'ok');
  assert.deepEqual(completed.usage, { inputTokens: 8, outputTokens: 2, totalTokens: 10 });
  assert.equal(completed.receipt.provider, 'ollama');
  assert.equal(completed.receipt.requestedModel, localModel.id);

  process.env.OLLAMA_MAX_OUTPUT_TOKENS = 'invalid';
  assert.equal(providerState(localModel), 'PROVIDER_NOT_CONFIGURED');
  await assert.rejects(complete(localModel, messages, signal), { code: 'PROVIDER_NOT_CONFIGURED' });
  process.env.NODE_ENV = 'production';
  await assert.rejects(complete(localModel, messages, signal), { code: 'NO_APPROVED_MODEL' });
  assert.equal(upstream.mock.callCount(), 2);
});
