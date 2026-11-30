#!/usr/bin/env node
// Free, read-only availability probe for the reference Groq model.
//
// It performs exactly one GET /openai/v1/models per configured credential name
// and never calls chat/completions, so it spends no inference budget. Output is
// sanitized: no key, header, account id or raw upstream body is printed.
//
// Usage: node --env-file=.env scripts/ai-model-probe.mjs [--target <model>]
import { providerCredentialStatus } from '../src/server/kernel/env.mjs';

export const DEFAULT_TARGET = 'qwen/qwen3.8-27b';

export async function probeModels({ env = process.env, fetchImpl = (...args) => fetch(...args), target = DEFAULT_TARGET } = {}) {
  const labels = ['GROQ_API_KEY', 'AIGAS_SC_GROQ_API_KEY'].filter(label => env[label]?.trim());
  const results = [];
  for (const label of labels) {
    try {
      const response = await fetchImpl('https://api.groq.com/openai/v1/models', {
        method: 'GET', redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${env[label]}` },
      });
      const body = await response.json().catch(() => null);
      const ids = Array.isArray(body?.data) ? body.data.map(item => item?.id).filter(id => typeof id === 'string') : [];
      results.push(Object.freeze({
        credential: label, status: response.status, authorized: response.ok,
        verifiable: response.ok,
        targetPresent: response.ok ? ids.includes(target) : null,
        qwenCandidates: response.ok ? ids.filter(id => /qwen/i.test(id)).sort() : [],
      }));
    } catch (error) {
      results.push(Object.freeze({ credential: label, status: null, authorized: false, verifiable: false, error: error?.name ?? 'ERROR' }));
    }
  }
  const status = providerCredentialStatus();
  return Object.freeze({
    probe: 'GET /openai/v1/models (free, no inference)',
    target,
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
  const target = index > -1 ? process.argv[index + 1] : DEFAULT_TARGET;
  const report = await probeModels({ target });
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.availability === 'UNVERIFIED' ? 2 : 0;
}
