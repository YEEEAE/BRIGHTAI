// R12.7 — Unified Intelligence Output Contract v1.
//
// Every AI-assisted response from the five products is wrapped in one
// server-owned envelope. The model never owns identifiers, authorization,
// token/latency measurements, ledger hashes or evidence authenticity: those
// fields are copied from the validated inference receipt and the ledger row
// that was actually appended by the server.
//
// The model output itself is untrusted data. This module maps per-operation
// validated fields into the `ai_output` allowlist and rejects any nested key
// that would let a provider claim authority or invent measurements.

import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { buildRichOutput, richBlockSchema, richOutputSchema, RICH_STATUSES } from './rich-output.mjs';

export const INTELLIGENCE_CONTRACT_VERSION = '1.0';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

// Keys (normalized: lowercase, alphanumerics only) a model-provided value must
// never carry. Schema validation already rejects unknown keys for structured
// operations; this guard is defense in depth for any future operation or free
// text JSON drift.
export const FORBIDDEN_AUTHORITY_KEYS = Object.freeze([
  'tenantid', 'workspaceid', 'userid', 'actorid', 'sessionid',
  'permissions', 'permission', 'role', 'authorization', 'authorized', 'authorize',
  'decision', 'finaldecision', 'policydecision', 'approvalstatus', 'approved', 'rejected',
  'workflowid', 'workflowstate', 'status',
  'ledgerhash', 'previoushash', 'hash', 'verified', 'verificationresult', 'integrityverified',
  'evidenceauthenticity', 'evidenceauthoritative', 'receiptid', 'ledgerreference',
  'tokenusage', 'inputtokens', 'outputtokens', 'totaltokens', 'latencyms',
  'confidence', 'confidencescore', 'confidencelevel', 'probability', 'probabilityscore',
]);

const normalizeKey = key => String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
const forbidden = new Set(FORBIDDEN_AUTHORITY_KEYS);
const allowedReasonCode = /^[A-Z][A-Z0-9_.:-]{1,60}$/;

const stringList = (maxItems, maxLength) => z.array(z.string().trim().min(1).max(maxLength)).max(maxItems);

const KNOWLEDGE_ID = /^[A-Z0-9][A-Z0-9.-]{2,80}$/;
const PRODUCTS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'];

export const aiOutputSchema = z.strictObject({
  summary_ar: z.string().trim().min(1).max(1200),
  findings: stringList(20, 500),
  reason_codes: z.array(z.string().regex(allowedReasonCode)).max(20),
  recommendations: stringList(10, 600),
  limitations: stringList(10, 400),
  evidence_references: z.array(z.string().trim().min(1).max(200)).max(20),
  rich_blocks: z.array(richBlockSchema).max(10).optional(),
  // R12.8.2-D structured intelligence fields. Authority and decision effect are
  // server-owned constants; the model never provides them.
  authority: z.literal('ADVISORY_ONLY').optional(),
  decision_effect: z.literal('NONE').optional(),
  knowledge_references: z.array(z.string().regex(KNOWLEDGE_ID)).max(20).optional(),
  missing_information: stringList(10, 400).optional(),
  assumptions: stringList(10, 400).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  related_operations: z.array(z.strictObject({
    product: z.enum(PRODUCTS),
    operation: z.string().trim().min(1).max(120),
  })).max(10).optional(),
});

const nullableString = value => typeof value === 'string' && value.trim().length > 0;
const nullableMeasure = value => Number.isSafeInteger(value) && value >= 0;

export const intelligenceOutputContractSchema = z.strictObject({
  schema_version: z.literal(INTELLIGENCE_CONTRACT_VERSION),
  operation_id: uuid,
  correlation_id: uuid,
  workflow_id: uuid.nullable(),
  product: z.enum(PRODUCTS),
  operation: z.string().trim().min(1).max(120),
  status: z.enum(['COMPLETED', 'BLOCKED', 'FAILED', 'PENDING_REVIEW']),
  authority: z.literal('ADVISORY_ONLY'),
  decision_effect: z.literal('NONE'),
  deterministic_result: z.record(z.string(), z.unknown()),
  ai_output: aiOutputSchema,
  rich_output: richOutputSchema,
  policy: z.strictObject({
    decision: z.string().trim().min(1).max(120),
    policy_version: z.string().trim().min(1).max(160),
    requires_human_review: z.boolean(),
  }),
  inference: z.strictObject({
    provider: z.string().trim().min(1).max(60),
    model: z.string().trim().min(1).max(160),
    inference_id: uuid,
    latency_ms: z.number().int().nonnegative().nullable(),
    input_tokens: z.number().int().nonnegative().nullable(),
    output_tokens: z.number().int().nonnegative().nullable(),
    validation_status: z.enum(['PASSED', 'FAILED']),
  }),
  evidence: z.strictObject({
    receipt_id: z.string().trim().min(1).max(120),
    ledger_reference: z.string().regex(/^[0-9a-f]{64}$/),
  }),
});

