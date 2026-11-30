import { KernelError } from '../kernel/core.mjs';
import { parseToolReply, validateToolMessages } from '../ai/tool-contract.mjs';

let activeRequests = 0;

function boundedInteger(name, fallback, min, max) {
  const raw = process.env[name] ?? String(fallback);
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'إعداد حدود Ollama غير صالح.');
  }
  return value;
}

function loadLimits() {
  return {
    timeoutMs: boundedInteger('OLLAMA_TIMEOUT_MS', 90000, 1000, 90000),
    concurrency: boundedInteger('OLLAMA_MAX_CONCURRENCY', 1, 1, 4),
    inputTokens: boundedInteger('OLLAMA_MAX_INPUT_TOKENS', 3584, 512, 3584),
    outputTokens: boundedInteger('OLLAMA_MAX_OUTPUT_TOKENS', 512, 1, 512),
  };
}

const endpoint = 'http://127.0.0.1:11434/v1';
export const localModel = Object.freeze({
  id: 'qwen3.5:4b', providerModel: 'qwen3.5:4b', label: 'Qwen 3.5 4B · Ollama',
  provider: 'ollama', region: 'local', timeoutMs: 90000, maxRequestTokens: 4096,
  maxOutputTokens: 512, inputOverheadTokens: 256, maxInputBytes: 3328,
  approval: Object.freeze({ secureChatToolEvidence: 'local-synthetic-only' }),
});

export function localEnabled() {
  return process.env.NODE_ENV !== 'production' && process.env.AIGAS_SC_PROVIDER === 'ollama' &&
    process.env.OLLAMA_MODEL === localModel.id && process.env.OLLAMA_BASE_URL === endpoint;
}

export function requireLocalReadiness(model) {
  if (!localEnabled() || model !== localModel) throw new KernelError(503, 'NO_APPROVED_MODEL', 'إعداد النموذج المحلي غير متاح.');
  return loadLimits();
}

export async function localCompletion(model, messages, signal, prepared, policy) {
  const limits = requireLocalReadiness(model);
  signal.throwIfAborted();
  if (activeRequests >= limits.concurrency) {
    throw new KernelError(429, 'PROVIDER_BUSY', 'بلغ Ollama حد الطلبات المتزامنة.');
  }
  activeRequests++;
  try {
    return await requestCompletion(model, messages, signal, prepared, policy, limits);
  } finally {
    activeRequests--;
  }
}

async function requestCompletion(model, messages, signal, prepared, policy, limits) {
  const invalid = () => new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر قبول استجابة Ollama.');
  if (prepared) {
    validateToolMessages(messages, prepared.byName);
    if (await policy.pre(messages) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة الطلب.');
  }
  const request = {
    model: model.id,
    messages,
    tools: prepared?.wire,
    stream: false,
    max_tokens: limits.outputTokens,
    // Keep the small text-response budget available for visible completion tokens.
    reasoning_effort: prepared ? undefined : 'none',
  };
  const payload = JSON.stringify(request);
  const inputBytes = Math.min(model.maxInputBytes, limits.inputTokens - model.inputOverheadTokens);
  if (Buffer.byteLength(payload) > inputBytes) throw new KernelError(413, 'CONTEXT_LIMIT', 'تجاوز الطلب حد النموذج المحلي.');
  const timeout = AbortSignal.timeout(limits.timeoutMs);
  let body;
  try {
    const response = await fetch(endpoint + '/chat/completions', { method: 'POST', redirect: 'error',
      signal: AbortSignal.any([signal, timeout]), headers: { 'Content-Type': 'application/json' }, body: payload });
    if (!response.ok) {
      await response.body?.cancel();
      throw new KernelError(502, 'PROVIDER_UNAVAILABLE', 'تعذر تشغيل النموذج المحلي.');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 131072) throw invalid();
      chunks.push(chunk);
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw invalid();
    }
  } catch (error) {
    signal.throwIfAborted();
    if (timeout.aborted) throw new KernelError(504, 'PROVIDER_TIMEOUT', 'انتهت مهلة النموذج المحلي.');
    if (error instanceof KernelError) throw error;
    throw new KernelError(502, 'PROVIDER_UNAVAILABLE', 'تعذر الاتصال بالنموذج المحلي.');
  }
  const choice = body?.choices?.[0], u = body?.usage;
  if (!Array.isArray(body?.choices) || body.choices.length !== 1 || choice?.message?.role !== 'assistant' || !u ||
      ![u.prompt_tokens,u.completion_tokens,u.total_tokens].every(n => Number.isSafeInteger(n) && n >= 0) ||
      u.total_tokens !== u.prompt_tokens + u.completion_tokens || u.total_tokens > model.maxRequestTokens ||
      u.prompt_tokens > limits.inputTokens || u.completion_tokens > limits.outputTokens) throw invalid();
  const usage = { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens, totalTokens: u.total_tokens };
  let result;
  if (prepared && choice.finish_reason === 'tool_calls') {
    // Ollama includes the positional index even in a non-streaming response.
    if (Array.isArray(choice.message.tool_calls)) {
      choice.message.tool_calls.forEach((call, position) => {
        if (call?.index === position) delete call.index;
      });
    }
    result = { type: 'tool_calls', calls: parseToolReply(body, prepared.byName), usage };
  } else {
    const reply = choice.message.content;
    if (choice.finish_reason !== 'stop' || choice.message.tool_calls || choice.message.function_call ||
        typeof reply !== 'string' || !reply.trim() || reply.length > 16000) throw invalid();
    result = { type: 'text', reply, usage };
  }
  if (prepared && await policy.post(result.calls ?? result.reply) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة النتيجة.');
  signal.throwIfAborted();
  return result;
}
