// R12.8.2-F.1 — Deterministic adaptive presentation planner.
//
// Selects intent, layout and component composition from the capability map and
// the actual shape of the available data. No model call is made here: the same
// input always produces the same presentation. Static capability mappings are
// kept as product-specific constraints and defaults; the planner then adapts
// them to the verified blocks present in the response (never inventing blocks
// that do not exist).

import { PRESENTATION_INTENTS, PRESENTATION_LAYOUTS, GENERATIVE_UI_LIMITS } from './contract.mjs';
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
const TIMELINE_BLOCKS = ['event_timeline', 'timeline'];
const GRAPH_BLOCKS = ['evidence_graph', 'architecture_diagram'];
const FLOW_BLOCKS = ['flow_diagram'];
const COMPARISON_BLOCKS = ['comparison_table', 'decision_comparison', 'risk_comparison'];
const METRIC_BLOCKS = ['metric_group', 'key_values'];
const REPORT_BLOCKS = ['markdown_section'];

function fail(code, message) {
  const error = new Error(`${code}:${message}`);
  error.code = code;
  return error;
}

// Current inventory of rich-output types, derived from the trusted registry.
export const REGISTERED_COMPONENT_COUNT = Object.keys(COMPONENT_REGISTRY).length;

// Derives the actual data shape from a validated rich output. Deterministic:
// same blocks always produce the same shape.
export function deriveDataShape(richOutput = {}) {
  const blocks = Array.isArray(richOutput?.blocks) ? richOutput.blocks : [];
  const blockTypes = blocks.map(block => block?.type).filter(type => typeof type === 'string');
  const present = new Set(blockTypes);
  const charts = blocks.filter(block => CHART_BLOCKS.has(block?.type));
  const categories = charts.reduce((max, block) => Math.max(max, Array.isArray(block.categories) ? block.categories.length : 0), 0);
  const rows = blocks.reduce((total, block) => {
    if (Array.isArray(block?.rows)) return total + block.rows.length;
    if (Array.isArray(block?.items)) return total + block.items.length;
    if (Array.isArray(block?.metrics)) return total + block.metrics.length;
    if (Array.isArray(block?.events)) return total + block.events.length;
    return total;
  }, 0);
  const series = charts.reduce((total, block) => total + (Array.isArray(block.series) ? block.series.length : 0), 0);
  const has = types => types.some(type => present.has(type));
  return Object.freeze({
    blockTypes: Object.freeze([...new Set(blockTypes)]),
    blockCount: blockTypes.length,
    categories,
    rows,
    series,
    hasTimeline: has(TIMELINE_BLOCKS),
    hasGraph: has(GRAPH_BLOCKS),
    hasFlow: has(FLOW_BLOCKS),
    hasComparison: has(COMPARISON_BLOCKS),
    hasMetrics: has(METRIC_BLOCKS),
    hasRiskMatrix: present.has('risk_matrix'),
    hasChart: charts.length > 0,
    hasReportSections: has(REPORT_BLOCKS),
    empty: !present.has('summary') && blockTypes.length === 0 || blockTypes.every(type => type === 'summary' || type === 'limitations'),
  });
}

function isRegisteredComponent(type) {
  return Object.prototype.hasOwnProperty.call(COMPONENT_REGISTRY, type);
}

// Deterministic layout adaptation based on the data actually present. A layout
// that requires data the response does not contain falls back to a truthful
// summary/detail composition rather than rendering an empty shell.
function adaptLayout(layout, shape) {
  if (!shape || shape.blockTypes?.length === undefined) return layout;
  if (shape.empty) return 'single_column';
  if (layout === 'timeline_detail' && !shape.hasTimeline) return 'summary_detail';
  if (layout === 'graph_inspector' && !shape.hasGraph) return 'summary_detail';
  if (layout === 'comparison' && !shape.hasComparison) return 'summary_detail';
  if (layout === 'workflow_steps' && !shape.hasFlow) return 'summary_detail';
  if (layout === 'metric_group' && !shape.hasMetrics) return 'summary_detail';
  if (layout === 'form' && !shape.hasReportSections && shape.blockCount > 0 && shape.rows === 0) {
    // A form layout is valid only when the response carries structured input
    // guidance (questions/metrics); otherwise summary/detail is honest.
    const hasFormGuidance = shape.blockTypes?.some(type => type === 'review_questions' || type === 'key_values');
    if (!hasFormGuidance) return 'summary_detail';
  }
  return layout;
}

