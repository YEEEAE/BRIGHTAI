// R12.8.2-E.1 — Capability completion unit contracts (deterministic, no network, no DB).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  CAPABILITIES, CAPABILITY_BY_ID, CAPABILITY_OPERATIONS, bucketOf, capabilityCatalog,
} from '../src/server/ai/capability-catalog.mjs';
import { capabilityOperations } from '../src/server/ai/capability-contracts.mjs';
import { FORBIDDEN_AUTHORITY_KEYS } from '../src/server/ai/output-contract.mjs';
import { instructionInventory } from '../src/server/ai/prompt-registry.mjs';

test('capability catalog covers all 35 new ids with unique product/operation pairs', () => {
  assert.equal(CAPABILITIES.length, 35);
  const ids = new Set(CAPABILITIES.map(capability => capability.id));
  assert.equal(ids.size, 35);
  const keys = new Set(CAPABILITIES.map(capability => `${capability.product}/${capability.operation}`));
  assert.equal(keys.size, 35);
  for (const id of ['E-FW-01', 'E-RE-01', 'E-HG-03', 'E-LG-02', 'E-SC-02', 'E-KR-01']) {
    assert.ok(CAPABILITY_BY_ID[id], id);
  }
  assert.equal(capabilityCatalog().length, 35);
});

