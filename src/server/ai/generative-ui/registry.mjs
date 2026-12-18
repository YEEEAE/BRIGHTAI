// R12.8.2-F — Trusted component registry (closed allowlist).
//
// Every renderable block type from the existing rich-output v2 contract is
// registered here with its validated schema, interaction surface, accessibility
// contract, RTL notes, limits and fallback. The model can never introduce a
// component that is not in this registry, and the client renderer mirrors it.

import { RICH_BLOCK_BRANCHES } from '../rich-output.mjs';
import { GENERATIVE_UI_CONTRACT } from './contract.mjs';

const branchByType = Object.fromEntries(
  RICH_BLOCK_BRANCHES.map(branch => [branch.shape.type.value, branch]),
);

const component = (id, meta) => Object.freeze({
  id,
  contractVersion: GENERATIVE_UI_CONTRACT,
  propsSchema: branchByType[id],
  fallback: 'text_summary',
  maxInstances: 1,
  ...meta,
});

export const COMPONENT_REGISTRY = Object.freeze({
  // Narrative and knowledge
  summary: component('summary', {
    family: 'narrative', interactions: [], maxInstances: 1,
    a11y: { role: 'note', textAlternative: true, keyboard: [] },
    rtl: 'text flows RTL; mixed technical tokens isolated LTR',
  }),
  markdown_section: component('markdown_section', {
    family: 'narrative', interactions: ['expand'],
    a11y: { role: 'region', textAlternative: true, keyboard: [] },
    rtl: 'headings and paragraphs RTL; lists use logical padding',
  }),
  expandable_details: component('expandable_details', {
    family: 'narrative', interactions: ['expand'],
    a11y: { role: 'group', textAlternative: true, keyboard: ['Enter', 'Space'] },
    rtl: 'native details/summary follows document direction',
  }),
  limitations: component('limitations', {
    family: 'narrative', interactions: [],
    a11y: { role: 'note', textAlternative: true, keyboard: [] }, rtl: 'RTL list',
  }),
  evidence_citations: component('evidence_citations', {
    family: 'narrative', interactions: ['copy'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab'] },
    rtl: 'hashes and references LTR via code/bdi',
  }),
  related_operations: component('related_operations', {
    family: 'governance', interactions: ['navigate'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab'] },
    rtl: 'operation identifiers LTR isolated',
  }),
  evidence_gap: component('evidence_gap', {
    family: 'governance', interactions: ['expand'],
    a11y: { role: 'region', textAlternative: true, keyboard: [] }, rtl: 'RTL lists',
  }),
  review_questions: component('review_questions', {
    family: 'governance', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'RTL list',
  }),
  key_values: component('key_values', {
    family: 'metrics', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'labels RTL, numeric values LTR',
  }),
  metric_group: component('metric_group', {
    family: 'metrics', interactions: ['select'],
    a11y: { role: 'group', textAlternative: true, keyboard: ['Tab'] },
    rtl: 'numbers and units LTR-safe; labels RTL',
  }),
  checklist: component('checklist', {
    family: 'narrative', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'RTL list',
  }),
  recommendations: component('recommendations', {
    family: 'narrative', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'RTL list',
  }),
  finding: component('finding', {
    family: 'security', interactions: [],
    a11y: { role: 'article', textAlternative: true, keyboard: [] }, rtl: 'severity chip with text label',
  }),
  threat_finding: component('threat_finding', {
    family: 'security', interactions: ['expand'],
    a11y: { role: 'article', textAlternative: true, keyboard: [] }, rtl: 'rule ids LTR isolated',
  }),
  redaction_comparison: component('redaction_comparison', {
    family: 'security', interactions: ['expand'],
    a11y: { role: 'region', textAlternative: true, keyboard: [] }, rtl: 'before/after labels RTL',
  }),
  control_cards: component('control_cards', {
    family: 'tables', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'RTL cards',
  }),
  // Analytical visualization
  bar_chart: component('bar_chart', {
    family: 'visualization', interactions: ['select', 'filter'],
    a11y: { role: 'img', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'bars ordered RTL; values and units LTR-safe',
  }),
  line_chart: component('line_chart', {
    family: 'visualization', interactions: ['select', 'filter'],
    a11y: { role: 'img', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'time axis keeps chronological order; numbers LTR-safe',
  }),
  risk_matrix: component('risk_matrix', {
    family: 'visualization', interactions: ['select'],
    a11y: { role: 'img', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'impact axis order preserved; labels RTL, numbers LTR-safe',
  }),
  risk_comparison: component('risk_comparison', {
    family: 'visualization', interactions: ['expand'],
    a11y: { role: 'table', textAlternative: true, keyboard: ['Tab'] }, rtl: 'RTL table with LTR numeric columns',
  }),
  // Tables and comparisons
  table: component('table', {
    family: 'tables', interactions: ['sort', 'filter', 'expand'],
    a11y: { role: 'table', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'RTL columns; numeric cells LTR-safe',
  }),
  comparison_table: component('comparison_table', {
    family: 'tables', interactions: ['sort', 'expand'],
    a11y: { role: 'table', textAlternative: true, keyboard: ['Tab'] }, rtl: 'RTL table',
  }),
  decision_comparison: component('decision_comparison', {
    family: 'tables', interactions: ['expand'],
    a11y: { role: 'region', textAlternative: true, keyboard: [] },
    rtl: 'options RTL; authority note always visible',
  }),
  // Relationships and chronology
  timeline: component('timeline', {
    family: 'chronology', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'chronological order preserved',
  }),
  event_timeline: component('event_timeline', {
    family: 'chronology', interactions: ['select', 'expand'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'chronological order preserved; hashes LTR isolated',
  }),
  evidence_graph: component('evidence_graph', {
    family: 'relationship', interactions: ['select', 'expand'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'node labels RTL; edges keep from→to semantic order',
  }),
  flow_diagram: component('flow_diagram', {
    family: 'relationship', interactions: ['select', 'expand'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab', 'Enter'] },
    rtl: 'step order preserved; labels RTL',
  }),
  architecture_diagram: component('architecture_diagram', {
    family: 'relationship', interactions: ['select'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab'] },
    rtl: 'layer names RTL; component ids LTR isolated',
  }),
  prioritized_recommendations: component('prioritized_recommendations', {
    family: 'narrative', interactions: [],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'priorities LTR-safe, text RTL',
  }),
  mitigation_plan: component('mitigation_plan', {
    family: 'narrative', interactions: ['expand'],
    a11y: { role: 'list', textAlternative: true, keyboard: [] }, rtl: 'RTL ordered list',
  }),
  evidence: component('evidence', {
    family: 'governance', interactions: ['copy'],
    a11y: { role: 'list', textAlternative: true, keyboard: ['Tab'] }, rtl: 'hashes LTR isolated',
  }),
  // Technical content
  code_block: component('code_block', {
    family: 'technical', interactions: ['copy'],
    a11y: { role: 'group', textAlternative: true, keyboard: ['Tab'] },
    rtl: 'code stays LTR inside RTL document',
  }),
  math_expression: component('math_expression', {
    family: 'technical', interactions: [],
    a11y: { role: 'math', textAlternative: true, keyboard: [] },
    rtl: 'expressions LTR isolated with description in Arabic',
  }),
});

export const REGISTERED_COMPONENT_TYPES = Object.freeze(Object.keys(COMPONENT_REGISTRY));

export function getComponent(type) {
  const entry = COMPONENT_REGISTRY[type];
  if (!entry) {
    const error = new Error(`UNKNOWN_COMPONENT:${type}`);
    error.code = 'UNKNOWN_COMPONENT';
    throw error;
  }
  return entry;
}

export function assertRegisteredComponent(type) {
  return getComponent(type);
}

export function unknownComponentTypes(types = []) {
  return types.filter(type => !Object.prototype.hasOwnProperty.call(COMPONENT_REGISTRY, type));
}

export function registryManifest() {
  return Object.freeze(Object.fromEntries(
    Object.entries(COMPONENT_REGISTRY).map(([id, entry]) => [id, Object.freeze({
      id: entry.id,
      family: entry.family,
      contractVersion: entry.contractVersion,
      interactions: entry.interactions,
      a11y: entry.a11y,
      rtl: entry.rtl,
      maxInstances: entry.maxInstances,
      fallback: entry.fallback,
    })]),
  ));
}

// Every rich-output branch must be registered — a missing type would render an
// empty placeholder, which is a defect, not a silent omission.
export const UNREGISTERED_BRANCH_TYPES = Object.freeze(
  Object.keys(branchByType).filter(type => !COMPONENT_REGISTRY[type]),
);
