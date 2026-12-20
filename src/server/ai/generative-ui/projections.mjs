// R12.8.2-G (G.00) — Semantic data projection registry.
//
// F1-01 + F1-03 closure:
// - Every server-authoritative value exposed through Generative UI is projected
//   through an explicit per-capability allowlist. Nothing is copied "because it
//   exists" in a server result: internal identifiers, digests, raw payloads and
//   unrelated fields never become bindings.
// - Each projection carries a canonical semantic key (meaning), the field path,
//   the operational context, the authorized resource (when scoped), unit,
//   category, series and period when applicable.
// - A number bound under one semantic can never satisfy a value shown under a
//   different semantic. Methodology constants (3×3 matrix max score 9) are
//   projected as explicit bindings instead of being globally whitelisted.

// Metric labels emitted by the server-owned rich-output builders mapped to the
// exact semantics a value under that label must resolve to. A model-authored
// metric whose label is not in this map has no semantic and is rejected by the
// authoritative verification gate.
export const METRIC_SEMANTICS = Object.freeze({
  firewall: Object.freeze({
    'إجراء جدار الحماية': Object.freeze(['firewall.action']),
    'القاعدة': Object.freeze(['firewall.rule_id']),
    'إصدار القاعدة': Object.freeze(['firewall.rule_version']),
    'عدد النتائج': Object.freeze(['firewall.finding.count']),
  }),
  'risk-engine': Object.freeze({
    'الاحتمالية': Object.freeze(['risk.likelihood']),
    'الأثر': Object.freeze(['risk.impact']),
    'الدرجة': Object.freeze(['risk.score', 'risk.portfolio.highest_score']),
    'مستوى الخطر الكامن': Object.freeze(['risk.level']),
    'مستوى الخطر المتبقي': Object.freeze(['risk.residual.level']),
    'إجراء جدار الحماية المرتبط': Object.freeze(['firewall.action']),
    'إجمالي التقييمات': Object.freeze(['risk.portfolio.total']),
    'مخاطر منخفضة': Object.freeze(['risk.portfolio.low']),
    'مخاطر متوسطة': Object.freeze(['risk.portfolio.medium']),
    'مخاطر مرتفعة': Object.freeze(['risk.portfolio.high']),
    'فجوات الضوابط': Object.freeze(['risk.portfolio.control_gaps']),
  }),
  'secure-chat': Object.freeze({
    'مستوى الخطر الكامن': Object.freeze(['risk.level']),
    'الدرجة': Object.freeze(['risk.score', 'risk.scale.max']),
    'الاحتمالية': Object.freeze(['risk.likelihood']),
    'الأثر': Object.freeze(['risk.impact']),
    'مراجعة بشرية مطلوبة': Object.freeze(['secure-chat.review.required']),
    'مراجع الأدلة الموثقة': Object.freeze(['secure-chat.evidence.count']),
  }),
  kernel: Object.freeze({
    'حالة مسار العمل': Object.freeze(['kernel.workflow_state']),
    'نوع مسار العمل': Object.freeze(['kernel.workflow_kind']),
    'نهائي': Object.freeze(['kernel.terminal']),
    'عدد الخطوات': Object.freeze(['kernel.step_count']),
    'المنتجات المرتبطة': Object.freeze(['kernel.product_origins']),
    'إجراءات جدار الحماية': Object.freeze(['kernel.firewall_actions']),
    'تقييمات المخاطر': Object.freeze(['kernel.assessment_count']),
    'أعلى مستوى خطر': Object.freeze(['kernel.highest_risk_level', 'kernel.highest_risk_score', 'risk.scale.max']),
    'طلبات المراجعة': Object.freeze(['kernel.approval_count', 'kernel.pending_approval_count']),
    'قرار المحادثة المرتبط': Object.freeze(['kernel.latest_chat_decision']),
    'أحداث الدليل': Object.freeze(['kernel.ledger_event_count']),
  }),
});

