// R12.8.2-F.1 — Composes a Generative UI contract for a capability response.
//
// Single server-side entry point: reads the capability from the authoritative
// catalog, derives the actual data shape, plans the deterministic adaptive
// presentation, orders the existing rich blocks, derives field-level
// authoritative bindings from server-owned results and resolves governed
// actions. The model never supplies authoritative values that are not bound to
// a server-owned source.

import { randomUUID } from 'node:crypto';
import { CAPABILITY_BY_ID } from '../capability-catalog.mjs';
import { richOutputSchema, RICH_OUTPUT_VERSION } from '../rich-output.mjs';
import {
  buildGenerativeUI, buildBindingIndex, authoritativeBlockIsBound,
  GENERATIVE_UI_LIMITS, AUTHORITATIVE_BLOCK_TYPES,
} from './contract.mjs';
import { planPresentation, composeBlocks, deriveDataShape } from './planner.mjs';
import { buildCapabilityActions } from './actions.mjs';

const DETERMINISTIC_LABELS = Object.freeze({
  baseline: 'الخط الأساسي',
  proposed: 'السيناريو المقترح',
  delta: 'فرق الدرجة',
  control_effectiveness_hint: 'إشارة فعالية الضابط',
  advisory_note: 'ملاحظة استشارية',
  mutations_applied: 'تغييرات مطبقة',
  assessment_mutated: 'تغيير التقييم الرسمي',
  block: 'الحكم على الطلب',
  decision: 'القرار الحتمي',
  allowed: 'مسموح',
  matched_rule: 'القاعدة المطابقة',
});
const SCALAR_KEYS = new Set(['string', 'number', 'boolean']);

// Advisor operations (product/operation) map onto the capability presentation
// family that describes the same product surface. These operations are not
// catalog capabilities, so the plan is derived from the same trusted map.
export const OPERATION_CAPABILITY_MAP = Object.freeze({
  'firewall/trial-explanation': 'E-FW-01',
  'risk-engine/trial-explanation': 'E-RE-02',
  'human-gate/trial-advisory': 'E-HG-01',
  'ledger/trial-explanation': 'E-LG-02',
  'secure-chat/trial-completion': 'E-SC-01',
  'kernel/workflow-summary': 'E-KR-01',
});

export const DEFAULT_OPERATION_CAPABILITY = Object.freeze({
  firewall: 'E-FW-01',
  'risk-engine': 'E-RE-02',
  'human-gate': 'E-HG-01',
  ledger: 'E-LG-02',
  'secure-chat': 'E-SC-01',
  kernel: 'E-KR-01',
});

export function operationCapabilityId(product, operation) {
  return OPERATION_CAPABILITY_MAP[`${product}/${operation}`] ?? DEFAULT_OPERATION_CAPABILITY[product] ?? null;
}

// Deterministic capabilities return structured calculations (what-if, policy
// simulation, decision comparison). Projects those authoritative values into
// safe rich blocks so the Generative UI shows the real numbers, not prose.
export function augmentDeterministicRichOutput({ rich, output } = {}) {
  if (!rich || !output || typeof output !== 'object') return rich;
  const blocks = [...rich.blocks];
  const baseline = output.baseline;
  const proposed = output.proposed;
  if (baseline && proposed && [1, 2, 3].includes(baseline.likelihood) && [1, 2, 3].includes(proposed.likelihood)) {
    blocks.push({
      type: 'risk_comparison', title: 'مقارنة الخط الأساسي بالسيناريو المقترح',
      rows: [{
        risk: DETERMINISTIC_LABELS.baseline, inherent_level: baseline.risk_level,
        residual_level: proposed.risk_level, likelihood: baseline.likelihood, impact: baseline.impact,
        score: baseline.score, residual_likelihood: proposed.likelihood, residual_impact: proposed.impact,
      }],
    });
    blocks.push({
      type: 'risk_matrix', title: 'مصفوفة المخاطر الحتمية', scale: 3,
      points: [
        { id: 'baseline', label: DETERMINISTIC_LABELS.baseline, likelihood: baseline.likelihood, impact: baseline.impact, level: baseline.risk_level, kind: 'inherent' },
        { id: 'proposed', label: DETERMINISTIC_LABELS.proposed, likelihood: proposed.likelihood, impact: proposed.impact, level: proposed.risk_level, kind: 'residual' },
      ],
    });
  }
  const items = [];
  for (const [key, value] of Object.entries(output)) {
    if (items.length >= 10) break;
    if (!SCALAR_KEYS.has(typeof value)) continue;
    items.push({ label: DETERMINISTIC_LABELS[key] ?? key.slice(0, 120), value: String(value).slice(0, 400) });
  }
  if (items.length) blocks.push({ type: 'key_values', items });
  const candidate = { ...rich, blocks: blocks.slice(0, 28) };
  const parsed = richOutputSchema.safeParse(candidate);
  return parsed.success ? parsed.data : rich;
}

