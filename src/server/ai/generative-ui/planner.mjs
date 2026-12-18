// R12.8.2-F — Deterministic presentation planner.
//
// Selects intent, layout and component composition from the capability map and
// the shape of the available data. No model call is made here: the same input
// always produces the same presentation. Model-proposed layout is intentionally
// not supported in v1 (the contract accepts only server-chosen layouts).

import { PRESENTATION_INTENTS, PRESENTATION_LAYOUTS } from './contract.mjs';
import { COMPONENT_REGISTRY, UNREGISTERED_BRANCH_TYPES } from './registry.mjs';

export const PRESENTATION_MAP = Object.freeze({
  // AI Firewall
  'E-FW-01': { product: 'firewall', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'threat_finding', 'risk_matrix', 'evidence', 'limitations'] },
  'E-FW-02': { product: 'firewall', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'markdown_section', 'control_cards', 'comparison_table'] },
  'E-FW-03': { product: 'firewall', intent: 'compare', layout: 'comparison', components: ['summary', 'redaction_comparison', 'limitations'] },
  'E-FW-04': { product: 'firewall', intent: 'investigate', layout: 'timeline_detail', components: ['summary', 'event_timeline', 'evidence_graph', 'threat_finding', 'evidence'] },
  'E-FW-05': { product: 'firewall', intent: 'simulate', layout: 'comparison', components: ['summary', 'comparison_table', 'decision_comparison'] },
  // Risk Engine
  'E-RE-01': { product: 'risk-engine', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'risk_matrix'] },
  'E-RE-02': { product: 'risk-engine', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'control_cards', 'prioritized_recommendations'] },
  'E-RE-03': { product: 'risk-engine', intent: 'simulate', layout: 'grid', components: ['summary', 'risk_matrix', 'risk_comparison', 'key_values'] },
  'E-RE-04': { product: 'risk-engine', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'comparison_table', 'key_values'] },
  'E-RE-05': { product: 'risk-engine', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'mitigation_plan', 'prioritized_recommendations'] },
  'E-RE-06': { product: 'risk-engine', intent: 'report', layout: 'metric_group', components: ['summary', 'metric_group', 'risk_comparison', 'prioritized_recommendations', 'limitations'] },
  // Human Gate
  'E-HG-01': { product: 'human-gate', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'review_questions'] },
  'E-HG-02': { product: 'human-gate', intent: 'decide', layout: 'comparison', components: ['summary', 'decision_comparison', 'evidence', 'limitations'] },
  'E-HG-03': { product: 'human-gate', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'evidence_citations', 'evidence_gap'] },
  'E-HG-04': { product: 'human-gate', intent: 'compare', layout: 'comparison', components: ['summary', 'decision_comparison', 'evidence'] },
  'E-HG-05': { product: 'human-gate', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'flow_diagram', 'key_values'] },
  'E-HG-06': { product: 'human-gate', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'evidence_gap', 'review_questions'] },
  'E-HG-07': { product: 'human-gate', intent: 'form', layout: 'form', components: ['summary', 'key_values', 'review_questions'] },
  // Ledger
  'E-LG-01': { product: 'ledger', intent: 'investigate', layout: 'summary_detail', components: ['summary', 'table', 'event_timeline'] },
  'E-LG-02': { product: 'ledger', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'evidence_citations'] },
  'E-LG-03': { product: 'ledger', intent: 'investigate', layout: 'timeline_detail', components: ['summary', 'event_timeline', 'evidence_graph'] },
  'E-LG-04': { product: 'ledger', intent: 'investigate', layout: 'graph_inspector', components: ['summary', 'evidence_graph', 'key_values'] },
  'E-LG-05': { product: 'ledger', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'evidence_gap', 'comparison_table'] },
  'E-LG-06': { product: 'ledger', intent: 'report', layout: 'report_sections', components: ['summary', 'markdown_section', 'table', 'evidence_citations', 'limitations'] },
  // Secure Chat
  'E-SC-01': { product: 'secure-chat', intent: 'explain', layout: 'single_column', components: ['summary', 'markdown_section', 'evidence_citations'] },
  'E-SC-02': { product: 'secure-chat', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'markdown_section', 'limitations'] },
  'E-SC-03': { product: 'secure-chat', intent: 'workflow', layout: 'workflow_steps', components: ['summary', 'flow_diagram', 'key_values'] },
  'E-SC-04': { product: 'secure-chat', intent: 'explain', layout: 'single_column', components: ['summary', 'markdown_section'] },
  'E-SC-05': { product: 'secure-chat', intent: 'report', layout: 'report_sections', components: ['summary', 'markdown_section', 'table', 'evidence_citations'] },
  'E-SC-06': { product: 'secure-chat', intent: 'workflow', layout: 'workflow_steps', components: ['summary', 'flow_diagram', 'key_values'] },
  'E-SC-07': { product: 'secure-chat', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'table', 'related_operations'] },
  // Kernel
  'E-KR-01': { product: 'kernel', intent: 'workflow', layout: 'workflow_steps', components: ['summary', 'flow_diagram', 'key_values'] },
  'E-KR-02': { product: 'kernel', intent: 'investigate', layout: 'graph_inspector', components: ['summary', 'evidence_graph', 'event_timeline'] },
  'E-KR-03': { product: 'kernel', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'key_values', 'prioritized_recommendations'] },
  'E-KR-04': { product: 'kernel', intent: 'decide', layout: 'summary_detail', components: ['summary', 'prioritized_recommendations', 'related_operations'] },
  'E-KR-05': { product: 'kernel', intent: 'analyze', layout: 'summary_detail', components: ['summary', 'metric_group', 'table'] },
});

