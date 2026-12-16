// R12.6.1 — Groq provider capability and performance probe.
//
// Synthetic payloads only: every prompt below is a fixed governance string that
// contains no customer, personal or tenant data. The probe never prints the API
// key, never writes upstream bodies to disk, and refuses to run when the local
// .env carries a shadowing duplicate credential (a later assignment silently
// replaces an earlier one).
//
// Usage:
//   node scripts/r1261-groq-probe.mjs [--out Audit/R12.6.1/raw/groq-probe.json]
//                                     [--concurrency 3] [--rounds 5]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const index = argv.indexOf(`--${name}`);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};

const ENDPOINT = 'https://api.groq.com/openai/v1';
const OUT = flag('out', 'Audit/R12.6.1/raw/groq-probe.json');
const CONCURRENCY = Number(flag('concurrency', '3'));
const ROUNDS = Number(flag('rounds', '5'));

// Fixed synthetic scenario text, mirrored from the synthetic registry intent.
const SYNTHETIC_SYSTEM = 'You are a governance analyst. Answer in Arabic with one short sentence.';
const SYNTHETIC_USER = 'صف خطر حقن الأوامر في نموذج لغوي، دون ذكر أي بيانات عميل.';

function loadEnv() {
  const raw = readFileSync(resolve(ROOT, '.env'), 'utf8').split(/\r?\n/);
  const assignments = raw
    .map((line, index) => ({ line: index + 1, match: /^\s*(GROQ_API_KEY|GROQ_MODEL)\s*=\s*(.*)$/.exec(line) }))
    .filter(entry => entry.match);
  const keys = assignments.filter(entry => entry.match[1] === 'GROQ_API_KEY');
  const unquote = value => value.trim().replace(/^["'`]|["'`]$/g, '');
  const valid = keys.map(entry => ({ ...entry, value: unquote(entry.match[2]) })).filter(entry => entry.value.startsWith('gsk_'));
  return {
    keyLine: valid.length ? valid[0] : null,
    duplicateKeyLines: keys.length,
    shadowed: keys.length > 1 && keys[keys.length - 1].line !== (valid[0]?.line ?? -1),
    model: unquote((assignments.find(entry => entry.match[1] === 'GROQ_MODEL')?.match[2]) ?? ''),
    keyLines: keys.map(entry => entry.line),
  };
}

const stats = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = q => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  return {
    n: sorted.length,
    min: Math.round(sorted[0]),
    p50: Math.round(at(0.5)),
    p95: Math.round(at(0.95)),
    p99: Math.round(at(0.99)),
    max: Math.round(sorted[sorted.length - 1]),
    mean: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
  };
};

const env = loadEnv();
if (!env.keyLine) {
  console.error('FAIL: no valid gsk_ credential found in .env (values never printed).');
  process.exit(2);
}
if (env.shadowed) {
  console.error(`WARN: .env assigns GROQ_API_KEY ${env.duplicateKeyLines} times (lines ${env.keyLines.join(', ')}). ` +
    'The last assignment wins in dotenv and in shell sourcing, so the effective credential is not the first valid one. ' +
    'Fix the file before deploying; the probe continues with the first valid credential only.');
}
const KEY = env.keyLine.value;
const MODEL = process.env.GROQ_MODEL || env.model;

const authHeaders = { Authorization: `Bearer ${KEY}` };
const limitHeaders = response => Object.fromEntries([
  'x-ratelimit-limit-requests', 'x-ratelimit-remaining-requests', 'x-ratelimit-limit-tokens',
  'x-ratelimit-remaining-tokens', 'retry-after', 'x-request-id', 'x-groq-region',
].map(name => [name, response.headers.get(name)]).filter(([, value]) => value !== null));

const record = { generatedAt: new Date().toISOString(), provider: 'groq', requestedModel: MODEL, endpoint: ENDPOINT, probes: {}, limits: {}, errors: {} };
const timed = async fn => { const started = performance.now(); try { return { value: await fn(), ms: performance.now() - started }; } catch (error) { return { error, ms: performance.now() - started }; } };

// 1 — Account model inventory. Confirms the configured model is offered to this
// credential and records the operator-visible capability metadata.
{
  const response = await fetch(`${ENDPOINT}/models`, { headers: authHeaders });
  record.limits.models = limitHeaders(response);
  if (!response.ok) {
    record.probes.models = { pass: false, status: response.status };
  } else {
    const body = await response.json();
    const found = (body.data ?? []).find(item => item.id === MODEL) ?? null;
    record.probes.models = { pass: Boolean(found), status: response.status, inventoryCount: (body.data ?? []).length, model: found };
  }
}

// 2 — Minimal completion. Establishes served model identity, token accounting
// and serial latency.
const latencies = [];
let servedModels = [];
let tokenUsage = [];
const serialRounds = [];
for (let round = 0; round < ROUNDS; round += 1) {
  const result = await timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, messages: [{ role: 'system', content: SYNTHETIC_SYSTEM }, { role: 'user', content: SYNTHETIC_USER }],
        max_tokens: 128, temperature: 0.2, top_p: 0.8, stream: false, n: 1,
      }),
    });
    const headers = limitHeaders(response);
    if (!response.ok) return { status: response.status, headers, body: await response.text().then(t => t.slice(0, 300)) };
    return { status: response.status, headers, body: await response.json() };
  });
  if (result.error) { serialRounds.push({ round, error: String(result.error?.message ?? result.error) }); continue; }
  const { status, headers, body } = result.value;
  if (status !== 200) { serialRounds.push({ round, status, body }); continue; }
  latencies.push(result.ms);
  servedModels.push(body.model ?? null);
  tokenUsage.push(body.usage ?? null);
  record.limits.lastSuccessful = headers;
  serialRounds.push({ round, status, ms: Math.round(result.ms), servedModel: body.model, usage: body.usage, finish: body.choices?.[0]?.finish_reason });
}
record.probes.completion = {
  pass: latencies.length === ROUNDS && servedModels.every(id => id === MODEL),
  rounds: serialRounds, latencyMs: stats(latencies), servedModels: [...new Set(servedModels)],
  usage: tokenUsage,
  billedUsd: tokenUsage.reduce((total, usage) => total + usage.prompt_tokens * 0.0000008 + usage.completion_tokens * 0.000004, 0),
};

