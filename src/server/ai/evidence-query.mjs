// R12.8.2-E — Deterministic natural-language evidence query parsing.
//
// Converts an authorized Arabic/English query into a small, validated filter
// object. The model is never involved and raw protocol/filter strings never
// reach SQL: buildEvidenceSearchSql maps only allowlisted enums to parameters.

import { KernelError } from '../kernel/core.mjs';

export const EVIDENCE_QUERY_VERSION = 'aigas-evidence-query-v1';

export const EVIDENCE_PRODUCTS = Object.freeze([
  'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel',
]);

export const EVIDENCE_EVENT_TYPES = Object.freeze([
  'trial.started', 'asset.created', 'firewall.checked', 'firewall.advisory.completed',
  'firewall.output_checked', 'assessment.created', 'assessment.advisory.completed',
  'approval.requested', 'approval.decided', 'approval.advisory.completed',
  'ledger.advisory.completed', 'secure_chat.preflight', 'secure_chat.dispatched',
  'secure_chat.completion', 'secure_chat.blocked_no_approved_model',
  'kernel.workflow.started', 'kernel.workflow.step', 'kernel.workflow.completed',
  'kernel.workflow.failed', 'kernel.workflow_summary.completed',
  'inference.attempted', 'inference.released', 'scenario.reviewed', 'scenario.policy_preflight',
]);

export const EVIDENCE_DECISIONS = Object.freeze([
  'ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK',
  'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'EXECUTED', 'PENDING',
]);

const PRODUCT_PREFIXES = Object.freeze({
  firewall: ['firewall.'],
  'risk-engine': ['assessment.', 'risk_engine.'],
  'human-gate': ['approval.'],
  ledger: ['ledger.'],
  'secure-chat': ['secure_chat.'],
  kernel: ['kernel.', 'inference.'],
});

const PRODUCT_TERMS = Object.freeze({
  firewall: /(?:جدار\s*الحماية|فايروول|firewall|\bfw\b)/i,
  'risk-engine': /(?:محرك\s*المخاطر|تقييم\s*المخاطر|مخاطر|\brisk[- ]?engine\b|\bassessment\b)/i,
  'human-gate': /(?:البوابة\s*البشرية|المراجعة\s*البشرية|موافقة|موافقات|مراجعة|اعتماد|human[- ]?gate|\bapproval\b)/i,
  ledger: /(?:سجل\s*الأدلة|سجل\s*التدقيق|دليل\s*تدقيق|ledger|\baudit\b)/i,
  'secure-chat': /(?:المحادثة\s*الآمنة|محادثة|شات|secure[- ]?chat|\bchat\b)/i,
  kernel: /(?:مسار\s*العمل|مسارات\s*العمل|الكيرنل|النواة|kernel|\bworkflow\b)/i,
});

const EVENT_TERMS = Object.freeze([
  [/فحص\s*جدار\s*الحماية|firewall[._ ]check/i, 'firewall.checked'],
  [/فحص\s*مخرجات\s*المحادثة|output[._ ]check/i, 'firewall.output_checked'],
  [/إنشاء\s*تقييم|assessment[._ ]created/i, 'assessment.created'],
  [/طلب\s*مراجعة|approval[._ ]requested/i, 'approval.requested'],
  [/قرار\s*مراجعة|approval[._ ]decided/i, 'approval.decided'],
  [/بدء\s*مسار|workflow[._ ]started/i, 'kernel.workflow.started'],
  [/انتقال\s*حالة|workflow[._ ]step/i, 'kernel.workflow.step'],
  [/اكتمال\s*مسار|workflow[._ ]completed/i, 'kernel.workflow.completed'],
  [/فشل\s*مسار|workflow[._ ]failed/i, 'kernel.workflow.failed'],
  [/فحص\s*أولي.*محادثة|chat[._ ]preflight/i, 'secure_chat.preflight'],
  [/إرسال\s*محادثة|chat[._ ]dispatched/i, 'secure_chat.dispatched'],
  [/اكتمال\s*(?:رد\s*)?المحادثة|chat[._ ]completion/i, 'secure_chat.completion'],
  [/حجز\s*محاولة|inference[._ ]attempted/i, 'inference.attempted'],
]);