// ── Field-level authoritative binding derivation ─────────────────────────────
// Walks the server-owned deterministic result (and deterministic output) and
// produces scalar bindings with stable paths and semantic groups. Only values
// actually present in server data become bindings; nothing is invented.
export function deriveDataBindings({ product, sourceId, deterministic = {}, output = null, source = 'deterministic' } = {}) {
  const bindings = [];
  const seen = new Set();
  const add = ({ group, path, value, unit = null }) => {
    if (bindings.length >= GENERATIVE_UI_LIMITS.maxDataBindings) return;
    if (path === '' || seen.has(path)) return;
    if (value === null || value === undefined) return;
    const valueType = typeof value;
    if (!['string', 'number', 'boolean'].includes(valueType)) return;
    if (valueType === 'number' && !Number.isFinite(value)) return;
    seen.add(path);
    const stored = valueType === 'string' ? value.slice(0, 400) : value;
    bindings.push({
      ref: `binding:${path}`.slice(0, 120),
      source,
      product,
      source_id: String(sourceId ?? 'server').slice(0, 120),
      path: path.slice(0, 160),
      group: String(group).slice(0, 60),
      value_type: valueType,
      value: stored,
      ...(unit ? { unit } : {}),
    });
  };

  const walk = (node, prefix, group, depth) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (Array.isArray(value)) {
        add({ group, path: `${path}.count`, value: value.length });
        if (value.length && value.every(entry => typeof entry === 'string')) {
          add({ group, path: `${path}.joined`, value: value.join(' · ') });
          value.slice(0, 10).forEach((entry, index) => add({ group, path: `${path}.${index}`, value: entry }));
        } else if (value.length && value.every(entry => typeof entry === 'number' || typeof entry === 'boolean')) {
          value.slice(0, 24).forEach((entry, index) => add({ group, path: `${path}.${index}`, value: entry }));
        }
      } else if (value && typeof value === 'object') {
        if (depth >= 1) continue;
        // One level of nested objects: baseline/proposed become their own
        // semantic groups so risk rows can be verified field-by-field.
        const nestedGroup = depth === 0 ? key : group;
        walk(value, path, nestedGroup, depth + 1);
      } else {
        add({ group, path, value });
      }
    }
  };

  walk(deterministic, '', 'deterministic', 0);
  if (output && typeof output === 'object') walk(output, '', 'output', 0);
  // Server-derived finding count mirrors the rich-output builder exactly:
  // an absent findings list means zero deterministic findings.
  if (product === 'firewall' && !seen.has('findings.count')) {
    const count = Array.isArray(deterministic.findings) ? deterministic.findings.length : 0;
    add({ group: 'deterministic', path: 'findings.count', value: count });
  }
  return bindings;
}

// Drops authoritative blocks whose values cannot be bound to server-owned
// data (model-authored metrics/charts never masquerade as verified figures).
export function sanitizeAuthoritativeBlocks({ richOutput, bindings, product = 'unknown' } = {}) {
  if (!richOutput || !Array.isArray(richOutput.blocks)) return { richOutput, removed: 0, limitations: [] };
  const index = buildBindingIndex(bindings);
  const kept = [];
  let removed = 0;
  for (const block of richOutput.blocks) {
    if (AUTHORITATIVE_BLOCK_TYPES.includes(block.type) && !authoritativeBlockIsBound(block, index)) {
      removed += 1;
      continue;
    }
    kept.push(block);
  }
  if (!removed) return { richOutput, removed: 0, limitations: [] };
  const candidate = { ...richOutput, blocks: kept };
  const parsed = richOutputSchema.safeParse(candidate);
  return {
    richOutput: parsed.success ? parsed.data : richOutput,
    removed,
    limitations: ['أُزيلت عناصر عرض قيمها غير مرتبطة بمصدر بيانات خادمي موثّق.'],
  };
}

function assertCapability(capabilityId) {
  const capability = CAPABILITY_BY_ID[capabilityId];
  if (!capability) {
    const error = new Error(`CAPABILITY_UNKNOWN:${capabilityId}`);
    error.code = 'CAPABILITY_UNKNOWN';
    throw error;
  }
  return capability;
}

