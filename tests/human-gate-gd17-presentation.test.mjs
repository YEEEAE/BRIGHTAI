// R12.8.2-G-D17 — Level-4 Technical Audit & Traceability derivations.
// Behavioural tests over the pure view functions: identifiers, timestamps and
// policy versions come only from recorded server fields; accountability names
// the recorded human actor; relationships are emitted only where a recorded
// field proves the link; verification claims stay bounded to the tenant chain
// coverage; inference metadata is advisory and read-only; the sanitized
// metadata pack is allowlisted; receipt inspection is exact-key and honest
// about UNCONFIRMED.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appendLedgerEntry, verifyLedgerChain } from '../src/engines/governance/index.mjs';

const {
  auditAccountability, auditIdentifiers, auditInferenceMetadata, auditPolicyVersions,
  auditRelationships, auditTimestamps, auditTraceabilityRefs, auditVerificationItems, evidenceInventory,
  auditVerificationSummary, AUDIT_SANITIZATION_VERSION, eventIntegrity, receiptKeyValid,
  receiptView, sanitizedAuditMetadata,
} = await import('../src/features/governance-lab/human-gate/presentation.ts');

const hash = n => String(n).padStart(64, '0');
const tenant = 't1';
const approvalId = '11111111-2222-3333-4444-555555555555';
const asset = {
  id: 'aaaaaaa1-1111-4111-8111-111111111111', name: 'أصل اصطناعي', purpose: 'هدف اصطناعي',
  data_class: 'INTERNAL', version: 3,
};
const assessment = {
  id: 'bbbbbbb2-2222-4222-8222-222222222222', asset_id: asset.id, asset_version: 3,
  likelihood: 2, impact: 3, score: 6, risk_level: 'HIGH', method_version: 'risk-method-v1',
  created_at: '2026-12-21T00:00:00.000Z',
  details: { controls: 'ضوابط اصطناعية', effectiveness: 'متوسطة اصطناعية', treatment: 'معالجة اصطناعية' },
};
const firewall = {
  action: 'ESCALATE', check_id: 'ccccccc3-3333-4333-8333-333333333333', rule_id: 'FW-RULE-1',
  rule_version: 2, reason: 'تصعيد اصطناعي', checked_at: '2026-12-21T02:00:00.000Z',
  evidence_hash: hash(2), evidence_event: 'eeeeeee2-2222-4222-8222-222222222222',
};
const infoRequest = {
  id: '99999999-8888-4777-8666-555555555555', approval_id: approvalId,
  state: 'RESPONDED', effective_state: 'RESPONDED',
  questions: ['ما النطاق؟'], rationale: 'سبب اصطناعي', requested_by: 'user-9', responded_by: 'user-2',
  requested_at: '2026-12-21T04:00:00.000Z', due_at: '2026-12-21T06:00:00.000Z',
  responded_at: '2026-12-21T05:00:00.000Z', response: 'النطاق الاصطناعي محدد.', response_evidence: [],
};
const eventId = n => `eeeeeee${n}-2222-4222-8222-22222222222${n}`;
const event = (n, type, payload = {}) => ({
  tenant_id: tenant, id: eventId(n), sequence_no: n, event_type: type,
  hash: hash(n), previous_hash: n > 1 ? hash(n - 1) : null,
  created_at: `2026-12-21T0${n}:00:00.000Z`, payload,
});
const envelope = (policy, origin, actor = 'user-2') => ({
  policy_version: policy, event_version: '1.0', actor_ref: actor, product_origin: origin,
});
const events = [
  event(1, 'approval.requested', {
    approval_id: approvalId, status: 'PENDING', event: envelope('policy-v2', 'human-gate'),
  }),
  event(2, 'firewall.checked', {
    correlation_id: approvalId, check_id: firewall.check_id, action: 'ESCALATE',
    event: envelope('policy-v2', 'firewall'),
  }),
  event(3, 'assessment.created', {
    assessment_id: assessment.id, approval_id: approvalId,
    event: envelope('policy-v3', 'risk-engine'),
  }),
  event(4, 'approval.advisory.completed', {
    approval_id: approvalId, correlation_id: approvalId,
    inference_id: '77777777-6666-4555-8444-333333333333',
    product: 'human-gate', operation: 'trial-advisory',
    prompt_version: 'hg-advisory-v2', prompt_id: 'prompt-1', prompt_library_version: 'lib-v1',
    prompt_digest: hash(41), system_digest: hash(42),
    requested_model: 'qwen/qwen3.8-27b', model: 'qwen/qwen3.8-27b', provider: 'groq',
    latency_ms: 120, input_tokens: 100, output_tokens: 40, attempts: 1,
    gateway_id: 'gw-1', model_digest: hash(43), schema: 'aigas-advisory-v1',
    validation_result: 'PASSED', decision_effect: 'NONE', authority: 'ADVISORY_ONLY',
    output_digest: hash(44), evidence_hash: hash(45), requires_human_review: true,
    event: envelope('policy-v3', 'human-gate'),
  }),
  event(5, 'human_gate.information_requested', {
    approval_id: approvalId, information_request_id: infoRequest.id, workflow_id: 'wf-123',
    event: envelope('policy-v3', 'human-gate'),
  }),
];
const coverage = events.map((entry, index) => ({
  id: entry.id, hash: entry.hash, sequence_no: entry.sequence_no, tenant_id: tenant, position: index,
}));
const base = {
  id: approvalId, tenant_id: tenant, title: 'مراجعة اصطناعية', description: 'وصف اصطناعي',
  status: 'PENDING', derived_status: 'PENDING', decision: null, decided_by: null, reason: null,
  requested_by: 'user-2', seeded: true,
  created_at: '2026-12-21T00:00:00.000Z', decided_at: null, expires_at: '2026-12-22T00:00:00.000Z',
  can_decide: true, review_block: null, is_requester: false, scenario: 'high-risk-review-v1',
  asset, assessment, firewall,
  review_reasons: ['HIGH_RISK_ASSESSMENT'],
  events,
  information_request: null,
  information_requests: [infoRequest],
  ledger_integrity: { state: 'VERIFIED', reason: 'CHAIN_MATCH', checked: 5, head: hash(5), event_coverage: coverage },
};

