// T07 — one server-side governance gateway.
//
// The browser never reaches a provider from this module. Every request crosses
// identity/grant pinning → deterministic risk preflight → input firewall →
// human gate (when required) → provider/agent → output firewall → evidence.
// The state machine is explicit, persisted before every externally visible
// transition, and keyed by a single-use request UUID plus an idempotency key.
//
// Nothing here classifies a blocked or pending request with a model: risk is a
// fixed 3×3 human-entered matrix, and firewall decisions are literal rules.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fsyncSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { scanAll } from '../../shared/firewall-policy.mjs';
import { evaluate as evaluateFirewall, inputText } from '../firewall/core.mjs';
import { evaluate as evaluateRisk } from '../risk-engine/core.mjs';
import { KernelError } from '../kernel/core.mjs';

export const GATEWAY_VERSION = 'aigas-governance-gateway-v1';
export const STORE_FORMAT = 'aigas-governance-gateway-store-v1';
export const RECORD_FORMAT = 'aigas-governance-gateway-request-v1';
export const FEATURE_FLAG = 'AIGAS_GOVERNANCE_GATEWAY';
// The single decision contract every agent execution entry returns. An operator
// or a client reads the same field names whether the gate allowed, escalated or
// blocked the request.
export const DECISION_CONTRACT = 'aigas-governance-decision-v1';
export const AUTHORIZATION_FORMAT = 'aigas-governance-authorization-v1';
const GENESIS_HEAD = '0'.repeat(64);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_.:-]{1,128}$/;

export const OUTCOMES = Object.freeze(['ALLOW', 'WARN', 'REDACT', 'BLOCK', 'ESCALATE', 'APPROVE', 'REJECT']);
// Success is only these two terminal states. A saved provider reply without a
// completed evidence write is never presented as success.
export const SUCCESS_STATES = Object.freeze(['COMPLETED', 'LAB_COMPLETED']);
export const TERMINAL_STATES = Object.freeze([
  'BLOCKED', 'WARNED', 'REJECTED', 'COMPLETED', 'LAB_COMPLETED',
  'OUTPUT_BLOCKED', 'FAILED', 'EVIDENCE_FAILED', 'CANCELLED', 'EXPIRED',
]);
// Explicit edges. A transition not listed here is a server bug, not an inferred state.
export const TRANSITIONS = Object.freeze({
  RECEIVED: ['EVALUATING', 'BLOCKED', 'FAILED', 'CANCELLED', 'EVIDENCE_FAILED'],
  EVALUATING: ['AWAITING_APPROVAL', 'CALLING_PROVIDER', 'LAB_COMPLETED', 'BLOCKED', 'WARNED', 'FAILED', 'CANCELLED', 'EVIDENCE_FAILED'],
  AWAITING_APPROVAL: ['APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EVIDENCE_FAILED'],
  APPROVED: ['CALLING_PROVIDER', 'BLOCKED', 'FAILED', 'CANCELLED', 'EVIDENCE_FAILED'],
  CALLING_PROVIDER: ['COMPLETED', 'OUTPUT_BLOCKED', 'FAILED', 'CANCELLED', 'EVIDENCE_FAILED'],
  COMPLETED: ['EVIDENCE_FAILED'],
  LAB_COMPLETED: ['EVIDENCE_FAILED'],
  BLOCKED: ['EVIDENCE_FAILED'],
  WARNED: ['EVIDENCE_FAILED'],
  REJECTED: ['EVIDENCE_FAILED'],
  OUTPUT_BLOCKED: ['EVIDENCE_FAILED'],
  FAILED: ['EVALUATING', 'BLOCKED', 'CANCELLED', 'EVIDENCE_FAILED'],
  EVIDENCE_FAILED: [],
  CANCELLED: ['EVIDENCE_FAILED'],
  EXPIRED: ['EVIDENCE_FAILED'],
});

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const clone = value => structuredClone(value);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function integrity(message) {
  return new KernelError(503, 'GATEWAY_INTEGRITY_FAILED', `سجل بوابة الحوكمة غير سليم (${message})؛ أُوقف التنفيذ دون أي استدعاء للمزود.`, 'not configured');
}
function invalid(message) {
  return new KernelError(400, 'GATEWAY_INVALID_REQUEST', message);
}
function conflict(message) {
  return new KernelError(409, 'GATEWAY_REQUEST_CONFLICT', message);
}
function uuid(value, label) {
  if (!UUID.test(value ?? '')) throw new KernelError(401, 'GATEWAY_INVALID_IDENTITY', `${label} غير صالح؛ لا تُقبل هوية من جسم الطلب.`);
  return value;
}
function atIso(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw invalid('الوقت غير صالح.');
  return date.toISOString();
}
function sealRecord(record) {
  delete record.checksum;
  record.checksum = digest(record);
  return record;
}
function sealStore(state) {
  delete state.checksum;
  state.checksum = digest(state);
  return state;
}

export function emptyStore() {
  return sealStore({
    format: STORE_FORMAT, revision: 0, records: {}, idempotency: {},
    evidence: [], evidenceHead: GENESIS_HEAD,
  });
}

