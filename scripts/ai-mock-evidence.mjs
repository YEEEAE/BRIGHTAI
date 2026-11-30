#!/usr/bin/env node
// Deterministic MOCK evidence for the gateway contract. It never contacts a
// provider: fetch is a local stub. Never treat this output as live evidence.
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import { createGroqGateway } from '../src/server/ai/groq-gateway.mjs';
import { GROQ_CHAT_ENDPOINT } from '../src/server/secure-chat/models.mjs';

const model = Object.freeze({
  id: 'synthetic-gateway', label: 'Synthetic gateway', providerModel: 'synthetic-model',
  provider: 'groq', region: 'SYNTHETIC-REGION', endpoint: GROQ_CHAT_ENDPOINT, apiKeyEnv: 'GROQ_API_KEY',
  maxRequestTokens: 2000, maxOutputTokens: 100, inputOverheadTokens: 0, inputUsdPerMillion: 0.1,
  outputUsdPerMillion: 0.2, maxInputBytes: 8000, timeoutMs: 1000,
  approval: { reference: 'SYNTHETIC-MOCK', noTraining: true, expiresAt: '2099-01-01T00:00:00Z' },
});
const tools = [{ name: 'policy-check', description: 'Read-only synthetic policy check.',
  schema: z.strictObject({ scope: z.enum(['metadata']) }) }];
const dir = mkdtempSync(join(tmpdir(), 'aigas-mock-evidence-'));
const path = join(dir, 'ledger');
writeFileSync(path, JSON.stringify({ days: {}, months: {}, active: 0, failures: 0, openUntil: 0 }));
const prior = { ...process.env };
Object.assign(process.env, {
  GROQ_API_KEY: 'synthetic-mock', GROQ_MODEL: model.providerModel, AIGAS_GROQ_BUDGET_FILE: path,
  AIGAS_GROQ_DAILY_BUDGET_USD: '0.0003', AIGAS_GROQ_MONTHLY_BUDGET_USD: '1', AIGAS_GROQ_MAX_CONCURRENCY: '1',
});
delete process.env.AIGAS_SC_GROQ_API_KEY;

let providerCalls = 0;
const gateway = createGroqGateway({ registry: [model], fetchImpl: async () => {
  providerCalls++;
  return Response.json({
    choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: [{
      id: 'call_1', type: 'function', function: { name: 'policy-check', arguments: '{"scope":"metadata"}' },
    }] } }],
    usage: { prompt_tokens: 1900, completion_tokens: 100, total_tokens: 2000 },
  });
} });
try {
  const started = performance.now();
  const reply = await gateway({ model, messages: [{ role: 'user', content: 'synthetic' }], tools,
    toolPolicy: { pre: async () => true, post: async () => true } });
  const latencyMs = Number((performance.now() - started).toFixed(3));
  const state = JSON.parse(readFileSync(path, 'utf8'));
  console.log(JSON.stringify({
    mode: 'MOCK',
    live: false,
    warning: 'Local stub only. Not provider evidence and not a live PASS.',
    model: model.providerModel,
    tool: reply.choices[0].message.tool_calls[0].function.name,
    latencyMs,
    tokens: { input: 1900, output: 100, total: 2000 },
    costUsd: Object.values(state.days)[0],
    providerCalls,
    ledger: { active: state.active },
  }, null, 2));
} finally {
  for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key];
  Object.assign(process.env, prior);
  rmSync(dir, { recursive: true, force: true });
}
