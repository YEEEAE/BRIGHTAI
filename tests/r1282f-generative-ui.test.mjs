// R12.8.2-F — Generative UI contract, registry and planner contracts (unit, no network/DB).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  GENERATIVE_UI_VERSION, GENERATIVE_UI_CONTRACT, GENERATIVE_UI_LIMITS,
  generativeUiSchema, buildGenerativeUI,
} from '../src/server/ai/generative-ui/contract.mjs';
import {
  COMPONENT_REGISTRY, REGISTERED_COMPONENT_TYPES, UNREGISTERED_BRANCH_TYPES,
  assertRegisteredComponent, unknownComponentTypes, registryManifest,
} from '../src/server/ai/generative-ui/registry.mjs';
import {
  PRESENTATION_MAP, planPresentation, composeBlocks, capabilityPresentationManifest,
} from '../src/server/ai/generative-ui/planner.mjs';
import { CAPABILITIES, CAPABILITY_BY_ID } from '../src/server/ai/capability-catalog.mjs';
import {
  buildCapabilityActions, allowedActionsForCapability, EXCLUDED_ACTIONS,
} from '../src/server/ai/generative-ui/actions.mjs';
import { buildCapabilityForm, capabilityFormsManifest, formValuesToBody, assertKnownFieldType } from '../src/server/ai/generative-ui/capability-forms.mjs';
import { buildCapabilityGenerativeUI, augmentDeterministicRichOutput } from '../src/server/ai/generative-ui/engine.mjs';
import { RICH_OUTPUT_VERSION, richOutputSchema } from '../src/server/ai/rich-output.mjs';

const baseRich = {
  schema_version: RICH_OUTPUT_VERSION,
  title: 'تحليل',
  summary: 'ملخص',
  blocks: [{ type: 'summary', text: 'ملخص' }],
  limitations: [],
};

const validPresentation = { intent: 'analyze', layout: 'summary_detail', components: ['summary'] };

test('generative UI contract wraps a valid rich output', () => {
  const result = buildGenerativeUI({
    responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall',
    operationId: 'firewall/threat-analysis', status: 'COMPLETED',
    presentation: validPresentation, richOutput: baseRich, dataRefs: [], verifiedEvidenceRefs: [],
  });
  assert.equal(result.schema_version, GENERATIVE_UI_VERSION);
  assert.equal(result.contract, GENERATIVE_UI_CONTRACT);
  assert.equal(result.presentation.intent, 'analyze');
  assert.deepEqual(result.actions, []);
  assert.equal(generativeUiSchema.safeParse(result).success, true);
});

test('unknown block type is rejected by the contract', () => {
  const bad = { ...baseRich, blocks: [{ type: 'script_injection', text: 'x' }] };
  assert.throws(
    () => buildGenerativeUI({ responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op', presentation: validPresentation, richOutput: bad }),
    error => error.code === 'INVALID_RICH_OUTPUT',
  );
});

test('prototype-pollution keys are rejected before validation', () => {
  const badRich = { ...baseRich, blocks: [{ type: 'summary', text: 'ملخص' }] };
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op',
      presentation: validPresentation, richOutput: badRich,
      actions: [{ action_id: 'firewall.policy-draft', label: 'x', reason: 'y', parameters: JSON.parse('{"__proto__":{"admin":true}}') }],
    }),
    error => error.code === 'GENERATIVE_UI_FORBIDDEN_KEY',
  );
});

test('more than 28 blocks is rejected', () => {
  const blocks = Array.from({ length: 29 }, () => ({ type: 'summary', text: 'نص' }));
  const rich = { ...baseRich, blocks };
  assert.throws(
    () => buildGenerativeUI({ responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op', presentation: validPresentation, richOutput: rich }),
    error => error.code === 'INVALID_RICH_OUTPUT' || error.code === 'BLOCK_LIMIT',
  );
});

test('an unregistered action is rejected', () => {
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op',
      presentation: validPresentation, richOutput: baseRich,
      actions: [{ action_id: 'firewall.delete-everything', label: 'حذف', reason: 'خطر' }],
    }),
    error => error.code === 'ACTION_NOT_ALLOWED',
  );
});

test('an action for another product is rejected', () => {
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op',
      presentation: validPresentation, richOutput: baseRich,
      actions: [{ action_id: 'risk-engine.assess', label: 'تقييم', reason: 'سبب' }],
    }),
    error => error.code === 'ACTION_PRODUCT_MISMATCH',
  );
});

