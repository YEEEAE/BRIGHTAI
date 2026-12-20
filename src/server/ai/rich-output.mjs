// R12.7.1 — Rich Structured AI Output protocol v2 (server-validated semantic blocks).
//
// The model never emits HTML, JavaScript, CSS or executable markup. It returns
// semantic content constrained by the strict product JSON contract; this module
// validates every field, verifies evidence references against a server-owned
// verified set, maps deterministic results into a typed block list, and a safe
// renderer displays it. Every string is plain text rendered with textContent.

import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';

export const RICH_OUTPUT_VERSION = '2.0';
export const RICH_OUTPUT_CONTRACT = 'aigas-rich-output-v2';

export const RICH_STATUSES = Object.freeze(['COMPLETED', 'BLOCKED', 'FAILED', 'PENDING_REVIEW']);

const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const CONTROL_CHARS_KEEP_TAB = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const sanitize = value => String(value)
  .replace(CONTROL_CHARS, '')
  .replace(/</g, '‹').replace(/>/g, '›')
  .replace(/\b(?:javascript|data|vbscript)\s*:/gi, '')
  .trim();
// Technical content (code, math) keeps comparison operators and newlines. It is
// still rendered with textContent, so it can never execute.
const sanitizeTechnical = value => String(value)
  .replace(/\r\n?/g, '\n')
  .replace(CONTROL_CHARS_KEEP_TAB, '')
  .trim();

const text = (max = 800) => z.string().trim().min(1).max(max).transform(sanitize);
const optionalText = (max = 800) => z.string().trim().max(max).transform(sanitize).optional();
const nullableText = (max = 800) => z.string().trim().max(max).transform(sanitize).nullable();
const technical = (max = 4000) => z.string().trim().min(1).max(max).transform(sanitizeTechnical);
const textList = (maxItems, maxLength, minItems = 0) => z.array(text(maxLength)).min(minItems).max(maxItems);
const hashRef = z.string().regex(/^[0-9a-f]{64}$/);
const refText = z.string().trim().min(1).max(200);
const numeric = z.number().finite().min(-1e9).max(1e9);
const uuidLike = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const severity = z.enum(['low', 'medium', 'high', 'critical']);
const riskLevel = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const priority = z.enum(['P1', 'P2', 'P3', 'P4']);

const series = z.strictObject({
  name: text(80),
  values: z.array(numeric).min(1).max(12),
});

