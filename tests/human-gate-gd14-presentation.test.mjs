// R12.8.2-G-D14 — Level-1 presentation derivations. Behavioural tests over
// the pure view functions: missing server values stay unavailable (never
// zero or guessed), authority follows the recorded approval state, and an
// unknown-outcome attempt blocks a fresh decision.
import test from 'node:test';
import assert from 'node:assert/strict';

const {
  authorityView, executiveSummaryFacts, governanceIndicators, hasPendingInformation, sourceProductLabel,
} = await import('../src/features/governance-lab/human-gate/presentation.ts');

const base = {
  id: '11111111-2222-3333-4444-555555555555',
  tenant_id: 't1',
  title: 'مراجعة طلب اصطناعي',
  description: null,
  status: 'PENDING',
  derived_status: 'PENDING',
  decision: null,
  decided_by: null,
  reason: null,
  requested_by: 'user-2',
  seeded: false,
  created_at: '2026-12-21T00:00:00.000Z',
  decided_at: null,
  expires_at: null,
  can_decide: true,
  review_block: null,
  is_requester: false,
  scenario: null,
  asset: null,
  assessment: null,
  firewall: null,
  review_reasons: [],
  events: [],
  information_request: null,
};

test('missing governance indicators stay unavailable, never zero or guessed', () => {
  const indicators = governanceIndicators(base);
  const byKey = Object.fromEntries(indicators.map(item => [item.key, item]));
  assert.equal(byKey.priority.available, false);
  assert.equal(byKey.priority.value, 'غير متاح');
  assert.equal(byKey.risk.available, false);
  assert.equal(byKey.risk.value, 'لا توجد بيانات');
  assert.equal(byKey.status.value, 'بانتظار القرار');
  assert.equal(byKey.status.code, 'PENDING');
  assert.equal(byKey.requester.available, true);
});

test('null approval renders an honest empty indicator strip', () => {
  for (const indicator of governanceIndicators(null)) assert.equal(indicator.available, false);
});

test('risk indicator comes only from a recorded assessment', () => {
  const approval = {
    ...base,
    assessment: {
      id: base.id, asset_id: base.id, asset_version: 1, likelihood: 3, impact: 3, score: 9,
      risk_level: 'HIGH', method_version: 'm1', created_at: base.created_at,
    },
  };
  const risk = governanceIndicators(approval).find(item => item.key === 'risk');
  assert.equal(risk.available, true);
  assert.match(risk.value, /9\/9/);
});

test('executive summary distinguishes recorded facts and missing reasons', () => {
  const facts = executiveSummaryFacts(base);
  assert.ok(facts.some(fact => fact.label === 'سبب المراجعة' && /لا سبب مسجل/.test(fact.value)));
  assert.ok(facts.some(fact => fact.label === 'العملية المطلوب مراجعتها' && fact.value === base.title));
  const withReason = executiveSummaryFacts({ ...base, review_reasons: ['HIGH_RISK_ASSESSMENT'] });
  assert.ok(withReason.some(fact => /تقييم المخاطر/.test(fact.value)));
});

test('summary surfaces pending information questions without inventing a legal conclusion', () => {
  const approval = { ...base, information_request: { id: 'r1', state: 'OPEN', questions: ['ما نطاق البيانات؟'], rationale: 'x' } };
  assert.equal(hasPendingInformation(approval), true);
  assert.equal(hasPendingInformation(base), false);
  const facts = executiveSummaryFacts(approval);
  assert.ok(facts.some(fact => fact.label === 'معلومات مطلوبة معلّقة' && /نطاق البيانات/.test(fact.value)));
  assert.doesNotMatch(JSON.stringify(facts), /امتثال|قانوني مؤكد/);
});

test('authority: authorized reviewer on a pending approval may decide', () => {
  const view = authorityView(base, true, false);
  assert.equal(view.canDecideNow, true);
  assert.equal(view.canRequestInformation, true);
  assert.deepEqual(view.allowedActions, ['اعتماد', 'رفض', 'طلب معلومات إضافية']);
  assert.equal(view.blockText, null);
});

test('authority (D14.1): an OPEN information request blocks a second one, not the decision', () => {
  const approval = {
    ...base,
    information_request: {
      id: 'r1', state: 'OPEN', effective_state: 'OPEN', questions: ['ما النطاق؟'], rationale: 'x',
    },
  };
  const view = authorityView(approval, true, false);
  assert.equal(view.canDecideNow, true);
  assert.equal(view.canRequestInformation, false);
  assert.equal(view.pendingInfo, true);
  assert.deepEqual(view.allowedActions, ['اعتماد', 'رفض']);
  assert.equal(hasPendingInformation(approval), true);
});

