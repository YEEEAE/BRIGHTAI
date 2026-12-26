import test from 'node:test';
import assert from 'node:assert/strict';
import { publicPerformanceEvent } from '../src/server/observability/public-performance.mjs';

test('degraded public responses retain correlation without arbitrary headers', () => {
  const input = { path: '/docs/', status: 503, durationMs: 43.5, requestId: 'test', rayId: 'secret=token' };
  assert.deepEqual(publicPerformanceEvent(input), {
    event: 'public_response_degraded', path: '/docs/', status: 503, durationMs: 44, requestId: 'test',
  });
  assert.equal(publicPerformanceEvent({ ...input, status: 200, durationMs: 999 }), null);
  assert.equal(publicPerformanceEvent({ ...input, status: 200, durationMs: 1000 }).status, 200);
  assert.equal(publicPerformanceEvent({ ...input, rayId: 'abcdef0123456789-RUH' }).rayId, 'abcdef0123456789-RUH');
});
