// R12.8.2-G-D16 — Level-3 Evidence Investigation derivations. Behavioural
// tests over the pure view functions: inventory classification comes only
// from server-linked resources, integrity is claimed only where the tenant
// chain result covers the sequence, provenance/availability stay honest,
// and no recorded hash alone ever implies VERIFIED.
import test from 'node:test';
import assert from 'node:assert/strict';

const {
  compareEvidence, evidenceInventory, filterEvidence, informationLifecycleView,
  missingInformationView, timelineView,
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
const hash = n => String(n).padStart(64, '0');
const event = (n, type, payload = {}) => ({
  tenant_id: 't1', id: `eeeeeee${n}-2222-4222-8222-22222222222${n}`, sequence_no: n, event_type: type,
  hash: hash(n), previous_hash: n > 1 ? hash(n - 1) : null,
  created_at: `2026-12-21T0${n}:00:00.000Z`, payload,
});
const base = {
  id: '11111111-2222-3333-4444-555555555555', tenant_id: 't1', title: 'مراجعة اصطناعية',
  description: 'وصف اصطناعي', status: 'PENDING', derived_status: 'PENDING', decision: null,
  decided_by: null, reason: null, requested_by: 'user-2', seeded: true,
  created_at: '2026-12-21T00:00:00.000Z', decided_at: null, expires_at: null,
  can_decide: true, review_block: null, is_requester: false, scenario: 'high-risk-review-v1',
  asset, assessment,
  firewall: {
    action: 'ESCALATE', check_id: 'ccccccc3-3333-4333-8333-333333333333', rule_id: 'FW-RULE-1',
    rule_version: 2, reason: 'تصعيد اصطناعي', checked_at: '2026-12-21T02:00:00.000Z',
    evidence_hash: hash(2), evidence_event: 'eeeeeee2-2222-4222-8222-222222222222',
  },
  review_reasons: ['HIGH_RISK_ASSESSMENT'],
  events: [
    event(1, 'approval.requested', { approval_id: '11111111-2222-3333-4444-555555555555', status: 'PENDING' }),
    event(2, 'firewall.checked', { correlation_id: '11111111-2222-3333-4444-555555555555', check_id: 'ccccccc3-3333-4333-8333-333333333333' }),
    event(3, 'assessment.created', { assessment_id: assessment.id, approval_id: '11111111-2222-3333-4444-555555555555' }),
  ],
  information_request: null,
  information_requests: [
    {
      id: '99999999-8888-4777-8666-555555555555', state: 'RESPONDED', effective_state: 'RESPONDED',
      questions: ['ما النطاق؟'], rationale: 'سبب اصطناعي', requested_by: 'user-9', responded_by: 'user-2',
      requested_at: '2026-12-21T04:00:00.000Z', due_at: null, responded_at: '2026-12-21T05:00:00.000Z',
      response: 'النطاق الاصطناعي محدد في الوصف.', response_evidence: [],
    },
  ],
  ledger_integrity: { state: 'VERIFIED', reason: 'CHAIN_MATCH', checked: 3, head: hash(3),
    event_coverage: [1, 2, 3].map(n => ({ ...event(n, ''), position: n - 1 })),
  },
};

test('EI: inventory classifies only server-linked resources with stable refs', () => {
  const items = evidenceInventory(base);
  const kinds = items.map(item => item.kind);
  for (const kind of ['asset', 'assessment', 'firewall', 'event', 'information-response']) {
    assert.ok(kinds.includes(kind), `missing kind ${kind}`);
  }
  assert.ok(items.every(item => /^(asset|assessment|firewall|event|info-response):/.test(item.ref)));
  // The approval id is never presented as an evidence/event reference.
  assert.ok(!items.some(item => item.ref === base.id));
  assert.deepEqual(evidenceInventory(null), []);
  const bare = evidenceInventory({ ...base, asset: null, assessment: null, firewall: null, events: [], information_requests: [] });
  assert.deepEqual(bare, []);
});

test('EI: VERIFIED requires chain coverage; hash presence alone never verifies', () => {
  const items = evidenceInventory(base);
  const byKind = kind => items.filter(item => item.kind === kind);
  assert.ok(byKind('event').every(item => item.integrityState === 'VERIFIED'));
  assert.equal(byKind('firewall')[0].integrityState, 'VERIFIED');
  // Resources without a contract hash stay UNAVAILABLE even on a verified chain.
  assert.equal(byKind('asset')[0].integrityState, 'UNAVAILABLE');
  assert.equal(byKind('assessment')[0].integrityState, 'UNAVAILABLE');
  assert.equal(byKind('information-response')[0].integrityState, 'UNAVAILABLE');

  const noChain = evidenceInventory({ ...base, ledger_integrity: undefined });
  assert.ok(noChain.filter(item => item.kind === 'event').every(item => item.integrityState === 'NOT_VERIFIED'));
  assert.equal(noChain.find(item => item.kind === 'firewall').integrityState, 'NOT_VERIFIED');
  assert.ok(!noChain.some(item => item.integrityState === 'VERIFIED'));

  const unverified = evidenceInventory({ ...base, ledger_integrity: { state: 'UNVERIFIED', reason: 'NO_ENTRIES', checked: 0 } });
  assert.ok(unverified.filter(item => item.kind === 'event').every(item => item.integrityState === 'NOT_VERIFIED'));
});

test('EI: a blocked chain verifies only the covered prefix and fails the break point', () => {
  const blocked = evidenceInventory({
    ...base, ledger_integrity: { state: 'BLOCKED', reason: 'EVENT_HASH_MISMATCH', index: 1, checked: 1, event_coverage: base.ledger_integrity.event_coverage.slice(0, 2) },
  });
  const events = blocked.filter(item => item.kind === 'event');
  assert.equal(events.find(item => item.sequenceNo === 1).integrityState, 'VERIFIED');
  assert.equal(events.find(item => item.sequenceNo === 2).integrityState, 'VERIFICATION_FAILED');
  assert.equal(events.find(item => item.sequenceNo === 3).integrityState, 'NOT_VERIFIED');
});

test('EI: provenance separates recorded, deterministic and user-provided sources', () => {
  const items = evidenceInventory(base);
  const prov = kind => [...new Set(items.filter(item => item.kind === kind).map(item => item.provenance))];
  assert.deepEqual(prov('asset'), ['recorded-resource']);
  assert.deepEqual(prov('assessment'), ['deterministic']);
  assert.deepEqual(prov('firewall'), ['recorded-event']);
  assert.deepEqual(prov('event'), ['recorded-event']);
  assert.deepEqual(prov('information-response'), ['user-provided']);
  const response = items.find(item => item.kind === 'information-response');
  assert.match(response.integrityNote, /لا توجد بصمة/);
});

test('EI: relationships come from recorded payload links only', () => {
  const items = evidenceInventory(base);
  const requested = items.find(item => item.kind === 'event' && item.title.includes('أُنشئ'));
  assert.ok(requested.relationships.some(text => /على الطلب مباشرة/.test(text)));
  const assessed = items.find(item => item.kind === 'event' && item.sequenceNo === 3);
  assert.ok(assessed.relationships.some(text => /تقييم المخاطر/.test(text)));
  const assessmentItem = items.find(item => item.kind === 'assessment');
  assert.ok(assessmentItem.relationships.some(text => /بالأصل المسجّل/.test(text)));
  // A mismatched assessment binding is exposed, never silently relinked.
  const broken = evidenceInventory({ ...base, assessment: { ...assessment, asset_id: 'ccccccc3-3333-4333-8333-333333333333' } });
  const brokenItem = broken.find(item => item.kind === 'assessment');
  assert.equal(brokenItem.availability, 'restricted');
  assert.ok(brokenItem.relationships.some(text => /لا يطابق/.test(text)));
});

test('EI: timeline is recorded-order only, with recorded outcome and integrity', () => {
  const shuffled = { ...base, events: [base.events[2], base.events[0], base.events[1]] };
  const timeline = timelineView(shuffled);
  assert.deepEqual(timeline.map(item => item.sequenceNo), [1, 2, 3]);
  assert.equal(timeline[0].direct, true);
  assert.equal(timeline[1].direct, false);
  assert.match(timeline[0].outcomeText, /PENDING/);
  assert.equal(timeline[0].previousHash, null);
  assert.equal(timeline[1].previousHash, hash(1));
  assert.ok(timeline.every(item => item.integrityState === 'VERIFIED'));
  assert.deepEqual(timelineView(null), []);
});

test('EI: filter searches recorded fields, filters by present kinds, sorts deterministically', () => {
  const items = evidenceInventory(base);
  assert.equal(filterEvidence(items, { query: '', kind: 'event', sort: 'recent' }).length, 3);
  assert.equal(filterEvidence(items, { query: '', kind: 'firewall', sort: 'recent' }).length, 1);
  const wall = filterEvidence(items, { query: 'جدار', kind: '', sort: 'recent' });
  assert.ok(wall.some(item => item.kind === 'firewall'));
  assert.ok(wall.every(item => item.kind === 'firewall' || item.kind === 'event'));
  assert.equal(filterEvidence(items, { query: 'لا-مطابقة-أبدًا', kind: '', sort: 'recent' }).length, 0);
  const oldest = filterEvidence(items, { query: '', kind: '', sort: 'oldest' });
  const recent = filterEvidence(items, { query: '', kind: '', sort: 'recent' });
  assert.equal(oldest.filter(item => item.kind === 'event')[0].sequenceNo, 1);
  assert.equal(recent[0].ref, oldest[oldest.length - 1].ref);
  assert.equal(filterEvidence(items, { query: '', kind: 'bogus', sort: 'recent' }).length, 0);
  // Filtering never mutates the source inventory order.
  assert.equal(items[0].kind, 'asset');
});

test('EI: lifecycle exposes OPEN, RESPONDED and derived EXPIRED without inventing states', () => {
  const approval = {
    ...base,
    information_requests: [
      { id: 'r2', state: 'RESPONDED', effective_state: 'RESPONDED', questions: ['س٢'], rationale: 'م', requested_at: '2026-12-21T06:00:00.000Z', responded_at: '2026-12-21T07:00:00.000Z', response: 'جواب' },
      { id: 'r1', state: 'OPEN', effective_state: 'EXPIRED', questions: ['س١'], rationale: 'م', requested_at: '2026-12-21T03:00:00.000Z', due_at: '2026-12-21T04:00:00.000Z', responded_at: null },
    ],
  };
  const rows = informationLifecycleView(approval);
  assert.deepEqual(rows.map(row => row.id), ['r1', 'r2']);
  assert.equal(rows[0].effectiveState, 'EXPIRED');
  assert.equal(rows[0].responseText, null);
  assert.equal(rows[1].responseText, 'جواب');
  // Legacy single-row fallback still works when the array is absent.
  const legacy = informationLifecycleView({
    ...base, information_requests: undefined,
    information_request: { id: 'r9', state: 'OPEN', effective_state: 'OPEN', questions: ['ق'], rationale: 'م', requested_at: '2026-12-21T01:00:00.000Z' },
  });
  assert.equal(legacy.length, 1);
  assert.equal(legacy[0].id, 'r9');
  assert.deepEqual(informationLifecycleView(null), []);
});

test('EI: only RESPONDED requests become information-response evidence', () => {
  const openOnly = evidenceInventory({
    ...base,
    information_requests: [{ id: 'r1', state: 'OPEN', effective_state: 'OPEN', questions: ['ق'], requested_at: '2026-12-21T01:00:00.000Z' }],
  });
  assert.ok(!openOnly.some(item => item.kind === 'information-response'));
  const responded = evidenceInventory(base).find(item => item.kind === 'information-response');
  assert.equal(responded.availability, 'available');
});

test('EI: comparison refuses to merge different kinds and compares same kinds fieldwise', () => {
  const items = evidenceInventory(base);
  const assetItem = items.find(item => item.kind === 'asset');
  const eventItems = items.filter(item => item.kind === 'event');
  const same = compareEvidence(eventItems[0], eventItems[1]);
  assert.equal(same.mode, 'fieldwise');
  assert.equal(same.rows.length, 6);
  const mixed = compareEvidence(assetItem, eventItems[0]);
  assert.equal(mixed.comparable, false);
  assert.equal(mixed.mode, 'non-comparable');
});

test('EI: missing-information drafts are contextual but never auto-sent', () => {
  const items = missingInformationView({ ...base, asset: null, assessment: null, description: null, firewall: null, information_request: null, information_requests: [] });
  const assetGap = items.find(item => /الأصل المرتبط/.test(item.text));
  assert.ok(assetGap.askDraft.length > 0);
  const open = missingInformationView({
    ...base,
    information_request: { id: 'r1', state: 'OPEN', effective_state: 'OPEN', questions: ['ق'], rationale: 'م' },
  });
  const required = open.find(item => item.kind === 'required');
  assert.equal(required.askDraft, '');
});

test('EI: selection store sanitizes level-3 references and drops malformed values', async () => {
  const { loadSelection, saveSelection } = await import('../src/features/governance-lab/shared/selection-store.ts');
  saveSelection('human-gate', {
    approvalId: '11111111-2222-3333-4444-555555555555',
    level: '3',
    evidenceRef: 'event:eeeeeee1-2222-4222-8222-222222222221',
    eventRef: 'not a safe ref!',
    evidenceKind: 'bogus',
  });
  const stored = loadSelection('human-gate');
  assert.equal(stored.level, '3');
  assert.equal(stored.evidenceRef, 'event:eeeeeee1-2222-4222-8222-222222222221');
  assert.equal(stored.eventRef, undefined);
  assert.equal(stored.evidenceKind, undefined);
  saveSelection('human-gate', {
    approvalId: '11111111-2222-3333-4444-555555555555',
    level: '9',
    evidenceRef: 'javascript:alert(1)',
  });
  const legacy = loadSelection('human-gate');
  assert.equal(legacy.level, '1');
  assert.equal(legacy.evidenceRef, undefined);
});

test('EI-F01: full-chain success requires exact, current event coverage', () => {
  const eventState = (entry, integrity = base.ledger_integrity) =>
    evidenceInventory({ ...base, events: [entry], ledger_integrity: integrity })
      .find(item => item.kind === 'event').integrityState;
  for (const sequence_no of [null, 0, -1, 1.5, NaN, 4]) {
    assert.equal(eventState({ ...base.events[0], sequence_no }), 'NOT_VERIFIED');
  }
  assert.equal(eventState({ ...base.events[0], hash: hash(8) }), 'NOT_VERIFIED');
  assert.equal(eventState({ ...base.events[0], id: 'unrecorded' }), 'NOT_VERIFIED');
  assert.equal(eventState(base.events[0], { ...base.ledger_integrity, event_coverage: [] }), 'NOT_VERIFIED');
});

test('EI-F02: a Firewall event must match both anchors and its recorded relationship', () => {
  for (const firewall of [
    { evidence_event: 'unrelated' }, { evidence_hash: hash(9) },
    { evidence_hash: null }, { evidence_event: null }, { check_id: 'unrelated' },
  ]) {
    assert.equal(evidenceInventory({ ...base, firewall: { ...base.firewall, ...firewall } })
      .find(item => item.kind === 'firewall').integrityState, 'NOT_VERIFIED');
  }
  const events = base.events.map(entry => ({ ...entry, tenant_id: 'another-tenant' }));
  assert.equal(evidenceInventory({ ...base, events }).find(item => item.kind === 'firewall').integrityState, 'NOT_VERIFIED');
});

test('EI-F03: advisory becomes stale when recorded context changes under the same IDs', async () => {
  const { advisoryIsStale, advisorySnapshotFor } = await import('../src/features/governance-lab/human-gate/presentation.ts');
  const snapshot = advisorySnapshotFor(base);
  assert.equal(advisoryIsStale(snapshot, structuredClone(base)), false);
  for (const change of [
    { asset: { ...asset, version: 4 } },
    { assessment: { ...assessment, details: { ...assessment.details, controls: 'Updated' } } },
    { information_requests: [{ ...base.information_requests[0], response: 'Updated' }] },
    { events: [...base.events, event(4, 'human_gate.information_requested')] },
    { events: base.events.map(entry => ({ ...entry, payload: { ...entry.payload, policy_version: 'v2' } })) },
    { review_block: 'BINDING_INVALID' },
  ]) {
    assert.equal(advisoryIsStale(snapshot, { ...base, ...change }), true);
  }
  assert.equal(advisoryIsStale(snapshot, {
    ...base, events: [...base.events, event(4, 'approval.advisory.completed')],
  }), false);
});

test('EI-F04: distinct events of the same kind support field inspection only', () => {
  const events = evidenceInventory(base).filter(item => item.kind === 'event');
  assert.equal(compareEvidence(events[0], events[1]).mode, 'fieldwise');
  assert.equal(compareEvidence(events[0], events[1]).comparable, false);
});

test('EI-F05: missing, unknown and conflicting request state cannot enable submission', async () => {
  const { authorityView, informationRequestIsOpen } = await import('../src/features/governance-lab/human-gate/presentation.ts');
  for (const states of [{}, { state: 'INVALID' }, { state: 'OPEN', effective_state: 'RESPONDED' }]) {
    const approval = { ...base, information_requests: undefined,
      information_request: { id: 'info', questions: [], response: 'Synthetic', ...states } };
    assert.equal(informationLifecycleView(approval)[0].effectiveState, 'UNKNOWN');
    assert.equal(informationLifecycleView(approval)[0].responseText, null);
    assert.equal(informationRequestIsOpen(approval), false);
    assert.equal(authorityView(approval, true, false).canRequestInformation, false);
  }
});
