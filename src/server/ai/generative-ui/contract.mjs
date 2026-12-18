// R12.8.2-F.1 — Generative UI contract v1 (server-validated presentation layer).
//
// Wraps the existing rich-output v2 semantic blocks with presentation intent,
// capability identity, field-level authoritative data bindings and governed
// actions. Nothing here executes model output: the model only ever supplies
// content that already passed the rich-output contract; component selection,
// value binding and action availability are decided server-side.

import { z } from 'zod';
import { KernelError } from '../../kernel/core.mjs';
import { richOutputSchema, RICH_OUTPUT_VERSION } from '../rich-output.mjs';
import { ACTION_REGISTRY } from '../proposed-actions.mjs';

export const GENERATIVE_UI_VERSION = '1.0';
export const GENERATIVE_UI_CONTRACT = 'aigas-generative-ui-v1';

export const GENERATIVE_UI_LIMITS = Object.freeze({
  maxBlocks: 28,
  maxDataRefs: 64,
  maxDataBindings: 64,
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

// Block types whose numbers/levels must be backed by server-verified bindings.
export const AUTHORITATIVE_BLOCK_TYPES = Object.freeze([
  'risk_matrix', 'risk_comparison', 'metric_group', 'bar_chart', 'line_chart',
]);

export const DATA_BINDING_SOURCES = Object.freeze([
  'deterministic', 'ledger', 'resource', 'synthetic_scenario',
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

// Field-level authoritative binding: one scalar value from a server-owned
// source (`deterministic` calculation, verified ledger event, authorized
// resource or server-generated synthetic scenario). The UI contract never
// accepts a claim that is not backed by one of these.
export const dataBindingSchema = z.strictObject({
  ref: dataRef,
  source: z.enum(DATA_BINDING_SOURCES),
  product: z.enum(GENERATIVE_UI_PRODUCTS),
  source_id: z.string().trim().min(1).max(120),
  path: z.string().trim().min(1).max(160),
  group: z.string().regex(/^[a-z0-9_.:-]{0,60}$/i).optional(),
  value_type: z.enum(['number', 'string', 'boolean']),
  value: z.union([z.string().max(400), z.number().finite(), z.boolean()]),
  unit: z.string().trim().max(24).nullable().optional(),
});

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
  data_bindings: z.array(dataBindingSchema).max(GENERATIVE_UI_LIMITS.maxDataBindings),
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

// ── Field-level authoritative value verification ─────────────────────────────
// Every number / risk level / enum claim shown inside an authoritative block
// must resolve to a server-provided binding. Labels and explanatory prose are
// not claims and are ignored. Composite metric strings (e.g. "HIGH · 6/9") are
// checked token-by-token: bound string values are stripped first, then every
// remaining numeric token must equal a bound number (or a documented matrix
// scale constant 9 / 25).

const SENTINEL_VALUES = new Set([
  '—', '-', 'UNKNOWN', 'NONE', 'N/A', 'غير متاح', 'غير محدد', 'غير متوفر', 'لا يوجد', 'لا توجد',
]);
// Authoritative likelihood×impact matrix maxima (3×3 = 9, 5×5 = 25). These are
// methodology constants, not operational measures.
const SCALE_CONSTANTS = new Set([9, 25]);
const NUMBER_TOKEN = /-?\d+(?:\.\d+)?/g;

function fieldNameOf(binding) {
  const segments = String(binding.path).split('.');
  return segments[segments.length - 1];
}

export function buildBindingIndex(bindings = []) {
  const groups = new Map();
  const numbers = new Set();
  const strings = new Set();
  const valueStrings = new Set();
  for (const binding of bindings) {
    const group = binding.group ? String(binding.group) : 'default';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(binding);
    const raw = binding.value;
    if (binding.value_type === 'number') {
      const numeric = Number(raw);
      if (Number.isFinite(numeric)) {
        numbers.add(numeric);
        valueStrings.add(String(numeric));
      }
    } else if (binding.value_type === 'boolean') {
      valueStrings.add(String(raw));
      valueStrings.add(raw === true ? 'نعم' : 'لا');
    } else {
      const asString = String(raw);
      strings.add(asString);
      valueStrings.add(asString);
      if (/^-?\d+(?:\.\d+)?$/.test(asString)) numbers.add(Number(asString));
    }
  }
  return { groups, numbers, strings, valueStrings };
}

function groupHasField(list, field, value) {
  return list.some(binding => {
    if (fieldNameOf(binding) !== field) return false;
    if (binding.value_type === 'number') return Number(binding.value) === Number(value);
    if (binding.value_type === 'boolean') return binding.value === value || String(binding.value) === String(value);
    return String(binding.value) === String(value);
  });
}

function groupHasAnyField(list, fields, value) {
  return fields.some(field => groupHasField(list, field, value));
}

function anyGroup(index, predicate) {
  for (const list of index.groups.values()) {
    if (predicate(list)) return true;
  }
  return false;
}

// True when every numeric/enum token in `value` is backed by a binding.
export function metricValueBound(value, index) {
  if (value === null || value === undefined) return false;
  const raw = String(value).trim();
  if (!raw || SENTINEL_VALUES.has(raw)) return true;
  if (index.valueStrings.has(raw)) return true;
  let remainder = raw;
  const boundStrings = [...index.strings]
    .filter(entry => entry.length >= 2)
    .sort((left, right) => right.length - left.length);
  for (const entry of boundStrings) {
    if (remainder.includes(entry)) remainder = remainder.split(entry).join(' ');
  }
  if (index.valueStrings.has(remainder.trim())) return true;
  const tokens = remainder.match(NUMBER_TOKEN) ?? [];
  for (const token of tokens) {
    const numeric = Number(token);
    if (index.numbers.has(numeric)) continue;
    if (SCALE_CONSTANTS.has(numeric)) continue;
    if (index.valueStrings.has(token)) continue;
    return false;
  }
  // No bound string and no numeric token: the value must itself be a bound string.
  const hasLetters = /\p{L}/u.test(remainder);
  if (hasLetters) return false;
  return true;
}

// Returns null when the block's authoritative claims are fully backed; returns
// a short reason code otherwise.
export function authoritativeBlockMismatch(block, index) {
  switch (block.type) {
    case 'risk_matrix': {
      for (const point of block.points) {
        const matched = anyGroup(index, list =>
          groupHasField(list, 'likelihood', point.likelihood)
          && groupHasField(list, 'impact', point.impact)
          && groupHasAnyField(list, ['risk_level', 'level'], point.level));
        if (!matched) return 'RISK_MATRIX_POINT_UNBOUND';
      }
      return null;
    }
    case 'risk_comparison': {
      for (const row of block.rows) {
        const inherent = anyGroup(index, list =>
          groupHasField(list, 'likelihood', row.likelihood)
          && groupHasField(list, 'impact', row.impact)
          && groupHasAnyField(list, ['risk_level', 'level'], row.inherent_level)
          && (row.score == null || groupHasField(list, 'score', row.score)));
        if (!inherent) return 'RISK_COMPARISON_ROW_UNBOUND';
        if (row.residual_level != null) {
          const residual = anyGroup(index, list =>
            groupHasAnyField(list, ['risk_level', 'residual_level', 'level'], row.residual_level)
            && (row.residual_likelihood == null || groupHasAnyField(list, ['likelihood', 'residual_likelihood'], row.residual_likelihood))
            && (row.residual_impact == null || groupHasAnyField(list, ['impact', 'residual_impact'], row.residual_impact)));
          if (!residual) return 'RISK_COMPARISON_RESIDUAL_UNBOUND';
        }
      }
      return null;
    }
    case 'metric_group': {
      for (const metric of block.metrics) {
        if (!metricValueBound(metric.value, index)) return 'METRIC_VALUE_UNBOUND';
      }
      return null;
    }
    case 'bar_chart':
    case 'line_chart': {
      for (const entry of block.series) {
        for (const value of entry.values) {
          if (!index.numbers.has(Number(value)) && !SCALE_CONSTANTS.has(Number(value))) return 'CHART_VALUE_UNBOUND';
        }
      }
      return null;
    }
    default:
      return null;
  }
}

export function authoritativeBlockIsBound(block, index) {
  return authoritativeBlockMismatch(block, index) === null;
}

export function verifyAuthoritativeBindings(blocks = [], bindings = []) {
  const index = buildBindingIndex(bindings);
  for (let position = 0; position < blocks.length; position += 1) {
    const block = blocks[position];
    if (!AUTHORITATIVE_BLOCK_TYPES.includes(block.type)) continue;
    const mismatch = authoritativeBlockMismatch(block, index);
    if (mismatch) {
      throw fail('AUTHORITATIVE_VALUE_UNVERIFIED', `قيمة في البلوك ${position} (${block.type}) لا ترتبط بمصدر بيانات موثّق (${mismatch}).`);
    }
  }
  return true;
}

// Hash-format evidence references nested inside rich blocks must also resolve
// to the server-verified evidence set (non-hash labels are not fingerprints).
export function blockEvidenceHashes(blocks = []) {
  const refs = [];
  const push = ref => {
    if (typeof ref === 'string' && /^[0-9a-f]{64}$/i.test(ref)) refs.push(ref.toLowerCase());
  };
  for (const block of blocks) {
    if (block.type === 'finding' || block.type === 'threat_finding') {
      for (const ref of block.evidence_refs ?? []) push(ref);
    } else if (block.type === 'evidence') {
      for (const ref of block.references ?? []) push(ref);
    } else if (block.type === 'evidence_citations') {
      for (const citation of block.citations ?? []) push(citation.reference);
    } else if (block.type === 'prioritized_recommendations') {
      for (const item of block.items ?? []) {
        for (const ref of item.evidence_refs ?? []) push(ref);
      }
    }
  }
  return [...new Set(refs)];
}

// Resolves one requested action against the trusted registry. The model never
// decides executability: the registry entry plus the product/state decide it.
// A server-computed downgrade is never upgraded; a status other than COMPLETED
// can never expose an executable action.
// Actions that exist in the registry but are never surfaced through an AI
// contract: human decisions are taken only from the explicit approval UI.
const CONTRACT_EXCLUDED_ACTIONS = new Set(['human-gate.decide']);

export function resolveGovernedAction({
  actionId, product, label, reason, parameters = {}, permission = null,
  availability = null, executable = null, status = 'COMPLETED',
} = {}) {
  const entry = ACTION_REGISTRY[actionId];
  if (!entry || CONTRACT_EXCLUDED_ACTIONS.has(actionId)) throw fail('ACTION_NOT_ALLOWED', 'الإجراء المطلوب غير مسجل في السجل المعتمد.');
  if (entry.product !== product) throw fail('ACTION_PRODUCT_MISMATCH', 'الإجراء لا يخص هذا المنتج.');
  const permissionAllowed = entry.permission !== 'decide' || permission === 'decide';
  const registryExecutable = entry.executable === true && permissionAllowed && status === 'COMPLETED';
  const requested = availability ?? (executable === true ? 'EXECUTABLE' : executable === false ? 'RECOMMENDATION_ONLY' : null);
  const downgraded = requested === 'RECOMMENDATION_ONLY' || requested === 'UNAVAILABLE';
  const canExecute = registryExecutable && !downgraded && executable !== false;
  const computedAvailability = requested === 'UNAVAILABLE' ? 'UNAVAILABLE'
    : canExecute ? 'EXECUTABLE' : 'RECOMMENDATION_ONLY';
  return {
    action_id: actionId,
    label: sanitizeText(label).slice(0, 160),
    reason: sanitizeText(reason).slice(0, 400),
    parameters,
    requires_confirmation: entry.confirmation === 'REQUIRED',
    executable: canExecute,
    availability: computedAvailability,
  };
}

export function buildGenerativeUI({
  responseId, capabilityId, product, operationId, status = 'COMPLETED',
  presentation, richOutput, dataRefs = [], dataBindings = [], evidenceRefs = [], actions = [], limitations = [],
  verifiedEvidenceRefs = [], permission = null,
} = {}) {
  const forbidden = scanForbiddenKeys({ dataRefs, dataBindings, actions, limitations });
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
  if (dataBindings.length > GENERATIVE_UI_LIMITS.maxDataBindings) throw fail('DATA_BINDING_LIMIT', 'عدد روابط البيانات يتجاوز الحد.');
  const verified = verifiedEvidenceRefs instanceof Set ? verifiedEvidenceRefs : new Set(verifiedEvidenceRefs ?? []);
  for (const ref of evidenceRefs) {
    if (!verifiedContains(verified, ref)) throw fail('EVIDENCE_REFERENCE_UNVERIFIED', 'مرجع دليل غير مثبت.');
  }
  for (const hash of blockEvidenceHashes(parsed.blocks)) {
    if (!verifiedContains(verified, hash)) throw fail('EVIDENCE_REFERENCE_UNVERIFIED', 'مرجع دليل داخل البلوكات غير مثبت.');
  }
  const hasAuthoritative = parsed.blocks.some(block => AUTHORITATIVE_BLOCK_TYPES.includes(block.type));
  if (hasAuthoritative) {
    if (dataBindings.length === 0) {
      throw fail('UNBOUND_AUTHORITATIVE_VALUE', 'قيمة موثوقة بلا ربط بيانات حقلي موثّق.');
    }
    verifyAuthoritativeBindings(parsed.blocks, dataBindings);
  }
  const resolvedActions = actions.slice(0, GENERATIVE_UI_LIMITS.maxActions).map(action => resolveGovernedAction({
    actionId: action?.action_id ?? action?.operation_id,
    product,
    label: action?.label ?? '',
    reason: action?.reason ?? action?.rationale ?? '',
    parameters: action?.parameters ?? {},
    permission,
    availability: action?.availability ?? null,
    executable: typeof action?.executable === 'boolean' ? action.executable : null,
    status,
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
    data_bindings: dataBindings,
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
