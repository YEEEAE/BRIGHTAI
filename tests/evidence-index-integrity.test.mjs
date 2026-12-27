// SEO-14 — Evidence Index integrity test.
// A PASS claim that references a missing file, a drifted hash or a secret-shaped
// value must fail. Historical evidence that is genuinely absent stays classified
// as missing and is never recreated or counted as present.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, phaseDir, sanitizeText, verifyIndex, writeIndex } from '../scripts/seo-evidence-index.mjs';
import { runEvidence } from '../scripts/run-with-evidence.mjs';

const phase = 'SEO-14';
const result = verifyIndex(phase);

test('SEO-14 evidence index matches every on-disk file and SHA-256 digest', () => {
  assert.ok(existsSync(join(phaseDir(phase), 'EVIDENCE-INDEX.json')), 'EVIDENCE-INDEX.json must exist');
  assert.deepEqual(result.errors, [], result.errors.join('\n'));
  assert.ok(result.checked >= 50, `expected complete SEO-14 deliverables + evidence, checked ${result.checked}`);
  assert.ok(result.deliverables >= 45, `expected required deliverables, got ${result.deliverables}`);
  assert.ok(result.evidenceFiles >= 10, `expected verification evidence files, got ${result.evidenceFiles}`);
});

test('historical verification preserves the original register count without reclassifying it', () => {
  assert.equal(result.historicalMissing, 309);
});

