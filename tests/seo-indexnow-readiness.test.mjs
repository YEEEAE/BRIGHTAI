import test from 'node:test';
import assert from 'node:assert/strict';
import { validateIndexNowUrls, checkLocalOwnership } from '../scripts/seo-indexnow-readiness.mjs';

test('only unique public canonical URLs on the configured origin are eligible', () => {
  const home = 'https://brightai.live/';
  const rows = validateIndexNowUrls([home, home, 'http://brightai.live/', 'https://brightai.live/app/', 'not a URL', home + '?utm_source=x'], new Set([home]));
  assert.deepEqual(rows.map(row => row.valid), [true, false, false, false, false, false]);
  assert.ok(rows[1].errors.includes('DUPLICATE'));
  assert.ok(rows[3].errors.includes('NOT_PUBLIC_CANONICAL'));
});

test('local ownership file matches its filename without asserting public ownership', () => {
  const result = checkLocalOwnership('public');
  assert.equal(result.validCount, 1);
  assert.equal(result.publicVerified, false);
});
