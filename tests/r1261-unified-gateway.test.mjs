// R12.6.1 — Unified intelligence gateway and remote synthetic policy contract.
//
// These tests exercise the decision surfaces that a provider switch can break:
// model resolution, fail-closed default, JSON-mode framing, guard propagation,
// rate limits and circuit behaviour. They use injected transports only; no
// network call is made and no credential is read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGroqGateway } from '../src/server/ai/groq-gateway.mjs';
import {
  buildGroqRuntimeDescriptor, loadGroqRuntimeModel, resolveGroqModel,
} from '../src/server/ai/provider-config.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
import { assertRemoteSyntheticProcessing, remoteSyntheticApprovalState, REMOTE_SYNTHETIC_APPROVAL } from '../src/server/governance/remote-synthetic-policy.mjs';
import { evaluateEnvelope } from '../src/server/governance/data-envelope.mjs';

const fixtureMetadata = Object.freeze({
  id: 'qwen/qwen3.8-27b', object: 'model', active: true, name: 'Fixture Model',
  context_window: 131072, max_completion_tokens: 16384,
  input_modalities: ['text'], output_modalities: ['text'],
  supported_sampling_parameters: ['temperature', 'top_p', 'stop', 'seed', 'max_tokens'],
  supported_features: ['tools', 'json_mode', 'structured_outputs', 'reasoning'],
  pricing: { prompt: '0.0000008', completion: '0.000004' },
});
const groqPrimaryModel = buildGroqRuntimeDescriptor({
  modelId: fixtureMetadata.id, metadata: fixtureMetadata, observedAt: '2026-12-17T00:00:00.000Z',
});

const model = Object.freeze({
  id: 'test-model', providerModel: 'qwen/qwen3.8-27b', provider: 'groq', protocol: 'CHAT_COMPLETIONS_V1',
  endpoint: 'https://api.groq.com/openai/v1/chat/completions', apiKeyEnv: 'GROQ_API_KEY',
  approval: { reference: 'synthetic-only', noTraining: true, expiresAt: '2099-01-01T00:00:00Z' },
  features: Object.freeze({ jsonMode: true }),
  inputOverheadTokens: 0, maxRequestTokens: 1000, maxOutputTokens: 100,
  inputUsdPerMillion: 0.8, outputUsdPerMillion: 4,
});

const emptyLedger = () => ({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 });
const usage = { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 };

function fixture(t, fetchImpl, extra = {}) {
  const prior = { ...process.env };
  const dir = mkdtempSync(join(tmpdir(), 'r1261-'));
  Object.assign(process.env, {
    AIGAS_SC_GROQ_API_KEY: 'synthetic-secret', GROQ_MODEL: model.providerModel,
    AIGAS_GROQ_DAILY_BUDGET_USD: '1', AIGAS_GROQ_MONTHLY_BUDGET_USD: '10',
    AIGAS_GROQ_BUDGET_FILE: join(dir, 'ledger'), AIGAS_GROQ_TIMEOUT_MS: '1000', AIGAS_GROQ_MAX_CONCURRENCY: '2',
  });
  delete process.env.GROQ_API_KEY;
  delete process.env.AIGAS_GROQ_DISABLED;
  writeFileSync(process.env.AIGAS_GROQ_BUDGET_FILE, JSON.stringify(emptyLedger()));
  t.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key];
    Object.assign(process.env, prior);
    rmSync(dir, { recursive: true, force: true });
  });
  return createGroqGateway({ registry: [model], fetchImpl, processingGuard: () => ({ allowed: true }), ...extra });
}

const jsonReply = content => Response.json({
  model: model.providerModel,
  choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage,
});

test('structured requests frame json_mode deterministically and never leak the schema to a tool loop', async t => {
  let body;
  const gateway = fixture(t, async (_url, init) => { body = JSON.parse(init.body); return jsonReply('{"explanation":"نعم"}'); });
  const result = await gateway({ model, messages: [{ role: 'user', content: 'x' }], structured: true });
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.temperature, 0);
  assert.equal(body.stream, false);
  assert.equal(result.choices[0].message.content, '{"explanation":"نعم"}');

  await assert.rejects(
    gateway({ model, messages: [], structured: true, tools: [] }),
    { code: 'PROVIDER_NOT_CONFIGURED' },
  );
});

