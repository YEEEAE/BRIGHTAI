import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRuntimeConfig } from '../src/server/kernel/env.mjs';
test('closed portal accepts minimal configuration', () => assert.deepEqual(validateRuntimeConfig({}), []));
test('open portal rejects unsafe and incomplete configuration without exposing values', () => {
  const errors = validateRuntimeConfig({ AIGAS_APP_ENABLED: 'true', DATABASE_URL: 'secret', NEON_AUTH_BASE_URL: 'http://invalid', PORT: '99999' });
  assert.ok(errors.some(x => x.startsWith('AIGAS_REQUIRE_RLS')));
  assert.ok(errors.some(x => x.startsWith('NEON_AUTH_BASE_URL')));
  assert.ok(errors.some(x => x.startsWith('NEON_AUTH_JWKS_URL')));
  assert.ok(errors.some(x => x.startsWith('PORT')));
  assert.ok(!errors.join(' ').includes('secret'));
});
test('detects ambiguous secrets and partial TLS', () => {
  assert.equal(validateRuntimeConfig({ GROQ_API_KEY: 'a', AIGAS_SC_GROQ_API_KEY: 'b', SERVER_CERT_PATH: 'cert' }).length, 2);
});
