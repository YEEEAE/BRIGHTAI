#!/usr/bin/env node
// Free, read-only availability probe for the environment-selected Groq model.
//
// It performs exactly one GET /openai/v1/models with the centrally resolved
// credential and never calls chat/completions, so it spends no inference budget.
// Output is sanitized: no key, header, account id or raw upstream body is printed.
//
// Usage: node --env-file=.env scripts/ai-model-probe.mjs [--target <model>]
// The target defaults to the configured GROQ_MODEL; there is no hardcoded default.
import { providerCredentialStatus } from '../src/server/kernel/env.mjs';
import {
  configuredGroqModelId, hasPublicProviderVariable, resolveGroqCredentialSelection,
} from '../src/server/ai/groq-environment.mjs';

export async function probeModels({ env = process.env, fetchImpl = (...args) => fetch(...args), target } = {}) {
  const model = typeof target === 'string' && target.trim() ? target.trim() : configuredGroqModelId(env);
  if (!model) throw new Error('GROQ_MODEL is not configured or invalid; pass --target or set GROQ_MODEL.');
  if (hasPublicProviderVariable(env)) throw new Error('PUBLIC_PROVIDER_SECRET_FORBIDDEN');
  const selected = resolveGroqCredentialSelection(env);
  const results = [];
  try {
    const response = await fetchImpl('https://api.groq.com/openai/v1/models', {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${selected.key}` },
    });
    const body = await response.json().catch(() => null);
    const ids = Array.isArray(body?.data) ? body.data.map(item => item?.id).filter(id => typeof id === 'string') : [];
    const metadata = Array.isArray(body?.data) ? body.data.find(item => item?.id === model) : null;
    results.push(Object.freeze({
      credential: selected.source, status: response.status, authorized: response.ok,
      verifiable: response.ok,
      targetPresent: response.ok ? ids.includes(model) : null,
      targetMetadata: metadata ? Object.freeze({
        active: metadata.active === true,
        contextWindow: metadata.context_window ?? metadata.context_length ?? null,
        maxCompletionTokens: metadata.max_completion_tokens ?? metadata.max_output_length ?? null,
        supportedFeatures: Array.isArray(metadata.supported_features) ? metadata.supported_features : [],
      }) : null,
    }));
  } catch (error) {
    results.push(Object.freeze({ credential: selected.source, status: null, authorized: false, verifiable: false, error: error?.name ?? 'ERROR' }));
  }
  const status = providerCredentialStatus();
  return Object.freeze({
    probe: 'GET /openai/v1/models (free, no inference)',
    target: model,
    credential: status,
    results,
    // The model is only "available" when an authorized listing contains it.
    availability: results.some(row => row.targetPresent === true) ? 'PRESENT'
      : results.some(row => row.verifiable) ? 'ABSENT' : 'UNVERIFIED',
    inference: 'NOT_CALLED',
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const index = process.argv.indexOf('--target');
  const target = index > -1 ? process.argv[index + 1] : undefined;
  const report = await probeModels({ target });
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.availability === 'UNVERIFIED' ? 2 : 0;
}