test('a model without json_mode cannot be asked for structured output', async t => {
  const noJson = { ...model, features: { jsonMode: false } };
  const gateway = createGroqGateway({ registry: [noJson], fetchImpl: async () => assert.fail('no call'), processingGuard: () => ({ allowed: true }) });
  const prior = { ...process.env };
  const dir = mkdtempSync(join(tmpdir(), 'r1261-'));
  Object.assign(process.env, {
    AIGAS_SC_GROQ_API_KEY: 's', GROQ_MODEL: noJson.providerModel, AIGAS_GROQ_DAILY_BUDGET_USD: '1',
    AIGAS_GROQ_MONTHLY_BUDGET_USD: '10', AIGAS_GROQ_BUDGET_FILE: join(dir, 'l'), AIGAS_GROQ_TIMEOUT_MS: '1000',
  });
  delete process.env.GROQ_API_KEY;
  writeFileSync(process.env.AIGAS_GROQ_BUDGET_FILE, JSON.stringify(emptyLedger()));
  t.after(() => { Object.assign(process.env, prior); rmSync(dir, { recursive: true, force: true }); });
  await assert.rejects(gateway({ model: noJson, messages: [], structured: true }), { code: 'PROVIDER_NOT_CONFIGURED' });
  assert.deepEqual(JSON.parse(readFileSync(process.env.AIGAS_GROQ_BUDGET_FILE)), emptyLedger());
});

test('a request-level guard replaces the factory guard only when it is callable', async t => {
  let calls = 0;
  const gateway = fixture(t, async () => { calls += 1; return jsonReply('ok'); });
  await assert.rejects(gateway({ model, messages: [], processingGuard: () => { throw Object.assign(new Error('denied'), { status: 403, code: 'PROCESSING_ENVELOPE_NOT_APPROVED' }); } }), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });
  assert.equal(calls, 0, 'a denied guard must stop before the provider call');
  await gateway({ model, messages: [] });
  assert.equal(calls, 1);
});

test('a 429 is surfaced as a rate-limit refusal without tripping the transport circuit', async t => {
  const gateway = fixture(t, async () => new Response('slow down', { status: 429, headers: { 'retry-after': '0' } }));
  await assert.rejects(gateway({ model, messages: [], retryRateLimit: false }), { code: 'GROQ_RATE_LIMIT', status: 429 });
  const state = JSON.parse(readFileSync(process.env.AIGAS_GROQ_BUDGET_FILE));
  assert.equal(state.active, 0, 'the reservation must be released');
  assert.equal(state.failures, 0, 'a provider rate limit is not a transport failure');
  assert.equal(state.openUntil, 0, 'a rate limit must not open the circuit');
});

test('repeated transport failures open the circuit and stop further calls', async t => {
  let calls = 0;
  const gateway = fixture(t, async () => { calls += 1; return new Response('boom', { status: 503 }); });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await assert.rejects(gateway({ model, messages: [] }), { code: 'PROVIDER_REJECTED' });
  }
  assert.equal(calls, 5);
  await assert.rejects(gateway({ model, messages: [] }), { code: 'GROQ_CIRCUIT_OPEN' });
  assert.equal(calls, 5, 'an open circuit must not reach the provider');
});