const blockBranches = [
  z.strictObject({ type: z.literal('summary'), text: text(1200) }),
  z.strictObject({
    type: z.literal('finding'), title: text(160), description: text(900),
    severity, evidence_refs: z.array(refText).max(10),
  }),
  z.strictObject({
    type: z.literal('table'), columns: z.array(text(80)).min(2).max(8),
    rows: z.array(z.array(text(400)).min(1).max(8)).max(40),
  }),
  z.strictObject({ type: z.literal('recommendations'), items: textList(12, 600) }),
  z.strictObject({ type: z.literal('checklist'), items: textList(14, 400) }),
  z.strictObject({
    type: z.literal('key_values'),
    items: z.array(z.strictObject({ label: text(120), value: text(400) })).max(16),
  }),
  z.strictObject({
    type: z.literal('timeline'),
    items: z.array(z.strictObject({
      label: text(140), detail: nullableText(500), timestamp: nullableText(40).optional(),
    })).max(20),
  }),
  z.strictObject({ type: z.literal('evidence'), references: z.array(hashRef).max(12) }),
  z.strictObject({ type: z.literal('limitations'), items: textList(10, 400) }),

  // --- v2 semantic components ------------------------------------------------
  z.strictObject({
    type: z.literal('markdown_section'), heading: text(180), level: z.union([z.literal(2), z.literal(3)]).optional(),
    paragraphs: textList(12, 1200), bullets: textList(15, 500).optional(),
  }),
  z.strictObject({
    type: z.literal('code_block'), language: text(24), code: technical(6000), caption: optionalText(200),
  }),
  z.strictObject({ type: z.literal('math_expression'), expression: technical(800), description: optionalText(500) }),
  z.strictObject({
    type: z.literal('comparison_table'), caption: optionalText(200),
    columns: z.array(text(80)).min(2).max(8),
    rows: z.array(z.array(text(400)).min(1).max(8)).max(40),
    highlight_row: z.number().int().nonnegative().nullable().optional(),
  }),
  z.strictObject({
    type: z.literal('metric_group'), title: optionalText(160),
    metrics: z.array(z.strictObject({
      label: text(120), value: text(120), unit: optionalText(24), delta: optionalText(40),
      trend: z.enum(['up', 'down', 'flat']).nullable().optional(), note: optionalText(300),
    })).min(1).max(12),
  }),
  z.strictObject({
    type: z.literal('bar_chart'), title: optionalText(160), unit: optionalText(24), source: optionalText(120),
    categories: z.array(text(60)).min(1).max(12),
    series: z.array(series).min(1).max(6),
  }),
  z.strictObject({
    type: z.literal('line_chart'), title: optionalText(160), unit: optionalText(24), source: optionalText(120),
    categories: z.array(text(60)).min(1).max(12),
    series: z.array(series).min(1).max(6),
  }),
  z.strictObject({
    type: z.literal('risk_matrix'), title: optionalText(160),
    scale: z.union([z.literal(3), z.literal(5)]),
    points: z.array(z.strictObject({
      id: text(64), label: text(160), likelihood: z.number().int().min(1).max(5),
      impact: z.number().int().min(1).max(5), level: riskLevel,
      kind: z.enum(['inherent', 'residual', 'control']),
    })).min(1).max(20),
  }),
  z.strictObject({
    type: z.literal('risk_comparison'), title: optionalText(160),
    rows: z.array(z.strictObject({
      risk: text(160), inherent_level: riskLevel, residual_level: riskLevel.nullable(),
      likelihood: z.number().int().min(1).max(5), impact: z.number().int().min(1).max(5),
      score: z.number().int().min(0).max(25).nullable().optional(),
      residual_likelihood: z.number().int().min(1).max(5).nullable().optional(),
      residual_impact: z.number().int().min(1).max(5).nullable().optional(),
    })).min(1).max(10),
  }),
  z.strictObject({
    type: z.literal('threat_finding'), id: optionalText(40), title: text(160), description: text(900),
    severity, rule_id: optionalText(80), rule_version: optionalText(40),
    evidence_refs: z.array(refText).max(10), explanation: optionalText(700), remediation: optionalText(700),
  }),
  z.strictObject({
    type: z.literal('redaction_comparison'), action: z.enum(['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK']),
    before_label: optionalText(80), after_label: optionalText(80),
    redactions: z.array(z.strictObject({ kind: text(80), count: z.number().int().min(0).max(10000) })).max(20),
    safe_excerpt: nullableText(700).optional(), note: optionalText(400),
  }),
  z.strictObject({
    type: z.literal('decision_comparison'), title: optionalText(160), authority_note: text(300),
    recommended: optionalText(80).nullable().optional(),
    options: z.array(z.strictObject({
      option: text(80), label: optionalText(160),
      arguments_for: z.array(text(400)).max(8), arguments_against: z.array(text(400)).max(8),
      conditions: z.array(text(400)).max(6).optional(), risk_impact: optionalText(400),
      availability: z.enum(['AVAILABLE', 'UNAVAILABLE']).optional(),
      evidence_refs: z.array(refText).max(6).optional(),
    })).min(2).max(4),
  }),
  z.strictObject({
    type: z.literal('evidence_graph'), title: optionalText(160),
    nodes: z.array(z.strictObject({
      id: text(64), label: text(160),
      kind: z.enum(['ledger_event', 'operation', 'policy', 'artifact', 'approval', 'check', 'assessment', 'inference', 'workflow']),
      hash: hashRef.nullable().optional(), verified: z.boolean().optional(),
    })).min(1).max(30),
    edges: z.array(z.strictObject({ from: text(64), to: text(64), relation: text(80) })).max(40),
  }),
  z.strictObject({
    type: z.literal('flow_diagram'), title: optionalText(160),
    steps: z.array(z.strictObject({
      id: text(64), label: text(160),
      status: z.enum(['done', 'active', 'pending', 'blocked', 'failed', 'skipped']).optional(),
      detail: optionalText(400),
    })).min(1).max(20),
    edges: z.array(z.strictObject({
      from: text(64), to: text(64), label: optionalText(80),
    })).max(30),
  }),
  z.strictObject({
    type: z.literal('architecture_diagram'), title: optionalText(160),
    layers: z.array(z.strictObject({
      name: text(100),
      components: z.array(z.strictObject({ id: text(64), label: text(140), kind: optionalText(60) })).min(1).max(12),
    })).min(1).max(8),
    connections: z.array(z.strictObject({
      from: text(64), to: text(64), label: optionalText(80),
    })).max(40),
  }),
  z.strictObject({
    type: z.literal('event_timeline'), title: optionalText(160),
    events: z.array(z.strictObject({
      sequence: z.number().int().nonnegative().nullable().optional(),
      timestamp: nullableText(40).optional(), event_type: optionalText(100),
      label: text(160), detail: nullableText(500).optional(),
      hash: hashRef.nullable().optional(), product: optionalText(60),
    })).min(1).max(30),
  }),
  z.strictObject({
    type: z.literal('prioritized_recommendations'), title: optionalText(160),
    items: z.array(z.strictObject({
      priority, title: text(200), action: text(800), rationale: optionalText(500),
      impact: z.enum(['low', 'medium', 'high']).optional(), effort: z.enum(['low', 'medium', 'high']).optional(),
      evidence_refs: z.array(refText).max(6).optional(), owner_role: optionalText(80),
    })).min(1).max(12),
  }),
  z.strictObject({
    type: z.literal('mitigation_plan'), title: optionalText(160),
    steps: z.array(z.strictObject({
      title: text(200), detail: text(700), priority: priority.optional(),
      status: z.enum(['planned', 'in_progress', 'done', 'blocked']).optional(),
      owner: optionalText(80), verification: optionalText(400), phase: optionalText(80),
    })).min(1).max(15),
  }),
  z.strictObject({
    type: z.literal('expandable_details'), title: text(160),
    paragraphs: textList(10, 1500).optional(), bullets: textList(15, 500).optional(),
    code: z.strictObject({ language: text(24), code: technical(4000) }).optional(),
    default_open: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('evidence_citations'),
    citations: z.array(z.strictObject({
      reference: refText, label: optionalText(160),
      verification: z.enum(['VERIFIED', 'PARTIAL', 'UNVERIFIED']).optional(),
      event_type: optionalText(100), sequence: z.number().int().nonnegative().nullable().optional(),
    })).min(1).max(15),
  }),
  z.strictObject({
    type: z.literal('related_operations'),
    items: z.array(z.strictObject({
      product: z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel']),
      operation: text(80), label: text(160),
      workflow_id: uuidLike.nullable().optional(), correlation_id: uuidLike.nullable().optional(),
      evidence_ref: hashRef.nullable().optional(),
    })).min(1).max(12),
  }),
  z.strictObject({
    type: z.literal('control_cards'), title: optionalText(160),
    items: z.array(z.strictObject({
      title: text(160), detail: text(700),
      kind: z.enum(['preventive', 'detective', 'corrective', 'advisory']),
      effectiveness: optionalText(200), status: optionalText(80),
    })).min(1).max(10),
  }),
  z.strictObject({
    type: z.literal('evidence_gap'), title: optionalText(160),
    gaps: textList(12, 500, 1), present_evidence: textList(12, 300).optional(),
  }),
  z.strictObject({
    type: z.literal('review_questions'), title: optionalText(160), questions: textList(15, 400, 1),
  }),
];

function blockIssues(block) {
  const issues = [];
  if (block.type === 'table' || block.type === 'comparison_table') {
    block.rows.forEach((row, index) => {
      if (row.length !== block.columns.length) {
        issues.push({ path: ['rows', index], message: `row has ${row.length} cells for ${block.columns.length} columns` });
      }
    });
    if (block.type === 'comparison_table' && block.highlight_row != null && block.highlight_row >= block.rows.length) {
      issues.push({ path: ['highlight_row'], message: 'highlight_row out of range' });
    }
  }
  if (block.type === 'bar_chart' || block.type === 'line_chart') {
    block.series.forEach((entry, index) => {
      if (entry.values.length !== block.categories.length) {
        issues.push({ path: ['series', index], message: 'series length must equal categories length' });
      }
    });
  }
  if (block.type === 'risk_matrix') {
    block.points.forEach((point, index) => {
      if (point.likelihood > block.scale || point.impact > block.scale) {
        issues.push({ path: ['points', index], message: 'point outside matrix scale' });
      }
    });
  }
  const ids = new Set();
  if (block.type === 'evidence_graph') {
    block.nodes.forEach(node => ids.add(node.id));
    block.edges.forEach((edge, index) => {
      if (!ids.has(edge.from) || !ids.has(edge.to)) issues.push({ path: ['edges', index], message: 'edge references unknown node' });
    });
  }
  if (block.type === 'flow_diagram') {
    block.steps.forEach(step => ids.add(step.id));
    block.edges.forEach((edge, index) => {
      if (!ids.has(edge.from) || !ids.has(edge.to)) issues.push({ path: ['edges', index], message: 'edge references unknown step' });
    });
  }
  if (block.type === 'architecture_diagram') {
    block.layers.forEach(layer => layer.components.forEach(component => ids.add(component.id)));
    block.connections.forEach((edge, index) => {
      if (!ids.has(edge.from) || !ids.has(edge.to)) issues.push({ path: ['connections', index], message: 'connection references unknown component' });
    });
  }
  if (block.type === 'redaction_comparison' && block.action !== 'REDACT' && block.safe_excerpt) {
    issues.push({ path: ['safe_excerpt'], message: 'safe_excerpt is only allowed for a redacted outcome' });
  }
  return issues;
}