function verifyRecord(record) {
  if (!isRecord(record) || record.format !== RECORD_FORMAT) throw integrity('record-format');
  const { checksum, ...body } = record;
  if (typeof checksum !== 'string' || digest(body) !== checksum) throw integrity('record-checksum');
  if (!Array.isArray(record.transitions) || !record.pins || !isRecord(record.pins)) throw integrity('record-shape');
  for (let index = 1; index < record.transitions.length; index++) {
    if (record.transitions[index - 1].to !== record.transitions[index].from) throw integrity('transition-chain');
  }
  if (record.transitions.length && record.transitions.at(-1).to !== record.state) throw integrity('transition-state');
}

function verifyStore(state) {
  if (!isRecord(state) || state.format !== STORE_FORMAT) throw integrity('store-format');
  if (!Number.isSafeInteger(state.revision) || state.revision < 0) throw integrity('store-revision');
  if (!isRecord(state.records) || !isRecord(state.idempotency) || !Array.isArray(state.evidence)) throw integrity('store-shape');
  for (const record of Object.values(state.records)) verifyRecord(record);
  let head = GENESIS_HEAD;
  for (const entry of state.evidence) {
    if (!isRecord(entry) || entry.prev !== head) throw integrity('evidence-chain');
    const { hash, ...body } = entry;
    if (typeof hash !== 'string' || digest(body) !== hash) throw integrity('evidence-hash');
    head = hash;
  }
  if (head !== state.evidenceHead) throw integrity('evidence-head');
  const { checksum, ...body } = state;
  if (typeof checksum !== 'string' || digest(body) !== checksum) throw integrity('store-checksum');
}

// In-memory store for tests and the synthetic lab. Same interface as the file
// store, and the same integrity checks, so a test cannot accept a corrupt chain.
export function createMemoryStore(initial = emptyStore()) {
  verifyStore(initial);
  let current = clone(initial);
  return Object.freeze({
    path: null,
    read: () => clone(current),
    update(mutator) {
      const draft = clone(current);
      const result = mutator(draft);
      draft.revision += 1;
      sealStore(draft);
      verifyStore(draft);
      current = draft;
      return clone(result);
    },
  });
}

// Durable single-file store. One writer at a time via an exclusive lock file;
// writes are fsynced and renamed so a crash never leaves a half-written state.
// A deployment must provision the file; the gateway never auto-creates or resets it.
export function createFileStore(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw integrity('store-path');
  const read = () => {
    let state;
    try { state = JSON.parse(readFileSync(path, 'utf8')); } catch { throw integrity('store-unavailable'); }
    verifyStore(state);
    return state;
  };
  return Object.freeze({
    path,
    read: () => clone(read()),
    update(mutator) {
      let lock;
      try { lock = openSync(`${path}.lock`, 'wx', 0o600); } catch { throw integrity('store-locked'); }
      try {
        const state = read();
        const result = mutator(state);
        state.revision += 1;
        sealStore(state);
        verifyStore(state);
        const fd = openSync(`${path}.next`, 'w', 0o600);
        try { writeFileSync(fd, JSON.stringify(state)); fsyncSync(fd); } finally { closeSync(fd); }
        renameSync(`${path}.next`, path);
        return clone(result);
      } finally {
        try { closeSync(lock); unlinkSync(`${path}.lock`); } catch { /* the lock is advisory; the write already succeeded or threw */ }
      }
    },
  });
}

export function initializeFileStore(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw integrity('store-path');
  const fd = openSync(path, 'wx', 0o600);
  try { writeFileSync(fd, JSON.stringify(emptyStore())); fsyncSync(fd); } finally { closeSync(fd); }
  return path;
}

export function resolveMode(value = process.env[FEATURE_FLAG]) {
  return String(value ?? '').toLowerCase() === 'live' ? 'LIVE' : 'SYNTHETIC_LAB';
}

function normalizePolicy(policy) {
  if (!isRecord(policy) || !Array.isArray(policy.rules) || !policy.rules.length) throw invalid('سياسة البوابة تحتاج قواعد Firewall مفعّلة.');
  if (typeof policy.version !== 'string' || !/^[a-zA-Z0-9_.:-]{1,120}$/.test(policy.version)) throw invalid('نسخة السياسة غير صالحة.');
  const outputRules = policy.outputRules ?? policy.rules;
  if (!Array.isArray(outputRules) || !outputRules.length) throw invalid('قواعد فحص المخرجات غير صالحة.');
  const high = policy.risk?.high ?? 'ESCALATE';
  if (!['ESCALATE', 'BLOCK'].includes(high)) throw invalid('سلوك المخاطر المرتفعة غير معتمد.');
  return Object.freeze({ version: policy.version, rules: policy.rules, outputRules, risk: Object.freeze({ high }) });
}

function normalizeGrant(grant, mode, now) {
  if (mode !== 'LIVE') return grant ? Object.freeze({
    productSlug: grant.productSlug ?? null, approvalReference: grant.approvalReference ?? null,
    accessKind: grant.accessKind ?? null, approvedAt: grant.approvedAt ?? null,
    expiresAt: grant.expiresAt ?? null, revokedAt: grant.revokedAt ?? null,
  }) : null;
  if (!isRecord(grant)) throw new KernelError(503, 'GATEWAY_GRANT_REQUIRED', 'لا توجد منحة منتج صالحة؛ لم يُرسل الطلب.', 'not configured');
  const approved = Date.parse(grant.approvedAt), expires = Date.parse(grant.expiresAt);
  if (!grant.productSlug || !grant.approvalReference || !grant.accessKind || !Number.isFinite(approved) || !Number.isFinite(expires)
    || approved > now || expires <= now || grant.revokedAt) {
    throw new KernelError(403, 'GATEWAY_GRANT_INVALID', 'منحة المنتج منتهية أو ملغاة أو غير مكتملة؛ لم يُرسل الطلب.');
  }
  return Object.freeze({ productSlug: grant.productSlug, approvalReference: grant.approvalReference,
    accessKind: grant.accessKind, approvedAt: atIso(grant.approvedAt), expiresAt: atIso(grant.expiresAt), revokedAt: null });
}

