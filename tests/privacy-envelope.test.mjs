// T20 — processing envelope, minimization, retention and DSR contracts.
// All data here is synthetic. No provider, database or network is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  ENVELOPE, DATA_CLASSES, ENVELOPE_VERSION, ENVELOPE_DOCUMENT, ENVELOPE_SIGNOFF_DOCUMENT,
  evaluateEnvelope, evaluateEnvelopeEntry, assertProcessingAllowed, envelopeFor,
  residencyDecision, noTrainingDecision, publicEnvelopeClaims, minimizeRecord,
  retentionState, retentionFor, createDsrStore, createDsrService, receiptDigest,
} from '../src/server/governance/data-envelope.mjs';
import { validateRuntimeConfig } from '../src/server/kernel/env.mjs';

const TENANT = randomUUID();
const SUBJECT = randomUUID();
const now = Date.parse('2026-12-01T00:00:00.000Z');

const approvedEntry = (overrides = {}) => ({
  version: ENVELOPE_VERSION,
  retention: { periodDays: 30, basis: 'OWNER_APPROVED', deletion: 'ROW_DELETE', evidenceRef: 'RET-1' },
  transfer: { outsideProjectDefault: false, mechanism: 'IN_KINGDOM', approvalRef: null },
  noTraining: { required: false, state: 'NOT_REQUIRED', evidenceRef: null },
  custody: { required: 'NONE', state: 'NOT_REQUIRED', evidenceRef: null },
  approval: {
    state: 'APPROVED', ownerDecisionRef: 'OWNER-1', specialistSignoffRef: 'LEGAL-1',
    approvedAt: '2026-11-01T00:00:00.000Z', reviewDue: '2027-11-01T00:00:00.000Z', revokedAt: null,
  },
  ...overrides,
});

test('the registry covers every declared class and fails closed by default', () => {
  // 11 classes: the R12.6.1 remote synthetic class was added so external
  // provider evaluation never reuses the customer-payload approval.
  assert.equal(DATA_CLASSES.length, 11);
  assert.equal(new Set(DATA_CLASSES).size, DATA_CLASSES.length);
  for (const key of DATA_CLASSES) {
    const entry = envelopeFor(key);
    assert.ok(entry.label && entry.purpose && entry.provider, key);
    assert.ok(Object.isFrozen(entry), `${key} entry is frozen`);
    const decision = evaluateEnvelope({ dataClass: key, now });
    assert.equal(decision.allowed, false, key);
    assert.ok(decision.reasons.includes('ENVELOPE_NOT_APPROVED'), key);
    assert.equal(decision.document, ENVELOPE_DOCUMENT);
    assert.equal(decision.signoffDocument, ENVELOPE_SIGNOFF_DOCUMENT);
  }
  assert.equal(evaluateEnvelope({ dataClass: 'NOT_A_CLASS' }).reasons[0], 'UNKNOWN_DATA_CLASS');
  assert.throws(() => envelopeFor('NOT_A_CLASS'), /فئة بيانات/);
});

test('assertProcessingAllowed throws a policy error instead of warning', () => {
  assert.throws(() => assertProcessingAllowed({ dataClass: 'PROVIDER_PROMPT_PAYLOAD', now }), error => {
    assert.equal(error.code, 'PROCESSING_ENVELOPE_NOT_APPROVED');
    assert.equal(error.status, 403);
    return true;
  });
});

test('an approved synthetic entry passes only when every obligation has evidence', () => {
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry(), { now }).reasons, []);
  assert.ok(evaluateEnvelopeEntry(approvedEntry(), { now }).allowed);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({ approval: { ...approvedEntry().approval, reviewDue: '2026-01-01T00:00:00Z' } }), { now }).reasons, ['REVIEW_OVERDUE']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({ approval: { ...approvedEntry().approval, ownerDecisionRef: null } }), { now }).reasons, ['OWNER_DECISION_REF_MISSING']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({ approval: { ...approvedEntry().approval, specialistSignoffRef: null } }), { now }).reasons, ['SPECIALIST_SIGNOFF_MISSING']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({ approval: { ...approvedEntry().approval, state: 'REVOKED' } }), { now }).reasons, ['ENVELOPE_NOT_APPROVED', 'ENVELOPE_REVOKED']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({
    transfer: { outsideProjectDefault: true, mechanism: null, approvalRef: null },
  }), { now }).reasons, ['TRANSFER_APPROVAL_MISSING']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({
    retention: { periodDays: null, basis: 'PENDING_APPROVAL', deletion: 'NO_MECHANISM' },
  }), { now }).reasons, ['RETENTION_NOT_APPROVED']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({
    noTraining: { required: true, state: 'NOT_APPROVED', evidenceRef: null },
  }), { now }).reasons, ['NO_TRAINING_EVIDENCE_MISSING']);
  assert.deepEqual(evaluateEnvelopeEntry(approvedEntry({
    custody: { required: 'KMS_OR_HSM', state: 'NOT_APPROVED', evidenceRef: null },
  }), { now }).reasons, ['KEY_CUSTODY_EVIDENCE_MISSING']);
});

