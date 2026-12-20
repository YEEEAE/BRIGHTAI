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
import { ACTION_REGISTRY, permissionSatisfies } from '../proposed-actions.mjs';
import {
  METRIC_SEMANTICS, RISK_MATRIX_SEMANTICS, RISK_COMPARISON_SEMANTICS,
} from './projections.mjs';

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
// resource or server-generated synthetic scenario). Each binding carries the
// exact meaning it is allowed to support (G.00 / F1-01): source, authorized
// resource, field, semantic key, unit, series, category, period and the
// operational context. The same number can never be reused under a different
// semantic: verification matches by semantic within one source group.
export const dataBindingSchema = z.strictObject({
  ref: dataRef,
  source: z.enum(DATA_BINDING_SOURCES),
  product: z.enum(GENERATIVE_UI_PRODUCTS),
  source_id: z.string().trim().min(1).max(120),
  path: z.string().trim().min(1).max(160),
  field: z.string().regex(/^[a-z0-9_.-]{1,80}$/i),
  semantic: z.string().regex(/^[a-z][a-z0-9_.-]{1,80}$/),
  group: z.string().regex(/^[a-z0-9_.:-]{0,60}$/i).optional(),
  resource_id: z.string().trim().max(120).nullable().optional(),
  context: z.string().trim().min(1).max(60),
  value_type: z.enum(['number', 'string', 'boolean']),
  value: z.union([z.string().max(400), z.number().finite(), z.boolean()]),
  unit: z.string().trim().max(24).nullable().optional(),
  series: z.string().trim().max(80).nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  period: z.string().trim().max(60).nullable().optional(),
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
// must resolve, by meaning, to a server-provided binding from the same source
// group (one assessment, one what-if side, one workflow). Labels and
// explanatory prose are not claims and are ignored. Composite metric strings
// (e.g. "HIGH · 6/9") are checked token-by-token against the exact semantics
// mapped to that metric label: no global number pool and no implicit scale
// constant is ever accepted.

const SENTINEL_VALUES = new Set([
  '—', '-', 'UNKNOWN', 'NONE', 'N/A', 'غير متاح', 'غير محدد', 'غير متوفر', 'لا يوجد', 'لا توجد',
]);
const NUMBER_TOKEN = /-?\d+(?:\.\d+)?/g;

export function buildBindingIndex(bindings = []) {
  const groups = new Map();
  const bySemantic = new Map();
  for (const binding of bindings) {
    if (!binding || typeof binding.semantic !== 'string' || !binding.semantic) continue;
    const group = binding.group ? String(binding.group) : 'default';
    if (!groups.has(group)) groups.set(group, new Map());
    const map = groups.get(group);
    if (map.has(binding.semantic)) {
      const prior = map.get(binding.semantic);
      // A duplicate semantic inside one group with a different value is
      // ambiguous: fail closed for that semantic in that group.
      if (!prior || !bindingValuesEqual(prior, binding)) map.set(binding.semantic, null);
    } else {
      map.set(binding.semantic, binding);
    }
    if (!bySemantic.has(binding.semantic)) bySemantic.set(binding.semantic, []);
    bySemantic.get(binding.semantic).push(binding);
  }
  return { groups, bySemantic };
}

function bindingValuesEqual(left, right) {
  if (left.value_type !== right.value_type) return false;
  return String(left.value) === String(right.value);
}

function bindingValueMatches(binding, raw) {
  if (!binding) return false;
  if (binding.value_type === 'number') {
    const numeric = Number(raw);
    return Number.isFinite(numeric) && Number(binding.value) === numeric;
  }
  if (binding.value_type === 'boolean') {
    if (binding.value === raw) return true;
    const candidate = String(raw).trim();
    const boolText = binding.value === true ? 'نعم' : 'لا';
    return candidate === boolText || String(binding.value) === candidate;
  }
  return String(binding.value) === String(raw);
}

function candidateBindings(index, semantics = []) {
  const out = [];
  for (const map of index.groups.values()) {
    for (const semantic of semantics) {
      const binding = map.get(semantic);
      if (binding) out.push(binding);
    }
  }
  return out;
}

// True when every value claim in `value` is backed by a binding carrying one of
// the exact expected semantics. A single-semantic metric must equal its bound
// value; composites are verified token-by-token against bound values only.
export function metricValueBound(value, index, semantics = null) {
  if (value === null || value === undefined) return false;
  const raw = String(value).trim();
  if (!raw || SENTINEL_VALUES.has(raw)) return true;
  if (!Array.isArray(semantics) || semantics.length === 0) return false;
  const bindings = candidateBindings(index, semantics);
  if (!bindings.length) return false;
  if (bindings.some(binding => bindingValueMatches(binding, raw))) return true;
  if (semantics.length < 2) return false;
  let remainder = raw;
  const boundStrings = [...new Set(bindings
    .filter(binding => binding.value_type === 'string')
    .map(binding => String(binding.value).trim())
    .filter(entry => entry.length >= 2))]
    .sort((left, right) => right.length - left.length);
  for (const entry of boundStrings) remainder = remainder.split(entry).join(' ');
  const numbers = new Set(bindings
    .filter(binding => binding.value_type === 'number')
    .map(binding => Number(binding.value)));
  const numericTokens = remainder.match(NUMBER_TOKEN) ?? [];
  for (const token of numericTokens) {
    if (!numbers.has(Number(token))) return false;
  }
  // Any remaining Latin word/token is an unbound claim, not formatting text.
  if ((remainder.match(/[A-Za-z][A-Za-z0-9_.-]*/g) ?? []).length) return false;
  if (numbers.size > 0 && numericTokens.length === 0) {
    // The composite claims to be numeric but carries no bound number token.
    return false;
  }
  return true;
}

function groupForSemanticSet(index, sets, { likelihood, impact, level }) {
  for (const [group, map] of index.groups) {
    for (const [likelihoodKey, impactKey, levelKey] of sets) {
      const l = map.get(likelihoodKey);
      const i = map.get(impactKey);
      const lv = map.get(levelKey);
      if (!l || !i || !lv) continue;
      if (bindingValueMatches(l, likelihood) && bindingValueMatches(i, impact) && bindingValueMatches(lv, level)) {
        return { group, map };
      }
    }
  }
  return null;
}

function riskPointBound(point, index) {
  const sets = point.kind === 'inherent' ? RISK_MATRIX_SEMANTICS.inherent
    : point.kind === 'residual' ? RISK_MATRIX_SEMANTICS.residual
      : [...RISK_MATRIX_SEMANTICS.inherent, ...RISK_MATRIX_SEMANTICS.residual];
  return groupForSemanticSet(index, sets, {
    likelihood: point.likelihood, impact: point.impact, level: point.level,
  }) !== null;
}

function riskScaleBound(block, index) {
  for (const map of index.groups.values()) {
    const size = map.get('risk.scale.size');
    if (size && bindingValueMatches(size, block.scale)) return true;
  }
  return false;
}

function residualRowBound(row, index) {
  for (const map of index.groups.values()) {
    for (const [likelihoodKey, impactKey, levelKey] of RISK_COMPARISON_SEMANTICS.residual) {
      const level = map.get(levelKey);
      if (!level || !bindingValueMatches(level, row.residual_level)) continue;
      if (row.residual_likelihood != null) {
        const likelihood = map.get(likelihoodKey);
        if (!likelihood || !bindingValueMatches(likelihood, row.residual_likelihood)) continue;
      }
      if (row.residual_impact != null) {
        const impact = map.get(impactKey);
        if (!impact || !bindingValueMatches(impact, row.residual_impact)) continue;
      }
      return true;
    }
  }
  return false;
}

// Returns null when the block's authoritative claims are fully backed; returns
// a short reason code otherwise.
export function authoritativeBlockMismatch(block, index, product = null) {
  switch (block.type) {
    case 'risk_matrix': {
      if (!riskScaleBound(block, index)) return 'RISK_MATRIX_SCALE_UNBOUND';
      for (const point of block.points) {
        if (!riskPointBound(point, index)) return 'RISK_MATRIX_POINT_UNBOUND';
      }
      return null;
    }
    case 'risk_comparison': {
      for (const row of block.rows) {
        const inherent = groupForSemanticSet(index, RISK_COMPARISON_SEMANTICS.inherent, {
          likelihood: row.likelihood, impact: row.impact, level: row.inherent_level,
        });
        if (!inherent) return 'RISK_COMPARISON_ROW_UNBOUND';
        if (row.score != null) {
          const score = inherent.map.get('risk.score') ?? inherent.map.get('risk.baseline.score');
          if (!score || !bindingValueMatches(score, row.score)) return 'RISK_COMPARISON_SCORE_UNBOUND';
        }
        if (row.residual_level != null && !residualRowBound(row, index)) {
          return 'RISK_COMPARISON_RESIDUAL_UNBOUND';
        }
      }
      return null;
    }
    case 'metric_group': {
      const semanticsByLabel = product ? METRIC_SEMANTICS[product] : null;
      if (!semanticsByLabel) return 'METRIC_PRODUCT_UNSUPPORTED';
      for (const metric of block.metrics) {
        const semantics = semanticsByLabel[metric.label];
        if (!semantics) return 'METRIC_SEMANTIC_UNKNOWN';
        if (!metricValueBound(metric.value, index, semantics)) return 'METRIC_VALUE_UNBOUND';
      }
      return null;
    }
    case 'bar_chart':
    case 'line_chart': {
      for (const entry of block.series) {
        for (const value of entry.values) {
          const bound = candidateBindings(index, ['chart.value'])
            .some(binding => (binding.series ?? '') === entry.name && bindingValueMatches(binding, value));
          if (!bound) return 'CHART_VALUE_UNBOUND';
        }
      }
      return null;
    }
    default:
      return null;
  }
}

export function authoritativeBlockIsBound(block, index, product = null) {
  return authoritativeBlockMismatch(block, index, product) === null;
}

export function verifyAuthoritativeBindings(blocks = [], bindings = [], product = null) {
  const index = buildBindingIndex(bindings);
  for (let position = 0; position < blocks.length; position += 1) {
    const block = blocks[position];
    if (!AUTHORITATIVE_BLOCK_TYPES.includes(block.type)) continue;
    const mismatch = authoritativeBlockMismatch(block, index, product);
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
    } else if (block.type === 'decision_comparison') {
      for (const option of block.options) {
        for (const ref of option.evidence_refs ?? []) push(ref);
      }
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
  const permissionAllowed = permissionSatisfies(permission, entry.permission);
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
    verifyAuthoritativeBindings(parsed.blocks, dataBindings, product);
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
