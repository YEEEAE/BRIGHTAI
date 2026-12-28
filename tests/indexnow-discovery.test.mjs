import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, normalizePublicUrl, planNotifications, retryDecision, submitApproved } from '../src/server/seo/indexnow-discovery.mjs';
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
test('approved batches respect rate limit and stop on failure', async () => {
  const urls = [url, 'https://brightai.live/about/'];
  const p = planNotifications({ current: urls.map(url => ({ ...entry, url })),
    live: urls.map(url => ({ ...live, url, canonical: url })), ownership, historyVerified: true });
  const approved = planNotifications({ current: urls.map(url => ({ ...entry, url })),
    live: urls.map(url => ({ ...live, url, canonical: url })), ownership, historyVerified: true, approvedDigest: p.digest });
  const waits = [];
  const events = [];
  let calls = 0;
  const result = await submitApproved(approved, { enabled: true, approvalDigest: p.digest, urlsPerBatch: 1,
    wait: async ms => waits.push(ms), record: async e => events.push(e),
    transport: async () => ({ status: ++calls === 2 ? 503 : 200 }) });
  assert.deepEqual(waits, [1000, 30000]);
  assert.equal(result.results[0].accepted, true);
  assert.equal(result.results[1].accepted, false);
  assert.equal(result.results[1].retry.delaySeconds, 30);
  assert.equal(result.results[2].accepted, true);
  assert.equal(events.length, 6);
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
    appendJournal(file, { event: 'ATTEMPT_RESULT', keys: [key], accepted: true });
    assert.ok(plan({ receipts: readJournal(file) }).rows[0].reasons.includes('ALREADY_ACCEPTED'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