test('residency and no-training stay unclaimed without a documented decision', () => {
  for (const key of DATA_CLASSES) {
    const residency = residencyDecision(key);
    const training = noTrainingDecision(key);
    assert.equal(residency.publicClaim, null, key);
    assert.equal(residency.state, 'NOT_ESTABLISHED', key);
    assert.equal(training.publicClaim, null, key);
    if (training.required) assert.equal(training.state, 'NOT_PROVEN', key);
  }
  assert.equal(residencyDecision('ACCOUNT_IDENTITY').observedRegion, 'ohio (aws-us-east-2)');
  assert.equal(residencyDecision('PROVIDER_PROMPT_PAYLOAD').observedRegion, 'NOT_VERIFIED');
});

test('public claims render "not established" for every unapproved class', () => {
  const rows = publicEnvelopeClaims();
  assert.equal(rows.length, DATA_CLASSES.length);
  for (const row of rows) {
    assert.equal(row.approval, 'NOT_APPROVED');
    assert.equal(row.noTraining, 'غير مثبت');
    assert.equal(row.residency, 'غير مثبت');
    assert.equal(row.retentionLabel, row.retention === null ? 'غير معتمد' : row.retentionLabel);
  }
});

test('minimization keeps the allowlist, drops unreviewed fields and rejects non-objects', () => {
  const result = minimizeRecord('TENANT_OPERATIONAL_METADATA', {
    tenantId: 't1', runId: 'r1', status: 'COMPLETED', secret: 'x', customerEmail: 'a@b.c',
  });
  assert.deepEqual(result.value, { tenantId: 't1', runId: 'r1', status: 'COMPLETED' });
  assert.deepEqual(result.dropped, ['customerEmail', 'secret']);
  assert.equal(result.minimized, true);
  assert.equal(minimizeRecord('TENANT_OPERATIONAL_METADATA', { tenantId: 't1' }).minimized, false);
  assert.throws(() => minimizeRecord('TENANT_OPERATIONAL_METADATA', null), /كائنًا/);
  assert.throws(() => minimizeRecord('NOPE', {}), /فئة بيانات/);
});

test('retention never guesses: missing rule, legal hold and explicit periods differ', () => {
  assert.equal(retentionState('AGENT_MEMORY', { storedAt: '2026-11-01T00:00:00Z', now }).state, 'NO_APPROVED_RETENTION');
  assert.equal(retentionState('AGENT_MEMORY', { storedAt: '2026-11-01T00:00:00Z', now, legalHold: true }).state, 'LEGAL_HOLD');
  assert.equal(retentionState('SECURE_CHAT_TRANSIENT', { storedAt: '2026-11-01T00:00:00Z', now }).state, 'PROCESS_MEMORY_ONLY');
  assert.equal(retentionFor(approvedEntry(), { storedAt: '2026-11-30T00:00:00Z', now }).state, 'WITHIN_RETENTION');
  assert.equal(retentionFor(approvedEntry(), { storedAt: '2026-10-01T00:00:00Z', now }).state, 'DUE_FOR_DELETION');
  assert.equal(retentionFor(approvedEntry(), { storedAt: 'not-a-date', now }).state, 'INVALID_TIMESTAMP');
});