test('R12.7 owner directive opens only the synthetic remote class and records the specialist gap', () => {
  const approval = remoteSyntheticApprovalState({ approval: REMOTE_SYNTHETIC_APPROVAL, now: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(approval.approved, true);
  assert.deepEqual(approval.controlGaps, ['SPECIALIST_SIGNOFF_NOT_RECORDED_FOR_REMOTE_TRANSFER']);
  const decision = evaluateEnvelope({ dataClass: 'SYNTHETIC_REMOTE_INFERENCE', now: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(decision.allowed, true);
  assert.deepEqual(decision.controlGaps, ['SPECIALIST_SIGNOFF_NOT_RECORDED_FOR_REMOTE_TRANSFER']);
  // The customer payload class remains closed and cannot inherit the directive.
  const payload = evaluateEnvelope({ dataClass: 'PROVIDER_PROMPT_PAYLOAD', now: Date.parse('2026-12-16T12:00:00Z') });
  assert.equal(payload.allowed, false);
  assert.ok(payload.reasons.includes('ENVELOPE_NOT_APPROVED'));
});

test('remote policy denies on each independent layer', () => {
  const synthetic = buildSyntheticRequest({
    product: 'firewall', operation: 'trial-explanation', scenarioId: 'firewall-explanation-v1', parameters: { action: 'ALLOW' },
  });
  const approved = { state: 'APPROVED', ownerDecisionRef: 'owner-1', specialistSignoffRef: 'specialist-1', reviewDue: '2099-01-01T00:00:00Z' };
  const notApproved = { state: 'NOT_APPROVED', ownerDecisionRef: null, specialistSignoffRef: null, reviewDue: null };
  const base = {
    product: 'firewall', operation: 'trial-explanation', model: groqPrimaryModel,
    messages: synthetic.messages, scenario: { id: synthetic.scenarioId, parameters: synthetic.parameters },
    now: Date.parse('2026-12-16T12:00:00Z'),
  };
  const env = { AIGAS_SC_PROVIDER: 'groq', GROQ_MODEL: 'qwen/qwen3.8-27b', AIGAS_SC_GROQ_PROCESSING: 'approved-synthetic' };
  const denied = options => assert.throws(() => assertRemoteSyntheticProcessing(options), { code: 'PROCESSING_ENVELOPE_NOT_APPROVED' });

  // Layer 1: an unapproved record is refused.
  denied({ ...base, env, approval: notApproved });
  // Layer 3: operator switch missing.
  denied({ ...base, env: { ...env, AIGAS_SC_GROQ_PROCESSING: undefined }, approval: approved });
  // Layer 3: kill switch wins even with everything else in place.
  denied({ ...base, env: { ...env, AIGAS_REMOTE_SYNTHETIC_REVOKED: 'true' }, approval: approved });
  // Layer 4: free text that is not a registry rendering.
  denied({ ...base, env, approval: approved, messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'free text' }] });
  // Layer 2: the approved owner-directive record passes the synthetic envelope.
  const allowed = assertRemoteSyntheticProcessing({ ...base, env, approval: REMOTE_SYNTHETIC_APPROVAL });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.dataClass, 'SYNTHETIC_REMOTE_INFERENCE');
  assert.equal(allowed.provenance.dataClass, 'SYNTHETIC_REMOTE_INFERENCE');
  assert.deepEqual(allowed.envelope.controlGaps, ['SPECIALIST_SIGNOFF_NOT_RECORDED_FOR_REMOTE_TRANSFER']);

  assert.equal(remoteSyntheticApprovalState({ approval: approved, now: base.now }).approved, true);
  assert.equal(remoteSyntheticApprovalState({ approval: { ...approved, reviewDue: '2020-01-01T00:00:00Z' }, now: base.now }).reasons.includes('REVIEW_OVERDUE'), true);
});

test('the enrolled model is validated from GROQ_MODEL and provider metadata', async () => {
  const env = { GROQ_MODEL: 'qwen/qwen3.8-27b', GROQ_API_KEY: 'synthetic-runtime-key' };
  const result = await loadGroqRuntimeModel({
    env, fetchImpl: async () => Response.json({ data: [fixtureMetadata] }), now: Date.parse('2026-12-17T00:00:00Z'),
  });
  assert.equal(result.error, null);
  const model = result.model;
  assert.equal(model.providerModel, 'qwen/qwen3.8-27b');
  assert.equal(model.features.streaming, false, 'governed replies are never streamed');
  assert.equal(resolveGroqModel({ env }), model);
  assert.equal(resolveGroqModel({ env: { ...env, GROQ_MODEL: 'unavailable/model' } }), null);
  assert.equal(model.capabilities.contextWindow, 131072);
  assert.equal(model.capabilities.maxCompletionTokens, 16384);
  assert.ok(model.maxRequestTokens < model.capabilities.contextWindow);
  assert.ok(model.maxRequestTokens > model.maxOutputTokens);
  assert.equal(model.approval.noTraining, true);
  assert.ok(model.retention.maxContentDays > 0, 'retention must not claim zero without ZDR evidence');
});