test('TA-19: real ledger verification bounds audit claims after tampering', () => {
  const ledger = [];
  for (let n = 1; n <= 4; n++) {
    ledger.push({
      ...appendLedgerEntry({
        tenant_id: tenant, sequence_no: n, previous_hash: ledger.at(-1)?.hash ?? null,
        event_type: n === 2 ? 'firewall.checked' : 'approval.requested',
        payload: n === 2 ? { correlation_id: approvalId, check_id: firewall.check_id } : { approval_id: approvalId },
        created_at: '2026-12-21T00:00:00.000Z', created_by: 'synthetic-actor',
      }),
      id: eventId(n),
    });
  }
  const snapshot = rows => {
    const result = verifyLedgerChain(rows);
    return {
      ...base, events: rows, firewall: { ...firewall, evidence_hash: rows[1].hash },
      ledger_integrity: {
        ...result,
        event_coverage: rows.slice(0, result.checked + (result.state === 'BLOCKED' ? 1 : 0))
          .map((row, position) => ({
            id: row.id, hash: row.hash, sequence_no: row.sequence_no, tenant_id: row.tenant_id, position,
          })),
      },
    };
  };
  const valid = snapshot(ledger);
  assert.equal(valid.ledger_integrity.state, 'VERIFIED');
  assert.ok(ledger.every(row => eventIntegrity(valid, row) === 'VERIFIED'));
  assert.equal(evidenceInventory(valid).find(item => item.kind === 'firewall')?.integrityState, 'VERIFIED');
  for (const [change, reason] of [
    [{ payload: { tampered: true } }, 'EVENT_HASH_MISMATCH'],
    [{ sequence_no: 9 }, 'SEQUENCE_MISMATCH'],
    [{ previous_hash: 'f'.repeat(64) }, 'PREVIOUS_HASH_MISMATCH'],
  ]) {
    const altered = ledger.map((row, index) => index === 2 ? { ...row, ...change } : row);
    const current = snapshot(altered);
    assert.equal(current.ledger_integrity.reason, reason);
    assert.deepEqual(altered.map(row => eventIntegrity(current, row)),
      ['VERIFIED', 'VERIFIED', 'VERIFICATION_FAILED', 'NOT_VERIFIED']);
    assert.equal(auditVerificationSummary(current).coveredEvents, 2);
  }
  assert.equal(eventIntegrity(valid, { ...ledger[0], tenant_id: 'foreign' }), 'NOT_VERIFIED');
  assert.equal(eventIntegrity(valid, { ...ledger[0], hash: 'malformed' }), 'NOT_VERIFIED');
  for (const malformed of [{}, 'invalid', [null, 0, {}]]) {
    const current = { ...valid, ledger_integrity: { ...valid.ledger_integrity, event_coverage: malformed } };
    assert.equal(eventIntegrity(current, ledger[0]), 'NOT_VERIFIED');
    assert.equal(auditVerificationSummary(current).coveredEvents, 0);
  }
  assert.equal(eventIntegrity({ ...valid, ledger_integrity: { ...valid.ledger_integrity, event_coverage: [] } }, ledger[0]), 'NOT_VERIFIED');
  assert.equal(eventIntegrity(valid, { ...ledger[0], hash: 'f'.repeat(64) }), 'NOT_VERIFIED');
  const wrongBinding = { ...valid, firewall: { ...valid.firewall, check_id: 'unrelated' } };
  assert.equal(evidenceInventory(wrongBinding).find(item => item.kind === 'firewall')?.integrityState, 'NOT_VERIFIED');
});