function composeGenerativeUI({
  capabilityId, product, operation, status, richOutput, deterministic, output,
  verifiedEvidenceRefs, evidenceRefs, permission, permissionForAction, responseId,
  resourceId, limitations, dataShape, allowExecution = true,
}) {
  const shape = deriveDataShape(richOutput);
  const plan = planPresentation({ capabilityId, product, status, dataShape: dataShape ?? shape });
  const orderedBlocks = composeBlocks({ components: plan.components, blocks: richOutput?.blocks ?? [] });
  const bindings = deriveDataBindings({
    product, sourceId: capabilityId, deterministic: deterministic ?? {}, output: output ?? null,
  });
  let boundedRich = { ...richOutput, blocks: orderedBlocks };
  const mergedLimitations = [...(limitations ?? [])];
  if (status === 'COMPLETED') {
    const sanitized = sanitizeAuthoritativeBlocks({ richOutput: boundedRich, bindings, product });
    if (sanitized.removed > 0) {
      boundedRich = sanitized.richOutput;
      mergedLimitations.push(...sanitized.limitations);
    }
  }
  const parsedRich = richOutputSchema.parse(boundedRich);
  const dataRefs = [
    `capability:${capabilityId}`,
    `operation:${product}:${operation}`,
    ...bindings.slice(0, GENERATIVE_UI_LIMITS.maxDataRefs - 2).map(binding => binding.ref),
  ];
  const reviewQuestions = parsedRich.blocks.find(block => block.type === 'review_questions')?.questions ?? [];
  const actionParameters = product === 'human-gate' && reviewQuestions.length
    ? { questions: reviewQuestions.slice(0, 10) } : null;
  const actions = buildCapabilityActions({
    capabilityId, product, permission, permissionForAction, resourceId, status,
    parameters: actionParameters, allowExecution,
  });
  return buildGenerativeUI({
    responseId,
    capabilityId,
    product,
    operationId: `${product}/${operation}`,
    status,
    presentation: plan,
    richOutput: parsedRich,
    dataRefs,
    dataBindings: bindings,
    evidenceRefs,
    actions,
    limitations: mergedLimitations.slice(0, 8),
    verifiedEvidenceRefs,
    permission,
  });
}

export function buildCapabilityGenerativeUI({
  capabilityId,
  status = 'COMPLETED',
  richOutput,
  deterministic = {},
  output = null,
  verifiedEvidenceRefs = [],
  evidenceRefs = [],
  permission = null,
  permissionForAction = null,
  responseId = randomUUID(),
  resourceId = null,
  limitations = [],
  dataShape = null,
} = {}) {
  const capability = assertCapability(capabilityId);
  return composeGenerativeUI({
    capabilityId,
    product: capability.product,
    operation: capability.operation,
    status,
    richOutput,
    deterministic,
    output,
    verifiedEvidenceRefs,
    evidenceRefs,
    permission,
    permissionForAction,
    responseId,
    resourceId,
    limitations,
    dataShape,
  });
}

// Honest fallback when a verified presentation cannot be composed (binding
// failure, presentation error). No unverified value is ever displayed.
export function buildRestrictedGenerativeUI({
  product, operation, capabilityId = null, status = 'RESTRICTED',
  reasonCode = 'PRESENTATION_UNAVAILABLE', responseId = randomUUID(),
} = {}) {
  const capId = capabilityId ?? operationCapabilityId(product, operation);
  if (!capId || !CAPABILITY_BY_ID[capId]) {
    const error = new Error(`OPERATION_PRESENTATION_UNKNOWN:${product}/${operation}`);
    error.code = 'OPERATION_PRESENTATION_UNKNOWN';
    throw error;
  }
  const summary = 'تعذر بناء العرض الموثّق لهذه النتيجة؛ لم تُعرض أي قيم غير متحققة.';
  const rich = richOutputSchema.parse({
    schema_version: RICH_OUTPUT_VERSION,
    title: 'عرض محكوم',
    summary,
    blocks: [{ type: 'summary', text: summary }],
    limitations: [`رمز سبب التقييد: ${String(reasonCode).slice(0, 60)}`],
  });
  return buildGenerativeUI({
    responseId,
    capabilityId: capId,
    product,
    operationId: `${product}/${operation}`,
    status,
    presentation: { intent: 'explain', layout: 'single_column', components: ['summary', 'limitations'] },
    richOutput: rich,
    dataRefs: [],
    dataBindings: [],
    evidenceRefs: [],
    actions: [],
    limitations: rich.limitations,
    verifiedEvidenceRefs: [],
    permission: null,
  });
}

// Builds the same contract for the legacy product advisory operations (firewall
// advisory, risk advisory, human gate advisory, ledger explanation, secure chat
// completion and kernel workflow summary) so every product surface consumes the
// unified presentation layer.
export function buildOperationGenerativeUI({
  product,
  operation,
  status = 'COMPLETED',
  richOutput,
  deterministic = {},
  verifiedEvidenceRefs = [],
  evidenceRefs = [],
  responseId = randomUUID(),
  resourceId = null,
  limitations = [],
} = {}) {
  const capabilityId = operationCapabilityId(product, operation);
  if (!capabilityId || !CAPABILITY_BY_ID[capabilityId]) {
    const error = new Error(`OPERATION_PRESENTATION_UNKNOWN:${product}/${operation}`);
    error.code = 'OPERATION_PRESENTATION_UNKNOWN';
    throw error;
  }
  return composeGenerativeUI({
    capabilityId,
    product,
    operation,
    status,
    richOutput,
    deterministic,
    output: null,
    verifiedEvidenceRefs,
    evidenceRefs,
    permission: 'read',
    permissionForAction: null,
    responseId,
    resourceId,
    limitations,
    dataShape: null,
    allowExecution: false,
  });
}