// Semantic sets accepted for a risk matrix point, grouped so that all three
// values of one point must come from the same source group (same assessment or
// the same what-if side of the simulation).
export const RISK_MATRIX_SEMANTICS = Object.freeze({
  inherent: Object.freeze([
    Object.freeze(['risk.likelihood', 'risk.impact', 'risk.level']),
    Object.freeze(['risk.baseline.likelihood', 'risk.baseline.impact', 'risk.baseline.level']),
  ]),
  residual: Object.freeze([
    Object.freeze(['risk.residual.likelihood', 'risk.residual.impact', 'risk.residual.level']),
    Object.freeze(['risk.proposed.likelihood', 'risk.proposed.impact', 'risk.proposed.level']),
  ]),
});

export const RISK_COMPARISON_SEMANTICS = Object.freeze({
  inherent: RISK_MATRIX_SEMANTICS.inherent,
  residual: RISK_MATRIX_SEMANTICS.residual,
  score: Object.freeze(['risk.score', 'risk.baseline.score']),
});

const det = (path, semantic, extra = {}) => Object.freeze({
  source: 'deterministic', path, semantic, group: 'deterministic', ...extra,
});
const out = (path, semantic, extra = {}) => Object.freeze({
  source: 'output', path, semantic,
  group: extra.group ?? (path.includes('.') ? path.split('.')[0] : 'output'), ...extra,
});
const constant = (value, semantic, extra = {}) => Object.freeze({
  source: 'constant', semantic, group: 'methodology', constant: value, ...extra,
});

// Methodology constants of the approved 3×3 likelihood×impact risk matrix
// (evaluateRisk accepts 1..3 and score = likelihood × impact, max 9). They are
// bound as explicit methodology values so 9 (or 25 for a future 5×5) can never
// pass as an operational measure outside its methodology context.
const RISK_SCALE = [
  constant(3, 'risk.scale.size', { unit: 'level', category: 'methodology' }),
  constant(9, 'risk.scale.max', { unit: 'score', category: 'methodology' }),
];

const FIREWALL_CORE = [
  det('action', 'firewall.action', { category: 'decision' }),
  det('rule_id', 'firewall.rule_id', { category: 'decision' }),
  det('rule_version', 'firewall.rule_version', { category: 'decision' }),
  Object.freeze({
    source: 'deterministic', path: 'findings', semantic: 'firewall.finding.count',
    group: 'deterministic', count: true, default: 0, unit: 'finding', category: 'finding',
  }),
];

const RISK_ASSESSMENT = [
  det('likelihood', 'risk.likelihood', { category: 'risk_assessment' }),
  det('impact', 'risk.impact', { category: 'risk_assessment' }),
  det('score', 'risk.score', { category: 'risk_assessment' }),
  det('stored_score', 'risk.stored.score', { category: 'risk_assessment' }),
  det('risk_level', 'risk.level', { category: 'risk_assessment' }),
  det('stored_risk_level', 'risk.stored.level', { category: 'risk_assessment' }),
  det('residual_level', 'risk.residual.level', { category: 'risk_assessment' }),
  det('residual.risk_level', 'risk.residual.level', { category: 'risk_assessment' }),
  det('residual_likelihood', 'risk.residual.likelihood', { category: 'risk_assessment' }),
  det('residual.likelihood', 'risk.residual.likelihood', { category: 'risk_assessment' }),
  det('residual_impact', 'risk.residual.impact', { category: 'risk_assessment' }),
  det('residual.impact', 'risk.residual.impact', { category: 'risk_assessment' }),
  det('method_version', 'risk.method_version', { category: 'methodology' }),
  det('firewall_action', 'firewall.action', { category: 'decision' }),
  det('assessment_mutated', 'risk.assessment_mutated', { category: 'metadata' }),
  ...RISK_SCALE,
];

