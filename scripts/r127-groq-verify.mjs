// R12.7 — Real Groq verification for the five products through the unified gateway.
//
// Reads GROQ_MODEL and the Groq credential from the local .env without printing
// any secret. Candidate GROQ_API_KEY definitions are probed against the models
// endpoint (metadata only) to pick a working existing key; values are never
// written, logged or persisted. Uses the real processing policy (no injected
// guard) and a real account budget ledger in a temp directory.
//
// Usage: node scripts/r127-groq-verify.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';

const root = new URL('..', import.meta.url).pathname;
const envText = readFileSync(join(root, '.env'), 'utf8');
const envValues = (name) => envText.split(/\r?\n/)
  .filter(line => line.startsWith(`${name}=`))
  .map(line => line.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, ''))
  .filter(Boolean);

if (process.env.AIGAS_GROQ_DISABLED === 'true' || envValues('AIGAS_GROQ_DISABLED').includes('true') ||
    envValues('AIGAS_REMOTE_SYNTHETIC_REVOKED').some(value => value !== 'false') ||
    (process.env.AIGAS_REMOTE_SYNTHETIC_REVOKED ?? 'false') !== 'false') throw new Error('Synthetic verification disabled');
const groqModel = envValues('GROQ_MODEL')[0];
if (!groqModel) throw new Error('GROQ_MODEL missing from .env');

const candidates = [...new Set(envValues('GROQ_API_KEY'))];
if (!candidates.length) throw new Error('GROQ_API_KEY missing from .env');

let workingKey = null;
const keyProbe = [];
for (const candidate of candidates) {
  const response = await fetch('https://api.groq.com/openai/v1/models', {
    headers: { Authorization: `Bearer ${candidate}` }, redirect: 'error', signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  keyProbe.push({ status: response?.status ?? 0 });
  if (response?.status === 200 && !workingKey) workingKey = candidate;
}
if (!workingKey) throw new Error(`No working GROQ_API_KEY definition (probe statuses: ${keyProbe.map(p => p.status).join(',')})`);

const budgetDir = mkdtempSync(join(tmpdir(), 'r127-groq-budget-'));
const budgetFile = join(budgetDir, 'ledger');
writeFileSync(budgetFile, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));

process.env.NODE_ENV = 'test';
process.env.AIGAS_SC_PROVIDER = 'groq';
process.env.AIGAS_SC_GROQ_PROCESSING = 'approved-synthetic';

process.env.GROQ_API_KEY = workingKey;
process.env.GROQ_MODEL = groqModel;
process.env.AIGAS_GROQ_DAILY_BUDGET_USD = process.env.AIGAS_GROQ_DAILY_BUDGET_USD || '5';
process.env.AIGAS_GROQ_MONTHLY_BUDGET_USD = process.env.AIGAS_GROQ_MONTHLY_BUDGET_USD || '50';
process.env.AIGAS_GROQ_BUDGET_FILE = budgetFile;
process.env.AIGAS_GROQ_TIMEOUT_MS = '30000';
process.env.AIGAS_GROQ_MAX_CONCURRENCY = '1';


const { resolveIntelligenceModel, intelligenceProviderState, runIntelligenceAdvisory } = await import('../src/server/ai/unified-intelligence.mjs');
const { buildSyntheticRequest } = await import('../src/server/governance/synthetic-scenarios.mjs');
const { resolveGroqProviderConfig } = await import('../src/server/ai/provider-config.mjs');

const model = await resolveIntelligenceModel({ env: process.env, now: Date.now() });
if (!model) throw new Error('resolveIntelligenceModel returned null; model/approval unavailable');
const providerState = intelligenceProviderState(model);

const cases = [
  { product: 'firewall', operation: 'trial-explanation', scenarioId: 'firewall-explanation-v1', parameters: { action: 'REDACT' } },
  { product: 'risk-engine', operation: 'trial-explanation', scenarioId: 'risk-explanation-v1', parameters: { likelihood: 2, impact: 3, inherent_level: 'HIGH', residual_level: 'MEDIUM' } },
  { product: 'human-gate', operation: 'trial-advisory', scenarioId: 'human-gate-advisory-v1', parameters: { risk_level: 'HIGH', score: 9, residual_level: 'MEDIUM', seeded: false } },
  { product: 'ledger', operation: 'trial-explanation', scenarioId: 'ledger-explanation-v1', parameters: { category: 'approval' } },
  { product: 'secure-chat', operation: 'trial-completion', scenarioId: 'secure-chat-topics-v1', parameters: { topic: 'governance', detail: 'brief' } },
];

const results = [];
const startedAt = new Date().toISOString();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Let any residual token window from a prior run expire before the first call.
await sleep(24000);
for (const [index, item] of cases.entries()) {
  if (index > 0) await sleep(24000); // provider limit is 8000 tokens/minute and output tokens/minute 1000
  const synthetic = buildSyntheticRequest(item);
  const started = Date.now();
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      const result = await runIntelligenceAdvisory({
        tenantId: 'aigas-trial-workspace',
        product: item.product,
        operation: item.operation,
        model,
        signal: new AbortController().signal,
        scenario: { id: synthetic.scenarioId, parameters: synthetic.parameters },
        messages: synthetic.messages,
        validate: value => value,
      });
      const receipt = result.receipt;
      results.push({
        product: item.product,
        operation: item.operation,
        scenarioId: item.scenarioId,
        status: 'PASS',
        transportAttempts: attempt,
        provider: receipt.provider,
        requestedModel: receipt.requestedModel,
        servedModel: receipt.servedModel,
        requestedEqualsConfigured: receipt.requestedModel === groqModel,
        servedEqualsRequested: receipt.servedModel === receipt.requestedModel,
        inferenceId: receipt.inferenceId,
        latencyMs: receipt.latencyMs,
        wallMs: Date.now() - started,
        inputTokens: receipt.inputTokens,
        outputTokens: receipt.outputTokens,
        totalTokens: receipt.totalTokens,
        attempts: receipt.attempts,
        promptVersion: receipt.promptVersion,
        promptId: receipt.promptId,
        promptLibraryVersion: receipt.promptLibraryVersion,
        promptDigest: receipt.promptDigest,
        systemDigest: receipt.systemDigest,
        validation: receipt.validation,
        decisionEffect: receipt.decisionEffect,
        outputDigest: receipt.outputDigest,
        synthetic: receipt.synthetic ?? null,
        guardInjected: receipt.guardInjected === true,
        outputKeys: Object.keys(result.value ?? {}),
      });
      break;
    } catch (error) {
      if (error?.code === 'GROQ_RATE_LIMIT' && attempt <= 2) { await sleep(40000); continue; }
      results.push({
        product: item.product,
        operation: item.operation,
        scenarioId: item.scenarioId,
        status: 'FAIL',
        transportAttempts: attempt,
        code: error?.code ?? 'ERROR',
        statusCode: error?.status ?? null,

      });
      break;
    }
  }
}