// Recursive guard for untrusted model values. A model that emits an authority
// field is refused (not silently stripped) so the caller cannot build a success
// path from a tampered payload.
export function assertNoAuthorityFields(value, path = 'ai_output') {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoAuthorityFields(item, `${path}[${index}]`));
    return value;
  }
  for (const [key, item] of Object.entries(value)) {
    if (forbidden.has(normalizeKey(key))) {
      throw new KernelError(422, 'MODEL_AUTHORITY_FIELD_FORBIDDEN', 'أعاد النموذج حقلًا محفوظًا للخادم؛ رُفض المخرج.');
    }
    assertNoAuthorityFields(item, `${path}.${key}`);
  }
  return value;
}

const SERVER_LIMITATIONS = Object.freeze({
  'firewall': 'مخرج استشاري فقط؛ قرار الحجب أو السماح حتمي من محرك السياسة.',
  'risk-engine': 'لا يغيّر التقييم الحتمي أو يقبل الخطر المتبقي؛ القرار لمنهجية المخاطر والإنسان.',
  'human-gate': 'توصية استشارية لا تعتمد أو ترفض نيابة عن المراجع البشري.',
  'ledger': 'لا يثبت سلامة السلسلة؛ التحقق التشفيري يتم مستقلاً عبر verifyLedgerChain.',
  'secure-chat': 'لا يُعرض الرد قبل فحص المخرجات وفق سياسة الحماية.',
  'kernel': 'ملخص استشاري فقط؛ حالة مسار العمل والخطوات والقرارات والأدلة حتمية من الخادم ولا يغيّرها النموذج.',
});