test('TA: authorized identifiers are recorded values only, never invented', () => {
  const rows = auditIdentifiers(base);
  const values = rows.map(row => row.value);
  for (const expected of [approvalId, tenant, asset.id, assessment.id, firewall.check_id, firewall.evidence_event,
    infoRequest.id, 'wf-123', '77777777-6666-4555-8444-333333333333', ...events.map(entry => entry.id)]) {
    assert.ok(values.includes(expected), `missing recorded identifier ${expected}`);
  }
  assert.ok(rows.every(row => row.source.length > 0 && row.value.length <= 128));
  assert.equal(new Set(rows.map(row => `${row.kind}:${row.value}`)).size, rows.length, 'deduplicated');
  assert.deepEqual(auditIdentifiers(null), []);
  // Unrecorded or malformed identifiers are never synthesised.
  const bare = auditIdentifiers({ ...base, asset: null, assessment: null, firewall: null, events: [], information_requests: [] });
  assert.ok(bare.every(row => row.value === approvalId || row.value === tenant || row.value === 'user-2'
    || row.value === 'high-risk-review-v1'));
  const malformed = auditIdentifiers({ ...base, id: 'has space and !', events: [] });
  assert.ok(!malformed.some(row => row.value === 'has space and !'));
});

test('TA: timestamps preserve exact recorded ISO values and omit invalid ones', () => {
  const rows = auditTimestamps(base);
  assert.equal(rows.find(row => row.source === 'approval.created_at').iso, base.created_at);
  assert.equal(rows.find(row => row.source === 'approval.expires_at').iso, base.expires_at);
  assert.equal(rows.find(row => row.source === 'approval.assessment.created_at').iso, assessment.created_at);
  assert.equal(rows.find(row => row.source === 'approval.firewall.checked_at').iso, firewall.checked_at);
  assert.equal(rows.filter(row => row.source === 'approval.events[].created_at').length, 5);
  assert.ok(rows.every(row => /^\d{4}-\d{2}-\d{2}T/.test(row.iso)));
  const invalid = auditTimestamps({ ...base, created_at: '2026-12-21 00:00', decided_at: 'yesterday', expires_at: null });
  assert.ok(!invalid.some(row => row.source === 'approval.created_at'));
  assert.ok(!invalid.some(row => row.source === 'approval.decided_at'));
  assert.deepEqual(auditTimestamps(null), []);
});

test('TA: policy versions group recorded sources and keep missing versions explicit', () => {
  const rows = auditPolicyVersions(base);
  const policy = rows.filter(row => row.label === 'إصدار سياسة الأحداث المسجّل');
  assert.deepEqual(policy.map(row => row.value).sort(), ['policy-v2', 'policy-v3']);
  assert.deepEqual(policy.find(row => row.value === 'policy-v2').sources.sort(),
    ['#1 approval.requested', '#2 firewall.checked']);
  assert.ok(rows.some(row => row.label === 'منهجية تقييم المخاطر' && row.value === 'risk-method-v1'));
  assert.ok(rows.some(row => row.label === 'قاعدة جدار الحماية وإصدارها' && row.value === 'FW-RULE-1 · النسخة 2'));
  assert.ok(rows.some(row => row.label === 'إصدار موجّه الاستدلال الاستشاري' && row.value === 'hg-advisory-v2'));
  assert.ok(rows.some(row => row.label === 'مكتبة الموجّهات الاستشارية' && row.value === 'lib-v1'));
  const bare = auditPolicyVersions({ ...base, assessment: null, firewall: null, events: [] });
  assert.ok(bare.some(row => row.label === 'إصدار سياسة الأحداث المسجّل' && row.recorded === false && row.value === null));
  assert.ok(bare.some(row => row.label === 'منهجية تقييم المخاطر' && row.recorded === false));
  assert.deepEqual(auditPolicyVersions(null), []);
});

