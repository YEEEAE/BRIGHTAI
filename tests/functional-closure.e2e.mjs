// AIGAS-FUNCTIONAL-CLOSURE-E2E-001 — single comprehensive acceptance scenario
// for R12.8.2-C.
//
// Orchestrates the existing verified acceptance infrastructure instead of
// introducing a new testing framework:
//   * production build (dist/server must match source)
//   * B-06 two-phase quota reservation/release on PostgreSQL 18 runtime role
//   * R12.7 durable workflow projection on PostgreSQL 18
//   * AIGAS-SECURITY-ISOLATION-E2E-001 (five products + Kernel + isolation)
//   * KERNEL-INTELLIGENCE-E2E-001 (seeded synthetic workflow + caching + quota)
//   * B-04/B-09 pure contract checks (credential canonicalisation, provenance)
//
// Local only: disposable localhost PostgreSQL 18 fixture cluster, deterministic
// provider stand-ins, no remote provider call, no production environment.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SCENARIO = 'AIGAS-FUNCTIONAL-CLOSURE-E2E-001';
const ROOT = resolve(import.meta.dirname, '..');
const OUT_DIR = resolve(ROOT, 'Audit/R12.8.2-C/evidence');
const RECEIPT = resolve(OUT_DIR, 'functional-closure-receipt.json');

const run = (command, args, env = process.env) => {
  const result = spawnSync(command, args, {
    cwd: ROOT, env, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    tail: ((result.stdout ?? '') + '\n' + (result.stderr ?? '')).trim().split('\n').slice(-8).join('\n'),
  };
};

const components = [];
const record = (name, status, detail) => {
  components.push({ name, status, ...detail });
  console.log(`${status} ${name}`);
  return status === 'PASS';
};

// 1. Fixture cluster + fresh databases.
const fixtureRun = run(process.execPath, ['scripts/db-local-fixtures.mjs', '--start', '--reset']);
if (fixtureRun.status !== 0) {
  record('fixture_cluster', 'FAIL', { tail: fixtureRun.tail });
  writeFileSync(RECEIPT, JSON.stringify({ scenarioId: SCENARIO, status: 'FAIL', components }, null, 2) + '\n');
  process.exit(1);
}
const fixtureEnv = { ...process.env };
for (const line of fixtureRun.stdout.split('\n')) {
  const match = /^export ([A-Z0-9_]+)='([^']+)'$/.exec(line.trim());
  if (match) fixtureEnv[match[1]] = match[2];
}
record('fixture_cluster', 'PASS', { databasesConfigured: Object.keys(fixtureEnv).filter(key => key.endsWith('_TEST_DATABASE_URL')).length });

// 2. Build the current source (server.mjs imports dist/server/entry.mjs).
const build = run('npm', ['run', 'build'], fixtureEnv);
if (!record('build', build.status === 0 ? 'PASS' : 'FAIL', { tail: build.tail })) {
  writeFileSync(RECEIPT, JSON.stringify({ scenarioId: SCENARIO, status: 'FAIL', components }, null, 2) + '\n');
  process.exit(1);
}

// 3. Existing acceptance components.
for (const [name, script] of [
  ['b06_quota_reservation_release', 'tests/trial-inference-quota-db.test.mjs'],
  ['workflow_projection_db', 'tests/r127-workflow-db.test.mjs'],
  ['security_isolation_e2e', 'tests/security-isolation.e2e.mjs'],
  ['kernel_intelligence_e2e', 'tests/kernel-intelligence.e2e.mjs'],
]) {
  const result = run(process.execPath, [script], fixtureEnv);
  record(name, result.status === 0 ? 'PASS' : 'FAIL', { script, exitCode: result.status, tail: result.tail });
}

// 4. B-04 credential resolution and B-09 provenance contracts.
try {
  const { resolveGroqCredentialSelection, groqCredentialStatusFromEnv } =
    await import('../src/server/ai/groq-environment.mjs');
  const { loadGroqRuntimeModel } = await import('../src/server/ai/provider-config.mjs');
  const { hasSeededSyntheticProvenance, SEED_SCENARIO_IDS } =
    await import('../src/server/governance/synthetic-provenance.mjs');
  assert.equal(resolveGroqCredentialSelection({ GROQ_API_KEY: 'synthetic-canonical' }).source, 'GROQ_API_KEY');
  assert.throws(() => resolveGroqCredentialSelection({ AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' }),
    /PROVIDER_SECRET_LEGACY_ONLY/);
  const legacyOnly = await loadGroqRuntimeModel({
    env: { GROQ_MODEL: 'provider/fixture', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy' },
    fetchImpl: async () => assert.fail('no metadata call for legacy-only'),
  });
  assert.equal(legacyOnly.error, 'PROVIDER_SECRET_LEGACY_ONLY');
  const status = groqCredentialStatusFromEnv({
    GROQ_API_KEY: 'synthetic-canonical', AIGAS_SC_GROQ_API_KEY: 'synthetic-legacy',
  });
  assert.equal(status.conflict, true);
  assert.equal(status.diagnostic, 'LEGACY_CONFLICT_CANONICAL_WINS');
  assert.equal(JSON.stringify(status).includes('synthetic-'), false);
  assert.equal(hasSeededSyntheticProvenance({ synthetic: true }), false);
  assert.equal(hasSeededSyntheticProvenance({ scenario: 'injection', synthetic: true }), false);
  for (const id of SEED_SCENARIO_IDS) {
    assert.equal(hasSeededSyntheticProvenance({ scenario: id, synthetic: true, provenance: 'SEED_SCENARIO' }), true);
  }
  record('b04_b09_contract_checks', 'PASS', { seedScenarios: SEED_SCENARIO_IDS.length });
} catch (error) {
  record('b04_b09_contract_checks', 'FAIL', { error: String(error?.message ?? error).slice(0, 200) });
}

const failed = components.filter(component => component.status !== 'PASS');
const payload = {
  scenarioId: SCENARIO,
  generatedAt: new Date().toISOString(),
  status: failed.length ? 'FAIL' : 'PASS',
  environment: {
    database: 'PostgreSQL 18 disposable localhost fixture',
    provider: 'deterministic local Groq stand-in (no remote inference)',
    productionTouched: false,
  },
  summary: { checks: components.length, passed: components.length - failed.length, failed: failed.length },
  components,
};
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(RECEIPT, JSON.stringify(payload, null, 2) + '\n');
console.log(`${failed.length ? 'FAIL' : 'PASS'} ${SCENARIO}: ${payload.summary.passed}/${payload.summary.checks}`);
process.exit(failed.length ? 1 : 0);
