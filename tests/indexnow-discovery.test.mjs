import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, normalizePublicUrl, planNotifications, responseState, retryDecision, submitApproved } from '../src/server/seo/indexnow-discovery.mjs';
import { appendJournal, readJournal } from '../scripts/lib/indexnow-journal.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = 'https://brightai.live/products/firewall/';
const hash = fingerprint('new content');
const entry = { url, hash, public: true };
const live = { url, hash, canonical: url, status: 200, indexable: true };
const ownership = { verified: true, host: 'brightai.live', scope: '/' };
const plan = extra => planNotifications({ current: [entry], live: [live], ownership, historyVerified: true, ...extra });

test('fingerprints are stable and content-sensitive', () => {
  assert.equal(hash, fingerprint('new content'));
  assert.notEqual(hash, fingerprint('other content'));
});
test('private, foreign and noncanonical URLs are rejected', () => {
  for (const path of ['/app/lab/', '/api/', '/auth/', '/private/', '/account/', '/%2fapp/']) {
    assert.equal(normalizePublicUrl('https://brightai.live' + path), null);
  }
  for (const value of ['http://brightai.live/', 'https://other.test/', url + '?x=1', url + '#x']) assert.equal(normalizePublicUrl(value), null);
});
test('new deployed page is queued in dry run only', () => {
  const p = plan();
  assert.equal(p.rows[0].type, 'NEW');
  assert.deepEqual(p.rows[0].reasons, []);
  assert.equal(p.externalSubmissionEnabled, false);
  assert.equal(p.approval, 'AWAITING_OWNER_APPROVAL');
});
test('unchanged content does not generate a notification', () => assert.equal(plan({ previous: [entry] }).rows.length, 0));
test('updated content requires matching live evidence', () => {
  const p = plan({ previous: [{ ...entry, hash: fingerprint('old') }], live: [] });
  assert.equal(p.rows[0].type, 'UPDATED');
  assert.ok(p.rows[0].reasons.includes('DEPLOYMENT_NOT_VERIFIED'));
});
test('canonical, indexability and scope failures block submission', () => {
  const p = plan({ live: [{ ...live, canonical: 'https://brightai.live/' }], ownership: { ...ownership, scope: '/knowledge/' } });
  assert.deepEqual(p.rows[0].reasons, ['DEPLOYMENT_NOT_VERIFIED', 'OWNERSHIP_NOT_VERIFIED']);
  assert.ok(plan({ live: [{ ...live, indexable: false }] }).rows[0].reasons.length);
});
test('accepted receipts prevent duplicate notification', () => {
  const key = plan().rows[0].idempotencyKey;
  assert.ok(plan({ receipts: [{ idempotencyKey: key, accepted: true }] }).rows[0].reasons.includes('ALREADY_ACCEPTED'));
  assert.ok(plan({ receipts: [{ idempotencyKey: key, pending: true }] }).rows[0].reasons.includes('PREVIOUS_ATTEMPT_UNRESOLVED'));
});
test('removal requires verified public removal, including 410', () => {
  assert.ok(plan({ previous: [entry], current: [], live: [{ url, status: 410 }] }).rows[0].reasons.length);
  assert.deepEqual(plan({ previous: [entry], current: [], live: [{ url, status: 410, verifiedPublicRemoval: true }] }).rows[0].reasons, []);
});
test('private entries cannot enter a removal queue', () => {
  assert.equal(plan({ previous: [{ url: 'https://brightai.live/app/lab/', public: true }], current: [], live: [] }).rows.length, 0);
});
test('permanent redirects require a verified public destination', () => {
  const destination = 'https://brightai.live/about/';
  const p = planNotifications({ previous: [entry], current: [{ url: destination, hash, public: true }],
    live: [{ url, status: 301, location: destination, verifiedPublicRemoval: true }], ownership, historyVerified: true });
  const redirect = p.rows.find(row => row.url === url);
  assert.equal(redirect.type, 'REDIRECTED');
  assert.deepEqual(redirect.reasons, []);
  const unsafe = plan({ previous: [entry], current: [], live: [{ url, status: 301,
    location: 'https://brightai.live/app/', verifiedPublicRemoval: true }] });
  assert.ok(unsafe.rows[0].reasons.includes('DEPLOYMENT_NOT_VERIFIED'));
});
test('dry run never invokes transport and approval is bound to digest', async () => {
  const transport = () => { throw new Error('unexpected transport'); };
  assert.equal((await submitApproved(plan(), { transport })).submitted, 0);
  await assert.rejects(submitApproved(plan(), { enabled: true, transport }), /APPROVAL_REQUIRED/);
});
test('mutating an approved plan cannot change the URLs or unblock rows', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indexnow-mutation-'));
  try {
  for (const mutate of [
    p => { p.rows[0].url = 'https://brightai.live/about/'; },
    p => { p.rows[0].reasons.push('tampered'); },
  ]) {
    const initial = plan();
    const approved = plan({ approvedDigest: initial.digest });
    mutate(approved);
    let called = false;
    await assert.rejects(submitApproved(approved, {
      enabled: true, approvalDigest: initial.digest, journalFile: join(dir, 'journal'),
      transport: async () => { called = true; return { status: 200 }; },
      record: async () => {},
    }), /APPROVAL_REQUIRED|PLAN_INTEGRITY/);
    assert.equal(called, false);
  }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('HTTP 202 is pending key validation, not confirmed acceptance or retry', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indexnow-pending-'));
  try {
  const initial = plan();
  const approved = plan({ approvedDigest: initial.digest });
  const result = await submitApproved(approved, {
    enabled: true, approvalDigest: initial.digest, journalFile: join(dir, 'journal'),
    transport: async () => ({ status: 202 }),
  });
  assert.equal(result.results[0].state, 'HTTP_202_KEY_VALIDATION_PENDING');
  assert.equal(result.results[0].accepted, false);
  assert.equal(result.results[0].pending, true);
  assert.equal(result.results.length, 1);
  await assert.rejects(submitApproved(approved, {
    enabled: true, approvalDigest: initial.digest, journalFile: join(dir, 'journal'),
    transport: async () => { throw new Error('must not resend'); },
  }), /JOURNAL_RECONCILIATION_REQUIRED/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('protocol response states distinguish failure classes', () => {
  for (const [status, state] of [[200, 'HTTP_200_ACCEPTED'], [202, 'HTTP_202_KEY_VALIDATION_PENDING'],
    [400, 'HTTP_400_INVALID_REQUEST'], [403, 'HTTP_403_KEY_VERIFICATION_FAILED'],
    [422, 'HTTP_422_SCOPE_MISMATCH'], [429, 'HTTP_429_RATE_LIMITED'],
    [503, 'TEMPORARY_SERVER_ERROR'], [0, 'UNKNOWN_TRANSPORT_RESULT']]) {
    assert.equal(responseState(status), state);
  }
});
test('concurrent approved submissions sharing a journal cannot send twice', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indexnow-race-'));
  try {
    const journalFile = join(dir, 'journal.jsonl');
    const initial = plan();
    const approved = plan({ approvedDigest: initial.digest });
    let calls = 0;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const options = { enabled: true, approvalDigest: initial.digest, journalFile,
      record: async e => appendJournal(journalFile, e),
      transport: async () => { calls++; await gate; return { status: 200 }; } };
    const results = Promise.allSettled([submitApproved(approved, options), submitApproved(approved, options)]);
    await new Promise(resolve => setImmediate(resolve));
    release();
    await results;
    assert.equal(calls, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('interrupted transport leaves an unresolved attempt and blocks later sends', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indexnow-interrupted-'));
  try {
    const journalFile = join(dir, 'journal');
    const initial = plan();
    const approved = plan({ approvedDigest: initial.digest });
    const options = { enabled: true, approvalDigest: initial.digest, journalFile };
    await assert.rejects(submitApproved(approved, { ...options,
      transport: async () => { throw new Error('connection lost'); } }), /connection lost/);
    await assert.rejects(submitApproved(approved, { ...options,
      transport: async () => { throw new Error('must not resend'); } }), /JOURNAL_RECONCILIATION_REQUIRED/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('approved batches respect rate limit and stop on failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'indexnow-batches-'));
  try {
  const urls = [url, 'https://brightai.live/about/'];
  const p = planNotifications({ current: urls.map(url => ({ ...entry, url })),
    live: urls.map(url => ({ ...live, url, canonical: url })), ownership, historyVerified: true });
  const approved = planNotifications({ current: urls.map(url => ({ ...entry, url })),
    live: urls.map(url => ({ ...live, url, canonical: url })), ownership, historyVerified: true, approvedDigest: p.digest });
  const waits = [];
  const journalFile = join(dir, 'journal');
  let calls = 0;
  const result = await submitApproved(approved, { enabled: true, approvalDigest: p.digest, urlsPerBatch: 1,
    wait: async ms => waits.push(ms), journalFile,
    transport: async () => ({ status: ++calls === 2 ? 503 : 200 }) });
  assert.deepEqual(waits, [1000, 30000]);
  assert.equal(result.results[0].accepted, true);
  assert.equal(result.results[1].accepted, false);
  assert.equal(result.results[1].retry.delaySeconds, 30);
  assert.equal(result.results[2].accepted, true);
  assert.equal(readJournal(journalFile).length, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('retry is bounded and permanent errors are not retried', () => {
  assert.deepEqual(retryDecision({ status: 403 }), { retry: false });
  assert.deepEqual(retryDecision({ status: 422 }), { retry: false });
  assert.deepEqual(retryDecision({ status: 503, attempt: 2 }), { retry: true, delaySeconds: 120 });
  assert.equal(retryDecision({ status: 503, attempt: 4 }).retry, false);
  assert.equal(retryDecision({ status: 429, retryAfterSeconds: 120 }).delaySeconds, 120);
});
test('journal preserves unresolved attempts and accepted receipts across runs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'indexnow-test-'));
  try {
    const file = join(dir, 'journal.jsonl');
    const key = plan().rows[0].idempotencyKey;
    appendJournal(file, { event: 'ATTEMPT_STARTED', keys: [key] });
    assert.ok(plan({ receipts: readJournal(file) }).rows[0].reasons.includes('PREVIOUS_ATTEMPT_UNRESOLVED'));
    appendJournal(file, { event: 'ATTEMPT_RESULT', keys: [key], accepted: false, pending: true });
    assert.ok(plan({ receipts: readJournal(file) }).rows[0].reasons.includes('PREVIOUS_ATTEMPT_UNRESOLVED'));
    appendJournal(file, { event: 'ATTEMPT_RESULT', keys: [key], accepted: true });
    assert.ok(plan({ receipts: readJournal(file) }).rows[0].reasons.includes('ALREADY_ACCEPTED'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
