import test from 'node:test';
import assert from 'node:assert/strict';
import {
  METHOD, METHOD_VERSION, CALIBRATED_METHOD_VERSION, METHODOLOGY_VERSIONS,
  DATA_CLASS_RULES, RESIDUAL_DOCUMENTATION, REVIEW_RULES, MIN_CALIBRATION_SAMPLE,
  evaluate, methodologyApprovalDecision, resolveMethodology, methodologyRollbackImpact,
  acceptanceDecision, acceptanceEvidence, residualAssessment, reviewDue, assessmentInput,
  dataClassRule, classifications, acceptancePolicy, riyadhToday,
} from '../src/server/risk-engine/core.mjs';

const approval = {
  methodology_id: CALIBRATED_METHOD_VERSION,
  approver_id: 'owner-1',
  evidence_reference: 'EV-METHOD-001',
  rationale: 'اعتماد اصطناعي يوضح العينة والثقة والحدود ومراجعة مستقلة.',
  calibration_denominator: 40,
  confidence_level: 0.95,
  review_on: '2099-01-01',
};
const owner = { role: 'OWNER' };

test('every grade and matrix edge is a deterministic draft that never claims calibration or control reduction', () => {
  const expected = [['LOW','LOW','MEDIUM'],['LOW','MEDIUM','HIGH'],['MEDIUM','HIGH','HIGH']];
  const seen = new Set();
  for (let likelihood = 1; likelihood <= 3; likelihood++) {
    for (let impact = 1; impact <= 3; impact++) {
      const result = evaluate(likelihood, impact);
      assert.equal(result.score, likelihood * impact);
      assert.equal(result.risk_level, expected[likelihood - 1][impact - 1]);
      assert.equal(result.methodology_state, 'DRAFT_NOT_APPROVED');
      assert.equal(result.methodology_operational, false);
      assert.equal(result.calibration, 'NOT_CALIBRATED');
      assert.equal(result.controls_adjustment, 'NONE');
      assert.equal(result.requires_human_review, result.risk_level === 'HIGH');
      seen.add(result.risk_level);
    }
  }
  assert.deepEqual([...seen].sort(), ['HIGH','LOW','MEDIUM']);
  for (const value of [0, 4, 1.5, '1', null, NaN, undefined]) assert.throws(() => evaluate(value, 1), { code: 'INVALID_MATRIX' });
  assert.equal([...Array(9)].map((_, index) => (Math.floor(index / 3) + 1) * (index % 3 + 1)).includes(5), false);
});

test('thresholds, data classes and review rules are declared without silently changing the equation', () => {
  assert.deepEqual(METHOD.bands.map(band => [band.min, band.max, band.level]), [[1,2,'LOW'],[3,4,'MEDIUM'],[6,9,'HIGH']]);
  assert.equal(METHOD.thresholds.controls_adjustment, 'NONE');
  assert.equal(METHOD.thresholds.calibration_state, 'NOT_CALIBRATED');
  assert.deepEqual(Object.keys(DATA_CLASS_RULES), classifications);
  const ranks = classifications.map(name => DATA_CLASS_RULES[name].rank);
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
  for (const name of classifications) {
    const rule = dataClassRule(name);
    assert.ok(Number.isInteger(rule.minimum_likelihood) && rule.minimum_likelihood >= 1 && rule.minimum_likelihood <= 3);
    assert.equal(Object.hasOwn(rule, 'score_offset'), false);
    assert.equal(Object.hasOwn(rule, 'controls_adjustment'), false);
  }
  assert.equal(DATA_CLASS_RULES.CONFIDENTIAL.requires_external_impact_review, true);
  assert.equal(DATA_CLASS_RULES.RESTRICTED.requires_external_impact_review, true);
  assert.throws(() => dataClassRule('OTHER'), { code: 'INVALID_CLASSIFICATION' });
  assert.equal(REVIEW_RULES.timezone, 'Asia/Riyadh');
  assert.equal(REVIEW_RULES.acceptance_requires_future_review_on, true);
  assert.equal(reviewDue('2000-01-01'), true);
  assert.equal(reviewDue('9999-12-31'), false);
  assert.equal(reviewDue(riyadhToday()), true);
});

