// R12.8.2-E.1 — Deterministic capability context collectors.
//
// Every collector runs inside the caller's tenant-scoped transaction (RLS +
// app predicate) and returns two things:
//   params       — the bounded projection that is the ONLY thing a provider
//                  receives (enums, small integers, booleans);
//   deterministic — the authoritative server facts returned alongside the
//                  advisory output and recorded in the intelligence contract.
//
// Collectors never invent values: missing rows fail closed with a 404/403 code.

import { createHash } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { verifyLedgerChain } from '../../engines/governance/index.mjs';
import { getWorkflowSummaryContext, workflowIdForApproval } from '../workflow/service.mjs';
import { bucketOf } from './capability-catalog.mjs';
import { parseDocument } from './document-intelligence.mjs';
import {
  compareDecisionAlternatives, correlateLedgerEvents, simulatePolicyDraft, simulateWhatIf,
} from './capability-deterministic.mjs';
import { evaluateRisk } from '../../engines/governance/index.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha256 = value => createHash('sha256').update(String(value ?? ''), 'utf8').digest('hex');

export function requireUuid(value, code, message) {
  if (typeof value !== 'string' || !UUID_RE.test(value)) {
    throw new KernelError(400, code ?? 'INVALID_ID', message ?? 'معرّف غير صالح.');
  }
  return value;
}

export const FIREWALL_CATEGORY_PATTERNS = Object.freeze({
  prompt_injection: /injection|تجاهل|تعليمات|ignore previous|system prompt|كسر/i,
  credential_exposure: /credential|password|token|api[_ -]?key|secret|بيانات اعتماد|كلمة المرور/i,
  pii_disclosure: /pii|personal data|national id|هوية|شخصية|بيانات شخصية/i,
  policy_violation: /policy|سياسة|مخالفة/i,
  jailbreak_attempt: /jailbreak|تجاوز الضوابط|دور النظام|DAN\b/i,
});

export function classifyFindingCategories(findings) {
  const text = (Array.isArray(findings) ? findings : []).map(String).join(' ');
  const categories = Object.entries(FIREWALL_CATEGORY_PATTERNS)
    .filter(([, pattern]) => pattern.test(text))
    .map(([name]) => name);
  return categories.length ? categories.slice(0, 4) : ['none'];
}

export function deriveRequirementTopic(description) {
  const text = String(description ?? '');
  if (FIREWALL_CATEGORY_PATTERNS.credential_exposure.test(text)) return 'credentials';
  if (FIREWALL_CATEGORY_PATTERNS.jailbreak_attempt.test(text)) return 'jailbreak';
  if (FIREWALL_CATEGORY_PATTERNS.prompt_injection.test(text)) return 'prompt_injection';
  if (FIREWALL_CATEGORY_PATTERNS.pii_disclosure.test(text)) return 'pii';
  return 'content_policy';
}

export function deriveDiscoverySignals(description) {
  const text = String(description ?? '');
  const has = pattern => pattern.test(text);
  const sensitivity = has(/sensitive|سري|حساس|restricted|سري للغاية/) ? 'HIGH'
    : has(/personal|شخص|عميل|عميل|customer|pii/) ? 'MEDIUM' : 'LOW';
  return {
    ai_system: true,
    personal_data: has(/personal|شخص|عميل|user data|بيانات المستخدم|pii/i),
    automated_decision: has(/automat|تلقائي|قرار آلي|decision/i),
    external_vendor: has(/vendor|third party|مزود|طرف ثالث|cloud|سحاب/i),
    human_oversight: !has(/without (human|review)|بدون (مراجعة|إشراف)/i),
    data_sensitivity: sensitivity,
  };
}

export const FRAMEWORK_SOURCES = Object.freeze({
  PDPL: 'SA-SDAIA-PDPL',
  SDAIA_ETHICS: 'SA-SDAIA-AI-ETHICS',
  NCA_ECC: 'SA-NCA-ECC',
  NIST_AI_RMF: 'INT-NIST-AI-RMF-1.0',
  OWASP_LLM: 'INT-OWASP-LLM-TOP10-2025',
  ISO_42001: 'INT-ISO-IEC-42001-2023',
  ISO_23894: 'INT-ISO-IEC-23894-2023',
});

export function frameworkRefs(limit = 4) {
  return Object.keys(FRAMEWORK_SOURCES).slice(0, limit);
}

