// R12.7 — Unified Intelligence Output Contract and model authority guard.
// Unit tests only: no network, no database, no provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INTELLIGENCE_CONTRACT_VERSION, assertNoAuthorityFields, buildIntelligenceContract,
  mapAiOutput, intelligenceOutputContractSchema, aiOutputSchema,
} from '../src/server/ai/output-contract.mjs';

const uuid = '11111111-1111-4111-8111-111111111111';
const inferenceId = '22222222-2222-4222-8222-222222222222';
const hash = 'a'.repeat(64);

const receipt = {
  provider: 'ollama', requestedModel: 'qwen3.5:4b', servedModel: 'qwen3.5:4b',
  inferenceId, latencyMs: 812, inputTokens: 120, outputTokens: 64, validation: 'PASSED',
};
const evidence = { hash };
const base = {
  operationId: uuid, correlationId: uuid, workflowId: null,
  product: 'firewall', operation: 'trial-explanation', status: 'COMPLETED',
  deterministicResult: { action: 'REDACT' },
  aiOutput: mapAiOutput({
    product: 'firewall', operation: 'trial-explanation',
    value: { explanation: 'شرح اصطناعي لقرار التنقيح.', recommendation: 'راجع النص قبل الإرسال.' },
    evidenceReferences: [hash], verifiedEvidenceRefs: [hash],
  }),
  policy: { decision: 'REDACT', policy_version: 'trial-firewall-advisory-v1', requires_human_review: false },
  inference: receipt, evidence, verifiedEvidenceRefs: [hash],
};

test('the contract is built from server receipt and ledger evidence only', () => {
  const contract = buildIntelligenceContract(base);
  assert.equal(contract.schema_version, INTELLIGENCE_CONTRACT_VERSION);
  assert.equal(contract.product, 'firewall');
  assert.equal(contract.inference.provider, 'ollama');
  assert.equal(contract.inference.model, 'qwen3.5:4b');
  assert.equal(contract.inference.inference_id, inferenceId);
  assert.equal(contract.inference.latency_ms, 812);
  assert.equal(contract.inference.input_tokens, 120);
  assert.equal(contract.inference.output_tokens, 64);
  assert.equal(contract.evidence.receipt_id, inferenceId);
  assert.equal(contract.evidence.ledger_reference, hash);
  assert.equal(contract.ai_output.summary_ar, 'شرح اصطناعي لقرار التنقيح.');
  assert.deepEqual(contract.ai_output.recommendations, ['راجع النص قبل الإرسال.']);
  assert.equal(intelligenceOutputContractSchema.safeParse(contract).success, true);
  assert.equal(JSON.stringify(contract).includes('confidence'), false);
});

test('a provider value carrying an authority, measurement or confidence key is refused', () => {
  for (const field of ['tenant_id', 'userId', 'role', 'final_decision', 'ledger_hash', 'verified',
    'token_usage', 'latency_ms', 'confidence', 'receipt_id', 'authorized']) {
    assert.throws(() => assertNoAuthorityFields({ explanation: 'x', [field]: 'forged' }),
      { code: 'MODEL_AUTHORITY_FIELD_FORBIDDEN' }, field);
  }
  assert.throws(() => assertNoAuthorityFields({ explanation: 'x', nested: [{ 'Tenant-Id': 't' }] }),
    { code: 'MODEL_AUTHORITY_FIELD_FORBIDDEN' });
  // Legitimate allowlisted fields pass untouched.
  assert.deepEqual(assertNoAuthorityFields({ explanation: 'x', recommendation: 'y' }),
    { explanation: 'x', recommendation: 'y' });
});

test('a blocked chat reply never copies model text into the evidence summary', () => {
  const blocked = mapAiOutput({
    product: 'secure-chat', operation: 'trial-completion',
    value: { decision: 'BLOCK', rule: 'sc-baseline-v1', text: 'SECRET-MODEL-TEXT' },
    evidenceReferences: [hash], verifiedEvidenceRefs: [hash],
  });
  assert.equal(blocked.summary_ar, 'حجبت سياسة الحماية استجابة النموذج.');
  assert.equal(JSON.stringify(blocked).includes('SECRET-MODEL-TEXT'), false);
  assert.deepEqual(blocked.reason_codes, ['OUTPUT_BLOCKED']);
  assert.equal(aiOutputSchema.safeParse(blocked).success, true);
});

test('each product maps its validated output without widening the allowlist', () => {
  const risk = mapAiOutput({ product: 'risk-engine', operation: 'trial-explanation',
    value: { explanation: 'شرح', controls: 'ضوابط', treatment: 'معالجة', injected: 'ignored' }, evidenceReferences: [hash], verifiedEvidenceRefs: [hash] });
  assert.equal(risk.summary_ar, 'شرح');
  assert.deepEqual(risk.recommendations, ['ضوابط', 'معالجة']);
  assert.equal(Object.hasOwn(risk, 'injected'), false);
  const human = mapAiOutput({ product: 'human-gate', operation: 'trial-advisory',
    value: { recommendation: 'توصية', considerations: 'اعتبارات' } });
  assert.equal(human.summary_ar, 'توصية');
  assert.deepEqual(human.recommendations, ['اعتبارات']);
  const ledger = mapAiOutput({ product: 'ledger', operation: 'trial-explanation', value: { explanation: 'شرح' } });
  assert.equal(ledger.summary_ar, 'شرح');
  assert.match(ledger.limitations[0], /لا يثبت سلامة السلسلة/);
});

test('the contract refuses missing receipts, invalid ledger references and unknown products', () => {
  assert.throws(() => buildIntelligenceContract({ ...base, inference: { ...receipt, inferenceId: "not-a-uuid" } }),
    { code: 'INVALID_INTELLIGENCE_CONTRACT' });
  assert.throws(() => buildIntelligenceContract({ ...base, evidence: { hash: 'short' } }),
    { code: 'INVALID_INTELLIGENCE_CONTRACT' });
  assert.throws(() => buildIntelligenceContract({ ...base, product: 'unknown' }),
    { code: 'INVALID_INTELLIGENCE_CONTRACT' });
});

test('numeric measurements are nullable and never invented when the provider omits them', () => {
  const contract = buildIntelligenceContract({
    ...base, inference: { ...receipt, latencyMs: null, inputTokens: undefined, outputTokens: -1 },
  });
  assert.equal(contract.inference.latency_ms, null);
  assert.equal(contract.inference.input_tokens, null);
  assert.equal(contract.inference.output_tokens, null);
});