test('residual calculation is documented, requires both axes, and never subtracts by control count', () => {
  assert.equal(RESIDUAL_DOCUMENTATION.version, 'risk-residual-documentation-v1');
  assert.equal(RESIDUAL_DOCUMENTATION.controls_adjustment, 'NONE');
  assert.match(RESIDUAL_DOCUMENTATION.formula, /residual_likelihood × residual_impact/);
  assert.equal(residualAssessment({}).residual_score, null);
  assert.throws(() => residualAssessment({ residual_likelihood: 2 }), { code: 'INCOMPLETE_RESIDUAL_MATRIX' });
  assert.throws(() => residualAssessment({ residual_likelihood: 4, residual_impact: 2 }), { code: 'INVALID_RESIDUAL_MATRIX' });
  const shortControl = residualAssessment({ residual_likelihood: 2, residual_impact: 2, control_description: 'x' });
  const longControl = residualAssessment({ residual_likelihood: 2, residual_impact: 2, control_description: 'ضوابط متعددة '.repeat(20) });
  assert.equal(shortControl.residual_score, 4);
  assert.deepEqual(shortControl, longControl);
  assert.equal(shortControl.residual_documentation_version, RESIDUAL_DOCUMENTATION.version);
  assert.equal(shortControl.controls_adjustment, 'NONE');
});

test('methodology approval requires explicit owner evidence, a sample, confidence and a future review', () => {
  const incomplete = methodologyApprovalDecision({ member: owner, actorId: 'owner-1', approval: {} });
  assert.equal(incomplete.approved, false);
  assert.equal(incomplete.state, 'DRAFT_NOT_APPROVED');
  assert.ok(incomplete.reasons.includes('METHODOLOGY_VERSION_NOT_RECOGNIZED'));
  assert.ok(incomplete.reasons.includes('EVIDENCE_REFERENCE_REQUIRED'));
  assert.equal(methodologyApprovalDecision({ member: { role: 'ADMIN' }, actorId: 'owner-1', approval }).approved, false);
  assert.ok(methodologyApprovalDecision({ member: { role: 'ADMIN' }, actorId: 'owner-1', approval }).reasons.includes('OWNER_REQUIRED'));
  assert.ok(methodologyApprovalDecision({ member: owner, actorId: 'owner-2', approval }).reasons.includes('APPROVER_IDENTITY_MISMATCH'));
  assert.ok(methodologyApprovalDecision({ member: owner, actorId: 'owner-1', approval: { ...approval, calibration_denominator: MIN_CALIBRATION_SAMPLE - 1 } }).reasons.includes('CALIBRATION_SAMPLE_INSUFFICIENT'));
  assert.ok(methodologyApprovalDecision({ member: owner, actorId: 'owner-1', approval: { ...approval, confidence_level: 0.5 } }).reasons.includes('CONFIDENCE_LEVEL_INVALID'));
  assert.ok(methodologyApprovalDecision({ member: owner, actorId: 'owner-1', approval: { ...approval, review_on: riyadhToday() } }).reasons.includes('APPROVAL_REVIEW_DUE'));
  assert.ok(methodologyApprovalDecision({ member: owner, actorId: 'owner-1', approval: { ...approval, rationale: 'short' } }).reasons.includes('RATIONALE_REQUIRED'));

  const accepted = methodologyApprovalDecision({ member: owner, actorId: 'owner-1', approval });
  assert.equal(accepted.approved, true);
  assert.equal(accepted.operational, true);
  assert.equal(accepted.state, 'CALIBRATED_APPROVED');
  assert.equal(resolveMethodology(null).state, 'DRAFT_NOT_APPROVED');
  assert.equal(resolveMethodology(null).operational, false);
  const operational = resolveMethodology(approval, { member: owner, actorId: 'owner-1' });
  assert.equal(operational.id, CALIBRATED_METHOD_VERSION);
  assert.equal(operational.operational, true);
  assert.equal(operational.calibration, 'OWNER_APPROVED');
  assert.equal(operational.thresholds.calibration_state, 'OWNER_APPROVED');
  assert.equal(operational.approval.evidence_reference, 'EV-METHOD-001');
  assert.equal(METHODOLOGY_VERSIONS[CALIBRATED_METHOD_VERSION].operational, false);
  const calibrated = evaluate(3, 3, { methodology: operational });
  assert.equal(calibrated.method_version, CALIBRATED_METHOD_VERSION);
  assert.equal(calibrated.methodology_operational, true);
  assert.equal(calibrated.score, 9);
  const input = assessmentInput({ asset_version: 1, likelihood: 2, impact: 2, likelihood_reason: 'سبب اصطناعي', impact_reason: 'أثر اصطناعي', controls_reason: 'ضوابط اصطناعية' }, operational);
  assert.equal(input.method_version, CALIBRATED_METHOD_VERSION);
  assert.equal(input.methodology_operational, true);
  assert.equal(input.score, 4);
  assert.equal(input.controls_adjustment, 'NONE');
});