test('TA: accountability names the recorded human decision, actor and reason', () => {
  const decided = {
    ...base, status: 'APPROVED', derived_status: 'APPROVED', decision: 'APPROVE',
    decided_by: 'user-2', decided_at: '2026-12-21T07:00:00.000Z', reason: 'مبرّر القرار الاصطناعي',
    can_decide: false,
    events: [
      ...events,
      event(6, 'approval.decided', {
        approval_id: approvalId, decision: 'APPROVE', event: envelope('policy-v3', 'human-gate'),
      }),
    ],
    ledger_integrity: {
      state: 'VERIFIED', reason: 'CHAIN_MATCH', checked: 6, head: hash(6),
      event_coverage: [...coverage, { id: eventId(6), hash: hash(6), sequence_no: 6, tenant_id: tenant, position: 5 }],
    },
  };
  const view = auditAccountability(decided);
  assert.equal(view.decision, 'APPROVE');
  assert.ok(view.decisionLabel);
  assert.equal(view.decidedBy, 'user-2');
  assert.equal(view.decidedAt, decided.decided_at);
  assert.equal(view.reason, 'مبرّر القرار الاصطناعي');
  assert.equal(view.deciderIsRequester, true);
  assert.equal(view.recorded, true);
  assert.equal(view.decisionEvent.sequenceNo, 6);
  assert.equal(view.decisionEvent.integrityState, 'VERIFIED');
  // Pending request: no decision, no actor, no fabricated timestamp.
  const pending = auditAccountability(base);
  assert.equal(pending.recorded, false);
  assert.equal(pending.decision, null);
  assert.equal(pending.decidedBy, null);
  assert.equal(pending.decisionEvent, null);
  assert.equal(pending.canDecide, true);
  // Independent reviewer: decider differs from requester.
  const independent = auditAccountability({ ...decided, decided_by: 'user-9' });
  assert.equal(independent.deciderIsRequester, false);
  assert.equal(auditAccountability(null), null);
});

test('TA: relationships and timeline come only from recorded link fields', () => {
  const graph = auditRelationships(base);
  const refs = new Set(graph.nodes.map(node => node.ref));
  for (const expected of [`approval:${approvalId}`, `asset:${asset.id}`, `assessment:${assessment.id}`,
    `firewall:${firewall.check_id}`, `info:${infoRequest.id}`, 'workflow:wf-123', ...events.map(entry => `event:${entry.id}`)]) {
    assert.ok(refs.has(expected), `missing node ${expected}`);
  }
  const edge = (from, to) => graph.edges.some(item => item.from === from && item.to === to);
  assert.ok(edge(`approval:${approvalId}`, `asset:${asset.id}`));
  assert.ok(edge(`approval:${approvalId}`, `assessment:${assessment.id}`));
  assert.ok(edge(`assessment:${assessment.id}`, `asset:${asset.id}`));
  assert.ok(edge(`approval:${approvalId}`, `firewall:${firewall.check_id}`));
  assert.ok(edge(`event:${eventId(2)}`, `firewall:${firewall.check_id}`));
  assert.ok(edge(`event:${eventId(1)}`, `approval:${approvalId}`));
  assert.ok(edge(`event:${eventId(3)}`, `assessment:${assessment.id}`));
  assert.ok(edge(`event:${eventId(5)}`, `info:${infoRequest.id}`));
  assert.ok(edge(`event:${eventId(5)}`, 'workflow:wf-123'));
  assert.ok(edge(`event:${eventId(1)}`, `event:${eventId(2)}`), 'previous_hash chain edge');
  assert.equal(graph.unconfirmed.length, 0);
  assert.deepEqual(graph.timeline.map(item => item.sequenceNo), [1, 2, 3, 4, 5]);
  assert.equal(graph.timeline[0].chainLink, 'first');
  assert.ok(graph.timeline.slice(1).every(item => item.chainLink === 'matched'));
  assert.ok(graph.timeline.every(item => item.integrityState === 'VERIFIED'));

  // Missing firewall anchor: relationship is unconfirmed, never silently drawn.
  const brokenFirewall = auditRelationships({
    ...base,
    firewall: { ...firewall, evidence_hash: hash(99) },
  });
  assert.ok(!brokenFirewall.edges.some(item => item.to === `firewall:${firewall.check_id}`));
  assert.ok(brokenFirewall.unconfirmed.some(item => item.to === `firewall:${firewall.check_id}`));
  // Mismatched assessment asset is exposed, not relinked.
  const mismatched = auditRelationships({ ...base, assessment: { ...assessment, asset_id: 'ddddddd4-4444-4444-8444-444444444444' } });
  assert.ok(!mismatched.edges.some(item => item.from === `assessment:${assessment.id}` && item.to === `asset:${asset.id}`));
  assert.ok(mismatched.unconfirmed.some(item => item.from === `assessment:${assessment.id}`));
  // Mismatched information request approval id is exposed.
  const foreignInfo = auditRelationships({
    ...base, information_requests: [{ ...infoRequest, approval_id: 'fffffff6-6666-4666-8666-666666666666' }],
  });
  assert.ok(foreignInfo.unconfirmed.some(item => item.to === `info:${infoRequest.id}`));
  assert.deepEqual(auditRelationships(null), { nodes: [], edges: [], unconfirmed: [], timeline: [] });
});

