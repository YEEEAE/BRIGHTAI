// R12.8.2-F.1 — runtime closure unit tests for the adaptive Generative UI layer:
// adaptive planning (F-01), field-level authoritative binding (F-02), governed
// action state (F-03), registry count derivation (F-05), form hardening and
// honest restricted fallbacks.

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  buildGenerativeUI, resolveGovernedAction, GENERATIVE_UI_LIMITS, AUTHORITATIVE_BLOCK_TYPES,
  blockEvidenceHashes,
} from '../src/server/ai/generative-ui/contract.mjs';
import {
  planPresentation, composeBlocks, deriveDataShape, REGISTERED_COMPONENT_COUNT, PRESENTATION_MAP,
} from '../src/server/ai/generative-ui/planner.mjs';
import { COMPONENT_REGISTRY, REGISTERED_COMPONENT_TYPES } from '../src/server/ai/generative-ui/registry.mjs';
import {
  augmentDeterministicRichOutput, deriveDataBindings, sanitizeAuthoritativeBlocks,
  buildCapabilityGenerativeUI, buildOperationGenerativeUI, buildRestrictedGenerativeUI,
  operationCapabilityId,
} from '../src/server/ai/generative-ui/engine.mjs';
import { buildCapabilityActions, assertGovernedExecution, EXCLUDED_ACTIONS } from '../src/server/ai/generative-ui/actions.mjs';
import { formValuesToBody } from '../src/server/ai/generative-ui/capability-forms.mjs';
import { richOutputSchema, RICH_OUTPUT_VERSION } from '../src/server/ai/rich-output.mjs';
import { assertRegisteredComponent } from '../src/server/ai/generative-ui/registry.mjs';

const baseRich = {
  schema_version: RICH_OUTPUT_VERSION,
  title: 'عرض',
  summary: 'ملخص',
  blocks: [{ type: 'summary', text: 'ملخص' }],
  limitations: [],
};
const presentation = { intent: 'simulate', layout: 'grid', components: ['summary', 'risk_matrix'] };

function whatIfOutput() {
  return {
    contract: 'aigas-deterministic-capability-v1',
    baseline: { likelihood: 2, impact: 2, score: 4, risk_level: 'MEDIUM' },
    proposed: { likelihood: 1, impact: 2, score: 2, risk_level: 'LOW' },
    delta: -2,
    sensitivity: [{ likelihood: 1, impact: 1, score: 1, risk_level: 'LOW' }],
    control_effectiveness_applied: false,
    control_effectiveness_hint: 'NONE',
    advisory_note: 'المحاكاة لا تغيّر التقييم الرسمي.',
    modelUsed: false,
  };
}

test('F-05: registered component count derives from the actual registry', () => {
  assert.equal(REGISTERED_COMPONENT_COUNT, Object.keys(COMPONENT_REGISTRY).length);
  assert.equal(REGISTERED_COMPONENT_COUNT, REGISTERED_COMPONENT_TYPES.length);
  assert.equal(REGISTERED_COMPONENT_COUNT, 33);
  // every component referenced by the presentation map exists in the registry
  for (const [capabilityId, entry] of Object.entries(PRESENTATION_MAP)) {
    for (const component of entry.components) {
      assert.doesNotThrow(() => assertRegisteredComponent(component), `${capabilityId}:${component}`);
    }
  }
});

