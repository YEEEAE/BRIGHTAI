import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { scanText, sanitizeText, sanitizeTryJuiceHtml } from '../scripts/tryjuice-guard.mjs';

const script = resolve(import.meta.dirname, '..', 'scripts', 'tryjuice-guard.mjs');
const stripeFixture = ['sk', 'live', 'a1b2c3d4e5f6a7b8c9d0e1f2a3'].join('_');
const demoFixture = ['sk', 'demo', 'brightai', '0000'].join('-');

test('detects full and truncated Stripe-shaped values', () => {
  const truncated = `${stripeFixture.slice(0, 12)}...${stripeFixture.slice(-4)}`;
  const text = `SECRET_KEY=${stripeFixture}\nmatch: '${truncated}'`;
  const findings = scanText(text);
  assert.deepEqual(findings.map((item) => item.rule), ['stripe-secret-live', 'stripe-truncated']);
});

test('sanitizes secret values with same-length safe placeholders and keeps demo fixtures', () => {
  const text = `SECRET_KEY=${stripeFixture}\nAPI_KEY=${demoFixture}`;
  const result = sanitizeText(text);
  assert.equal(result.replaced, 1);
  assert.match(result.text, /DEMO_REDACTED_0+/u);
  assert.equal(result.text.length, text.length);
  assert.ok(result.text.includes(demoFixture));
  assert.equal(scanText(result.text).length, 0);
});

test('sanitizes Juice HTML metadata and external scripts without touching layout markup', () => {
  const html = [
    '<html><head>',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic">',
    '<meta name="tryjuice-session" content="opaque">',
    '</head><body>',
    '<div class="card" data-juice-id="42">card</div>',
    '<script src="https://cdn.example.invalid/export.js"></script>',
    '<script>const keep = true;</script>',
    '</body></html>',
  ].join('\n');
  const result = sanitizeTryJuiceHtml(html);
  assert.ok(!result.text.includes('tryjuice-session'));
  assert.ok(!result.text.includes('data-juice-id'));
  assert.ok(!result.text.includes('cdn.example.invalid'));
  assert.ok(result.text.includes('fonts.googleapis.com'));
  assert.ok(result.text.includes('<div class="card">card</div>'));
  assert.ok(result.text.includes('const keep = true;'));
  assert.ok(result.removedBlocks >= 3);
});

test('ignores code references and passwordless local database fixtures', () => {
  assert.equal(scanText('DATABASE_URL: appUrl.href').length, 0);
  assert.equal(scanText('DATABASE_URL: appDbUrl.href, AIGAS_DB_RUNTIME_ROLE: aigas_runtime').length, 0);
  const localNoPass = ['postgres', '//postgres@127.0.0.1:55444/google_auth_e2e'].join(':');
  assert.equal(scanText(`KERNEL_AUTH_E2E_DATABASE_URL=${localNoPass}`).length, 0);
  const localPlaceholder = ['postgres', '//user:pass@localhost:5432/dev'].join(':');
  assert.equal(scanText(localPlaceholder).length, 0);
});

test('still flags remote database URLs and literal credentials', () => {
  const remote = ['postgres', '//u:realsecret@db.internal:5432/app'].join(':');
  assert.deepEqual(scanText(remote).map((item) => item.rule), ['database-url']);
  const localRealPassword = ['postgres', '//u:not-a-fixture-password@localhost:5432/app'].join(':');
  assert.deepEqual(scanText(localRealPassword).map((item) => item.rule), ['database-url']);
  assert.deepEqual(scanText(`PASSWORD: '${['super', 'secret', 'value'].join('')}'`).map((item) => item.rule), ['embedded-credential']);
});

test('CLI fails on a secret without printing its value, then passes after sanitize', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tryjuice-guard-'));
  const file = join(dir, 'juice.html');
  try {
    writeFileSync(file, `<p>SECRET_KEY=${stripeFixture}</p>\n`);
    const blocked = spawnSync(process.execPath, [script, '--check', file], { encoding: 'utf8' });
    assert.equal(blocked.status, 1);
    assert.ok(!`${blocked.stdout}${blocked.stderr}`.includes(stripeFixture));
    assert.match(blocked.stderr, /stripe-secret-live/u);
    assert.match(blocked.stderr, /sha256:[0-9a-f]{8}/u);

    const fixed = spawnSync(process.execPath, [script, '--fix', file], { encoding: 'utf8' });
    assert.equal(fixed.status, 0, fixed.stderr);
    assert.ok(!readFileSync(file, 'utf8').includes(stripeFixture));
    assert.match(readFileSync(file, 'utf8'), /DEMO_REDACTED_0+/u);
    const passed = spawnSync(process.execPath, [script, '--check', file], { encoding: 'utf8' });
    assert.equal(passed.status, 0, passed.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
