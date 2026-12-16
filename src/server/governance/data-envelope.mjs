// T20 — Approved processing envelope, minimization, retention and DSR.
//
// This module is a registry, not a certificate. Every data class is
// NOT_APPROVED until an owner decision and a separate specialist sign-off exist
// with an unexpired review. A configured provider, API key, region string or
// marketing page can never flip a state here: only evidence references can.
//
// Observed deployment evidence (2026-12-01, read-only):
//   - render.yaml pins `region: ohio` for the web service.
//   - docs/DATA-PRIVACY-AND-SECURITY.md records the Neon project on
//     `aws-us-east-2` (Ohio).
// Neither is a Saudi residency claim, and neither proves where backups,
// subprocessors or AI providers process data. Those stay NOT_VERIFIED.

import { createHash } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';

export const ENVELOPE_VERSION = 'aigas-processing-envelope-v1';
export const ENVELOPE_DOCUMENT = 'docs/DATA-PROCESSING-ENVELOPE.md';
export const ENVELOPE_SIGNOFF_DOCUMENT = 'docs/DATA-ENVELOPE-SIGNOFF.md';

// The project default is in-Kingdom processing unless a specialist approves a
// transfer. "Default" is a policy target, not an installed datacentre.
export const PROJECT_RESIDENCY_DEFAULT = Object.freeze({
  key: 'KSA_IN_KINGDOM_DEFAULT',
  label: 'معالجة داخل المملكة افتراضًا',
  observedRegion: 'ohio (aws-us-east-2)',
  installed: false,
  evidenceRef: null,
});