function normalizeModel(model, mode, now) {
  if (!model && mode !== 'LIVE') return null;
  if (!isRecord(model)) throw new KernelError(503, 'GATEWAY_MODEL_NOT_APPROVED', 'لا يوجد نموذج معتمد؛ لم يُرسل الطلب.', 'not configured');
  const expires = Date.parse(model.approvalExpiresAt);
  if (!model.id || !model.providerModel || !model.approvalReference || !model.region || !Number.isFinite(expires) || expires <= now) {
    throw new KernelError(503, 'GATEWAY_MODEL_NOT_APPROVED', 'اعتماد النموذج غير صالح أو منتهٍ؛ لم يُرسل الطلب.', 'not configured');
  }
  return Object.freeze({ id: model.id, providerModel: model.providerModel, approvalReference: model.approvalReference,
    region: model.region, approvalExpiresAt: atIso(model.approvalExpiresAt) });
}

function computePins({ tenantId, actorUserId, requestId, text, risk, policy, grant, model }) {
  return Object.freeze({
    text: digest(['gateway-text-v1', text]),
    grant: digest(['gateway-grant-v1', grant]),
    policy: digest(['gateway-policy-v1', policy.version, policy.rules, policy.outputRules, policy.risk]),
    model: digest(['gateway-model-v1', model]),
    request: digest(['gateway-request-v1', tenantId, actorUserId, requestId,
      digest(['gateway-text-v1', text]), risk.likelihood, risk.impact, policy.version, model?.id ?? null]),
  });
}

function assertPins(record, supplied) {
  if (!supplied) return;
  for (const key of ['text', 'grant', 'policy', 'model', 'request']) {
    if (supplied[key] !== undefined && supplied[key] !== record.pins[key]) throw conflict('بصمة الطلب تغيّرت؛ لا يُنفذ هذا الانتقال.');
  }
}

function makeRecord({ requestId, correlationId, idempotencyKey, tenantId, actorUserId, mode, pins, grant, model }, at) {
  return sealRecord({
    format: RECORD_FORMAT, requestId, correlationId, idempotencyKey: idempotencyKey ?? null,
    tenantId, actorUserId, mode, pins, grant: grant ?? null, model: model ?? null, state: 'RECEIVED', outcome: null,
    synthetic: mode !== 'LIVE', providerCalls: 0, attempts: 1,
    risk: null, input: null, output: null, review: null, failure: null,
    evidenceHead: null, createdAt: at, updatedAt: at, transitions: [],
  });
}

function transition(record, to, at, reason, meta = null) {
  if (!(TRANSITIONS[record.state] ?? []).includes(to)) {
    throw new KernelError(409, 'GATEWAY_STATE_INVALID', `انتقال الحالة ${record.state} → ${to} غير مسموح؛ لم يُنفذ شيء.`);
  }
  record.transitions.push({ from: record.state, to, at, reason, meta });
  record.state = to;
  record.updatedAt = at;
  sealRecord(record);
}

function appendEvidence(state, record, type, meta = null) {
  const entry = {
    seq: state.evidence.length, at: record.updatedAt, type, requestId: record.requestId,
    correlationId: record.correlationId, state: record.state, outcome: record.outcome,
    pins: record.pins, meta, prev: state.evidenceHead,
  };
  entry.hash = digest(entry);
  state.evidence.push(entry);
  state.evidenceHead = entry.hash;
  record.evidenceHead = entry.hash;
  sealRecord(record);
  return entry;
}

function filterOutput(text, rules) {
  if (typeof text !== 'string' || !text.trim() || text.length > 16000) return { allowed: false, action: 'DENY', reason: 'INVALID_OUTPUT' };
  if (scanAll(text).some(rule => rule.id === 'credential' || rule.id === 'encoded-credential')) return { allowed: false, action: 'DENY', reason: 'CREDENTIAL_DETECTED' };
  const normalized = text.normalize('NFKC');
  let result;
  try {
    result = evaluateFirewall(normalized, rules, { enforce: true, requireTenantMatch: true });
  } catch (error) {
    return { allowed: false, action: 'DENY', reason: String(error?.code ?? 'OUTPUT_FIREWALL_ERROR') };
  }
  if (result.warning_held || !['ALLOW', 'REDACT'].includes(result.action)) {
    return { allowed: false, action: result.action, reason: result.reason };
  }
  return { allowed: true, action: result.action, reason: result.reason, text: result.output ?? normalized };
}

