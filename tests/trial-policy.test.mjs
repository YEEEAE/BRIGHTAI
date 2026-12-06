import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryRateLimiter, RATE_LIMITS } from '../src/server/trial/rate-limit.mjs';
import {
  CONSENT_TEXT,
  CONSENT_VERSION,
  can,
  classifyEmail,
  emailDomain,
  hashIp,
  normalizeEmail,
} from '../src/server/trial/policy.mjs';

test('work email policy rejects disposable domains and gates free mail', () => {
  assert.equal(classifyEmail('analyst@acme-pharma.sa').allowed, true);
  assert.equal(classifyEmail('analyst@mailinator.com').code, 'DISPOSABLE_EMAIL');
  assert.equal(classifyEmail('analyst@gmail.com').code, 'WORK_EMAIL_REQUIRED');
  assert.equal(classifyEmail('analyst@gmail.com', { allowFreeMail: true }).allowed, true);
  assert.equal(classifyEmail('not-an-email').code, 'INVALID_EMAIL');
  assert.equal(normalizeEmail('  Analyst@ACME.sa '), 'analyst@acme.sa');
  assert.equal(emailDomain('analyst@acme.sa'), 'acme.sa');
});

test('the consent text is versioned and names the retention window without an assurance claim', () => {
  assert.equal(CONSENT_TEXT.version, CONSENT_VERSION);
  assert.ok(CONSENT_TEXT.body.some(line => line.includes('بيانات شخصية')));
  assert.ok(CONSENT_TEXT.body.some(line => line.includes('ليست بيئة إنتاج')));
});

test('role permissions are explicit and default closed', () => {
  assert.equal(can('ADMIN', 'decide'), true);
  assert.equal(can('APPROVER', 'decide'), true);
  assert.equal(can('ANALYST', 'write'), true);
  assert.equal(can('ANALYST', 'decide'), false);
  assert.equal(can('VIEWER', 'write'), false);
  assert.equal(can('UNKNOWN', 'read'), false);
});

test('the memory limiter enforces per-action windows with an injected clock', () => {
  let now = 0;
  const limiter = createMemoryRateLimiter({ now: () => now });
  const limit = RATE_LIMITS.code.limit;
  for (let index = 0; index < limit; index++) assert.equal(limiter.consume('code', 'email').allowed, true);
  assert.equal(limiter.consume('code', 'email').allowed, false);
  now = RATE_LIMITS.code.windowSeconds * 1000 + 1;
  assert.equal(limiter.consume('code', 'email').allowed, true);
  assert.equal(limiter.consume('signup', 'ip').allowed, true);
});

test('IP hashing is keyed and never returns the raw address', () => {
  const raw = '203.0.113.7';
  const hashed = hashIp(raw, 'server-only-pepper');
  assert.equal(hashed.length, 64);
  assert.notEqual(hashed, raw);
  assert.equal(hashIp(raw, null), null);
  assert.notEqual(hashIp(raw, 'pepper-a'), hashIp(raw, 'pepper-b'));
});

test('signed email flow expires on the server and uses a separate purpose from the challenge', async () => {
  const { issueEmailFlow, verifyChallenge, readEmailFlow } = await import('../src/server/trial/auth.mjs');
  const at = 1_700_000_000_000;
  const flow = issueEmailFlow('person@example.test', 'signin', at);
  assert.equal(readEmailFlow(flow, at + 899_999).email, 'person@example.test');
  assert.equal(readEmailFlow(flow, at + 900_000), null);
  assert.equal(readEmailFlow(flow, at - 1), null);
  assert.equal(verifyChallenge(flow, at + 2_000), false);
});
