#!/usr/bin/env node
// R12.8.2-A — Controlled live verification through the real Groq gateway.
//
// Reads runtime configuration only from the process environment (load with
// `node --env-file=.env scripts/r1282-ai-verify.mjs`). It never prints, logs or
// persists credentials. Uses the real processing policy (no injected guard) and
// the existing durable budget ledger configured by the environment.
//
// Calls are spaced to respect the account tokens-per-minute window and retried
// once on an explicit 429. Only synthetic registry scenarios are sent.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  resolveGroqProviderConfig, providerSelection,
} from '../src/server/ai/provider-config.mjs';
import {
  resolveIntelligenceModel, runIntelligenceAdvisory, intelligenceOperations, intelligenceProviderState,
} from '../src/server/ai/unified-intelligence.mjs';
import { buildSyntheticRequest } from '../src/server/governance/synthetic-scenarios.mjs';
import { scanAll } from '../src/shared/firewall-policy.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const OUT_DIR = resolve(ROOT, 'Audit/R12.8.2-A/evidence');
const OUT_FILE = resolve(OUT_DIR, 'groq-live-verification.json');
const SPACING_MS = Number(process.env.R1282_LIVE_SPACING_MS || '25000');

const sleep = ms => new Promise(done => setTimeout(done, ms));
const hasArabic = value => /[\u0600-\u06FF]/.test(typeof value === 'string' ? value : JSON.stringify(value ?? ''));
const safeCode = error => typeof error?.code === 'string' ? error.code : 'ERROR';

