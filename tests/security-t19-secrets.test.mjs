// T19 — static secret scan over the application surface.
//
// Never prints a matched value: a finding is a rule id plus a path and line, and
// the raw line is not echoed so a scan log cannot become the leak. Scans tracked
// application files only; instructions, vendored modules, build output and
// evidence packs are out of scope (they hold intentionally fake examples).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, extname } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const SCAN_ROOTS = ['src/', 'scripts/', 'tests/', 'docs/', 'migrations/', '.github/'];
const SCAN_FILES = ['package.json', 'astro.config.mjs', 'render.yaml', 'opencode.json'];
// Adversarial corpora exist to be *detected*. The firewall complaint corpus carries a
// bare PEM private-key header (no key material) as the input the matcher must catch, so
// scanning it for credential shapes reports the fixture's purpose as a finding.
// Excluding this one directory keeps the gate meaningful for real code and config; the
// marker-detection test below still proves the rule itself works.
const SCAN_EXCLUDED = ['tests/fixtures/groq-complaints-2026-11-18/'];
const MAX_BYTES = 512 * 1024;
const MAX_REPORTED = 10;

const RULES = Object.freeze([
  { id: 'private-key', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/u },
  { id: 'stripe-key', pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/u },
  { id: 'github-token', pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}/u },
  { id: 'aws-access-key', pattern: /\bAKIA[0-9A-Z]{16}\b/u },
  { id: 'slack-token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}/u },
  // Only a managed-provider DSN is a leak. Local fixtures in this repository use
  // synthetic hosts and throwaway placeholders; flagging those would train the
  // gate to be ignored. Runtime DSN handling is separate (owner-DSN refusal).
  { id: 'dsn-with-password', pattern: /\bpostgres(?:ql)?:\/\/[^\s:'"/]+:[^\s@'"/]+@[^\s/'"]*(?:neon\.tech|supabase\.co|render\.com|amazonaws\.com|azure\.com|googleusercontent\.com)/u },
  { id: 'groq-key', pattern: /\bgsk_[A-Za-z0-9]{20,}/u },
]);

function trackedFiles() {
  const listed = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
  return listed.split('\0').filter(Boolean);
}

function inScope(file) {
  if (SCAN_EXCLUDED.some(prefix => file.startsWith(prefix))) return false;
  if (SCAN_FILES.includes(file)) return true;
  return SCAN_ROOTS.some(prefix => file.startsWith(prefix) && !file.endsWith('.png') && !file.endsWith('.jpg'));
}

const findings = [];
for (const file of trackedFiles().filter(inScope)) {
  let stat;
  try { stat = statSync(resolve(root, file)); } catch { continue; }
  if (!stat.isFile() || stat.size > MAX_BYTES) continue;
  if (!['.mjs', '.js', '.ts', '.json', '.md', '.yml', '.yaml', '.sql', '.astro', ''].includes(extname(file))) continue;
  let text;
  try { text = readFileSync(resolve(root, file), 'utf8'); } catch { continue; }
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(lines[index])) findings.push({ rule: rule.id, path: file, line: index + 1 });
    }
  }
}

test('no credential-shaped string is tracked in the application surface', () => {
  const report = findings.slice(0, MAX_REPORTED).map(finding => `${finding.rule} ${finding.path}:${finding.line}`);
  assert.deepEqual(findings, [], `secret-shaped matches (value redacted):\n${report.join('\n')}`);
});

test('local environment files are ignored and never tracked', () => {
  const tracked = trackedFiles();
  for (const file of ['.env', '.env.local', '.env.staging.local']) {
    assert.equal(tracked.includes(file), false, `${file} must not be tracked`);
  }
  const ignore = readFileSync(resolve(root, '.gitignore'), 'utf8');
  assert.match(ignore, /(?:^|\n)\.env/u, '.gitignore must ignore .env');
});

test('the scan itself cannot echo a matched value', () => {
  const sample = 'token=' + 'ghp_' + 'a'.repeat(36);
  const hit = RULES.find(rule => rule.pattern.test(sample));
  assert.equal(hit.id, 'github-token');
  assert.equal(JSON.stringify(findings).includes('ghp_'), false);
});

test('the private-key rule still detects synthetic PEM markers', () => {
  const rule = RULES.find(candidate => candidate.id === 'private-key');
  for (const algorithm of ['', 'RSA ', 'EC ', 'OPENSSH ']) {
    const marker = ['-----BEGIN ', algorithm, 'PRIVATE KEY-----'].join('');
    assert.equal(rule.pattern.test(marker), true, `private-key marker must be detected: ${algorithm || 'generic'}`);
  }
});