const CHART_BLOCKS = new Set(['bar_chart', 'line_chart']);
const NON_SUCCESS = new Set(['BLOCKED', 'FAILED', 'RESTRICTED', 'ERROR', 'EMPTY']);

function fail(code, message) {
  const error = new Error(`${code}:${message}`);
  error.code = code;
  return error;
}

// Current inventory of rich-output types, verified at plan time.
export const REGISTERED_COMPONENT_COUNT = UNREGISTERED_BRANCH_TYPES.length;

export function planPresentation({ capabilityId, product, status = 'COMPLETED', dataShape = {} } = {}) {
  const entry = PRESENTATION_MAP[capabilityId];
  if (!entry) throw fail('PRESENTATION_UNKNOWN_CAPABILITY', capabilityId);
  if (product && entry.product !== product) throw fail('PRESENTATION_PRODUCT_MISMATCH', capabilityId);
  if (NON_SUCCESS.has(status)) {
    return { intent: 'explain', layout: 'single_column', components: ['summary', 'limitations'] };
  }
  let components = [...entry.components];
  // A chart without at least two categories is noise; fall back to key values.
  const categories = Number(dataShape.categories ?? 0);
  if (categories > 0 && categories < 2) {
    components = components.map(type => (CHART_BLOCKS.has(type) ? 'key_values' : type));
  }
  for (const type of components) {
    if (UNREGISTERED_BRANCH_TYPES.includes(type)) throw fail('PRESENTATION_UNREGISTERED_COMPONENT', type);
  }
  if (!PRESENTATION_INTENTS.includes(entry.intent)) throw fail('PRESENTATION_INTENT', entry.intent);
  if (!PRESENTATION_LAYOUTS.includes(entry.layout)) throw fail('PRESENTATION_LAYOUT', entry.layout);
  return { intent: entry.intent, layout: entry.layout, components };
}

// Keeps the summary first and limitations last; planned component types are
// placed in plan order when present, and any additional server-generated block
// is preserved (never dropped). Only unregistered types are excluded.
export function composeBlocks({ components = [], blocks = [] } = {}) {
  const known = block => Object.prototype.hasOwnProperty.call(COMPONENT_REGISTRY, block.type);
  const present = blocks.filter(known);
  const summary = present.filter(block => block.type === 'summary');
  const limitations = present.filter(block => block.type === 'limitations');
  const middle = present.filter(block => block.type !== 'summary' && block.type !== 'limitations');
  const ordered = [];
  for (const type of components) {
    for (const block of middle) {
      if (block.type === type && !ordered.includes(block)) ordered.push(block);
    }
  }
  for (const block of middle) if (!ordered.includes(block)) ordered.push(block);
  return [...summary, ...ordered, ...limitations];
}

export function capabilityPresentationManifest() {
  return Object.freeze(Object.fromEntries(
    Object.entries(PRESENTATION_MAP).map(([id, entry]) => [id, Object.freeze({ ...entry, components: Object.freeze([...entry.components]) })]),
  ));
}
