import { localCompletion, localEnabled, localModel, localStructured, requireLocalReadiness } from './ollama.mjs';
import { KernelError } from '../kernel/core.mjs';
import { groqRequest, requireGroqReadiness } from '../ai/groq-gateway.mjs';
import { modelApprovalState } from './models.mjs';
import { configuredGroqModelId } from '../ai/provider-config.mjs';
import { prepareTools, parseToolReply } from '../ai/tool-contract.mjs';

/**
 * @typedef {{role: 'user'|'assistant', content: string}} ChatMessage
 * @typedef {{ reply: string, usage: {inputTokens: number, outputTokens: number, totalTokens: number} }} Completion
 * @typedef {object} ProviderAdapter
 * @property {(model: object) => void} requireReady Local readiness check. Throws on failure. No network.
 * @property {(model: object, messages: readonly ChatMessage[], signal: AbortSignal) => Promise<Completion>} complete
 * Performs at most one non-streaming upstream submission. Returns untrusted text.
 * The caller owns tenant authorization, policy, redaction, cancellation and disclosure.
 */

const invalidReply = () => new KernelError(502, 'INVALID_PROVIDER_REPLY', 'تعذر قبول صيغة رد النموذج.');

// Accept only a complete JSON object. A fenced block or surrounding prose is
// tolerated because providers drift, but fields are never repaired: the caller's
// schema remains authoritative.
function parseJsonObject(reply) {
  const text = reply.trim();
  const candidates = [text];
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced) candidates.push(fenced[1].trim());
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(text.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* try next shape */ }
  }
  return undefined;
}

// Adapter boundary validation. The gateway already checks these numbers for the
// live provider; re-checking here keeps every adapter result on one shape and
// prevents a malformed upstream body from reaching quota settlement.
function readUsage(raw, model) {
  if (!raw || !['prompt_tokens', 'completion_tokens', 'total_tokens'].every(key => Number.isSafeInteger(raw[key]) && raw[key] >= 0) ||
      raw.total_tokens !== raw.prompt_tokens + raw.completion_tokens ||
      raw.prompt_tokens > model.maxRequestTokens - model.maxOutputTokens ||
      raw.completion_tokens > model.maxOutputTokens) {
    throw new KernelError(502, 'INVALID_PROVIDER_USAGE', 'تعذر قبول استهلاك المزود المعلن.');
  }
  return Object.freeze({ inputTokens: raw.prompt_tokens, outputTokens: raw.completion_tokens, totalTokens: raw.total_tokens });
}

function servedModel(model, body) {
  return typeof body?.model === 'string' && body.model === model.providerModel ? body.model : null;
}

function providerReceipt(model, body) {
  const served = servedModel(model, body);
  // A reply that does not attest the configured model is never accepted: this
  // closes provider-side substitution as well as malformed upstream bodies.
  if (!served) throw invalidReply();
  return Object.freeze({
    provider: model.provider, protocol: 'CHAT_COMPLETIONS_V1', requestedModel: model.id, servedModel: served,
  });
}

/** @type {ProviderAdapter} */
const groqAdapter = Object.freeze({
  requireReady: requireGroqReadiness,
  configured: model => configuredGroqModelId(process.env) === model.providerModel,
  async complete(model, messages, signal, processingGuard) {
    const body = await groqRequest({ model, messages, signal, retryRateLimit: false, processingGuard });
    const choice = body?.choices?.[0];
    if (body?.choices?.length !== 1 || choice?.finish_reason !== 'stop' || choice.message?.role !== 'assistant' ||
        choice.message.tool_calls || choice.message.function_call || typeof choice.message.content !== 'string' ||
        !choice.message.content.trim() || Array.from(choice.message.content).length > 16000) {
      throw invalidReply();
    }
    return { type: 'text', reply: choice.message.content, usage: readUsage(body.usage, model), receipt: providerReceipt(model, body) };
  },
  async completeWithTools(model, messages, signal, tools, toolPolicy, prepared) {
    const body = await groqRequest({ model, messages, signal, tools, toolPolicy, retryRateLimit: false });
    const choice = body?.choices?.[0];
    if (body?.choices?.length !== 1 || choice?.message?.role !== 'assistant') throw invalidReply();
    const usage = readUsage(body.usage, model);
    const receipt = providerReceipt(model, body);
    if (choice.finish_reason === 'tool_calls') return { type: 'tool_calls', calls: parseToolReply(body, prepared.byName), usage, receipt };
    const reply = choice.message.content;
    if (choice.finish_reason !== 'stop' || choice.message.tool_calls || choice.message.function_call ||
        typeof reply !== 'string' || !reply.trim() || Array.from(reply).length > 16000) throw invalidReply();
    return { type: 'text', reply, usage, receipt };
  },
  // Groq exposes json_mode, not a JSON Schema contract. The adapter asks for one
  // JSON object and returns the parsed value; the caller still validates it
  // against the server-owned schema and decides whether to retry.
  async completeStructured(model, messages, signal, schema, policy, processingGuard, accounting) {
    const body = await groqRequest({ model, messages, signal, structured: true, retryRateLimit: false, processingGuard, accounting });
    const choice = body?.choices?.[0];
    if (body?.choices?.length !== 1 || choice?.finish_reason !== 'stop' || choice.message?.role !== 'assistant' ||
        choice.message.tool_calls || choice.message.function_call || typeof choice.message.content !== 'string' ||
        !choice.message.content.trim()) throw invalidReply();
    const value = parseJsonObject(choice.message.content);
    if (value === undefined) throw new KernelError(422, 'INVALID_STRUCTURED_OUTPUT', 'لم يعد النموذج كائن JSON صالحًا.');
    return { type: 'structured', value, usage: readUsage(body.usage, model), receipt: providerReceipt(model, body) };
  },
});
const adapters = new Map([['groq', groqAdapter]]);