test('rollback invalidates affected reviews and acceptance grants without rewriting history', () => {
  const assessment = { id: 'assessment-1', method_version: CALIBRATED_METHOD_VERSION };
  const treatment = { status: 'ACCEPTED' };
  const impact = methodologyRollbackImpact({ activeMethodId: METHOD_VERSION, assessment, treatment, review: { id: 'review-1' } });
  assert.equal(impact.requires_reassessment, true);
  assert.equal(impact.invalidates.all_reviews, true);
  assert.equal(impact.invalidates.acceptance_grants, true);
  assert.equal(impact.action, 'REASSESS_AND_REAPPROVE');
  assert.equal(impact.history_rewritten, false);
  const current = methodologyRollbackImpact({ activeMethodId: CALIBRATED_METHOD_VERSION, assessment, treatment });
  assert.equal(current.requires_reassessment, false);
  assert.equal(current.action, 'NONE');
});

test('human acceptance evidence is deterministic and only exists for an allowed decision', () => {
  const asset = { id: 'asset-1', version: 2, lifecycle_status: 'ACTIVE' };
  const assessment = { id: 'assessment-1', asset_version: 2, method_version: METHOD_VERSION, risk_level: 'MEDIUM', evaluator_id: 'evaluator-1' };
  const treatment = { treatment_version: 1, status: 'ACCEPTED', residual_score: 4, residual_level: 'MEDIUM', review_on: '2099-01-01', rationale: 'تعليل اصطناعي كافٍ لقبول الخطر.' };
  const decision = acceptanceDecision(asset, assessment, treatment, owner, 'owner-1');
  assert.equal(decision.allowed, true);
  const stale = acceptanceDecision(asset, assessment, treatment, owner, 'owner-1', { methodologyReviewRequired: true });
  assert.equal(stale.allowed, false);
  assert.ok(stale.reasons.includes('METHODOLOGY_REVIEW_REQUIRED'));
  const evidence = acceptanceEvidence({ asset, assessment, treatment, decision, actorId: 'owner-1' });
  assert.equal(evidence.schema, 'risk-acceptance-evidence-v1');
  assert.equal(evidence.deployment_authorized, false);
  assert.equal(evidence.policy_override, false);
  assert.match(evidence.digest, /^[a-f0-9]{64}$/);
  assert.equal(evidence.methodology_version, METHOD_VERSION);
  assert.equal(evidence.digest, acceptanceEvidence({ asset, assessment, treatment, decision, actorId: 'owner-1' }).digest);
  assert.notEqual(evidence.digest, acceptanceEvidence({ asset, assessment, treatment: { ...treatment, residual_score: 6 }, decision, actorId: 'owner-1' }).digest);
  assert.throws(() => acceptanceEvidence({ asset, assessment, treatment, decision: { allowed: false, policy_version: acceptancePolicy.version }, actorId: 'owner-1' }), { code: 'ACCEPTANCE_NOT_ALLOWED' });
});