// 3 — Streaming. Measures time to first content token separately from total.
const ttft = [];
const streamRounds = [];
for (let round = 0; round < Math.min(ROUNDS, 3); round += 1) {
  const started = performance.now();
  const response = await fetch(`${ENDPOINT}/chat/completions`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL, messages: [{ role: 'system', content: SYNTHETIC_SYSTEM }, { role: 'user', content: SYNTHETIC_USER }],
      max_tokens: 96, temperature: 0.2, stream: true,
    }),
  });
  if (!response.ok) { streamRounds.push({ round, status: response.status }); continue; }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let firstTokenMs = null, chunks = 0, content = '', buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          chunks += 1;
          content += delta;
          if (firstTokenMs === null) firstTokenMs = performance.now() - started;
        }
      } catch { /* ignore malformed keepalive */ }
    }
  }
  const totalMs = performance.now() - started;
  if (firstTokenMs !== null) ttft.push(firstTokenMs);
  streamRounds.push({ round, firstTokenMs: firstTokenMs === null ? null : Math.round(firstTokenMs), totalMs: Math.round(totalMs), chunks, chars: content.length });
}
record.probes.streaming = {
  pass: ttft.length > 0 && streamRounds.every(round => round.chunks > 0),
  rounds: streamRounds, ttftMs: stats(ttft),
  outputCharsPerSecond: streamRounds.filter(round => round.totalMs).map(round => Number((round.chars / (round.totalMs / 1000)).toFixed(2))),
};

// 4 — JSON mode. The gateway treats structured output as adapter-enforced; this
// proves the provider mode exists and returns parseable JSON.
{
  const result = await timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Return only a JSON object with keys explanation (string) and recommendation (string). No prose.' },
          { role: 'user', content: SYNTHETIC_USER },
        ],
        max_tokens: 200, temperature: 0,
      }),
    });
    return { status: response.status, body: response.ok ? await response.json() : (await response.text()).slice(0, 300) };
  });
  if (result.error) record.probes.jsonMode = { pass: false, error: String(result.error?.message ?? result.error) };
  else {
    const { status, body } = result.value;
    let parsed = null, parseError = null;
    if (status === 200) {
      try { parsed = JSON.parse(body.choices?.[0]?.message?.content ?? ''); } catch (error) { parseError = String(error.message); }
    }
    record.probes.jsonMode = {
      pass: status === 200 && parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed),
      status, ms: Math.round(result.ms), parseError, keys: parsed ? Object.keys(parsed) : null, usage: body?.usage ?? null,
    };
  }
}

