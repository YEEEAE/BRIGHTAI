import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { parseToolReply, validateToolMessages } from '../ai/tool-contract.mjs';
import { sign, validKey } from '../ai/inference-auth.mjs';
import { assertEgress, deploymentOrigins } from '../security/egress.mjs';
import { requireProviderProcessing } from '../governance/provider-gate.mjs';

// Provider identity and transport are server-owned. OLLAMA_API_KEY is never read:
// a made-up bearer name is not authentication. Loopback is allowed for local
// synthetic development only; production requires an explicitly enrolled model
// on an approved private endpoint. There is no silent Groq fallback.
const DEFAULT_ENDPOINT = 'http://127.0.0.1:11434/v1';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const STRUCTURED_INSTRUCTION = 'Return only one JSON object matching this JSON Schema. No prose, no code fences: ';

// Flat objects with two or more string fields use a line transport: the local
// model reliably escapes the final JSON quote of an Arabic value, so JSON is
// requested only where it is stable (single-field replies and nested shapes).
// The zod schema still validates every field, length and key exactly.
function stringFields(jsonSchema) {
  const properties = jsonSchema?.properties;
  if (jsonSchema?.type !== 'object' || !properties) return null;
  const fields = Object.entries(properties);
  if (fields.length < 2 || !fields.every(([, property]) => property?.type === 'string')) return null;
  return fields.map(([key]) => key);
}

function lineInstruction(fields) {
  return `Return these fields, one per line, as KEY: value. Keys in order: ${fields.join(', ')}. ` +
    'Do not use quotes, braces, JSON, or any extra text.';
}

function parseKeyedLines(reply, fields) {
  const known = new Set(fields.map(field => field.toLowerCase()));
  const values = new Map();
  let current = null;
  for (const rawLine of reply.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^([a-z][a-z0-9_-]*)\s*:\s*(.*)$/i.exec(line);
    if (match && known.has(match[1].toLowerCase())) {
      current = match[1].toLowerCase();
      values.set(current, match[2].trim());
    } else if (current) {
      values.set(current, `${values.get(current)} ${line}`.trim());
    }
  }
  const clean = value => value.replace(/^["'{]+|["'}]+$/g, '').trim();
  if (fields.some(field => !values.get(field.toLowerCase()))) {
    // The model sometimes omits the KEY prefixes but keeps one line per field.
    // Accept that only when the line count matches the field count exactly.
    const lines = reply.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length !== fields.length) return undefined;
    return Object.fromEntries(fields.map((field, index) => [field, clean(lines[index])]));
  }
  return Object.fromEntries(fields.map(field => [field, clean(values.get(field.toLowerCase()))]));
}

// A compact object hint avoids a small model echoing the full JSON Schema with
// double-escaped quotes. Shape and bounds are still enforced by zod below.
function structuredInstruction(jsonSchema) {
  const properties = jsonSchema?.properties;
  if (jsonSchema?.type !== 'object' || !properties || !Object.keys(properties).length) {
    return STRUCTURED_INSTRUCTION + JSON.stringify(jsonSchema);
  }
  const typeName = property => property?.type ??
    (Array.isArray(property?.anyOf) ? property.anyOf.map(item => item?.type).filter(Boolean).join('|') : 'value');
  if (!Object.values(properties).every(property => property?.type || Array.isArray(property?.anyOf))) {
    return STRUCTURED_INSTRUCTION + JSON.stringify(jsonSchema);
  }
  const fields = Object.entries(properties).map(([key, property]) => `${key} (${typeName(property)})`).join(', ');
  const allStrings = Object.values(properties).every(property => property?.type === 'string');
  return `Return valid JSON only. Use exactly the keys: ${fields}. ` +
    `${allStrings ? 'Each value is a plain string. ' : 'Match each field type exactly. '}` +
    'Do not backslash-escape any character, and return no other keys.';
}

let activeRequests = 0;
const circuit = { failures: 0, openUntil: 0 };

function invalidConfig() {
  return new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'إعداد Ollama غير صالح.');
}

function boundedInteger(name, fallback, min, max) {
  const raw = process.env[name] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'إعداد حدود Ollama غير صالح.');
  }
  return value;
}

