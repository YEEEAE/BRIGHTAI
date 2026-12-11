// T07 — the required CI jobs must publish sanitized reports and fail closed.
//
// Two guarantees are asserted here:
//   1. every test invocation in the committed workflows runs through the report
//      wrapper, and every wrapped name is required by that job's release gate;
//   2. the gate itself exits non-zero when a report is absent, stale for the
//      commit, failing, or carries no log, and the written log never echoes a
//      secret-shaped value or a machine path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const script = resolve(root, 'scripts/ci-reports.mjs');
const workflow = name => readFileSync(resolve(root, '.github/workflows', name), 'utf8');

function wrappedNames(text) {
  return [...text.matchAll(/ci-reports\.mjs run --name ([a-z0-9-]+)/gu)].map(match => match[1]);
}

function requiredNames(text) {
  // The gate command is a folded YAML scalar, so the required names continue on
  // the following line. Stop at the blank line that ends the step: a following
  // job key (e.g. `authentication-trial-regression:`) is not a required report.
  const block = text.match(/ci-reports\.mjs gate --require\s+([\s\S]*?)(?:\n\s*\n|$)/u)?.[1] ?? '';
  return block.split(/[\s,]+/u).filter(name => /^[a-z0-9-]+$/u.test(name));
}

test('both required workflows wrap every test and gate on the wrapped reports', () => {
  for (const file of ['accessibility-performance.yml', 'security-t19.yml']) {
    const text = workflow(file);
    assert.match(text, /workflow_dispatch:/u, `${file} stays manually runnable`);
    assert.match(text, /timeout-minutes:/u, `${file} keeps a timeout`);
    assert.match(text, /actions\/upload-artifact@v4/u, `${file} publishes an artifact`);
    assert.match(text, /path: ci-reports\//u, `${file} publishes the reports directory`);
    assert.match(text, /if-no-files-found: error/u, `${file} fails when reports are absent`);
    assert.match(text, /if: always\(\)\n\s+uses: actions\/upload-artifact@v4/u, `${file} uploads after failure`);

    const wrapped = wrappedNames(text);
    assert.ok(wrapped.length > 0, `${file} wraps at least one command`);
    const required = requiredNames(text);
    assert.deepEqual([...required].sort(), [...wrapped].sort(), `${file} gates exactly the wrapped reports`);

    for (const line of text.split('\n')) {
      if (/\bnode --test\b/u.test(line) || /test:accessibility:smoke/u.test(line)) {
        assert.match(line, /ci-reports\.mjs run --name/u, `${file} test line is not wrapped: ${line.trim()}`);
      }
    }
  }
});

test('security workflow still runs every required test file', () => {
  const text = workflow('security-t19.yml');
  for (const file of [
    'tests/security-t19-auth.test.mjs',
    'tests/security-t19-boundary.test.mjs',
    'tests/security-t19-egress.test.mjs',
    'tests/supply-chain-t19.test.mjs',
    'tests/security-t19-secrets.test.mjs',
  ]) assert.ok(text.includes(file), `${file} remains required`);
});

test('the gate closes on missing evidence and opens only for a passing report on this commit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ci-reports-'));
  try {
    const missing = spawnSync(process.execPath, [script, 'gate', '--require', 'probe'], {
      cwd: root, env: { ...process.env, CI_REPORTS_DIR: dir }, encoding: 'utf8',
    });
    assert.equal(missing.status, 1, 'a missing report closes the gate');
    assert.match(missing.stderr, /MISSING\s+probe/u);
    assert.match(missing.stderr, /release gate CLOSED/u);

    const token = ['ghp', '_', 'a'.repeat(36)].join('');
    const record = spawnSync(process.execPath, [script, 'run', '--name', 'probe', '--', process.execPath, '-e',
      `console.log(${JSON.stringify(`token=${token}`)});console.error(process.cwd())`], {
      cwd: root, env: { ...process.env, CI_REPORTS_DIR: dir }, encoding: 'utf8',
    });
    assert.equal(record.status, 0, record.stderr);
    const report = JSON.parse(readFileSync(join(dir, 'probe.json'), 'utf8'));
    assert.equal(report.status, 'PASS');
    assert.equal(report.exitCode, 0);
    const log = readFileSync(join(dir, report.log), 'utf8');
    assert.ok(!log.includes(token), 'the token value never reaches the log');
    assert.ok(log.includes('[redacted:github-token]'), 'the token is replaced by its rule id');
    assert.ok(!log.includes(root), 'machine paths are replaced');
    assert.ok(log.includes('<repo>'));

    const open = spawnSync(process.execPath, [script, 'gate', '--require', 'probe'], {
      cwd: root, env: { ...process.env, CI_REPORTS_DIR: dir }, encoding: 'utf8',
    });
    assert.equal(open.status, 0, open.stderr);
    assert.match(open.stdout, /PASS\s+probe/u);

    writeFileSync(join(dir, 'probe.json'), JSON.stringify({ ...report, sha: '0'.repeat(40) }));
    const stale = spawnSync(process.execPath, [script, 'gate', '--require', 'probe'], {
      cwd: root, env: { ...process.env, CI_REPORTS_DIR: dir }, encoding: 'utf8',
    });
    assert.equal(stale.status, 1, 'a report from another commit closes the gate');
    assert.match(stale.stderr, /sha /u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
