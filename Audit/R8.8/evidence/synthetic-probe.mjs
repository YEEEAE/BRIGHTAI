import { randomUUID } from 'node:crypto';
import { localIntelligenceOperations, runLocalAdvisory } from '../../../src/server/ai/local-intelligence.mjs';
import { localModel, localStructured } from '../../../src/server/secure-chat/ollama.mjs';
import { allowSyntheticProcessing } from '../../../tests/helpers/synthetic-processing.mjs';

// Standalone owner-authorized runtime probe. It accepts no prompts or tenant data.
Object.assign(process.env, {
  NODE_ENV: 'test',
  AIGAS_SC_PROVIDER: 'ollama',
  OLLAMA_MODEL: 'qwen3.5:4b',
  OLLAMA_BASE_URL: 'http://127.0.0.1:11434/v1',
  OLLAMA_MAX_CONCURRENCY: '1',
  OLLAMA_MAX_OUTPUT_TOKENS: '96',
  OLLAMA_TIMEOUT_MS: '90000',
});
delete process.env.AIGAS_SC_OLLAMA_STRUCTURED;
const samples = {
  'secure-chat/trial-completion': { reply: 'Alpha' },
  'firewall/trial-explanation': { explanation: 'Rule matched', recommendation: 'Review policy' },
  'risk-engine/trial-explanation': { explanation: 'Low risk', controls: 'Access review', treatment: 'Monitor' },
  'human-gate/trial-advisory': { recommendation: 'Review manually', considerations: 'Check scope' },
  'ledger/trial-explanation': { explanation: 'Records audit metadata' },
};
for (const [key, example] of Object.entries(samples)) {
  const [product, operation] = key.split('/');
  const { schema, promptVersion } = localIntelligenceOperations[key];
  const correlationId = randomUUID();
  const messages = [{role: 'user', content: 'Copy this fixture as compact JSON: ' + JSON.stringify(example)}];
  const signal = AbortSignal.timeout(91000);
  const started = Date.now();
  try {
    const result = product === 'secure-chat'
      ? await runLocalAdvisory({product, operation, tenantId: randomUUID(), model: localModel, messages, signal, validate: value => value})
      : await localStructured(localModel, messages, signal, schema, undefined, allowSyntheticProcessing);
    const { receipt } = result;
    if (receipt.servedModel !== localModel.id || !schema.safeParse(result.value).success) throw Error('Invalid inference');
    console.log(JSON.stringify({ product, operation, correlationId, promptVersion, probePrompt: 'synthetic-runtime-v1',
      inferenceId: receipt.inferenceId ?? null, model: receipt.requestedModel, servedModel: receipt.servedModel,
      provider: receipt.provider, latencyMs: receipt.latencyMs, outputValidation: 'PASSED',
      decisionEffect: 'NONE', status: 'PASS', evidenceHash: null,
      surface: product === 'secure-chat' ? 'GATEWAY' : 'TRANSPORT' }));
  } catch (error) {
    console.log(JSON.stringify({ product, operation, correlationId, promptVersion, status: 'FAIL',
      latencyMs: Date.now() - started, code: error.code ?? error.name }));
  }
}
