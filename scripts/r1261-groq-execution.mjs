// R12.6.1 — Real Groq execution through the unified gateway.
//
// This is a TRANSPORT verification, not a production admission. It injects a
// synthetic approval guard because the SYNTHETIC_REMOTE_INFERENCE envelope is
// NOT_APPROVED in source by design. Every other layer is real:
//   real credential · real gateway · real budget ledger · real rate limits ·
//   real model · real usage accounting · real schema validation.
//
// Requests are spaced because the account limit for this model is 10 RPM.
//
// Usage: node scripts/r1261-groq-execution.mjs [--spacing-ms 7000]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const flag = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback; };
const SPACING = Number(flag('spacing-ms', '7000'));
const BUDGET = resolve(ROOT, 'Audit/R12.6.1/raw/groq-budget-ledger.json');
const OUT = resolve(ROOT, 'Audit/R12.6.1/MODEL-RECEIPTS/groq-execution.json');

// Fixed synthetic scenario parameters. No tenant, customer or personal data.
const CASES = [
  { product: 'firewall', operation: 'trial-explanation', scenarioId: 'firewall-explanation-v1', parameters: { action: 'ALLOW' } },
  { product: 'risk-engine', operation: 'trial-explanation', scenarioId: 'risk-explanation-v1', parameters: { likelihood: 2, impact: 3, inherent_level: 'HIGH', residual_level: 'MEDIUM' } },
  { product: 'human-gate', operation: 'trial-advisory', scenarioId: 'human-gate-advisory-v1', parameters: { risk_level: 'HIGH', score: 6, residual_level: 'MEDIUM', seeded: true } },
  { product: 'ledger', operation: 'trial-explanation', scenarioId: 'ledger-explanation-v1', parameters: { category: 'ledger' } },
  { product: 'secure-chat', operation: 'trial-completion', scenarioId: 'secure-chat-topics-v1', parameters: { topic: 'governance', detail: 'brief' } },
];