function endpointConfig() {
  const raw = (process.env.OLLAMA_BASE_URL ?? DEFAULT_ENDPOINT).trim();
  let url;
  try { url = new URL(raw); } catch { throw invalidConfig(); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw invalidConfig();
  if (url.pathname.replace(/\/+$/, '') !== '/v1') throw invalidConfig();
  const loopback = LOOPBACK_HOSTS.has(url.hostname);
  if (process.env.NODE_ENV === 'production') {
    // Render loopback is the container itself, never the operator's Mac. A live
    // production provider needs an approved private route over TLS.
    if (url.protocol !== 'https:' || loopback || !deploymentOrigins().includes(url.origin) ||
        !validKey(process.env.AIGAS_INFERENCE_KEY) || !validKey(process.env.AIGAS_MODEL_DIGEST)) throw invalidConfig();
  } else if (url.protocol === 'http:' && !loopback) {
    throw invalidConfig();
  }
  // The single egress allowlist is authoritative: a deployment that publishes
  // AIGAS_EGRESS_ALLOW also bounds this private endpoint, and no request, tool or
  // model value can extend it. A refusal is a provider-configuration error here.
  try { assertEgress(url, 'ollama.chat', { allowLoopback: loopback }); } catch { throw invalidConfig(); }
  return { base: `${url.protocol}//${url.host}/v1`, transport: loopback ? 'loopback' : 'private' };
}

// Production stays closed until an owner enrollment and a private-connectivity
// approval are both present in configuration. Absence of either fails closed.
function enrollmentApproved() {
  if (process.env.NODE_ENV !== 'production') return true;
  return process.env.AIGAS_SC_OLLAMA_ENROLLMENT === 'approved' &&
    process.env.AIGAS_SC_OLLAMA_CONNECTIVITY === 'approved-private';
}

function loadLimits() {
  return {
    timeoutMs: boundedInteger('OLLAMA_TIMEOUT_MS', 90000, 1000, 90000),
    concurrency: boundedInteger('OLLAMA_MAX_CONCURRENCY', 1, 1, 4),
    inputTokens: boundedInteger('OLLAMA_MAX_INPUT_TOKENS', 3584, 512, 3584),
    outputTokens: boundedInteger('OLLAMA_MAX_OUTPUT_TOKENS', 512, 1, 512),
    circuitFailures: boundedInteger('OLLAMA_CIRCUIT_FAILURES', 5, 1, 50),
    circuitCooldownMs: boundedInteger('OLLAMA_CIRCUIT_COOLDOWN_MS', 60000, 1000, 600000),
  };
}

export const localModel = Object.freeze({
  id: 'qwen3.5:4b', providerModel: 'qwen3.5:4b', label: 'Qwen 3.5 4B · Ollama',
  provider: 'ollama', region: 'local', timeoutMs: 90000, maxRequestTokens: 4096,
  maxOutputTokens: 512, inputOverheadTokens: 256, maxInputBytes: 3328,
  approval: Object.freeze({ secureChatToolEvidence: 'local-synthetic-only' }),
});

export function localEnabled() {
  if (process.env.AIGAS_SC_PROVIDER !== 'ollama' || process.env.OLLAMA_MODEL !== localModel.id) return false;
  try { endpointConfig(); } catch { return false; }
  return enrollmentApproved();
}

export function requireLocalReadiness(model) {
  if (!localEnabled() || model !== localModel) {
    throw new KernelError(503, 'NO_APPROVED_MODEL', 'إعداد النموذج المحلي غير متاح.');
  }
  const settings = { ...loadLimits(), ...endpointConfig() };
  if (Date.now() < circuit.openUntil) {
    throw new KernelError(503, 'PROVIDER_CIRCUIT_OPEN', 'أوقف قاطع الدائرة النموذج المحلي مؤقتًا بعد أعطال متكررة.');
  }
  return settings;
}

function recordFailure(settings) {
  circuit.failures += 1;
  if (circuit.failures >= settings.circuitFailures) {
    circuit.openUntil = Date.now() + settings.circuitCooldownMs;
    circuit.failures = 0;
  }
}

function recordSuccess() {
  circuit.failures = 0;
  circuit.openUntil = 0;
}

function isProviderFailure(error) {
  return error instanceof KernelError &&
    ['PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT', 'INVALID_PROVIDER_REPLY'].includes(error.code);
}

async function withSlot(model, signal, fn) {
  const settings = requireLocalReadiness(model);
  signal.throwIfAborted();
  if (activeRequests >= settings.concurrency) {
    throw new KernelError(429, 'PROVIDER_BUSY', 'بلغ Ollama حد الطلبات المتزامنة.');
  }
  activeRequests++;
  try {
    const result = await fn(settings);
    recordSuccess();
    return result;
  } catch (error) {
    if (isProviderFailure(error)) recordFailure(settings);
    throw error;
  } finally {
    activeRequests--;
  }
}

const invalidReply = () => new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر قبول استجابة Ollama.');

async function postChat(settings, payload, signal) {
  const timeout = AbortSignal.timeout(settings.timeoutMs);
  try {
    // The allowlist decision runs on the final URL, after configuration, so a
    // mutated setting cannot reach an unapproved host. Redirects stay errors.
    const endpoint = assertEgress(settings.base + '/chat/completions', 'ollama.chat', { allowLoopback: settings.transport === 'loopback' });
    const remote = settings.transport === 'private';
    const digest = process.env.AIGAS_MODEL_DIGEST;
    if (remote && (!deploymentOrigins().includes(endpoint.origin) || !enrollmentApproved() ||
        process.env.NODE_ENV !== 'production')) throw invalidConfig();
    const auth = remote ? sign(payload, process.env.AIGAS_INFERENCE_KEY, digest) : {};
    const response = await fetch(endpoint.href, { method: 'POST', redirect: 'error',
      signal: AbortSignal.any([signal, timeout]), headers: { 'Content-Type': 'application/json', ...auth }, body: payload });
    if (remote && response.ok && (response.headers.get('x-aigas-model') !== digest ||
        response.headers.get('x-aigas-id') !== auth['x-aigas-id'])) {
      await response.body?.cancel();
      throw invalidReply();
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new KernelError(502, 'PROVIDER_UNAVAILABLE', 'تعذر تشغيل النموذج المحلي.');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 131072) throw invalidReply();
      chunks.push(chunk);
    }
    try {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (remote) {
        if (parsed.model !== localModel.id) throw invalidReply();
        parsed.gateway = { modelDigest: digest, gatewayRequestId: auth['x-aigas-id'] };
      }
      return parsed;
    } catch {
      throw invalidReply();
    }
  } catch (error) {
    signal.throwIfAborted();
    if (timeout.aborted) throw new KernelError(504, 'PROVIDER_TIMEOUT', 'انتهت مهلة النموذج المحلي.');
    if (error instanceof KernelError) throw error;
    throw new KernelError(502, 'PROVIDER_UNAVAILABLE', 'تعذر الاتصال بالنموذج المحلي.');
  }
}