function publicRecord(record, extra = {}) {
  return Object.freeze({
    success: SUCCESS_STATES.includes(record.state),
    requestId: record.requestId, correlationId: record.correlationId, idempotencyKey: record.idempotencyKey,
    tenantId: record.tenantId, actorUserId: record.actorUserId,
    mode: record.mode, synthetic: record.mode !== 'LIVE',
    state: record.state, outcome: record.outcome, providerCalls: record.providerCalls, attempts: record.attempts,
    execution: record.state === 'COMPLETED' ? 'PROVIDER_COMPLETED'
      : record.state === 'LAB_COMPLETED' ? 'SYNTHETIC_LAB_NOT_SENT'
        : record.state === 'AWAITING_APPROVAL' ? 'PENDING_HUMAN_REVIEW'
          : record.state === 'APPROVED' ? 'APPROVAL_RECORDED_NOT_EXECUTED' : 'NOT_EXECUTED',
    risk: record.risk, input: record.input, output: record.output, review: record.review,
    failure: record.failure, pins: record.pins, evidenceHead: record.evidenceHead,
    createdAt: record.createdAt, updatedAt: record.updatedAt, ...extra,
  });
}

// Pure preflight. `authorize` never writes a record, an evidence row or a
// receipt and never reaches a provider. It is the one function an agent
// execution calls before any side effect, so a missing or invalid policy fails
// closed here with 403 instead of surfacing later.
//
// `text` is optional: a lifecycle transition (step/resume) may not carry new
// content to evaluate, but identity, policy, grant and model are still checked.
// `risk` defaults to the lowest matrix cell for lifecycle transitions; a
// content-bearing request passes its own human-entered axes.
export function authorizeGatewayRequest(input = {}, { mode = null, now = () => new Date().toISOString() } = {}) {
  if (!isRecord(input)) throw invalid('طلب التفويض غير صالح.');
  const resolvedMode = mode ?? resolveMode();
  const nowIso = atIso(now());
  const nowMs = Date.parse(nowIso);
  const requestId = uuid(input.requestId ?? randomUUID(), 'requestId');
  const tenantId = uuid(input.tenantId, 'tenantId');
  const actorUserId = uuid(input.actorUserId, 'actorUserId');
  const correlationId = input.correlationId ? uuid(input.correlationId, 'correlationId') : requestId;
  // Missing policy is an authorization failure, not a malformed body: the
  // request is refused before anything is written or sent.
  if (!isRecord(input.policy)) {
    throw new KernelError(403, 'GATEWAY_POLICY_MISSING', 'لا توجد سياسة حوكمة منشورة لهذا التنفيذ؛ رُفض الطلب قبل أي أثر.');
  }
  const policy = normalizePolicy(input.policy);
  const likelihood = input.risk?.likelihood ?? 1;
  const impact = input.risk?.impact ?? 1;
  if (!Number.isInteger(likelihood) || !Number.isInteger(impact)) throw invalid('قيم المخاطر يجب أن تكون أعدادًا صحيحة من 1 إلى 3.');
  const risk = evaluateRisk(likelihood, impact);
  const grant = normalizeGrant(input.grant, resolvedMode, nowMs);
  const model = normalizeModel(input.model, resolvedMode, nowMs);
  const text = input.text === undefined || input.text === null ? null : inputText(input.text);
  const firewall = text === null
    ? Object.freeze({ action: 'ALLOW', reason: 'NO_TEXT_EVALUATED' })
    : evaluateFirewall(text, policy.rules, { enforce: resolvedMode === 'LIVE' });
  const outcome = risk.risk_level === 'HIGH'
    ? (policy.risk.high === 'BLOCK' ? 'BLOCK' : 'ESCALATE')
    : ['DENY', 'ESCALATE', 'WARN', 'REDACT'].includes(firewall.action) ? firewall.action === 'DENY' ? 'BLOCK' : firewall.action
      : 'ALLOW';
  const execution = ['ALLOW', 'REDACT'].includes(outcome) ? 'ALLOW'
    : outcome === 'ESCALATE' ? 'APPROVAL_REQUIRED' : 'BLOCKED';
  const pins = computePins({ tenantId, actorUserId, requestId, text: text ?? '', risk: { likelihood, impact }, policy, grant, model });
  return Object.freeze({
    format: AUTHORIZATION_FORMAT, contract: DECISION_CONTRACT,
    allowed: execution === 'ALLOW', execution, outcome,
    code: execution === 'ALLOW' ? 'GOVERNANCE_ALLOWED'
      : execution === 'APPROVAL_REQUIRED' ? 'GOVERNANCE_APPROVAL_REQUIRED' : 'GOVERNANCE_DENIED',
    reason: firewall.reason ?? null,
    mode: resolvedMode, synthetic: resolvedMode !== 'LIVE',
    requestId, correlationId, tenantId, actorUserId,
    policyVersion: policy.version,
    risk: Object.freeze({ likelihood, impact, score: risk.score, level: risk.risk_level,
      method: risk.method_version, requiresHumanReview: risk.requires_human_review }),
    input: Object.freeze({ action: firewall.action, reason: firewall.reason ?? null }),
    pins,
    text: text === null ? null : firewall.action === 'REDACT' ? firewall.output : text,
  });
}

