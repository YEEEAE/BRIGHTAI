// R12.7.1 — Secret scanner hardening: unquoted config literals vs code references.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { isCodeLikeFile, scanBuffer, scanText, sanitizeText } from '../scripts/tryjuice-guard.mjs';

const script = 'scripts/tryjuice-guard.mjs';

test('file classification separates code from config and literal content', () => {
  assert.equal(isCodeLikeFile('src/server/provider.mjs'), true);
  assert.equal(isCodeLikeFile('config/app.env'), false);
  assert.equal(isCodeLikeFile('.env'), false);
  assert.equal(isCodeLikeFile('render.yaml'), false);
  assert.equal(isCodeLikeFile('docs/config.json'), false);
});

test('unquoted secrets in config files are flagged even when identifiers look like code', () => {
  const bare = 'supersecretidentifier';
  for (const line of [
    `API_KEY=${bare}\n`,
    `PASSWORD=${bare}\n`,
    `GROQ_API_KEY=${bare}\n`,
    "SECRET_KEY=abc(defghijkl\n",
    "SESSION_TOKEN=abcdefghijklmno{\n",
  ]) {
    const findings = scanBuffer('config/.env', Buffer.from(line, 'utf8'));
    assert.equal(findings.length > 0, true, line);
  }
  assert.deepEqual(scanBuffer('config/.env', Buffer.from(`API_KEY=${bare}\n`, 'utf8')).map(item => item.rule), ['embedded-credential']);
  // Placeholders, env interpolation and quoted synthetic fixtures remain safe.
  for (const line of [`API_KEY=\${GROQ_API_KEY}\n`, `PASSWORD=DEMO_REDACTED_000\n`, `API_KEY="synthetic-secret-value"\n`]) {
    assert.deepEqual(scanBuffer('config/.env', Buffer.from(line, 'utf8')), [], line);
  }
});

test('JavaScript code references stay safe while literal values remain detected', () => {
  for (const text of [
    'process.env.GROQ_API_KEY = workingKey;',
    "const canonical = typeof env.GROQ_API_KEY === 'string' ? env.GROQ_API_KEY : undefined;",
    'const password = z.string().min(1).max(256);',
    'DATABASE_URL: appUrl.href,',
  ]) assert.deepEqual(scanText(text), [], text);
  const literalFindings = scanText("const key = 'sk_" + 'live_' + 'a1b2c3d4e5f6a7b8c9d0' + "';");
  assert.deepEqual(literalFindings.map(item => item.rule), ['stripe-secret-live']);
  assert.match(literalFindings[0].sha8, /^[0-9a-f]{8}$/);
});

test('sanitizeText in config mode replaces unquoted bare identifiers without leaking them', () => {
  const bareValue = ['very', 'secret', 'bare', 'value'].join('');
  const result = sanitizeText(`API_KEY=${bareValue}\n`, { codeLike: false });
  assert.equal(result.replaced, 1);
  assert.equal(result.text.includes(bareValue), false);
  assert.match(result.text, /DEMO_REDACTED_0+/u);
  assert.equal(scanBuffer('config/.env', Buffer.from(result.text, 'utf8')).length, 0);
});

test('the scanner CLI blocks an unquoted secret in a config file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'r1271-secret-'));
  try {
    const file = join(dir, '.env');
    const bareValue = ['very', 'secret', 'bare', 'value'].join('');
    writeFileSync(file, `PASSWORD=${bareValue}\n`);
    const result = spawnSync(process.execPath, [script, '--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.ok(!`${result.stdout}${result.stderr}`.includes(bareValue));
    assert.match(result.stderr, /embedded-credential/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('repository Design assets pass the hardened scanner', () => {
  const result = spawnSync(process.execPath, [script, '--check', 'stitch_bright_ai_design_system'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr.slice(0, 500));
  assert.equal(existsSync('stitch_bright_ai_design_system'), true);
  assert.ok(readFileSync('scripts/tryjuice-guard.mjs', 'utf8').includes('isCodeLikeFile'));
});
