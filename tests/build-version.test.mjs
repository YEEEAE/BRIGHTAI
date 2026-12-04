import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Reproduces a Render build: a clean clone at the commit the platform checked
// out, with RENDER_GIT_COMMIT injected and no manually duplicated
// AIGAS_RELEASE_SHA. The gate must accept that platform claim and still refuse
// a mismatch, a missing claim, or a dirty tree. src/server/kernel/version.mjs
// uses the same contract at runtime, so build and startup cannot disagree.
const SCRIPT = fileURLToPath(new URL('../scripts/build-version.mjs', import.meta.url));
const SHARED = fileURLToPath(new URL('../src/shared/origin-contract.mjs', import.meta.url));
const SAVED_ENV = { ...process.env };
const ENV_KEYS = ['RENDER', 'RENDER_GIT_COMMIT', 'AIGAS_RELEASE_SHA', 'AIGAS_REQUIRE_PINNED_RELEASE', 'AIGAS_VERSION_FILE', 'RENDER_SERVICE_NAME', 'RENDER_SERVICE_ID'];

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'aigas-build-version-'));
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, 'src/shared'), { recursive: true });
  mkdirSync(join(dir, 'dist/server'), { recursive: true });
  copyFileSync(SCRIPT, join(dir, 'scripts/build-version.mjs'));
  copyFileSync(SHARED, join(dir, 'src/shared/origin-contract.mjs'));
  writeFileSync(join(dir, 'render.yaml'), [
    'services:',
    '  - type: web',
    '    runtime: node',
    '    name: brightai-r51-audit',
    '    healthCheckPath: /readyz/',
    '',
  ].join('\n'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ version: '0.0.0-test' }));
  writeFileSync(join(dir, 'package-lock.json'), '{"lockfileVersion":3}\n');
  writeFileSync(join(dir, '.gitignore'), 'dist/\nnode_modules/\n');
  const git = (...args) => execFileSync('git', [
    '-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', '-c', 'commit.gpgsign=false', ...args,
  ], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  const shellDir = join(dir, 'Audit/outhers/ga4-coverage-verify-2026-11-17/evidence');
  mkdirSync(shellDir, { recursive: true });
  writeFileSync(join(shellDir, 'live-sweep.sh'), '#!/bin/sh\n', {mode: 0o644});
  const runnerDir = join(dir, 'Audit/r8-t20-closure-2026-12-01');
  mkdirSync(runnerDir, { recursive: true });
  writeFileSync(join(runnerDir, 'db-suite-runner.sh'), '#!/bin/sh\n', {mode: 0o644});
  // Mirrors a script the repository moved to a new directory: any hand-written
  // list of restore paths goes stale on a rename and fails every deploy.
  const skillDir = join(dir, '.opencode/skills.disabled/continuous-learning-v2/scripts/lib');
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(join(skillDir, 'homunculus-dir.sh'), '#!/bin/sh\n', {mode: 0o644});
  git('add', '.');
  git('commit', '-q', '-m', 'fixture');
  const moduleUrl = pathToFileURL(join(dir, 'scripts/build-version.mjs')).href;
  return { dir, moduleUrl, git, outDir: new URL('../dist/', moduleUrl) };
}

