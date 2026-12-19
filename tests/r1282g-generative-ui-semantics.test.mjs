// R12.8.2-G — G.00 closure tests: semantic data binding (F1-01), governed
// action authorization for every permission (F1-02) and binding minimization
// (F1-03).

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  buildGenerativeUI, buildBindingIndex, metricValueBound, authoritativeBlockMismatch,
} from '../src/server/ai/generative-ui/contract.mjs';
import { deriveDataBindings, buildCapabilityGenerativeUI, sanitizeAuthoritativeBlocks } from '../src/server/ai/generative-ui/engine.mjs';
import { buildCapabilityActions, assertGovernedExecution } from '../src/server/ai/generative-ui/actions.mjs';
import { permissionSatisfies, assertActionExecutable, buildProposedAction } from '../src/server/ai/proposed-actions.mjs';
import { RICH_OUTPUT_VERSION } from '../src/server/ai/rich-output.mjs';

const baseRich = {
  schema_version: RICH_OUTPUT_VERSION,
  title: 'عرض',
  summary: 'ملخص',
  blocks: [{ type: 'summary', text: 'ملخص' }],
  limitations: [],
};
const presentation = { intent: 'simulate', layout: 'grid', components: ['summary', 'metric_group'] };

function binding({
  path, semantic, value, valueType = typeof value, group = 'deterministic', product = 'risk-engine',
  field = path.split('.').pop(), unit = null, series = null, category = null, period = null, resourceId = null,
}) {
  return {
    ref: `binding:${path}`, source: 'deterministic', product, source_id: 'E-RE-02', path, field, semantic, group,
    resource_id: resourceId, context: `${product}/capability`, value_type: valueType, value,
    unit, series, category, period,
  };
}

test('F1-01: a trusted number cannot be reused under a different semantic', () => {
  // likelihood is bound to 2; a metric claiming the score is "2" must be rejected.
  const bindings = [
    binding({ path: 'likelihood', semantic: 'risk.likelihood', value: 2 }),
    binding({ path: 'impact', semantic: 'risk.impact', value: 3 }),
    binding({ path: 'score', semantic: 'risk.score', value: 6 }),
    binding({ path: 'risk_level', semantic: 'risk.level', value: 'HIGH' }),
  ];
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'metric_group', title: 'مؤشرات', metrics: [{ label: 'الدرجة', value: '2' }] },
    ],
  };
  assert.throws(() => buildGenerativeUI({
    responseId: randomUUID(), capabilityId: 'E-RE-02', product: 'risk-engine', operationId: 'op',
    presentation, richOutput: rich, dataBindings: bindings,
  }), error => error.code === 'AUTHORITATIVE_VALUE_UNVERIFIED');

  // The same number under its real semantic is accepted.
  const ok = buildGenerativeUI({
    responseId: randomUUID(), capabilityId: 'E-RE-02', product: 'risk-engine', operationId: 'op',
    presentation, richOutput: {
      ...baseRich,
      blocks: [
        { type: 'summary', text: 'ملخص' },
        { type: 'metric_group', title: 'مؤشرات', metrics: [{ label: 'الدرجة', value: '6' }, { label: 'الاحتمالية', value: '2' }] },
      ],
    },
    dataBindings: bindings,
  });
  assert.equal(ok.rich_output.blocks.some(block => block.type === 'metric_group'), true);
});

test('F1-01: a metric label without a server semantic is rejected (model-authored metrics)', () => {
  const bindings = [binding({ path: 'score', semantic: 'risk.score', value: 6 })];
  const index = buildBindingIndex(bindings);
  const block = { type: 'metric_group', title: 'x', metrics: [{ label: 'درجة مفبركة', value: '6' }] };
  assert.equal(authoritativeBlockMismatch(block, index, 'risk-engine'), 'METRIC_SEMANTIC_UNKNOWN');
  const sanitized = sanitizeAuthoritativeBlocks({
    richOutput: { ...baseRich, blocks: [block] }, bindings, product: 'risk-engine',
  });
  assert.equal(sanitized.removed, 1);
});