const RISK_PORTFOLIO = [
  det('total', 'risk.portfolio.total', { unit: 'assessment', category: 'portfolio' }),
  det('by_level.LOW', 'risk.portfolio.low', { unit: 'assessment', category: 'portfolio' }),
  det('by_level.MEDIUM', 'risk.portfolio.medium', { unit: 'assessment', category: 'portfolio' }),
  det('by_level.HIGH', 'risk.portfolio.high', { unit: 'assessment', category: 'portfolio' }),
  det('highest.score', 'risk.portfolio.highest_score', { unit: 'score', category: 'portfolio' }),
  det('highest.risk_level', 'risk.portfolio.highest_level', { category: 'portfolio' }),
  det('control_gap_count', 'risk.portfolio.control_gaps', { unit: 'assessment', category: 'portfolio' }),
  det('top_category', 'risk.portfolio.top_category', { category: 'portfolio' }),
  ...RISK_SCALE,
];

const WHAT_IF_OUTPUT = [
  out('baseline.likelihood', 'risk.baseline.likelihood', { group: 'baseline', category: 'risk_assessment' }),
  out('baseline.impact', 'risk.baseline.impact', { group: 'baseline', category: 'risk_assessment' }),
  out('baseline.score', 'risk.baseline.score', { group: 'baseline', unit: 'score', category: 'risk_assessment' }),
  out('baseline.risk_level', 'risk.baseline.level', { group: 'baseline', category: 'risk_assessment' }),
  out('proposed.likelihood', 'risk.proposed.likelihood', { group: 'proposed', category: 'risk_assessment' }),
  out('proposed.impact', 'risk.proposed.impact', { group: 'proposed', category: 'risk_assessment' }),
  out('proposed.score', 'risk.proposed.score', { group: 'proposed', unit: 'score', category: 'risk_assessment' }),
  out('proposed.risk_level', 'risk.proposed.level', { group: 'proposed', category: 'risk_assessment' }),
  out('delta', 'risk.delta', { unit: 'score', category: 'simulation' }),
  out('control_effectiveness_applied', 'risk.control_effectiveness_applied', { category: 'simulation' }),
  out('control_effectiveness_hint', 'risk.control_effectiveness_hint', { category: 'simulation' }),
  out('modelUsed', 'risk.model_used', { category: 'metadata' }),
];

const POLICY_SIMULATION_OUTPUT = [
  out('compared', 'firewall.simulation.compared', { unit: 'scenario', category: 'simulation' }),
  out('newly_allowed', 'firewall.simulation.newly_allowed', { unit: 'scenario', category: 'simulation' }),
  out('newly_blocked', 'firewall.simulation.newly_blocked', { unit: 'scenario', category: 'simulation' }),
  out('escalation_changes', 'firewall.simulation.escalation_changes', { unit: 'scenario', category: 'simulation' }),
  out('modelUsed', 'firewall.simulation.model_used', { category: 'metadata' }),
  det('mutations_applied', 'firewall.simulation.mutations_applied', { category: 'metadata' }),
];

const HUMAN_GATE_CORE = [
  det('state', 'human-gate.approval.state', { category: 'approval' }),
  det('approval_state', 'human-gate.approval.state', { category: 'approval' }),
  det('risk_level', 'risk.level', { category: 'risk_assessment' }),
  det('score', 'risk.score', { category: 'risk_assessment' }),
  det('residual_level', 'risk.residual.level', { category: 'risk_assessment' }),
  det('firewall_action', 'firewall.action', { category: 'decision' }),
  det('evidence_count', 'human-gate.evidence.count', { unit: 'evidence', category: 'evidence' }),
  det('workflow_linked', 'human-gate.workflow_linked', { category: 'workflow' }),
];

const LEDGER_CORE = [
  det('sequence_no', 'ledger.event.sequence_no', { category: 'event' }),
  det('event.sequence_no', 'ledger.event.sequence_no', { category: 'event' }),
  det('event_type', 'ledger.event.type', { category: 'event' }),
  det('event.event_type', 'ledger.event.type', { category: 'event' }),
  det('event_count', 'ledger.event.count', { unit: 'event', category: 'event' }),
  det('chain_state', 'ledger.chain.state', { category: 'integrity' }),
  det('chain_checked', 'ledger.chain.checked', { unit: 'event', category: 'integrity' }),
  det('integrity.state', 'ledger.chain.state', { category: 'integrity' }),
  det('integrity.checked', 'ledger.chain.checked', { unit: 'event', category: 'integrity' }),
  det('related_events', 'ledger.related.count', { unit: 'event', category: 'event' }),
  det('related', 'ledger.related.count', { count: true, unit: 'event', category: 'event' }),
  det('gap_detected', 'ledger.gap_detected', { category: 'gap' }),
  det('gap_count', 'ledger.gap.count', { unit: 'family', category: 'gap' }),
];