test('build gate accepts the platform commit and rejects conflicting claims', async t => {
  for (const key of ENV_KEYS) delete process.env[key];
  const { dir, moduleUrl, git, outDir } = fixture(t);
  t.after(() => {
    process.env = { ...SAVED_ENV };
    rmSync(dir, { recursive: true, force: true });
  });
  const { sourceIdentity, verifyReleaseArtifact, default: buildVersion } = await import(moduleUrl);
  const commit = git('rev-parse', 'HEAD');

  process.env.RENDER = 'true';
  process.env.RENDER_GIT_COMMIT = commit;
  assert.deepEqual(sourceIdentity(true), { commit, clean: true }, 'platform claim alone must build');

  // One Node origin: an artifact for a service the blueprint does not name must
  // not build, and the canonical service must.
  process.env.RENDER_SERVICE_NAME = 'brightai-4x39';
  assert.throws(() => sourceIdentity(true), /RELEASE_SOURCE_UNVERIFIED:origin_service_mismatch\(observed=brightai-4x39,canonical=brightai-r51-audit\)/);
  process.env.RENDER_SERVICE_ID = 'srv-d7m5bcjbc2fs73826v20';
  assert.deepEqual(sourceIdentity(true), { commit, clean: true }, 'the existing public static site must build');
  process.env.RENDER_SERVICE_NAME = 'another-node-service';
  assert.throws(() => sourceIdentity(true), /origin_service_mismatch/, 'the static-site ID alone must not exempt another service');
  process.env.RENDER_SERVICE_NAME = 'brightai-auth-staging';
  assert.throws(() => sourceIdentity(true), /origin_service_mismatch/, 'a staging name alone must fail');
  process.env.RENDER_SERVICE_ID = 'srv-dc95jn8m7kps73fek4ng';
  assert.deepEqual(sourceIdentity(true), { commit, clean: true }, 'the isolated staging service may build');
  process.env.RENDER_GIT_COMMIT = 'c'.repeat(40);
  assert.throws(() => sourceIdentity(true), /claim_mismatch/, 'staging must still match the checked-out commit');
  process.env.RENDER_GIT_COMMIT = commit;
  process.env.RENDER_SERVICE_NAME = 'another-node-service';
  assert.throws(() => sourceIdentity(true), /origin_service_mismatch/, 'a staging ID alone must fail');
  delete process.env.RENDER_SERVICE_ID;
  process.env.RENDER_SERVICE_NAME = 'brightai-r51-audit';
  assert.deepEqual(sourceIdentity(true), { commit, clean: true });
  delete process.env.RENDER_SERVICE_NAME;

  const script = join(dir, 'Audit/outhers/ga4-coverage-verify-2026-11-17/evidence/live-sweep.sh');
  chmodSync(script, 0o755);
  assert.equal(sourceIdentity(true).clean, true);
  writeFileSync(script, 'changed bytes\n');
  chmodSync(script, 0o755);
  assert.throws(() => sourceIdentity(true), /dirty_tree/);
  git('restore', '--', script);

  const runner = join(dir, 'Audit/r8-t20-closure-2026-12-01/db-suite-runner.sh');
  chmodSync(runner, 0o755);
  assert.equal(sourceIdentity(true).clean, true, 'Render execute-bit drift must be corrected');
  writeFileSync(runner, 'changed bytes\n');
  chmodSync(runner, 0o755);
  assert.throws(() => sourceIdentity(true), /dirty_tree/, 'content changes must still be rejected');
  git('restore', '--', runner);

  const moved = join(dir, '.opencode/skills.disabled/continuous-learning-v2/scripts/lib/homunculus-dir.sh');
  chmodSync(moved, 0o755);
  assert.equal(sourceIdentity(true).clean, true, 'execute-bit drift must not depend on a hand-maintained path list');
  writeFileSync(moved, 'changed bytes\n');
  chmodSync(moved, 0o755);
  assert.throws(() => sourceIdentity(true), /dirty_tree/, 'a moved script must still be byte-checked');
  git('restore', '--', moved);

  const { hooks } = buildVersion();
  hooks['astro:config:done']({ config: { outDir } });
  hooks['astro:build:start']();
  hooks['astro:build:done']({ logger: { info() {} } });
  verifyReleaseArtifact();

  process.env.AIGAS_RELEASE_SHA = 'b'.repeat(40);
  assert.throws(() => sourceIdentity(true), /RELEASE_SOURCE_UNVERIFIED:release_sha_mismatch\(built=[a-f0-9]{40},claimed=b{40}\)/, 'conflicting operator claim must fail with both SHAs named');
  assert.throws(() => verifyReleaseArtifact(), /RELEASE_ARTIFACT_UNVERIFIED:release_sha_mismatch\(built=[a-f0-9]{40},claimed=b{40}\)/, 'conflicting claim must fail startup and name the claimed SHA');

  delete process.env.AIGAS_RELEASE_SHA;
  delete process.env.RENDER_GIT_COMMIT;
  process.env.AIGAS_REQUIRE_PINNED_RELEASE = 'true';
  assert.throws(() => sourceIdentity(true), /RELEASE_SOURCE_UNVERIFIED:no_claim/, 'no claim must fail');

  process.env.RENDER_GIT_COMMIT = commit;
  writeFileSync(join(dir, 'untracked.txt'), 'dirty\n');
  assert.throws(() => sourceIdentity(true), /RELEASE_SOURCE_UNVERIFIED:dirty_tree\(/, 'dirty tree must fail');

  rmSync(join(dir, '.git'), { recursive: true, force: true });
  assert.throws(() => sourceIdentity(true), /RELEASE_SOURCE_UNVERIFIED:git_unavailable/, 'unreadable Git state must fail');
});

// The pinned-release flag is not what makes a named release binding. A stale
// AIGAS_RELEASE_SHA left in a shell or a CI job must fail the ordinary build,
// because an artifact cannot be shipped as a release it was not built from.
test('a wrong AIGAS_RELEASE_SHA fails the build without a pinned-release flag', async t => {
  for (const key of ENV_KEYS) delete process.env[key];
  const { dir, moduleUrl, git, outDir } = fixture(t);
  t.after(() => {
    process.env = { ...SAVED_ENV };
    rmSync(dir, { recursive: true, force: true });
  });
  const { sourceIdentity, verifyReleaseArtifact, default: buildVersion } = await import(moduleUrl);
  const commit = git('rev-parse', 'HEAD');

  assert.equal(sourceIdentity(false).commit, commit, 'no claim stays an explicitly anonymous build');

  process.env.RENDER_GIT_COMMIT = commit;
  process.env.AIGAS_RELEASE_SHA = 'c'.repeat(40);
  assert.throws(
    () => sourceIdentity(false),
    /RELEASE_SOURCE_UNVERIFIED:release_sha_mismatch\(built=[a-f0-9]{40},claimed=c{40}\)/,
    'the named release must match the built commit even when the platform claim agrees',
  );

  const { hooks } = buildVersion();
  hooks['astro:config:done']({ config: { outDir } });
  assert.throws(
    () => hooks['astro:build:start'](),
    /RELEASE_SOURCE_UNVERIFIED:release_sha_mismatch/,
    'the build must be refused before the artifact is written',
  );

  process.env.AIGAS_RELEASE_SHA = commit.slice(0, 12);
  assert.throws(
    () => sourceIdentity(false),
    /RELEASE_SOURCE_UNVERIFIED:release_sha_invalid\(claimed=[a-f0-9]{12}\)/,
    'an abbreviated claim is not an identity',
  );

  process.env.AIGAS_RELEASE_SHA = commit;
  hooks['astro:build:start']();
  hooks['astro:build:done']({ logger: { info() {} } });
  verifyReleaseArtifact();

  process.env.AIGAS_RELEASE_SHA = 'd'.repeat(40);
  assert.throws(
    () => verifyReleaseArtifact(),
    /RELEASE_ARTIFACT_UNVERIFIED:release_sha_mismatch\(built=[a-f0-9]{40},claimed=d{40}\)/,
    'a process started under another claim must refuse the artifact instead of serving it',
  );
});
