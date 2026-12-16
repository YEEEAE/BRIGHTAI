// R12.7 — Specialized instruction library, prompt composition and rich output contracts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  promptRegistry, instructionInventory, instructionManifest, composeInstructionPrompt,
  composeInstructionSystem, verifyPromptRegistry,
} from '../src/server/ai/prompt-registry.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
import { buildRichOutput, richOutputSchema } from '../src/server/ai/rich-output.mjs';
import { buildIntelligenceContract, mapAiOutput } from '../src/server/ai/output-contract.mjs';
import { ALLOWED_RENDERER_ACTIONS } from '../src/scripts/ai-response-renderer.ts';

const sharedIds = ['SHARED-IDENTITY', 'SHARED-GOVERNANCE', 'SHARED-SECURITY', 'SHARED-ARABIC', 'SHARED-EVIDENCE', 'SHARED-FORMAT', 'SHARED-CROSS-PRODUCT'];

test('the registry loads shared and product-specific instructions and fails closed', () => {
  assert.equal(verifyPromptRegistry(), true);
  const inventory = instructionInventory();
  for (const id of sharedIds) assert.ok(inventory.some(item => item.id === id), id);
  for (const prefix of ['FW-', 'RE-', 'HG-', 'LD-', 'SC-', 'KN-']) {
    assert.ok(inventory.filter(item => item.id.startsWith(prefix)).length >= 4, prefix);
  }
  assert.ok(inventory.every(item => ['active', 'future'].includes(item.activation) && /^[0-9a-f]{64}$/.test(item.digest) && item.bytes > 300));
  const active = inventory.filter(item => item.activation === 'active');
  const future = inventory.filter(item => item.activation === 'future');
  assert.equal(active.length + future.length, inventory.length);
  assert.ok(active.every(item => item.usedBy.length > 0), 'every active instruction must map to an operation');
  assert.ok(future.every(item => item.usedBy.length === 0), 'future instructions are never composed');
  const manifest = instructionManifest();
  assert.equal(manifest.contract, 'aigas-prompt-registry-v2');
  assert.equal(manifest.activeCount, active.length);
  assert.equal(manifest.futureCount, future.length);
  assert.ok(Object.keys(manifest.operations).length >= 6);
  for (const entry of Object.values(manifest.operations)) {
    assert.match(entry.promptId, /^PROMPT-/);
    assert.match(entry.digest, /^[0-9a-f]{64}$/);
    assert.ok(entry.tokenEstimate < entry.tokenLimit);
    assert.ok(entry.outputContract?.id);
  }
});

test('dynamic composition selects only operation-relevant instructions and is deterministic', () => {
  const firewall = composeInstructionPrompt({ product: 'firewall', operation: 'trial-explanation', context: { action: 'REDACT' } });
  const risk = composeInstructionPrompt({ product: 'risk-engine', operation: 'trial-explanation', context: { likelihood: 2, impact: 3, inherent_level: 'HIGH' } });
  assert.notEqual(firewall.promptId, risk.promptId);
  assert.notEqual(firewall.digest, risk.digest);
  assert.ok(firewall.instructionIds.includes('FW-SECURITY-SUMMARY'));
  assert.ok(!firewall.instructionIds.includes('RE-RISK-ANALYSIS'), 'product instructions must not leak into another product');
  assert.ok(risk.instructionIds.includes('RE-CONTROLS'));
  assert.ok(!risk.instructionIds.includes('FW-SECURITY-SUMMARY'));
  assert.ok(firewall.system.includes(`<!-- prompt:${firewall.promptId}@${firewall.version}`));
  assert.equal(firewall.system, composeInstructionPrompt({ product: 'firewall', operation: 'trial-explanation', context: { action: 'ALLOW' } }).system);
  assert.equal(promptRegistry.instructions.size > firewall.instructionIds.length, true, 'the full library is never sent');
});

test('missing required context and unregistered operations fail closed', () => {
  assert.throws(() => composeInstructionPrompt({ product: 'firewall', operation: 'trial-explanation', context: {} }),
    { code: 'PROMPT_CONTEXT_INCOMPLETE' });
  assert.throws(() => composeInstructionPrompt({ product: 'firewall', operation: 'unknown', context: {} }),
    { code: 'PROMPT_NOT_REGISTERED' });
  assert.throws(() => composeInstructionSystem({ product: 'unknown', operation: 'trial-explanation' }),
    { code: 'PROMPT_NOT_REGISTERED' });
});