const DECISION_TERMS = Object.freeze([
  [/(?:مرفوض|رفض|rejected)/i, 'REJECTED'],
  [/(?:موافق\s*عليه|معتمد|approved)/i, 'APPROVED'],
  [/(?:معلق|قيد\s*الانتظار|pending)/i, 'PENDING'],
  [/(?:منتهي|منتهية|expired)/i, 'EXPIRED'],
  [/(?:محجوب|حجب|block(?:ed)?)/i, 'BLOCK'],
  [/(?:منقح|تنقيح|redact(?:ed)?)/i, 'REDACT'],
  [/(?:تصعيد|escalat(?:e|ed))/i, 'ESCALATE'],
  [/(?:تحذير|warn(?:ing)?)/i, 'WARN'],
  [/(?:مسموح|سماح|allow(?:ed)?)/i, 'ALLOW'],
]);

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const DATE_RE = /\b(\d{4}-\d{2}-\d{2})\b/g;
const DAY_MS = 86400000;

function startOfUtcDay(ms) {
  const date = new Date(ms);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function iso(ms) {
  return new Date(ms).toISOString();
}

function timeRange(query, nowMs) {
  const dates = [...query.matchAll(DATE_RE)].map(match => Date.parse(`${match[1]}T00:00:00.000Z`))
    .filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  if (dates.length >= 2) {
    return { from: iso(dates[0]), to: iso(dates[dates.length - 1] + DAY_MS - 1) };
  }
  if (dates.length === 1) return { from: iso(dates[0]), to: iso(dates[0] + DAY_MS - 1) };
  if (/(?:اليوم|\btoday\b)/i.test(query)) {
    const start = startOfUtcDay(nowMs);
    return { from: iso(start), to: iso(start + DAY_MS - 1) };
  }
  if (/(?:أمس|\byesterday\b)/i.test(query)) {
    const start = startOfUtcDay(nowMs) - DAY_MS;
    return { from: iso(start), to: iso(start + DAY_MS - 1) };
  }
  if (/(?:آخر\s*(?:7|سبعة)\s*(?:أيام|يوم)|last\s*7\s*days|\bweek\b|هذا\s*الأسبوع)/i.test(query)) {
    const end = nowMs;
    return { from: iso(end - 7 * DAY_MS), to: iso(end) };
  }
  if (/(?:آخر\s*(?:30|ثلاثين)\s*(?:يوم|يوماً|يوما)|last\s*30\s*days|\bmonth\b|هذا\s*الشهر)/i.test(query)) {
    return { from: iso(nowMs - 30 * DAY_MS), to: iso(nowMs) };
  }
  return { from: null, to: null };
}

function parseLimit(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) return 50;
  return Math.min(Math.max(number, 1), 100);
}