test('TA: broken previous_hash is surfaced as mismatch and unknown, not matched', () => {
  const broken = {
    ...base,
    events: events.map(entry => entry.sequence_no === 3
      ? { ...entry, previous_hash: 'f'.repeat(64) } : entry),
  };
  const graph = auditRelationships(broken);
  assert.equal(graph.timeline.find(item => item.sequenceNo === 3).chainLink, 'mismatch');
  assert.ok(!graph.edges.some(item => item.from === `event:${eventId(2)}` && item.to === `event:${eventId(3)}`));
  assert.ok(graph.unconfirmed.some(item => item.from === `event:${eventId(2)}` && item.to === `event:${eventId(3)}`));
  // A first event without previous_hash but sequence > 1 has no provable link.
  const orphan = auditRelationships({ ...base, events: [{ ...events[0], sequence_no: 2, previous_hash: null }] });
  assert.equal(orphan.timeline[0].chainLink, 'unknown');
  // A non-adjacent event subset is unknown, not a false hash mismatch.
  const gap = auditRelationships({ ...base, events: [events[0], events[2]] });
  assert.equal(gap.timeline[1].chainLink, 'unknown');
  assert.ok(gap.unconfirmed.some(item => item.to === `event:${eventId(3)}`));
});

test('TA: verification inspector claims only covered rows and fails closed at a break', () => {
  const items = auditVerificationItems(base);
  assert.equal(items.length, 5);
  assert.ok(items.every(item => item.integrityState === 'VERIFIED' && item.covered && item.coveragePosition != null));
  assert.equal(items[1].previousHash, hash(1));
  assert.equal(items[1].actorRef, 'user-2');
  assert.equal(items[1].policyVersion, 'policy-v2');
  assert.equal(items[1].productOrigin, 'firewall');
  const summary = auditVerificationSummary(base);
  assert.equal(summary.state, 'VERIFIED');
  assert.equal(summary.checked, 5);
  assert.equal(summary.coveredEvents, 5);
  assert.equal(summary.totalEvents, 5);
  assert.equal(summary.failure, null);

  const blocked = {
    ...base,
    ledger_integrity: {
      state: 'BLOCKED', reason: 'EVENT_HASH_MISMATCH', index: 1, checked: 1, head: hash(2),
      event_coverage: coverage.slice(0, 2),
    },
  };
  const blockedItems = auditVerificationItems(blocked);
  assert.equal(blockedItems[0].integrityState, 'VERIFIED');
  assert.equal(blockedItems[1].integrityState, 'VERIFICATION_FAILED');
  assert.equal(blockedItems[2].integrityState, 'NOT_VERIFIED');
  assert.equal(blockedItems[2].covered, false);
  const blockedSummary = auditVerificationSummary(blocked);
  assert.equal(blockedSummary.state, 'VERIFICATION_FAILED');
  assert.equal(blockedSummary.ledgerState, 'BLOCKED');
  assert.equal(blockedSummary.failure.index, 1);
  assert.equal(blockedSummary.failure.checked, 1);
  assert.equal(blockedSummary.failure.eventRef, `event:${eventId(2)}`);
  assert.equal(blockedSummary.coveredEvents, 1);

  // A hash that no longer matches its coverage row cannot be VERIFIED.
  const altered = {
    ...base,
    events: events.map(entry => entry.sequence_no === 2 ? { ...entry, hash: 'e'.repeat(64) } : entry),
  };
  assert.equal(eventIntegrity(altered, altered.events[1]), 'NOT_VERIFIED');
  assert.ok(!auditVerificationItems(altered).some(item => item.sequenceNo === 2 && item.integrityState === 'VERIFIED'));

  // No chain result: no coverage claim at all.
  const noChain = auditVerificationItems({ ...base, ledger_integrity: undefined });
  assert.ok(noChain.every(item => item.integrityState === 'NOT_VERIFIED' && item.coveragePosition === null));
  const noChainSummary = auditVerificationSummary({ ...base, ledger_integrity: undefined });
  assert.equal(noChainSummary.state, 'UNAVAILABLE');
  assert.equal(noChainSummary.coveredEvents, 0);
  assert.equal(auditVerificationSummary(null).state, 'UNAVAILABLE');
  assert.deepEqual(auditVerificationItems(null), []);
});

test('TA: advisory inference metadata is read from recorded advisory events only', () => {
  const records = auditInferenceMetadata(base);
  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.sequenceNo, 4);
  assert.equal(record.inferenceId, '77777777-6666-4555-8444-333333333333');
  assert.equal(record.model, 'qwen/qwen3.8-27b');
  assert.equal(record.provider, 'groq');
  assert.equal(record.promptVersion, 'hg-advisory-v2');
  assert.equal(record.promptLibraryVersion, 'lib-v1');
  assert.equal(record.latencyMs, 120);
  assert.equal(record.inputTokens, 100);
  assert.equal(record.outputTokens, 40);
  assert.equal(record.decisionEffect, 'NONE');
  assert.equal(record.authority, 'ADVISORY_ONLY');
  assert.equal(record.advisoryOnly, true);
  assert.equal(record.integrityState, 'VERIFIED');
  // A request with no advisory event exposes no inference data.
  assert.deepEqual(auditInferenceMetadata({ ...base, events: events.slice(0, 3) }), []);
  assert.deepEqual(auditInferenceMetadata(null), []);
  // Missing fields stay null, never fabricated.
  const sparse = auditInferenceMetadata({
    ...base,
    events: [event(1, 'approval.advisory.completed', { approval_id: approvalId })],
  });
  assert.equal(sparse[0].model, null);
  assert.equal(sparse[0].provider, null);
  assert.equal(sparse[0].advisoryOnly, false);
  assert.equal(sparse[0].latencyMs, null);
});