export const RICH_BLOCK_BRANCHES = Object.freeze(blockBranches);

export const richBlockSchema = z.discriminatedUnion('type', blockBranches).superRefine((block, ctx) => {
  for (const issue of blockIssues(block)) {
    ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
  }
});

export const richOutputSchema = z.strictObject({
  schema_version: z.literal(RICH_OUTPUT_VERSION),
  title: text(180),
  summary: text(1400),
  blocks: z.array(richBlockSchema).max(28),
  limitations: textList(8, 400),
});

export const SEVERITY_BY_ACTION = Object.freeze({
  BLOCK: 'high', ESCALATE: 'high', REDACT: 'medium', WARN: 'medium', ALLOW: 'low',
});
const PRODUCT_TITLES = Object.freeze({
  firewall: 'تحليل جدار الحماية',
  'risk-engine': 'تحليل المخاطر',
  'human-gate': 'دعم قرار المراجعة البشرية',
  ledger: 'تفسير دليل التدقيق',
  'secure-chat': 'استجابة المحادثة المحكومة',
  kernel: 'تحليل مسار العمل',
});

// Model-proposed blocks are only allowed for Secure Chat and only from this
// safe, content-only allowlist. Product-specific analysis blocks are emitted by
// the server from deterministic engine evidence, never by the model.
export const SECURE_CHAT_MODEL_BLOCKS = Object.freeze([
  'markdown_section', 'code_block', 'math_expression', 'comparison_table', 'table',
  'metric_group', 'bar_chart', 'line_chart', 'flow_diagram', 'architecture_diagram',
  'expandable_details', 'evidence_citations', 'related_operations', 'key_values', 'timeline',
]);

const severityOf = value => {
  if (value === 'high' || value === 'critical') return value;
  if (value === 'med' || value === 'medium') return 'medium';
  return value === 'low' ? 'low' : 'high';
};

function verifiedSet(verifiedEvidenceRefs) {
  if (verifiedEvidenceRefs instanceof Set) return verifiedEvidenceRefs;
  if (Array.isArray(verifiedEvidenceRefs)) return new Set(verifiedEvidenceRefs);
  return new Set();
}

function verifyReference(ref, verified) {
  return typeof ref === 'string' && verified.has(ref);
}

function filterReferences(list, verified) {
  return Array.isArray(list) ? [...new Set(list.filter(ref => verifyReference(ref, verified)))].slice(0, 12) : [];
}

const STATUS_SUMMARY = Object.freeze({
  BLOCKED: 'حُجبت المعالجة وفق سياسة الحماية؛ لم يُعرض نص النموذج.',
  FAILED: 'تعذر إكمال الاستدلال؛ راجع البيانات الحتمية والأدلة.',
  PENDING_REVIEW: 'بانتظار مراجعة بشرية مستقلة؛ لم يُعرض قرار آلي.',
});
const BLOCKED_CHAT_SUMMARY = 'حجبت سياسة الحماية استجابة النموذج.';

const scoreValue = (likelihood, impact) => {
  if (!Number.isFinite(likelihood) || !Number.isFinite(impact)) return null;
  return likelihood * impact;
};
const finiteOrNull = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const textOr = (value, fallback) => (typeof value === 'string' && value.trim() ? value.trim() : fallback);

function chronoEvent(entity, fallbackLabel) {
  const payload = entity?.payload ?? {};
  const created = entity?.created_at ?? null;
  const timestamp = typeof created === 'string' ? created
    : created instanceof Date && Number.isFinite(created.getTime()) ? created.toISOString()
      : created && Number.isFinite(Date.parse(created)) ? new Date(created).toISOString() : null;
  return {
    sequence: Number.isInteger(entity?.sequence_no) ? entity.sequence_no : null,
    timestamp: timestamp ? timestamp.slice(0, 40) : null,
    event_type: entity?.event_type ?? null,
    label: fallbackLabel,
    detail: null,
    hash: typeof entity?.hash === 'string' && /^[0-9a-f]{64}$/.test(entity.hash) ? entity.hash : null,
    product: typeof entity?.event_type === 'string' ? entity.event_type.split('.')[0] : payload.product ?? null,
  };
}

function firewallBlocks({ aiOutput, deterministicResult, verified, blocked }) {
  const blocks = [];
  const action = typeof deterministicResult.action === 'string' ? deterministicResult.action : 'UNKNOWN';
  const findings = Array.isArray(deterministicResult.findings) ? deterministicResult.findings : [];
  const refs = filterReferences([...(aiOutput?.evidence_references ?? []), deterministicResult.evidence_hash], verified);
  if (action === 'UNKNOWN') {
    blocks.push({
      type: 'finding', title: 'قرار السياسة غير متوفر', description: 'لم يتوفر قرار حتمي موثوق من محرك السياسة؛ لا يُعرض نجاح أو سماح.',
      severity: 'high', evidence_refs: refs,
    });
  } else {
    blocks.push({
      type: 'finding', title: `قرار السياسة الحتمي: ${action}`, description: textOr(deterministicResult.reason, aiOutput?.summary_ar ?? ''),
      severity: severityOf(SEVERITY_BY_ACTION[action] ?? 'medium'), evidence_refs: refs,
    });
  }
  blocks.push({
    type: 'metric_group', title: 'نتيجة الفحص الحتمية',
    metrics: [
      { label: 'إجراء جدار الحماية', value: action },
      { label: 'القاعدة', value: textOr(deterministicResult.rule_id, '—') },
      { label: 'إصدار القاعدة', value: String(deterministicResult.rule_version ?? '—') },
      { label: 'عدد النتائج', value: String(findings.length) },
    ],
  });
  for (const finding of findings.slice(0, 10)) {
    blocks.push({
      type: 'threat_finding',
      title: textOr(finding.name ?? finding.title, 'نتيجة فحص'),
      description: textOr(finding.description, `رصد المحرك الحتمي ${finding.name ?? 'نمطًا'} خلال ${Array.isArray(finding.spans) ? finding.spans.length : 0} موضع.`),
      severity: severityOf(finding.severity),
      rule_id: finding.rule_id ?? undefined,
      rule_version: finding.rule_version != null ? String(finding.rule_version) : undefined,
      evidence_refs: refs.slice(0, 2),
      remediation: finding.remediation ?? undefined,
    });
  }
  if (action === 'REDACT' || action === 'WARN') {
    blocks.push({
      type: 'redaction_comparison', action,
      before_label: 'المدخل الأصلي', after_label: action === 'REDACT' ? 'النص بعد التنقيح' : 'المدخل بعد الفحص',
      redactions: findings.slice(0, 12).map(finding => ({
        kind: finding.name ?? finding.rule_id ?? 'عنصر حساس',
        count: Array.isArray(finding.spans) ? finding.spans.length : 1,
      })),
      safe_excerpt: action === 'REDACT' && typeof deterministicResult.redacted_text === 'string'
        ? deterministicResult.redacted_text.slice(0, 700) : null,
      note: 'لا يُعاد المحتوى الحساس الأصلي؛ يعرض التنقيح أنواع العناصر وعددها فقط.',
    });
  }
  if (!blocked && aiOutput?.summary_ar) {
    blocks.push({
      type: 'expandable_details', title: 'تفسير السياسة',
      paragraphs: [aiOutput.summary_ar],
      bullets: [deterministicResult.reason ? `سبب القرار الحتمي: ${deterministicResult.reason}` : 'القرار الحتمي من محرك السياسة.',
        deterministicResult.rule_id ? `القاعدة: ${deterministicResult.rule_id}@${deterministicResult.rule_version ?? '—'}` : 'لا توجد قاعدة مسماة.'],
      default_open: true,
    });
  }
  const recommendations = Array.isArray(aiOutput?.recommendations) ? aiOutput.recommendations : [];
  if (recommendations.length && !blocked) {
    blocks.push({
      type: 'prioritized_recommendations', title: 'توصيات المعالجة',
      items: recommendations.map((item, index) => ({
        priority: index === 0 ? 'P1' : 'P2', title: `توصية ${index + 1}`, action: item,
      })),
    });
  }
  if (refs.length) blocks.push({ type: 'evidence_citations', citations: refs.map(reference => ({ reference, verification: 'VERIFIED' })) });
  return blocks;
}

