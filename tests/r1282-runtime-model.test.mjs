// R12.8.2-A — Environment-driven single-model runtime contracts.
//
// Synthetic provider metadata and injected transports only: no network call and
// no real credential. Model identifiers here are isolated test fixtures; the
// runtime resolves its model exclusively from GROQ_MODEL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildGroqRuntimeDescriptor, configuredGroqModelId, ensureGroqModel,
  loadGroqRuntimeModel, providerSelection, resolveGroqModel,
} from '../src/server/ai/provider-config.mjs';
import { resolveGroqCredentialSelection } from '../src/server/ai/groq-environment.mjs';
import { createGroqGateway } from '../src/server/ai/groq-gateway.mjs';
import { resolveIntelligenceModel } from '../src/server/ai/unified-intelligence.mjs';
import { isPortalEnabled, validateRuntimeConfig } from '../src/server/kernel/env.mjs';

const metadata = (id, overrides = {}) => ({
  id, object: 'model', active: true, name: `Synthetic ${id}`,
  context_window: 131072, max_completion_tokens: 8192,
  input_modalities: ['text'], output_modalities: ['text'],
  supported_sampling_parameters: ['temperature', 'top_p', 'stop', 'seed', 'max_tokens'],
  supported_features: ['tools', 'json_mode', 'structured_outputs', 'reasoning'],
  pricing: { prompt: '0.00000033', completion: '0.00000071' },
  ...overrides,
});

const withEnv = (t, values) => {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
};

test('runtime descriptor derives bounds and pricing from provider metadata', () => {
  const model = buildGroqRuntimeDescriptor({
    modelId: 'provider/fixture-model', metadata: metadata('provider/fixture-model'),
    observedAt: '2026-12-17T00:00:00.000Z', observedRegion: 'dls',
  });
  assert.equal(model.providerModel, 'provider/fixture-model');
  assert.equal(model.maxRequestTokens, 16384);
  assert.equal(model.maxOutputTokens, 2048);
  assert.equal(model.inputUsdPerMillion, 0.33);
  assert.equal(model.outputUsdPerMillion, 0.71);
  assert.equal(model.features.jsonMode, true);
  assert.equal(model.features.tools, true);
  assert.equal(model.features.reasoning, true);
  assert.equal(model.features.streaming, false);
  assert.equal(model.measurement, undefined);
  assert.equal(model.measured.source, 'groq-models-api');
  assert.equal(model.measured.observedRegion, 'dls');
});

test('a future compatible model is selectable through environment configuration only', async t => {
  const firstKey = 'synthetic-key-for-model-one';
  const secondKey = 'synthetic-key-for-model-two';
  const env = { GROQ_API_KEY: firstKey, GROQ_MODEL: 'provider/model-one' };
  const first = await loadGroqRuntimeModel({
    env, fetchImpl: async () => Response.json({ data: [metadata('provider/model-one')] }),
  });
  assert.equal(first.error, null);
  assert.equal(first.model.providerModel, 'provider/model-one');
  assert.equal(resolveGroqModel({ env }), first.model);

  const switched = { GROQ_API_KEY: secondKey, GROQ_MODEL: 'provider/model-two' };
  const second = await loadGroqRuntimeModel({
    env: switched, fetchImpl: async () => Response.json({ data: [metadata('provider/model-two')] }),
  });
  assert.equal(second.error, null);
  assert.equal(second.model.providerModel, 'provider/model-two');
  assert.equal(resolveGroqModel({ env: switched }), second.model);
  assert.equal(resolveGroqModel({ env }), first.model, 'the previous configured model stays separately keyed');
});

test('missing, invalid, unavailable and incompatible configurations fail closed', async () => {
  const key = 'synthetic-config-key';
  assert.equal(configuredGroqModelId({ GROQ_MODEL: '  ' }), null);
  assert.equal(configuredGroqModelId({ GROQ_MODEL: 'bad model id' }), null);
  assert.equal((await loadGroqRuntimeModel({ env: { GROQ_API_KEY: key }, fetchImpl: async () => assert.fail() })).error, 'GROQ_MODEL_NOT_CONFIGURED');
  assert.equal((await loadGroqRuntimeModel({ env: { GROQ_API_KEY: key, GROQ_MODEL: 'bad model' }, fetchImpl: async () => assert.fail() })).error, 'GROQ_MODEL_INVALID');
  assert.equal((await loadGroqRuntimeModel({ env: { GROQ_MODEL: 'provider/missing-key' }, fetchImpl: async () => assert.fail() })).error, 'PROVIDER_SECRET_UNAVAILABLE');
  assert.equal((await loadGroqRuntimeModel({
    env: { GROQ_API_KEY: key, GROQ_MODEL: 'provider/not-listed' },
    fetchImpl: async () => Response.json({ data: [metadata('provider/other')] }),
  })).error, 'GROQ_MODEL_UNAVAILABLE');
  assert.equal((await loadGroqRuntimeModel({
    env: { GROQ_API_KEY: key, GROQ_MODEL: 'provider/no-json' },
    fetchImpl: async () => Response.json({ data: [metadata('provider/no-json', { supported_features: ['tools', 'reasoning'] })] }),
  })).error, 'GROQ_MODEL_INCOMPATIBLE');
  assert.equal((await loadGroqRuntimeModel({
    env: { GROQ_API_KEY: key, GROQ_MODEL: 'provider/no-price' },
    fetchImpl: async () => Response.json({ data: [metadata('provider/no-price', { pricing: { prompt: '0', completion: '0' } })] }),
  })).error, 'GROQ_MODEL_INCOMPATIBLE');

  await assert.rejects(
    resolveIntelligenceModel({ env: { GROQ_MODEL: 'provider/x' }, fetchImpl: async () => assert.fail() }),
    { code: 'PROVIDER_NOT_CONFIGURED', status: 503 },
  );
  await assert.rejects(
    resolveIntelligenceModel({ env: { GROQ_API_KEY: key, GROQ_MODEL: 'provider/missing' }, fetchImpl: async () => Response.json({ data: [] }) }),
    { code: 'NO_APPROVED_MODEL', status: 503 },
  );
  await assert.rejects(
    resolveIntelligenceModel({ env: { GROQ_API_KEY: key, GROQ_MODEL: '   ' }, fetchImpl: async () => assert.fail() }),
    { code: 'NO_APPROVED_MODEL', status: 503 },
  );
});

