// LIVE governed-inference acceptance for the five products.
//
// This is the real code path: the Synthetic Scenario Registry renders the prompt,
// the local-synthetic processing policy authorises it, the Ollama transport enforces
// deadlines/circuit/concurrency, and the adapter validates the structured reply.
// Nothing here is mocked: a failure means the product's governed inference is broken.
//
// Opt-in because it needs a running model:
//   AIGAS_TEST_OLLAMA=1 node --test tests/local-intelligence-live.test.mjs
// Skipped otherwise so the default suite stays hermetic.

import test from 'node:test';
import assert from 'node:assert/strict';

const ENDPOINT = 'http://127.0.0.1:11434/v1';
const enabled = process.env.AIGAS_TEST_OLLAMA === '1';

async function reachable() {
  try {
    const response = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

const cases = [
  { product: 'firewall', operation: 'trial-explanation', scenarioId: 'firewall-explanation-v1', parameters: { action: 'REDACT' }, keys: ['explanation', 'recommendation'] },
  { product: 'risk-engine', operation: 'trial-explanation', scenarioId: 'risk-explanation-v1', parameters: { likelihood: 2, impact: 3, inherent_level: 'HIGH', residual_level: 'MEDIUM' }, keys: ['explanation', 'controls', 'treatment'] },
  { product: 'human-gate', operation: 'trial-advisory', scenarioId: 'human-gate-advisory-v1', parameters: { risk_level: 'HIGH', score: 9, residual_level: 'MEDIUM', seeded: false }, keys: ['recommendation', 'considerations'] },
  { product: 'ledger', operation: 'trial-explanation', scenarioId: 'ledger-explanation-v1', parameters: { category: 'ledger' }, keys: ['explanation'] },
  { product: 'secure-chat', operation: 'trial-completion', scenarioId: 'secure-chat-topics-v1', parameters: { topic: 'governance', detail: 'brief' }, keys: ['reply'] },
];

if (!enabled || !(await reachable())) {
  test('live governed inference (skipped: needs AIGAS_TEST_OLLAMA=1 and a running Ollama)', t => t.skip('model not enabled/reachable'));
} else {
  // The processing policy is an allowlist over exact environment values. Set them
  // here so the test proves that contract instead of inheriting a shell state.
  process.env.NODE_ENV = 'test';
  process.env.AIGAS_SC_PROVIDER = 'ollama';
  process.env.OLLAMA_MODEL = 'qwen3.5:4b';
  process.env.OLLAMA_BASE_URL = ENDPOINT;
  delete process.env.AIGAS_LOCAL_SYNTHETIC_REVOKED;

  const { runLocalAdvisory } = await import('../src/server/ai/local-intelligence.mjs');
  const { localModel } = await import('../src/server/secure-chat/ollama.mjs');
  const { buildSyntheticRequest } = await import('../src/server/governance/synthetic-scenarios.mjs');

  for (const { product, operation, scenarioId, parameters, keys } of cases) {
    test(`${product}: governed ${operation} returns a validated structured receipt`, async () => {
      const request = buildSyntheticRequest({ product, operation, scenarioId, parameters });
      const startedAt = Date.now();
      const result = await runLocalAdvisory({
        tenantId: '11111111-1111-4111-8111-111111111111',
        product,
        operation,
        model: localModel,
        messages: request.messages,
        signal: new AbortController().signal,
        scenario: { id: request.scenarioId, parameters: request.parameters },
        validate: value => value,
      });
      const elapsed = Date.now() - startedAt;

      for (const key of keys) {
        assert.equal(typeof result.value[key], 'string', `${product}: ${key} must be a string`);
        assert.ok(result.value[key].trim().length > 0, `${product}: ${key} must not be empty`);
      }
      // A receipt that does not name the served model, or that claims an effect, is
      // not acceptable evidence of governed inference.
      assert.equal(result.receipt.servedModel, 'qwen3.5:4b');
      assert.equal(result.receipt.validation, 'PASSED');
      assert.equal(result.receipt.decisionEffect, 'NONE');
      assert.equal(result.receipt.synthetic?.dataClass, 'LOCAL_SYNTHETIC_INFERENCE');
      assert.equal(result.receipt.synthetic?.registryVersion, 'synthetic-registry-v1');
      assert.equal(result.receipt.synthetic?.scenarioId, scenarioId);
      assert.ok(result.receipt.outputTokens > 0, 'output tokens must be recorded');
      assert.ok(result.receipt.outputTokens <= localModel.maxOutputTokens, 'output must stay inside the approved budget');
      assert.ok(elapsed < localModel.timeoutMs, `elapsed ${elapsed}ms must stay inside the deadline`);
      console.log(`  ${product}: ${result.receipt.outputTokens} tokens in ${result.receipt.latencyMs}ms`);
    });
  }

  test('an unregistered scenario is refused before any provider call', async () => {
    const { assertLocalSyntheticProcessing } = await import('../src/server/governance/local-synthetic-policy.mjs');
    assert.throws(() => assertLocalSyntheticProcessing({
      product: 'firewall', operation: 'trial-explanation', model: localModel,
      messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'free text' }],
      scenario: { id: 'firewall-explanation-v1', parameters: { action: 'REDACT' } },
    }), error => error?.status === 403 || /PROCESSING_ENVELOPE_NOT_APPROVED|غير مصرح/.test(String(error?.message)));
  });
}