function riskBlocks({ aiOutput, deterministicResult, verified, blocked }) {
  const blocks = [];
  const likelihood = finiteOrNull(deterministicResult.likelihood);
  const impact = finiteOrNull(deterministicResult.impact);
  const level = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(deterministicResult.risk_level) ? deterministicResult.risk_level : null;
  const residualObject = deterministicResult.residual && typeof deterministicResult.residual === 'object'
    ? deterministicResult.residual : null;
  const residualCandidate = deterministicResult.residual_level ?? residualObject?.risk_level;
  const residual = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(residualCandidate) ? residualCandidate : null;
  const residualLikelihood = finiteOrNull(deterministicResult.residual_likelihood) ?? finiteOrNull(residualObject?.likelihood);
  const residualImpact = finiteOrNull(deterministicResult.residual_impact) ?? finiteOrNull(residualObject?.impact);
  const score = finiteOrNull(deterministicResult.score) ?? scoreValue(likelihood, impact);
  const refs = filterReferences([...(aiOutput?.evidence_references ?? []), deterministicResult.evidence_hash, deterministicResult.firewall_evidence_hash], verified);
  const metrics = [];
  if (likelihood != null) metrics.push({ label: 'الاحتمالية', value: String(likelihood) });
  if (impact != null) metrics.push({ label: 'الأثر', value: String(impact) });
  if (score != null) metrics.push({ label: 'الدرجة', value: String(score) });
  if (level) metrics.push({ label: 'مستوى الخطر الكامن', value: level });
  if (residual) metrics.push({ label: 'مستوى الخطر المتبقي', value: residual });
  if (deterministicResult.firewall_action) metrics.push({ label: 'إجراء جدار الحماية المرتبط', value: String(deterministicResult.firewall_action) });
  if (metrics.length) blocks.push({ type: 'metric_group', title: 'النتيجة الحتمية', metrics });
  if (likelihood != null && impact != null && level) {
    const points = [{ id: 'inherent', label: 'الخطر الكامن', likelihood, impact, level, kind: 'inherent' }];
    if (residual) {
      const rl = residualLikelihood ?? likelihood;
      const ri = residualImpact ?? impact;
      points.push({ id: 'residual', label: 'الخطر المتبقي', likelihood: rl, impact: ri, level: residual, kind: 'residual' });
    }
    blocks.push({ type: 'risk_matrix', title: 'مصفوفة المخاطر الحتمية', scale: 3, points });
    blocks.push({
      type: 'risk_comparison', title: 'مقارنة الخطر الكامن والمتبقي',
      rows: [{
        risk: textOr(deterministicResult.risk_title, 'التقييم الحتمي'), inherent_level: level, residual_level: residual,
        likelihood, impact, score,
        residual_likelihood: residualLikelihood,
        residual_impact: residualImpact,
      }],
    });
  }
  // Portfolio-level deterministic aggregate (E-RE-06 executive risk view).
  if (deterministicResult.by_level && typeof deterministicResult.by_level === 'object') {
    const portfolio = [
      { label: 'إجمالي التقييمات', value: String(Number.isSafeInteger(deterministicResult.total) ? deterministicResult.total : 0) },
      { label: 'مخاطر منخفضة', value: String(Number.isSafeInteger(deterministicResult.by_level.LOW) ? deterministicResult.by_level.LOW : 0) },
      { label: 'مخاطر متوسطة', value: String(Number.isSafeInteger(deterministicResult.by_level.MEDIUM) ? deterministicResult.by_level.MEDIUM : 0) },
      { label: 'مخاطر مرتفعة', value: String(Number.isSafeInteger(deterministicResult.by_level.HIGH) ? deterministicResult.by_level.HIGH : 0) },
      { label: 'فجوات الضوابط', value: String(Number.isSafeInteger(deterministicResult.control_gap_count) ? deterministicResult.control_gap_count : 0) },
    ];
    if (deterministicResult.highest && Number.isFinite(deterministicResult.highest.score)) {
      portfolio.push({ label: 'الدرجة', value: String(deterministicResult.highest.score) });
    }
    blocks.push({ type: 'metric_group', title: 'ملخص محفظة المخاطر', metrics: portfolio });
  }
  if (!blocked && aiOutput?.summary_ar) {
    blocks.push({
      type: 'markdown_section', heading: 'تحليل عوامل المخاطر', level: 2,
      paragraphs: [aiOutput.summary_ar],
      ...(Array.isArray(deterministicResult.factors) && deterministicResult.factors.length ? { bullets: deterministicResult.factors.slice(0, 8) } : {}),
    });
  }
  const controls = [];
  if (typeof deterministicResult.controls === 'string' && deterministicResult.controls) {
    controls.push({ title: 'الضوابط المسجلة', detail: deterministicResult.controls, kind: 'preventive' });
  }
  if (typeof deterministicResult.effectiveness === 'string' && deterministicResult.effectiveness) {
    controls.push({ title: 'فعالية الضوابط المعلنة', detail: deterministicResult.effectiveness, kind: 'advisory' });
  }
  if (typeof deterministicResult.treatment === 'string' && deterministicResult.treatment) {
    controls.push({ title: 'معالجة الخطر المسجلة', detail: deterministicResult.treatment, kind: 'corrective' });
  }
  const recommendations = Array.isArray(aiOutput?.recommendations) ? aiOutput.recommendations : [];
  recommendations.forEach((item, index) => controls.push({ title: `توصية استشارية ${index + 1}`, detail: item, kind: 'advisory' }));
  if (controls.length) blocks.push({ type: 'control_cards', title: 'بطاقات الضوابط والتوصيات', items: controls.slice(0, 10) });
  if (recommendations.length && !blocked) {
    blocks.push({
      type: 'prioritized_recommendations', title: 'خطة المعالجة الاستشارية',
      items: recommendations.map((item, index) => ({
        priority: level === 'HIGH' ? 'P1' : index === 0 ? 'P2' : 'P3',
        title: `إجراء ${index + 1}`, action: item,
        rationale: index === 0 ? 'توصية استشارية لا تغيّر التقييم الحتمي.' : undefined,
      })),
    });
  }
  if (likelihood != null && impact != null) {
    blocks.push({
      type: 'expandable_details', title: 'تفسير الحساب والمنهجية',
      bullets: [
        `الدرجة = الاحتمالية (${likelihood}) × الأثر (${impact}) = ${score ?? likelihood * impact}.`,
        `المنهجية: ${textOr(deterministicResult.method_version, 'draft-likelihood-impact-v1')}.`,
        'الضوابط لا تخفض الدرجة تلقائيًا؛ الخطر المتبقي يظهر من التقييم الحتمي فقط.',
        'النموذج استشاري ولا يغيّر التقييم أو يقبل الخطر المتبقي.',
      ],
    });
  }
  if (refs.length) blocks.push({ type: 'evidence_citations', citations: refs.map(reference => ({ reference, verification: 'VERIFIED' })) });
  return blocks;
}