async function main() {
  const startedAt = new Date().toISOString();
  const configBefore = resolveGroqProviderConfig({ env: process.env });
  const model = await resolveIntelligenceModel({ env: process.env, now: Date.now() });
  const providerConfig = resolveGroqProviderConfig({ env: process.env });
  const providerState = intelligenceProviderState(model);

  const cases = [
    {
      product: 'firewall', operation: 'trial-explanation', scenarioId: 'firewall-explanation-v1',
      parameters: { action: 'REDACT' },
      validate: value => {
        if (!['explanation', 'recommendation'].every(key => typeof value[key] === 'string' && value[key].trim())) throw new Error('EMPTY_OUTPUT');
        if (Object.values(value).some(text => scanAll(text).length > 0)) throw new Error('OUTPUT_SCAN_BLOCKED');
        return value;
      },
    },
    {
      product: 'risk-engine', operation: 'trial-explanation', scenarioId: 'risk-explanation-v1',
      parameters: { likelihood: 2, impact: 3, inherent_level: 'HIGH', residual_level: 'MEDIUM' },
      validate: value => {
        if (!['explanation', 'controls', 'treatment'].every(key => typeof value[key] === 'string' && value[key].trim())) throw new Error('EMPTY_OUTPUT');
        if (Object.values(value).some(text => scanAll(text).length > 0)) throw new Error('OUTPUT_SCAN_BLOCKED');
        return value;
      },
    },
    {
      product: 'human-gate', operation: 'trial-advisory', scenarioId: 'human-gate-advisory-v1',
      parameters: { risk_level: 'HIGH', score: 6, residual_level: 'MEDIUM', seeded: false },
      validate: value => {
        if (!['recommendation', 'considerations'].every(key => typeof value[key] === 'string' && value[key].trim())) throw new Error('EMPTY_OUTPUT');
        if (Object.values(value).some(text => scanAll(text).length > 0)) throw new Error('OUTPUT_SCAN_BLOCKED');
        return value;
      },
    },
    {
      product: 'ledger', operation: 'trial-explanation', scenarioId: 'ledger-explanation-v1',
      parameters: { category: 'approval' },
      validate: value => {
        if (typeof value.explanation !== 'string' || !value.explanation.trim()) throw new Error('EMPTY_OUTPUT');
        if (scanAll(value.explanation).length > 0) throw new Error('OUTPUT_SCAN_BLOCKED');
        return value;
      },
    },
    {
      product: 'secure-chat', operation: 'trial-completion', scenarioId: 'secure-chat-topics-v1',
      parameters: { topic: 'governance', detail: 'brief' },
      validate: value => {
        if (typeof value.reply !== 'string' || !value.reply.trim()) throw new Error('EMPTY_OUTPUT');
        if (scanAll(value.reply).length > 0) throw new Error('OUTPUT_SCAN_BLOCKED');
        return value;
      },
    },
    {
      product: 'kernel', operation: 'workflow-summary', scenarioId: 'kernel-workflow-summary-v1',
      parameters: { workflow_state: 'COMPLETED' },
      validate: value => {
        if (typeof value.summary !== 'string' || !value.summary.trim()) throw new Error('EMPTY_OUTPUT');
        if (scanAll(value.summary).length > 0) throw new Error('OUTPUT_SCAN_BLOCKED');
        return value;
      },
    },
  ];

  const results = [];
  for (const [index, item] of cases.entries()) {
    if (index > 0) await sleep(SPACING_MS);
    const synthetic = buildSyntheticRequest(item);
    const contract = intelligenceOperations[`${item.product}/${item.operation}`];
    const wallStart = Date.now();
    let attempt = 0;
    for (;;) {
      attempt += 1;
      try {
        const { value, receipt } = await runIntelligenceAdvisory({
          tenantId: 'aigas-trial-workspace', product: item.product, operation: item.operation,
          model, signal: new AbortController().signal,
          scenario: { id: synthetic.scenarioId, parameters: synthetic.parameters },
          messages: synthetic.messages,
          validate: item.validate,
        });
        results.push({
          product: item.product, operation: item.operation, scenarioId: item.scenarioId,
          promptVersion: contract.promptVersion,
          status: 'PASS', transportAttempts: attempt, wallMs: Date.now() - wallStart,
          provider: receipt.provider, protocol: receipt.protocol,
          requestedModel: receipt.requestedModel, servedModel: receipt.servedModel,
          requestedEqualsConfigured: receipt.requestedModel === process.env.GROQ_MODEL?.trim(),
          servedEqualsRequested: receipt.servedModel === receipt.requestedModel,
          inferenceId: receipt.inferenceId,
          latencyMs: receipt.latencyMs,
          inputTokens: receipt.inputTokens, outputTokens: receipt.outputTokens, totalTokens: receipt.totalTokens,
          attempts: receipt.attempts,
          promptId: receipt.promptId, promptLibraryVersion: receipt.promptLibraryVersion,
          promptDigest: receipt.promptDigest, systemDigest: receipt.systemDigest,
          requestBudget: receipt.requestBudget,
          validation: receipt.validation, decisionEffect: receipt.decisionEffect,
          outputDigest: receipt.outputDigest,
          outputKeys: Object.keys(value ?? {}),
          outputChars: JSON.stringify(value ?? '').length,
          arabicOutput: hasArabic(value),
          structuredOutput: true, streamed: false,
          synthetic: receipt.synthetic ?? null,
          guardInjected: receipt.guardInjected === true,
        });
        break;
      } catch (error) {
        if (error?.code === 'GROQ_RATE_LIMIT' && attempt <= 2) { await sleep(40000); continue; }
        results.push({
          product: item.product, operation: item.operation, scenarioId: item.scenarioId,
          status: 'FAIL', transportAttempts: attempt, wallMs: Date.now() - wallStart,
          code: safeCode(error), httpStatus: error?.status ?? null,
          message: typeof error?.message === 'string' ? error.message.slice(0, 160) : 'ERROR',
        });
        break;
      }
    }
  }

  const ledgerPath = process.env.AIGAS_GROQ_BUDGET_FILE;
  let ledger = null;
  if (ledgerPath) {
    try {
      const state = JSON.parse(readFileSync(ledgerPath, 'utf8'));
      ledger = {
        days: state.days, months: state.months, active: state.active,
        failures: state.failures, openUntil: state.openUntil,
        measuredSpendUsd: Object.values(state.days ?? {}).reduce((sum, value) => sum + Number(value || 0), 0),
      };
    } catch { ledger = { unreadable: true }; }
  }

  const negativeControls = [
    { id: 'missing_model', env: { GROQ_API_KEY: 'synthetic-key' }, expected: 'NO_APPROVED_MODEL' },
    { id: 'invalid_model', env: { GROQ_API_KEY: 'synthetic-key', GROQ_MODEL: 'bad model' }, expected: 'NO_APPROVED_MODEL' },
    { id: 'missing_key', env: { GROQ_MODEL: 'provider/unused' }, expected: 'PROVIDER_NOT_CONFIGURED' },
    { id: 'invalid_provider_selection', env: { GROQ_API_KEY: 'synthetic-key', GROQ_MODEL: 'provider/unused', AIGAS_SC_PROVIDER: 'unknown' }, expected: 'PROVIDER_NOT_CONFIGURED' },
  ];
  const negativeResults = [];
  for (const control of negativeControls) {
    try {
      await resolveIntelligenceModel({ env: control.env, fetchImpl: async () => { throw new Error('must not fetch'); } });
      negativeResults.push({ id: control.id, status: 'FAIL', expected: control.expected, actual: 'NO_ERROR' });
    } catch (error) {
      negativeResults.push({
        id: control.id, status: error?.code === control.expected ? 'PASS' : 'FAIL',
        expected: control.expected, actual: safeCode(error), httpStatus: error?.status ?? null,
      });
    }
  }
  let unavailable = 'NO_ERROR';
  try {
    await resolveIntelligenceModel({
      env: { GROQ_API_KEY: 'synthetic-key', GROQ_MODEL: 'provider/unavailable' },
      fetchImpl: async () => Response.json({ data: [] }),
    });
  } catch (error) { unavailable = safeCode(error); }
  negativeResults.push({ id: 'unavailable_model', status: unavailable === 'NO_APPROVED_MODEL' ? 'PASS' : 'FAIL', expected: 'NO_APPROVED_MODEL', actual: unavailable });

  const payload = {
    generatedAt: new Date().toISOString(), startedAt,
    contract: 'aigas-r12.8.2-a-live-verification-v1',
    provider: providerSelection({ env: process.env }),
    providerState,
    configuredModel: model.providerModel,
    modelDescriptor: {
      id: model.id, maxRequestTokens: model.maxRequestTokens, maxOutputTokens: model.maxOutputTokens,
      inputUsdPerMillion: model.inputUsdPerMillion, outputUsdPerMillion: model.outputUsdPerMillion,
      features: model.features, capabilities: model.capabilities, measured: model.measured,
    },
    config: {
      provider: providerConfig.provider,
      providerSelection: providerConfig.providerSelection,
      modelConfigured: providerConfig.modelConfigured,
      credential: providerConfig.credential,
      processing: providerConfig.processing,
      budget: providerConfig.budget,
      configBeforeProbe: { modelConfigured: configBefore.modelConfigured },
    },
    results,
    negativeControls: negativeResults,
    budgetLedger: ledger,
    passed: results.length === cases.length && results.every(result =>
      result.status === 'PASS' && result.requestedEqualsConfigured === true && result.servedEqualsRequested === true &&
      result.guardInjected === false && result.decisionEffect === 'NONE') &&
      negativeResults.every(result => result.status === 'PASS'),
  };

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_FILE, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(JSON.stringify({
    passed: payload.passed,
    model: payload.configuredModel,
    results: results.map(result => ({
      product: result.product, operation: result.operation, status: result.status,
      servedModel: result.servedModel, tokens: result.totalTokens, latencyMs: result.latencyMs,
      attempts: result.attempts, code: result.code,
    })),
    negativeControls: negativeResults,
    measuredSpendUsd: ledger?.measuredSpendUsd ?? null,
  }, null, 2));
  if (!payload.passed) process.exitCode = 1;
}

main().catch(error => {
  console.error(JSON.stringify({ fatal: safeCode(error) }));
  process.exitCode = 1;
});
