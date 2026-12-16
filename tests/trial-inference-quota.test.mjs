import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
delete process.env.AIGAS_TRIAL_INFERENCE_LIMIT;
const { trialInferenceLimit, DEFAULT_TRIAL_INFERENCE_LIMIT, MAX_TRIAL_INFERENCE_LIMIT } =
  await import('../src/server/trial/service.mjs');

// The quota limit is read per call so a deployment change cannot be cached into
// an unbounded process. Absence is never unlimited.
test('trial inference limit defaults conservatively outside production', () => {
  process.env.NODE_ENV = 'test';
  delete process.env.AIGAS_TRIAL_INFERENCE_LIMIT;
  assert.equal(trialInferenceLimit(), DEFAULT_TRIAL_INFERENCE_LIMIT);
  process.env.AIGAS_TRIAL_INFERENCE_LIMIT = '7';
  assert.equal(trialInferenceLimit(), 7);
  assert.equal(trialInferenceLimit(), 7);
});

test('trial inference limit is fail-closed in production and rejects out-of-range values', () => {
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.AIGAS_TRIAL_INFERENCE_LIMIT;
    assert.throws(() => trialInferenceLimit(), { status: 503, code: 'INFERENCE_QUOTA_NOT_APPROVED' });
    process.env.AIGAS_TRIAL_INFERENCE_LIMIT = '30';
    assert.equal(trialInferenceLimit(), 30);
    process.env.NODE_ENV = 'test';
    for (const invalid of ['0', '-1', '1.5', 'abc', String(MAX_TRIAL_INFERENCE_LIMIT + 1), '']) {
      if (invalid === '') continue;
      process.env.AIGAS_TRIAL_INFERENCE_LIMIT = invalid;
      assert.throws(() => trialInferenceLimit(), { status: 503, code: 'INFERENCE_QUOTA_NOT_APPROVED' }, invalid);
    }
  } finally {
    process.env.NODE_ENV = 'test';
    delete process.env.AIGAS_TRIAL_INFERENCE_LIMIT;
  }
});
