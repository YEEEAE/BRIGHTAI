// R12.7.1 — Rich Output v2 contracts, product maturity and security defect closure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRichOutput, richOutputSchema, richBlockSchema, SECURE_CHAT_MODEL_BLOCKS } from '../src/server/ai/rich-output.mjs';
import { buildIntelligenceContract, mapAiOutput, aiOutputSchema } from '../src/server/ai/output-contract.mjs';

const hash = 'c'.repeat(64);
const otherHash = 'd'.repeat(64);
const uuid = '11111111-1111-4111-8111-111111111111';
const inferenceId = '22222222-2222-4222-8222-222222222222';
const aiBase = {
  summary_ar: 'ملخص استشاري.', findings: [], reason_codes: [], recommendations: ['توصية أولى'],
  limitations: ['حد'], evidence_references: [hash],
};
const inference = {
  provider: 'groq', requestedModel: 'qwen/qwen3.8-27b', servedModel: 'qwen/qwen3.8-27b',
  inferenceId, latencyMs: 500, inputTokens: 100, outputTokens: 50, validation: 'PASSED',
};

test('unsafe defaults are removed: status and decision are required and fail closed', () => {
  assert.throws(() => buildRichOutput({ product: 'secure-chat', operation: 'trial-completion', aiOutput: aiBase }), { code: 'INVALID_RICH_OUTPUT' });
  assert.throws(() => buildIntelligenceContract({
    operationId: uuid, correlationId: uuid, product: 'secure-chat', operation: 'trial-completion',
    aiOutput: mapAiOutput({ product: 'secure-chat', operation: 'trial-completion', value: { decision: 'ALLOW', text: 'x' }, verifiedEvidenceRefs: [hash] }),
    policy: { decision: 'ALLOW' }, inference, evidence: { hash }, verifiedEvidenceRefs: [hash],
  }), { code: 'INVALID_INTELLIGENCE_CONTRACT' });

  const unknown = buildRichOutput({
    product: 'secure-chat', operation: 'trial-completion', status: 'COMPLETED',
    aiOutput: aiBase, deterministicResult: {}, verifiedEvidenceRefs: [hash],
  });
  const kv = unknown.blocks.find(block => block.type === 'key_values');
  assert.ok(kv.items.some(item => item.label === 'قرار الحماية' && item.value === 'غير محدد'));
  assert.ok(unknown.blocks.some(block => block.type === 'finding' && block.title === 'قرار الحماية غير موثوق'));
  assert.equal(JSON.stringify(unknown).includes('"ALLOW"'), false);
});

test('a blocked Secure Chat result never carries model text into rich output or contract', () => {
  const secret = ['SECRET', 'BLOCKED', 'MODEL', 'TEXT', '<script>'].join('-');
  const mapped = mapAiOutput({
    product: 'secure-chat', operation: 'trial-completion',
    value: { decision: 'BLOCK', rule: 'sc-baseline-v1', text: secret, blocks: [{ type: 'code_block', language: 'txt', code: secret }] },
    evidenceReferences: [hash], verifiedEvidenceRefs: [hash],
  });
  assert.equal(JSON.stringify(mapped).includes('SECRET-BLOCKED'), false);
  assert.equal(mapped.rich_blocks, undefined);
  const rich = buildRichOutput({
    product: 'secure-chat', operation: 'trial-completion', status: 'BLOCKED',
    aiOutput: { ...mapped, summary_ar: secret, findings: [], rich_blocks: [{ type: 'markdown_section', heading: 'x', paragraphs: [secret] }] },
    deterministicResult: { decision: 'BLOCK' }, verifiedEvidenceRefs: [hash],
  });
  assert.equal(JSON.stringify(rich).includes('SECRET-BLOCKED'), false);
  assert.equal(rich.summary, 'حجبت سياسة الحماية استجابة النموذج.');
  assert.ok(rich.blocks.some(block => block.type === 'finding' && block.title === 'حجب مخرج المحادثة'));
  const contract = buildIntelligenceContract({
    operationId: uuid, correlationId: uuid, product: 'secure-chat', operation: 'trial-completion', status: 'BLOCKED',
    deterministicResult: { decision: 'BLOCK' },
    aiOutput: mapped,
    policy: { decision: 'BLOCK', policy_version: 'v', requires_human_review: false },
    inference, evidence: { hash }, verifiedEvidenceRefs: [hash],
  });
  assert.equal(JSON.stringify(contract).includes('SECRET-BLOCKED'), false);
});

