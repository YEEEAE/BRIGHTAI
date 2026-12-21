// R12.8.2-G-D15 — Level-2 Decision Context derivations. Behavioural tests
// over the pure view functions: recorded facts, deterministic findings and
// missing information stay separated; readiness never merges information
// completeness with reviewer eligibility; alternatives reflect only the
// confirmed server contracts; advisory provenance goes stale on change.
import test from 'node:test';
import assert from 'node:assert/strict';

const {
  advisoryIsStale, advisorySnapshotFor, decisionAlternativesView, decisionIntelligenceFacts,
  decisionReadinessView, evidenceSummaryView, missingInformationView, policyContextView, riskContextView,
} = await import('../src/features/governance-lab/human-gate/presentation.ts');

const asset = {
  id: 'aaaaaaa1-1111-4111-8111-111111111111', name: 'أصل اصطناعي', purpose: 'هدف اصطناعي',
  data_class: 'INTERNAL', version: 3,
};
const assessment = {
  id: 'bbbbbbb2-2222-4222-8222-222222222222', asset_id: asset.id, asset_version: 3,
  likelihood: 2, impact: 3, score: 6, risk_level: 'HIGH', method_version: 'risk-method-v1',
  created_at: '2026-12-21T00:00:00.000Z',
  details: {
    controls: 'ضوابط اصطناعية', effectiveness: 'متوسطة اصطناعية', treatment: 'معالجة اصطناعية',
    residual: { likelihood: 1, impact: 2, score: 2, risk_level: 'LOW' },
  },
};
const base = {
  id: '11111111-2222-3333-4444-555555555555', tenant_id: 't1', title: 'مراجعة اصطناعية',
  description: 'وصف اصطناعي', status: 'PENDING', derived_status: 'PENDING', decision: null,
  decided_by: null, reason: null, requested_by: 'user-2', seeded: true,
  created_at: '2026-12-21T00:00:00.000Z', decided_at: null, expires_at: null,
  can_decide: true, review_block: null, is_requester: false, scenario: 'synthetic-clinical-review-v1',
  asset, assessment, firewall: null, review_reasons: ['HIGH_RISK_ASSESSMENT'], events: [],
  information_request: null,
};

test('DC: intelligence facts keep recorded, deterministic and missing apart', () => {
  const facts = decisionIntelligenceFacts(base);
  const byCategory = Object.fromEntries(facts.map(fact => [fact.category, [...(facts.filter(item => item.category === fact.category))]]));
  assert.ok(byCategory.recorded.some(fact => fact.value === base.title));
  assert.ok(byCategory.deterministic.some(fact => /6\/9/.test(fact.value)));
  assert.ok(byCategory.deterministic.some(fact => /المتبقي/.test(fact.label) && /2\/9/.test(fact.value)));
  assert.equal(byCategory.missing, undefined);
  const bare = decisionIntelligenceFacts({ ...base, asset: null, assessment: null, description: null });
  assert.ok(bare.some(fact => fact.category === 'missing' && /تقييم المخاطر/.test(fact.label)));
  assert.ok(!bare.some(fact => fact.category === 'deterministic'));
});

test('DC: risk context maps only recorded values and reports gaps honestly', () => {
  const risk = riskContextView(base);
  assert.equal(risk.available, true);
  assert.equal(risk.bindingValid, true);
  assert.equal(risk.score, 6);
  assert.equal(risk.residual.score, 2);
  assert.equal(risk.methodVersion, 'risk-method-v1');
  const missing = riskContextView({ ...base, assessment: null });
  assert.equal(missing.available, false);
  assert.match(missing.missingNotes.join(' '), /لا يوجد تقييم/);
  assert.equal(missing.score, null);
  const broken = riskContextView({ ...base, assessment: { ...assessment, asset_id: 'ccccccc3-3333-4333-8333-333333333333' } });
  assert.equal(broken.bindingValid, false);
  const blocked = riskContextView({ ...base, review_block: 'BINDING_INVALID' });
  assert.equal(blocked.bindingValid, false);
});

test('DC: readiness separates information completeness from reviewer eligibility', () => {
  const ready = decisionReadinessView(base, true, false);
  assert.equal(ready.informationState, 'available');
  assert.equal(ready.authorityState, 'eligible');
  assert.equal(ready.canDecide, true);
  // Information incomplete while the decision stays allowed by the server.
  const sparse = decisionReadinessView({ ...base, asset: null, assessment: null, description: null }, true, false);
  assert.equal(sparse.informationState, 'missing');
  assert.equal(sparse.canDecide, true);
  // Information complete while the reviewer is not eligible.
  const self = decisionReadinessView(
    { ...base, is_requester: true, can_decide: false, review_block: 'SELF_REVIEW' }, true, false,
  );
  assert.equal(self.informationState, 'available');
  assert.equal(self.authorityState, 'blocked');
  assert.equal(self.canDecide, false);
  assert.equal(self.canRequestInformation, false);
  // No numeric readiness score is ever produced.
  assert.ok(!Object.values(ready).some(value => typeof value === 'number'));
});

test('DC: alternatives mirror confirmed contracts and never claim external execution', () => {
  const alternatives = decisionAlternativesView(base, true, false);
  assert.deepEqual(alternatives.map(item => item.id), ['approve', 'reject', 'information']);
  assert.ok(alternatives.every(item => item.eligible));
  for (const alternative of alternatives) {
    const text = alternative.implications.map(item => item.text).join(' ');
    assert.ok(alternative.implications.every(item => item.kind === 'confirmed'));
    assert.doesNotMatch(text, /يلغي جميع المخاطر|يوقف العملية تلقائيًا|(^|؛ )(ينفّذ النظام عملية خارجية|يمنح صلاحية تنفيذ)/);
  }
  const approve = alternatives.find(item => item.id === 'approve');
  assert.match(approve.implications.map(item => item.text).join(' '), /يسجّل الخادم القرار/);
  const info = alternatives.find(item => item.id === 'information');
  assert.match(info.implications.map(item => item.text).join(' '), /دون تغيير حالة الطلب/);
});

