// T19 — supply chain: deterministic SBOM and lockfile policy.
//
// Offline only. No registry request, no install, no audit service: the inputs are
// the committed lockfile and a synthetic fixture. Advisory data that requires a
// network query is out of scope here and is reported as NOT RUN in the evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildSbom, lockfileViolations, SBOM_SPEC_VERSION } from '../scripts/sbom.mjs';

const root = resolve(import.meta.dirname, '..');
const lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));

test('the committed lockfile passes the policy check', () => {
  assert.deepEqual(lockfileViolations(lock), []);
});

test('the SBOM is deterministic, complete and duplicate-free', () => {
  const first = buildSbom(lock);
  const second = buildSbom(lock);
  assert.deepEqual(first, second, 'two builds of the same lockfile are identical');
  assert.equal(first.bomFormat, 'CycloneDX');
  assert.equal(first.specVersion, SBOM_SPEC_VERSION);

  const expected = Object.keys(lock.packages).filter(key => key).length;
  assert.equal(first.components.length, expected);
  assert.equal(new Set(first.components.map(component => component.purl)).size, first.components.length);

  for (const component of first.components) {
    assert.match(component.purl, /^pkg:npm\//);
    assert.ok(component.version.length > 0);
    assert.equal(component.hashes[0].alg, 'SHA-512');
    assert.match(component.hashes[0].content, /^[0-9a-f]{128}$/);
  }
  // The document carries no build machine state.
  assert.equal('timestamp' in first.metadata, false);
});

test('the SBOM never carries a secret, token or environment value', () => {
  const text = JSON.stringify(buildSbom(lock));
  for (const marker of ['GROQ_API_KEY', 'NEON_AUTH', 'DATABASE_URL', 'BEGIN PRIVATE KEY', 'api_key=', 'password=']) {
    assert.equal(text.includes(marker), false, `${marker} must not appear in the SBOM`);
  }
  assert.ok(text.length > 1000);
});

test('a tampered lockfile is refused: insecure protocol, foreign host, weak integrity', () => {
  const tampered = {
    lockfileVersion: 3,
    packages: {
      '': { name: 'synthetic', version: '1.0.0' },
      'node_modules/plain-http': { version: '1.0.0', resolved: 'http://registry.npmjs.org/plain-http/-/plain-http-1.0.0.tgz', integrity: 'sha512-AAAA' },
      'node_modules/foreign': { version: '1.0.0', resolved: 'https://evil.test/foreign.tgz', integrity: 'sha512-AAAA' },
      'node_modules/weak': { version: '1.0.0', resolved: 'https://registry.npmjs.org/weak/-/weak-1.0.0.tgz', integrity: 'sha1-AAAA' },
      'node_modules/no-integrity': { version: '1.0.0', resolved: 'https://registry.npmjs.org/no-integrity/-/no-integrity-1.0.0.tgz' },
      'node_modules/credentials': { version: '1.0.0', resolved: 'https://user:pw@registry.npmjs.org/credentials/-/credentials-1.0.0.tgz', integrity: 'sha512-AAAA' },
    },
  };
  const violations = lockfileViolations(tampered);
  for (const expected of ['RESOLVED_INSECURE', 'RESOLVED_FOREIGN_HOST', 'INTEGRITY_WEAK', 'INTEGRITY_MISSING', 'RESOLVED_CREDENTIALS']) {
    assert.ok(violations.some(violation => violation.startsWith(expected)), `${expected} must be reported`);
  }
  assert.ok(violations.length >= 5);
  // Generation and policy stay separate: the document can be built for a broken
  // lockfile, and the CLI refuses to publish it (`--check` exits 1).
  assert.equal(buildSbom(tampered).components.length, 5);
});

test('an unreadable lockfile is a policy failure, not an empty SBOM', () => {
  assert.deepEqual(lockfileViolations(null), ['LOCKFILE_UNREADABLE']);
  assert.deepEqual(lockfileViolations({ lockfileVersion: 2, packages: {} }), ['LOCKFILE_VERSION:2']);
  assert.throws(() => buildSbom({ lockfileVersion: 2, packages: {} }));
});