test('canonical credential precedence is active; legacy-only is rejected', () => {
  const canonicalKey = 'synthetic-canonical-key';
  const aliasKey = 'synthetic-alias-key';
  const canonical = resolveGroqCredentialSelection({ GROQ_API_KEY: canonicalKey, AIGAS_SC_GROQ_API_KEY: aliasKey });
  assert.equal(canonical.key, canonicalKey);
  assert.equal(canonical.source, 'GROQ_API_KEY');
  assert.equal(canonical.differ, true);
  assert.equal(canonical.legacyIgnored, true);
  // A legacy Secure Chat credential is never an active fallback.
  assert.throws(() => resolveGroqCredentialSelection({ GROQ_API_KEY: '   ', AIGAS_SC_GROQ_API_KEY: aliasKey }), /PROVIDER_SECRET_LEGACY_ONLY/);
  assert.throws(() => resolveGroqCredentialSelection({ AIGAS_SC_GROQ_API_KEY: aliasKey }), /PROVIDER_SECRET_LEGACY_ONLY/);
  assert.throws(() => resolveGroqCredentialSelection({ GROQ_API_KEY: canonicalKey, PUBLIC_GROQ_API_KEY: 'synthetic-leak' }), /PUBLIC_PROVIDER_SECRET_FORBIDDEN/);
  assert.throws(() => resolveGroqCredentialSelection({ GROQ_API_KEY: 'synthetic-line\nbreak' }), /PROVIDER_SECRET_UNAVAILABLE/);
});

test('legacy provider selector never activates a non-Groq path and unknown values fail closed', () => {
  assert.deepEqual(providerSelection({ env: {} }), { provider: 'groq', mode: 'GROQ_ONLY', legacySelection: null, valid: true });
  assert.deepEqual(providerSelection({ env: { AIGAS_SC_PROVIDER: 'groq ' } }), { provider: 'groq', mode: 'GROQ_ONLY', legacySelection: null, valid: true });
  assert.equal(providerSelection({ env: { AIGAS_SC_PROVIDER: 'ollama' } }).provider, 'groq');
  assert.equal(providerSelection({ env: { AIGAS_SC_PROVIDER: 'ollama' } }).legacySelection, 'ollama-dormant');
  assert.equal(providerSelection({ env: { AIGAS_SC_PROVIDER: 'unknown-provider' } }).valid, false);
});

test('the gateway uses the cached env-selected model and sends the model-specific reasoning contract', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'r1282-runtime-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const ledger = join(dir, 'ledger');
  writeFileSync(ledger, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
  const modelId = 'provider/gateway-runtime-fixture';
  withEnv(t, {
    GROQ_API_KEY: 'synthetic-gateway-key',
    GROQ_MODEL: modelId,
    AIGAS_GROQ_DAILY_BUDGET_USD: '5',
    AIGAS_GROQ_MONTHLY_BUDGET_USD: '50',
    AIGAS_GROQ_BUDGET_FILE: ledger,
    AIGAS_GROQ_TIMEOUT_MS: '2000',
    AIGAS_GROQ_MAX_CONCURRENCY: '2',
    AIGAS_GROQ_REASONING_EFFORT: undefined,
  });
  const model = await ensureGroqModel({
    fetchImpl: async () => Response.json({ data: [metadata(modelId)] }),
  });
  assert.ok(model);
  let sent;
  const gateway = createGroqGateway({
    fetchImpl: async (_url, init) => {
      sent = JSON.parse(init.body);
      return Response.json({
        model: modelId,
        choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{"ok":true}' } }],
        usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
      });
    },
    processingGuard: () => ({ allowed: true }),
  });
  const reply = await gateway({ model, messages: [{ role: 'user', content: 'synthetic' }], structured: true });
  assert.equal(reply.model, modelId);
  assert.equal(sent.model, modelId);
  assert.equal(sent.max_tokens, 2048);
  assert.equal(sent.reasoning_effort, 'low');
  assert.equal(sent.reasoning_format, 'hidden');
  assert.deepEqual(sent.response_format, { type: 'json_object' });
  assert.equal(sent.stream, false);

  process.env.AIGAS_GROQ_REASONING_EFFORT = 'none';
  await assert.rejects(gateway({ model, messages: [{ role: 'user', content: 'synthetic' }] }), { code: 'GROQ_CONFIG_INVALID' });
});

test('portal flag whitespace is normalized without opening the portal', () => {
  const previous = { AIGAS_APP_ENABLED: process.env.AIGAS_APP_ENABLED, NODE_ENV: process.env.NODE_ENV };
  try {
    process.env.NODE_ENV = 'development';
    process.env.AIGAS_APP_ENABLED = 'false ';
    assert.equal(isPortalEnabled(), false);
    process.env.AIGAS_APP_ENABLED = '"false "';
    assert.equal(isPortalEnabled(), false);
    process.env.AIGAS_APP_ENABLED = 'true ';
    assert.equal(isPortalEnabled(), true);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  assert.deepEqual(validateRuntimeConfig({ AIGAS_APP_ENABLED: 'false ' }), []);
});