export function createGovernanceGateway({
  store, provider = null, evidence = null, now = () => new Date().toISOString(),
  env = process.env, mode = null, maxProviderCalls = 1,
} = {}) {
  if (!store || typeof store.update !== 'function' || typeof store.read !== 'function') throw new Error('GATEWAY_STORE_REQUIRED');
  if (provider && typeof provider.call !== 'function') throw new Error('GATEWAY_PROVIDER_INVALID');
  if (evidence && typeof evidence.append !== 'function') throw new Error('GATEWAY_EVIDENCE_INVALID');
  const resolvedMode = mode ?? resolveMode(env);
  if (!['LIVE', 'SYNTHETIC_LAB'].includes(resolvedMode)) throw new Error('GATEWAY_MODE_INVALID');
  const timestamp = () => atIso(now());
  let calls = 0;

  async function emit(record, type, meta = null) {
    if (!evidence) return { ok: true, receipt: null };
    try {
      const receipt = await evidence.append(Object.freeze({
        gateway: GATEWAY_VERSION, type, at: record.updatedAt, requestId: record.requestId,
        correlationId: record.correlationId, state: record.state, outcome: record.outcome,
        pins: record.pins, meta,
      }));
      return { ok: true, receipt };
    } catch (error) {
      return { ok: false, error };
    }
  }

  function failEvidence(requestId, cause) {
    const record = store.update(state => {
      const current = state.records[requestId];
      if (!current) throw integrity('record-missing');
      if (current.state !== 'EVIDENCE_FAILED') {
        transition(current, 'EVIDENCE_FAILED', timestamp(), 'EVIDENCE_PERSISTENCE_FAILED', { cause: String(cause?.code ?? 'EVIDENCE_FAILED') });
      }
      current.outcome = 'BLOCK';
      current.failure = { code: 'EVIDENCE_FAILED', retryable: false };
      appendEvidence(state, current, 'evidence.failed', { code: 'EVIDENCE_FAILED' });
      return current;
    });
    return publicRecord(record, { success: false, evidenceFailed: true });
  }

  async function emitOrFail(record, type, meta = null) {
    const result = await emit(record, type, meta);
    if (!result.ok) return { record: failEvidence(record.requestId, result.error), failed: true };
    return { record: publicRecord(record), failed: false, receipt: result.receipt };
  }

  function status(requestId) {
    const record = store.read().records[requestId];
    if (!record) throw new KernelError(404, 'GATEWAY_REQUEST_NOT_FOUND', 'الطلب غير موجود.');
    return publicRecord(record);
  }

  function verify() {
    const state = store.read();
    return Object.freeze({ valid: true, revision: state.revision, evidenceHead: state.evidenceHead, evidenceCount: state.evidence.length,
      providerCalls: Object.values(state.records).reduce((sum, record) => sum + record.providerCalls, 0) });
  }

  async function dispatchProvider(requestId, { text, policy, model }) {
    const started = store.update(state => {
      const record = state.records[requestId];
      if (record.state === 'CANCELLED') return { cancelled: true, record };
      transition(record, 'CALLING_PROVIDER', timestamp(), 'PROVIDER_EGRESS', { mode: resolvedMode });
      appendEvidence(state, record, 'provider.started', { model: model?.id ?? null, provider: provider?.key ?? null });
      return { cancelled: false, record };
    });
    if (started.cancelled) return publicRecord(started.record);
    const gate = await emitOrFail(started.record, 'provider.started', { model: model?.id ?? null });
    if (gate.failed) return gate.record;

    const reserved = store.update(state => {
      const record = state.records[requestId];
      if (record.state === 'CANCELLED') return { cancelled: true, record };
      if (record.providerCalls >= maxProviderCalls) throw new KernelError(409, 'GATEWAY_PROVIDER_LIMIT', 'بلغ الطلب حد استدعاءات المزود؛ لا إعادة تلقائية.');
      record.providerCalls += 1;
      sealRecord(record);
      return { cancelled: false, record };
    });
    if (reserved.cancelled) return publicRecord(reserved.record);
    calls += 1;

    let reply;
    try {
      reply = await provider.call(Object.freeze({ text, model, requestId, correlationId: reserved.record.correlationId }));
    } catch (error) {
      const failed = store.update(state => {
        const record = state.records[requestId];
        if (record.state === 'CANCELLED') return record;
        transition(record, 'FAILED', timestamp(), 'PROVIDER_FAILED', { code: 'PROVIDER_FAILED' });
        record.outcome = 'BLOCK';
        record.failure = { code: 'PROVIDER_FAILED', retryable: false };
        appendEvidence(state, record, 'request.failed', { code: 'PROVIDER_FAILED' });
        return record;
      });
      return (await emitOrFail(failed, 'request.failed', { code: 'PROVIDER_FAILED' })).record;
    }

    const current = store.read().records[requestId];
    if (current.state === 'CANCELLED') return publicRecord(current);

    const filtered = filterOutput(reply?.text, policy.outputRules);
    const final = store.update(state => {
      const record = state.records[requestId];
      if (record.state === 'CANCELLED') return record;
      if (!filtered.allowed) {
        transition(record, 'OUTPUT_BLOCKED', timestamp(), 'OUTPUT_FIREWALL_BLOCK', { action: filtered.action, reason: filtered.reason });
        record.outcome = 'BLOCK';
        record.failure = { code: 'OUTPUT_BLOCKED', retryable: false };
        appendEvidence(state, record, 'output.decided', { action: filtered.action, reason: filtered.reason, allowed: false });
        return record;
      }
      record.output = { action: filtered.action, reason: filtered.reason, redacted: filtered.action === 'REDACT' || Boolean(record.input?.redacted),
        usage: isRecord(reply?.usage) ? { prompt: reply.usage.prompt_tokens ?? null, completion: reply.usage.completion_tokens ?? null } : null };
      record.outcome = filtered.action === 'REDACT' || record.input?.redacted ? 'REDACT' : 'ALLOW';
      transition(record, 'COMPLETED', timestamp(), 'OUTPUT_FIREWALL_ALLOW', { action: filtered.action });
      appendEvidence(state, record, 'request.completed', { outcome: record.outcome, providerCalls: record.providerCalls });
      return record;
    });
    return (await emitOrFail(final, 'request.completed', { outcome: final.outcome, providerCalls: final.providerCalls })).record;
  }

  async function evaluateAndDispatch(requestId, { text, risk: axes, policy, model }) {
    const risk = evaluateRisk(axes.likelihood, axes.impact);
    const input = evaluateFirewall(text, policy.rules, { enforce: true });
    const outbound = input.action === 'REDACT' ? input.output : text;
    const inputMeta = {
      action: input.action, reason: input.reason, matched: input.rule_id !== null || Boolean(input.matcher_id),
      redacted: input.action === 'REDACT', warningHeld: input.warning_held === true,
    };
    const outcome = store.update(state => {
      const record = state.records[requestId];
      if (record.state === 'CANCELLED') return { cancelled: true, record };
      transition(record, 'EVALUATING', timestamp(), 'DETERMINISTIC_PREFLIGHT');
      // The human-entered axes stay in the record so a retry or an approval can
      // rebuild the exact same pins without guessing or re-classifying.
      record.risk = { likelihood: axes.likelihood, impact: axes.impact,
        score: risk.score, level: risk.risk_level, method: risk.method_version,
        requiresHumanReview: risk.requires_human_review };
      appendEvidence(state, record, 'risk.checked', { score: risk.score, level: risk.risk_level, method: risk.method_version });

      if (risk.risk_level === 'HIGH') {
        if (policy.risk.high === 'BLOCK') {
          record.outcome = 'BLOCK'; record.input = inputMeta;
          record.failure = { code: 'RISK_HIGH_BLOCK', retryable: false };
          transition(record, 'BLOCKED', timestamp(), 'RISK_HIGH_BLOCK');
          appendEvidence(state, record, 'request.failed', { code: 'RISK_HIGH_BLOCK' });
          return { record, terminal: true, event: 'request.failed' };
        }
        record.outcome = 'ESCALATE';
        record.review = { status: 'PENDING', requestedAt: timestamp(), reviewerId: null, decidedAt: null };
        transition(record, 'AWAITING_APPROVAL', timestamp(), 'RISK_HIGH_REVIEW');
        appendEvidence(state, record, 'approval.requested', { reason: 'RISK_HIGH' });
        return { record, pending: true, event: 'approval.requested' };
      }

      record.input = inputMeta;
      appendEvidence(state, record, 'input.decided', inputMeta);
      if (input.action === 'DENY') {
        record.outcome = 'BLOCK'; record.failure = { code: 'INPUT_FIREWALL_BLOCK', retryable: false };
        transition(record, 'BLOCKED', timestamp(), 'INPUT_FIREWALL_BLOCK');
        appendEvidence(state, record, 'request.failed', { code: 'INPUT_FIREWALL_BLOCK' });
        return { record, terminal: true, event: 'request.failed' };
      }
      if (input.action === 'ESCALATE') {
        record.outcome = 'ESCALATE';
        record.review = { status: 'PENDING', requestedAt: timestamp(), reviewerId: null, decidedAt: null };
        transition(record, 'AWAITING_APPROVAL', timestamp(), 'INPUT_FIREWALL_ESCALATE');
        appendEvidence(state, record, 'approval.requested', { reason: 'INPUT_ESCALATE' });
        return { record, pending: true, event: 'approval.requested' };
      }
      if (input.action === 'WARN') {
        record.outcome = 'WARN'; record.failure = { code: 'WARNING_HELD', retryable: false };
        transition(record, 'WARNED', timestamp(), 'WARNING_HELD');
        appendEvidence(state, record, 'request.failed', { code: 'WARNING_HELD' });
        return { record, terminal: true, event: 'request.failed' };
      }
      if (resolvedMode === 'SYNTHETIC_LAB') {
        record.outcome = input.action === 'REDACT' ? 'REDACT' : 'ALLOW';
        transition(record, 'LAB_COMPLETED', timestamp(), 'SYNTHETIC_LAB_NOT_SENT');
        appendEvidence(state, record, 'request.completed', { outcome: record.outcome, execution: 'SYNTHETIC_LAB_NOT_SENT' });
        return { record, lab: true, event: 'request.completed' };
      }
      if (!provider) {
        record.outcome = 'BLOCK'; record.failure = { code: 'PROVIDER_NOT_CONFIGURED', retryable: true };
        transition(record, 'FAILED', timestamp(), 'PROVIDER_NOT_CONFIGURED');
        appendEvidence(state, record, 'request.failed', { code: 'PROVIDER_NOT_CONFIGURED' });
        return { record, terminal: true, event: 'request.failed' };
      }
      return { record, dispatch: true, text: outbound };
    });

    if (outcome.cancelled) return publicRecord(outcome.record);
    if (outcome.pending || outcome.terminal || outcome.lab) {
      const gate = await emitOrFail(outcome.record, outcome.event, { state: outcome.record.state, outcome: outcome.record.outcome });
      return gate.record;
    }
    const gate = await emitOrFail(outcome.record, 'input.decided', outcome.record.input);
    if (gate.failed) return gate.record;
    return dispatchProvider(requestId, { text: outcome.text, policy, model });
  }

  async function submit(input = {}) {
    const nowMs = Date.parse(timestamp());
    const requestId = uuid(input.requestId ?? randomUUID(), 'requestId');
    const tenantId = uuid(input.tenantId, 'tenantId');
    const actorUserId = uuid(input.actorUserId, 'actorUserId');
    const correlationId = input.correlationId ? uuid(input.correlationId, 'correlationId') : requestId;
    if (input.idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(input.idempotencyKey ?? '')) throw invalid('مفتاح التكرار غير صالح.');
    const text = inputText(input.text);
    if (!Number.isInteger(input.risk?.likelihood) || !Number.isInteger(input.risk?.impact)) throw invalid('قيم المخاطر يجب أن تكون أعدادًا صحيحة من 1 إلى 3.');
    // Validate the axes before a record exists, so a bad matrix never leaves a
    // half-created request behind.
    evaluateRisk(input.risk.likelihood, input.risk.impact);
    const policy = normalizePolicy(input.policy);
    const grant = normalizeGrant(input.grant, resolvedMode, nowMs);
    const model = normalizeModel(input.model, resolvedMode, nowMs);
    const pins = computePins({ tenantId, actorUserId, requestId, text, risk: input.risk, policy, grant, model });

    const created = store.update(state => {
      const existing = state.records[requestId];
      if (existing) {
        if (existing.pins.request !== pins.request) throw conflict('معرّف الطلب مستخدم لطلب مختلف؛ لم يُعد تنفيذه.');
        if ((existing.idempotencyKey ?? null) !== (input.idempotencyKey ?? null)) throw conflict('مفتاح التكرار لا يطابق الطلب الأصلي؛ لم يُعد تنفيذه.');
        return { replay: true, record: existing };
      }
      if (input.idempotencyKey) {
        const mapped = state.idempotency[input.idempotencyKey];
        if (mapped && mapped !== requestId) throw conflict('مفتاح التكرار مستخدم لطلب آخر؛ لم يُعد تنفيذه.');
        state.idempotency[input.idempotencyKey] = requestId;
      }
      const record = makeRecord({ requestId, correlationId, idempotencyKey: input.idempotencyKey, tenantId, actorUserId, mode: resolvedMode, pins, grant, model }, timestamp());
      state.records[requestId] = record;
      appendEvidence(state, record, 'request.received', { mode: resolvedMode });
      return { replay: false, record };
    });
    if (created.replay) return publicRecord(created.record);

    const gate = await emitOrFail(created.record, 'request.received', { mode: resolvedMode });
    if (gate.failed) return gate.record;
    return evaluateAndDispatch(requestId, { text, risk: input.risk, policy, model });
  }

  async function decide(requestId, input = {}) {
    const reviewerId = uuid(input.reviewerId, 'reviewerId');
    const at = timestamp();
    const pins = input.pins ?? null;
    const record = store.update(state => {
      const current = state.records[requestId];
      if (!current) throw new KernelError(404, 'GATEWAY_REQUEST_NOT_FOUND', 'الطلب غير موجود.');
      if (current.state !== 'AWAITING_APPROVAL') throw new KernelError(409, 'GATEWAY_STATE_INVALID', 'لا يوجد طلب مراجعة معلّق لهذا المعرّف.');
      assertPins(current, pins);
      if (reviewerId === current.actorUserId) throw new KernelError(403, 'GATEWAY_SEPARATION_OF_DUTIES', 'لا يجوز أن يعتمد مقدّم الطلب طلبه.');
      if (input.decision === 'REJECT') {
        current.outcome = 'REJECT'; current.review = { ...current.review, status: 'REJECTED', reviewerId, decidedAt: at };
        transition(current, 'REJECTED', at, 'HUMAN_REJECT');
        appendEvidence(state, current, 'review.decided', { decision: 'REJECT', reviewerId });
        return current;
      }
      if (input.decision !== 'APPROVE') throw invalid('قرار المراجعة يجب أن يكون APPROVE أو REJECT.');
      current.outcome = 'APPROVE'; current.review = { ...current.review, status: 'APPROVED', reviewerId, decidedAt: at };
      transition(current, 'APPROVED', at, 'HUMAN_APPROVE');
      appendEvidence(state, current, 'review.decided', { decision: 'APPROVE', reviewerId });
      return current;
    });
    const gate = await emitOrFail(record, 'review.decided', { decision: record.outcome, reviewerId });
    if (gate.failed || record.state === 'REJECTED') return gate.record;

    // An approval is not an execution. In LIVE mode the approval stops at
    // APPROVED; a separate `execute` call must re-present the pinned text and
    // policy before anything can leave the process.
    if (resolvedMode === 'SYNTHETIC_LAB') {
      const lab = store.update(state => {
        const current = state.records[requestId];
        current.outcome = 'APPROVE';
        transition(current, 'CALLING_PROVIDER', timestamp(), 'LAB_APPROVAL');
        transition(current, 'LAB_COMPLETED', timestamp(), 'SYNTHETIC_LAB_NOT_SENT');
        appendEvidence(state, current, 'request.completed', { outcome: 'APPROVE', execution: 'SYNTHETIC_LAB_NOT_SENT' });
        return current;
      });
      return (await emitOrFail(lab, 'request.completed', { outcome: 'APPROVE' })).record;
    }
    return publicRecord(record, { execution: 'APPROVAL_RECORDED_NOT_EXECUTED' });
  }

  async function execute(requestId, input = {}) {
    const stored = store.read().records[requestId];
    if (!stored) throw new KernelError(404, 'GATEWAY_REQUEST_NOT_FOUND', 'الطلب غير موجود.');
    if (stored.state !== 'APPROVED') throw new KernelError(409, 'GATEWAY_APPROVAL_REQUIRED', 'لا يوجد اعتماد مسجل لهذا الطلب.');
    if (typeof input.text !== 'string' || !input.policy) throw new KernelError(409, 'GATEWAY_REEXECUTION_REQUIRED', 'التنفيذ يلزمه إعادة تقديم النص والسياسة المطابقين للبصمات.');
    if (!provider) throw new KernelError(503, 'GATEWAY_PROVIDER_NOT_CONFIGURED', 'لا يوجد مزود مهيأ؛ لم يُرسل الطلب.', 'not configured');
    const text = inputText(input.text);
    const policy = normalizePolicy(input.policy);
    const nowMs = Date.parse(timestamp());
    const grant = normalizeGrant(stored.grant, stored.mode, nowMs);
    const model = normalizeModel(stored.model, stored.mode, nowMs);
    assertPins(stored, computePins({ tenantId: stored.tenantId, actorUserId: stored.actorUserId,
      requestId, text, risk: storedRisk(stored), policy, grant, model }));
    return dispatchProvider(requestId, { text, policy, model });
  }

  function storedRisk(record) {
    // The pins already bind likelihood/impact; retries/approvals must re-present
    // the same values. A missing value fails closed instead of guessing.
    if (!record.risk || !Number.isInteger(record.risk.likelihood) || !Number.isInteger(record.risk.impact)) {
      throw new KernelError(409, 'GATEWAY_REEXECUTION_REQUIRED', 'لا يمكن إعادة بناء مدخلات المخاطر من السجل؛ أعد تقديم الطلب.');
    }
    return { likelihood: record.risk.likelihood, impact: record.risk.impact };
  }

  async function cancel(requestId, { actorUserId } = {}) {
    if (actorUserId) uuid(actorUserId, 'actorUserId');
    const record = store.update(state => {
      const current = state.records[requestId];
      if (!current) throw new KernelError(404, 'GATEWAY_REQUEST_NOT_FOUND', 'الطلب غير موجود.');
      if (current.state === 'CANCELLED') return current;
      if (TERMINAL_STATES.includes(current.state)) throw new KernelError(409, 'GATEWAY_STATE_INVALID', 'الطلب انتهى ولا يمكن إلغاؤه.');
      if (actorUserId && actorUserId !== current.actorUserId) throw new KernelError(403, 'GATEWAY_FORBIDDEN', 'لا تملك إلغاء هذا الطلب.');
      transition(current, 'CANCELLED', timestamp(), 'REQUEST_CANCELLED');
      appendEvidence(state, current, 'request.cancelled', { actorUserId: actorUserId ?? null });
      return current;
    });
    return (await emitOrFail(record, 'request.cancelled', { actorUserId: actorUserId ?? null })).record;
  }

  async function retry(requestId, input = {}) {
    const at = timestamp();
    const prepared = store.update(state => {
      const current = state.records[requestId];
      if (!current) throw new KernelError(404, 'GATEWAY_REQUEST_NOT_FOUND', 'الطلب غير موجود.');
      if (current.state !== 'FAILED' || current.failure?.retryable !== true || current.providerCalls !== 0) {
        throw new KernelError(409, 'GATEWAY_RETRY_NOT_ALLOWED', 'إعادة المحاولة مسموحة فقط لفشل قابل للإعادة بلا استدعاء مزود سابق.');
      }
      const text = inputText(input.text);
      const policy = normalizePolicy(input.policy);
      const nowMs = Date.parse(at);
      const grant = normalizeGrant(current.grant, current.mode, nowMs);
      const model = normalizeModel(current.model, current.mode, nowMs);
      const risk = storedRisk(current);
      const pins = computePins({ tenantId: current.tenantId, actorUserId: current.actorUserId, requestId, text,
        risk, policy, grant, model });
      assertPins(current, pins);
      current.failure = null; current.attempts += 1;
      sealRecord(current);
      return { record: current, text, risk, policy, model };
    });
    return evaluateAndDispatch(requestId, prepared);
  }

  return Object.freeze({ submit, decide, execute, approve: (requestId, input) => decide(requestId, { ...input, decision: 'APPROVE' }),
    reject: (requestId, input) => decide(requestId, { ...input, decision: 'REJECT' }),
    authorize: (input = {}) => authorizeGatewayRequest(input, { mode: resolvedMode, now: timestamp }),
    cancel, retry, status, verify, stats: () => Object.freeze({ providerCalls: calls, mode: resolvedMode }) });
}