test('F1-01: 9 / 25 are never accepted as generic operational values', () => {
  // score binding is 6; the value "9" must not pass as a metric or composite.
  const bindings = [
    binding({ path: 'score', semantic: 'risk.score', value: 6 }),
    binding({ path: 'risk_level', semantic: 'risk.level', value: 'HIGH' }),
  ];
  const index = buildBindingIndex(bindings);
  assert.equal(metricValueBound('9', index, ['risk.score']), false);
  assert.equal(metricValueBound('HIGH · 6/9', index, ['risk.score']), false);
  // No methodology scale binding → risk matrix cannot be verified.
  const matrix = {
    type: 'risk_matrix', title: 'مصفوفة', scale: 3,
    points: [{ id: 'p', label: 'خطر', likelihood: 2, impact: 3, level: 'HIGH', kind: 'inherent' }],
  };
  const full = [
    binding({ path: 'likelihood', semantic: 'risk.likelihood', value: 2 }),
    binding({ path: 'impact', semantic: 'risk.impact', value: 3 }),
    binding({ path: 'risk_level', semantic: 'risk.level', value: 'HIGH' }),
  ];
  assert.equal(authoritativeBlockMismatch(matrix, buildBindingIndex(full), 'risk-engine'), 'RISK_MATRIX_SCALE_UNBOUND');
  // With the methodology scale binding, the same matrix is bound.
  const withScale = [...full, binding({ path: 'scale.size', semantic: 'risk.scale.size', value: 3, group: 'methodology' })];
  assert.equal(authoritativeBlockMismatch(matrix, buildBindingIndex(withScale), 'risk-engine'), null);
});

test('F1-01: each binding carries source, resource, field, semantic, unit, category, context', () => {
  const bindings = deriveDataBindings({
    product: 'risk-engine', sourceId: 'E-RE-02', resourceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    operation: 'control-recommendations',
    deterministic: {
      likelihood: 2, impact: 3, score: 6, risk_level: 'HIGH',
      residual: { likelihood: 1, impact: 2, risk_level: 'LOW' },
      method_version: 'draft-likelihood-impact-v1',
      internal_secret: 'do-not-expose', raw_payload: { nested: true },
    },
  });
  assert.ok(bindings.length > 0);
  for (const item of bindings) {
    assert.ok(item.field, 'field missing');
    assert.match(item.semantic, /^[a-z][a-z0-9_.]+$/);
    assert.equal(item.context, 'risk-engine/control-recommendations');
    assert.equal(item.product, 'risk-engine');
    assert.equal(item.source_id, 'E-RE-02');
    assert.ok(Object.prototype.hasOwnProperty.call(item, 'unit'));
    assert.ok(Object.prototype.hasOwnProperty.call(item, 'category'));
    assert.ok(Object.prototype.hasOwnProperty.call(item, 'period'));
    assert.ok(Object.prototype.hasOwnProperty.call(item, 'series'));
  }
  const score = bindings.find(item => item.semantic === 'risk.score');
  assert.equal(score.field, 'score');
  assert.equal(score.value, 6);
  assert.equal(score.category, 'risk_assessment');
  assert.equal(score.resource_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  const residual = bindings.find(item => item.semantic === 'risk.residual.level');
  assert.equal(residual.value, 'LOW');
});

test('F1-03: projections never include internal, sensitive or unrelated server fields', () => {
  const deterministic = {
    likelihood: 2, impact: 2, score: 4, risk_level: 'MEDIUM',
    assessment_id: 'internal-id', evidence_hash: 'f'.repeat(64), raw_payload: { token: 'secret' },
    internal_note: 'مفتاح سري', cost: 999, debug: { stack: 'trace' },
  };
  const bindings = deriveDataBindings({ product: 'risk-engine', sourceId: 'E-RE-02', deterministic });
  const paths = bindings.map(item => item.path);
  for (const forbidden of ['assessment_id', 'evidence_hash', 'raw_payload', 'internal_note', 'cost', 'debug']) {
    assert.equal(paths.some(path => path === forbidden || path.startsWith(`${forbidden}.`)), false, forbidden);
  }
  assert.ok(paths.includes('likelihood'));
  assert.ok(bindings.length <= 64);
});

test('F1-01: conflicting bindings for one semantic in one group fail closed', () => {
  const index = buildBindingIndex([
    binding({ path: 'score', semantic: 'risk.score', value: 6 }),
    binding({ path: 'other', semantic: 'risk.score', value: 7 }),
  ]);
  assert.equal(metricValueBound('6', index, ['risk.score']), false);
  assert.equal(metricValueBound('7', index, ['risk.score']), false);
});

test('F1-01: charts without server-bound series values are stripped', () => {
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'bar_chart', title: 'مخطط', categories: ['أ', 'ب'], series: [{ name: 'س', values: [1, 2] }] },
    ],
  };
  const sanitized = sanitizeAuthoritativeBlocks({
    richOutput: rich,
    bindings: [binding({ path: 'score', semantic: 'risk.score', value: 1 }), binding({ path: 'impact', semantic: 'risk.impact', value: 2 })],
    product: 'risk-engine',
  });
  assert.equal(sanitized.removed, 1);
  assert.equal(sanitized.richOutput.blocks.some(block => block.type === 'bar_chart'), false);
});