test('F-01: planner adapts to the actual data shape instead of static mapping only', () => {
  // graph layout requested by the static map, but the response has no graph.
  const shapeNoGraph = deriveDataShape({ blocks: [{ type: 'summary', text: 'م' }, { type: 'key_values', items: [{ label: 'أ', value: '1' }] }] });
  assert.equal(shapeNoGraph.hasGraph, false);
  const adapted = planPresentation({ capabilityId: 'E-LG-04', product: 'ledger', dataShape: shapeNoGraph });
  assert.equal(adapted.layout, 'summary_detail');

  // timeline layout kept when the response really contains a timeline.
  const shapeTimeline = deriveDataShape({ blocks: [
    { type: 'summary', text: 'م' },
    { type: 'event_timeline', events: [{ id: 'e1', timestamp: '2026-01-01T00:00:00Z', label: 'حدث', summary: 'نص', kind: 'event' }] },
  ] });
  assert.equal(shapeTimeline.hasTimeline, true);
  const timeline = planPresentation({ capabilityId: 'E-FW-04', product: 'firewall', dataShape: shapeTimeline });
  assert.equal(timeline.layout, 'timeline_detail');

  // sparse / empty payload degrades to honest single column summary.
  const empty = deriveDataShape({ blocks: [{ type: 'summary', text: 'م' }] });
  assert.equal(empty.empty, true);
  const sparse = planPresentation({ capabilityId: 'E-RE-03', product: 'risk-engine', dataShape: empty });
  assert.equal(sparse.layout, 'single_column');
  assert.equal(sparse.intent, 'explain');
  assert.deepEqual(sparse.components, ['summary']);

  // actual block types present are included in the plan (bounded, deterministic).
  const gridShape = deriveDataShape({ blocks: [
    { type: 'summary', text: 'م' },
    { type: 'risk_matrix', title: 'مصفوفة', scale: 3, points: [] },
    { type: 'key_values', items: [{ label: 'أ', value: '1' }] },
  ] });
  const grid = planPresentation({ capabilityId: 'E-RE-03', product: 'risk-engine', dataShape: gridShape });
  assert.equal(grid.layout, 'grid');
  assert.ok(grid.components.includes('key_values'));
  assert.deepEqual(grid, planPresentation({ capabilityId: 'E-RE-03', product: 'risk-engine', dataShape: gridShape }));
});

test('F-01: composition never drops limitations when the block budget is tight', () => {
  const blocks = [
    { type: 'summary', text: 'م' },
    { type: 'key_values', items: [{ label: 'أ', value: '1' }] },
    { type: 'key_values', items: [{ label: 'ب', value: '2' }] },
    { type: 'key_values', items: [{ label: 'ج', value: '3' }] },
    { type: 'limitations', items: ['حد مهم'] },
  ];
  const bounded = composeBlocks({ components: ['summary', 'key_values'], blocks, limit: 3 });
  assert.equal(bounded.length, 3);
  assert.equal(bounded[0].type, 'summary');
  assert.equal(bounded[bounded.length - 1].type, 'limitations');
  // default budget keeps 28
  const many = composeBlocks({ components: ['key_values'], blocks: [{ type: 'summary', text: 'م' }, ...Array.from({ length: 40 }, () => ({ type: 'key_values', items: [{ label: 'أ', value: '1' }] })), { type: 'limitations', items: ['حد'] }] });
  assert.equal(many.length, GENERATIVE_UI_LIMITS.maxBlocks);
  assert.equal(many[0].type, 'summary');
  assert.equal(many[many.length - 1].type, 'limitations');
});

test('F-02: derived bindings validate deterministic what-if output field-by-field', () => {
  const output = whatIfOutput();
  const augmented = augmentDeterministicRichOutput({ rich: baseRich, output });
  assert.ok(augmented.blocks.some(block => block.type === 'risk_matrix'));
  const bindings = deriveDataBindings({ product: 'risk-engine', sourceId: 'E-RE-03', deterministic: {}, output });
  assert.ok(bindings.some(binding => binding.path === 'baseline.likelihood' && binding.group === 'baseline'));
  assert.ok(bindings.some(binding => binding.path === 'proposed.risk_level' && binding.group === 'proposed'));
  const ui = buildCapabilityGenerativeUI({
    capabilityId: 'E-RE-03', richOutput: augmented, deterministic: {}, output, permission: 'read',
  });
  assert.equal(ui.rich_output.blocks.some(block => block.type === 'risk_matrix'), true);
  assert.equal(ui.rich_output.blocks.some(block => block.type === 'risk_comparison'), true);
  assert.ok(ui.data_bindings.length > 0);
  assert.ok(ui.data_refs.some(ref => ref.startsWith('binding:baseline.likelihood')));
});

test('F-02: a tampered AI metric is removed instead of displayed, with an honest limitation', () => {
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'metric_group', title: 'مؤشرات', metrics: [{ label: 'درجة', value: '87', hint: 'مفبركة' }] },
    ],
  };
  const bindings = deriveDataBindings({ product: 'risk-engine', sourceId: 'E-RE-03', deterministic: { score: 4 } });
  const sanitized = sanitizeAuthoritativeBlocks({ richOutput: rich, bindings, product: 'risk-engine' });
  assert.equal(sanitized.removed, 1);
  assert.equal(sanitized.richOutput.blocks.some(block => block.type === 'metric_group'), false);
  assert.equal(sanitized.limitations.length, 1);
  // the engine surfaces the honest limitation on the contract.
  const ui = buildCapabilityGenerativeUI({
    capabilityId: 'E-RE-02', richOutput: rich, deterministic: { score: 4 }, permission: 'read',
  });
  assert.equal(ui.rich_output.blocks.some(block => block.type === 'metric_group'), false);
  assert.ok(ui.limitations.some(item => item.includes('غير مرتبطة بمصدر بيانات')));
});