export function planPresentation({ capabilityId, product, status = 'COMPLETED', dataShape = null, blocks = null } = {}) {
  const entry = PRESENTATION_MAP[capabilityId];
  if (!entry) throw fail('PRESENTATION_UNKNOWN_CAPABILITY', capabilityId);
  if (product && entry.product !== product) throw fail('PRESENTATION_PRODUCT_MISMATCH', capabilityId);
  if (NON_SUCCESS.has(status)) {
    return { intent: 'explain', layout: 'single_column', components: ['summary', 'limitations'] };
  }
  const shape = dataShape ?? (Array.isArray(blocks) ? deriveDataShape({ blocks }) : null);
  let components = [...entry.components];
  let layout = entry.layout;
  let intent = entry.intent;

  if (shape) {
    // A chart without at least two categories is noise; fall back to key values.
    const categories = Number(shape.categories ?? 0);
    if (categories > 0 && categories < 2) {
      components = components.map(type => (CHART_BLOCKS.has(type) ? 'key_values' : type));
    }
    if (shape.empty) {
      components = ['summary', ...(components.includes('limitations') ? ['limitations'] : [])];
      layout = 'single_column';
      intent = 'explain';
    } else {
      layout = adaptLayout(layout, shape);
      // R12.8.2-G-D05 — Secure Chat analytical answers: when a verified risk
      // matrix is present, adapt the presentation to an analytical grid with
      // indicators and matrix before the narrative sections.
      if (capabilityId === 'E-SC-01' && shape.hasRiskMatrix) {
        layout = 'grid';
        intent = 'analyze';
        components = [
          'summary', 'metric_group', 'risk_matrix', 'risk_comparison',
          'expandable_details', 'markdown_section', 'key_values', 'evidence_citations',
        ];
      }
      // Include the actual block types present so composition order reflects
      // the response content; summary first, limitations last.
      for (const type of shape.blockTypes ?? []) {
        if (type === 'summary' || type === 'limitations') continue;
        if (!components.includes(type) && isRegisteredComponent(type) && components.length < 12) components.push(type);
      }
    }
  }

  for (const type of components) {
    if (!isRegisteredComponent(type)) throw fail('PRESENTATION_UNREGISTERED_COMPONENT', type);
  }
  if (!PRESENTATION_INTENTS.includes(intent)) throw fail('PRESENTATION_INTENT', intent);
  if (!PRESENTATION_LAYOUTS.includes(layout)) throw fail('PRESENTATION_LAYOUT', layout);
  return { intent, layout, components: components.slice(0, 12) };
}

// Keeps the summary first and limitations last; planned component types are
// placed in plan order when present, and any additional server-generated block
// is preserved (never dropped). Only unregistered types are excluded. When the
// block list exceeds the contract limit, summary and limitations are always
// retained and middle blocks are truncated from the end.
export function composeBlocks({ components = [], blocks = [], limit = GENERATIVE_UI_LIMITS.maxBlocks } = {}) {
  const known = block => Object.prototype.hasOwnProperty.call(COMPONENT_REGISTRY, block.type);
  const present = blocks.filter(known);
  const summary = present.filter(block => block.type === 'summary').slice(0, 1);
  const limitations = present.filter(block => block.type === 'limitations').slice(-1);
  const middle = present.filter(block => block.type !== 'summary' && block.type !== 'limitations');
  const ordered = [];
  for (const type of components) {
    for (const block of middle) {
      if (block.type === type && !ordered.includes(block)) ordered.push(block);
    }
  }
  for (const block of middle) if (!ordered.includes(block)) ordered.push(block);
  const reserved = summary.length + limitations.length;
  const budget = Math.max(0, limit - reserved);
  return [...summary, ...ordered.slice(0, budget), ...limitations];
}

export function capabilityPresentationManifest() {
  return Object.freeze(Object.fromEntries(
    Object.entries(PRESENTATION_MAP).map(([id, entry]) => [id, Object.freeze({ ...entry, components: Object.freeze([...entry.components]) })]),
  ));
}

export { UNREGISTERED_BRANCH_TYPES };