test('authoritative visualization requires field-level data bindings, not only a reference', () => {
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'summary', text: 'ملخص' },
      { type: 'risk_matrix', title: 'مصفوفة', scale: 3, points: [{ id: 'p1', label: 'خطر', likelihood: 1, impact: 2, level: 'LOW', kind: 'inherent' }] },
    ],
  };
  // References alone no longer satisfy the authoritative-data gate (F-02).
  assert.throws(
    () => buildGenerativeUI({ responseId: randomUUID(), capabilityId: 'E-RE-03', product: 'risk-engine', operationId: 'op', presentation: validPresentation, richOutput: rich, dataRefs: ['capability:E-RE-03'] }),
    error => error.code === 'UNBOUND_AUTHORITATIVE_VALUE',
  );
  const binding = (path, value, valueType, group = 'deterministic', semantic = null) => ({
    ref: `binding:${path}`, source: 'deterministic', product: 'risk-engine', source_id: 'E-RE-03',
    path, field: path.split('.').pop(),
    semantic: semantic ?? ({ likelihood: 'risk.likelihood', impact: 'risk.impact', risk_level: 'risk.level' }[path]),
    group, resource_id: null, context: 'risk-engine/whatif-simulation',
    value_type: valueType, value, unit: null, series: null, category: null, period: null,
  });
  // G.00 (F1-01): 9 is no longer an implicit global constant — the 3×3 matrix
  // size must be bound explicitly from the methodology context.
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-RE-03', product: 'risk-engine', operationId: 'op', presentation: validPresentation, richOutput: rich,
      dataBindings: [binding('likelihood', 1, 'number'), binding('impact', 2, 'number'), binding('risk_level', 'LOW', 'string')],
    }),
    error => error.code === 'AUTHORITATIVE_VALUE_UNVERIFIED',
  );
  const scale = binding('scale.size', 3, 'number', 'methodology', 'risk.scale.size');
  // A tampered point value is rejected even when bindings exist.
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-RE-03', product: 'risk-engine', operationId: 'op', presentation: validPresentation, richOutput: rich,
      dataBindings: [binding('likelihood', 1, 'number'), binding('impact', 3, 'number'), binding('risk_level', 'LOW', 'string'), scale],
    }),
    error => error.code === 'AUTHORITATIVE_VALUE_UNVERIFIED',
  );
  const ok = buildGenerativeUI({
    responseId: randomUUID(), capabilityId: 'E-RE-03', product: 'risk-engine', operationId: 'op', presentation: validPresentation, richOutput: rich,
    dataBindings: [binding('likelihood', 1, 'number'), binding('impact', 2, 'number'), binding('risk_level', 'LOW', 'string'), scale],
  });
  assert.equal(ok.data_bindings.length, 4);
});

test('unverified evidence reference is rejected', () => {
  const hash = 'a'.repeat(64);
  assert.throws(
    () => buildGenerativeUI({
      responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op',
      presentation: validPresentation, richOutput: baseRich, evidenceRefs: [hash], verifiedEvidenceRefs: [],
    }),
    error => error.code === 'EVIDENCE_REFERENCE_UNVERIFIED',
  );
  const ok = buildGenerativeUI({
    responseId: randomUUID(), capabilityId: 'E-FW-01', product: 'firewall', operationId: 'op',
    presentation: validPresentation, richOutput: baseRich, evidenceRefs: [hash], verifiedEvidenceRefs: [hash],
  });
  assert.deepEqual(ok.evidence_refs, [hash]);
});

test('registry covers every rich-output branch and rejects unknown components', () => {
  assert.deepEqual(UNREGISTERED_BRANCH_TYPES, []);
  assert.equal(REGISTERED_COMPONENT_TYPES.length, 33);
  assert.equal(assertRegisteredComponent('risk_matrix').id, 'risk_matrix');
  assert.equal(unknownComponentTypes(['risk_matrix', 'imaginary_widget']).length, 1);
  assert.throws(() => assertRegisteredComponent('imaginary_widget'), error => error.code === 'UNKNOWN_COMPONENT');
  const manifest = registryManifest();
  assert.ok(manifest.table.a11y.textAlternative);
  assert.ok(manifest.event_timeline.rtl.includes('chronological'));
});

test('presentation map covers all 35 catalog capabilities with registered components', () => {
  const ids = CAPABILITIES.map(capability => capability.id);
  assert.equal(ids.length, 35);
  for (const id of ids) {
    assert.ok(PRESENTATION_MAP[id], `missing ${id}`);
    const plan = planPresentation({ capabilityId: id });
    assert.equal(plan.components.length > 0, true);
    for (const type of plan.components) assert.ok(COMPONENT_REGISTRY[type], `${id} -> ${type}`);
  }
  assert.equal(Object.keys(capabilityPresentationManifest()).length, 36);
});

test('planner is deterministic and differs by capability', () => {
  const a = planPresentation({ capabilityId: 'E-FW-04', product: 'firewall' });
  const b = planPresentation({ capabilityId: 'E-FW-04', product: 'firewall' });
  assert.deepEqual(a, b);
  const risk = planPresentation({ capabilityId: 'E-RE-03', product: 'risk-engine' });
  assert.equal(risk.layout, 'grid');
  assert.notDeepEqual(a.layout, risk.layout);
  const blocked = planPresentation({ capabilityId: 'E-FW-04', product: 'firewall', status: 'BLOCKED' });
  assert.deepEqual(blocked.components, ['summary', 'limitations']);
});

