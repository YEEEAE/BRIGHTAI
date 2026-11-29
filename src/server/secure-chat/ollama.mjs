import { KernelError } from '../kernel/core.mjs';
import { parseToolReply, validateToolMessages } from '../ai/tool-contract.mjs';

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

export async function localCompletion(model, messages, signal, prepared, policy) {
  const invalid = () => new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر قبول استجابة Ollama.');
  if (!localEnabled() || model !== localModel) throw new KernelError(503, 'NO_APPROVED_MODEL', 'إعداد النموذج المحلي غير متاح.');
  if (prepared) {
    validateToolMessages(messages, prepared.byName);
    if (await policy.pre(messages) !== true) throw new KernelError(403, 'POLICY_DENIED', 'حجبت السياسة الطلب.');
  }
  const request = { model: model.id, messages, tools: prepared?.wire, stream: false, max_tokens: model.maxOutputTokens };
  if (Buffer.byteLength(JSON.stringify(request)) > model.maxInputBytes) throw new KernelError(413, 'CONTEXT_LIMIT', 'تجاوز الطلب حد النموذج المحلي.');
  const response = await fetch(endpoint + '/chat/completions', { method: 'POST', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(model.timeoutMs)]),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
  if (!response.ok) { await response.body?.cancel(); throw invalid(); }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 131072) throw invalid();
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const choice = body.choices?.[0], u = body.usage;
  if (body.choices?.length !== 1 || choice.message?.role !== 'assistant' || !u ||
      ![u.prompt_tokens,u.completion_tokens,u.total_tokens].every(n => Number.isSafeInteger(n) && n >= 0) ||
      u.total_tokens !== u.prompt_tokens + u.completion_tokens || u.total_tokens > model.maxRequestTokens ||
      u.completion_tokens > model.maxOutputTokens) throw invalid();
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
