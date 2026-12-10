import test from 'node:test';
import assert from 'node:assert/strict';
import { assertLocalSyntheticProcessing } from '../src/server/governance/local-synthetic-policy.mjs';
import { buildSyntheticRequest, chatScenarioCatalog, listSyntheticScenarios } from '../src/server/governance/synthetic-scenarios.mjs';
import { contextReceipt } from '../src/server/secure-chat/context.mjs';

const env = { NODE_ENV: 'test', AIGAS_SC_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen3.5:4b', OLLAMA_BASE_URL: 'http://127.0.0.1:11434/v1' };
const model = { id: 'qwen3.5:4b', provider: 'ollama' };
const now = Date.parse('2026-12-11T00:00:00+03:00');
const denied = value => assert.throws(() => assertLocalSyntheticProcessing(value), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
const request = (product, operation, parameters, scenarioId) =>
  buildSyntheticRequest({ product, operation, parameters, scenarioId });
const allowed = value => assert.equal(assertLocalSyntheticProcessing(value).allowed, true);

test('the registry renders multiple scenarios per product from bounded parameters', () => {
  for (const product of ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']) {
    assert.ok(listSyntheticScenarios(product).length >= 1, product);
  }
  assert.ok(listSyntheticScenarios('firewall').length >= 2);
  assert.ok(listSyntheticScenarios('secure-chat')[0].followUps.length >= 2);
});

test('every approved product scenario is accepted with changing parameters', () => {
  const cases = [
    ['firewall', 'trial-explanation', { action: 'ALLOW' }],
    ['firewall', 'trial-explanation', { action: 'REDACT' }],
    ['firewall', 'trial-explanation', { action: 'BLOCK' }, 'firewall-followup-v1'],
    ['risk-engine', 'trial-explanation', { likelihood: 1, impact: 2, inherent_level: 'LOW', residual_level: null }],
    ['risk-engine', 'trial-explanation', { likelihood: 3, impact: 3, inherent_level: 'HIGH', residual_level: 'MEDIUM' }, 'risk-controls-v1'],
    ['human-gate', 'trial-advisory', { risk_level: null, score: null, residual_level: null, seeded: true }],
    ['human-gate', 'trial-advisory', { risk_level: 'HIGH', score: 9, residual_level: 'MEDIUM', seeded: false }, 'human-gate-questions-v1'],
    ['ledger', 'trial-explanation', { category: 'other' }],
    ['ledger', 'trial-explanation', { category: 'approval' }, 'ledger-evidence-v1'],
    ['secure-chat', 'trial-completion', { topic: 'privacy', detail: 'detailed' }],
  ];
  for (const [product, operation, parameters, scenarioId] of cases) {
    const built = request(product, operation, parameters, scenarioId);
    const result = assertLocalSyntheticProcessing({ product, operation, model, now, env, messages: built.messages,
      scenario: { id: built.scenarioId, parameters: built.parameters } });
    assert.equal(result.allowed, true, product);
    assert.equal(result.provenance.scenarioId, built.scenarioId);
    assert.match(result.provenance.parametersDigest, /^[a-f0-9]{64}$/);
    denied({ product, operation, model, now, env, messages: [built.messages[0], { role: 'user', content: 'customer content' }],
      scenario: { id: built.scenarioId, parameters: built.parameters } });
  }
});

test('free text, unknown keys and out-of-range parameters never establish provenance', () => {
  const built = request('risk-engine', 'trial-explanation', { likelihood: 2, impact: 2, inherent_level: 'MEDIUM', residual_level: null });
  for (const parameters of [
    { ...built.parameters, note: 'customer text' },
    { ...built.parameters, likelihood: 4 },
    { ...built.parameters, inherent_level: 'CRITICAL' },
  ]) {
    assert.throws(() => buildSyntheticRequest({ product: 'risk-engine', operation: 'trial-explanation', parameters }), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
  }
  assert.throws(() => buildSyntheticRequest({ product: 'firewall', operation: 'trial-explanation', parameters: { action: 'ALLOW', extra: true } }), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
  assert.throws(() => buildSyntheticRequest({ product: 'firewall', operation: 'trial-explanation', scenarioId: 'not-registered', parameters: { action: 'ALLOW' } }), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
  denied({ product: 'risk-engine', operation: 'trial-explanation', model, now, env, messages: built.messages,
    scenario: { id: built.scenarioId, parameters: { ...built.parameters, note: 'customer text' } } });
});

test('local approval fails closed for production, endpoint, model and expiry changes', () => {
  const built = request('firewall', 'trial-explanation', { action: 'ALLOW' });
  const base = { product: 'firewall', operation: 'trial-explanation', model, now, env, messages: built.messages,
    scenario: { id: built.scenarioId, parameters: built.parameters } };
  for (const delta of [{ NODE_ENV: 'production' }, { OLLAMA_BASE_URL: 'http://localhost:11434/v1' }, { OLLAMA_BASE_URL: 'https://example.com/v1' }, { OLLAMA_MODEL: 'other' }, { AIGAS_SC_PROVIDER: 'groq' }]) denied({ ...base, env: { ...env, ...delta } });
  denied({ ...base, env: { ...env, AIGAS_LOCAL_SYNTHETIC_REVOKED: 'true' } });
  denied({ ...base, model: { id: 'other', provider: 'ollama' } });
  denied({ ...base, now: Date.parse('2027-12-10T00:00:00+03:00') });
  denied({ ...base, now: Date.parse('2026-12-09T23:59:59+03:00') });
});

test('multi-turn chat needs an authentic receipt and an authored follow-up', () => {
  const original = process.env.AIGAS_SC_CONTEXT_KEY;
  process.env.AIGAS_SC_CONTEXT_KEY = 'synthetic-test-key-0123456789-abcdef';
  try {
    const built = request('secure-chat', 'trial-completion', { topic: 'governance', detail: 'standard' });
    const scope = { tenantId: 'synthetic-tenant', userId: 'synthetic-user', sessionId: 'synthetic-session' };
    const history = [built.messages[1], { role: 'assistant', content: 'مثال توضيحي اصطناعي.' }];
    const receipt = contextReceipt(scope, history);
    const followUp = { role: 'user', content: built.followUps[0].content };
    allowed({ product: 'secure-chat', operation: 'trial-completion', model, now, env,
      messages: [built.messages[0], ...history, followUp], contextScope: scope, contextReceipt: receipt,
      scenario: { id: built.scenarioId, parameters: built.parameters } });
    denied({ product: 'secure-chat', operation: 'trial-completion', model, now, env,
      messages: [built.messages[0], ...history, followUp], scenario: { id: built.scenarioId, parameters: built.parameters } });
    denied({ product: 'secure-chat', operation: 'trial-completion', model, now, env,
      messages: [built.messages[0], ...history, followUp], contextScope: { ...scope, tenantId: 'other' }, contextReceipt: receipt,
      scenario: { id: built.scenarioId, parameters: built.parameters } });
    denied({ product: 'secure-chat', operation: 'trial-completion', model, now, env,
      messages: [built.messages[0], history[0], { role: 'assistant', content: 'tampered' }, followUp], contextScope: scope, contextReceipt: receipt,
      scenario: { id: built.scenarioId, parameters: built.parameters } });
    denied({ product: 'secure-chat', operation: 'trial-completion', model, now, env,
      messages: [built.messages[0], ...history, { role: 'user', content: 'customer content' }], contextScope: scope, contextReceipt: receipt,
      scenario: { id: built.scenarioId, parameters: built.parameters } });
  } finally {
    if (original === undefined) delete process.env.AIGAS_SC_CONTEXT_KEY; else process.env.AIGAS_SC_CONTEXT_KEY = original;
  }
});

test('the chat catalogue exposes server-rendered messages and authored follow-ups', () => {
  const catalog = chatScenarioCatalog();
  assert.equal(catalog.messages.governance.standard.includes('حوكمة الذكاء الاصطناعي'), true);
  assert.ok(catalog.followUps.length >= 2);
  for (const followUp of catalog.followUps) assert.ok(followUp.content.length > 2);
});