test('F-02: bound deterministic metric_group and composite values are accepted', () => {
  const deterministic = {
    score: 6, risk_level: 'HIGH', likelihood: 2, impact: 3, residual_level: 'MEDIUM',
    residual_likelihood: 1, residual_impact: 3, firewall_action: 'BLOCK',
  };
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'metric_group', title: 'مؤشرات', metrics: [
        { label: 'مستوى الخطر الكامن', value: 'HIGH' },
        { label: 'الدرجة', value: '6' },
        { label: 'الاحتمالية', value: '2' },
        { label: 'الأثر', value: '3' },
        { label: 'مستوى الخطر المتبقي', value: 'MEDIUM' },
        { label: 'إجراء جدار الحماية المرتبط', value: 'BLOCK' },
        { label: 'الاحتمالية', value: '—' },
      ] },
    ],
  };
  const ui = buildCapabilityGenerativeUI({ capabilityId: 'E-RE-02', richOutput: rich, deterministic, permission: 'read' });
  assert.equal(ui.rich_output.blocks.some(block => block.type === 'metric_group'), true);
});

test('F-02: composite kernel metrics verify against their exact semantics', () => {
  const deterministic = {
    workflow_state: 'ACTIVE', workflow_kind: 'firewall-risk-review', terminal: false, step_count: 2,
    pending_approval_count: 1, approval_count: 1, ledger_event_count: 3, product_origins: ['firewall'],
    firewall_actions: ['BLOCK'], assessment_count: 1, highest_risk_level: 'HIGH', highest_risk_score: 6,
  };
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'metric_group', title: 'مسار العمل', metrics: [
        { label: 'حالة مسار العمل', value: 'ACTIVE' },
        { label: 'نهائي', value: 'لا' },
        { label: 'المنتجات المرتبطة', value: 'firewall' },
        { label: 'أعلى مستوى خطر', value: 'HIGH · 6/9' },
        { label: 'طلبات المراجعة', value: '1 (قيد الانتظار: 1)' },
        { label: 'أحداث الدليل', value: '3' },
      ] },
    ],
  };
  const ui = buildCapabilityGenerativeUI({ capabilityId: 'E-KR-01', richOutput: rich, deterministic, permission: 'read' });
  assert.equal(ui.rich_output.blocks.some(block => block.type === 'metric_group'), true);
  assert.equal(ui.data_bindings.some(binding => binding.semantic === 'risk.scale.max' && binding.value === 9), true);
});

test('F-02: nested hash evidence refs inside blocks must be verified', () => {
  const hash = 'b'.repeat(64);
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'evidence', references: [hash] },
    ],
  };
  assert.deepEqual(blockEvidenceHashes(rich.blocks), [hash]);
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-LG-02', product: 'ledger', operationId: 'ledger/trial-explanation',
      presentation: { intent: 'analyze', layout: 'summary_detail', components: ['summary', 'evidence'] },
      richOutput: rich, verifiedEvidenceRefs: [],
    }),
    error => error.code === 'EVIDENCE_REFERENCE_UNVERIFIED',
  );
  const ok = buildGenerativeUI({
    responseId: randomUUID(), capabilityId: 'E-LG-02', product: 'ledger', operationId: 'ledger/trial-explanation',
    presentation: { intent: 'analyze', layout: 'summary_detail', components: ['summary', 'evidence'] },
    richOutput: rich, verifiedEvidenceRefs: [hash],
  });
  assert.equal(ok.rich_output.blocks.length, 2);
});

test('F-03: non-completed responses never expose executable actions', () => {
  const actions = buildCapabilityActions({ capabilityId: 'E-FW-01', product: 'firewall', permission: 'read', status: 'BLOCKED' });
  assert.ok(actions.length > 0);
  for (const action of actions) {
    assert.equal(action.executable, false);
    assert.equal(action.availability, 'RECOMMENDATION_ONLY');
  }
  const rich = { ...baseRich };
  const ui = buildCapabilityGenerativeUI({ capabilityId: 'E-FW-01', richOutput: rich, deterministic: {}, status: 'BLOCKED', permission: 'read' });
  for (const action of ui.actions) assert.equal(action.executable, false);
  assert.equal(ui.presentation.layout, 'single_column');
});