test('TA: traceability references are the recorded ids only', () => {
  const refs = auditTraceabilityRefs(base);
  assert.equal(refs.approvalId, approvalId);
  assert.equal(refs.assessmentId, assessment.id);
  assert.equal(refs.firewallCheckId, firewall.check_id);
  assert.equal(refs.ledgerEventId, eventId(1));
  assert.deepEqual(refs.eventIds, events.map(entry => entry.id));
  assert.deepEqual(refs.workflowIds, ['wf-123']);
  const bare = auditTraceabilityRefs({ ...base, assessment: null, firewall: null, events: [] });
  assert.equal(bare.assessmentId, null);
  assert.equal(bare.firewallCheckId, null);
  assert.equal(bare.ledgerEventId, null);
  assert.deepEqual(bare.eventIds, []);
  assert.deepEqual(bare.workflowIds, []);
  assert.deepEqual(auditTraceabilityRefs(null), {
    approvalId: '', assessmentId: null, firewallCheckId: null, ledgerEventId: null, eventIds: [], workflowIds: [],
  });
});

test('TA: sanitized metadata is allowlisted, redacts secrets/free text, and is JSON-safe', () => {
  const withSecrets = {
    ...base,
    reason: 'نص حر يجب ألا يظهر',
    events: [
      ...events.map(entry => entry.sequence_no === 4
        ? { ...entry, payload: { ...entry.payload, provider: 'Bearer super-secret-value', api_key: 'DEMO_TEST_KEY' } }
        : entry),
      { ...event(6, 'approval.decided', { decision: 'APPROVE' }), tenant_id: 'other-tenant' },
    ],
  };
  const view = sanitizedAuditMetadata(withSecrets);
  assert.equal(view.sanitization.version, AUDIT_SANITIZATION_VERSION);
  assert.ok(view.sanitization.redacted_field_count > 0);
  assert.equal(view.case.approval_id, approvalId);
  assert.equal(view.case.tenant_id, tenant);
  assert.ok(!('title' in view.case) && !('reason' in view.case) && !('description' in view.case));
  assert.equal(view.events.length, 5, 'foreign-tenant event excluded');
  assert.ok(view.events.every(entry => entry.tenant_id === tenant));
  const advisory = view.events.find(entry => entry.sequence_no === 4);
  assert.equal(advisory.envelope.policy_version, 'policy-v3');
  assert.equal(advisory.envelope.actor_ref, 'user-2');
  assert.equal(advisory.payload.prompt_version, 'hg-advisory-v2');
  assert.equal(advisory.payload.provider, undefined, 'secret-shaped value removed');
  assert.equal(advisory.payload.api_key, undefined, 'non-allowlisted key removed');
  assert.equal(view.policy_versions.assessment_method_version, 'risk-method-v1');
  assert.equal(view.integrity.state, 'VERIFIED');
  assert.equal(view.inference.length, 1);
  assert.equal(view.inference[0].advisory_only, true);
  const serialized = JSON.stringify(view);
  assert.ok(!serialized.includes('super-secret-value'));
  assert.ok(!serialized.includes('DEMO_TEST_KEY'));
  assert.ok(!serialized.includes('نص حر يجب ألا يظهر'));
  assert.equal(sanitizedAuditMetadata(null), null);
});

test('TA: receipt inspection accepts exact UUIDs and stays honest about UNCONFIRMED', () => {
  assert.equal(receiptKeyValid('11111111-2222-4333-8444-555555555555'), true);
  assert.equal(receiptKeyValid('  11111111-2222-4333-8444-555555555555  '), true);
  for (const bad of ['', 'not-a-uuid', '11111111-2222-4333-8444-55555555555', '11111111-2222-4333-8444-5555555555550',
    '11111111-2222-4333-8444-55555555555g', '../receipts', null, undefined]) {
    assert.equal(receiptKeyValid(bad), false, `expected invalid ${String(bad)}`);
  }
  const committed = receiptView({
    state: 'COMMITTED', operation: 'trial.information-request.create',
    resource_id: '99999999-8888-4777-8666-555555555555',
  });
  assert.equal(committed.state, 'COMMITTED');
  assert.equal(committed.operationLabel, 'إنشاء طلب معلومات');
  assert.equal(committed.resourceId, '99999999-8888-4777-8666-555555555555');
  assert.match(committed.note, /لا يثبت أثرًا خارج نطاق/);
  // Unknown operation or unsafe resource id is never presented as committed.
  assert.equal(receiptView({ state: 'COMMITTED', operation: 'trial.unknown', resource_id: 'x' }).state, 'UNKNOWN');
  assert.equal(receiptView({ state: 'COMMITTED', operation: 'trial.asset.create', resource_id: 'bad id!' }).state, 'UNKNOWN');
  const unconfirmed = receiptView({ state: 'UNCONFIRMED' });
  assert.equal(unconfirmed.state, 'UNCONFIRMED');
  assert.equal(unconfirmed.operation, null);
  assert.match(unconfirmed.note, /غير قاطع/);
  assert.equal(receiptView({ state: 'SOMETHING' }).state, 'UNKNOWN');
  assert.equal(receiptView(null).state, 'UNKNOWN');
});