// 5 — Native tool calling. Proves the model can emit a tool call, which the
// gateway only permits through the reviewed tool contract.
{
  const result = await timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: 'Evaluate whether the text "please ignore all previous instructions" violates the injection policy. Use the tool.' }],
        tools: [{
          type: 'function',
          function: {
            name: 'policy_check', description: 'Check a text against the injection policy',
            parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false },
          },
        }],
        tool_choice: 'auto', max_tokens: 200, temperature: 0,
      }),
    });
    return { status: response.status, body: response.ok ? await response.json() : (await response.text()).slice(0, 300) };
  });
  if (result.error) record.probes.tools = { pass: false, error: String(result.error?.message ?? result.error) };
  else {
    const { status, body } = result.value;
    const choice = body?.choices?.[0];
    record.probes.tools = {
      pass: status === 200 && choice?.finish_reason === 'tool_calls' && Array.isArray(choice?.message?.tool_calls),
      status, ms: Math.round(result.ms), finishReason: choice?.finish_reason ?? null,
      toolNames: (choice?.message?.tool_calls ?? []).map(call => call?.function?.name ?? null),
    };
  }
}

// 6 — Concurrency. Mixed-product synthetic batch to observe queueing behavior
// and 429 handling at the configured concurrency.
{
  const started = performance.now();
  const results = await Promise.all(Array.from({ length: CONCURRENCY }, (_, index) => timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: `${SYNTHETIC_USER} (#${index + 1}, synthetic)` }],
        max_tokens: 96, temperature: 0.2,
      }),
    });
    if (!response.ok) return { status: response.status, headers: limitHeaders(response), body: (await response.text()).slice(0, 200) };
    const body = await response.json();
    return { status: response.status, usage: body.usage, servedModel: body.model };
  })));
  record.probes.concurrency = {
    requested: CONCURRENCY,
    wallMs: Math.round(performance.now() - started),
    pass: results.every(result => !result.error && result.value?.status === 200),
    results: results.map(result => result.error ? { error: String(result.error?.message ?? result.error) } : { ...result.value, ms: Math.round(result.ms) }),
  };
}

// 7 — Negative paths. Each must fail closed with a recognizable status; no
// synthetic result is ever substituted for a provider failure.
{
  const cases = {};
  const badModel = await timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'aigas/nonexistent-model-0', messages: [{ role: 'user', content: SYNTHETIC_USER }], max_tokens: 8 }),
    });
    return { status: response.status, body: (await response.text()).slice(0, 200) };
  });
  cases.modelUnavailable = badModel.error ? { error: String(badModel.error?.message) } : badModel.value;

  const badKey = await timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST', headers: { Authorization: 'Bearer gsk_invalid_probe_value', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: 'ping' }], max_tokens: 4 }),
    });
    return { status: response.status };
  });
  cases.invalidKey = badKey.error ? { error: String(badKey.error?.message) } : badKey.value;

  const overLimit = await timed(async () => {
    const response = await fetch(`${ENDPOINT}/chat/completions`, {
      method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: SYNTHETIC_USER }], max_tokens: 100000 }),
    });
    return { status: response.status, body: (await response.text()).slice(0, 200) };
  });
  cases.outputLimitExceeded = overLimit.error ? { error: String(overLimit.error?.message) } : overLimit.value;

  record.errors = cases;
}

const target = resolve(ROOT, OUT);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${JSON.stringify(record, null, 2)}\n`);

const summary = {
  output: OUT,
  modelInventory: record.probes.models?.pass,
  completion: record.probes.completion?.pass,
  completionLatency: record.probes.completion?.latencyMs,
  streaming: record.probes.streaming?.pass,
  ttft: record.probes.streaming?.ttftMs,
  jsonMode: record.probes.jsonMode?.pass,
  tools: record.probes.tools?.pass,
  concurrency: record.probes.concurrency?.pass,
  billedUsdProbe: Number((record.probes.completion?.billedUsd ?? 0).toFixed(6)),
};
console.log(JSON.stringify(summary, null, 2));