export const PROVIDERS = Object.freeze({
  'operator-channel': Object.freeze({ role: 'CONTACT_CHANNEL', region: 'NOT_VERIFIED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'google-analytics': Object.freeze({ role: 'ANALYTICS_PROCESSOR', region: 'NOT_VERIFIED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'sentry-posthog': Object.freeze({ role: 'OBSERVABILITY_PROCESSOR', region: 'NOT_VERIFIED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'neon-auth': Object.freeze({ role: 'IDENTITY_PROCESSOR', region: 'ohio (aws-us-east-2)', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'neon-postgres': Object.freeze({ role: 'DATA_PROCESSOR', region: 'ohio (aws-us-east-2)', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'neon-backup': Object.freeze({ role: 'BACKUP_PROCESSOR', region: 'NOT_VERIFIED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'render': Object.freeze({ role: 'HOSTING_PROCESSOR', region: 'ohio', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'cloudflare': Object.freeze({ role: 'EDGE_PROCESSOR', region: 'NOT_VERIFIED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'groq': Object.freeze({ role: 'AI_PROCESSOR', region: 'NOT_VERIFIED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'ollama-operator': Object.freeze({ role: 'AI_PROCESSOR_SELF_HOSTED', region: 'OPERATOR_DECLARED', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_VERIFIED' }),
  'in-process': Object.freeze({ role: 'NONE', region: 'process-memory', subprocessors: Object.freeze([]), subprocessorsStatus: 'NOT_APPLICABLE' }),
});

const pendingRetention = Object.freeze({
  periodDays: null,
  basis: 'PENDING_APPROVAL',
  deletion: 'NO_MECHANISM',
  evidenceRef: null,
});

const pendingApproval = Object.freeze({
  state: 'NOT_APPROVED',
  ownerDecisionRef: null,
  specialistSignoffRef: null,
  approvedAt: null,
  reviewDue: null,
  revokedAt: null,
});

const pendingNoTraining = Object.freeze({ required: false, state: 'NOT_CLAIMED', evidenceRef: null });
const pendingCustody = Object.freeze({ required: 'NONE', state: 'NOT_REQUIRED', evidenceRef: null });
const pendingTransfer = Object.freeze({ outsideProjectDefault: true, mechanism: null, approvalRef: null });

const define = (key, label, purpose, category, provider, allowedFields, overrides = {}) => Object.freeze({
  key,
  label,
  purpose,
  category,
  provider,
  allowedFields: Object.freeze(allowedFields),
  retention: overrides.retention ?? pendingRetention,
  noTraining: overrides.noTraining ?? pendingNoTraining,
  custody: overrides.custody ?? pendingCustody,
  transfer: overrides.transfer ?? pendingTransfer,
  approval: overrides.approval ?? pendingApproval,
  dsr: Object.freeze(overrides.dsr ?? { export: true, delete: true }),
});

export const ENVELOPE = Object.freeze({
  SITE_INQUIRY: define('SITE_INQUIRY', 'استفسار الموقع', 'الرد على استفسار عام دون تخزين في التطبيق', 'PERSONAL_DATA', 'operator-channel',
    ['replyChannel', 'draft', 'productInterest']),
  ANALYTICS_EVENTS: define('ANALYTICS_EVENTS', 'أحداث القياس', 'قياس استخدام الصفحات العامة', 'PSEUDONYMOUS_TELEMETRY', 'google-analytics',
    ['eventName', 'pagePath', 'elementType', 'section', 'linkCategory', 'utmSource', 'utmMedium', 'utmCampaign', 'utmContent']),
  OBSERVABILITY_SIGNALS: define('OBSERVABILITY_SIGNALS', 'إشارات المراقبة', 'رصد أخطاء التشغيل دون محتوى', 'OPERATIONAL_METADATA', 'sentry-posthog',
    ['signalType', 'section', 'statusCode', 'errorCode', 'environment', 'release', 'randomEventId']),
  ACCOUNT_IDENTITY: define('ACCOUNT_IDENTITY', 'هوية الحساب', 'مصادقة المستخدم وعضوية المساحة', 'PERSONAL_DATA', 'neon-auth',
    ['userId', 'tenantId', 'role', 'sessionId']),
  TENANT_OPERATIONAL_METADATA: define('TENANT_OPERATIONAL_METADATA', 'بيانات تشغيل الوكلاء', 'تشغيل الخطوات والأدوات والموافقات', 'OPERATIONAL_METADATA', 'neon-postgres',
    ['tenantId', 'runId', 'agentKey', 'step', 'status', 'model', 'tokens', 'latencyMs', 'correlationId']),
  AGENT_MEMORY: define('AGENT_MEMORY', 'ذاكرة الوكلاء', 'سياق دائم موافق عليه ومنقح', 'PERSONAL_DATA', 'neon-postgres',
    ['tenantId', 'userId', 'agentKey', 'scope', 'memoryKey', 'digest', 'version', 'expiresAt', 'source']),
  LEDGER_METADATA: define('LEDGER_METADATA', 'بيانات سجل الأدلة', 'سلسلة أدلة قابلة للتحقق', 'OPERATIONAL_METADATA', 'neon-postgres',
    ['tenantId', 'eventId', 'action', 'actorId', 'digest', 'previousDigest', 'createdAt']),
  SECURE_CHAT_TRANSIENT: define('SECURE_CHAT_TRANSIENT', 'محادثة مؤقتة', 'معالجة رسالة دون حفظ متن', 'CONTENT', 'in-process',
    ['correlationId', 'mode', 'model', 'inputTokens', 'outputTokens', 'totalTokens'],
    { retention: Object.freeze({ periodDays: 0, basis: 'PROCESS_MEMORY_ONLY', deletion: 'PROCESS_EXIT', evidenceRef: null }) }),
  PROVIDER_PROMPT_PAYLOAD: define('PROVIDER_PROMPT_PAYLOAD', 'حمولة مزوّد الذكاء الاصطناعي', 'إرسال محتوى منقح إلى مزوّد معتمد', 'CONTENT', 'groq',
    ['messages', 'model', 'maxOutputTokens', 'correlationId'],
    {
      noTraining: Object.freeze({ required: true, state: 'NOT_APPROVED', evidenceRef: null }),
      custody: Object.freeze({ required: 'KMS_OR_HSM', state: 'NOT_APPROVED', evidenceRef: null }),
    }),
  // R12.7 — narrowly scoped remote synthetic class. It exists so the active
  // Groq provider can run registry-rendered synthetic scenarios without reusing
  // the customer-payload class, which stays NOT_APPROVED. The owner directive
  // dated 2026-12-16 authorizes synthetic-only Groq processing under the
  // APPROVED_OWNER_DIRECTIVE state; the missing specialist sign-off for remote
  // transfer is recorded as a control gap, never hidden. Customer payload
  // cannot use this class, and no credential or configuration value can open
  // PROVIDER_PROMPT_PAYLOAD.
  SYNTHETIC_REMOTE_INFERENCE: define('SYNTHETIC_REMOTE_INFERENCE', 'استدلال اصطناعي خارجي', 'تشغيل سيناريو اصطناعي من السجل على مزوّد خارجي معتمد', 'SYNTHETIC_CONTENT', 'groq',
    ['scenarioId', 'product', 'operation', 'promptVersion', 'messages', 'model', 'correlationId', 'inferenceId'],
    {
      approval: Object.freeze({
        state: 'APPROVED_OWNER_DIRECTIVE',
        ownerDecisionRef: 'BRIGHT-AI-OWNER-DIRECTIVE-R12.7-GROQ-2026-12-16',
        specialistSignoffRef: null,
        specialistSignoffStatus: 'NOT_RECORDED_FOR_REMOTE_TRANSFER',
        approvedAt: '2026-12-16',
        reviewDue: '2027-03-31T00:00:00Z',
        revokedAt: null,
      }),
      retention: Object.freeze({
        periodDays: 30,
        basis: 'PROVIDER_SERVICES_AGREEMENT',
        deletion: 'PROVIDER_ACCOUNT_RETENTION',
        evidenceRef: 'https://console.groq.com/docs/your-data',
      }),
      noTraining: Object.freeze({
        required: true, state: 'APPROVED',
        evidenceRef: 'https://console.groq.com/docs/legal/services-agreement#4.2',
      }),
      transfer: Object.freeze({
        outsideProjectDefault: true,
        mechanism: 'TLS_SYNTHETIC_ONLY',
        approvalRef: 'BRIGHT-AI-OWNER-DIRECTIVE-R12.7-GROQ-2026-12-16',
      }),
    }),
  BACKUP_SNAPSHOT: define('BACKUP_SNAPSHOT', 'نسخة احتياطية', 'استعادة الكوارث', 'PERSONAL_DATA', 'neon-backup',
    ['snapshotId', 'tenantScope', 'createdAt'],
    {
      dsr: Object.freeze({
        export: false, exportReason: 'BACKUP_EXPORT_REQUIRES_OPERATOR_RUNBOOK',
        delete: false, deleteReason: 'BACKUP_RETENTION_UNTIL_EXPIRY',
      }),
    }),
});

export const DATA_CLASSES = Object.freeze(Object.keys(ENVELOPE));

export const isDataClass = key => typeof key === 'string' && Object.hasOwn(ENVELOPE, key);

export function envelopeFor(dataClass) {
  if (!isDataClass(dataClass)) throw new KernelError(400, 'UNKNOWN_DATA_CLASS', 'فئة بيانات غير معروفة.');
  return ENVELOPE[dataClass];
}

const reason = code => code;

// Pure decision for an arbitrary envelope entry. Exported so a proposed or
// historical entry can be tested without mutating the frozen registry.
export function evaluateEnvelopeEntry(entry, { now = Date.now(), operation = 'PROCESS' } = {}) {
  const approval = entry?.approval ?? {};
  const reasons = [];
  const controlGaps = [];
  const ownerDirective = approval.state === 'APPROVED_OWNER_DIRECTIVE' && entry?.category === 'SYNTHETIC_CONTENT';
  if (approval.state !== 'APPROVED' && !ownerDirective) reasons.push('ENVELOPE_NOT_APPROVED');
  if (approval.state === 'REVOKED' || approval.revokedAt != null) reasons.push('ENVELOPE_REVOKED');
  if (approval.state === 'APPROVED' || ownerDirective) {
    const start = Date.parse(approval.approvedAt ?? '');
    if (!Number.isFinite(now) || !Number.isFinite(start) || now < start) reasons.push('ENVELOPE_NOT_APPROVED');
  }
  if ((approval.state === 'APPROVED' || ownerDirective) && !approval.ownerDecisionRef) reasons.push('OWNER_DECISION_REF_MISSING');
  if (approval.state === 'APPROVED' && !approval.specialistSignoffRef) reasons.push('SPECIALIST_SIGNOFF_MISSING');
  if (ownerDirective && !approval.specialistSignoffRef) controlGaps.push('SPECIALIST_SIGNOFF_NOT_RECORDED_FOR_REMOTE_TRANSFER');
  if (approval.state === 'APPROVED_OWNER_DIRECTIVE' && !ownerDirective) reasons.push('ENVELOPE_NOT_APPROVED');
  if (approval.state === 'APPROVED' || ownerDirective) {
    const due = Date.parse(approval.reviewDue ?? '');
    if (!Number.isFinite(due)) reasons.push('REVIEW_DUE_MISSING');
    else if (due <= now) reasons.push('REVIEW_OVERDUE');
  }
  const retention = entry?.retention ?? {};
  if (!Number.isSafeInteger(retention.periodDays) && retention.deletion !== 'PROCESS_EXIT') reasons.push('RETENTION_NOT_APPROVED');
  const transfer = entry?.transfer ?? {};
  if (transfer.outsideProjectDefault && !transfer.approvalRef) reasons.push('TRANSFER_APPROVAL_MISSING');
  const training = entry?.noTraining ?? {};
  if (training.required && !(training.state === 'APPROVED' && training.evidenceRef)) reasons.push('NO_TRAINING_EVIDENCE_MISSING');
  const custody = entry?.custody ?? {};
  if (custody.required !== 'NONE' && !(custody.state === 'APPROVED' && custody.evidenceRef)) reasons.push('KEY_CUSTODY_EVIDENCE_MISSING');
  return Object.freeze({
    allowed: reasons.length === 0,
    reasons: Object.freeze(reasons),
    controlGaps: Object.freeze(controlGaps),
    operation,
    entryVersion: entry?.version ?? null,
  });
}

// A single deterministic decision for one operation on one data class. The
// caller must treat `allowed:false` as a hard stop; there is no "warn" state.
export function evaluateEnvelope({ dataClass, operation = 'PROCESS', now = Date.now() } = {}) {
  if (!isDataClass(dataClass)) {
    return Object.freeze({ dataClass, operation, allowed: false, reasons: Object.freeze([reason('UNKNOWN_DATA_CLASS')]), version: ENVELOPE_VERSION, document: ENVELOPE_DOCUMENT });
  }
  const entry = ENVELOPE[dataClass];
  const decision = evaluateEnvelopeEntry(entry, { now, operation });
  return Object.freeze({
    dataClass,
    operation,
    allowed: decision.allowed,
    reasons: decision.reasons,
    controlGaps: decision.controlGaps ?? Object.freeze([]),
    version: ENVELOPE_VERSION,
    document: ENVELOPE_DOCUMENT,
    signoffDocument: ENVELOPE_SIGNOFF_DOCUMENT,
    approvalState: entry.approval.state,
  });
}

export function assertProcessingAllowed(input) {
  const decision = evaluateEnvelope(input);
  if (!decision.allowed) {
    throw new KernelError(403, 'PROCESSING_ENVELOPE_NOT_APPROVED', 'لا توجد موافقة معالجة سارية لهذه الفئة؛ العملية موقوفة.', 'temporarily unavailable');
  }
  return decision;
}

// Residency is a claim only when an approved envelope carries a transfer
// decision. Otherwise the public text stays "not established".
export function residencyDecision(dataClass) {
  const entry = envelopeFor(dataClass);
  const decided = entry.approval.state === 'APPROVED' && Boolean(entry.transfer.approvalRef);
  const inside = decided && entry.transfer.outsideProjectDefault === false;
  return Object.freeze({
    state: !decided ? 'NOT_ESTABLISHED' : inside ? 'IN_PROJECT_DEFAULT_REGION' : 'TRANSFER_APPROVED',
    observedRegion: entry.provider ? PROVIDERS[entry.provider]?.region ?? 'NOT_VERIFIED' : 'NOT_VERIFIED',
    publicClaim: decided ? (inside ? 'معالجة داخل المنطقة المعتمدة' : 'نقل معتمد خارج المنطقة الافتراضية') : null,
    evidenceRef: decided ? entry.transfer.approvalRef : null,
  });
}

export function noTrainingDecision(dataClass) {
  const entry = envelopeFor(dataClass);
  if (!entry.noTraining.required) return Object.freeze({ required: false, state: 'NOT_REQUIRED', publicClaim: null, evidenceRef: null });
  const proven = entry.noTraining.state === 'APPROVED' && Boolean(entry.noTraining.evidenceRef) && entry.approval.state === 'APPROVED';
  return Object.freeze({
    required: true,
    state: proven ? 'DOCUMENTED' : 'NOT_PROVEN',
    publicClaim: proven ? 'ممنوع تدريب المزود على محتوى العملاء بموجب مستند معتمد' : null,
    evidenceRef: proven ? entry.noTraining.evidenceRef : null,
  });
}

// Minimization is an allowlist, not a redaction pass. Unknown fields are
// dropped and reported so a caller cannot persist an unreviewed payload.
export function minimizeRecord(dataClass, record = {}) {
  const entry = envelopeFor(dataClass);
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new KernelError(400, 'INVALID_RECORD_SHAPE', 'سجل التقليل يجب أن يكون كائنًا.');
  }
  const allowed = new Set(entry.allowedFields);
  const value = {};
  const dropped = [];
  for (const [key, item] of Object.entries(record)) {
    if (allowed.has(key)) value[key] = item;
    else dropped.push(key);
  }
  return Object.freeze({ dataClass, value: Object.freeze(value), dropped: Object.freeze(dropped.sort()), minimized: dropped.length > 0, version: ENVELOPE_VERSION });
}

// Retention evaluation never guesses a period. A missing approved period is a
// distinct state so a UI or job cannot render it as "kept for N days".
export function retentionFor(entry, { storedAt, now = Date.now(), legalHold = false } = {}) {
  const periodDays = entry?.retention?.periodDays;
  const deletion = entry?.retention?.deletion;
  if (legalHold) return Object.freeze({ state: 'LEGAL_HOLD', deletionBlocked: true, periodDays: Number.isSafeInteger(periodDays) ? periodDays : null });
  const start = Date.parse(storedAt ?? '');
  if (!Number.isFinite(start)) return Object.freeze({ state: 'INVALID_TIMESTAMP', deletionBlocked: true, periodDays: Number.isSafeInteger(periodDays) ? periodDays : null });
  if (!Number.isSafeInteger(periodDays)) return Object.freeze({ state: 'NO_APPROVED_RETENTION', deletionBlocked: true, periodDays: null });
  if (periodDays === 0) return Object.freeze({ state: deletion === 'PROCESS_EXIT' ? 'PROCESS_MEMORY_ONLY' : 'DUE_FOR_DELETION', deletionBlocked: deletion === 'PROCESS_EXIT', periodDays: 0 });
  const due = start + periodDays * 86400000;
  return Object.freeze({ state: now >= due ? 'DUE_FOR_DELETION' : 'WITHIN_RETENTION', deletionBlocked: false, periodDays, dueAt: new Date(due).toISOString() });
}

export function retentionState(dataClass, { storedAt, now = Date.now(), legalHold = false } = {}) {
  return Object.freeze({ dataClass, ...retentionFor(envelopeFor(dataClass), { storedAt, now, legalHold }) });
}

// Public claim rows. Anything without an approved evidence reference renders as
// "not established"; the marketing pages consume this instead of free text.
export function publicEnvelopeClaims() {
  return Object.freeze(DATA_CLASSES.map(dataClass => {
    const entry = ENVELOPE[dataClass];
    const residency = residencyDecision(dataClass);
    const training = noTrainingDecision(dataClass);
    // A synthetic directive is not a signed customer processing decision.
    const approved = entry.approval.state === 'APPROVED' && evaluateEnvelope({dataClass}).allowed;
    const retention = approved && Number.isSafeInteger(entry.retention.periodDays) ? entry.retention.periodDays : null;
    return Object.freeze({
      dataClass,
      label: entry.label,
      purpose: entry.purpose,
      provider: entry.provider,
      observedRegion: residency.observedRegion,
      subprocessorsStatus: PROVIDERS[entry.provider]?.subprocessorsStatus ?? 'NOT_VERIFIED',
      retention,
      retentionLabel: retention !== null ? `${entry.retention.periodDays} يومًا` : 'غير معتمد',
      deletion: entry.retention.deletion,
      noTraining: (approved && training.publicClaim) || 'غير مثبت',
      residency: (approved && residency.publicClaim) || 'غير مثبت',
      approval: approved ? 'APPROVED' : entry.approval.state === 'REVOKED' || entry.approval.revokedAt ? 'REVOKED' : 'NOT_APPROVED',
      syntheticOnly: entry.approval.state === 'APPROVED_OWNER_DIRECTIVE' && evaluateEnvelope({dataClass}).allowed,
    });
  }));
}

// Canonical JSON + SHA-256 gives DSR receipts a deterministic digest that a
// second party can recompute without trusting this process.
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(key => value[key] !== undefined)
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const receiptDigest = receipt => createHash('sha256').update(canonicalJson(receipt), 'utf8').digest('hex');

const requireRef = (value, code) => {
  if (typeof value !== 'string' || !value.trim()) throw new KernelError(400, code, 'مرجع مطلوب غير موجود.');
  return value.trim();
};

// In-memory DSR store used by tests and by adapters that mirror this interface.
// Reads are always tenant-scoped first; a subject reference alone is never
// enough to cross a tenant boundary.
export function createDsrStore({ now = () => new Date() } = {}) {
  const rows = [];
  const iso = value => new Date(value ?? now()).toISOString();
  return Object.freeze({
    put({ tenantId, subjectRef, dataClass, recordId, value = {}, storedAt } = {}) {
      envelopeFor(dataClass);
      rows.push(Object.freeze({
        tenantId: requireRef(tenantId, 'DSR_TENANT_REQUIRED'),
        subjectRef: requireRef(subjectRef, 'DSR_SUBJECT_REQUIRED'),
        dataClass,
        recordId: requireRef(recordId, 'DSR_RECORD_REQUIRED'),
        value: Object.freeze({ ...value }),
        storedAt: iso(storedAt),
      }));
      return true;
    },
    query({ tenantId, subjectRef } = {}) {
      return rows.filter(row => row.tenantId === tenantId && row.subjectRef === subjectRef).map(row => structuredClone(row));
    },
    deleteWhere({ tenantId, subjectRef, dataClasses } = {}) {
      const allowed = new Set(dataClasses);
      const counts = new Map();
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        const row = rows[index];
        if (row.tenantId === tenantId && row.subjectRef === subjectRef && allowed.has(row.dataClass)) {
          counts.set(row.dataClass, (counts.get(row.dataClass) ?? 0) + 1);
          rows.splice(index, 1);
        }
      }
      return counts;
    },
    size: () => rows.length,
  });
}

const verifiedIdentity = verification => {
  if (verification?.method !== 'VERIFIED_IDENTITY' || !verification?.evidenceRef) {
    throw new KernelError(403, 'DSR_VERIFICATION_REQUIRED', 'يلزم التحقق من هوية صاحب البيانات قبل التصدير أو الحذف.');
  }
  return verification.evidenceRef;
};

export function createDsrService({ store, now = () => new Date() } = {}) {
  if (!store || typeof store.query !== 'function' || typeof store.deleteWhere !== 'function') {
    throw new KernelError(500, 'DSR_STORE_INVALID', 'مخزن طلبات أصحاب البيانات غير مهيأ.');
  }
  const stamp = () => new Date(now()).toISOString();

  // Export is complete only when every data class present for the subject is
  // exportable. Backups are reported as a gap instead of being implied.
  function exportSubject({ tenantId, subjectRef, verification } = {}) {
    const verificationRef = verifiedIdentity(verification);
    const rows = store.query({ tenantId: requireRef(tenantId, 'DSR_TENANT_REQUIRED'), subjectRef: requireRef(subjectRef, 'DSR_SUBJECT_REQUIRED') });
    const items = [];
    const gaps = [];
    for (const dataClass of DATA_CLASSES) {
      const matched = rows.filter(row => row.dataClass === dataClass);
      const support = ENVELOPE[dataClass].dsr;
      if (!support.export) {
        if (matched.length) gaps.push({ dataClass, reason: support.exportReason });
        continue;
      }
      if (matched.length) items.push({ dataClass, count: matched.length, records: matched.map(row => row.value) });
    }
    const body = { kind: 'DSR_EXPORT', version: ENVELOPE_VERSION, document: ENVELOPE_DOCUMENT, tenantId, subjectRef, verificationRef, generatedAt: stamp(), complete: gaps.length === 0, items, gaps };
    return Object.freeze({ ...body, receiptId: `dsr-export-${receiptDigest(body).slice(0, 16)}`, digest: receiptDigest(body) });
  }

  // Erasure is all-or-nothing per legal hold. Deletable classes are removed;
  // classes with no delete mechanism are reported as retained with a reason, so
  // a receipt never claims "fully erased" when a backup copy still exists.
  function eraseSubject({ tenantId, subjectRef, verification, legalHold = false } = {}) {
    const verificationRef = verifiedIdentity(verification);
    const tenant = requireRef(tenantId, 'DSR_TENANT_REQUIRED');
    const subject = requireRef(subjectRef, 'DSR_SUBJECT_REQUIRED');
    const base = { kind: 'DSR_ERASE', version: ENVELOPE_VERSION, document: ENVELOPE_DOCUMENT, tenantId: tenant, subjectRef: subject, verificationRef, executedAt: stamp() };
    if (legalHold) {
      const blocked = { ...base, erased: false, reason: 'LEGAL_HOLD', deleted: [], retained: [] };
      return Object.freeze({ ...blocked, receiptId: `dsr-erase-${receiptDigest(blocked).slice(0, 16)}`, digest: receiptDigest(blocked) });
    }
    const deletable = DATA_CLASSES.filter(dataClass => ENVELOPE[dataClass].dsr.delete);
    const retained = DATA_CLASSES.filter(dataClass => !ENVELOPE[dataClass].dsr.delete)
      .map(dataClass => ({ dataClass, reason: ENVELOPE[dataClass].dsr.deleteReason ?? 'NO_DELETE_MECHANISM' }));
    const counts = store.deleteWhere({ tenantId: tenant, subjectRef: subject, dataClasses: deletable });
    const deleted = [...counts.entries()].map(([dataClass, count]) => ({ dataClass, count })).sort((a, b) => a.dataClass.localeCompare(b.dataClass));
    const body = { ...base, erased: true, reason: null, deleted, retained };
    return Object.freeze({ ...body, receiptId: `dsr-erase-${receiptDigest(body).slice(0, 16)}`, digest: receiptDigest(body) });
  }

  function verifyReceipt(receipt) {
    if (!receipt || typeof receipt !== 'object' || typeof receipt.digest !== 'string') return false;
    const { receiptId, digest, ...body } = receipt;
    return Boolean(receiptId) && receiptDigest(body) === digest;
  }

  return Object.freeze({ exportSubject, eraseSubject, verifyReceipt, describe: () => Object.freeze({ version: ENVELOPE_VERSION, document: ENVELOPE_DOCUMENT, signoff: ENVELOPE_SIGNOFF_DOCUMENT, classes: DATA_CLASSES }) });
}