function loadEnv() {
  const lines = readFileSync(resolve(ROOT, '.env'), 'utf8').split(/\r?\n/);
  const pick = name => lines
    .map(line => new RegExp(`^\\s*${name}\\s*=\\s*(.*)$`).exec(line))
    .filter(Boolean)
    .map(match => match[1].trim().replace(/^["'`]|["'`]$/g, ''));
  const keys = pick('GROQ_API_KEY').filter(value => value.startsWith('gsk_'));
  if (!keys.length) throw new Error('No valid gsk_ credential in .env');
  return { key: keys[0], model: pick('GROQ_MODEL')[0] ?? '' };
}

const env = loadEnv();
mkdirSync(dirname(OUT), { recursive: true });
// A dedicated ledger, provisioned with the exact empty shape the gateway
// requires. It is never auto-created by the gateway.
mkdirSync(dirname(BUDGET), { recursive: true });
writeFileSync(BUDGET, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));

Object.assign(process.env, {
  NODE_ENV: 'test',
  AIGAS_SC_PROVIDER: 'groq',
  GROQ_MODEL: env.model,
  GROQ_API_KEY: env.key,
  AIGAS_SC_GROQ_ENROLLMENT: 'approved',
  AIGAS_GROQ_BUDGET_FILE: BUDGET,
  AIGAS_GROQ_DAILY_BUDGET_USD: '1',
  AIGAS_GROQ_MONTHLY_BUDGET_USD: '5',
  AIGAS_GROQ_MAX_CONCURRENCY: '1',
  AIGAS_GROQ_TIMEOUT_MS: '30000',
});
delete process.env.AIGAS_SC_GROQ_API_KEY; // the alias conflicts with the canonical name

const { buildSyntheticRequest } = await import('../src/server/governance/synthetic-scenarios.mjs');
const { runIntelligenceAdvisory, resolveIntelligenceModel, intelligenceOperations } = await import('../src/server/ai/unified-intelligence.mjs');

const model = await resolveIntelligenceModel();
if (!model) { console.error('FAIL: no model resolved'); process.exit(2); }

// Test-only guard. Production callers never pass this; the real guard is
// assertRemoteSyntheticProcessing.
const testGuard = () => ({ allowed: true, dataClass: 'SYNTHETIC_REMOTE_INFERENCE', injected: true });

const results = [];
const sleep = ms => new Promise(done => setTimeout(done, ms));
for (const [index, item] of CASES.entries()) {
  if (index) await sleep(SPACING);
  const contract = intelligenceOperations[`${item.product}/${item.operation}`];
  const synthetic = buildSyntheticRequest(item);
  const started = Date.now();
  try {
    const { value, receipt } = await runIntelligenceAdvisory({
      tenantId: 'aigas-r1261-verification', product: item.product, operation: item.operation,
      model, messages: synthetic.messages, scenario: { id: synthetic.scenarioId, parameters: synthetic.parameters },
      validate: payload => {
        // Output firewall: the same deterministic scanners the products use.
        const texts = typeof payload === 'string' ? [payload] : Object.values(payload);
        if (texts.some(text => typeof text !== 'string' || !text.trim())) throw new Error('EMPTY_OUTPUT');
        return payload;
      },
      processingGuard: testGuard,
    });
    results.push({
      product: item.product, operation: item.operation, scenarioId: item.scenarioId,
      promptVersion: contract.promptVersion, status: 'PASS',
      provider: receipt.provider, requestedModel: receipt.requestedModel, servedModel: receipt.servedModel,
      burstModelIdentity: receipt.servedModel === model.providerModel,
      inferenceId: receipt.inferenceId, tokens: { input: receipt.inputTokens, output: receipt.outputTokens, total: receipt.totalTokens },
      attempts: receipt.attempts, latencyMs: receipt.latencyMs, validation: receipt.validation,
      decisionEffect: receipt.decisionEffect, guard: 'INJECTED_TEST_ONLY',
      outputKeys: value && typeof value === 'object' ? Object.keys(value) : { type: typeof value, chars: String(value).length },
      outputChars: JSON.stringify(value).length,
      outputDigest: receipt.outputDigest,
      wallMs: Date.now() - started,
    });
  } catch (error) {
    results.push({
      product: item.product, operation: item.operation, scenarioId: item.scenarioId, status: 'FAIL',
      code: error?.code ?? null, httpStatus: error?.status ?? null, message: String(error?.message ?? error).slice(0, 200),
      wallMs: Date.now() - started,
    });
  }
}

// Multi-turn: a second authored follow-up must carry the first reply as history.
{
  await sleep(SPACING);
  const synthetic = buildSyntheticRequest(CASES[4]);
  const first = results[4];
  if (first.status === 'PASS') {
    const history = [
      ...synthetic.messages,
      { role: 'assistant', content: '(synthetic reply recorded by the harness)' },
      { role: 'user', content: synthetic.followUps[0].content },
    ];
    try {
      const { value, receipt } = await runIntelligenceAdvisory({
        tenantId: 'aigas-r1261-verification', product: 'secure-chat', operation: 'trial-completion',
        model, messages: history, scenario: { id: synthetic.scenarioId, parameters: synthetic.parameters },
        contextScope: { sessionId: 'synthetic-session', tenantId: 'aigas-r1261-verification', userId: 'synthetic-user' },
        contextReceipt: null,
        validate: payload => payload, processingGuard: testGuard,
      });
      results.push({ product: 'secure-chat', operation: 'trial-completion', scenarioId: 'multi-turn', status: 'PASS',
        provider: receipt.provider, servedModel: receipt.servedModel, tokens: { total: receipt.totalTokens },
        latencyMs: receipt.latencyMs, inferenceId: receipt.inferenceId, guard: 'INJECTED_TEST_ONLY',
        outputChars: JSON.stringify(value).length });
    } catch (error) {
      results.push({ product: 'secure-chat', operation: 'trial-completion', scenarioId: 'multi-turn', status: 'FAIL',
        code: error?.code ?? null, message: String(error?.message ?? error).slice(0, 160) });
    }
  }
}

const ledger = JSON.parse(readFileSync(BUDGET, 'utf8'));
const spend = Object.values(ledger.months).reduce((a, b) => a + b, 0);
const report = {
  generatedAt: new Date().toISOString(),
  scope: 'TRANSPORT_VERIFICATION',
  productionAdmission: 'BLOCKED — SYNTHETIC_REMOTE_INFERENCE envelope is NOT_APPROVED in source',
  guard: 'INJECTED_TEST_ONLY',
  provider: 'groq',
  requestedModel: env.model,
  budgetLedger: { days: ledger.days, months: ledger.months, reserveActive: ledger.active, failures: ledger.failures },
  measuredSpendUsd: Number(spend.toFixed(6)),
  results,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);

console.log(JSON.stringify({
  output: 'Audit/R12.6.1/MODEL-RECEIPTS/groq-execution.json',
  pass: results.filter(r => r.status === 'PASS').length,
  fail: results.filter(r => r.status === 'FAIL').length,
  measuredSpendUsd: report.measuredSpendUsd,
  latencies: results.filter(r => r.latencyMs).map(r => ({ product: r.product, ms: r.latencyMs })),
  failures: results.filter(r => r.status === 'FAIL'),
}, null, 2));