test('authority (D14.1): a RESPONDED request is history — pending clears and a new request is allowed', () => {
  const approval = {
    ...base,
    information_request: {
      id: 'r1', state: 'RESPONDED', effective_state: 'RESPONDED', questions: ['ما النطاق؟'], rationale: 'x',
    },
  };
  const view = authorityView(approval, true, false);
  assert.equal(view.pendingInfo, false);
  assert.equal(hasPendingInformation(approval), false);
  assert.equal(view.canRequestInformation, true);
  assert.doesNotMatch(JSON.stringify(executiveSummaryFacts(approval)), /معلومات مطلوبة معلّقة/);
});

test('authority (D14.1): an expired OPEN row is not pending information', () => {
  const approval = {
    ...base,
    information_request: {
      id: 'r1', state: 'OPEN', effective_state: 'EXPIRED', questions: ['ما النطاق؟'], rationale: 'x',
    },
  };
  assert.equal(hasPendingInformation(approval), false);
  // The server still sees a state='OPEN' row, so a second request stays blocked.
  assert.equal(authorityView(approval, true, false).canRequestInformation, false);
});

test('authority (D14.1): BINDING_INVALID blocks the decision but not an information request', () => {
  const approval = { ...base, can_decide: false, review_block: 'BINDING_INVALID' };
  const view = authorityView(approval, true, false);
  assert.equal(view.canDecideNow, false);
  assert.equal(view.canRequestInformation, true);
  assert.deepEqual(view.allowedActions, ['طلب معلومات إضافية']);
});

test('authority (D14.1): role and self-review blocks deny both decision and information request', () => {
  for (const reviewBlock of ['ROLE_NOT_PERMITTED', 'SELF_REVIEW', 'TRIAL_READ_ONLY', 'REQUEST_EXPIRED']) {
    const view = authorityView({ ...base, can_decide: false, review_block: reviewBlock }, true, false);
    assert.equal(view.canDecideNow, false, reviewBlock);
    assert.equal(view.canRequestInformation, false, reviewBlock);
  }
  const self = authorityView({ ...base, is_requester: true, can_decide: false, review_block: 'SELF_REVIEW' }, true, false);
  assert.equal(self.canRequestInformation, false);
});

test('authority (D14.1): unknown outcome blocks the decision retry, not the information action', () => {
  const view = authorityView(base, true, true);
  assert.equal(view.canDecideNow, false);
  assert.equal(view.canRequestInformation, true);
  assert.equal(view.unknownOutcome, true);
});

test('authority: self-review block and read-only workspace deny decision', () => {
  const selfReview = authorityView({ ...base, can_decide: false, review_block: 'SELF_REVIEW' }, true, false);
  assert.equal(selfReview.canDecideNow, false);
  assert.match(selfReview.blockText, /فصل المهام/);
  const readOnly = authorityView(base, false, false);
  assert.equal(readOnly.canDecideNow, false);
  assert.match(readOnly.blockText, /نافذة الكتابة/);
});

test('authority: unknown outcome blocks a fresh decision attempt', () => {
  const view = authorityView(base, true, true);
  assert.equal(view.unknownOutcome, true);
  assert.equal(view.canDecideNow, false);
  assert.deepEqual(view.allowedActions, ['طلب معلومات إضافية']);
});

test('authority: decided approval cannot be decided again', () => {
  const decided = { ...base, derived_status: 'APPROVED', decision: 'APPROVE', can_decide: false };
  const view = authorityView(decided, true, false);
  assert.equal(view.decided, true);
  assert.equal(view.canDecideNow, false);
  assert.deepEqual(view.allowedActions, []);
});

test('authority: null approval is never authorized', () => {
  const view = authorityView(null, true, false);
  assert.equal(view.authorized, false);
  assert.equal(view.canDecideNow, false);
});

test('source product label follows recorded links only', () => {
  assert.match(sourceProductLabel(base), /طلب عضو/);
  assert.match(sourceProductLabel({ ...base, seeded: true, requested_by: null }), /سيناريو نظامي/);
  const assessed = {
    ...base,
    assessment: {
      id: base.id, asset_id: base.id, asset_version: 1, likelihood: 1, impact: 1, score: 1,
      risk_level: 'LOW', method_version: 'm1', created_at: base.created_at,
    },
  };
  assert.match(sourceProductLabel(assessed), /تقييم مخاطر/);
});
