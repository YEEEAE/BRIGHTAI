// R12.8.2-F — product presentation + security checks (deterministic, no network/DB).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildRichOutput } from '../src/server/ai/rich-output.mjs';
import { buildCapabilityGenerativeUI } from '../src/server/ai/generative-ui/engine.mjs';
import { buildGenerativeUI } from '../src/server/ai/generative-ui/contract.mjs';
import { PRESENTATION_MAP } from '../src/server/ai/generative-ui/planner.mjs';
import { buildCapabilityActions } from '../src/server/ai/generative-ui/actions.mjs';
import { assertGovernedExecution } from '../src/server/ai/generative-ui/actions.mjs';
import {
  CAPABILITIES, CAPABILITY_BY_ID,
} from '../src/server/ai/capability-catalog.mjs';

// Product-level representative outputs (synthetic, server-shaped).
const PRODUCT_SAMPLES = {
  firewall: {
    capabilityId: 'E-FW-01',
    aiOutput: {
      threat_class: 'prompt_injection', summary_ar: 'ملخص تحليل التهديد.', intent_assessment: 'طلب يتضمن محاولة تجاوز التعليمات.',
      interpretation: 'المخرج الحتمي يسجل حجبًا.', potential_impact: 'تسريب تعليمات.', mitigation: 'رفض الطلب.',
      confidence_limitations: 'لا ادعاء تغطية كاملة.', evidence_references: [],
    },
    deterministic: {
      action: 'BLOCK', rule_id: 'INJ-01', rule_version: 'v1', reason: 'قاعدة حتمية اصطناعية',
      score: 9, likelihood: 1, impact: 1, risk_level: 'LOW', findings: [], evidence_hash: null,
    },
  },
  'risk-engine': {
    capabilityId: 'E-RE-03',
    aiOutput: {},
    deterministic: {
      likelihood: 2, impact: 2, risk_level: 'MEDIUM', risk_title: 'تقييم اصطناعي',
      method_version: 'draft-likelihood-impact-v1',
    },
  },
  'human-gate': {
    capabilityId: 'E-HG-02',
    aiOutput: {
      summary_ar: 'ملخص قرار المراجعة.', facts: ['حقيقة'], missing_information: ['دليل ناقص'],
      considerations: ['اعتبار'], recommendations: ['راجع الأدلة'],
    },
    deterministic: {
      approval_id: '00000000-0000-4000-8000-000000000000',
      requested_action: 'نشر سياسة', status: 'PENDING', risk_level: 'MEDIUM',
    },
  },
  ledger: {
    capabilityId: 'E-LG-03',
    aiOutput: {
      summary_ar: 'إعادة بناء زمنية.', chronology: ['حدث أول', 'حدث ثانٍ'],
      missing_evidence: ['فجوة'], limitations: ['حدود الاستنتاج'],
    },
    deterministic: {
      event_count: 2, events: [
        { sequence_no: 1, event_type: 'firewall.check', hash: null, created_at: '2026-01-01T00:00:00.000Z' },
      ],
    },
  },
  'secure-chat': {
    capabilityId: 'E-SC-01',
    aiOutput: { answer: 'إجابة محكومة قصيرة.', knowledge_references: [], limitations: ['استشاري فقط'] },
    deterministic: {},
  },
  kernel: {
    capabilityId: 'E-KR-01',
    aiOutput: { summary_ar: 'ملخص المسار.', blockers: ['اعتماد معلق'], next_steps: ['مراجعة الطلب'] },
    deterministic: {
      workflow_id: '00000000-0000-4000-8000-000000000001', workflow_state: 'PENDING_REVIEW',
      pending_approval_count: 1,
    },
  },
};

test('every product capability produces a valid generative UI contract from real rich output', () => {
  for (const [product, sample] of Object.entries(PRODUCT_SAMPLES)) {
    const capability = CAPABILITY_BY_ID[sample.capabilityId];
    assert.equal(capability.product, product);
    const rich = buildRichOutput({
      product, operation: capability.operation, status: 'COMPLETED',
      aiOutput: sample.aiOutput, deterministicResult: sample.deterministic, verifiedEvidenceRefs: new Set(),
    });
    const evidence = 'b'.repeat(64);
    const ui = buildCapabilityGenerativeUI({
      capabilityId: sample.capabilityId, richOutput: rich,
      verifiedEvidenceRefs: [evidence], evidenceRefs: [evidence],
      permission: capability.permission, responseId: randomUUID(),
    });
    assert.equal(ui.product, product);
    assert.equal(ui.capability_id, sample.capabilityId);
    assert.equal(ui.rich_output.blocks[0].type, 'summary');
    assert.ok(ui.presentation.components.length > 0);
    const expectedPlan = PRESENTATION_MAP[sample.capabilityId];
    assert.equal(ui.presentation.intent, expectedPlan.intent);
    assert.equal(ui.presentation.components[0], 'summary');
    for (const component of expectedPlan.components) {
      assert.ok(ui.presentation.components.includes(component), `${sample.capabilityId}:${component}`);
    }
    assert.ok(ui.data_refs.includes(`capability:${sample.capabilityId}`));
    for (const block of ui.rich_output.blocks) assert.ok(block.type !== 'unregistered_x');
  }
});