// Maps one validated product operation output to the allowlisted ai_output
// block. Only the fields named here are copied; any other value is ignored
// because the operation schema already returned a strict object.
export function mapAiOutput({
  product, operation, value, evidenceReferences = [], verifiedEvidenceRefs, verifiedKnowledgeRefs,
} = {}) {
  const verified = verifiedEvidenceRefs instanceof Set
    ? verifiedEvidenceRefs
    : new Set(Array.isArray(verifiedEvidenceRefs) ? verifiedEvidenceRefs : []);
  const verifiedKnowledge = verifiedKnowledgeRefs instanceof Set
    ? verifiedKnowledgeRefs
    : new Set(Array.isArray(verifiedKnowledgeRefs) ? verifiedKnowledgeRefs : []);
  const list = [];
  let summary = null;
  let reasonCodes = [];
  let richBlocks;
  const findings = Array.isArray(value?.findings)
    ? value.findings.filter(item => typeof item === 'string' && item.trim()).slice(0, 20)
    : [];
  if (product === 'firewall' && operation === 'trial-explanation') {
    summary = value?.explanation;
    if (nullableString(value?.recommendation)) list.push(value.recommendation);
  } else if (product === 'risk-engine' && operation === 'trial-explanation') {
    summary = value?.explanation;
    if (nullableString(value?.controls)) list.push(value.controls);
    if (nullableString(value?.treatment)) list.push(value.treatment);
  } else if (product === 'human-gate' && operation === 'trial-advisory') {
    summary = value?.recommendation;
    if (nullableString(value?.considerations)) list.push(value.considerations);
  } else if (product === 'ledger' && operation === 'trial-explanation') {
    summary = value?.explanation;
  } else if (product === 'kernel' && operation === 'workflow-summary') {
    summary = value?.summary;
    if (Array.isArray(value?.recommendations)) list.push(...value.recommendations);
    else if (nullableString(value?.recommendations)) list.push(value.recommendations);
  } else if (product === 'secure-chat' && operation === 'trial-completion') {
    // The caller hands over the output-inspection result, not the raw model
    // reply, so a blocked reply can never be copied into the evidence summary.
    const decision = value?.decision;
    summary = decision === 'BLOCK' || !nullableString(value?.text)
      ? 'حجبت سياسة الحماية استجابة النموذج.'
      : value.text;
    if (decision === 'BLOCK') reasonCodes = ['OUTPUT_BLOCKED'];
    else if (decision === 'REDACT') reasonCodes = ['OUTPUT_REDACTED'];
    else reasonCodes = ['OUTPUT_ALLOWED'];
    if (decision !== 'BLOCK' && Array.isArray(value?.blocks) && value.blocks.length) {
      const parsed = [];
      for (const candidate of value.blocks) {
        const block = richBlockSchema.safeParse(candidate);
        if (!block.success) {
          throw new KernelError(422, 'INVALID_AI_OUTPUT_CONTRACT', 'كتلة عرض من النموذج لا تطابق العقد المنظم.');
        }
        parsed.push(block.data);
      }
      richBlocks = parsed.slice(0, 10);
    }
  } else if (product === 'risk-engine' && operation === 'assist') {
    const draft = value?.draft ?? value ?? {};
    const scenarios = Array.isArray(draft.scenarios) ? draft.scenarios : [];
    const controls = Array.isArray(draft.suggestedControls) ? draft.suggestedControls : [];
    const questions = Array.isArray(draft.reviewQuestions) ? draft.reviewQuestions : [];
    summary = scenarios.join(' — ');
    list.push(...controls, ...questions);
    reasonCodes = ['ASSIST_DRAFT'];
  }
  if (!nullableString(summary)) summary = 'لم يتوفر ملخص نصي؛ راجع البيانات الحتمية والأدلة.';
  // Only references verified by the server against tenant-scoped evidence
  // exist here. Anything else (including a model-proposed hash) is dropped.
  const references = Array.isArray(evidenceReferences)
    ? [...new Set(evidenceReferences.filter(ref => typeof ref === 'string' && verified.has(ref.trim())))].slice(0, 20)
    : [];
  const knowledgeReferences = Array.isArray(value?.knowledge_references)
    ? [...new Set(value.knowledge_references.filter(ref => typeof ref === 'string' && KNOWLEDGE_ID.test(ref.trim())
      && verifiedKnowledge.has(ref.trim())))].slice(0, 20)
    : [];
  const assumptions = Array.isArray(value?.assumptions)
    ? value.assumptions.filter(item => typeof item === 'string' && item.trim()).slice(0, 5)
    : [];
  const missingInformation = Array.isArray(value?.missing_information)
    ? value.missing_information.filter(item => typeof item === 'string' && item.trim()).slice(0, 5)
    : [];
  const output = {
    summary_ar: summary.trim().slice(0, 1200),
    findings,
    reason_codes: reasonCodes,
    recommendations: list.slice(0, 10).map(item => item.trim().slice(0, 600)),
    limitations: [SERVER_LIMITATIONS[product]].filter(Boolean),
    evidence_references: references,
    authority: 'ADVISORY_ONLY',
    decision_effect: 'NONE',
    ...(knowledgeReferences.length ? { knowledge_references: knowledgeReferences } : {}),
    ...(assumptions.length ? { assumptions } : {}),
    ...(missingInformation.length ? { missing_information: missingInformation } : {}),
    ...(value?.priority ? { priority: value.priority } : {}),
    ...(richBlocks ? { rich_blocks: richBlocks } : {}),
  };
  const parsed = aiOutputSchema.safeParse(output);
  if (!parsed.success) {
    throw new KernelError(422, 'INVALID_AI_OUTPUT_CONTRACT', 'مخرج الاستدلال لا يطابق عقد المخرجات الموحد.');
  }
  return parsed.data;
}

function assertVerifiedReferences(aiOutput, verified) {
  const refs = [];
  const collect = block => {
    if (!block || typeof block !== 'object') return;
    if (Array.isArray(block.evidence_refs)) refs.push(...block.evidence_refs);
    if (Array.isArray(block.references)) refs.push(...block.references);
    if (Array.isArray(block.citations)) refs.push(...block.citations.map(item => item.reference));
    if (Array.isArray(block.items)) {
      for (const item of block.items) {
        if (item && typeof item.evidence_ref === 'string') refs.push(item.evidence_ref);
        if (item && Array.isArray(item.evidence_refs)) refs.push(...item.evidence_refs);
      }
    }
  };
  refs.push(...(aiOutput.evidence_references ?? []));
  for (const block of aiOutput.rich_blocks ?? []) collect(block);
  for (const ref of refs) {
    if (!verified.has(ref)) {
      throw new KernelError(422, 'EVIDENCE_REFERENCE_UNVERIFIED', 'مرجع دليل غير مثبت في نطاق المستأجر والمستخدم.');
    }
  }
}