test('planner falls back from a chart when there are fewer than two categories', () => {
  const plan = planPresentation({ capabilityId: 'E-RE-03', product: 'risk-engine', dataShape: { categories: 1 } });
  assert.equal(plan.components.includes('bar_chart'), false);
  assert.equal(plan.components.length > 0, true);
});

test('composition keeps summary first, limitations last and preserves server blocks', () => {
  const blocks = [
    { type: 'limitations', items: ['حد'] },
    { type: 'key_values', items: [{ label: 'أ', value: '1' }] },
    { type: 'summary', text: 'ملخص' },
    { type: 'unregistered_x', text: 'x' },
  ];
  const ordered = composeBlocks({ components: ['summary', 'key_values'], blocks });
  assert.deepEqual(ordered.map(block => block.type), ['summary', 'key_values', 'limitations']);
});

test('governed actions never expose human-gate.decide and hide decide actions without permission', () => {
  assert.ok(EXCLUDED_ACTIONS.includes('human-gate.decide'));
  const all = Object.values(PRESENTATION_MAP).flatMap(entry => entry.components);
  assert.ok(all.length > 0);
  const readActions = buildCapabilityActions({ capabilityId: 'E-HG-04', product: 'human-gate', permission: 'read' });
  const infoAction = readActions.find(action => action.action_id === 'human-gate.request-information');
  assert.equal(infoAction.executable, false);
  assert.equal(infoAction.availability, 'RECOMMENDATION_ONLY');
  const decideActions = buildCapabilityActions({ capabilityId: 'E-HG-04', product: 'human-gate', permission: 'decide' });
  const executable = decideActions.find(action => action.action_id === 'human-gate.request-information');
  assert.equal(executable.executable, true);
  assert.equal(executable.requires_confirmation, true);
  assert.equal(allowedActionsForCapability('E-HG-04', 'human-gate').includes('human-gate.decide'), false);
});

test('every capability has a typed input form with supported field types', () => {
  const manifest = capabilityFormsManifest();
  assert.equal(Object.keys(manifest).length, 35);
  for (const id of Object.keys(CAPABILITY_BY_ID)) {
    const form = buildCapabilityForm(id);
    assert.equal(form.capability_id, id);
    for (const field of form.fields) assert.doesNotThrow(() => assertKnownFieldType(field.type));
  }
  const whatIf = buildCapabilityForm('E-RE-03');
  assert.ok(whatIf.fields.some(field => field.name === 'proposed_likelihood' && field.type === 'select'));
  assert.ok(whatIf.fields.some(field => field.name === 'resource_id' && field.required));
  assert.throws(() => buildCapabilityForm('E-XX-99'), error => error.code === 'CAPABILITY_UNKNOWN');
});

test('form values convert to nested body fields', () => {
  const body = formValuesToBody({ 'document.filename': 'a.txt', 'document.mime': 'text/plain', resource_id: 'abc' });
  assert.deepEqual(body, { document: { filename: 'a.txt', mime: 'text/plain' }, resource_id: 'abc' });
});

test('capability generative UI composes plan, blocks, data refs and actions', () => {
  const rich = {
    ...baseRich,
    blocks: [
      { type: 'risk_matrix', title: 'مصفوفة', scale: 3, points: [{ id: 'p1', label: 'خطر', likelihood: 1, impact: 2, level: 'LOW', kind: 'inherent' }] },
      { type: 'summary', text: 'ملخص' },
    ],
  };
  const ui = buildCapabilityGenerativeUI({ capabilityId: 'E-RE-03', richOutput: rich, permission: 'read' });
  assert.equal(ui.schema_version, GENERATIVE_UI_VERSION);
  assert.equal(ui.presentation.intent, 'simulate');
  assert.equal(ui.rich_output.blocks[0].type, 'summary');
  assert.ok(ui.data_refs.includes('capability:E-RE-03'));
  assert.ok(ui.actions.some(action => action.action_id === 'risk-engine.assess'));
});

test('deterministic what-if output projects authoritative baseline/proposed into rich blocks', () => {
  const output = {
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
  const rich = augmentDeterministicRichOutput({
    rich: { schema_version: RICH_OUTPUT_VERSION, title: 'تحليل المخاطر', summary: 'ملخص', blocks: [{ type: 'summary', text: 'ملخص' }], limitations: [] },
    output,
  });
  assert.equal(richOutputSchema.safeParse(rich).success, true);
  assert.ok(rich.blocks.some(block => block.type === 'risk_matrix'));
  assert.ok(rich.blocks.some(block => block.type === 'risk_comparison'));
  assert.ok(rich.blocks.some(block => block.type === 'key_values'));
  const ui = buildCapabilityGenerativeUI({ capabilityId: 'E-RE-03', richOutput: rich, permission: 'read', responseId: randomUUID() });
  assert.equal(ui.rich_output.blocks[0].type, 'summary');
});

test('limits are bounded and exported', () => {
  assert.equal(GENERATIVE_UI_LIMITS.maxBlocks, 28);
  assert.equal(GENERATIVE_UI_LIMITS.maxActions, 5);
  assert.equal(GENERATIVE_UI_LIMITS.maxDataRefs, 64);
});