const config = resolveGroqProviderConfig({ env: process.env });
const ledger = JSON.parse(readFileSync(budgetFile, 'utf8'));
const payload = {
  generatedAt: new Date().toISOString(),
  startedAt,
  contract: 'aigas-r12.7-unified-model-verification-v1',
  provider: 'groq',
  configuredModel: groqModel,
  providerState,
  keyProbe: keyProbe.map((probe, index) => ({ candidate: index + 1, status: probe.status, selected: candidates[index] === workingKey })),
  config: {
    provider: config.provider,
    modelConfigured: config.modelConfigured,
    credentialSource: config.credential.source,
    bothCredentialsConfigured: config.credential.bothConfigured,
    credentialsDiffer: config.credential.differ,
    processingSwitchEnabled: config.processing.switchEnabled,
    budgetConfigured: config.budget,
  },
  results,
  passed: results.every(result => result.status === 'PASS' && result.servedEqualsRequested && !result.guardInjected),
  budgetLedger: { days: ledger.days, months: ledger.months, active: ledger.active, failures: ledger.failures },
  measuredSpendUsd: Object.values(ledger.days).reduce((sum, value) => sum + value, 0),
};

const outDir = join(root, process.argv.includes('--r128') ? 'Audit/R12.8/EVIDENCE' : 'Audit/R12.7/MODEL-RECEIPTS');
writeFileSync(join(outDir, 'groq-unified-products.json'), JSON.stringify(payload, null, 2));
console.log(JSON.stringify({ passed: payload.passed, providerState, model: groqModel, results: results.map(r => ({ product: r.product, status: r.status, servedModel: r.servedModel, tokens: r.totalTokens, latencyMs: r.latencyMs, code: r.code })) }, null, 2));
if (!payload.passed) process.exit(1);