test('DSR require verified identity and never cross a tenant boundary', () => {
  const store = createDsrStore({ now: () => new Date(now) });
  store.put({ tenantId: TENANT, subjectRef: SUBJECT, dataClass: 'AGENT_MEMORY', recordId: 'm1', value: { memoryKey: 'pref.primary' } });
  store.put({ tenantId: randomUUID(), subjectRef: SUBJECT, dataClass: 'AGENT_MEMORY', recordId: 'm2', value: { memoryKey: 'other.tenant' } });
  const service = createDsrService({ store, now: () => new Date(now) });
  assert.throws(() => service.exportSubject({ tenantId: TENANT, subjectRef: SUBJECT }), error => error.code === 'DSR_VERIFICATION_REQUIRED');
  const exported = service.exportSubject({ tenantId: TENANT, subjectRef: SUBJECT, verification: { method: 'VERIFIED_IDENTITY', evidenceRef: 'VER-1' } });
  assert.equal(exported.complete, true);
  const memory = exported.items.find(item => item.dataClass === 'AGENT_MEMORY');
  assert.equal(memory.count, 1);
  assert.equal(memory.records[0].memoryKey, 'pref.primary');
  assert.equal(exported.digest, receiptDigest(Object.fromEntries(Object.entries(exported).filter(([key]) => key !== 'receiptId' && key !== 'digest'))));
});

test('DSR export reports backups as a gap instead of implying completeness', () => {
  const store = createDsrStore({ now: () => new Date(now) });
  store.put({ tenantId: TENANT, subjectRef: SUBJECT, dataClass: 'LEDGER_METADATA', recordId: 'l1', value: { eventId: 'e1' } });
  store.put({ tenantId: TENANT, subjectRef: SUBJECT, dataClass: 'BACKUP_SNAPSHOT', recordId: 'b1', value: { snapshotId: 's1' } });
  const service = createDsrService({ store, now: () => new Date(now) });
  const exported = service.exportSubject({ tenantId: TENANT, subjectRef: SUBJECT, verification: { method: 'VERIFIED_IDENTITY', evidenceRef: 'VER-1' } });
  assert.equal(exported.complete, false);
  assert.deepEqual(exported.gaps, [{ dataClass: 'BACKUP_SNAPSHOT', reason: 'BACKUP_EXPORT_REQUIRES_OPERATOR_RUNBOOK' }]);
  assert.ok(!exported.items.some(item => item.dataClass === 'BACKUP_SNAPSHOT'));
});

test('DSR erasure respects legal hold and reports retained classes', () => {
  const store = createDsrStore({ now: () => new Date(now) });
  store.put({ tenantId: TENANT, subjectRef: SUBJECT, dataClass: 'AGENT_MEMORY', recordId: 'm1', value: { memoryKey: 'k' } });
  store.put({ tenantId: TENANT, subjectRef: SUBJECT, dataClass: 'BACKUP_SNAPSHOT', recordId: 'b1', value: { snapshotId: 's1' } });
  const service = createDsrService({ store, now: () => new Date(now) });
  const hold = service.eraseSubject({ tenantId: TENANT, subjectRef: SUBJECT, verification: { method: 'VERIFIED_IDENTITY', evidenceRef: 'VER-1' }, legalHold: true });
  assert.equal(hold.erased, false);
  assert.equal(hold.reason, 'LEGAL_HOLD');
  assert.equal(store.query({ tenantId: TENANT, subjectRef: SUBJECT }).length, 2);

  const erased = service.eraseSubject({ tenantId: TENANT, subjectRef: SUBJECT, verification: { method: 'VERIFIED_IDENTITY', evidenceRef: 'VER-1' } });
  assert.equal(erased.erased, true);
  assert.deepEqual(erased.deleted, [{ dataClass: 'AGENT_MEMORY', count: 1 }]);
  assert.deepEqual(erased.retained, [{ dataClass: 'BACKUP_SNAPSHOT', reason: 'BACKUP_RETENTION_UNTIL_EXPIRY' }]);
  assert.equal(service.verifyReceipt(erased), true);

  // Recovery is observable: the erased class is gone, the backup gap remains.
  const after = service.exportSubject({ tenantId: TENANT, subjectRef: SUBJECT, verification: { method: 'VERIFIED_IDENTITY', evidenceRef: 'VER-1' } });
  assert.ok(!after.items.some(item => item.dataClass === 'AGENT_MEMORY'));
  assert.equal(after.complete, false);

  // Idempotent second erase: nothing left to delete, same honest receipt shape.
  const again = service.eraseSubject({ tenantId: TENANT, subjectRef: SUBJECT, verification: { method: 'VERIFIED_IDENTITY', evidenceRef: 'VER-1' } });
  assert.deepEqual(again.deleted, []);
  assert.equal(again.erased, true);
  assert.equal(service.verifyReceipt(again), true);

  // A tampered receipt must fail verification.
  const tampered = { ...erased, deleted: [{ dataClass: 'AGENT_MEMORY', count: 99 }] };
  assert.equal(service.verifyReceipt(tampered), false);
});

