// R12.8.2-F — Generative UI contract v1 (server-validated presentation layer).
//
// Wraps the existing rich-output v2 semantic blocks with presentation intent,
// capability identity, authoritative data references and governed actions.
// Nothing here executes model output: the model only ever supplies content
// that already passed the rich-output contract; component selection, data
// binding and action availability are decided server-side.

import { z } from 'zod';
import { KernelError } from '../../kernel/core.mjs';
import { richOutputSchema, RICH_OUTPUT_VERSION } from '../rich-output.mjs';
import { ACTION_REGISTRY } from '../proposed-actions.mjs';

export const GENERATIVE_UI_VERSION = '1.0';
export const GENERATIVE_UI_CONTRACT = 'aigas-generative-ui-v1';

export const GENERATIVE_UI_LIMITS = Object.freeze({
  maxBlocks: 28,
  maxDataRefs: 64,
  maxEvidenceRefs: 64,
  maxActions: 5,
  maxDepth: 8,
});

export const GENERATIVE_UI_PRODUCTS = Object.freeze([
  'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel',
]);

export const GENERATIVE_UI_STATUSES = Object.freeze([
  'COMPLETED', 'BLOCKED', 'FAILED', 'PENDING_REVIEW', 'RESTRICTED', 'EMPTY', 'ERROR',
]);

export const PRESENTATION_INTENTS = Object.freeze([
  'analyze', 'investigate', 'compare', 'decide', 'simulate', 'report', 'form', 'explain', 'workflow',
]);

export const PRESENTATION_LAYOUTS = Object.freeze([
  'single_column', 'summary_detail', 'grid', 'comparison', 'timeline_detail',
  'graph_inspector', 'report_sections', 'form', 'workflow_steps', 'metric_group',
]);

export const AUTHORITATIVE_BLOCK_TYPES = Object.freeze([
  'risk_matrix', 'risk_comparison', 'metric_group', 'bar_chart', 'line_chart',
]);

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const sanitizeText = value => String(value)
  .replace(CONTROL_CHARS, '')
  .replace(/</g, '‹').replace(/>/g, '›')
  .replace(/\b(?:javascript|data|vbscript)\s*:/gi, '')
  .trim();

