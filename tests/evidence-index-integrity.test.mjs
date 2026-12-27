// SEO-14 — Evidence Index integrity test.
// A PASS claim that references a missing file, a drifted hash or a secret-shaped
// value must fail. Historical evidence that is genuinely absent stays classified
// as missing and is never recreated or counted as present.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { phaseDir, verifyIndex } from '../scripts/seo-evidence-index.mjs';

const phase = 'SEO-14';
const result = verifyIndex(phase);

test('SEO-14 evidence index matches every on-disk file and SHA-256 digest', () => {
  assert.ok(existsSync(join(phaseDir(phase), 'EVIDENCE-INDEX.json')), 'EVIDENCE-INDEX.json must exist');
  assert.deepEqual(result.errors, [], result.errors.join('\n'));
  assert.ok(result.checked >= 50, `expected complete SEO-14 deliverables + evidence, checked ${result.checked}`);
  assert.ok(result.deliverables >= 45, `expected required deliverables, got ${result.deliverables}`);
  assert.ok(result.evidenceFiles >= 10, `expected verification evidence files, got ${result.evidenceFiles}`);
});

test('historically missing evidence is declared, absent and never claimed as present', () => {
  assert.ok(result.historicalMissing >= 3, `expected known historical missing evidence, got ${result.historicalMissing}`);
});

test('evidence index carries bound source digests and the final regression summary', () => {
  assert.ok(result.testSummary, 'REGRESSION-TEST-RESULTS.json summary must be recorded');
  const errors = result.errors.filter(error => error.includes('source digest') || error.includes('historical missing'));
  assert.deepEqual(errors, []);
});
