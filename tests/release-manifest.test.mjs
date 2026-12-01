import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';

// A release manifest is a deploy response: it is archived as evidence that a
// revision was packaged. Evidence that does not name the full commit it hashed
// cannot be tied to a deploy, so the manifest carries the commit itself and
// refuses to be produced when the identity is unknown or contradicted.
const ROOT = new URL('../', import.meta.url);

function run(env) {
  const child = { ...process.env, ...env };
  for (const [key, value] of Object.entries(env)) if (value === undefined) delete child[key];
  return spawnSync(process.execPath, ['scripts/release-manifest.mjs'], { cwd: ROOT, encoding: 'utf8', env: child });
}

test('release manifest carries the full commit of the tree it hashed', () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const result = run({ AIGAS_RELEASE_SHA: undefined });
  assert.equal(result.status, 0, result.stderr);
  const manifest = JSON.parse(result.stdout);
  assert.match(manifest.commit, /^[a-f0-9]{40}$/, 'the commit must be a full 40-character SHA');
  assert.equal(manifest.commit, head, 'the manifest must name the tree it hashed');
  assert.equal(typeof manifest.sourceClean, 'boolean');
  assert.ok(manifest.files.some(entry => entry.path === 'scripts/build-version.mjs'));
  assert.ok(manifest.files.every(entry => !entry.path.startsWith('/') && !/(^|\/)\.\.(\/|$)/.test(entry.path)),
    'every path stays inside the declared source roots');
  assert.ok(manifest.files.every(entry => Object.keys(entry).join(',') === 'path,sha256'
    && /^[a-f0-9]{64}$/.test(entry.sha256)), 'each entry is a path and a digest, never a value');
});

test('release manifest refuses a claim that names another release', () => {
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const wrong = head === 'e'.repeat(40) ? 'f'.repeat(40) : 'e'.repeat(40);
  const result = run({ AIGAS_RELEASE_SHA: wrong });
  assert.equal(result.status, 2, 'a contradictory claim must not produce a manifest');
  assert.match(result.stderr, new RegExp(`RELEASE_MANIFEST_UNVERIFIED:release_sha_mismatch\\(built=${head},claimed=${wrong}\\)`));
  assert.equal(result.stdout, '', 'nothing is printed to a consumer that redirects stdout');

  const invalid = run({ AIGAS_RELEASE_SHA: head.slice(0, 12) });
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /RELEASE_MANIFEST_UNVERIFIED:release_sha_invalid/);
});