function humanGateBlocks({ aiOutput, deterministicResult, verified, blocked }) {
  const blocks = [];
  const status = textOr(deterministicResult.status, 'UNKNOWN');
  const riskLevelValue = deterministicResult.risk_level ?? null;
  const score = deterministicResult.score ?? null;
  const residual = deterministicResult.residual_level ?? null;
  const firewallAction = deterministicResult.firewall_action ?? null;
  const refs = filterReferences([...(aiOutput?.evidence_references ?? []), deterministicResult.evidence_hash], verified);
  const gaps = [];
  if (!riskLevelValue) gaps.push('لا يوجد تقييم مخاطر مرتبط موثوق.');
  if (!residual) gaps.push('لا يوجد تقييم للخطر المتبقي.');
  if (!deterministicResult.controls) gaps.push('لم تُسجّل ضوابط معالجة في التقييم.');
  if (!deterministicResult.effectiveness) gaps.push('لم تُسجّل فعالية الضوابط.');
  if (!firewallAction) gaps.push('لا يوجد فحص جدار حماية مرتبط بالطلب.');
  blocks.push({
    type: 'markdown_section', heading: 'موجز القرار (Decision Brief)', level: 2,
    paragraphs: [
      `حالة الطلب الحتمية: ${status}. مستوى الخطر: ${riskLevelValue ?? 'غير محدد'} (الدرجة ${score ?? '—'}). الخطر المتبقي: ${residual ?? 'غير محدد'}.`,
      ...(firewallAction ? [`نتيجة جدار الحماية المرتبط: ${firewallAction}.`] : []),
      ...(!blocked && aiOutput?.summary_ar ? [`توصية استشارية: ${aiOutput.summary_ar}`] : []),
    ],
  });
  const approveFor = [];
  const approveAgainst = [];
  if (riskLevelValue) approveFor.push(`التصنيف الحتمي الحالي: ${riskLevelValue} بدرجة ${score ?? '—'}.`);
  if (firewallAction) approveFor.push(`إجراء جدار الحماية المرتبط: ${firewallAction}.`);
  if (residual) approveFor.push(`الخطر المتبقي المسجل: ${residual}.`);
  if (riskLevelValue === 'HIGH') approveAgainst.push('الخطر الكامن مرتفع؛ يلزم توثيق ضوابط وقرار مبرر.');
  if (firewallAction === 'BLOCK' || firewallAction === 'ESCALATE') approveAgainst.push('نتيجة جدار الحماية تتطلب حماية أو تصعيدًا.');
  if (gaps.length) approveAgainst.push(`فجوات أدلة: ${gaps.join(' ')}`);
  blocks.push({
    type: 'decision_comparison', title: 'مقارنة خيارات القرار',
    authority_note: 'القرار النهائي للمراجع البشري فقط؛ هذه مقارنة استشارية لا تعتمد أو ترفض نيابة عنه.',
    recommended: null,
    options: [
      {
        option: 'APPROVE', label: 'الموافقة',
        arguments_for: approveFor.length ? approveFor.slice(0, 6) : ['لا توجد معطيات كافية لتأييد الموافقة تلقائيًا.'],
        arguments_against: approveAgainst.length ? approveAgainst.slice(0, 6) : ['لا توجد معارضة حتمية مسجلة.'],
        conditions: ['مراجعة الأدلة المرتبطة قبل الاعتماد.', 'التحقق من الضوابط والفعالية.', 'تسجيل مبرر القرار البشري في السجل.'],
      },
      {
        option: 'REJECT', label: 'الرفض',
        arguments_for: [
          ...(riskLevelValue === 'HIGH' ? ['الخطر الكامن مرتفع.'] : []),
          ...(firewallAction === 'BLOCK' ? ['جدار الحماية سجّل حظرًا.'] : []),
        ],
        arguments_against: ['قد يوقف العملية دون سبب حتمي إذا كانت الضوابط والأدلة كافية.'],
      },
      {
        option: 'DEFER', label: 'التأجيل لطلب أدلة',
        arguments_for: gaps.length ? [gaps[0]] : ['طلب أدلة أو توضيحات إضافية قبل القرار.'],
        arguments_against: ['تأخير القرار قد يستهلك مهلة الطلب.'],
      },
    ],
  });
  blocks.push({
    type: 'evidence_gap', title: 'فجوات الأدلة',
    gaps: gaps.length ? gaps : ['لا توجد فجوات حرجة ظاهرة من المعطيات الحتمية المسجلة.'],
    present_evidence: refs.length ? refs : ['لا توجد مراجع أدلة موثقة بعد.'],
  });
  const questions = [];
  if (riskLevelValue === 'HIGH') questions.push('هل الضوابط المقترحة كافية لخفض الخطر المرتفع قبل الاعتماد؟');
  if (residual === 'HIGH') questions.push('ما خطة معالجة الخطر المتبقي المرتفع ومن يتحقق منها؟');
  if (firewallAction === 'BLOCK' || firewallAction === 'ESCALATE') questions.push('هل تتطلب نتيجة جدار الحماية تعديل الطلب قبل إعادة التقديم؟');
  if (gaps.length) questions.push('ما الأدلة الناقصة التي يجب ربطها بالطلب قبل القرار؟');
  if (status === 'PENDING') questions.push('هل راجع المراجع الأدلة والمخاطر بشكل مستقل عن مقدم الطلب؟');
  if (!questions.length) questions.push('هل الأدلة المرتبطة كافية لدعم القرار النهائي؟');
  blocks.push({ type: 'review_questions', title: 'أسئلة مراجعة مخصصة للحالة', questions: questions.slice(0, 10) });
  const considerations = Array.isArray(aiOutput?.recommendations) ? aiOutput.recommendations : [];
  if (considerations.length && !blocked) {
    blocks.push({
      type: 'prioritized_recommendations', title: 'اعتبارات استشارية',
      items: considerations.map((item, index) => ({
        priority: 'P2', title: `اعتبار ${index + 1}`, action: item, rationale: 'استشاري فقط؛ القرار للمراجع البشري.',
      })),
    });
  }
  if (refs.length) blocks.push({ type: 'evidence_citations', citations: refs.map(reference => ({ reference, verification: 'VERIFIED' })) });
  return blocks;
}