test('every synthetic scenario system prompt is the composed instruction plus bounded task', () => {
  const neutral = Symbol.for('test');
  void neutral;
  for (const [product, operation, scenarioId, parameters] of [
    ['firewall', 'trial-explanation', 'firewall-explanation-v1', { action: 'ALLOW' }],
    ['risk-engine', 'trial-explanation', 'risk-explanation-v1', { likelihood: 2, impact: 3, inherent_level: 'HIGH', residual_level: 'MEDIUM' }],
    ['human-gate', 'trial-advisory', 'human-gate-advisory-v1', { risk_level: 'HIGH', score: 9, residual_level: null, seeded: false }],
    ['ledger', 'trial-explanation', 'ledger-explanation-v1', { category: 'approval' }],
    ['secure-chat', 'trial-completion', 'secure-chat-topics-v1', { topic: 'governance', detail: 'brief' }],
  ]) {
    const request = buildSyntheticRequest({ product, operation, scenarioId, parameters });
    const composed = composeInstructionSystem({ product, operation });
    assert.ok(request.messages[0].content.startsWith(composed.system), product);
    assert.match(request.messages[0].content, /## Scenario task/);
    assert.equal(request.provenance.promptId, composed.promptId);
    assert.equal(request.provenance.promptDigest, composed.digest);
  }
});

test('rich output is built from server data, sanitized and schema-valid', () => {
  const firewall = buildRichOutput({
    product: 'firewall', operation: 'trial-explanation', status: 'COMPLETED',
    aiOutput: {
      summary_ar: 'ملخص <script>alert(1)</script> آمن', findings: [], reason_codes: [],
      recommendations: ['راجع النص'], limitations: ['حد'], evidence_references: ['a'.repeat(64)],
    },
    deterministicResult: { action: 'BLOCK' },
  });
  assert.equal(richOutputSchema.safeParse(firewall).success, true);
  assert.equal(firewall.blocks[0].type, 'summary');
  const finding = firewall.blocks.find(block => block.type === 'finding');
  assert.equal(finding.severity, 'high');
  assert.equal(JSON.stringify(firewall).includes('<script>'), false);
  assert.equal(JSON.stringify(firewall).includes('javascript:'), false);

  const risk = buildRichOutput({
    product: 'risk-engine', operation: 'trial-explanation', status: 'COMPLETED',
    aiOutput: { summary_ar: 'شرح', findings: [], reason_codes: [], recommendations: ['ضابط'], limitations: [], evidence_references: [] },
    deterministicResult: { likelihood: 2, impact: 3, risk_level: 'HIGH', score: 6 },
  });
  const metrics = risk.blocks.find(block => block.type === 'metric_group');
  assert.ok(metrics.metrics.some(item => item.label === 'الاحتمالية' && item.value === '2'));
  assert.ok(metrics.metrics.some(item => item.label === 'مستوى الخطر الكامن' && item.value === 'HIGH'));
  assert.ok(risk.blocks.some(block => block.type === 'risk_matrix'));
  assert.ok(risk.blocks.some(block => block.type === 'control_cards'));
});

test('the unified contract carries the validated rich presentation and the renderer is safe', () => {
  const uuid = '11111111-1111-4111-8111-111111111111';
  const inferenceId = '22222222-2222-4222-8222-222222222222';
  const hash = 'b'.repeat(64);
  const aiOutput = mapAiOutput({
    product: 'human-gate', operation: 'trial-advisory',
    value: { recommendation: 'توصية', considerations: 'اعتبار' }, evidenceReferences: [hash],
    verifiedEvidenceRefs: [hash],
  });
  const contract = buildIntelligenceContract({
    operationId: uuid, correlationId: uuid, workflowId: null,
    product: 'human-gate', operation: 'trial-advisory', status: 'COMPLETED',
    deterministicResult: { status: 'PENDING', risk_level: 'HIGH', score: 9 },
    aiOutput,
    policy: { decision: 'ADVISORY_ONLY', policy_version: 'human-gate-v1', requires_human_review: true },
    inference: { provider: 'groq', requestedModel: 'qwen/qwen3.8-27b', servedModel: 'qwen/qwen3.8-27b', inferenceId, latencyMs: 500, inputTokens: 100, outputTokens: 50, validation: 'PASSED' },
    evidence: { hash },
    verifiedEvidenceRefs: [hash],
  });
  assert.equal(contract.rich_output.schema_version, '2.0');
  assert.ok(contract.rich_output.blocks.some(block => block.type === 'decision_comparison'));
  assert.ok(contract.rich_output.blocks.some(block => block.type === 'review_questions'));
  assert.ok(!contract.rich_output.blocks.some(block => block.type === 'checklist'), 'static generic checklist is replaced by case-specific output');
  assert.deepEqual(ALLOWED_RENDERER_ACTIONS, ['copy_text']);
});