// Pure parser. Input is a bounded string; output contains only allowlisted
// product/event/decision values, canonical ISO timestamps and UUIDs.
export function parseEvidenceQuery(input, { now = Date.now(), limit } = {}) {
  if (typeof input !== 'string') {
    throw new KernelError(400, 'INVALID_EVIDENCE_QUERY', 'نص البحث يجب أن يكون نصًا.');
  }
  const raw = input.trim().slice(0, 300);
  if (raw.length < 2) {
    throw new KernelError(400, 'INVALID_EVIDENCE_QUERY', 'اكتب استعلام بحث من حرفين على الأقل.');
  }
  const nowMs = typeof now === 'function' ? now() : Number(now);
  if (!Number.isFinite(nowMs)) throw new KernelError(400, 'INVALID_EVIDENCE_QUERY', 'مرجع الوقت غير صالح.');

  const products = EVIDENCE_PRODUCTS.filter(product => PRODUCT_TERMS[product].test(raw));
  const eventTypes = new Set(EVENT_TERMS.filter(([pattern]) => pattern.test(raw)).map(([, type]) => type));
  for (const match of raw.matchAll(/\b[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+\b/gi)) {
    const type = match[0].toLowerCase();
    if (EVIDENCE_EVENT_TYPES.includes(type)) eventTypes.add(type);
  }
  const decisions = EVIDENCE_DECISIONS.filter(decision => new RegExp(`\\b${decision}\\b`, 'i').test(raw));
  for (const [pattern, decision] of DECISION_TERMS) {
    if (pattern.test(raw) && !decisions.includes(decision)) decisions.push(decision);
  }
  const uuids = [...new Set((raw.match(new RegExp(UUID_RE.source, 'gi')) ?? []).map(value => value.toLowerCase()))];
  const workflowId = uuids.length && /(?:مسار|workflow|kernel)/i.test(raw) ? uuids[0] : null;
  const referenceId = !workflowId && uuids.length === 1 ? uuids[0] : null;
  const correlationId = uuids.length > 1 ? uuids[0] : null;
  const range = timeRange(raw, nowMs);
  const filters = Object.freeze({
    products: Object.freeze(products),
    eventTypes: Object.freeze([...eventTypes]),
    decisions: Object.freeze(decisions),
    workflowId,
    referenceId,
    correlationId,
    from: range.from,
    to: range.to,
  });
  const hasFilter = products.length > 0 || eventTypes.size > 0 || decisions.length > 0
    || workflowId || referenceId || correlationId || range.from || range.to;
  if (!hasFilter) {
    throw new KernelError(400, 'EVIDENCE_QUERY_UNRECOGNIZED',
      'لم أتعرف على مرشح بحث مسموح. جرّب منتجًا أو نوع حدث أو حالة قرار أو نطاق تاريخ مثل «أحداث اليوم».');
  }
  return Object.freeze({
    contract: EVIDENCE_QUERY_VERSION,
    normalizedQuery: raw,
    filters,
    limit: parseLimit(limit),
    parser: 'DETERMINISTIC_ALLOWLIST',
    modelUsed: false,
  });
}

function addParam(params, value) {
  params.push(value);
  return `$${params.length}`;
}

// Builds one parameterized query. Raw user text is never interpolated; only
// constants and JSONB values selected by the allowlisted parser are bound.
export function buildEvidenceSearchSql({ tenantId, plan } = {}) {
  if (typeof tenantId !== 'string' || !tenantId.trim()) {
    throw new KernelError(401, 'EVIDENCE_SCOPE_REQUIRED', 'بحث الأدلة يتطلب نطاق مستأجر موثوقًا.');
  }
  if (!plan || plan.contract !== EVIDENCE_QUERY_VERSION) {
    throw new KernelError(400, 'INVALID_EVIDENCE_QUERY', 'خطة البحث عن الأدلة غير صالحة.');
  }
  const f = plan.filters;
  const params = [tenantId];
  const where = ['tenant_id = $1'];
  if (f.products.length) {
    const prefixes = [...new Set(f.products.flatMap(product => PRODUCT_PREFIXES[product] ?? []))].map(prefix => `${prefix}%`);
    if (prefixes.length) where.push(`event_type LIKE ANY(${addParam(params, prefixes)}::text[])`);
    where.push(`payload->>'product' = ANY(${addParam(params, f.products)}::text[])`);
    // Either a matching event namespace OR an event carrying the product field.
    const prefixClause = where.splice(where.length - 2, 2);
    where.push(`(${prefixClause.join(' OR ')})`);
  }
  if (f.eventTypes.length) where.push(`event_type = ANY(${addParam(params, f.eventTypes)}::text[])`);
  if (f.decisions.length) {
    const decisions = addParam(params, f.decisions);
    where.push(`(payload->>'decision' = ANY(${decisions}::text[]) OR payload->>'status' = ANY(${decisions}::text[]) OR payload->>'action' = ANY(${decisions}::text[]))`);
  }
  if (f.workflowId) where.push(`payload->>'workflow_id' = ${addParam(params, f.workflowId)}`);
  if (f.referenceId) {
    const ref = addParam(params, f.referenceId);
    where.push(`(id::text = ${ref} OR payload->>'workflow_id' = ${ref} OR payload->>'approval_id' = ${ref} OR payload->>'assessment_id' = ${ref} OR payload->>'correlation_id' = ${ref})`);
  }
  if (f.correlationId) where.push(`payload->>'correlation_id' = ${addParam(params, f.correlationId)}`);
  if (f.from) where.push(`created_at >= ${addParam(params, f.from)}::timestamptz`);
  if (f.to) where.push(`created_at <= ${addParam(params, f.to)}::timestamptz`);
  const limit = addParam(params, parseLimit(plan.limit));
  const sql = `SELECT id, sequence_no, event_type, payload, hash, previous_hash, created_by, created_at
    FROM public.aigas_trial_ledger
    WHERE ${where.join(' AND ')}
    ORDER BY sequence_no ASC
    LIMIT ${limit}`;
  return Object.freeze({ sql, params: Object.freeze(params) });
}

export function evidenceQueryManifest() {
  return Object.freeze({
    contract: EVIDENCE_QUERY_VERSION,
    modelUsed: false,
    products: EVIDENCE_PRODUCTS,
    eventTypes: EVIDENCE_EVENT_TYPES,
    decisions: EVIDENCE_DECISIONS,
    filters: ['products', 'eventTypes', 'decisions', 'workflowId', 'referenceId', 'correlationId', 'from', 'to'],
    interpolation: 'NONE_PARAMETERIZED_ONLY',
  });
}