function ledgerBlocks({ aiOutput, deterministicResult, verified, blocked }) {
  const blocks = [];
  const event = deterministicResult.event ?? null;
  const events = Array.isArray(deterministicResult.events) && deterministicResult.events.length
    ? deterministicResult.events : (event ? [event] : []);
  const refs = filterReferences([...(aiOutput?.evidence_references ?? []), deterministicResult.evidence_hash, event?.hash], verified);
  if (events.length) {
    blocks.push({
      type: 'event_timeline', title: 'تسلسل أحداث السجل الفعلي',
      events: events.slice(0, 20).map(item => chronoEvent(item, textOr(item.event_type, 'حدث'))),
    });
  }
  const payload = event?.payload ?? {};
  const nodes = [];
  const edges = [];
  if (event?.hash) {
    nodes.push({ id: 'event', label: textOr(event.event_type, 'حدث'), kind: 'ledger_event', hash: event.hash, verified: verified.has(event.hash) });
    const links = [
      ['assessment_id', 'assessment', 'تقييم مخاطر'], ['approval_id', 'approval', 'طلب مراجعة'],
      ['check_id', 'check', 'فحص جدار حماية'], ['workflow_id', 'workflow', 'مسار عمل'],
      ['correlation_id', 'operation', 'عملية مرتبطة'],
    ];
    for (const [key, kind, label] of links) {
      const value = payload[key] ?? payload[key.replace('_approval', '')];
      if (typeof value === 'string' && value && !nodes.some(node => node.id === value)) {
        nodes.push({ id: value, label: `${label}: ${value.slice(0, 8)}`, kind });
        edges.push({ from: 'event', to: value, relation: key });
      }
    }
  }
  if (nodes.length) blocks.push({ type: 'evidence_graph', title: 'خريطة ارتباط الأدلة', nodes, edges });
  const integrity = deterministicResult.integrity ?? null;
  blocks.push({
    type: 'expandable_details', title: 'تفسير التحقق التشفيري',
    paragraphs: [integrity
      ? `حالة السلسلة الحتمية: ${textOr(integrity.state, 'UNKNOWN')} (${textOr(integrity.reason, '—')}); تم فحص ${integrity.checked ?? 0} حدثًا.`
      : 'لم يتوفر تحقق تشفيري حتمي لهذا العرض؛ لا يثبت النموذج سلامة السلسلة.'],
    bullets: [
      'التحقق التشفيري يتم في محرك Ledger الحتمي عبر verifyLedgerChain.',
      `بصمة الحدث: ${event?.hash ?? 'غير متوفرة'}.`,
      'لا يُستنتج امتثال قانوني من مجرد وجود دليل.',
    ],
    default_open: false,
  });
  const gaps = [];
  if (!event) gaps.push('لم يتم العثور على حدث السجل المطلوب.');
  if (!payload.assessment_id && !payload.approval_id && !payload.check_id && payload.correlation_id == null) gaps.push('الحدث غير مرتبط بمعرّفات عمليات أخرى ظاهرة.');
  if (!integrity || integrity.state !== 'VERIFIED') gaps.push('التحقق التشفيري الكامل غير مثبت لهذا العرض.');
  if (!refs.length) gaps.push('لا توجد مراجع أدلة موثقة للعرض.');
  blocks.push({ type: 'evidence_gap', title: 'تحليل فجوات الأدلة', gaps: gaps.length ? gaps : ['لا توجد فجوات ظاهرة في ربط الحدث.'], present_evidence: refs.length ? refs : ['لا توجد مراجع موثقة.'] });
  if (!blocked && aiOutput?.summary_ar) {
    blocks.push({
      type: 'markdown_section', heading: 'ملخص التدقيق أو الحادث', level: 2,
      paragraphs: [aiOutput.summary_ar],
      bullets: event ? [
        `نوع الحدث: ${event.event_type ?? '—'}`,
        `التسلسل: ${event.sequence_no ?? '—'}`,
        `الوقت: ${event.created_at ?? '—'}`,
      ] : [],
    });
  }
  if (Array.isArray(deterministicResult.related) && deterministicResult.related.length) {
    blocks.push({ type: 'related_operations', items: deterministicResult.related.slice(0, 10) });
  }
  if (refs.length) blocks.push({ type: 'evidence_citations', citations: refs.map(reference => ({ reference, verification: 'VERIFIED' })) });
  return blocks;
}

