// R12.8.2-F — Composes a Generative UI contract for a capability response.
//
// Single server-side entry point: reads the capability from the authoritative
// catalog, plans the deterministic presentation, orders the existing rich
// blocks, derives server-owned data references and resolves governed actions.

import { randomUUID } from 'node:crypto';
import { CAPABILITY_BY_ID } from '../capability-catalog.mjs';
import { richOutputSchema } from '../rich-output.mjs';
import { buildGenerativeUI } from './contract.mjs';
import { planPresentation, composeBlocks } from './planner.mjs';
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

export function buildCapabilityGenerativeUI({
  capabilityId,
  status = 'COMPLETED',
  richOutput,
  verifiedEvidenceRefs = [],
  evidenceRefs = [],
  permission = null,
  permissionForAction = null,
  responseId = randomUUID(),
  resourceId = null,
  limitations = [],
} = {}) {
  const capability = CAPABILITY_BY_ID[capabilityId];
  if (!capability) {
    const error = new Error(`CAPABILITY_UNKNOWN:${capabilityId}`);
    error.code = 'CAPABILITY_UNKNOWN';
    throw error;
  }
  const plan = planPresentation({ capabilityId, product: capability.product, status });
  const orderedBlocks = composeBlocks({ components: plan.components, blocks: richOutput?.blocks ?? [] });
  const bounded = { ...richOutput, blocks: orderedBlocks.slice(0, 28) };
  const dataRefs = [`capability:${capabilityId}`, `operation:${capability.product}:${capability.operation}`];
  const actions = buildCapabilityActions({
    capabilityId, product: capability.product, permission, permissionForAction, resourceId,
  });
  return buildGenerativeUI({
    responseId,
    capabilityId,
    product: capability.product,
    operationId: `${capability.product}/${capability.operation}`,
    status,
    presentation: plan,
    richOutput: bounded,
    dataRefs,
    evidenceRefs,
    actions,
    limitations,
    verifiedEvidenceRefs,
    permission,
  });
}