test('evidence index carries bound source digests and the final regression summary', () => {
  assert.ok(result.testSummary, 'REGRESSION-TEST-RESULTS.json summary must be recorded');
  const errors = result.errors.filter(error => error.includes('source digest') || error.includes('historical missing'));
  assert.deepEqual(errors, []);
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'seo-evidence-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: ROOT, encoding: 'utf8' }).trim();
  writeFileSync(join(root, '.git'), `gitdir: ${gitDir}\n`);
  const phase = 'SEO-99.1';
  const dir = phaseDir(phase, root);
  const manifestPath = join(root, 'scripts/seo-evidence-manifests', `${phase}.json`);
  const manifest = {
    schemaVersion: 1, phase, mode: 'current', sourceFiles: ['source.txt'],
    requiredArtifacts: ['report.json', 'evidence/result.log'], testResults: 'report.json',
  };
  mkdirSync(join(dir, 'evidence'), { recursive: true });
  mkdirSync(join(root, 'scripts/seo-evidence-manifests'), { recursive: true });
  const setManifest = value => writeFileSync(manifestPath, JSON.stringify(value));
  const source = join(root, 'source.txt');
  const evidence = join(dir, 'evidence/result.log');
  const index = join(dir, 'EVIDENCE-INDEX.json');
  setManifest(manifest);
  writeFileSync(source, 'fixture source');
  writeFileSync(evidence, 'EXIT_CODE=0\n');
  writeFileSync(join(dir, 'report.json'), JSON.stringify({ summary: { passed: 1 } }));
  return { root, dir, phase, manifest, setManifest, source, evidence, index };
}

test('current phase requires exact artifact and source coverage', t => {
  const { root, dir, phase, source, evidence, index } = fixture(t);
  writeIndex(phase, root);
  assert.equal(verifyIndex(phase, root).ok, true);
  writeFileSync(source, 'drifted bytes');
  writeFileSync(evidence, 'EXIT_CODE=1\n');
  writeFileSync(join(dir, 'extra.txt'), 'unindexed artifact');
  const content = JSON.parse(readFileSync(index, 'utf8'));
  content.sourceDigests = {};
  content.counts.deliverables = 0;
  writeFileSync(index, JSON.stringify(content));
  const { ok, errors } = verifyIndex(phase, root);
  assert.equal(ok, false);
  for (const expected of ['source digest', 'evidenceFiles', 'deliverables', 'counts']) {
    assert.ok(errors.some(error => error.includes(expected)), errors.join('\n'));
  }
});

test('current phase rejects invalid config, missing requirements, and symlinks', t => {
  const { root, dir, phase, manifest, setManifest, evidence } = fixture(t);
  rmSync(evidence);
  assert.throws(() => writeIndex(phase, root), /required artifact/);
  setManifest({ ...manifest, sourceFiles: ['../outside'] });
  assert.throws(() => writeIndex(phase, root), /sourceFiles/);
  setManifest({ ...manifest, sourceFiles: ['source.txt', 'source.txt'] });
  assert.throws(() => writeIndex(phase, root), /sourceFiles/);
  setManifest(manifest);
  symlinkSync(join(root, 'source.txt'), evidence);
  assert.throws(() => writeIndex(phase, root), /symlink/);
  assert.throws(() => phaseDir('../other', root), /phase/);
  assert.throws(() => runEvidence({ phase, root, out: 'evidence/../overwrite.log', label: 'test', command: [process.execPath] }), /output/);
  assert.equal(existsSync(join(dir, 'overwrite.log')), false);
});

test('historical phase cannot be rewritten', () => {
  assert.equal(result.mode, 'historical');
  assert.equal(result.sourceBinding, 'archived-git-tree');
  assert.throws(() => writeIndex(phase), /read-only/);
});

test('redaction replaces complete matches, including private key bodies', () => {
  const token = 'fixtureCredential012345678901';
  const inputs = [
    `Authorization: Bearer ${token}=`,
    `Authorization: Basic ${token}`,
    `"database_password": "${token} with spaces"`,
    ['postgresql', '://alice:', token, '@127.0.0.1/dev'].join(''),
    `https://example.invalid/?access_token=${token}&safe=1`,
    `Set-Cookie: demo=other; sensitive=${token}=`,
    `-----BEGIN ${'PRIVATE KEY'}-----\n${token}\n-----END PRIVATE KEY-----`,
    `${'sk'}-${token}`,
  ];
  for (const input of inputs) assert.ok(!sanitizeText(input).includes(token));
  assert.equal(sanitizeText('Authorization: Basic YTpi'), '[REDACTED]');
  assert.equal(sanitizeText('Authorization: Bearer [REDACTED]\n'), 'Authorization: Bearer [REDACTED]\n');
  assert.equal(sanitizeText('test: 12 pass, 0 fail'), 'test: 12 pass, 0 fail');
});

test('refuses to index secret-shaped or invalid UTF-8 text without publishing an index', t => {
  const { root, phase, evidence, index } = fixture(t);
  writeFileSync(evidence, `Bearer ${'synthetic'}-01234567890123456789\n`);
  assert.throws(() => writeIndex(phase, root), /Secret-shaped/);
  writeFileSync(evidence, new Uint8Array([0xff, 0x01]));
  assert.throws(() => writeIndex(phase, root), /undecodable/);
  assert.ok(!existsSync(index));
});

test('runner preserves nonzero exit codes and redacts stdout, stderr, and argv', t => {
  const { root, dir, phase } = fixture(t);
  const value = 'fixtureBareValue0123456789';
  const out = 'evidence/new.log';
  const args = {
    root, phase, out, label: 'fixture', env: { FIXTURE_API_KEY: value },
    command: [process.execPath, '-e',
      'process.stdout.write(process.env.FIXTURE_API_KEY); process.stderr.write(process.argv[1]); process.exit(37)',
      'fixture-private-argv'],
  };
  assert.equal(runEvidence(args), 37);
  const log = readFileSync(join(dir, out), 'utf8');
  assert.match(log, /EXIT_CODE=37/);
  assert.match(log, /\[REDACTED\]/);
  assert.doesNotMatch(log, /fixtureBareValue|fixture-private-argv/);
  assert.throws(() => runEvidence(args), /exists/i);
  assert.equal(runEvidence({ ...args, out: 'evidence/missing-command.log', command: ['seo-no-such-command'] }), 127);
  assert.match(readFileSync(join(dir, 'evidence/missing-command.log'), 'utf8'), /SPAWN_ERROR=ENOENT/);
});