const SECURE_CHAT_ASSESSMENT = [
  det('assessment.id', 'secure-chat.assessment.id', { group: 'assessment', category: 'risk_assessment' }),
  det('assessment.asset_id', 'secure-chat.assessment.asset_id', { group: 'assessment', category: 'risk_assessment' }),
  det('assessment.asset_name', 'secure-chat.assessment.asset_name', { group: 'assessment', category: 'risk_assessment' }),
  det('assessment.likelihood', 'risk.likelihood', { group: 'assessment', category: 'risk_assessment' }),
  det('assessment.impact', 'risk.impact', { group: 'assessment', category: 'risk_assessment' }),
  det('assessment.score', 'risk.score', { group: 'assessment', unit: 'score', category: 'risk_assessment' }),
  det('assessment.risk_level', 'risk.level', { group: 'assessment', category: 'risk_assessment' }),
  det('assessment.method_version', 'risk.method_version', { group: 'assessment', category: 'methodology' }),
  det('assessment.requires_human_review', 'secure-chat.review.required', { group: 'assessment', category: 'governance' }),
  det('assessment.suggested_control', 'secure-chat.assessment.control', { group: 'assessment', category: 'control' }),
  det('evidence_count', 'secure-chat.evidence.count', { unit: 'evidence', category: 'evidence' }),
  ...RISK_SCALE,
];

const SECURE_CHAT_COMPLETION = [
  det('decision', 'secure-chat.decision', { category: 'decision' }),
  det('risk_level', 'secure-chat.risk_level', { category: 'decision' }),
  det('output_decision', 'secure-chat.output_decision', { category: 'decision' }),
  det('approval_id', 'secure-chat.approval_id', { category: 'reference' }),
  det('topic', 'secure-chat.topic', { category: 'request' }),
  det('depth', 'secure-chat.depth', { category: 'request' }),
  det('detail', 'secure-chat.detail', { category: 'request' }),
  ...SECURE_CHAT_ASSESSMENT,
];

const KERNEL_WORKFLOW = [
  det('workflow_state', 'kernel.workflow_state', { category: 'workflow' }),
  det('workflow_kind', 'kernel.workflow_kind', { category: 'workflow' }),
  det('kind', 'kernel.workflow_kind', { category: 'workflow' }),
  det('terminal', 'kernel.terminal', { category: 'workflow' }),
  det('step_count', 'kernel.step_count', { unit: 'step', category: 'workflow' }),
  det('pending_approvals', 'kernel.pending_approval_count', { unit: 'approval', category: 'governance' }),
  det('pending_approval_count', 'kernel.pending_approval_count', { unit: 'approval', category: 'governance' }),
  det('approval_count', 'kernel.approval_count', { unit: 'approval', category: 'governance' }),
  det('ledger_event_count', 'kernel.ledger_event_count', { unit: 'event', category: 'evidence' }),
  det('product_origins', 'kernel.product_origins', { join: ' · ', category: 'workflow' }),
  det('products_used', 'kernel.product_origins', { join: ' · ', category: 'workflow' }),
  det('firewall_actions', 'kernel.firewall_actions', { join: ' · ', category: 'decision' }),
  det('assessment_count', 'kernel.assessment_count', { unit: 'assessment', category: 'risk' }),
  det('highest_risk_level', 'kernel.highest_risk_level', { category: 'risk' }),
  det('highest_risk_score', 'kernel.highest_risk_score', { unit: 'score', category: 'risk' }),
  det('latest_chat_decision', 'kernel.latest_chat_decision', { category: 'decision' }),
  det('approval_statuses', 'kernel.approval_statuses', { join: ' · ', category: 'governance' }),
  det('inference_event_count', 'kernel.inference_event_count', { unit: 'event', category: 'evidence' }),
  ...RISK_SCALE,
];

