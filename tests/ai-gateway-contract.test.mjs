// P22 gateway contract: tool calls, measured usage/cost, shared reservation and
// settlement across gateway instances, and zero provider egress on every block.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import { createGroqGateway, requireGroqReadiness } from '../src/server/ai/groq-gateway.mjs';
import { GROQ_CHAT_ENDPOINT } from '../src/server/secure-chat/models.mjs';
import { providerCredentialStatus, resolveProviderSecret } from '../src/server/kernel/env.mjs';
import { allowSyntheticProcessing } from './helpers/synthetic-processing.mjs';

const model = Object.freeze({
  id: 'synthetic-gateway', label: 'Synthetic gateway', providerModel: 'synthetic-model',
  tenantIds: ['synthetic-tenant'], provider: 'groq', region: 'SYNTHETIC-REGION',
  protocol: 'CHAT_COMPLETIONS_V1', endpoint: GROQ_CHAT_ENDPOINT, apiKeyEnv: 'GROQ_API_KEY',
  maxRequestTokens: 2000, maxOutputTokens: 100, maxInputBytes: 8000, inputOverheadTokens: 0,
  timeoutMs: 1000, inputUsdPerMillion: 0.1, outputUsdPerMillion: 0.2,
  priceReference: 'SYNTHETIC-PRICE',
  retention: { maxContentDays: 30, contractReference: 'SYNTHETIC-RETENTION' },
  approval: {
    reference: 'SYNTHETIC-OWNER', startsAt: '2026-01-01T00:00:00Z', expiresAt: '2099-01-01T00:00:00Z',
    noTraining: true, noTrainingReference: 'SYNTHETIC-TRAINING', regionReference: 'SYNTHETIC-REGION-APPROVAL',
    providerReference: 'SYNTHETIC-PROVIDER',
    toolCapabilities: { tools: ['policy-check'], reference: 'SYNTHETIC-TOOL-APPROVAL' },
  },
});
const emptyLedger = () => ({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 });
const tools = Object.freeze([{ name: 'policy-check', description: 'Read-only synthetic policy check.',
  schema: z.strictObject({ scope: z.enum(['metadata']) }) }]);
const toolCallReply = () => Response.json({
  choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{
    id: 'call_1', type: 'function', function: { name: 'policy-check', arguments: '{"scope":"metadata"}' },
  }] } }],
  usage: { prompt_tokens: 1900, completion_tokens: 100, total_tokens: 2000 },
});
const policy = Object.freeze({ pre: async () => true, post: async () => true });

function fixture(t, fetchImpl) {
  const prior = { ...process.env };
  const dir = mkdtempSync(join(tmpdir(), 'aigas-gateway-contract-'));
  const path = join(dir, 'ledger');
  writeFileSync(path, JSON.stringify(emptyLedger()));
  Object.assign(process.env, {
    GROQ_API_KEY: 'synthetic-contract-secret', GROQ_MODEL: model.providerModel,
    AIGAS_GROQ_BUDGET_FILE: path, AIGAS_GROQ_DAILY_BUDGET_USD: '0.0003',
    AIGAS_GROQ_MONTHLY_BUDGET_USD: '1', AIGAS_GROQ_MAX_CONCURRENCY: '5', AIGAS_GROQ_TIMEOUT_MS: '1000',
  });
  delete process.env.AIGAS_SC_GROQ_API_KEY;
  delete process.env.AIGAS_GROQ_DISABLED;
  t.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key];
    Object.assign(process.env, prior);
    rmSync(dir, { recursive: true, force: true });
  });
  const gateway = createGroqGateway({ registry: [model], fetchImpl, processingGuard: allowSyntheticProcessing });
  return { gateway, path };
}

