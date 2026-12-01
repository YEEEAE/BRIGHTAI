// T16 — opt-in evidence that a real local provider completion (loopback Ollama)
// reaches the completion contract with synthetic text only. It is skipped unless
// AIGAS_T16_LIVE_SYNTHETIC=1 so the default suite never depends on a local model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { complete } from '../src/server/secure-chat/adapter.mjs';
import { localModel } from '../src/server/secure-chat/ollama.mjs';
import { completionEvidence, validateCompletion } from '../src/server/secure-chat/service.mjs';
import { allowSyntheticProcessing } from './helpers/synthetic-processing.mjs';

test('real local synthetic completion carries model, tokens and correlation', async t => {
  if (process.env.AIGAS_T16_LIVE_SYNTHETIC !== '1') return t.skip('set AIGAS_T16_LIVE_SYNTHETIC=1 with a loopback Ollama model');
  const keys = ['NODE_ENV', 'AIGAS_SC_PROVIDER', 'OLLAMA_MODEL', 'OLLAMA_BASE_URL', 'OLLAMA_MAX_CONCURRENCY',
    'OLLAMA_MAX_OUTPUT_TOKENS', 'OLLAMA_TIMEOUT_MS'];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, {
      NODE_ENV: 'test', AIGAS_SC_PROVIDER: 'ollama', OLLAMA_MODEL: localModel.id,
      OLLAMA_BASE_URL: 'http://127.0.0.1:11434/v1', OLLAMA_MAX_CONCURRENCY: '1',
      OLLAMA_MAX_OUTPUT_TOKENS: '64', OLLAMA_TIMEOUT_MS: '60000',
    });
    const signal = AbortSignal.timeout(60000);
    const result = await complete(localModel, [{ role: 'user', content: 'Reply with the single word SYNTHETIC-OK.' }], signal, allowSyntheticProcessing);
    const usage = validateCompletion(localModel, result);
    const requestId = randomUUID();
    const evidence = completionEvidence(localModel, requestId, result, usage);
    assert.ok(usage.totalTokens > 0);
    assert.ok(usage.inputTokens + usage.outputTokens === usage.totalTokens);
    assert.equal(evidence.mode, 'SYNTHETIC_LOCAL');
    assert.equal(evidence.provider, 'ollama');
    assert.equal(evidence.requestedModel, localModel.id);
    assert.equal(evidence.correlationId, requestId);
    assert.equal(evidence.outputValidated, true);
    assert.equal(evidence.streamed, false);
    console.log(JSON.stringify({
      result: 'LOCAL_REAL_SYNTHETIC_COMPLETION', modelId: evidence.requestedModel, servedModel: evidence.servedModel,
      inputTokens: evidence.inputTokens, outputTokens: evidence.outputTokens, totalTokens: evidence.totalTokens,
      correlationId: evidence.correlationId, transport: 'loopback', evidence: 'T16-E71-07/E71-03',
    }));
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
