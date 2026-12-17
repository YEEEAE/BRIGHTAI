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
test('canonical credential precedence is accepted and partial TLS is rejected', () => {
  const errors = validateRuntimeConfig({ GROQ_API_KEY: 'synthetic-canonical', AIGAS_SC_GROQ_API_KEY: 'synthetic-alias', SERVER_CERT_PATH: 'cert' });
  assert.equal(errors.length, 1);
  assert.ok(errors[0].startsWith('SERVER_CERT_PATH'));
  assert.ok(!errors.join(' ').includes('synthetic-canonical'));
  assert.ok(!errors.join(' ').includes('synthetic-alias'));
});
test('portal flag trims loader whitespace and invalid model identifiers fail preflight', () => {
  const errors = validateRuntimeConfig({ AIGAS_APP_ENABLED: 'false ', GROQ_MODEL: 'invalid model with spaces' });
  assert.deepEqual(errors, ['GROQ_MODEL: expected a provider model identifier']);
});
