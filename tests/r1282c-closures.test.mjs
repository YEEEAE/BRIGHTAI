// R12.8.2-C — B-04 (canonical credential), B-06 (pre-dispatch releases) and
// B-09 (server-established synthetic provenance) closure contracts.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groqCredentialStatusFromEnv, resolveGroqCredentialSelection,
} from '../src/server/ai/groq-environment.mjs';
import { loadGroqRuntimeModel, resolveGroqProviderConfig } from '../src/server/ai/provider-config.mjs';
import { resolveIntelligenceModel } from '../src/server/ai/unified-intelligence.mjs';
import { isPreDispatchInferenceRefusal } from '../src/server/trial/service.mjs';
import {
  SEED_SCENARIO_IDS, hasSeededSyntheticProvenance, isSeedScenarioId,
} from '../src/server/governance/synthetic-provenance.mjs';

test('B-04 canonical credential is the only active credential; legacy is diagnostic only', async () => {
  const canonical = resolveGroqCredentialSelection({ GROQ_API_KEY: ' synthetic-canonical ' });
  assert.equal(canonical.key, 'synthetic-canonical');
  assert.equal(canonical.source, 'GROQ_API_KEY');
  assert.equal(canonical.legacyPresent, false);

  const conflict = resolveGroqCredentialSelection({
    GROQ_API_KEY: 'synthetic-canonical', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy',
  });
  assert.equal(conflict.key, 'synthetic-canonical');
  assert.equal(conflict.differ, true);
  assert.equal(conflict.legacyIgnored, true);

  assert.throws(() => resolveGroqCredentialSelection({ AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' }),
    /PROVIDER_SECRET_LEGACY_ONLY/);
  assert.throws(() => resolveGroqCredentialSelection({}), /PROVIDER_SECRET_UNAVAILABLE/);
  const duplicate = resolveGroqCredentialSelection({
    GROQ_API_KEY: 'synthetic-same', AIGAS_SC_GROQ_API_KEY: 'synthetic-same',
  });
  assert.equal(duplicate.key, 'synthetic-same');
  assert.equal(duplicate.differ, false);

  const legacyOnly = groqCredentialStatusFromEnv({ AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' });
  assert.equal(legacyOnly.configured, false);
  assert.equal(legacyOnly.source, 'none');
  assert.equal(legacyOnly.diagnostic, 'LEGACY_ONLY_IGNORED');
  assert.equal(JSON.stringify(legacyOnly).includes('synthetic-legacy'), false);

  const both = groqCredentialStatusFromEnv({
    GROQ_API_KEY: 'synthetic-canonical', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy',
  });
  assert.equal(both.configured, true);
  assert.equal(both.conflict, true);
  assert.equal(both.diagnostic, 'LEGACY_CONFLICT_CANONICAL_WINS');
  assert.equal(JSON.stringify(both).includes('synthetic-canonical'), false);
  assert.equal(JSON.stringify(both).includes('synthetic-legacy'), false);

  const model = await loadGroqRuntimeModel({
    env: { GROQ_MODEL: 'provider/fixture', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' },
    fetchImpl: async () => assert.fail('legacy-only must not dispatch a metadata request'),
  });
  assert.equal(model.error, 'PROVIDER_SECRET_LEGACY_ONLY');
  await assert.rejects(
    resolveIntelligenceModel({
      env: { GROQ_MODEL: 'provider/fixture', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' },
      fetchImpl: async () => assert.fail('legacy-only must not dispatch a metadata request'),
    }),
    { status: 503, code: 'PROVIDER_NOT_CONFIGURED' },
  );
  const config = resolveGroqProviderConfig({ env: { GROQ_MODEL: 'provider/fixture', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' } });
  assert.equal(config.credential.present, false);
  assert.equal(config.credential.diagnostic, 'LEGACY_ONLY_IGNORED');
  assert.equal(config.credential.error, 'PROVIDER_SECRET_LEGACY_ONLY');
});

test('B-06 only explicit pre-dispatch refusal codes release a quota reservation', () => {
  for (const code of [
    'PROVIDER_NOT_CONFIGURED', 'NO_APPROVED_MODEL', 'PROCESSING_ENVELOPE_NOT_APPROVED',
    'BUDGET_CAP_REACHED', 'GROQ_CONCURRENCY_LIMIT', 'BUDGET_STORE_UNAVAILABLE',
    'REQUEST_LIMIT_REACHED', 'GROQ_CONFIG_INVALID', 'GROQ_RATE_LIMIT', 'GROQ_CIRCUIT_OPEN',
  ]) assert.equal(isPreDispatchInferenceRefusal({ code }), true, code);
  for (const code of [
    'PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE', 'PROVIDER_REJECTED',
    'INVALID_PROVIDER_REPLY', 'INVALID_PROVIDER_USAGE', 'INVALID_STRUCTURED_OUTPUT',
    'EVIDENCE_REFERENCE_UNVERIFIED', 'TRIAL_READ_ONLY', 'SESSION_TIMEOUT',
  ]) assert.equal(isPreDispatchInferenceRefusal({ code }), false, code);
  assert.equal(isPreDispatchInferenceRefusal(null), false);
  assert.equal(isPreDispatchInferenceRefusal({}), false);
});

test('B-09 only server seed scenario provenance establishes synthetic eligibility', () => {
  assert.deepEqual([...SEED_SCENARIO_IDS].sort(), [
    'firewall-escalation-v1', 'high-risk-review-v1', 'synthetic-clinical-review-v1',
  ]);
  for (const id of SEED_SCENARIO_IDS) {
    assert.equal(isSeedScenarioId(id), true);
    assert.equal(hasSeededSyntheticProvenance({ scenario: id }), true);
    assert.equal(hasSeededSyntheticProvenance({ scenario: id, synthetic: true, provenance: 'SEED_SCENARIO' }), true);
    assert.equal(hasSeededSyntheticProvenance({ scenario: id, synthetic: false }), false);
  }
  // Metadata-only, redacted-looking or user-labelled records are not synthetic.
  assert.equal(hasSeededSyntheticProvenance({ synthetic: true }), false);
  assert.equal(hasSeededSyntheticProvenance({ scenario: 'injection', synthetic: true }), false);
  assert.equal(hasSeededSyntheticProvenance({ synthetic: true, provenance: 'SEED_SCENARIO' }), false);
  assert.equal(hasSeededSyntheticProvenance({ scenario: 'synthetic-clinical-review-v1', provenance: 'USER' }), false);
  assert.equal(hasSeededSyntheticProvenance(null), false);
  assert.equal(hasSeededSyntheticProvenance([]), false);
  assert.equal(hasSeededSyntheticProvenance('synthetic-clinical-review-v1'), false);
});