function kernelBlocks({ aiOutput, deterministicResult, verified, blocked }) {
  const blocks = [];
  const state = textOr(deterministicResult.workflow_state, 'UNKNOWN');
  const kind = textOr(deterministicResult.workflow_kind, 'UNKNOWN');
  const refs = filterReferences([
    ...(aiOutput?.evidence_references ?? []),
    deterministicResult.evidence_hash,
    ...(Array.isArray(deterministicResult.events) ? deterministicResult.events.map(event => event?.hash) : []),
  ], verified);
  const metrics = [
    { label: 'حالة مسار العمل', value: state },
    { label: 'نوع مسار العمل', value: kind },
    { label: 'نهائي', value: deterministicResult.terminal === true ? 'نعم' : 'لا' },
    { label: 'عدد الخطوات', value: String(Number.isSafeInteger(deterministicResult.step_count) ? deterministicResult.step_count : 0) },
  ];
  if (Array.isArray(deterministicResult.product_origins) && deterministicResult.product_origins.length) {
    metrics.push({ label: 'المنتجات المرتبطة', value: deterministicResult.product_origins.join(' · ') });
  }
  if (Array.isArray(deterministicResult.firewall_actions) && deterministicResult.firewall_actions.length) {
    metrics.push({ label: 'إجراءات جدار الحماية', value: deterministicResult.firewall_actions.join(' · ') });
  }
  if (Number.isSafeInteger(deterministicResult.assessment_count)) {
    metrics.push({ label: 'تقييمات المخاطر', value: String(deterministicResult.assessment_count) });
  }
  if (deterministicResult.highest_risk_level) {
    metrics.push({
      label: 'أعلى مستوى خطر',
      value: `${deterministicResult.highest_risk_level}${deterministicResult.highest_risk_score != null ? ` · ${deterministicResult.highest_risk_score}/9` : ''}`,
    });
  }
  if (Number.isSafeInteger(deterministicResult.approval_count)) {
    metrics.push({
      label: 'طلبات المراجعة',
      value: `${deterministicResult.approval_count} (قيد الانتظار: ${Number.isSafeInteger(deterministicResult.pending_approval_count) ? deterministicResult.pending_approval_count : 0})`,
    });
  }
  if (deterministicResult.latest_chat_decision) {
    metrics.push({ label: 'قرار المحادثة المرتبط', value: String(deterministicResult.latest_chat_decision) });
  }
  if (Number.isSafeInteger(deterministicResult.ledger_event_count)) {
    metrics.push({ label: 'أحداث الدليل', value: String(deterministicResult.ledger_event_count) });
  }
  blocks.push({ type: 'metric_group', title: 'البيانات الحتمية لمسار العمل', metrics: metrics.slice(0, 12) });

  const events = Array.isArray(deterministicResult.events) ? deterministicResult.events : [];
  if (events.length) {
    blocks.push({
      type: 'event_timeline',
      title: 'مسار الحالات والأدلة المسجلة',
      events: events.slice(-20).map(event => ({
        sequence: Number.isInteger(event?.sequence_no) ? event.sequence_no : null,
        timestamp: typeof event?.created_at === 'string' ? event.created_at : null,
        event_type: textOr(event?.event_type, 'kernel.workflow'),
        label: textOr(event?.label, `${textOr(event?.from, '—')} → ${textOr(event?.state, '—')}`),
        detail: [event?.product, event?.step, event?.reason_code].filter(value => typeof value === 'string' && value).join(' · ') || null,
        hash: typeof event?.hash === 'string' && verified.has(event.hash) ? event.hash : null,
        product: typeof event?.product === 'string' ? event.product : null,
      })),
    });
  }
  if (!blocked && aiOutput?.summary_ar) {
    blocks.push({
      type: 'markdown_section', heading: 'الملخص الاستشاري لمسار العمل', level: 2,
      paragraphs: [aiOutput.summary_ar],
    });
  }
  const related = Array.isArray(deterministicResult.related)
    ? deterministicResult.related.filter(item => item && item.product && typeof item.evidence_ref === 'string' && verified.has(item.evidence_ref))
    : [];
  if (related.length) {
    blocks.push({
      type: 'related_operations',
      items: related.slice(0, 10).map(item => ({
        product: item.product,
        operation: textOr(item.operation, 'workflow'),
        label: textOr(item.label, 'دليل مرتبط'),
        workflow_id: item.workflow_id ?? null,
        correlation_id: item.correlation_id ?? null,
        evidence_ref: item.evidence_ref,
      })),
    });
  }
  blocks.push({
    type: 'expandable_details',
    title: 'حدود التحليل الاستشاري',
    bullets: [
      'حالة مسار العمل والخطوات والعدّادات والأدلة مشتقة حتميًا من مساحة العمل والسجل.',
      'الملخص الاستشاري لا يغيّر حالة مسار العمل ولا القرارات ولا الموافقات ولا التحقق التشفيري.',
      'لم تُرسل نصوص حرة أو بيانات شخصية إلى النموذج؛ استخدمت معلمات تصنيف محدودة فقط.',
    ],
    default_open: false,
  });
  if (refs.length) blocks.push({ type: 'evidence_citations', citations: refs.map(reference => ({ reference, verification: 'VERIFIED' })) });
  return blocks;
}

// R12.8.2-G-D05 — Verified analytical blocks for Secure Chat. Only values
// already present in the server-owned deterministic assessment result become
// indicators / risk matrix points; the residual estimate is absent from the
// trial assessment model and therefore is never rendered as zero.
function secureChatAssessmentBlocks(deterministicResult) {
  const assessment = deterministicResult.assessment && typeof deterministicResult.assessment === 'object'
    ? deterministicResult.assessment : null;
  if (!assessment) return [];
  const likelihood = finiteOrNull(assessment.likelihood);
  const impact = finiteOrNull(assessment.impact);
  const score = finiteOrNull(assessment.score);
  const level = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(assessment.risk_level) ? assessment.risk_level : null;
  const assetName = textOr(assessment.asset_name, 'التقييم المحفوظ').slice(0, 160);
  const assessmentId = textOr(String(assessment.id ?? ''), 'assessment').slice(0, 64);
  const blocks = [];
  const metrics = [];
  if (level) metrics.push({ label: 'مستوى الخطر الكامن', value: level });
  if (score != null) metrics.push({ label: 'الدرجة', value: `${score}/9` });
  if (likelihood != null) metrics.push({ label: 'الاحتمالية', value: String(likelihood) });
  if (impact != null) metrics.push({ label: 'الأثر', value: String(impact) });
  if (typeof assessment.requires_human_review === 'boolean') {
    metrics.push({ label: 'مراجعة بشرية مطلوبة', value: assessment.requires_human_review ? 'نعم' : 'لا' });
  }
  const evidenceCount = finiteOrNull(deterministicResult.evidence_count);
  if (evidenceCount != null) metrics.push({ label: 'مراجع الأدلة الموثقة', value: String(evidenceCount) });
  if (metrics.length) blocks.push({ type: 'metric_group', title: 'مؤشرات التقييم المحفوظ', metrics });
  if (likelihood != null && impact != null && level && [1, 2, 3].includes(likelihood) && [1, 2, 3].includes(impact)) {
    blocks.push({
      type: 'risk_matrix', title: 'مصفوفة المخاطر التفاعلية', scale: 3,
      points: [{
        id: assessmentId, label: assetName, likelihood, impact, level,
        kind: 'inherent',
      }],
    });
    blocks.push({
      type: 'risk_comparison', title: 'الخطر الكامن والخطر المتبقي',
      rows: [{
        risk: assetName, inherent_level: level, residual_level: null,
        likelihood, impact, score: score != null ? Math.trunc(score) : null,
        residual_likelihood: null, residual_impact: null,
      }],
    });
  }
  if (typeof assessment.suggested_control === 'string' && assessment.suggested_control.trim()) {
    blocks.push({
      type: 'expandable_details', title: 'الضابط المقترح من محرك المخاطر',
      paragraphs: [assessment.suggested_control.trim().slice(0, 800)],
      default_open: false,
    });
  }
  return blocks;
}

