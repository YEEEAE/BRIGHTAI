// SEO-16 — Claim Integrity Gate regression tests.
// Fails on any forbidden absolute claim, certification assertion, customer
// proof claim, or product capability boundary violation in rendered copy.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { evaluateClaimIntegrity } from '../scripts/seo-claim-integrity-gate.mjs';

const dist = new URL('../dist/client/', import.meta.url).pathname;
const hasBuild = existsSync(join(dist, 'index.html'));

function injected(file, injectedText) {
  const root = mkdtempSync(join(tmpdir(), 'claim-gate-'));
  cpSync(dist, root, { recursive: true });
  const target = join(root, file);
  const html = readFileSync(target, 'utf8');
  const close = html.lastIndexOf('</main>');
  writeFileSync(target, `${html.slice(0, close)}<p>${injectedText}</p>${html.slice(close)}`);
  return root;
}

test('built site passes the claim integrity gate', { skip: !hasBuild }, () => {
  const result = evaluateClaimIntegrity();
  assert.equal(result.status, 'PASS', JSON.stringify(result.blockers, null, 2));
  assert.equal(result.blockers.length, 0);
});

test('absolute security and certification claims are blocked', { skip: !hasBuild }, () => {
  const root = injected('products/firewall/index.html',
    'منتجاتنا حاصلة على شهادة ISO/IEC 42001 وتمنع جميع الهجمات.');
  try {
    const result = evaluateClaimIntegrity({ dist: root });
    assert.equal(result.status, 'FAIL');
    assert.ok(result.blockers.some(blocker => blocker.type === 'ABSOLUTE_SECURITY'));
    assert.ok(result.blockers.some(blocker => blocker.type === 'ISO_42001_CERT_CLAIM'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Secure Chat as a Ledger event source and blockchain Ledger are blocked', { skip: !hasBuild }, () => {
  const chat = injected('products/secure-chat/index.html', 'Secure Chat مصدر مباشر لأحداث Ledger.');
  const ledger = injected('products/ledger/index.html', 'Ledger هو منصة blockchain موثوقة للأدلة.');
  try {
    assert.ok(evaluateClaimIntegrity({ dist: chat }).blockers.some(blocker => blocker.type === 'SECURE_CHAT_LEDGER_SOURCE'));
    assert.ok(evaluateClaimIntegrity({ dist: ledger }).blockers.some(blocker => blocker.type === 'LEDGER_BLOCKCHAIN'));
  } finally {
    rmSync(chat, { recursive: true, force: true });
    rmSync(ledger, { recursive: true, force: true });
  }
});