const text = (max = 400) => z.string().trim().min(1).max(max).transform(sanitizeText);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function scanForbiddenKeys(value, depth = 0) {
  if (depth > GENERATIVE_UI_LIMITS.maxDepth) return 'GENERATIVE_UI_DEPTH_LIMIT';
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = scanForbiddenKeys(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) return 'GENERATIVE_UI_FORBIDDEN_KEY';
      const found = scanForbiddenKeys(value[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

const dataRef = z.string().regex(/^[a-z0-9_.:-]{1,120}$/i);
const evidenceRef = z.string().regex(/^[0-9a-f]{64}$/);

export const governedActionSchema = z.strictObject({
  action_id: z.enum(Object.keys(ACTION_REGISTRY)),
  label: text(160),
  reason: text(400),
  parameters: z.record(z.string(), z.json()).optional(),
  requires_confirmation: z.boolean(),
  executable: z.boolean(),
  availability: z.enum(['EXECUTABLE', 'RECOMMENDATION_ONLY', 'UNAVAILABLE']),
});

export const generativeUiSchema = z.strictObject({
  schema_version: z.literal(GENERATIVE_UI_VERSION),
  contract: z.literal(GENERATIVE_UI_CONTRACT),
  response_id: z.string().regex(/^[0-9a-f-]{8,64}$/i),
  product: z.enum(GENERATIVE_UI_PRODUCTS),
  capability_id: z.string().regex(/^E-[A-Z]{2}-\d{2}$/),
  operation_id: z.string().trim().min(1).max(80),
  status: z.enum(GENERATIVE_UI_STATUSES),
  presentation: z.strictObject({
    intent: z.enum(PRESENTATION_INTENTS),
    layout: z.enum(PRESENTATION_LAYOUTS),
    components: z.array(z.string().regex(/^[a-z_0-9]{2,40}$/)).min(1).max(12),
  }),
  rich_output: richOutputSchema,
  data_refs: z.array(dataRef).max(GENERATIVE_UI_LIMITS.maxDataRefs),
  evidence_refs: z.array(evidenceRef).max(GENERATIVE_UI_LIMITS.maxEvidenceRefs),
  actions: z.array(governedActionSchema).max(GENERATIVE_UI_LIMITS.maxActions),
  limitations: z.array(text(400)).max(8),
});

function fail(code, message, status = 422) {
  return new KernelError(status, code, message);
}

function verifiedContains(verified, ref) {
  if (verified instanceof Set) return verified.has(ref);
  if (Array.isArray(verified)) return verified.includes(ref);
  return false;
}

// Resolves one requested action against the trusted registry. The model never
// decides executability: the registry entry plus the product/state decide it.
export function resolveGovernedAction({ actionId, product, label, reason, parameters = {}, permission = null } = {}) {
  const entry = ACTION_REGISTRY[actionId];
  if (!entry) throw fail('ACTION_NOT_ALLOWED', 'الإجراء المطلوب غير مسجل في السجل المعتمد.');
  if (entry.product !== product) throw fail('ACTION_PRODUCT_MISMATCH', 'الإجراء لا يخص هذا المنتج.');
  if (entry.permission === 'decide' && permission !== 'decide') {
    return {
      action_id: actionId, label: sanitizeText(label).slice(0, 160), reason: sanitizeText(reason).slice(0, 400),
      parameters, requires_confirmation: entry.confirmation === 'REQUIRED',
      executable: false, availability: 'RECOMMENDATION_ONLY',
    };
  }
  const executable = entry.executable === true;
  return {
    action_id: actionId, label: sanitizeText(label).slice(0, 160), reason: sanitizeText(reason).slice(0, 400),
    parameters, requires_confirmation: entry.confirmation === 'REQUIRED',
    executable, availability: executable ? 'EXECUTABLE' : 'RECOMMENDATION_ONLY',
  };
}

export function buildGenerativeUI({
  responseId, capabilityId, product, operationId, status = 'COMPLETED',
  presentation, richOutput, dataRefs = [], evidenceRefs = [], actions = [], limitations = [],
  verifiedEvidenceRefs = [], permission = null,
} = {}) {
  const forbidden = scanForbiddenKeys({ dataRefs, actions, limitations });
  if (forbidden) throw fail(forbidden, 'بنية العرض تحتوي مفتاحًا أو عمقًا غير مسموح.');
  if (!GENERATIVE_UI_PRODUCTS.includes(product)) throw fail('INVALID_GENERATIVE_UI_PRODUCT', 'منتج غير معروف للعرض.');
  if (!GENERATIVE_UI_STATUSES.includes(status)) throw fail('INVALID_GENERATIVE_UI_STATUS', 'حالة عرض غير معروفة.');
  if (!capabilityId || !/^E-[A-Z]{2}-\d{2}$/.test(capabilityId)) throw fail('INVALID_CAPABILITY_ID', 'معرّف قدرة غير صالح.');
  if (!presentation || !PRESENTATION_INTENTS.includes(presentation.intent) || !PRESENTATION_LAYOUTS.includes(presentation.layout)) {
    throw fail('INVALID_PRESENTATION', 'خطة العرض غير صالحة.');
  }
  const richParsed = richOutputSchema.safeParse(richOutput);
  if (!richParsed.success) throw fail('INVALID_RICH_OUTPUT', 'المخرج المنظم غير صالح.');
  const parsed = richParsed.data;
  if (parsed.blocks.length > GENERATIVE_UI_LIMITS.maxBlocks) throw fail('BLOCK_LIMIT', 'عدد البلوكات يتجاوز الحد.');
  const verified = verifiedEvidenceRefs instanceof Set ? verifiedEvidenceRefs : new Set(verifiedEvidenceRefs ?? []);
  for (const ref of evidenceRefs) {
    if (!verifiedContains(verified, ref)) throw fail('EVIDENCE_REFERENCE_UNVERIFIED', 'مرجع دليل غير مثبت.');
  }
  const hasAuthoritative = parsed.blocks.some(block => AUTHORITATIVE_BLOCK_TYPES.includes(block.type));
  if (hasAuthoritative && dataRefs.length === 0) {
    throw fail('UNBOUND_AUTHORITATIVE_VALUE', 'قيمة موثوقة بلا مصدر بيانات مربوط.');
  }
  const resolvedActions = actions.slice(0, GENERATIVE_UI_LIMITS.maxActions).map(action => resolveGovernedAction({
    actionId: action?.action_id ?? action?.operation_id,
    product,
    label: action?.label ?? '',
    reason: action?.reason ?? action?.rationale ?? '',
    parameters: action?.parameters ?? {},
    permission,
  }));
  const candidate = {
    schema_version: GENERATIVE_UI_VERSION,
    contract: GENERATIVE_UI_CONTRACT,
    response_id: responseId,
    product,
    capability_id: capabilityId,
    operation_id: operationId,
    status,
    presentation: {
      intent: presentation.intent,
      layout: presentation.layout,
      components: presentation.components,
    },
    rich_output: parsed,
    data_refs: dataRefs,
    evidence_refs: evidenceRefs,
    actions: resolvedActions,
    limitations,
  };
  const validated = generativeUiSchema.safeParse(candidate);
  if (!validated.success) {
    throw fail('INVALID_GENERATIVE_UI', 'تعذر بناء عقد العرض التوليدي من بيانات الخادم.');
  }
  return validated.data;
}

export const GENERATIVE_UI_RICH_VERSION = RICH_OUTPUT_VERSION;