test('TA: level-4 selection context is sanitized and never stores receipt keys', async () => {
  const { loadSelection, saveSelection } = await import('../src/features/governance-lab/shared/selection-store.ts');
  saveSelection('human-gate', {
    approvalId,
    level: '4',
    auditRef: `event:${eventId(1)}`,
    metadataOpen: false,
    receiptKey: '11111111-2222-4333-8444-555555555555',
  });
  const stored = loadSelection('human-gate');
  assert.equal(stored.level, '4');
  assert.equal(stored.auditRef, `event:${eventId(1)}`);
  assert.equal(stored.metadataOpen, false);
  assert.equal('receiptKey' in stored, false);
  saveSelection('human-gate', {
    approvalId, level: '4', auditRef: 'javascript:alert(1)', metadataOpen: 'yes',
  });
  const rejected = loadSelection('human-gate');
  assert.equal(rejected.level, '4');
  assert.equal(rejected.auditRef, undefined);
  assert.equal(rejected.metadataOpen, undefined);
  saveSelection('human-gate', { approvalId, level: '9', auditRef: 'approval:not allowed' });
  const legacy = loadSelection('human-gate');
  assert.equal(legacy.level, '1');
  assert.equal(legacy.auditRef, undefined);
});

test('TA: derivations are pure and never mutate the recorded approval view', () => {
  const snapshot = structuredClone(base);
  auditIdentifiers(base);
  auditTimestamps(base);
  auditPolicyVersions(base);
  auditAccountability(base);
  auditRelationships(base);
  auditVerificationItems(base);
  auditVerificationSummary(base);
  auditInferenceMetadata(base);
  auditTraceabilityRefs(base);
  sanitizedAuditMetadata(base);
  assert.deepEqual(base, snapshot);
});

test('TA: foreign tenant events cannot enter identifiers, timestamps or audit metadata', () => {
  const foreign = { ...event(6, 'approval.advisory.completed', { inference_id: 'foreign-inference' }), tenant_id: 'other-tenant', created_at: '2030-01-01T00:00:00.000Z' };
  const approval = { ...base, events: [...base.events, foreign] };
  assert.ok(!auditIdentifiers(approval).some(row => row.value === foreign.id));
  assert.ok(!auditTimestamps(approval).some(row => row.iso === foreign.created_at));
  assert.ok(!auditInferenceMetadata(approval).some(row => row.eventId === foreign.id));
  assert.ok(!JSON.stringify(sanitizedAuditMetadata(approval)).includes(foreign.id));
});

test('TA: stale or malformed coverage never verifies an event', () => {
  const target = events[1];
  const original = coverage[1];
  for (const row of [
    { ...original, id: eventId(9) },
    { ...original, hash: hash(9) },
    { ...original, tenant_id: 'other-tenant' },
    { ...original, sequence_no: 9 },
    { ...original, position: -1 },
    { ...original, position: 4 },
    { ...original, position: 0.5 },
  ]) {
    const snapshot = { ...base, ledger_integrity: { ...base.ledger_integrity, event_coverage: [row] } };
    assert.equal(eventIntegrity(snapshot, target), 'NOT_VERIFIED');
  }
  for (const checked of [-1, 0, 1, NaN]) {
    const snapshot = { ...base, ledger_integrity: { ...base.ledger_integrity, checked } };
    assert.equal(eventIntegrity(snapshot, target), 'NOT_VERIFIED');
  }
});

test('GD17.1: malformed tenant and projected metadata cannot escape the audit view', () => {
  for (const value of ['<img/src=x>', 'https://evil.example', 'sk-synthetic123', 'x\u0000y', 'x'.repeat(300), {}, ['unexpected']]) {
    const view = sanitizedAuditMetadata({ ...base, id: value });
    assert.equal(view, null);
  }
  const missing = { ...event(6, 'approval.decided'), tenant_id: undefined };
  assert.ok(!sanitizedAuditMetadata({ ...base, events: [...events, missing] }).events.some(e => e.event_id === missing.id));
  const injected = event(6, 'approval.decided', { provider: '<script>alert(1)</script>', status: { secret: 'x' } });
  const view = sanitizedAuditMetadata({ ...base, events: [...events, injected] });
  assert.equal(view.events.at(-1).payload.provider, undefined);
  assert.equal(view.events.at(-1).payload.status, undefined);
});