test('F1-02: every required permission is enforced through the hierarchy', () => {
  assert.equal(permissionSatisfies('read', 'read'), true);
  assert.equal(permissionSatisfies('write', 'read'), true);
  assert.equal(permissionSatisfies('decide', 'read'), true);
  assert.equal(permissionSatisfies('read', 'decide'), false);
  assert.equal(permissionSatisfies('write', 'decide'), false);
  assert.equal(permissionSatisfies('read', 'write'), false);
  assert.equal(permissionSatisfies(null, 'read'), false);
  assert.equal(permissionSatisfies('unknown', 'read'), false);

  // A missing permission can no longer resolve an executable read-level action.
  const resolved = buildCapabilityActions({ capabilityId: 'E-FW-02', product: 'firewall', permission: null });
  for (const action of resolved) {
    assert.equal(action.executable, false);
    assert.equal(action.availability, 'RECOMMENDATION_ONLY');
  }
  const granted = buildCapabilityActions({ capabilityId: 'E-FW-02', product: 'firewall', permission: 'read' });
  assert.equal(granted.find(action => action.action_id === 'firewall.policy-draft').executable, true);

  const action = {
    availability: 'EXECUTABLE', operation_id: 'firewall.policy-draft',
    expires_at: new Date(Date.now() + 60_000).toISOString(), requires_confirmation: true,
  };
  assert.throws(() => assertGovernedExecution({
    actionId: 'firewall.policy-draft', product: 'firewall', permission: null, action, confirmed: true,
  }), error => error.code === 'PROPOSED_ACTION_FORBIDDEN');
  assert.doesNotThrow(() => assertGovernedExecution({
    actionId: 'firewall.policy-draft', product: 'firewall', permission: 'read', action, confirmed: true,
  }));
});

test('F1-02: proposed-action gate rejects a missing or insufficient permission', () => {
  const proposal = buildProposedAction({
    proposalId: randomUUID(), product: 'human-gate', operationId: 'human-gate.request-information',
    label: 'طلب معلومات', description: 'طلب', rationale: 'نقص دليل',
  });
  assert.throws(() => assertActionExecutable(proposal, { permission: null }), { code: 'PROPOSED_ACTION_FORBIDDEN' });
  assert.throws(() => assertActionExecutable(proposal, { permission: 'read' }), { code: 'PROPOSED_ACTION_FORBIDDEN' });
  assert.throws(() => assertActionExecutable(proposal, { permission: 'write' }), { code: 'PROPOSED_ACTION_FORBIDDEN' });
  assert.equal(assertActionExecutable(proposal, { permission: 'decide' }).permission, 'decide');
});

test('F1-02: a non-COMPLETED response or downgrade never becomes executable', () => {
  const ui = buildCapabilityGenerativeUI({
    capabilityId: 'E-RE-03', richOutput: baseRich, deterministic: {}, permission: 'decide', status: 'BLOCKED',
  });
  for (const action of ui.actions) assert.equal(action.executable, false);
  const recommendationsOnly = buildCapabilityGenerativeUI({
    capabilityId: 'E-KR-04', richOutput: baseRich, deterministic: {}, permission: 'read', status: 'COMPLETED',
  });
  const review = recommendationsOnly.actions.find(action => action.action_id === 'kernel.review-workflow');
  assert.equal(review.executable, false);
});