test('evidence references are accepted only when server-verified, never by shape alone', () => {
  const mapped = mapAiOutput({
    product: 'firewall', operation: 'trial-explanation',
    value: { explanation: 'شرح', recommendation: 'راجع' },
    evidenceReferences: [hash, otherHash], verifiedEvidenceRefs: [hash],
  });
  assert.deepEqual(mapped.evidence_references, [hash]);
  assert.throws(() => buildIntelligenceContract({
    operationId: uuid, correlationId: uuid, product: 'firewall', operation: 'trial-explanation', status: 'COMPLETED',
    deterministicResult: { action: 'ALLOW' },
    aiOutput: aiOutputSchema.parse({ ...mapped, evidence_references: [otherHash] }),
    policy: { decision: 'ALLOW', policy_version: 'v', requires_human_review: false },
    inference, evidence: { hash }, verifiedEvidenceRefs: [hash],
  }), { code: 'EVIDENCE_REFERENCE_UNVERIFIED' });
  const rich = buildRichOutput({
    product: 'firewall', operation: 'trial-explanation', status: 'COMPLETED',
    aiOutput: { ...aiBase, evidence_references: [otherHash, hash], recommendations: [] },
    deterministicResult: { action: 'ALLOW', findings: [{ name: 'x', severity: 'low', spans: [[0, 1]] }] },
    verifiedEvidenceRefs: [hash],
  });
  assert.equal(JSON.stringify(rich).includes(otherHash), false);
  assert.ok(rich.blocks.some(block => block.type === 'threat_finding' && block.evidence_refs.includes(hash)));
});

test('table rows must match columns and technical content preserves operators', () => {
  assert.equal(richBlockSchema.safeParse({ type: 'table', columns: ['a', 'b'], rows: [['1']] }).success, false);
  assert.equal(richBlockSchema.safeParse({ type: 'table', columns: ['a', 'b'], rows: [['1', '2']] }).success, true);
  assert.equal(richBlockSchema.safeParse({ type: 'comparison_table', columns: ['a', 'b'], rows: [['1']] }).success, false);
  const code = buildRichOutput({
    product: 'secure-chat', operation: 'trial-completion', status: 'COMPLETED',
    aiOutput: {
      ...aiBase,
      rich_blocks: [
        { type: 'code_block', language: 'js', code: 'if (a < b && c > d) return "javascript: safe";' },
        { type: 'math_expression', expression: 'likelihood * impact <= 9' },
      ],
    },
    deterministicResult: { decision: 'ALLOW' }, verifiedEvidenceRefs: [hash],
  });
  const codeBlock = code.blocks.find(block => block.type === 'code_block');
  assert.ok(codeBlock.code.includes('a < b && c > d'));
  const math = code.blocks.find(block => block.type === 'math_expression');
  assert.ok(math.expression.includes('<= 9'));
  assert.equal(richBlockSchema.safeParse({
    type: 'redaction_comparison', action: 'ALLOW', redactions: [], safe_excerpt: 'leak',
  }).success, false);
});