// The per-capability allowlist. A capability absent from this map projects no
// bindings (and therefore cannot surface authoritative blocks).
export const DATA_PROJECTIONS = Object.freeze({
  // ── Firewall ───────────────────────────────────────────────────────────────
  'E-FW-01': [...FIREWALL_CORE],
  'E-FW-02': [...FIREWALL_CORE, det('existing_rules', 'firewall.rule_set.count', { unit: 'rule', category: 'policy' }), det('draft_only', 'firewall.policy.draft_only', { category: 'policy' })],
  'E-FW-03': [...FIREWALL_CORE],
  'E-FW-04': [...FIREWALL_CORE, det('related_events', 'firewall.related.count', { unit: 'event', category: 'investigation' })],
  'E-FW-05': [...FIREWALL_CORE, ...POLICY_SIMULATION_OUTPUT],

  // ── Risk Engine ────────────────────────────────────────────────────────────
  'E-RE-01': [...RISK_SCALE, det('signals', 'risk.discovery.signal_count', { count: true, default: 0, unit: 'signal', category: 'discovery' })],
  'E-RE-02': [...RISK_ASSESSMENT],
  'E-RE-03': [...RISK_ASSESSMENT, ...WHAT_IF_OUTPUT],
  'E-RE-04': [det('risk_level', 'risk.level', { category: 'risk_assessment' }), det('score', 'risk.score', { category: 'risk_assessment' }), det('mapping_only', 'risk.mapping_only', { category: 'metadata' }), ...RISK_SCALE],
  'E-RE-05': [...RISK_ASSESSMENT],
  'E-RE-06': [...RISK_PORTFOLIO],

  // ── Human Gate ─────────────────────────────────────────────────────────────
  'E-HG-01': [...HUMAN_GATE_CORE],
  'E-HG-02': [...HUMAN_GATE_CORE, det('description', 'human-gate.request.description', { category: 'request' }), det('title', 'human-gate.request.title', { category: 'request' })],
  'E-HG-03': [...HUMAN_GATE_CORE],
  'E-HG-04': [...HUMAN_GATE_CORE, det('human_review_required', 'human-gate.human_review_required', { category: 'governance' }), out('state', 'human-gate.approval.state', { category: 'approval' }), out('information_request_open', 'human-gate.information_request_open', { category: 'workflow' })],
  'E-HG-05': [...HUMAN_GATE_CORE, det('workflow_state', 'kernel.workflow_state', { category: 'workflow' }), det('dependent_workflows', 'human-gate.dependent_workflow_count', { unit: 'workflow', category: 'impact' }), det('pending_approvals', 'human-gate.pending_approval_count', { unit: 'approval', category: 'impact' })],
  'E-HG-06': [...HUMAN_GATE_CORE, det('review_readiness', 'human-gate.review_readiness', { category: 'readiness' })],
  'E-HG-07': [...HUMAN_GATE_CORE],

  // ── Ledger ─────────────────────────────────────────────────────────────────
  'E-LG-01': [det('matched_count', 'ledger.search.match_count', { count: true, default: 0, unit: 'event', category: 'search' })],
  'E-LG-02': [...LEDGER_CORE],
  'E-LG-03': [...LEDGER_CORE],
  'E-LG-04': [...LEDGER_CORE, { source: 'output', path: 'groups', semantic: 'ledger.correlation.group_count', group: 'output', count: true, default: 0, unit: 'group', category: 'correlation' }, { source: 'output', path: 'verified_relationships', semantic: 'ledger.correlation.verified_relationships', group: 'output', count: true, default: 0, unit: 'relationship', category: 'correlation' }],
  'E-LG-05': [...LEDGER_CORE, det('present', 'ledger.coverage.present', { join: ' · ', category: 'coverage' }), det('expected', 'ledger.coverage.expected', { join: ' · ', category: 'coverage' })],
  'E-LG-06': [...LEDGER_CORE, det('period', 'ledger.report.period', { category: 'report' }), det('product_coverage', 'ledger.report.coverage', { join: ' · ', category: 'report' })],

  // ── Secure Chat ────────────────────────────────────────────────────────────
  'E-SC-01': [...SECURE_CHAT_COMPLETION, det('advisory_only', 'secure-chat.advisory_only', { category: 'governance' }), det('compliance_claim_forbidden', 'secure-chat.compliance_claim_forbidden', { category: 'governance' })],
  'E-SC-02': [
    det('document.format', 'document.format', { category: 'document' }),
    det('document.bytes', 'document.bytes', { unit: 'byte', category: 'document' }),
    det('document.sections', 'document.sections', { unit: 'section', category: 'document' }),
    det('document.paragraphs', 'document.paragraphs', { unit: 'paragraph', category: 'document' }),
    det('document.clauses', 'document.clauses', { unit: 'clause', category: 'document' }),
    det('document.truncated', 'document.truncated', { category: 'document' }),
    det('document.injection_suspected', 'document.injection_suspected', { category: 'document' }),
    det('classification', 'document.classification', { category: 'governance' }),
  ],
  'E-SC-03': [det('permitted_tools', 'secure-chat.tools.permitted', { join: ' · ', category: 'tool' }), det('products_enabled', 'secure-chat.products.enabled', { join: ' · ', category: 'tool' })],
  'E-SC-04': [det('topic', 'secure-chat.topic', { category: 'request' }), det('detail', 'secure-chat.detail', { category: 'request' }), det('memory_items', 'secure-chat.memory_items', { unit: 'item', category: 'memory' }), det('authoritative', 'secure-chat.authoritative', { category: 'governance' })],
  'E-SC-05': [det('report_type', 'secure-chat.report.type', { category: 'report' }), det('metrics.events', 'secure-chat.metrics.events', { unit: 'event', category: 'report' }), det('metrics.assessments', 'secure-chat.metrics.assessments', { unit: 'assessment', category: 'report' }), det('metrics.pending_approvals', 'secure-chat.metrics.pending_approvals', { unit: 'approval', category: 'report' }), det('metrics.firewall_checks', 'secure-chat.metrics.firewall_checks', { unit: 'check', category: 'report' }), det('chain_state', 'ledger.chain.state', { category: 'integrity' })],
  'E-SC-06': [det('template', 'secure-chat.agentic.template', { category: 'workflow' }), det('available_tools', 'secure-chat.tools.available', { join: ' · ', category: 'tool' }), det('bound.maxSteps', 'secure-chat.agentic.max_steps', { unit: 'step', category: 'bound' }), det('bound.maxToolCalls', 'secure-chat.agentic.max_tool_calls', { unit: 'call', category: 'bound' }), det('bound.writeActions', 'secure-chat.agentic.write_actions', { category: 'bound' })],
  'E-SC-07': [det('products_enabled', 'secure-chat.products.enabled', { join: ' · ', category: 'tool' }), det('products_enabled', 'secure-chat.products.count', { count: true, default: 0, unit: 'product', category: 'tool' }), det('counts.firewall_checks', 'secure-chat.metrics.firewall_checks', { unit: 'check', category: 'metrics' }), det('counts.assessments', 'secure-chat.metrics.assessments', { unit: 'assessment', category: 'metrics' }), det('counts.pending_approvals', 'secure-chat.metrics.pending_approvals', { unit: 'approval', category: 'metrics' }), det('counts.events', 'secure-chat.metrics.events', { unit: 'event', category: 'metrics' }), det('highest_risk_level', 'secure-chat.highest_risk_level', { category: 'risk' })],

  // ── Kernel ─────────────────────────────────────────────────────────────────
  'E-KR-01': [...KERNEL_WORKFLOW],
  'E-KR-02': [...KERNEL_WORKFLOW],
  'E-KR-03': [...KERNEL_WORKFLOW],
  'E-KR-04': [...KERNEL_WORKFLOW],
  'E-KR-05': [
    det('counts.firewall_checks', 'kernel.counts.firewall_checks', { unit: 'check', category: 'metrics' }),
    det('counts.assessments', 'kernel.counts.assessments', { unit: 'assessment', category: 'metrics' }),
    det('counts.pending', 'kernel.counts.pending_approvals', { unit: 'approval', category: 'metrics' }),
    det('counts.events', 'kernel.counts.events', { unit: 'event', category: 'metrics' }),
    det('products_used', 'kernel.product_origins', { join: ' · ', category: 'workflow' }),
    det('open_blockers', 'kernel.pending_approval_count', { unit: 'approval', category: 'governance' }),
  ],
});