test('tool call is schema-parsed, tokens are measured and cost is settled in a shared ledger', async t => {
  const { gateway, path } = fixture(t, async (_url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.model, model.providerModel);
    assert.deepEqual(body.tools.map(tool => tool.function.name), ['policy-check']);
    return toolCallReply();
  });
  const started = performance.now();
  const reply = await gateway({ model, messages: [{ role: 'user', content: 'synthetic' }], tools, toolPolicy: policy });
  const latencyMs = performance.now() - started;
  assert.equal(reply.choices[0].finish_reason, 'tool_calls');
  assert.deepEqual(reply.choices[0].message.tool_calls.map(call => call.function.name), ['policy-check']);

  // 1900 input @0.1/M + 100 output @0.2/M = 0.00021 USD, measured from usage.
  const state = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(state.active, 0);
  assert.equal(Object.values(state.days)[0], 0.00021);
  assert.equal(Object.values(state.months)[0], 0.00021);
  assert.ok(latencyMs >= 0);

  // A second gateway over the same ledger sees the settled actual spend:
  // 0.00021 spent + 0.00021 reserve > 0.0003 cap, while an empty ledger would pass.
  let secondCalls = 0;
  const second = createGroqGateway({ registry: [model], fetchImpl: async () => { secondCalls++; return toolCallReply(); }, processingGuard: allowSyntheticProcessing });
  await assert.rejects(second({ model, messages: [{ role: 'user', content: 'synthetic' }], tools, toolPolicy: policy }),
    { code: 'BUDGET_CAP_REACHED' });
  assert.equal(secondCalls, 0);
});

test('pre-policy denial makes zero provider calls and never touches the ledger', async t => {
  let calls = 0;
  const { gateway, path } = fixture(t, async () => { calls++; return toolCallReply(); });
  await assert.rejects(gateway({
    model, messages: [{ role: 'user', content: 'synthetic' }], tools,
    toolPolicy: { pre: async () => false, post: async () => true },
  }), { code: 'POLICY_DENIED' });
  assert.equal(calls, 0);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), emptyLedger());
});

test('post-policy denial withholds the reply but settles the measured cost', async t => {
  let calls = 0;
  const { gateway, path } = fixture(t, async () => { calls++; return toolCallReply(); });
  await assert.rejects(gateway({
    model, messages: [{ role: 'user', content: 'synthetic' }], tools,
    toolPolicy: { pre: async () => true, post: async () => false },
  }), { code: 'POLICY_DENIED' });
  assert.equal(calls, 1);
  const state = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(state.active, 0);
  assert.equal(Object.values(state.days)[0], 0.00021);
});

test('disabled, conflicting, expired and aborted requests never reach the provider', async t => {
  let calls = 0;
  const { gateway, path } = fixture(t, async () => { calls++; return toolCallReply(); });

  process.env.AIGAS_GROQ_DISABLED = 'true';
  await assert.rejects(gateway({ model, messages: [] }), { code: 'PROVIDER_NOT_CONFIGURED' });
  delete process.env.AIGAS_GROQ_DISABLED;

  process.env.AIGAS_SC_GROQ_API_KEY = 'synthetic-conflicting-secret';
  assert.equal(providerCredentialStatus().differ, true);
  assert.equal(providerCredentialStatus().conflict, true);
  assert.equal(providerCredentialStatus().legacyIgnored, true);
  assert.equal(resolveProviderSecret('GROQ_API_KEY'), 'synthetic-contract-secret');
  await gateway({ model, messages: [{ role: 'user', content: 'synthetic' }], tools, toolPolicy: policy });
  assert.equal(calls, 1);
  delete process.env.AIGAS_SC_GROQ_API_KEY;

  await assert.rejects(gateway({ model: { ...model, approval: { ...model.approval, expiresAt: '2000-01-01T00:00:00Z' } }, messages: [] }),
    { code: 'NO_APPROVED_MODEL' });
  const expired = Object.freeze({ ...model, approval: { ...model.approval, expiresAt: '2000-01-01T00:00:00Z' } });
  const expiredGateway = createGroqGateway({ registry: [expired], fetchImpl: async () => { calls++; return toolCallReply(); }, processingGuard: allowSyntheticProcessing });
  await assert.rejects(expiredGateway({ model: expired, messages: [] }), { code: 'NO_APPROVED_MODEL' });

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(gateway({ model, messages: [], signal: controller.signal }), error => error?.name === 'AbortError');

  assert.equal(calls, 1, 'only the differing-key canonical request reached the provider');
  const ledger = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(ledger.active, 0);
  assert.equal(ledger.failures, 0);
  assert.ok(Object.values(ledger.days)[0] > 0, 'the allowed canonical-key call settled measured cost');
});

test('readiness is non-networking and fails closed without a ledger or with no capacity', t => {
  const { path } = fixture(t, async () => { throw new Error('readiness must not fetch'); });
  requireGroqReadiness(model);
  process.env.AIGAS_GROQ_DAILY_BUDGET_USD = '0.0001';
  assert.throws(() => requireGroqReadiness(model), { code: 'BUDGET_CAP_REACHED' });
  rmSync(path);
  assert.throws(() => requireGroqReadiness(model), { code: 'BUDGET_STORE_UNAVAILABLE' });
});