test('DC: BINDING_INVALID leaves only the information alternative eligible', () => {
  const approval = { ...base, can_decide: false, review_block: 'BINDING_INVALID' };
  const alternatives = decisionAlternativesView(approval, true, false);
  assert.equal(alternatives.find(item => item.id === 'approve').eligible, false);
  assert.equal(alternatives.find(item => item.id === 'reject').eligible, false);
  assert.equal(alternatives.find(item => item.id === 'information').eligible, true);
  assert.match(alternatives.find(item => item.id === 'approve').unavailableReason, /ارتباط/);
});

test('DC: an OPEN information request blocks a second one but not the decision', () => {
  const approval = {
    ...base,
    information_request: { id: 'r1', state: 'OPEN', effective_state: 'OPEN', questions: ['ما النطاق؟'], rationale: 'x' },
  };
  const alternatives = decisionAlternativesView(approval, true, false);
  assert.equal(alternatives.find(item => item.id === 'approve').eligible, true);
  assert.equal(alternatives.find(item => item.id === 'information').eligible, false);
  assert.match(alternatives.find(item => item.id === 'information').unavailableReason, /مفتوح/);
  const missing = missingInformationView(approval);
  assert.ok(missing.some(item => item.kind === 'required' && /ما النطاق/.test(item.text)));
});

test('DC: unknown outcome blocks decision alternatives but keeps information eligible', () => {
  const alternatives = decisionAlternativesView(base, true, true);
  assert.equal(alternatives.find(item => item.id === 'approve').eligible, false);
  assert.equal(alternatives.find(item => item.id === 'information').eligible, true);
  const readiness = decisionReadinessView(base, true, true);
  assert.equal(readiness.canDecide, false);
  assert.ok(readiness.informationNotes.some(note => /غير مؤكدة/.test(note)));
});

test('DC: missing information distinguishes unavailable from optional support', () => {
  const items = missingInformationView({ ...base, asset: null, assessment: null, description: null, firewall: null });
  assert.ok(items.some(item => item.kind === 'unavailable' && /الأصل/.test(item.text)));
  assert.ok(items.some(item => item.kind === 'unavailable' && /تقييم المخاطر/.test(item.text)));
  assert.ok(items.some(item => item.kind === 'optional' && /وصف/.test(item.text)));
  const complete = missingInformationView(base);
  assert.ok(!complete.some(item => item.kind === 'unavailable'));
});

test('DC: policy context exposes only recorded references, never an invented standard', () => {
  const bare = policyContextView(base);
  assert.equal(bare.available, true);
  assert.deepEqual(bare.references, []);
  assert.ok(bare.findings.some(finding => /تقييم المخاطر/.test(finding)));
  const text = JSON.stringify(bare);
  assert.doesNotMatch(text, /ISO|PDPL|SDAIA|ممتثل|امتثال مؤكد/);
  const withFirewall = policyContextView({
    ...base,
    firewall: {
      action: 'ESCALATE', rule_id: 'FW-RULE-1', rule_version: 2, reason: 'تصعيد اصطناعي',
      checked_at: base.created_at, evidence_hash: 'hash-1', evidence_event: 'evt-1',
    },
  });
  assert.deepEqual(withFirewall.references, ['FW-RULE-1']);
  const empty = policyContextView({ ...base, assessment: null, review_reasons: [] });
  assert.equal(empty.available, false);
  assert.match(empty.note, /لا توجد سياسة/);
});

test('DC: evidence summary never presents the approval id as a ledger event', () => {
  const approval = {
    ...base,
    events: [{
      id: 'ddddddd4-4444-4444-8444-444444444444', sequence_no: 7, event_type: 'approval.requested',
      hash: 'abc123', created_at: base.created_at, payload: { approval_id: base.id },
    }],
  };
  const items = evidenceSummaryView(approval);
  const eventItem = items.find(item => item.kind === 'event');
  assert.ok(eventItem);
  assert.equal(eventItem.title, 'approval.requested');
  assert.doesNotMatch(JSON.stringify(items), new RegExp(base.id));
  assert.ok(items.some(item => item.kind === 'assessment'));
});

test('DC: advisory snapshot goes stale when identity, state or assessment changes', () => {
  const snapshot = advisorySnapshotFor(base);
  assert.deepEqual({ ...snapshot, context: undefined }, { context: undefined, approvalId: base.id, derivedStatus: 'PENDING', assessmentId: assessment.id });
  assert.equal(advisoryIsStale(snapshot, base), false);
  assert.equal(advisoryIsStale(snapshot, { ...base, id: 'eeeeeee5-5555-4555-8555-555555555555' }), true);
  assert.equal(advisoryIsStale(snapshot, { ...base, derived_status: 'APPROVED' }), true);
  assert.equal(advisoryIsStale(snapshot, { ...base, assessment: null }), true);
  assert.equal(advisoryIsStale(null, base), false);
  assert.equal(advisorySnapshotFor(null), null);
});

test('DC: null approval derivations stay explicitly empty, never zero-filled', () => {
  assert.equal(riskContextView(null).score, null);
  assert.equal(decisionReadinessView(null, true, false).informationState, 'missing');
  assert.ok(decisionAlternativesView(null, true, false).every(item => !item.eligible));
  assert.deepEqual(evidenceSummaryView(null), []);
  assert.ok(decisionIntelligenceFacts(null).every(fact => fact.category === 'unknown'));
});