function secureChatBlocks({ aiOutput, deterministicResult, verified, blocked }) {
  const blocks = [];
  const decision = ['ALLOW', 'REDACT', 'BLOCK'].includes(deterministicResult.decision) ? deterministicResult.decision : 'UNKNOWN';
  const items = [{ label: 'قرار الحماية', value: decision === 'UNKNOWN' ? 'غير محدد' : decision }];
  if (deterministicResult.risk_level) items.push({ label: 'مستوى المخاطر', value: String(deterministicResult.risk_level) });
  if (deterministicResult.output_decision) items.push({ label: 'قرار فحص المخرجات', value: String(deterministicResult.output_decision) });
  if (deterministicResult.approval_id) items.push({ label: 'طلب المراجعة', value: String(deterministicResult.approval_id) });
  blocks.push({ type: 'key_values', items });
  if (blocked || decision === 'BLOCK') {
    blocks.push({
      type: 'finding', title: 'حجب مخرج المحادثة', description: 'لم يُعرض نص النموذج لأن فحص المخرجات رفضه.',
      severity: 'high', evidence_refs: [],
    });
    return blocks;
  }
  if (decision === 'UNKNOWN') {
    blocks.push({
      type: 'finding', title: 'قرار الحماية غير موثوق', description: 'لم يتوفر قرار حماية موثوق؛ لا يُعرض نجاح أو سماح.',
      severity: 'high', evidence_refs: [],
    });
  }
  blocks.push(...secureChatAssessmentBlocks(deterministicResult));
  // Only this server-owned output inspection can establish the relationship
  // between both delivery alternatives and the evidence for this response.
  if (deterministicResult.output_decision === 'REDACT') {
    const evidence = filterReferences([deterministicResult.firewall_output_evidence_hash], verified);
    if (evidence.length) blocks.push({
      type: 'decision_comparison', title: 'مقارنة صيغ عرض الرد',
      authority_note: 'حالة العرض صادرة عن فحص المخرجات لهذه الرسالة.',
      options: [
        {
          option: 'PROTECTED_REPLY', label: 'الرد بعد التنقيح', availability: 'AVAILABLE',
          arguments_for: ['يمكن قراءة النص الذي سمحت السياسة بعرضه.'],
          arguments_against: ['المحتوى الذي شمله التنقيح غير معروض.'],
          evidence_refs: evidence,
        },
        {
          option: 'ORIGINAL_REPLY', label: 'الرد قبل التنقيح', availability: 'UNAVAILABLE',
          arguments_for: [],
          arguments_against: ['سياسة حماية المخرجات تتطلب التنقيح قبل العرض.'],
          evidence_refs: evidence,
        },
      ],
    });
  }
  const modelBlocks = Array.isArray(aiOutput?.rich_blocks) ? aiOutput.rich_blocks : [];
  for (const candidate of modelBlocks.slice(0, 10)) {
    if (!SECURE_CHAT_MODEL_BLOCKS.includes(candidate?.type)) continue;
    // Evidence citations proposed by the model are accepted only when every
    // reference exists in the server-verified set.
    if (candidate.type === 'evidence_citations') {
      const citations = candidate.citations.filter(citation => verifyReference(citation.reference, verified))
        .map(citation => ({ ...citation, verification: 'VERIFIED' }));
      if (citations.length) blocks.push({ ...candidate, citations });
      continue;
    }
    if (candidate.type === 'related_operations') {
      const allowed = candidate.items
        .map(item => ({ ...item, evidence_ref: item.evidence_ref && verifyReference(item.evidence_ref, verified) ? item.evidence_ref : null }));
      if (allowed.length) blocks.push({ ...candidate, items: allowed });
      continue;
    }
    blocks.push(candidate);
  }
  const refs = filterReferences(aiOutput?.evidence_references, verified);
  if (refs.length) blocks.push({ type: 'evidence_citations', citations: refs.map(reference => ({ reference, verification: 'VERIFIED' })) });
  if (Array.isArray(deterministicResult.related) && deterministicResult.related.length) {
    blocks.push({ type: 'related_operations', items: deterministicResult.related.slice(0, 10) });
  }
  return blocks;
}

// Builds the rich presentation from server-owned values only. Numeric values
// (risk score, likelihood, impact) come from the deterministic engine result,
// never from the model. `status` has no default and `decision` has no default:
// a missing or unreliable value never renders as success or allow.
export function buildRichOutput({
  product, operation, status, aiOutput, deterministicResult = {}, verifiedEvidenceRefs,
} = {}) {
  if (!PRODUCT_TITLES[product]) {
    throw new KernelError(500, 'INVALID_RICH_OUTPUT', 'منتج غير معروف لعرض المخرجات المنظمة.');
  }
  if (!RICH_STATUSES.includes(status)) {
    throw new KernelError(500, 'INVALID_RICH_OUTPUT', 'حالة المخرجات المنظمة غير موثوقة.');
  }
  const verified = verifiedSet(verifiedEvidenceRefs);
  const blocked = status === 'BLOCKED'
    || (product === 'secure-chat' && deterministicResult?.decision === 'BLOCK');
  const limitations = Array.isArray(aiOutput?.limitations) && !blocked
    ? aiOutput.limitations.filter(item => typeof item === 'string') : [];
  const summary = product === 'secure-chat' && (blocked || deterministicResult?.decision === 'BLOCK')
    ? BLOCKED_CHAT_SUMMARY
    : STATUS_SUMMARY[status] ?? textOr(aiOutput?.summary_ar, 'لم يتوفر ملخص نصي.');
  const blocks = [{ type: 'summary', text: summary }];
  if (!blocked && product === 'firewall') blocks.push(...firewallBlocks({ aiOutput, deterministicResult, verified, blocked }));
  else if (!blocked && product === 'risk-engine') blocks.push(...riskBlocks({ aiOutput, deterministicResult, verified, blocked }));
  else if (!blocked && product === 'human-gate') blocks.push(...humanGateBlocks({ aiOutput, deterministicResult, verified, blocked }));
  else if (!blocked && product === 'ledger') blocks.push(...ledgerBlocks({ aiOutput, deterministicResult, verified, blocked }));
  else if (!blocked && product === 'kernel') blocks.push(...kernelBlocks({ aiOutput, deterministicResult, verified, blocked }));
  else if (product === 'secure-chat') blocks.push(...secureChatBlocks({ aiOutput, deterministicResult, verified, blocked }));
  if (limitations.length) blocks.push({ type: 'limitations', items: limitations.slice(0, 8) });
  const output = {
    schema_version: RICH_OUTPUT_VERSION,
    title: PRODUCT_TITLES[product],
    summary: summary.slice(0, 1400),
    blocks: blocks.filter(Boolean).slice(0, 28),
    limitations: limitations.slice(0, 8),
  };
  const parsed = richOutputSchema.safeParse(output);
  if (!parsed.success) {
    throw new KernelError(500, 'INVALID_RICH_OUTPUT', 'تعذر بناء عرض المخرجات المنظمة من بيانات الخادم.');
  }
  return parsed.data;
}