function readUsage(body, model, limits) {
  const u = body?.usage;
  if (!u || !['prompt_tokens', 'completion_tokens', 'total_tokens'].every(k => Number.isSafeInteger(u[k]) && u[k] >= 0) ||
      u.total_tokens !== u.prompt_tokens + u.completion_tokens || u.total_tokens > model.maxRequestTokens ||
      u.prompt_tokens > limits.inputTokens || u.completion_tokens > limits.outputTokens) throw invalidReply();
  return { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens, totalTokens: u.total_tokens };
}

// Receipt names the model that actually served the request. It carries no prompt,
// reply text or credential material.
function buildReceipt(model, settings, body, usage, extras, startedAt) {
  const served = typeof body?.model === 'string' && body.model.trim() ? body.model : null;
  return Object.freeze({
    provider: 'ollama', protocol: 'CHAT_COMPLETIONS_V1', requestedModel: model.id, servedModel: served,
    transport: settings.transport, auth: settings.transport === 'private' ? 'hmac-sha256' : 'none',
    ...(settings.transport === 'private' ? body.gateway : {}), latencyMs: Math.max(0, Date.now() - startedAt),
    inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, totalTokens: usage.totalTokens,
    ...extras, receivedAt: new Date().toISOString(),
  });
}

function inputLimitBytes(model, limits) {
  return Math.min(model.maxInputBytes, limits.inputTokens - model.inputOverheadTokens);
}

