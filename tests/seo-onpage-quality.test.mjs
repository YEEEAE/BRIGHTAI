// SEO-08 — sitewide on-page quality gate.
// Runs the built-HTML audit and fails the SEO suite on any Blocking Error.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('sitewide on-page audit has zero blocking errors', () => {
  const result = spawnSync(process.execPath, ['scripts/seo-onpage-audit.mjs', '--check'], {
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 8,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /0 blocking/);
});