test('F-03: action resolution never upgrades a downgrade and enforces identity/permission/confirmation', () => {
  const downgraded = resolveGovernedAction({
    actionId: 'firewall.policy-draft', product: 'firewall', label: 'مسودة', reason: 'سبب',
    permission: 'read', availability: 'RECOMMENDATION_ONLY', executable: true,
  });
  assert.equal(downgraded.executable, false);
  assert.equal(downgraded.availability, 'RECOMMENDATION_ONLY');

  const needDecide = resolveGovernedAction({
    actionId: 'human-gate.request-information', product: 'human-gate', label: 'طلب معلومات', reason: 'سبب',
    permission: 'read', availability: 'EXECUTABLE',
  });
  assert.equal(needDecide.executable, false);

  const executable = resolveGovernedAction({
    actionId: 'human-gate.request-information', product: 'human-gate', label: 'طلب معلومات', reason: 'سبب',
    permission: 'decide', availability: 'EXECUTABLE',
  });
  assert.equal(executable.executable, true);
  assert.equal(executable.requires_confirmation, true);

  assert.throws(() => resolveGovernedAction({
    actionId: 'human-gate.decide', product: 'human-gate', label: 'قرار', reason: 'سبب', permission: 'decide',
  }), error => error.code === 'ACTION_NOT_ALLOWED');

  const action = {
    operation_id: 'firewall.policy-draft', product: 'firewall', availability: 'EXECUTABLE',
    expires_at: new Date(Date.now() + 60_000).toISOString(), requires_confirmation: true,
  };
  assert.throws(() => assertGovernedExecution({
    actionId: 'risk-engine.assess', product: 'firewall', permission: 'read', action,
  }), error => error.code === 'ACTION_IDENTITY_MISMATCH');
  assert.throws(() => assertGovernedExecution({
    actionId: 'firewall.policy-draft', product: 'firewall', permission: 'read', action,
  }), error => error.code === 'ACTION_CONFIRMATION_REQUIRED');
  assert.doesNotThrow(() => assertGovernedExecution({
    actionId: 'firewall.policy-draft', product: 'firewall', permission: 'read', action, confirmed: true,
  }));
  assert.ok(EXCLUDED_ACTIONS.includes('human-gate.decide'));
});

test('F-06: form value conversion rejects prototype-polluting path segments', () => {
  assert.throws(() => formValuesToBody({ '__proto__.polluted': 'x' }), error => error.code === 'FORM_FIELD_NAME_FORBIDDEN');
  assert.throws(() => formValuesToBody({ 'constructor.prototype.x': 'x' }), error => error.code === 'FORM_FIELD_NAME_FORBIDDEN');
  assert.throws(() => formValuesToBody({ 'a.b.c.d': 'x' }), error => error.code === 'FORM_FIELD_NAME_FORBIDDEN');
  assert.deepEqual(formValuesToBody({ resource_id: 'r1' }), { resource_id: 'r1' });
});

test('operation builder maps advisory operations and falls back honestly when unavailable', () => {
  assert.equal(operationCapabilityId('firewall', 'trial-explanation'), 'E-FW-01');
  assert.equal(operationCapabilityId('kernel', 'workflow-summary'), 'E-KR-01');
  const ui = buildOperationGenerativeUI({
    product: 'kernel', operation: 'workflow-summary', richOutput: baseRich, deterministic: {},
  });
  assert.equal(ui.capability_id, 'E-KR-01');
  assert.equal(ui.contract, 'aigas-generative-ui-v1');
  assert.equal(ui.presentation.layout, 'single_column');
  for (const action of ui.actions) assert.equal(action.executable, false);

  const restricted = buildRestrictedGenerativeUI({ product: 'ledger', operation: 'trial-explanation', reasonCode: 'AUTHORITATIVE_VALUE_UNVERIFIED' });
  assert.equal(restricted.status, 'RESTRICTED');
  assert.equal(restricted.actions.length, 0);
  assert.equal(restricted.rich_output.blocks.length, 1);
  assert.ok(restricted.limitations.some(item => item.includes('AUTHORITATIVE_VALUE_UNVERIFIED')));
});

test('AUTHORITATIVE_BLOCK_TYPES covers every numeric visual block', () => {
  for (const type of ['risk_matrix', 'risk_comparison', 'metric_group', 'bar_chart', 'line_chart']) {
    assert.ok(AUTHORITATIVE_BLOCK_TYPES.includes(type));
  }
  assert.equal(richOutputSchema.safeParse(baseRich).success, true);
});