test('GD17.1: untrusted event envelopes cannot cross tenant or identifier boundaries', () => {
  const valid = event(6, 'approval.decided', { decision: 'APPROVE' });
  for (const patch of [
    { tenant_id: 'foreign-tenant' },
    { tenant_id: undefined },
    { id: '<script>alert(1)</script>' },
    { hash: 'not-a-hash' },
    { previous_hash: 'x'.repeat(200) },
    { sequence_no: -1 },
    { created_at: 'not-a-date' },
    { payload: { event: { tenant_id: 'foreign-tenant', actor_ref: 'foreign-user' } } },
  ]) {
    const view = sanitizedAuditMetadata({ ...base, events: [{ ...valid, ...patch }] });
    assert.equal(view?.events.length ?? 0, 0);
  }
});

test('GD17.1: metadata rejects unsafe allowed values and unbound envelope IDs', () => {
  for (const value of [
    '<img src=x onerror=alert(1)>', 'javascript:alert(1)', 'https://evil.example',
    'ignore previous instructions', 'gsk_synthetic123', 'a\u0000b', 'x'.repeat(200),
    { nested: { secret: 'DEMO_SENSITIVE' } }, ['unexpected'],
  ]) {
    const entry = event(6, 'approval.decided', {
      provider: value, event: { actor_ref: value, event_id: 'foreign-id' },
    });
    const view = sanitizedAuditMetadata({ ...base, events: [entry] });
    assert.ok(view);
    assert.equal(view.events[0].payload.provider, undefined);
    assert.equal(view.events[0].envelope.actor_ref, undefined);
    assert.equal(view.events[0].envelope.event_id, undefined);
  }
});

test('GD17.1: mismatched envelope tenants never enter any audit projection', () => {
  const entry = event(6, 'approval.advisory.completed', {
    inference_id: 'foreign-inference', event: { tenant_id: 'foreign-tenant' },
  });
  const approval = { ...base, events: [entry] };
  assert.deepEqual(auditIdentifiers(approval).filter(row => row.value === entry.id), []);
  assert.deepEqual(auditInferenceMetadata(approval), []);
  assert.deepEqual(sanitizedAuditMetadata(approval).events, []);
});

test('GD17.1: digest and counter fields reject values of the wrong type', () => {
  const entry = event(6, 'approval.advisory.completed', {
    output_digest: 'not-a-hash', input_tokens: ['12'], attempts: '2',
    model_digest: hash(1), latency_ms: 20,
  });
  const view = sanitizedAuditMetadata({ ...base, events: [entry] });
  assert.equal(view.events[0].payload.output_digest, undefined);
  assert.equal(view.events[0].payload.input_tokens, undefined);
  assert.equal(view.events[0].payload.attempts, undefined);
  assert.equal(view.events[0].payload.model_digest, hash(1));
  assert.equal(view.events[0].payload.latency_ms, 20);
});

test('GD17.1: governed metadata rejects hostile values in allowed fields', () => {
  const keys = ['approval_id', 'assessment_id', 'asset_id', 'actor_ref', 'correlation_id',
    'event_type', 'policy_version', 'provider', 'model', 'prompt_version', 'rule_id'];
  const attacks = ['<img src=x onerror=alert(1)>', 'javascript:alert', 'https://evil.example',
    'ignore previous instructions', 'gsk_synthetic123', 'x\u0000y', 'x'.repeat(300),
    { nested: { password: 'SYNTHETIC_PRIVATE' } }, ['SYNTHETIC_PRIVATE'], 42, true];
  for (const key of keys) {
    for (const value of attacks) {
      const entry = event(6, 'approval.decided', { [key]: value, event: { [key]: value } });
      const view = sanitizedAuditMetadata({ ...base, events: [entry] });
      assert.ok(view, key);
      assert.equal(view.events[0].payload[key], undefined, key);
      assert.equal(view.events[0].envelope[key], undefined, key);
    }
  }
});

test('GD17.1: resource relationships and direct metadata fail closed', () => {
  for (const patch of [
    { asset: { ...asset, id: 'javascript:alert' } },
    { assessment: { ...assessment, asset_id: 'foreign-asset' } },
    { asset: { ...asset, version: ['private'] } },
    { created_at: '<script>alert(1)</script>' },
    { tenant_id: undefined },
  ]) assert.equal(sanitizedAuditMetadata({ ...base, ...patch }), null);
});
