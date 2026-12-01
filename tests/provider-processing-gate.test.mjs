// Defensive test: no provider payload may be built or sent while the
// processing envelope for PROVIDER_PROMPT_PAYLOAD is unapproved.
//
// All data is synthetic. No network, database or provider is contacted.

import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { requireProviderProcessing } from '../src/server/governance/provider-gate.mjs';
import { createGroqGateway } from '../src/server/ai/groq-gateway.mjs';
import { localCompletion, localModel, localStructured } from '../src/server/secure-chat/ollama.mjs';

const signal = new AbortController().signal;
const messages = Object.freeze([{ role: 'user', content: 'synthetic only' }]);
const refusal = error =>
  error?.code === 'PROCESSING_ENVELOPE_NOT_APPROVED' &&
  error?.status === 403 &&
  /موافقة معالجة/.test(error.message);

test('the provider gate refuses a missing or unapproved processing policy', () => {
  assert.throws(() => requireProviderProcessing(), refusal);
  // A caller that loses the guard entirely still fails closed.
  assert.throws(() => requireProviderProcessing({ guard: null }), refusal);
  assert.throws(() => requireProviderProcessing({ guard: false }), refusal);
});

test('Groq rejects before model validation, payload construction or fetch', async () => {
  let calls = 0;
  const gateway = createGroqGateway({
    fetchImpl: async () => {
      calls++;
      throw new Error('provider must not be contacted');
    },
  });
  // `{}` would normally fail the model identity check. The gate must run first,
  // which proves the rejection happens before any payload is assembled.
  await assert.rejects(gateway({ model: Object.freeze({}), messages }), refusal);
  assert.equal(calls, 0);
});

test('local completion rejects before readiness, payload construction or fetch', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('provider must not be contacted');
  });
  // No provider env is configured here. Reaching readiness or payload handling
  // would produce a different error, so this proves the gate runs first.
  await assert.rejects(localCompletion(localModel, messages, signal), refusal);
  assert.equal(upstream.mock.callCount(), 0);
});

test('structured output rejects before schema validation or fetch', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('provider must not be contacted');
  });
  // A null schema would normally raise INVALID_STRUCTURED_REQUEST (422).
  await assert.rejects(localStructured(localModel, messages, signal, null), refusal);
  await assert.rejects(
    localStructured(localModel, messages, signal, z.strictObject({ ok: z.boolean() })),
    refusal,
  );
  assert.equal(upstream.mock.callCount(), 0);
});

test('the tool transport also rejects before any fetch', async t => {
  const upstream = t.mock.method(globalThis, 'fetch', () => {
    throw new Error('provider must not be contacted');
  });
  await assert.rejects(localCompletion(localModel, messages, signal, undefined, undefined), refusal);
  assert.equal(upstream.mock.callCount(), 0);
});