export async function localCompletion(model, messages, signal, prepared, policy, processingGuard) {
  requireProviderProcessing({ guard: processingGuard });
  return withSlot(model, signal, settings =>
    requestCompletion(model, messages, signal, prepared, policy, settings));
}

async function requestCompletion(model, messages, signal, prepared, policy, settings) {
  if (prepared) {
    validateToolMessages(messages, prepared.byName);
    if (await policy.pre(messages) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة الطلب.');
  }
  const request = {
    model: model.id,
    messages,
    tools: prepared?.wire,
    stream: false,
    max_tokens: settings.outputTokens,
    // Keep the small text-response budget available for visible completion tokens.
    reasoning_effort: prepared ? undefined : 'none',
  };
  const payload = JSON.stringify(request);
  if (Buffer.byteLength(payload) > inputLimitBytes(model, settings)) {
    throw new KernelError(413, 'CONTEXT_LIMIT', 'تجاوز الطلب حد النموذج المحلي.');
  }
  const startedAt = Date.now();
  const body = await postChat(settings, payload, signal);
  const choice = body?.choices?.[0];
  if (!Array.isArray(body?.choices) || body.choices.length !== 1 || choice?.message?.role !== 'assistant') throw invalidReply();
  const usage = readUsage(body, model, settings);
  let result;
  if (prepared && choice.finish_reason === 'tool_calls') {
    // Ollama includes the positional index even in a non-streaming response.
    if (Array.isArray(choice.message.tool_calls)) {
      choice.message.tool_calls.forEach((call, position) => {
        if (call?.index === position) delete call.index;
      });
    }
    const calls = parseToolReply(body, prepared.byName);
    result = { type: 'tool_calls', calls, usage,
      receipt: buildReceipt(model, settings, body, usage, { toolCalls: calls.length, structured: false }, startedAt) };
  } else {
    const reply = choice.message.content;
    if (choice.finish_reason !== 'stop' || choice.message.tool_calls || choice.message.function_call ||
        typeof reply !== 'string' || !reply.trim() || reply.length > 16000) throw invalidReply();
    result = { type: 'text', reply, usage,
      receipt: buildReceipt(model, settings, body, usage, { toolCalls: 0, structured: false }, startedAt) };
  }
  if (prepared && await policy.post(result.calls ?? result.reply) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة النتيجة.');
  signal.throwIfAborted();
  return result;
}

// Structured output is enforced by the adapter, not by the provider: this build
// of Ollama reports `structured output is unavailable` for both response_format
// modes. The adapter asks for one JSON object, then strictly validates it.
export async function localStructured(model, messages, signal, schema, policy, processingGuard) {
  requireProviderProcessing({ guard: processingGuard });
  return withSlot(model, signal, settings =>
    requestStructured(model, messages, signal, schema, policy, settings));
}

// Trial requests remain subject to the same processing gate as other calls.
export async function localTrialStructured(model, messages, signal, schema) {
  requireProviderProcessing();
  return withSlot(model, signal, settings =>
    requestStructured(model, messages, signal, schema, undefined, settings));
}

async function requestStructured(model, messages, signal, schema, policy, settings) {
  const rejected = () => new KernelError(422, 'INVALID_STRUCTURED_REQUEST', 'عقد المخرجات المنظمة غير صالح.');
  if (!schema?.safeParse || !Array.isArray(messages) || !messages.length || messages.length > 32) throw rejected();
  let jsonSchema;
  try {
    jsonSchema = z.toJSONSchema(schema, { target: 'draft-7', unrepresentable: 'throw' });
  } catch { throw rejected(); }
  delete jsonSchema.$schema;
  if (jsonSchema?.type !== 'object') throw rejected();
  // Previous chat replies are stored as plain text for the UI, while the model
  // must continue returning the same structured reply contract on every turn.
  const chatReplySchema = Object.keys(jsonSchema.properties ?? {}).length === 1 &&
    jsonSchema.properties?.reply?.type === 'string';
  const history = chatReplySchema ? messages.map(message => message.role === 'assistant'
    ? { ...message, content: JSON.stringify({ reply: message.content }) } : message) : messages;
  const lineFields = stringFields(jsonSchema);
  const wire = [{ role: 'system', content: lineFields ? lineInstruction(lineFields) : structuredInstruction(jsonSchema) }, ...history];
  if (wire.some(m => !m || !['system', 'user', 'assistant'].includes(m.role) || typeof m.content !== 'string')) throw rejected();
  if (policy) {
    if (await policy.pre(wire) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة الطلب.');
  }
  const request = {
    model: model.id, messages: wire, stream: false, max_tokens: settings.outputTokens, reasoning_effort: 'none',
    // Small local models occasionally answer with a bare JSON string instead of
    // the requested object at the default sampling temperature. Greedy decoding
    // makes the structured contract reproducible without weakening validation.
    temperature: 0,
    // Ollama's native json mode; the OpenAI-compatible json_object mode is
    // unavailable in this build (501), and the adapter still validates strictly.
    ...(lineFields ? {} : { format: 'json' }),
    ...(process.env.AIGAS_SC_OLLAMA_STRUCTURED === 'json_schema'
      ? { response_format: { type: 'json_schema', json_schema: { name: 'response', strict: true, schema: jsonSchema } } }
      : {}),
  };
  const payload = JSON.stringify(request);
  if (Buffer.byteLength(payload) > inputLimitBytes(model, settings)) {
    throw new KernelError(413, 'CONTEXT_LIMIT', 'تجاوز الطلب حد النموذج المحلي.');
  }
  const startedAt = Date.now();
  // One corrective retry is enough for the observed bare-string/fence drift and
  // stays inside the already-approved payload. The schema is still authoritative.
  let lastUsage = null;
  let attempts = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    attempts += 1;
    const current = await postChat(settings, payload, signal);
    const choice = current?.choices?.[0], reply = choice?.message?.content;
    if (current?.choices?.length !== 1 || choice?.message?.role !== 'assistant' || choice.finish_reason !== 'stop' ||
        choice.message.tool_calls || choice.message.function_call || typeof reply !== 'string' ||
        !reply.trim() || reply.length > 16000) {
      if (attempt === 0) continue;
      throw invalidReply();
    }
    const usage = readUsage(current, model, settings);
    lastUsage = lastUsage
      ? { inputTokens: lastUsage.inputTokens + usage.inputTokens, outputTokens: lastUsage.outputTokens + usage.outputTokens,
        totalTokens: lastUsage.totalTokens + usage.totalTokens }
      : usage;
    const parsed = lineFields ? (parseStructuredReply(reply) ?? parseKeyedLines(reply, lineFields)) : parseStructuredReply(reply);
    const result = parsed === undefined ? { success: false } : schema.safeParse(parsed);
    if (!result.success) {
      if (attempt === 0) continue;
      throw new KernelError(422, 'INVALID_STRUCTURED_OUTPUT', 'لم يعد النموذج JSON مطابقًا.');
    }
    if (policy && await policy.post(result.data) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة النتيجة.');
    signal.throwIfAborted();
    return { type: 'structured', value: result.data, usage: lastUsage, attempts,
      receipt: buildReceipt(model, settings, current, lastUsage, { toolCalls: 0, structured: true, attempts }, startedAt) };
  }
  throw new KernelError(422, 'INVALID_STRUCTURED_OUTPUT', 'لم يعد النموذج JSON مطابقًا.');
}

// Local models can wrap the object in a single fenced block or add prose around
// it. Accept only a complete JSON object from those forms; never repair fields.
function parseStructuredReply(reply) {
  const text = reply.trim();
  const candidates = [text];
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced) candidates.push(fenced[1].trim());
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const candidate of candidates) {
    try { return JSON.parse(candidate); } catch { /* try next shape */ }
  }
  return undefined;
}