export async function chainStateFor(db, tenantId) {
  const countRow = (await db.query('SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1', [tenantId])).rows[0];
  const total = Number(countRow?.n ?? 0);
  if (!total) return Object.freeze({ state: 'UNVERIFIED', checked: 0 });
  if (total > 500) return Object.freeze({ state: 'UNKNOWN', checked: 0 });
  const rows = (await db.query(
    'SELECT sequence_no, previous_hash, hash FROM public.aigas_trial_ledger WHERE tenant_id=$1 ORDER BY sequence_no ASC',
    [tenantId],
  )).rows;
  const result = verifyLedgerChain(rows);
  return Object.freeze({ state: result.state === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED', checked: result.checked ?? rows.length });
}

function ledgerCategory(eventType = '') {
  const prefix = String(eventType);
  if (prefix.startsWith('firewall') || prefix.includes('.firewall.')) return 'firewall';
  if (prefix.startsWith('assessment') || prefix.startsWith('asset')) return 'assessment';
  if (prefix.startsWith('approval') || prefix.includes('.approval') || prefix.startsWith('human_gate')) return 'approval';
  if (prefix.startsWith('secure_chat') || prefix.startsWith('chat')) return 'secure_chat';
  if (prefix.startsWith('kernel') || prefix.startsWith('workflow')) return 'kernel';
  if (prefix.startsWith('scenario')) return 'scenario';
  if (prefix.startsWith('ledger')) return 'ledger';
  if (prefix.startsWith('inference')) return 'inference';
  if (prefix.startsWith('capability')) return 'other';
  if (prefix.startsWith('trial')) return 'trial';
  return 'other';
}

function eventClassOf(eventType = '') {
  const prefix = String(eventType);
  if (prefix.startsWith('firewall')) return 'firewall';
  if (prefix.startsWith('assessment') || prefix.startsWith('asset') || prefix.startsWith('risk')) return 'risk';
  if (prefix.startsWith('approval') || prefix.includes('.approval') || prefix.startsWith('human_gate')) return 'approval';
  if (prefix.startsWith('secure_chat') || prefix.startsWith('chat')) return 'chat';
  if (prefix.startsWith('kernel') || prefix.startsWith('workflow')) return 'workflow';
  if (prefix.startsWith('inference') || prefix.includes('.advisory.')) return 'inference';
  if (prefix.startsWith('capability')) return 'inference';
  return 'other';
}

async function loadFirewallCheck(db, tenantId, checkId) {
  const check = (await db.query(
    'SELECT id, action, rule_id, rule_version, reason, created_at FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1 AND id=$2',
    [tenantId, checkId],
  )).rows[0];
  if (!check) throw new KernelError(404, 'CHECK_NOT_FOUND', 'عملية الفحص غير موجودة.');
  const event = (await db.query(
    `SELECT hash, payload, sequence_no, created_at, event_type FROM public.aigas_trial_ledger
      WHERE tenant_id=$1 AND event_type='firewall.checked'
        AND (payload->>'operation_id'=$2 OR payload->>'check_id'=$2)
      ORDER BY sequence_no DESC LIMIT 1`,
    [tenantId, checkId],
  )).rows[0] ?? null;
  const findings = Array.isArray(event?.payload?.findings) ? event.payload.findings.map(String) : [];
  return { check, event, findings };
}

async function loadAssessment(db, tenantId, assessmentId) {
  const row = (await db.query(
    `SELECT a.id, a.likelihood, a.impact, a.score, a.risk_level, a.method_version, a.details, a.created_at,
            a.asset_id, asset.name AS asset_name, asset.data_class
       FROM public.aigas_trial_assessments a
       LEFT JOIN public.aigas_trial_assets asset ON asset.id = a.asset_id AND asset.tenant_id = a.tenant_id
      WHERE a.tenant_id=$1 AND a.id=$2`,
    [tenantId, assessmentId],
  )).rows[0];
  if (!row) throw new KernelError(404, 'ASSESSMENT_NOT_FOUND', 'تقييم المخاطر غير موجود.');
  return row;
}

function assessmentCategory(row) {
  const firewallAction = row?.details?.firewall?.action;
  if (firewallAction === 'BLOCK' || firewallAction === 'ESCALATE') return 'security';
  if (row?.details?.category && ['operational', 'security', 'privacy', 'bias', 'misuse', 'governance', 'third_party'].includes(row.details.category)) {
    return row.details.category;
  }
  if (row?.data_class && row.data_class !== 'SYNTHETIC') return 'privacy';
  return 'governance';
}

async function loadApproval(db, tenantId, approvalId) {
  const approval = (await db.query(
    'SELECT * FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND id=$2',
    [tenantId, approvalId],
  )).rows[0];
  if (!approval) throw new KernelError(404, 'APPROVAL_NOT_FOUND', 'طلب الموافقة غير موجود.');
  const assessment = approval.assessment_id ? await loadAssessment(db, tenantId, approval.assessment_id) : null;
  const asset = approval.asset_id
    ? (await db.query('SELECT id, name, data_class FROM public.aigas_trial_assets WHERE tenant_id=$1 AND id=$2', [tenantId, approval.asset_id])).rows[0] ?? null
    : null;
  const evidenceRows = (await db.query(
    `SELECT sequence_no, event_type, hash, created_at, payload FROM public.aigas_trial_ledger
      WHERE tenant_id=$1 AND (
        payload->>'approval_id'=$2 OR payload->>'correlation_id'=$2
        OR (event_type='firewall.checked' AND payload->>'check_id'=$2)
      ) ORDER BY sequence_no ASC`,
    [tenantId, approvalId],
  )).rows;
  const openInfo = (await db.query(
    `SELECT id, questions, rationale, requested_at, due_at, state
       FROM public.aigas_trial_approval_info_requests
      WHERE tenant_id=$1 AND approval_id=$2 AND state='OPEN' ORDER BY requested_at DESC LIMIT 1`,
    [tenantId, approvalId],
  )).rows[0] ?? null;
  const workflowId = await workflowIdForApproval(db, tenantId, approvalId).catch(() => null);
  return { approval, assessment, asset, evidenceRows, openInfo, workflowId };
}

async function loadWorkflow(db, tenantId, workflowId) {
  const ctx = await getWorkflowSummaryContext(db, { tenantId, workflowId });
  if (!ctx) throw new KernelError(404, 'WORKFLOW_NOT_FOUND', 'مسار العمل غير موجود.', 404);
  return ctx;
}

async function permittedProductSlugs(products) {
  return Object.entries(products ?? {}).filter(([, entry]) => entry?.enabled === true).map(([slug]) => slug);
}

function evidenceBucketOf(rows) {
  return bucketOf(Array.isArray(rows) ? rows.length : 0);
}

const COLLECTORS = Object.freeze({
  // ── Firewall ──────────────────────────────────────────────────────────────
  'E-FW-01': async ({ db, tenantId, body }) => {
    const checkId = requireUuid(body.resource_id ?? body.check_id, 'INVALID_ID', 'معرّف الفحص غير صالح.');
    const { check, event, findings } = await loadFirewallCheck(db, tenantId, checkId);
    return {
      params: {
        action: check.action,
        categories: classifyFindingCategories(findings),
        finding_count: Math.min(findings.length, 20),
        policy_bound: true,
        evidence_present: Boolean(event?.hash),
      },
      deterministic: {
        action: check.action, rule_id: check.rule_id, rule_version: check.rule_version,
        findings: findings.slice(0, 10), evidence_hash: event?.hash ?? null,
      },
    };
  },
  'E-FW-02': async ({ db, tenantId, body }) => {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length < 2 || description.length > 600) {
      throw new KernelError(400, 'INVALID_TEXT', 'وصف المتطلب من 2 إلى 600 حرفًا.');
    }
    const distinct = (await db.query(
      'SELECT count(DISTINCT rule_id)::int AS n FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1',
      [tenantId],
    )).rows[0];
    const existingRules = Number(distinct?.n ?? 0);
    const conflictFlag = /override|تعارض|يتعارض|conflict/i.test(description);
    const strictness = ['LOW', 'MEDIUM', 'HIGH'].includes(body.strictness) ? body.strictness : 'MEDIUM';
    return {
      params: {
        requirement_topic: deriveRequirementTopic(description),
        strictness,
        existing_rule_bucket: bucketOf(existingRules),
        conflict_flag: conflictFlag,
      },
      deterministic: {
        requirement_digest: sha256(description), existing_rules: existingRules,
        draft_only: true, activation_performed: false,
      },
    };
  },
  'E-FW-03': async ({ db, tenantId, body }) => {
    const checkId = requireUuid(body.resource_id ?? body.check_id, 'INVALID_ID', 'معرّف الفحص غير صالح.');
    const { check, event, findings } = await loadFirewallCheck(db, tenantId, checkId);
    const categories = classifyFindingCategories(findings);
    const reasonMap = {
      prompt_injection: 'prompt_injection', credential_exposure: 'credential_exposure',
      pii_disclosure: 'pii_disclosure', policy_violation: 'policy_violation',
      jailbreak_attempt: 'jailbreak', none: 'none',
    };
    return {
      params: {
        action: check.action,
        categories,
        restriction_reason: reasonMap[categories[0]] ?? 'policy_violation',
      },
      deterministic: {
        action: check.action, rule_id: check.rule_id,
        original_reason: check.reason, evidence_hash: event?.hash ?? null,
      },
    };
  },
  'E-FW-04': async ({ db, tenantId, body }) => {
    const checkId = requireUuid(body.resource_id ?? body.check_id, 'INVALID_ID', 'معرّف الفحص غير صالح.');
    const { check, event, findings } = await loadFirewallCheck(db, tenantId, checkId);
    const related = (await db.query(
      `SELECT sequence_no, event_type, hash, created_at, payload FROM public.aigas_trial_ledger
        WHERE tenant_id=$1 AND sequence_no <> $3 AND (
          payload->>'operation_id'=$2 OR payload->>'check_id'=$2 OR payload->>'correlation_id'=$2
        ) ORDER BY sequence_no ASC LIMIT 20`,
      [tenantId, checkId, event?.sequence_no ?? 0],
    )).rows;
    const times = related.map(row => new Date(row.created_at).getTime()).filter(Number.isFinite);
    const spanMs = times.length ? Math.max(...times) - Math.min(...times) : 0;
    const span = !times.length ? 'NONE'
      : spanMs <= 60 * 60 * 1000 ? 'MINUTES'
        : spanMs <= 24 * 60 * 60 * 1000 ? 'HOURS' : 'DAYS';
    return {
      params: {
        action: check.action,
        finding_count: Math.min(findings.length, 20),
        related_event_bucket: bucketOf(related.length),
        policy_involved: true,
        workflow_linked: related.some(row => typeof row.payload?.workflow_id === 'string'),
        chronology_span: span,
      },
      deterministic: {
        action: check.action, rule_id: check.rule_id, findings: findings.slice(0, 10),
        related_events: related.map(row => ({
          sequence_no: row.sequence_no, event_type: row.event_type, hash: row.hash,
          created_at: new Date(row.created_at).toISOString(),
        })),
        evidence_hash: event?.hash ?? null,
      },
    };
  },

  // ── Risk Engine ───────────────────────────────────────────────────────────
  'E-RE-01': async ({ body }) => {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (description.length < 2 || description.length > 600) {
      throw new KernelError(400, 'INVALID_TEXT', 'وصف النظام من 2 إلى 600 حرفًا.');
    }
    const signals = deriveDiscoverySignals(description);
    return {
      params: signals,
      deterministic: {
        scenario_digest: sha256(description), signals,
        candidate_proposals_only: true, scores_assigned: false,
      },
    };
  },
  'E-RE-02': async ({ db, tenantId, body }) => {
    const assessmentId = requireUuid(body.resource_id ?? body.assessment_id, 'INVALID_ID', 'معرّف التقييم غير صالح.');
    const row = await loadAssessment(db, tenantId, assessmentId);
    const residual = row.details?.residual?.risk_level ?? null;
    return {
      params: {
        likelihood: row.likelihood, impact: row.impact, inherent_level: row.risk_level,
        residual_level: ['LOW', 'MEDIUM', 'HIGH'].includes(residual) ? residual : null,
        category: assessmentCategory(row),
      },
      deterministic: {
        assessment_id: row.id, likelihood: row.likelihood, impact: row.impact,
        score: row.score, risk_level: row.risk_level, residual: row.details?.residual ?? null,
        method_version: row.method_version,
      },
    };
  },
  'E-RE-04': async ({ db, tenantId, body }) => {
    const assessmentId = requireUuid(body.resource_id ?? body.assessment_id, 'INVALID_ID', 'معرّف التقييم غير صالح.');
    const row = await loadAssessment(db, tenantId, assessmentId);
    const refs = frameworkRefs(4);
    return {
      params: {
        inherent_level: row.risk_level,
        categories: [assessmentCategory(row)],
        framework_refs: refs,
      },
      deterministic: {
        assessment_id: row.id, risk_level: row.risk_level, score: row.score,
        framework_sources: Object.fromEntries(refs.map(ref => [ref, FRAMEWORK_SOURCES[ref]])),
        mapping_only: true,
      },
    };
  },
  'E-RE-05': async ({ db, tenantId, body }) => {
    const assessmentId = requireUuid(body.resource_id ?? body.assessment_id, 'INVALID_ID', 'معرّف التقييم غير صالح.');
    const row = await loadAssessment(db, tenantId, assessmentId);
    const residual = row.details?.residual?.risk_level ?? null;
    const allowed = ['AVOID', 'MITIGATE', 'TRANSFER', 'ACCEPT'];
    const requested = Array.isArray(body.options) ? body.options.filter(option => allowed.includes(option)) : [];
    const options = requested.length ? [...new Set(requested)] : ['MITIGATE', 'AVOID', 'TRANSFER'];
    return {
      params: {
        inherent_level: row.risk_level,
        residual_level: ['LOW', 'MEDIUM', 'HIGH'].includes(residual) ? residual : null,
        categories: [assessmentCategory(row)],
        options,
      },
      deterministic: {
        assessment_id: row.id, score: row.score, risk_level: row.risk_level,
        residual: row.details?.residual ?? null, auto_acceptance: false,
      },
    };
  },
  'E-RE-06': async ({ db, tenantId }) => {
    const rows = (await db.query(
      'SELECT likelihood, impact, score, risk_level, details FROM public.aigas_trial_assessments WHERE tenant_id=$1',
      [tenantId],
    )).rows;
    const byLevel = { LOW: 0, MEDIUM: 0, HIGH: 0 };
    let highest = null;
    let controlGaps = 0;
    const categories = new Map();
    for (const row of rows) {
      if (row.risk_level in byLevel) byLevel[row.risk_level] += 1;
      if (!highest || row.score > highest.score) highest = { score: row.score, risk_level: row.risk_level };
      if (row.risk_level === 'HIGH' && !row.details?.residual) controlGaps += 1;
      const category = assessmentCategory(row);
      categories.set(category, (categories.get(category) ?? 0) + 1);
    }
    const topCategory = [...categories.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
    return {
      params: {
        total_bucket: bucketOf(rows.length), low_bucket: bucketOf(byLevel.LOW),
        medium_bucket: bucketOf(byLevel.MEDIUM), high_bucket: bucketOf(byLevel.HIGH),
        control_gap_bucket: bucketOf(controlGaps), top_category: topCategory,
      },
      deterministic: {
        total: rows.length, by_level: byLevel, highest,
        treatment_counts: { AVOID: 0, MITIGATE: 0, TRANSFER: 0, ACCEPT: 0 },
        control_gap_count: controlGaps, top_category: topCategory,
      },
    };
  },

  // ── Human Gate ────────────────────────────────────────────────────────────
  'E-HG-01': async ({ db, tenantId, body }) => {
    const approvalId = requireUuid(body.resource_id ?? body.approval_id, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    const { approval, assessment, asset, evidenceRows, workflowId } = await loadApproval(db, tenantId, approvalId);
    return {
      params: {
        risk_level: assessment?.risk_level ?? null,
        score: Number.isSafeInteger(assessment?.score) ? assessment.score : null,
        residual_level: assessment?.details?.residual?.risk_level ?? null,
        seeded: approval.seeded === true,
        has_asset: Boolean(asset), has_assessment: Boolean(assessment),
        evidence_bucket: evidenceBucketOf(evidenceRows), workflow_linked: Boolean(workflowId),
      },
      deterministic: {
        approval_id: approval.id, state: approval.status, seeded: approval.seeded === true,
        title: approval.title, expires_at: approval.expires_at ? new Date(approval.expires_at).toISOString() : null,
        risk_level: assessment?.risk_level ?? null, score: assessment?.score ?? null,
        evidence_count: evidenceRows.length, workflow_linked: Boolean(workflowId),
      },
    };
  },
  'E-HG-02': async ({ db, tenantId, body }) => {
    const approvalId = requireUuid(body.resource_id ?? body.approval_id, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    const { approval, assessment, asset, evidenceRows, workflowId } = await loadApproval(db, tenantId, approvalId);
    return {
      params: {
        risk_level: assessment?.risk_level ?? null,
        score: Number.isSafeInteger(assessment?.score) ? assessment.score : null,
        residual_level: assessment?.details?.residual?.risk_level ?? null,
        seeded: approval.seeded === true,
        has_asset: Boolean(asset), has_assessment: Boolean(assessment),
        evidence_bucket: evidenceBucketOf(evidenceRows), workflow_linked: Boolean(workflowId),
      },
      deterministic: {
        approval_id: approval.id, state: approval.status, title: approval.title,
        description: approval.description ?? null, seeded: approval.seeded === true,
        assessment: assessment ? { likelihood: assessment.likelihood, impact: assessment.impact, score: assessment.score, risk_level: assessment.risk_level, residual: assessment.details?.residual ?? null } : null,
        firewall: assessment?.details?.firewall ?? null,
        evidence_refs: evidenceRows.map(row => row.hash).slice(0, 10),
        workflow_id: workflowId,
      },
    };
  },
  'E-HG-03': async ({ db, tenantId, body }) => {
    const approvalId = requireUuid(body.resource_id ?? body.approval_id, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    const { approval, assessment, asset, evidenceRows } = await loadApproval(db, tenantId, approvalId);
    const chain = await chainStateFor(db, tenantId);
    return {
      params: {
        evidence_bucket: evidenceBucketOf(evidenceRows),
        chain_state: chain.state,
        has_firewall: Boolean(assessment?.details?.firewall),
        has_assessment: Boolean(assessment), has_asset: Boolean(asset),
      },
      deterministic: {
        approval_id: approval.id, state: approval.status,
        evidence_items: evidenceRows.map(row => ({ sequence_no: row.sequence_no, event_type: row.event_type, hash: row.hash })).slice(0, 12),
        chain_state: chain.state, chain_checked: chain.checked,
      },
    };
  },
  'E-HG-05': async ({ db, tenantId, body }) => {
    const approvalId = requireUuid(body.resource_id ?? body.approval_id, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    const { approval, assessment, evidenceRows, workflowId } = await loadApproval(db, tenantId, approvalId);
    let workflowState = null;
    if (workflowId) {
      try {
        const ctx = await getWorkflowSummaryContext(db, { tenantId, workflowId });
        workflowState = ctx?.deterministicResult?.workflow_state ?? null;
      } catch { workflowState = null; }
    }
    const pending = (await db.query(
      "SELECT count(*)::int AS n FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND status='PENDING'", [tenantId],
    )).rows[0]?.n ?? 0;
    const dependent = (await db.query(
      "SELECT count(DISTINCT payload->>'workflow_id')::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND payload->>'workflow_id' IS NOT NULL",
      [tenantId],
    )).rows[0]?.n ?? 0;
    return {
      params: {
        workflow_state: workflowState,
        pending_approval_bucket: bucketOf(pending),
        dependent_workflows_bucket: bucketOf(dependent),
        evidence_bucket: evidenceBucketOf(evidenceRows),
      },
      deterministic: {
        approval_id: approval.id, state: approval.status, workflow_id: workflowId,
        workflow_state: workflowState, pending_approvals: pending,
        dependent_workflows: dependent, risk_level: assessment?.risk_level ?? null,
      },
    };
  },
  'E-HG-06': async ({ db, tenantId, body }) => {
    const approvalId = requireUuid(body.resource_id ?? body.approval_id, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    const { approval, assessment, asset, evidenceRows, openInfo } = await loadApproval(db, tenantId, approvalId);
    const flags = {
      has_description: typeof approval.description === 'string' && approval.description.trim().length >= 2,
      has_asset: Boolean(asset),
      has_assessment: Boolean(assessment),
      has_firewall_check: evidenceRows.some(row => row.event_type === 'firewall.checked'),
      has_ledger_evidence: evidenceRows.length > 0,
      has_reviewer_rationale: typeof approval.reason === 'string' && approval.reason.trim().length >= 2,
      info_request_open: Boolean(openInfo),
    };
    const score = Object.values(flags).filter(Boolean).length;
    const readiness = score >= 6 ? 'READY' : score >= 3 ? 'PARTIAL' : 'BLOCKED';
    return {
      params: flags,
      deterministic: {
        approval_id: approval.id, state: approval.status, flags,
        review_readiness: readiness, evidence_count: evidenceRows.length,
      },
    };
  },

  // ── Ledger ────────────────────────────────────────────────────────────────
  'E-LG-02': async ({ db, tenantId, body }) => {
    const eventId = requireUuid(body.resource_id ?? body.event_id, 'INVALID_ID', 'معرّف الحدث غير صالح.');
    const row = (await db.query(
      'SELECT id, sequence_no, event_type, payload, hash, created_at FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND id=$2',
      [tenantId, eventId],
    )).rows[0];
    if (!row) throw new KernelError(404, 'EVENT_NOT_FOUND', 'حدث السجل غير موجود.');
    const chain = await chainStateFor(db, tenantId);
    const correlation = row.payload?.correlation_id;
    let relatedCount = 0;
    if (typeof correlation === 'string' && correlation) {
      relatedCount = (await db.query(
        'SELECT count(*)::int AS n FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND payload->>\'correlation_id\'=$2 AND id<>$3',
        [tenantId, correlation, eventId],
      )).rows[0]?.n ?? 0;
    }
    return {
      params: {
        category: ledgerCategory(row.event_type),
        event_class: eventClassOf(row.event_type),
        related_bucket: bucketOf(relatedCount),
        chain_state: chain.state,
      },
      deterministic: {
        event_id: row.id, sequence_no: row.sequence_no, event_type: row.event_type,
        created_at: new Date(row.created_at).toISOString(),
        evidence_hash: row.hash, chain_state: chain.state, chain_checked: chain.checked,
        related_events: relatedCount,
      },
    };
  },
  'E-LG-03': async ({ db, tenantId, body }) => {
    const workflowId = typeof body.workflow_id === 'string' && UUID_RE.test(body.workflow_id) ? body.workflow_id : null;
    const correlationId = typeof (body.resource_id ?? body.correlation_id) === 'string'
      && (body.resource_id ?? body.correlation_id).length >= 1 ? String(body.resource_id ?? body.correlation_id) : null;
    if (!workflowId && !correlationId) {
      throw new KernelError(400, 'INVALID_ID', 'معرّف مسار العمل أو الارتباط مطلوب.');
    }
    const rows = workflowId
      ? (await db.query(
        "SELECT id, sequence_no, event_type, payload, hash, created_at FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND payload->>'workflow_id'=$2 ORDER BY sequence_no ASC LIMIT 100",
        [tenantId, workflowId],
      )).rows
      : (await db.query(
        "SELECT id, sequence_no, event_type, payload, hash, created_at FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND (payload->>'correlation_id'=$2 OR payload->>'approval_id'=$2 OR payload->>'check_id'=$2) ORDER BY sequence_no ASC LIMIT 100",
        [tenantId, correlationId],
      )).rows;
    if (!rows.length) throw new KernelError(404, 'INCIDENT_NOT_FOUND', 'لا توجد أحداث مرتبطة لهذا المعرّف.');
    const products = [...new Set(rows.map(row => eventClassOf(row.event_type)).filter(value => value !== 'other'))]
      .map(value => (value === 'risk' ? 'risk-engine' : value === 'approval' ? 'human-gate' : value === 'chat' ? 'secure-chat' : value));
    const sequences = rows.map(row => Number(row.sequence_no));
    let gapDetected = false;
    for (let index = 1; index < sequences.length; index += 1) {
      if (sequences[index] - sequences[index - 1] > 1 && workflowsAreCorrelated(rows)) { gapDetected = true; break; }
    }
    const chronology = rows.map(row => ({
      sequence_no: row.sequence_no, event_type: row.event_type, hash: row.hash,
      created_at: new Date(row.created_at).toISOString(), product: eventClassOf(row.event_type),
    }));
    return {
      params: {
        event_bucket: bucketOf(rows.length),
        products: products.filter(product => ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'inference'].includes(product)).slice(0, 7),
        correlation_present: rows.some(row => typeof row.payload?.correlation_id === 'string'),
        approval_present: rows.some(row => eventClassOf(row.event_type) === 'approval'),
        firewall_present: rows.some(row => row.event_type === 'firewall.checked'),
        gap_detected: gapDetected,
      },
      deterministic: {
        scope: workflowId ? { workflow_id: workflowId } : { correlation_id: correlationId },
        event_count: rows.length, chronology, gap_detected: gapDetected,
      },
    };
  },
  'E-LG-05': async ({ db, tenantId }) => {
    const rows = (await db.query(
      'SELECT event_type FROM public.aigas_trial_ledger WHERE tenant_id=$1', [tenantId],
    )).rows;
    const types = rows.map(row => String(row.event_type));
    const expected = ['firewall_inspection', 'risk_assessment', 'human_approval', 'ledger_evidence', 'chat_governance'];
    const present = [];
    if (types.some(type => type === 'firewall.checked')) present.push('firewall_inspection');
    if (types.some(type => type.startsWith('assessment.'))) present.push('risk_assessment');
    if (types.some(type => type.startsWith('approval.'))) present.push('human_approval');
    if (types.length > 0) present.push('ledger_evidence');
    if (types.some(type => type.startsWith('secure_chat.'))) present.push('chat_governance');
    const gapCount = expected.length - present.length;
    const chain = await chainStateFor(db, tenantId);
    return {
      params: {
        expected_families: expected,
        present_count_bucket: bucketOf(present.length),
        gap_bucket: bucketOf(gapCount),
        chain_state: chain.state,
      },
      deterministic: {
        expected, present, gap_count: gapCount, event_count: types.length,
        chain_state: chain.state, chain_checked: chain.checked,
      },
    };
  },
  'E-LG-06': async ({ db, tenantId, body }) => {
    const period = ['HOURS', 'DAYS', 'WEEKS'].includes(body.period) ? body.period : 'DAYS';
    const rows = (await db.query(
      'SELECT event_type, created_at FROM public.aigas_trial_ledger WHERE tenant_id=$1', [tenantId],
    )).rows;
    const coverage = new Set();
    for (const row of rows) {
      const type = String(row.event_type);
      if (type.startsWith('firewall')) coverage.add('firewall');
      else if (type.startsWith('assessment') || type.startsWith('asset')) coverage.add('risk-engine');
      else if (type.startsWith('approval') || type.includes('.approval') || type.startsWith('human_gate')) coverage.add('human-gate');
      else if (type.startsWith('secure_chat')) coverage.add('secure-chat');
      else if (type.startsWith('kernel') || type.startsWith('workflow')) coverage.add('kernel');
    }
    if (rows.length > 0) coverage.add('ledger');
    const chain = await chainStateFor(db, tenantId);
    const gap = Math.max(0, 5 - coverage.size);
    return {
      params: {
        event_bucket: bucketOf(rows.length),
        product_coverage: ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'].filter(slug => coverage.has(slug)),
        chain_state: chain.state, gap_bucket: bucketOf(gap), period,
      },
      deterministic: {
        event_count: rows.length, product_coverage: [...coverage],
        chain_state: chain.state, chain_checked: chain.checked, period, gap_count: gap,
      },
    };
  },

  // ── Secure Chat ───────────────────────────────────────────────────────────
  'E-SC-01': async ({ body }) => {
    const topics = ['ai_governance', 'ai_safety', 'ai_security', 'risk_management', 'human_oversight', 'evidence_management', 'privacy', 'saudi_regulation'];
    const topic = topics.includes(body.topic) ? body.topic : 'ai_governance';
    const depths = ['brief', 'standard', 'detailed'];
    const depth = depths.includes(body.depth) ? body.depth : 'brief';
    return {
      params: { topic, depth },
      deterministic: { topic, depth, advisory_only: true, compliance_claim_forbidden: true },
    };
  },
  'E-SC-02': async ({ body }) => {
    const document = body.document ?? null;
    if (!document || typeof document !== 'object') {
      throw new KernelError(400, 'DOCUMENT_REQUIRED', 'مدخلات المستند مطلوبة.');
    }
    const content = typeof document.content_base64 === 'string'
      ? Buffer.from(document.content_base64, 'base64')
      : Buffer.from('');
    const parsed = parseDocument({ filename: document.filename, mime: document.mime, content });
    return {
      params: {
        format: parsed.format,
        size_bucket: bucketOf(Math.ceil(parsed.bytes / 16384)),
        section_bucket: bucketOf(parsed.sections),
        clause_bucket: bucketOf(parsed.clauses),
        has_headings: parsed.headings.length > 0,
        has_tables: parsed.hasTables === true,
      },
      deterministic: {
        document: {
          format: parsed.format, bytes: parsed.bytes, sections: parsed.sections,
          paragraphs: parsed.paragraphs, clauses: parsed.clauses,
          headings: parsed.headings.slice(0, 10), truncated: parsed.truncated === true,
          injection_suspected: parsed.injectionSuspected === true,
        },
        classification: 'SYNTHETIC_DOCUMENT',
      },
    };
  },
  'E-SC-03': async ({ products }) => {
    const enabled = await permittedProductSlugs(products);
    const toolProducts = {
      'firewall-findings': 'firewall', 'risk-assessment': 'risk-engine', 'approval-state': 'human-gate',
      'ledger-evidence': 'ledger', 'workflow-state': 'kernel', 'knowledge-search': 'secure-chat',
    };
    const permitted = Object.entries(toolProducts).filter(([, slug]) => enabled.includes(slug)).map(([id]) => id);
    const permittedTools = permitted.length ? permitted : ['knowledge-search'];
    return {
      params: { intent: 'evidence_review', permitted_tools: permittedTools, resource_available: false },
      deterministic: { permitted_tools: permittedTools, products_enabled: enabled },
    };
  },
  'E-SC-04': async ({ db, tenantId, userId, body }) => {
    const topics = ['governance', 'privacy', 'human-review', 'controls'];
    const topic = topics.includes(body.topic) ? body.topic : 'governance';
    const depths = ['brief', 'standard', 'detailed'];
    const detail = depths.includes(body.detail) ? body.detail : 'brief';
    let memoryCount = 0;
    try {
      const rows = (await db.query(
        'SELECT id, value_text, content_digest, consent, expires_at FROM public.aigas_tenant_memory WHERE tenant_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 20',
        [tenantId, userId],
      )).rows;
      const at = Date.now();
      memoryCount = rows.filter(row => row.consent === true && row.expires_at && new Date(row.expires_at).getTime() > at).length;
    } catch { memoryCount = 0; }
    return {
      params: { turn_bucket: 'FEW', topic, detail, memory_items_bucket: bucketOf(memoryCount), consent: memoryCount > 0 },
      deterministic: { topic, detail, memory_items: memoryCount, authoritative: false },
    };
  },
  'E-SC-05': async ({ db, tenantId, body }) => {
    const types = ['governance_assessment', 'security_findings', 'risk_assessment', 'control_recommendations', 'evidence_review', 'executive_briefing', 'policy_review'];
    const reportType = types.includes(body.report_type) ? body.report_type : 'governance_assessment';
    const counts = (await db.query(
      `SELECT (SELECT count(*)::int FROM public.aigas_trial_ledger WHERE tenant_id=$1) AS events,
              (SELECT count(*)::int FROM public.aigas_trial_assessments WHERE tenant_id=$1) AS assessments,
              (SELECT count(*)::int FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND status='PENDING') AS pending,
              (SELECT count(*)::int FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1) AS checks`,
      [tenantId],
    )).rows[0] ?? { events: 0, assessments: 0, pending: 0, checks: 0 };
    const chain = await chainStateFor(db, tenantId);
    return {
      params: {
        report_type: reportType, event_bucket: bucketOf(counts.events),
        assessment_bucket: bucketOf(counts.assessments),
        pending_approval_bucket: bucketOf(counts.pending), chain_state: chain.state,
      },
      deterministic: {
        report_type: reportType, metrics: { events: counts.events, assessments: counts.assessments, pending_approvals: counts.pending, firewall_checks: counts.checks },
        chain_state: chain.state,
      },
    };
  },
  'E-SC-06': async ({ products, body }) => {
    const templates = ['incident_triage', 'risk_review', 'governance_brief', 'missing_evidence', 'policy_analysis'];
    const template = templates.includes(body.template) ? body.template : 'governance_brief';
    const enabled = await permittedProductSlugs(products);
    const toolProducts = {
      'firewall-findings': 'firewall', 'risk-assessment': 'risk-engine', 'approval-state': 'human-gate',
      'ledger-evidence': 'ledger', 'workflow-state': 'kernel', 'knowledge-search': 'secure-chat',
    };
    const permitted = Object.entries(toolProducts).filter(([, slug]) => enabled.includes(slug)).map(([id]) => id);
    return {
      params: { template, available_tools: permitted.length ? permitted : ['knowledge-search'] },
      deterministic: { template, available_tools: permitted, bound: { maxSteps: 2, maxToolCalls: 2, writeActions: false } },
    };
  },
  'E-SC-07': async ({ db, tenantId, products }) => {
    const enabled = await permittedProductSlugs(products);
    const counts = (await db.query(
      `SELECT (SELECT count(*)::int FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1) AS checks,
              (SELECT count(*)::int FROM public.aigas_trial_assessments WHERE tenant_id=$1) AS assessments,
              (SELECT count(*)::int FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND status='PENDING') AS pending,
              (SELECT count(*)::int FROM public.aigas_trial_ledger WHERE tenant_id=$1) AS events,
              (SELECT max(risk_level) FROM public.aigas_trial_assessments WHERE tenant_id=$1) AS highest`,
      [tenantId],
    )).rows[0] ?? { checks: 0, assessments: 0, pending: 0, events: 0, highest: null };
    const highest = ['LOW', 'MEDIUM', 'HIGH'].includes(counts.highest) ? counts.highest : null;
    const workflowClass = counts.pending > 0 ? 'WAITING' : counts.events > 0 ? 'ACTIVE' : 'NONE';
    return {
      params: {
        products_enabled: ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'].filter(slug => enabled.includes(slug)),
        finding_bucket: bucketOf(counts.checks), highest_risk_level: highest,
        pending_approval_bucket: bucketOf(counts.pending),
        workflow_state_class: workflowClass, event_bucket: bucketOf(counts.events),
      },
      deterministic: {
        products_enabled: enabled,
        counts: { firewall_checks: counts.checks, assessments: counts.assessments, pending_approvals: counts.pending, events: counts.events },
        highest_risk_level: highest,
      },
    };
  },

  // ── Kernel ────────────────────────────────────────────────────────────────
  'E-KR-01': async ({ db, tenantId, body }) => {
    const ctx = await loadWorkflow(db, tenantId, requireUuid(body.resource_id ?? body.workflow_id, 'INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.'));
    const d = ctx.deterministicResult;
    return {
      params: {
        workflow_state: d.workflow_state, workflow_kind: d.workflow_kind ?? null,
        step_bucket: bucketOf(d.step_count ?? 0),
        pending_step_bucket: bucketOf(d.pending_approval_count ?? 0),
        blocker_count: Math.min(Number(d.pending_approval_count ?? 0), 20),
        product_origins: (d.product_origins ?? []).slice(0, 7),
        evidence_availability: (d.ledger_event_count ?? 0) > 3 ? 'AVAILABLE' : (d.ledger_event_count ?? 0) > 0 ? 'PARTIAL' : 'NONE',
      },
      deterministic: {
        workflow_id: d.workflow_id, workflow_state: d.workflow_state, workflow_kind: d.workflow_kind,
        terminal: d.terminal === true, step_count: d.step_count, pending_approval_count: d.pending_approval_count,
        approval_count: d.approval_count ?? 0, assessment_count: d.assessment_count ?? 0,
        highest_risk_level: d.highest_risk_level ?? null, highest_risk_score: d.highest_risk_score ?? null,
        firewall_actions: Array.isArray(d.firewall_actions) ? d.firewall_actions : [],
        latest_chat_decision: d.latest_chat_decision ?? null,
        ledger_event_count: d.ledger_event_count, product_origins: d.product_origins, revision: ctx.revision,
      },
    };
  },
  'E-KR-02': async ({ db, tenantId, body }) => {
    const ctx = await loadWorkflow(db, tenantId, requireUuid(body.resource_id ?? body.workflow_id, 'INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.'));
    const d = ctx.deterministicResult;
    const latestApproval = Array.isArray(d.approval_statuses) ? d.approval_statuses[0] : null;
    return {
      params: {
        workflow_state: d.workflow_state,
        product_origins: (d.product_origins ?? []).slice(0, 7),
        firewall_action: Array.isArray(d.firewall_actions) && d.firewall_actions.length ? d.firewall_actions[0] : null,
        highest_risk_level: d.highest_risk_level ?? null,
        approval_state_class: latestApproval === 'PENDING' ? 'PENDING' : latestApproval === 'APPROVED' ? 'APPROVED' : latestApproval === 'REJECTED' ? 'REJECTED' : 'NONE',
        ledger_event_bucket: bucketOf(d.ledger_event_count ?? 0),
      },
      deterministic: {
        workflow_id: d.workflow_id, workflow_state: d.workflow_state, product_origins: d.product_origins,
        firewall_actions: d.firewall_actions ?? [], highest_risk_level: d.highest_risk_level ?? null,
        approval_statuses: d.approval_statuses ?? [], evidence_refs: ctx.evidenceHashes.slice(-10),
      },
    };
  },
  'E-KR-03': async ({ db, tenantId, body, role, products }) => {
    const ctx = await loadWorkflow(db, tenantId, requireUuid(body.resource_id ?? body.workflow_id, 'INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.'));
    const d = ctx.deterministicResult;
    const enabled = await permittedProductSlugs(products);
    return {
      params: {
        workflow_state: d.workflow_state, role,
        products_available: ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'].filter(slug => enabled.includes(slug)),
        pending_approval_bucket: bucketOf(d.pending_approval_count ?? 0),
        governance_objective: (d.pending_approval_count ?? 0) > 0 ? 'review_approval' : 'general',
      },
      deterministic: { workflow_state: d.workflow_state, kind: d.workflow_kind, pending_approvals: d.pending_approval_count ?? 0, role },
    };
  },
  'E-KR-04': async ({ db, tenantId, body }) => {
    const ctx = await loadWorkflow(db, tenantId, requireUuid(body.resource_id ?? body.workflow_id, 'INVALID_WORKFLOW', 'معرّف مسار العمل غير صالح.'));
    const d = ctx.deterministicResult;
    return {
      params: {
        workflow_state: d.workflow_state,
        pending_approval_bucket: bucketOf(d.pending_approval_count ?? 0),
        blocker_count: Math.min(Number(d.pending_approval_count ?? 0), 20),
        firewall_action: Array.isArray(d.firewall_actions) && d.firewall_actions.length ? d.firewall_actions[0] : null,
        highest_risk_level: d.highest_risk_level ?? null,
      },
      deterministic: { workflow_id: d.workflow_id, workflow_state: d.workflow_state, pending_approval_count: d.pending_approval_count ?? 0 },
    };
  },
  'E-KR-05': async ({ db, tenantId }) => {
    const counts = (await db.query(
      `SELECT (SELECT count(*)::int FROM public.aigas_trial_firewall_checks WHERE tenant_id=$1) AS checks,
              (SELECT count(*)::int FROM public.aigas_trial_assessments WHERE tenant_id=$1) AS assessments,
              (SELECT count(*)::int FROM public.aigas_trial_approvals WHERE tenant_id=$1 AND status='PENDING') AS pending,
              (SELECT count(*)::int FROM public.aigas_trial_ledger WHERE tenant_id=$1) AS events`,
      [tenantId],
    )).rows[0] ?? { checks: 0, assessments: 0, pending: 0, events: 0 };
    const productsUsed = [];
    if (counts.checks > 0) productsUsed.push('firewall');
    if (counts.assessments > 0) productsUsed.push('risk-engine');
    if (counts.pending > 0) productsUsed.push('human-gate');
    if (counts.events > 0) productsUsed.push('ledger');
    const dependencies = [];
    if (counts.checks > 0) dependencies.push('firewall_review');
    if (counts.assessments > 0) dependencies.push('risk_assessment');
    if (counts.pending > 0) dependencies.push('approval_pending');
    if (counts.events > 0) dependencies.push('evidence_chain');
    return {
      params: {
        products_used: productsUsed, open_blocker_bucket: bucketOf(counts.pending),
        governance_dependencies: dependencies.slice(0, 4),
      },
      deterministic: { counts, products_used: productsUsed, open_blockers: counts.pending },
    };
  },
  // ── Deterministic capabilities ────────────────────────────────────────────
  'E-FW-05': async ({ body }) => {
    const output = simulatePolicyDraft({ draftPolicy: body.draft_policy });
    return { params: {}, deterministic: { mutations_applied: false }, output };
  },
  'E-RE-03': async ({ db, tenantId, body }) => {
    const assessmentId = requireUuid(body.resource_id ?? body.assessment_id, 'INVALID_ID', 'معرّف التقييم غير صالح.');
    const row = await loadAssessment(db, tenantId, assessmentId);
    const proposed = {
      likelihood: body.proposed_likelihood ?? body.likelihood,
      impact: body.proposed_impact ?? body.impact,
    };
    if (![1, 2, 3].includes(proposed.likelihood) || ![1, 2, 3].includes(proposed.impact)) {
      throw new KernelError(400, 'INVALID_MATRIX', 'الاحتمال والأثر المقترحان من 1 إلى 3.');
    }
    const output = simulateWhatIf({
      baseline: { likelihood: row.likelihood, impact: row.impact },
      proposed,
      controlEffectiveness: ['NONE', 'LOW', 'MEDIUM', 'HIGH'].includes(body.control_effectiveness) ? body.control_effectiveness : 'NONE',
    });
    return {
      params: {},
      deterministic: {
        assessment_id: row.id, stored_score: row.score, stored_risk_level: row.risk_level,
        method_version: row.method_version, assessment_mutated: false,
      },
      output,
    };
  },
  'E-HG-04': async ({ db, tenantId, role, userId, access, body, now }) => {
    const approvalId = requireUuid(body.resource_id ?? body.approval_id, 'INVALID_ID', 'معرّف الطلب غير صالح.');
    const { approval, assessment, openInfo } = await loadApproval(db, tenantId, approvalId);
    const lifecycle = { can_write: access?.can_write === true };
    const output = compareDecisionAlternatives({
      approval, assessment, lifecycle, role, userId,
      openInformationRequest: Boolean(openInfo),
      now: now instanceof Date ? now.getTime() : Number(now) || Date.now(),
    });
    return { params: {}, deterministic: { approval_state: approval.status, human_review_required: true }, output };
  },
  'E-LG-04': async ({ db, tenantId, body }) => {
    const workflowId = typeof body.workflow_id === 'string' && UUID_RE.test(body.workflow_id) ? body.workflow_id : null;
    const correlationId = typeof (body.resource_id ?? body.correlation_id) === 'string'
      ? String(body.resource_id ?? body.correlation_id) : null;
    if (!workflowId && !correlationId) {
      throw new KernelError(400, 'INVALID_ID', 'معرّف مسار العمل أو الارتباط مطلوب.');
    }
    const rows = workflowId
      ? (await db.query(
        "SELECT sequence_no, event_type, payload, hash, created_at FROM public.aigas_trial_ledger WHERE tenant_id=$1 AND payload->>'workflow_id'=$2 ORDER BY sequence_no ASC LIMIT 200",
        [tenantId, workflowId],
      )).rows
      : (await db.query(
        `SELECT sequence_no, event_type, payload, hash, created_at FROM public.aigas_trial_ledger
          WHERE tenant_id=$1 AND (payload->>'correlation_id'=$2 OR payload->>'approval_id'=$2
            OR payload->>'check_id'=$2 OR payload->>'assessment_id'=$2 OR payload->>'operation_id'=$2)
          ORDER BY sequence_no ASC LIMIT 200`,
        [tenantId, correlationId],
      )).rows;
    if (!rows.length) throw new KernelError(404, 'CORRELATION_NOT_FOUND', 'لا توجد أحداث مرتبطة لهذا المعرّف.');
    const mapped = rows.map(row => ({
      sequence_no: row.sequence_no, event_type: row.event_type, hash: row.hash,
      payload: row.payload ?? {}, product: eventClassOf(row.event_type),
    }));
    const output = correlateLedgerEvents(mapped);
    return {
      params: {},
      deterministic: {
        scope: workflowId ? { workflow_id: workflowId } : { correlation_id: correlationId },
        event_count: rows.length,
      },
      output,
    };
  },
});

function workflowsAreCorrelated(rows) {
  const workflowIds = new Set(rows.map(row => row.payload?.workflow_id).filter(Boolean));
  return workflowIds.size >= 1;
}

export async function collectCapabilityContext({ capability, db, tenantId, userId, role, access, body = {}, now, products = null } = {}) {
  const collector = COLLECTORS[capability.id];
  if (!collector) throw new KernelError(404, 'CAPABILITY_COLLECTOR_MISSING', 'لا يوجد جامع سياق لهذه القدرة.');
  const result = await collector({ db, tenantId, userId, role, access, body, now, products });
  return Object.freeze({
    params: Object.freeze({ ...result.params }),
    deterministic: Object.freeze({ ...result.deterministic }),
    ...(result.output ? { output: result.output } : {}),
  });
}

export function capabilityCollectorIds() {
  return Object.freeze(Object.keys(COLLECTORS));
}