function readPath(node, path) {
  if (!node || typeof node !== 'object') return undefined;
  let current = node;
  for (const segment of String(path).split('.')) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined;
    if (!Object.prototype.hasOwnProperty.call(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

// Projects server-owned data into semantic bindings. Only fields named in the
// capability's allowlist are read; everything else stays server-side.
export function projectDataBindings({
  capabilityId, product, operation = null, resourceId = null,
  deterministic = {}, output = null, source = 'deterministic',
} = {}) {
  const projections = DATA_PROJECTIONS[capabilityId];
  if (!Array.isArray(projections) || !product) return [];
  const state = { deterministic: deterministic ?? {}, output: output ?? {} };
  const context = `${product}/${operation ?? 'capability'}`;
  const bindings = [];
  const seenPath = new Set();
  const byGroupSemantic = new Map();

  for (const entry of projections) {
    let value;
    let path;
    let group;
    if (entry.source === 'constant') {
      value = entry.constant;
      path = entry.semantic;
      group = entry.group ?? 'methodology';
    } else {
      const base = state[entry.source];
      const raw = readPath(base, entry.path);
      if (entry.count) {
        value = Array.isArray(raw) ? raw.length : (raw === undefined || raw === null ? entry.default : undefined);
      } else if (entry.join) {
        value = Array.isArray(raw) ? raw.filter(item => typeof item === 'string' || typeof item === 'number').join(entry.join ?? ' · ') : raw;
      } else {
        value = raw;
      }
      path = entry.path;
      group = entry.group ?? entry.source;
    }
    if (value === null || value === undefined) continue;
    const valueType = typeof value;
    if (!['string', 'number', 'boolean'].includes(valueType)) continue;
    if (valueType === 'number' && !Number.isFinite(value)) continue;
    if (valueType === 'string' && value.trim() === '') continue;
    if (bindings.length >= 64) break;

    const dedupeKey = `${group}|${entry.semantic}`;
    const existing = byGroupSemantic.get(dedupeKey);
    if (existing) {
      const same = existing.value_type === valueType && String(existing.value) === String(value);
      if (same) continue;
      const error = new Error(`BINDING_SEMANTIC_CONFLICT:${entry.semantic}`);
      error.code = 'BINDING_SEMANTIC_CONFLICT';
      throw error;
    }
    let ref = `binding:${path}`.slice(0, 120);
    if (seenPath.has(ref)) ref = `binding:${path}.${entry.semantic}`.slice(0, 120);
    if (seenPath.has(ref)) continue;
    seenPath.add(ref);
    const stored = valueType === 'string' ? value.slice(0, 400) : value;
    const binding = {
      ref,
      source: entry.source === 'constant' ? 'deterministic' : (entry.source === 'output' ? source : source),
      product,
      source_id: String(capabilityId ?? 'server').slice(0, 120),
      path: path.slice(0, 160),
      field: String(entry.field ?? path.split('.').pop() ?? entry.semantic).slice(0, 80),
      semantic: entry.semantic,
      group: String(group).slice(0, 60),
      resource_id: entry.source === 'constant' ? null : (resourceId ?? null),
      context,
      value_type: valueType,
      value: stored,
      unit: entry.unit ?? null,
      series: entry.series ?? null,
      category: entry.category ?? null,
      period: entry.period ?? null,
    };
    byGroupSemantic.set(dedupeKey, binding);
    bindings.push(binding);
  }
  return bindings;
}
