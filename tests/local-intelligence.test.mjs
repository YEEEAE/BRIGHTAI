import test from 'node:test';
import assert from 'node:assert/strict';
import { localModel } from '../src/server/secure-chat/ollama.mjs';
import { localIntelligenceOperations, runLocalAdvisory } from '../src/server/ai/local-intelligence.mjs';

test('only the existing Secure Chat operation can use synthetic loopback', async () => {
  const pairs = Object.entries(localIntelligenceOperations);
  assert.deepEqual(pairs.filter(([, contract]) => contract.processingPolicy === 'SECURE_CHAT_SYNTHETIC_LOOPBACK')
    .map(([key]) => key), ['secure-chat/trial-completion']);

  for (const [key, contract] of pairs) {
    if (contract.processingPolicy !== 'PROCESSING_ENVELOPE') continue;
    const [product, operation] = key.split('/');
    await assert.rejects(runLocalAdvisory({
      product, operation, tenantId: 'test-tenant', model: localModel, messages: [],
      validate: value => value,
    }), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
  }
});

test('an unregistered product and operation pair fails before provider access', async () => {
  await assert.rejects(runLocalAdvisory({
    product: 'firewall', operation: 'trial-completion', tenantId: 'test-tenant',
    model: localModel, messages: [], validate: value => value,
  }), { code: 'LOCAL_INFERENCE_NOT_AUTHORIZED' });
});
