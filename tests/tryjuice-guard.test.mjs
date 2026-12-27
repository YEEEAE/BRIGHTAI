import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  const interpolatedLocal = ['postgresql', '://u:${' + 'credential}@127.0.0.1/dev'].join('');
  assert.deepEqual(scanText(interpolatedLocal).map((item) => item.rule), ['database-url']);
  assert.deepEqual(scanText(['postgresql', '://u:${' + 'credential}@localhost:5432/app'].join(''), { codeLike: false, file: '.env.example' }).map(item => item.rule), ['database-url']);
  assert.deepEqual(scanText(`PASSWORD: '${['super', 'secret', 'value'].join('')}'`).map((item) => item.rule), ['embedded-credential']);
});

test('does not flag env references, schema builders, code expressions or synthetic fixtures', () => {
  for (const text of [
    'process.env.GROQ_API_KEY = workingKey;',
    "const canonical = typeof env.GROQ_API_KEY === 'string' ? env.GROQ_API_KEY : undefined;",
    "errors.push('DATABASE_URL: required when portal is enabled');",
    'const password = z.string().min(1).max(256);',
    "password: z.string().min(8).max(128)",
    "GROQ_API_KEY: 'synthetic-contract-secret'",
    "PASSWORD: 'synthetic-secret-value'",
  ]) assert.deepEqual(scanText(text), [], text);
});

test('empty assignments in env templates do not match the next line', () => {
  const envExample = [
    'DATABASE_URL=',
    'DATABASE_URL_UNPOOLED=',
    'GROQ_API_KEY=',
    'GROQ_MODEL=',
  ].join('\n');
  assert.deepEqual(scanText(envExample, { codeLike: false, file: '.env.example' }), []);
  const secret = ['real', 'secret', 'value'].join('');
  assert.deepEqual(
    scanText(['DATABASE_URL=', `DATABASE_URL=${secret}`].join('\n'), { codeLike: false, file: '.env.example' })
      .map((item) => item.rule),
    ['embedded-credential'],
  );
});

test('still detects provider-shaped credential literals without using real keys', () => {
  const groq = ['gsk', 'A1b2C3d4E5f6G7h8I9j0K1l2'].join('_');
  assert.deepEqual(scanText(`token=${groq}`).map((item) => item.rule), ['groq-api-key']);
  const neon = ['napi', 'abcdef0123456789abcdef'].join('_');
  assert.deepEqual(scanText(`token=${neon}`).map((item) => item.rule), ['neon-api-key']);
  const github = ['ghp', 'a'.repeat(24)].join('_');
  assert.deepEqual(scanText(`token=${github}`).map((item) => item.rule), ['github-token']);
});

test('empty scan path fails closed instead of reporting success', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tryjuice-empty-'));
  try {
    const result = spawnSync(process.execPath, [script, '--check', dir], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No files scanned/u);
    assert.doesNotMatch(result.stdout, /OK: scanned 0 file/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('staged scan covers non-Juice paths under src/server and tests', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tryjuice-staged-'));
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: dir }).status, 0);
    mkdirSync(join(dir, 'src/server'), { recursive: true });
    const file = join(dir, 'src/server/provider.mjs');
    writeFileSync(file, `export const key = '${stripeFixture}';\n`);
    assert.equal(spawnSync('git', ['add', 'src/server/provider.mjs'], { cwd: dir }).status, 0);
    const blocked = spawnSync(process.execPath, [script, '--check', '--staged'], { cwd: dir, encoding: 'utf8' });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /src\/server\/provider\.mjs/u);
    assert.match(blocked.stderr, /stripe-secret-live/u);
    assert.ok(!`${blocked.stdout}${blocked.stderr}`.includes(stripeFixture));

    writeFileSync(file, 'export const key = process.env.GROQ_API_KEY;\n');
    assert.equal(spawnSync('git', ['add', 'src/server/provider.mjs'], { cwd: dir }).status, 0);
    const passed = spawnSync(process.execPath, [script, '--check', '--staged'], { cwd: dir, encoding: 'utf8' });
    assert.equal(passed.status, 0, passed.stderr);
    assert.match(passed.stdout, /OK: scanned 1 file\(s\)/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unpushed scan checks outgoing commits and fails closed without a base ref', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tryjuice-unpushed-'));
  try {
    const env = { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.test', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.test' };
    assert.equal(spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env }).status, 0);
    writeFileSync(join(dir, 'README.md'), 'base\n');
    assert.equal(spawnSync('git', ['add', 'README.md'], { cwd: dir, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'base'], { cwd: dir, env }).status, 0);
    const base = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, env, encoding: 'utf8' }).stdout.trim();
    assert.equal(spawnSync('git', ['update-ref', 'refs/remotes/origin/main', base], { cwd: dir, env }).status, 0);

    mkdirSync(join(dir, 'tests'), { recursive: true });
    writeFileSync(join(dir, 'tests/fixture.mjs'), `export const key = '${stripeFixture}';\n`);
    assert.equal(spawnSync('git', ['add', 'tests/fixture.mjs'], { cwd: dir, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'outgoing'], { cwd: dir, env }).status, 0);
    const blocked = spawnSync(process.execPath, [script, '--check', '--unpushed'], { cwd: dir, encoding: 'utf8' });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /tests\/fixture\.mjs/u);
    assert.match(blocked.stderr, /stripe-secret-live/u);

    assert.equal(spawnSync('git', ['update-ref', '-d', 'refs/remotes/origin/main'], { cwd: dir, env }).status, 0);
    writeFileSync(join(dir, 'README.md'), 'base2\n');
    assert.equal(spawnSync('git', ['add', 'README.md'], { cwd: dir, env }).status, 0);
    assert.equal(spawnSync('git', ['commit', '-q', '-m', 'second'], { cwd: dir, env }).status, 0);
    const noBase = spawnSync(process.execPath, [script, '--check', '--unpushed'], { cwd: dir, encoding: 'utf8' });
    assert.equal(noBase.status, 1);
    assert.match(noBase.stderr, /cannot determine unpushed commits/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