function assertVerifiedKnowledge(aiOutput, verifiedKnowledge) {
  for (const reference of aiOutput.knowledge_references ?? []) {
    if (!verifiedKnowledge.has(reference)) {
      throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مرجع معرفة غير مثبت أو غير مصرح به لهذا الطلب.');
    }
  }
}

// Builds the public contract from server-owned values only. `inference` is the
// receipt returned by the gateway; `evidence` is the ledger row actually
// appended inside the same tenant transaction. `status` is mandatory: there is
// no default that could display success when the server has no reliable result.
export function buildIntelligenceContract({
  operationId, correlationId, workflowId = null, product, operation, status,
  deterministicResult = {}, aiOutput, policy, inference, evidence, verifiedEvidenceRefs, verifiedKnowledgeRefs,
} = {}) {
  if (!RICH_STATUSES.includes(status)) {
    throw new KernelError(422, 'INVALID_INTELLIGENCE_CONTRACT', 'حالة عقد المخرجات غير موثوقة.');
  }
  if (!['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'].includes(product)) {
    throw new KernelError(422, 'INVALID_INTELLIGENCE_CONTRACT', 'منتج عقد المخرجات غير معروف.');
  }
  const verified = verifiedEvidenceRefs instanceof Set
    ? verifiedEvidenceRefs
    : new Set(Array.isArray(verifiedEvidenceRefs) ? verifiedEvidenceRefs : []);
  const verifiedKnowledge = verifiedKnowledgeRefs instanceof Set
    ? verifiedKnowledgeRefs
    : new Set(Array.isArray(verifiedKnowledgeRefs) ? verifiedKnowledgeRefs : []);
  const receipt = inference ?? {};
  const ledgerReference = evidence?.hash ?? evidence?.ledger_reference;
  const mapped = aiOutputSchema.parse(aiOutput ?? {});
  assertVerifiedReferences(mapped, verified);
  assertVerifiedKnowledge(mapped, verifiedKnowledge);
  const deterministic = deterministicResult && typeof deterministicResult === 'object' && !Array.isArray(deterministicResult)
    ? deterministicResult : {};
  const contract = {
    schema_version: INTELLIGENCE_CONTRACT_VERSION,
    operation_id: operationId,
    correlation_id: correlationId,
    workflow_id: workflowId ?? null,
    product,
    operation,
    status,
    authority: 'ADVISORY_ONLY',
    decision_effect: 'NONE',
    deterministic_result: deterministic,
    ai_output: mapped,
    rich_output: buildRichOutput({ product, operation, status, aiOutput: mapped, deterministicResult: deterministic, verifiedEvidenceRefs: verified }),
    policy: {
      decision: String(policy?.decision ?? 'UNKNOWN').slice(0, 120),
      policy_version: String(policy?.policy_version ?? 'unmanaged').slice(0, 160),
      requires_human_review: policy?.requires_human_review === true,
    },
    inference: {
      provider: String(receipt.provider ?? ''),
      model: String(receipt.servedModel ?? receipt.requestedModel ?? ''),
      inference_id: String(receipt.inferenceId ?? ''),
      latency_ms: nullableMeasure(receipt.latencyMs) ? receipt.latencyMs : null,
      input_tokens: nullableMeasure(receipt.inputTokens) ? receipt.inputTokens : null,
      output_tokens: nullableMeasure(receipt.outputTokens) ? receipt.outputTokens : null,
      validation_status: receipt.validation === 'FAILED' ? 'FAILED' : 'PASSED',
    },
    evidence: {
      receipt_id: String(receipt.inferenceId ?? ''),
      ledger_reference: String(ledgerReference ?? ''),
    },
  };
  const parsed = intelligenceOutputContractSchema.safeParse(contract);
  if (!parsed.success) {
    throw new KernelError(500, 'INVALID_INTELLIGENCE_CONTRACT', 'تعذر بناء عقد المخرجات الموحد من بيانات الخادم.');
  }
  return parsed.data;
}