test('each product produces its specialized generative output components', () => {
  const firewall = buildRichOutput({
    product: 'firewall', operation: 'trial-explanation', status: 'COMPLETED',
    aiOutput: aiBase,
    deterministicResult: {
      action: 'REDACT', rule_id: 'email', rule_version: 1, reason: 'بريد',
      findings: [{ name: 'بريد إلكتروني', rule_id: 'email', rule_version: 1, severity: 'med', spans: [[0, 5], [10, 15]] }],
    },
    verifiedEvidenceRefs: [hash],
  });
  const firewallTypes = firewall.blocks.map(block => block.type);
  for (const type of ['threat_finding', 'redaction_comparison', 'metric_group', 'expandable_details', 'prioritized_recommendations', 'evidence_citations']) {
    assert.ok(firewallTypes.includes(type), type);
  }

  const risk = buildRichOutput({
    product: 'risk-engine', operation: 'trial-explanation', status: 'COMPLETED',
    aiOutput: aiBase,
    deterministicResult: {
      likelihood: 3, impact: 3, score: 9, risk_level: 'HIGH', residual_level: 'MEDIUM',
      residual_likelihood: 2, residual_impact: 2, controls: 'ضوابط مسجلة', effectiveness: 'جزئية',
      treatment: 'تقليل', method_version: 'draft-likelihood-impact-v1',
    },
    verifiedEvidenceRefs: [hash],
  });
  const riskTypes = risk.blocks.map(block => block.type);
  for (const type of ['risk_matrix', 'risk_comparison', 'metric_group', 'control_cards', 'prioritized_recommendations', 'expandable_details']) {
    assert.ok(riskTypes.includes(type), type);
  }
  const matrix = risk.blocks.find(block => block.type === 'risk_matrix');
  assert.equal(matrix.points.length, 2);

  const human = buildRichOutput({
    product: 'human-gate', operation: 'trial-advisory', status: 'COMPLETED',
    aiOutput: aiBase,
    deterministicResult: { status: 'PENDING', risk_level: 'HIGH', score: 9, residual_level: 'HIGH', firewall_action: 'ESCALATE' },
    verifiedEvidenceRefs: [hash],
  });
  const humanTypes = human.blocks.map(block => block.type);
  for (const type of ['decision_comparison', 'evidence_gap', 'review_questions', 'prioritized_recommendations']) {
    assert.ok(humanTypes.includes(type), type);
  }
  assert.ok(!humanTypes.includes('checklist'));
  const decision = human.blocks.find(block => block.type === 'decision_comparison');
  assert.equal(decision.recommended, null);
  assert.match(decision.authority_note, /البشري/);

  const eventRow = {
    id: uuid, sequence_no: 4, event_type: 'approval.decided', hash,
    created_at: '2026-12-16T10:00:00.000Z',
    payload: { approval_id: uuid, workflow_id: uuid, correlation_id: uuid, assessment_id: uuid },
  };
  const ledger = buildRichOutput({
    product: 'ledger', operation: 'trial-explanation', status: 'COMPLETED',
    aiOutput: aiBase,
    deterministicResult: {
      category: 'approval', event: eventRow, integrity: { state: 'VERIFIED', reason: 'CHAIN_MATCH', head: hash, checked: 4 },
      related: [{ product: 'kernel', operation: 'workflow', label: 'مسار العمل المرتبط', workflow_id: uuid }],
    },
    verifiedEvidenceRefs: [hash],
  });
  const ledgerTypes = ledger.blocks.map(block => block.type);
  for (const type of ['event_timeline', 'evidence_graph', 'expandable_details', 'evidence_gap', 'markdown_section', 'related_operations']) {
    assert.ok(ledgerTypes.includes(type), type);
  }

  const chat = buildRichOutput({
    product: 'secure-chat', operation: 'trial-completion', status: 'COMPLETED',
    aiOutput: {
      ...aiBase,
      rich_blocks: [
        { type: 'markdown_section', heading: 'مقارنة', paragraphs: ['نص'] },
        { type: 'comparison_table', columns: ['أ', 'ب'], rows: [['1', '2']] },
      ],
    },
    deterministicResult: { decision: 'ALLOW', risk_level: 'MEDIUM', output_decision: 'ALLOW' },
    verifiedEvidenceRefs: [hash],
  });
  const chatTypes = chat.blocks.map(block => block.type);
  assert.ok(chatTypes.includes('markdown_section'));
  assert.ok(chatTypes.includes('comparison_table'));
  assert.ok(!chatTypes.includes('risk_matrix'), 'component set follows the question/operation, not a fixed dump');
  assert.ok(SECURE_CHAT_MODEL_BLOCKS.includes('code_block'));
  assert.equal(richOutputSchema.safeParse(chat).success, true);
});
