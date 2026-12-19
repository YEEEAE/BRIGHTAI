import { randomUUID } from 'node:crypto';
import { transaction } from '../kernel/db.mjs';
import { readFileSync, writeFileSync, renameSync, openSync, closeSync, unlinkSync, fsyncSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { KernelError } from '../kernel/core.mjs';
import { resolveProviderSecret } from '../kernel/env.mjs';
import { GROQ_CHAT_ENDPOINT, approvedModelsFor, configuredGroqModelId } from './provider-config.mjs';
import { prepareTools, validateToolMessages, parseToolReply } from './tool-contract.mjs';
import { assertEgress } from '../security/egress.mjs';
import { requireProviderProcessing } from '../governance/provider-gate.mjs';

const failureMessages = {
  REQUEST_LIMIT_REACHED: 'تجاوز النص حد الإدخال للنموذج. اختصر النص قبل المحاولة.',
  BUDGET_CAP_REACHED: 'بلغت ميزانية الاستخدام حدّها. انتظر تجددها أو تواصل مع مسؤول المؤسسة.',
  GROQ_CONCURRENCY_LIMIT: 'وصل عدد الطلبات الجارية إلى الحد. حاول بعد انتهاء الطلبات الحالية.',
  GROQ_RATE_LIMIT: 'بلغ المزود حد الطلبات مؤقتًا. انتظر قليلًا قبل المحاولة.',
  PROVIDER_TIMEOUT: 'انتهت مهلة المزود قبل تأكيد الرد. قد يكون المزود عالج الطلب.',
  NO_APPROVED_MODEL: 'لا يوجد نموذج معتمد يطابق إعداد الخادم. لم يُرسل النص.',
  PROVIDER_NOT_CONFIGURED: 'المزود غير مهيأ على الخادم. لم يُرسل النص.',
  BUDGET_STORE_UNAVAILABLE: 'تعذر التحقق من ميزانية الاستخدام. تواصل مع مسؤول المؤسسة.',
  GROQ_CONFIG_INVALID: 'إعداد حدود المزود غير صالح. لم يُرسل النص.',
};
const failure = (code, status = 503) => new KernelError(status, code,
  failureMessages[code] ?? 'تعذر الحصول على رد من المزود. يمكنك متابعة العمل يدويًا.');
const positive = (value, fallback) => {
  const n = Number(value ?? fallback);
  if (!Number.isFinite(n) || n <= 0) throw failure('GROQ_CONFIG_INVALID');
  return n;
};

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const counters = ['active', 'failures', 'openUntil'];

function validBuckets(buckets, monthly) {
  if (!isRecord(buckets)) return false;
  const format = monthly ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
  return Object.entries(buckets).every(([key, amount]) => {
    if (!format.test(key) || !Number.isFinite(amount) || amount < 0) return false;
    const day = monthly ? `${key}-01` : key;
    const utc = Date.parse(`${day}T00:00:00.000Z`);
    return Number.isFinite(utc) && new Date(utc).toISOString().startsWith(`${day}T`);
  });
}

function validateBudgetState(state) {
  if (!isRecord(state) || Object.keys(state).length !== 2 + counters.length ||
      !validBuckets(state.days, false) || !validBuckets(state.months, true) ||
      !counters.every(key => Number.isSafeInteger(state[key]) && state[key] >= 0)) {
    throw failure('BUDGET_STORE_UNAVAILABLE');
  }
}

// One shared, persistent ledger per Groq account. Provision an existing file with
// {"days":{},"months":{},"active":0,"failures":0,"openUntil":0} on a durable
// shared filesystem. Never auto-create/reset: loss/corruption must close egress.
// Crashed requests retain reservations and slots until operator reconciliation.
function transact(path, update) {
  if (!path || !isAbsolute(path)) throw failure('BUDGET_STORE_UNAVAILABLE');
  let lock;
  try {
    lock = openSync(`${path}.lock`, 'wx', 0o600);
    const state = JSON.parse(readFileSync(path, 'utf8'));
    validateBudgetState(state);
    const result = update(state);
    validateBudgetState(state);
    const fd = openSync(`${path}.next`, 'w', 0o600);
    try { writeFileSync(fd, JSON.stringify(state)); fsyncSync(fd); } finally { closeSync(fd); }
    renameSync(`${path}.next`, path);
    return result;
  } catch (error) {
    if (error instanceof KernelError) throw error;
    throw failure('BUDGET_STORE_UNAVAILABLE');
  } finally {
    if (lock !== undefined) {
      try {
        closeSync(lock);
        unlinkSync(`${path}.lock`);
      } catch {
        throw failure('BUDGET_STORE_UNAVAILABLE');
      }
    }
  }
}

async function json(response) {
  const reader = response.body?.getReader();
  if (!reader) throw failure('INVALID_PROVIDER_REPLY', 502);
  let bytes = 0, text = '';
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 131072) throw failure('INVALID_PROVIDER_REPLY', 502);
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

function gatewaySettings(model) {
  const disabled = typeof process.env.AIGAS_GROQ_DISABLED === 'string'
    ? process.env.AIGAS_GROQ_DISABLED.trim().toLowerCase() : '';
  if (disabled === 'true') throw failure('PROVIDER_NOT_CONFIGURED');
  let key;
  try { key = resolveProviderSecret(model.apiKeyEnv); } catch { throw failure('PROVIDER_NOT_CONFIGURED'); }
  const store = process.env.AIGAS_GROQ_BUDGET_STORE;
  if (store && store !== 'postgres') throw failure('GROQ_CONFIG_INVALID');
  const path = store === 'postgres' ? null : process.env.AIGAS_GROQ_BUDGET_FILE;
  if (path === null && !process.env.DATABASE_URL) throw failure('BUDGET_STORE_UNAVAILABLE');
  const daily = positive(process.env.AIGAS_GROQ_DAILY_BUDGET_USD);
  const monthly = positive(process.env.AIGAS_GROQ_MONTHLY_BUDGET_USD);
  const concurrency = positive(process.env.AIGAS_GROQ_MAX_CONCURRENCY, 5);
  if (!Number.isSafeInteger(concurrency)) throw failure('GROQ_CONFIG_INVALID');
  const timeout = positive(process.env.AIGAS_GROQ_TIMEOUT_MS, 15000);
  if (!Number.isSafeInteger(timeout) || timeout > 120000) throw failure('GROQ_CONFIG_INVALID');
  return { key, path, daily, monthly, concurrency, timeout };
}

function requireCapacity(state, now, daily, monthly, concurrency, reserve) {
  if (state.openUntil > now) throw failure('GROQ_CIRCUIT_OPEN');
  if (state.active >= concurrency) throw failure('GROQ_CONCURRENCY_LIMIT');
  const day = new Date(now).toISOString().slice(0, 10), month = day.slice(0, 7);
  if ((state.days[day] ?? 0) + reserve > daily || (state.months[month] ?? 0) + reserve > monthly) throw failure('BUDGET_CAP_REACHED');
  return { day, month };
}

function maxCost(model) {
  return ((model.maxRequestTokens - model.maxOutputTokens) * model.inputUsdPerMillion +
    model.maxOutputTokens * model.outputUsdPerMillion) / 1e6;
}

const REASONING_EFFORTS = new Set(['low', 'medium', 'high']);

// Groq reasoning models (including the configured GPT-OSS model) reject
// reasoning_effort=none. The server selects a bounded operator-configured or
// low default effort and hides reasoning from the product-visible content.
function reasoningPayload(model) {
  const raw = typeof process.env.AIGAS_GROQ_REASONING_EFFORT === 'string'
    ? process.env.AIGAS_GROQ_REASONING_EFFORT.trim().toLowerCase() : '';
  if (raw && !REASONING_EFFORTS.has(raw)) throw failure('GROQ_CONFIG_INVALID');
  if (model.features?.reasoning !== true) return {};
  return { reasoning_effort: raw || 'low', reasoning_format: 'hidden' };
}

export function requireGroqReadiness(model, now = Date.now()) {
  const { path, daily, monthly, concurrency } = gatewaySettings(model);
  if (path === null) return; // Configuration only. DB capacity is acquired before egress.
  let state;
  try {
    if (!path || !isAbsolute(path)) throw failure('BUDGET_STORE_UNAVAILABLE');
    state = JSON.parse(readFileSync(path, 'utf8'));
    validateBudgetState(state);
  } catch { throw failure('BUDGET_STORE_UNAVAILABLE'); }
  requireCapacity(state, now, daily, monthly, concurrency, maxCost(model));
}

async function budgetQuery(sql, args) {
  try {
    return await transaction(async db => (await db.query(sql, args)).rows[0].result);
  } catch {
    throw failure('BUDGET_STORE_UNAVAILABLE');
  }
}

export function createGroqGateway({ registry = null, fetchImpl = (...args) => fetch(...args), now = Date.now, wait = sleep, processingGuard } = {}) {
  return async function request({ model, messages, signal, models = false, structured = false, retryRateLimit = true, tools, toolPolicy, accounting, processingGuard: requestGuard }) {
    // Processing consent is checked before model validation, budget reservation
    // or payload construction. A missing/denied envelope stops the call here.
    // A request-level guard is only ever supplied by transport tests; production
    // callers leave it undefined so the real envelope decision stays authoritative.
    requireProviderProcessing({ guard: requestGuard ?? processingGuard });
    // With no injected registry, the active registry is the runtime-validated
    // GROQ_MODEL descriptor. Object identity prevents an unreviewed clone from
    // supplying prices/bounds.
    const activeRegistry = registry ?? approvedModelsFor();
    if (!activeRegistry.includes(model) || !model.approval?.reference || model.approval.noTraining !== true ||
        !Number.isFinite(Date.parse(model.approval.expiresAt)) || Date.parse(model.approval.expiresAt) <= now() ||
        configuredGroqModelId(process.env) !== model.providerModel ||
        model.apiKeyEnv !== 'GROQ_API_KEY' || model.endpoint !== GROQ_CHAT_ENDPOINT ||
        !Number.isSafeInteger(model.maxRequestTokens) || !Number.isSafeInteger(model.maxOutputTokens) ||
        model.maxOutputTokens < 1 || model.maxRequestTokens <= model.maxOutputTokens ||
        !Number.isFinite(model.inputUsdPerMillion) || model.inputUsdPerMillion <= 0 ||
        !Number.isFinite(model.outputUsdPerMillion) || model.outputUsdPerMillion <= 0) throw failure('NO_APPROVED_MODEL');
    // JSON mode is a provider capability, not a caller preference: a model that
    // does not advertise it can never be asked for a JSON object, and structured
    // output is never combined with a tool loop.
    if (structured && (model.features?.jsonMode !== true || models || tools !== undefined)) throw failure('PROVIDER_NOT_CONFIGURED');

    const { key, path, daily, monthly, concurrency, timeout } = gatewaySettings(model);
    const reasoning = reasoningPayload(model);
    let prepared;
    if (tools !== undefined) {
      if (models || !toolPolicy || typeof toolPolicy.pre !== 'function' || typeof toolPolicy.post !== 'function') throw failure('POLICY_UNAVAILABLE');
      prepared = prepareTools(tools);
      // Copy before asynchronous policy checks so callers cannot mutate approved bytes.
      try { messages = structuredClone(messages); } catch { throw failure('REQUEST_LIMIT_REACHED'); }
      validateToolMessages(messages, prepared.byName);
      let allowed = false;
      try { allowed = await toolPolicy.pre(structuredClone(messages)) === true; } catch { throw failure('POLICY_UNAVAILABLE'); }
      if (!allowed) throw failure('POLICY_DENIED', 403);
    }
    // Budget accounting is in tokens, matching model.maxRequestTokens and the
    // rest of the prompt registry. Measuring UTF-8 bytes here overcharged
    // Arabic content ~4x per character and rejected valid capability prompts
    // (e.g. E-FW-01/E-FW-02/E-HG-02) before dispatch. The estimate below stays
    // conservative (3 characters per token) for every script.
    const estimateTokensOf = text => Math.ceil(Array.from(String(text ?? '')).length / 3);
    const requestEstimateTokens = prepared
      ? estimateTokensOf(JSON.stringify({ messages, tools: prepared.wire }))
      : undefined;
    if (!models && (!Array.isArray(messages) || !Number.isSafeInteger(model.inputOverheadTokens) || model.inputOverheadTokens < 0 ||
        (!prepared && messages.some(m => !['system','user','assistant'].includes(m?.role) || typeof m.content !== 'string')) ||
        (prepared ? requestEstimateTokens : messages.reduce((n, m) => n + estimateTokensOf(m.content), 0)) + model.inputOverheadTokens > model.maxRequestTokens - model.maxOutputTokens)) throw failure('REQUEST_LIMIT_REACHED');    const deadline = AbortSignal.timeout(timeout);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    combined.throwIfAborted();
    const cost = (input, output) => (input * model.inputUsdPerMillion + output * model.outputUsdPerMillion) / 1e6;
    const reserve = models ? 0 : maxCost(model);
    const reservedAt = now();
    const reservation = randomUUID();
    let inputTokens = null, outputTokens = null;
    if (path === null) {
      const metadata = { provider: 'groq', model: model.providerModel,
        pricingVersion: [model.inputUsdPerMillion, model.outputUsdPerMillion].join('/'),
        tenantId: accounting?.tenantId, product: accounting?.product, operation: accounting?.operation,
        correlationId: accounting?.inferenceId ?? reservation };
      const status = await budgetQuery('SELECT public.aigas_groq_reserve($1,$2,$3,$4,$5,$6) AS result',
        [reservation, reserve, daily, monthly, concurrency, metadata]);
      if (status !== 'OK') throw failure(status);
    }
    const { day, month } = path === null ? {} : transact(path, state => {
      const { day, month } = requireCapacity(state, reservedAt, daily, monthly, concurrency, reserve);
      state.days[day] = (state.days[day] ?? 0) + reserve;
      state.months[month] = (state.months[month] ?? 0) + reserve;
      state.active++;
      return { day, month };
    });
    let actual = reserve, networkFailure = false, success = false;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        combined.throwIfAborted();
        if (Date.parse(model.approval.expiresAt) <= now()) throw failure('NO_APPROVED_MODEL');
        let response;
        try {
          // The only approved Groq destination. Asserting here means any future
          // edit to this literal is refused by the shared allowlist, and an
          // injected fetch implementation cannot be pointed elsewhere by config.
          const endpoint = assertEgress(`https://api.groq.com/openai/v1/${models ? 'models' : 'chat/completions'}`, 'groq.chat');
          response = await fetchImpl(endpoint.href, {
            method: models ? 'GET' : 'POST', redirect: 'error', signal: combined,
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            ...(models ? {} : { body: JSON.stringify({ model: model.providerModel, messages, max_tokens: model.maxOutputTokens,
              ...reasoning, temperature: structured ? 0 : 0.7, top_p: structured ? 1 : 0.80, stream: false, n: 1,
              ...(structured ? { response_format: { type: 'json_object' } } : {}),
              ...(prepared ? { tools: prepared.wire } : {}) }) }),
          });
        } catch { networkFailure = !signal?.aborted; throw failure(deadline.aborted ? 'PROVIDER_TIMEOUT' : 'PROVIDER_UNAVAILABLE', deadline.aborted ? 504 : 502); }
        if (response.status === 429) {
          const retry = response.headers.get('retry-after');
          await response.body?.cancel();
          actual = 0;
          if (!retryRateLimit || attempt === 1) throw failure('GROQ_RATE_LIMIT', 429);
          const seconds = retry === null ? 0 : Number(retry);
          const delay = Math.max(1000 * 2 ** attempt, Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retry) - now() || 0);
          await wait(delay, undefined, { signal: combined });
          actual = reserve;
          continue;
        }
        if (!response.ok) {
          networkFailure = response.status >= 500;
          await response.body?.cancel();
          throw failure('PROVIDER_REJECTED', 502);
        }
        const body = await json(response);
        if (!models) {
          const u = body.usage;
          if (!u || !['prompt_tokens','completion_tokens','total_tokens'].every(k => Number.isSafeInteger(u[k]) && u[k] >= 0) ||
              u.total_tokens !== u.prompt_tokens + u.completion_tokens || u.prompt_tokens > model.maxRequestTokens - model.maxOutputTokens ||
              u.completion_tokens > model.maxOutputTokens) throw failure('INVALID_PROVIDER_USAGE', 502);
          inputTokens = u.prompt_tokens;
          outputTokens = u.completion_tokens;
          actual = cost(inputTokens, outputTokens);
        }
        if (prepared) {
          const message = body?.choices?.[0]?.message;
          const calls = body?.choices?.[0]?.finish_reason === 'tool_calls' ? parseToolReply(body, prepared.byName) : null;
          if (!calls && (body?.choices?.length !== 1 || body.choices[0].finish_reason !== 'stop' || message?.role !== 'assistant' ||
              typeof message.content !== 'string' || !message.content.trim() || message.content.length > 16000 || message.tool_calls || message.function_call)) throw failure('INVALID_PROVIDER_REPLY', 502);
          let allowed = false;
          try { allowed = await toolPolicy.post(structuredClone(calls ?? message.content)) === true; } catch { throw failure('POLICY_UNAVAILABLE'); }
          if (!allowed) throw failure('POLICY_DENIED', 403);
          combined.throwIfAborted();
        }
        success = true;
        // Models probing exposes only reviewed identifiers, never raw upstream metadata.
        if (models) return { data: (Array.isArray(body.data) ? body.data : []).filter(item => item?.id === model.providerModel).map(item => ({ id: item.id, object: 'model' })) };
        return body;
      }
    } catch (error) {
      // Discard upstream messages, bodies, causes and headers entirely.
      if (error instanceof KernelError) throw error;
      throw deadline.aborted ? failure('PROVIDER_TIMEOUT', 504) : failure('PROVIDER_UNAVAILABLE', 502);
    } finally {
      if (path === null) {
        const settled = await budgetQuery('SELECT public.aigas_groq_finish($1,$2,$3,$4,$5,$6) AS result',
          [reservation, actual, inputTokens, outputTokens, success, networkFailure]);
        if (!settled) throw failure('BUDGET_STORE_UNAVAILABLE');
      } else transact(path, state => {
        state.active--;
        state.days[day] = Math.max(0, state.days[day] - reserve + actual);
        state.months[month] = Math.max(0, state.months[month] - reserve + actual);
        if (networkFailure) {
          state.failures++;
          if (state.failures >= 5) state.openUntil = now() + 60000;
        } else if (success && state.openUntil <= now()) { state.failures = 0; state.openUntil = 0; }
      });
    }
  };
}
export const groqRequest = createGroqGateway();