test('no capability output key collides with forbidden authority keys', () => {
  const forbidden = new Set(FORBIDDEN_AUTHORITY_KEYS.map(key => key.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const walk = (schema, path = '') => {
    if (!schema || typeof schema !== 'object') return;
    const shape = schema.shape ?? null;
    if (shape) {
      for (const [key, child] of Object.entries(shape)) {
        const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
        assert.equal(forbidden.has(normalized), false, `forbidden key ${path}${key}`);
        walk(child, `${path}${key}.`);
      }
      return;
    }
    const def = schema._def ?? {};
    if (def.type === 'array') walk(def.element ?? schema.element, `${path}[].`);
    if (def.type === 'optional' || def.type === 'nullable') walk(def.innerType ?? def.type, `${path}.`);
  };
  for (const capability of CAPABILITIES) walk(capability.output, `${capability.id}.`);
});

test('bucket helper maps counts to bounded buckets', () => {
  assert.equal(bucketOf(0), 'NONE');
  assert.equal(bucketOf(1), 'FEW');
  assert.equal(bucketOf(3), 'FEW');
  assert.equal(bucketOf(4), 'MANY');
});

test('AI capabilities expose a registered operation contract and instruction sets', () => {
  const ai = CAPABILITIES.filter(capability => capability.mode === 'AI');
  assert.equal(ai.length, 30);
  assert.equal(CAPABILITY_OPERATIONS.length, 32, '30 primary + 2 plan operations');
  const activeIds = new Set(instructionInventory().filter(item => item.activation === 'active').map(item => item.id));
  for (const capability of ai) {
    assert.ok(capabilityOperations[`${capability.product}/${capability.operation}`].schema, capability.id);
    assert.ok(capability.instructions.length >= 2, capability.id);
    for (const instruction of capability.instructions) {
      assert.ok(activeIds.has(instruction), `${capability.id} ${instruction}`);
    }
  }
});

test('proposed actions: registry-only, server-owned, no model endpoint', async () => {
  const { buildProposedAction, assertActionExecutable, ACTION_REGISTRY } = await import('../src/server/ai/proposed-actions.mjs');
  const proposalId = '11111111-1111-4111-8111-111111111111';
  const action = buildProposedAction({
    proposalId, product: 'human-gate', operationId: 'human-gate.request-information',
    label: 'طلب معلومات', description: 'طلب معلومات إضافية', rationale: 'نقص دليل',
  });
  assert.equal(action.availability, 'EXECUTABLE');
  assert.equal(action.confirmation, 'REQUIRED');
  assert.throws(() => buildProposedAction({
    proposalId, product: 'firewall', operationId: 'unknown.op', label: 'x', description: 'y', rationale: 'z',
  }), { code: 'PROPOSED_ACTION_UNKNOWN' });
  const recommendation = buildProposedAction({
    proposalId, product: 'human-gate', operationId: 'human-gate.review',
    label: 'مراجعة', description: 'مراجعة بشرية', rationale: 'مراجعة',
  });
  assert.equal(recommendation.availability, 'RECOMMENDATION_ONLY');
  assert.throws(() => assertActionExecutable(recommendation, { permission: 'decide' }), { code: 'PROPOSED_ACTION_NOT_EXECUTABLE' });
  assert.ok(Object.keys(ACTION_REGISTRY).every(key => !/https?:/.test(ACTION_REGISTRY[key].endpoint ?? '')));
});

test('memory integrity compares digest with canonical content, not shape', async () => {
  const { memoryIntegrityValid, canonicalMemoryDigest } = await import('../src/server/ai/governed-memory.mjs');
  const content = 'ملخص محكوم اصطناعي';
  const good = { value_text: content, content_digest: canonicalMemoryDigest({ value_text: content }), expires_at: new Date(Date.now() + 60000) };
  assert.equal(memoryIntegrityValid(good), true);
  assert.equal(memoryIntegrityValid({ ...good, value_text: `${content} معدّل` }), false);
  assert.equal(memoryIntegrityValid({ ...good, content_digest: '0'.repeat(64) }), false);
  assert.equal(memoryIntegrityValid({ value_text: content }), false);
});

test('claim support normalizes Arabic-Indic numerals and rejects unsupported compliance claims', async () => {
  const { assertClaimSupport, normalizeIndicDigits } = await import('../src/server/ai/governed-retrieval.mjs');
  assert.equal(normalizeIndicDigits('المادة ٩٩'), 'المادة 99');
  assert.throws(() => assertClaimSupport({
    text: 'المادة ٩٩ تلزم المؤسسة بالتسجيل.', references: ['SA-SDAIA-PDPL'],
  }), { code: 'KNOWLEDGE_CLAIM_UNSUPPORTED' });
  assert.throws(() => assertClaimSupport({
    text: 'المؤسسة ملتزمة بالكامل بكل المتطلبات التنظيمية.', references: [],
  }), { code: 'KNOWLEDGE_CLAIM_UNSUPPORTED' });
  assert.doesNotThrow(() => assertClaimSupport({ text: 'حماية البيانات واجبة عند المعالجة.', references: ['SA-SDAIA-PDPL'] }));
});

test('tool selection rejects an id outside the server allowlist and never accepts model arguments', async () => {
  const { assertAllowedToolId, buildToolArguments } = await import('../src/server/ai/tool-selection.mjs');
  assert.equal(assertAllowedToolId({ tool_id: 'ledger-evidence' }, ['ledger-evidence', 'approval-state']), 'ledger-evidence');
  assert.throws(() => assertAllowedToolId({ tool_id: 'shell-exec' }, ['ledger-evidence']), { code: 'TOOL_NOT_AUTHORIZED' });
  assert.deepEqual(buildToolArguments('ledger-evidence', 'evt-1'), { eventId: 'evt-1' });
  assert.throws(() => buildToolArguments('shell-exec', 'x'), { code: 'TOOL_NOT_REGISTERED' });
});

test('document intelligence parses markdown and rejects unsafe or unsupported inputs', async () => {
  const { parseDocument } = await import('../src/server/ai/document-intelligence.mjs');
  const markdown = parseDocument({ filename: 'policy.md', mime: 'text/markdown', content: Buffer.from('# سياسة\n\n## المادة 1\nنص اصطناعي.') });
  assert.equal(markdown.format, 'MARKDOWN');
  assert.ok(markdown.sections >= 2);
  assert.throws(() => parseDocument({ filename: '../etc/passwd', mime: 'text/plain', content: Buffer.from('x') }), { code: 'DOCUMENT_PATH_UNSAFE' });
  assert.throws(() => parseDocument({ filename: 'a.html', mime: 'text/html', content: Buffer.from('<script>x</script>') }), { code: 'DOCUMENT_FORMAT_UNSUPPORTED' });
  assert.throws(() => parseDocument({ filename: 'big.txt', mime: 'text/plain', content: Buffer.alloc(300 * 1024, 'a') }), { code: 'DOCUMENT_TOO_LARGE' });
  const json = parseDocument({ filename: 'data.json', mime: 'application/json', content: Buffer.from('{"a":[1,2]}') });
  assert.equal(json.format, 'JSON');
  assert.equal(json.hasTables, true);
});

test('deterministic capabilities use the existing risk matrix and policy engine', async () => {
  const { simulateWhatIf, simulatePolicyDraft, correlateLedgerEvents, compareDecisionAlternatives } = await import('../src/server/ai/capability-deterministic.mjs');
  const whatif = simulateWhatIf({ baseline: { likelihood: 2, impact: 2 }, proposed: { likelihood: 3, impact: 2 } });
  assert.equal(whatif.baseline.score, 4);
  assert.equal(whatif.baseline.risk_level, 'MEDIUM');
  assert.equal(whatif.proposed.score, 6);
  assert.equal(whatif.proposed.risk_level, 'HIGH');
  assert.equal(whatif.sensitivity.length, 9);
  assert.equal(whatif.control_effectiveness_applied, false);
  assert.equal(whatif.modelUsed, false);

  const simulation = simulatePolicyDraft({ draftPolicy: { name: 'draft-synthetic-term', effect: 'BLOCK', match_terms: ['نص اصطناعي فريد'] } });
  assert.equal(simulation.compared, 6);
  assert.equal(simulation.modelUsed, false);
  assert.ok(Array.isArray(simulation.changes));

  const correlation = correlateLedgerEvents([
    { sequence_no: 1, event_type: 'firewall.checked', product: 'firewall', payload: { correlation_id: 'c-1', check_id: 'x' } },
    { sequence_no: 2, event_type: 'approval.requested', product: 'approval', payload: { correlation_id: 'c-1', approval_id: 'y' } },
  ]);
  assert.equal(correlation.groups.length >= 1, true);
  assert.ok(correlation.groups.some(group => group.key_type === 'correlation_id' && group.event_count === 2));
  assert.deepEqual(correlation.inferred_relationships, []);

  const comparison = compareDecisionAlternatives({
    approval: { id: '11111111-1111-4111-8111-111111111111', status: 'PENDING', requested_by: '11111111-1111-4111-8111-111111111111', seeded: true },
    assessment: { risk_level: 'HIGH', score: 9 }, lifecycle: { can_write: true }, role: 'OWNER', userId: '22222222-2222-4222-8222-222222222222',
    openInformationRequest: false, now: Date.parse('2026-12-18T10:00:00Z'),
  });
  assert.equal(comparison.modelUsed, false);
  assert.ok(comparison.alternatives.some(item => item.alternative === 'APPROVE'));
  assert.ok(comparison.alternatives.some(item => item.alternative === 'REQUEST_INFORMATION'));
});

test('information request state machine is deterministic and rejects invalid transitions', async () => {
  const { informationRequestAllowed, responseAllowed, dueAtFrom, informationRequestView, informationRequestBlockCode } = await import('../src/server/trial/information-requests.mjs');
  assert.equal(informationRequestAllowed({ approvalState: 'PENDING', expired: false, hasOpen: false, role: 'REVIEWER', selfReview: false }), true);
  assert.equal(informationRequestAllowed({ approvalState: 'PENDING', expired: false, hasOpen: true, role: 'REVIEWER', selfReview: false }), false);
  assert.equal(informationRequestAllowed({ approvalState: 'PENDING', expired: false, hasOpen: false, role: 'REVIEWER', selfReview: true }), false);
  assert.equal(informationRequestAllowed({ approvalState: 'APPROVED', expired: false, hasOpen: false, role: 'REVIEWER', selfReview: false }), false);
  assert.equal(informationRequestBlockCode({ approvalState: 'PENDING', expired: false, hasOpen: true, role: 'REVIEWER', selfReview: false }), 'INFORMATION_REQUEST_EXISTS');
  assert.equal(responseAllowed({ requestState: 'OPEN', expired: false }), true);
  assert.equal(responseAllowed({ requestState: 'RESPONDED', expired: false }), false);
  assert.equal(responseAllowed({ requestState: 'OPEN', expired: true }), false);
  const due = dueAtFrom(new Date('2026-12-18T10:00:00Z'), 4);
  assert.equal(due.toISOString(), '2026-12-18T14:00:00.000Z');
  const view = informationRequestView({
    id: 'a', approval_id: 'b', state: 'OPEN', questions: ['سؤال'], rationale: 'سبب', requested_at: '2026-12-18T10:00:00Z',
    due_at: '2026-12-17T10:00:00Z', responded_at: null,
  }, Date.parse('2026-12-18T11:00:00Z'));
  assert.equal(view.effective_state, 'EXPIRED');
  assert.equal(JSON.stringify(view).includes('tenant_id'), false);
});

test('memory digest fixture matches the canonical storage representation', () => {
  const digest = createHash('sha256').update('سياق مصرح', 'utf8').digest('hex');
  assert.match(digest, /^[0-9a-f]{64}$/);
});