// Data mode is a property of the enrolled model, never of the request body.
// The local loopback adapter is synthetic-only; any other provider is treated as
// a live approved model and must carry owner enrollment to become eligible.
export function providerMode(model) {
  return model === localModel ? 'SYNTHETIC_LOCAL' : 'LIVE_APPROVED';
}

export function providerConfiguration(model) {
  // R12.7: Ollama is dormant — only its isolated transport tests reach it by
  // passing localModel directly; no product resolver returns it.
  if (model === localModel && localEnabled() && modelApprovalState(model) === 'APPROVED') {
    requireLocalReadiness(model);
    return { complete: localCompletion, completeStructured: localStructured };
  }
  const state = modelApprovalState(model);
  const adapter = adapters.get(model?.provider);
  if (state !== 'APPROVED' || !adapter || !adapter.configured(model)) {
    throw new KernelError(503, 'NO_APPROVED_MODEL', 'لا يوجد نموذج معتمد ومهيأ لهذا الطلب؛ لم يُرسل المحتوى.', state === 'EXPIRED' ? 'expired' : 'not configured');
  }
  adapter.requireReady(model);
  return adapter;
}

export function providerState(model) {
  try { providerConfiguration(model); return 'READY'; }
  catch (error) {
    if (error?.dependencyStatus === 'expired') return 'EXPIRED';
    if (error?.code === 'NO_APPROVED_MODEL') return 'NOT_APPROVED';
    if (['PROVIDER_NOT_CONFIGURED', 'GROQ_CONFIG_INVALID', 'BUDGET_STORE_UNAVAILABLE'].includes(error?.code)) return 'PROVIDER_NOT_CONFIGURED';
    // An open circuit is temporary, so it reports unavailable and never expands
    // into a different provider.
    return 'PROVIDER_UNAVAILABLE';
  }
}

export function providerReady(model) {
  return providerState(model) === 'READY';
}

export async function complete(model, messages, signal, processingGuard) {
  signal.throwIfAborted();
  if (model === localModel) return localCompletion(model, messages, signal, undefined, undefined, processingGuard);
  return providerConfiguration(model).complete(model, messages, signal, processingGuard);
}

// Structured output is adapter-enforced: the local provider parses and repairs
// nothing, and the enrolled Groq model is asked for one JSON object in json_mode.
// The server-owned schema still validates the value, so neither provider can
// widen the contract.
export async function completeStructured(model, messages, signal, schema, policy, processingGuard, accounting) {
  signal.throwIfAborted();
  const adapter = providerConfiguration(model);
  if (!adapter.completeStructured) {
    throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'المخرجات المنظمة غير مهيأة لهذا المزود.');
  }
  return adapter.completeStructured(model, messages, signal, schema, policy, processingGuard, accounting);
}

// Internal only: tools, schemas and policy callbacks must be supplied by trusted
// server code. This returns proposals; execution remains the agent executor's job.
export async function completeWithTools(model, messages, signal, tools, toolPolicy, processingGuard) {
  signal.throwIfAborted();
  const adapter = providerConfiguration(model);
  const prepared = prepareTools(tools);
  if (model === localModel) return localCompletion(model, messages, signal, prepared, toolPolicy, processingGuard);
  if (!adapter.completeWithTools) throw new KernelError(503, 'PROVIDER_NOT_CONFIGURED', 'الأدوات غير مهيأة لهذا المزود.');
  return adapter.completeWithTools(model, messages, signal, tools, toolPolicy, prepared);
}