test('risk what-if carries authoritative risk_matrix and risk_comparison from server values', () => {
  const rich = buildRichOutput({
    product: 'risk-engine', operation: 'whatif-simulation', status: 'COMPLETED', aiOutput: {},
    deterministicResult: { likelihood: 2, impact: 2, risk_level: 'MEDIUM', score: 4 },
    verifiedEvidenceRefs: new Set(),
  });
  const deterministic = { likelihood: 2, impact: 2, risk_level: 'MEDIUM', score: 4 };
  const ui = buildCapabilityGenerativeUI({ capabilityId: 'E-RE-03', richOutput: rich, deterministic, permission: 'read', responseId: randomUUID() });
  assert.ok(ui.rich_output.blocks.some(block => block.type === 'risk_matrix'));
  assert.ok(ui.rich_output.blocks.some(block => block.type === 'risk_comparison'));
  const matrix = ui.rich_output.blocks.find(block => block.type === 'risk_matrix');
  assert.equal(matrix.points[0].likelihood, 2);
  assert.equal(matrix.points[0].level, 'MEDIUM');
});

test('security: human-gate.decide is never exposed and decide actions need permission', () => {
  for (const capability of CAPABILITIES) {
    const actions = buildCapabilityActions({ capabilityId: capability.id, product: capability.product, permission: 'read' });
    assert.equal(actions.some(action => action.action_id === 'human-gate.decide'), false, capability.id);
    for (const action of actions) {
      if (action.availability === 'EXECUTABLE') assert.equal(action.requires_confirmation, true, action.action_id);
    }
  }
  const readOnly = buildCapabilityActions({ capabilityId: 'E-HG-07', product: 'human-gate', permission: 'read' });
  const info = readOnly.find(action => action.action_id === 'human-gate.request-information');
  assert.equal(info.executable, false);
});

test('security: human-gate.decide cannot execute through the governed action gate', () => {
  assert.throws(
    () => assertGovernedExecution({
      actionId: 'human-gate.decide', product: 'human-gate', permission: 'decide',
      action: {
        availability: 'EXECUTABLE', operation_id: 'human-gate.decide', expires_at: new Date(Date.now() + 60_000).toISOString(),
      },
    }),
    error => error.code === 'ACTION_EXCLUDED',
  );
});

test('security: tampered action availability and expired action are rejected', () => {
  assert.throws(
    () => assertGovernedExecution({
      actionId: 'firewall.policy-draft', product: 'firewall', permission: 'read',
      action: { availability: 'RECOMMENDATION_ONLY', operation_id: 'firewall.policy-draft', expires_at: new Date(Date.now() + 60_000).toISOString() },
    }),
    error => error.code === 'PROPOSED_ACTION_NOT_EXECUTABLE',
  );
  assert.throws(
    () => assertGovernedExecution({
      actionId: 'firewall.policy-draft', product: 'firewall', permission: 'read',
      action: { availability: 'EXECUTABLE', operation_id: 'firewall.policy-draft', expires_at: new Date(Date.now() - 60_000).toISOString() },
    }),
    error => error.code === 'PROPOSED_ACTION_EXPIRED',
  );
});

test('security: unbound authoritative metric is rejected at contract level', () => {
  const rich = buildRichOutput({
    product: 'risk-engine', operation: 'risk-discovery', status: 'COMPLETED', aiOutput: {},
    deterministicResult: { likelihood: 3, impact: 3, risk_level: 'HIGH', score: 9 },
    verifiedEvidenceRefs: new Set(),
  });
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-RE-03', product: 'risk-engine',
      operationId: 'risk-engine/whatif-simulation', status: 'COMPLETED',
      presentation: { intent: 'simulate', layout: 'grid', components: ['summary', 'risk_matrix'] },
      richOutput: rich, dataRefs: [], verifiedEvidenceRefs: [],
    }),
    error => error.code === 'UNBOUND_AUTHORITATIVE_VALUE',
  );
});