test('runtime configuration rejects residency and no-training claims without documents', () => {
  assert.deepEqual(validateRuntimeConfig({}), []);
  const bare = validateRuntimeConfig({ AIGAS_RESIDENCY_CLAIM: 'true' });
  assert.ok(bare.some(error => error.startsWith('AIGAS_DATA_REGION')));
  assert.ok(bare.some(error => error.startsWith('AIGAS_DATA_ENVELOPE_REF')));
  assert.ok(bare.some(error => error.startsWith('AIGAS_DATA_ENVELOPE_SIGNOFF')));

  const ohio = validateRuntimeConfig({ AIGAS_RESIDENCY_CLAIM: 'true', AIGAS_DATA_REGION: 'ohio' });
  assert.ok(ohio.some(error => error.includes('KSA region')));

  const documentless = validateRuntimeConfig({ AIGAS_NO_TRAINING_CLAIM: 'true' });
  assert.ok(documentless.some(error => error.startsWith('AIGAS_NO_TRAINING_EVIDENCE_REF')));

  const invalidRef = validateRuntimeConfig({ AIGAS_DATA_ENVELOPE_REF: 'docs/INVENTED.md' });
  assert.ok(invalidRef.some(error => error.startsWith('AIGAS_DATA_ENVELOPE_REF')));

  const documented = validateRuntimeConfig({
    AIGAS_RESIDENCY_CLAIM: 'true',
    AIGAS_DATA_REGION: 'sa-riyadh-1',
    AIGAS_DATA_ENVELOPE_REF: ENVELOPE_DOCUMENT,
    AIGAS_DATA_ENVELOPE_SIGNOFF: ENVELOPE_SIGNOFF_DOCUMENT,
    AIGAS_DATA_ENVELOPE_STATE: 'APPROVED',
    AIGAS_NO_TRAINING_CLAIM: 'true',
    AIGAS_NO_TRAINING_EVIDENCE_REF: 'DPA-2026-01',
  });
  assert.deepEqual(documented, []);
});

test('public pages and the sign-off record consume the registry, not free-text claims', () => {
  const privacy = readFileSync(new URL('../src/pages/privacy.astro', import.meta.url), 'utf8');
  const trust = readFileSync(new URL('../src/pages/trust.astro', import.meta.url), 'utf8');
  assert.match(privacy, /ProcessingEnvelopeStatus/);
  assert.match(trust, /ProcessingEnvelopeStatus/);
  const signoff = readFileSync(new URL('../docs/DATA-ENVELOPE-SIGNOFF.md', import.meta.url), 'utf8');
  assert.match(signoff, /LOCAL_SYNTHETIC_INFERENCE/);
  assert.match(signoff, /IDENTITY AND SIGNATURE NOT INDEPENDENTLY VERIFIED/);
  const provider = evaluateEnvelope({ dataClass: 'PROVIDER_PROMPT_PAYLOAD', now });
  assert.equal(provider.allowed, false);
  assert.equal(provider.approvalState, 'NOT_APPROVED');
  const record = readFileSync(new URL('../docs/DATA-PROCESSING-ENVELOPE.md', import.meta.url), 'utf8');
  assert.match(record, /NOT_APPROVED/);
  assert.match(record, /ohio/);
  assert.doesNotMatch(record, /شهادة ISO\/IEC 42001 مثبتة|امتثال كامل/);
});

test('synthetic authorization has a start, expiry and revocation and grants no customer claims', () => {
  const entry = envelopeFor('SYNTHETIC_REMOTE_INFERENCE');
  const start = Date.parse(entry.approval.approvedAt);
  assert.equal(evaluateEnvelopeEntry(entry,{now:start-1}).allowed,false);
  assert.equal(evaluateEnvelopeEntry(entry,{now:start}).allowed,true);
  assert.equal(evaluateEnvelopeEntry(entry,{now:Date.parse(entry.approval.reviewDue)}).allowed,false);
  assert.equal(evaluateEnvelopeEntry({...entry,approval:{...entry.approval,revokedAt:entry.approval.approvedAt}},{now:start}).allowed,false);
  const row = publicEnvelopeClaims().find(item=>item.dataClass==='SYNTHETIC_REMOTE_INFERENCE');
  assert.equal(row.retention,null);
  assert.equal(row.approval,'NOT_APPROVED');
});
