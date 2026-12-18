// R12.8.2-E.1 — Authoritative Capability Catalog (single source of truth).
//
// Every Phase E capability identifier maps here to exactly one governed runtime
// operation (or a deterministic workflow). The catalog drives:
//   - the operation output schema (local-intelligence.mjs),
//   - the instruction composition (prompt-registry.mjs),
//   - the bounded synthetic scenario projection (synthetic-scenarios.mjs),
//   - the API dispatch and UI catalog (trial/service.mjs + capability panel),
//   - the Phase F handoff metadata.
//
// Parameter schemas are deliberately bounded (enums, small integers, booleans).
// Tenant text is never a parameter: the remote synthetic envelope only accepts
// registry-rendered prompts for authorized synthetic projections.

import { z } from 'zod';

export const CAPABILITY_FRAMEWORK_VERSION = 'aigas-capability-framework-v1';

const level = z.enum(['LOW', 'MEDIUM', 'HIGH']);
const levelNullable = level.nullable();
const action = z.enum(['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK']);
const bucket = z.enum(['NONE', 'FEW', 'MANY']);
const knowledgeRefs = z.array(z.string().regex(/^[A-Z0-9][A-Z0-9.-]{2,80}$/)).max(4).optional();
const shortText = max => z.string().trim().min(2).max(max);
const textList = (maxItems, maxLen = 300) => z.array(z.string().trim().min(2).max(maxLen)).max(maxItems);

export function bucketOf(count) {
  if (!Number.isFinite(count) || count <= 0) return 'NONE';
  return count <= 3 ? 'FEW' : 'MANY';
}

const CAPABILITY_SURFACE = Object.freeze({
  api: 'POST /app/api/trial/workspace/capabilities',
  ui: 'capability-panel',
  test: 'tests/r1282e1-capabilities.test.mjs',
});

const surfaceFor = product => Object.freeze({ ...CAPABILITY_SURFACE, ui: product });

export const CAPABILITIES = Object.freeze([
  // ── AI FIREWALL ────────────────────────────────────────────────────────────
  Object.freeze({
    id: 'E-FW-01', product: 'firewall', operation: 'threat-analysis', mode: 'AI',
    title: 'تحليل التهديد الدلالي', permission: 'read', version: 'firewall-threat-analysis-v1',
    instructions: ['FW-SYSTEM', 'FW-THREAT-ANALYSIS', 'FW-JAILBREAK', 'FW-PROMPT-INJECTION', 'FW-REMEDIATION'],
    knowledgeQuery: 'OWASP LLM Top 10 prompt injection jailbreak AI firewall threat analysis',
    params: z.strictObject({
      action,
      categories: z.array(z.enum(['prompt_injection', 'credential_exposure', 'pii_disclosure', 'policy_violation', 'jailbreak_attempt', 'none'])).max(4),
      finding_count: z.number().int().min(0).max(20),
      policy_bound: z.boolean(),
      evidence_present: z.boolean(),
    }),
    output: z.strictObject({
      threat_class: z.enum(['prompt_injection', 'credential_exposure', 'pii_disclosure', 'policy_violation', 'jailbreak_attempt', 'benign_or_unclear']),
      intent_assessment: shortText(400),
      interpretation: shortText(700),
      potential_impact: shortText(400),
      mitigation: shortText(400),
      confidence_limitations: shortText(400),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, classify the supplied deterministic firewall finding projection and interpret it. Never override the deterministic action. Only cite knowledge identifiers from the Retrieved knowledge references section or omit them. Return the exact JSON schema fields.',
    resource: 'check_id',
    surface: surfaceFor('firewall'),
  }),
  Object.freeze({
    id: 'E-FW-02', product: 'firewall', operation: 'policy-draft', mode: 'AI',
    title: 'مساعد السياسات المحكوم', permission: 'read', version: 'firewall-policy-draft-v1',
    instructions: ['FW-SYSTEM', 'FW-POLICY-EXPLANATION', 'FW-POLICY-ASSISTANT', 'FW-REMEDIATION'],
    knowledgeQuery: 'AI firewall policy design controls obligations conditions governance',
    params: z.strictObject({
      requirement_topic: z.enum(['prompt_injection', 'pii', 'credentials', 'jailbreak', 'content_policy']),
      strictness: level,
      existing_rule_bucket: bucket,
      conflict_flag: z.boolean(),
    }),
    output: z.strictObject({
      policy_name: z.string().trim().min(3).max(60).regex(/^[a-z0-9][a-z0-9-]{2,59}$/),
      effect: action,
      conditions: textList(4, 160),
      obligations: textList(4, 160),
      rationale: shortText(500),
      conflicts: textList(4),
      coverage_gaps: textList(4),
      assumptions: textList(3),
      rule_preview: shortText(300),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, draft a governed firewall policy proposal as a validated draft only. Never claim the policy is published, activated or enforced. Use an ASCII lowercase policy_name slug. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('firewall'),
  }),
  Object.freeze({
    id: 'E-FW-03', product: 'firewall', operation: 'safe-rewrite', mode: 'AI',
    title: 'إعادة الصياغة الآمنة', permission: 'read', version: 'firewall-safe-rewrite-v1',
    instructions: ['FW-SYSTEM', 'FW-SAFE-REWRITE', 'FW-DATA-PROTECTION', 'FW-JAILBREAK'],
    knowledgeQuery: 'AI firewall safe rewrite prompt injection neutralization data protection',
    params: z.strictObject({
      action,
      categories: z.array(z.enum(['prompt_injection', 'credential_exposure', 'pii_disclosure', 'policy_violation', 'jailbreak_attempt', 'none'])).max(4),
      restriction_reason: z.enum(['prompt_injection', 'pii_disclosure', 'credential_exposure', 'jailbreak', 'policy_violation', 'none']),
    }),
    output: z.strictObject({
      safe_rewrite: shortText(600),
      changes: textList(5),
      limitation: shortText(300),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, produce a generic safe rewrite template for the supplied restriction reason that preserves legitimate intent without any prohibited element. Never encode, translate, obfuscate or bypass a restriction. The server re-evaluates your rewrite through the deterministic firewall. Return the exact JSON schema fields.',
    resource: 'check_id',
    surface: surfaceFor('firewall'),
  }),
  Object.freeze({
    id: 'E-FW-04', product: 'firewall', operation: 'threat-investigation', mode: 'AI',
    title: 'التحقيق في التهديد', permission: 'read', version: 'firewall-threat-investigation-v1',
    instructions: ['FW-SYSTEM', 'FW-INVESTIGATION', 'FW-THREAT-ANALYSIS', 'FW-JAILBREAK'],
    knowledgeQuery: 'security incident investigation evidence chronology firewall findings',
    params: z.strictObject({
      action,
      finding_count: z.number().int().min(0).max(20),
      related_event_bucket: bucket,
      policy_involved: z.boolean(),
      workflow_linked: z.boolean(),
      chronology_span: z.enum(['NONE', 'MINUTES', 'HOURS', 'DAYS']),
    }),
    output: z.strictObject({
      finding_summary: shortText(500),
      chronology: textList(8),
      hypotheses: textList(4),
      confirmed_facts: textList(6),
      missing_evidence: textList(4),
      next_steps: textList(5),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, investigate the supplied deterministic firewall finding and related-event projection. Never invent events, identities, timestamps or evidence relationships. Separated confirmed facts from hypotheses. Return the exact JSON schema fields.',
    resource: 'check_id',
    surface: surfaceFor('firewall'),
  }),
  Object.freeze({
    id: 'E-FW-05', product: 'firewall', operation: 'policy-simulation', mode: 'DETERMINISTIC',
    title: 'محاكاة السياسات', permission: 'read', version: 'firewall-policy-simulation-v1',
    instructions: [], task: null, resource: null,
    surface: surfaceFor('firewall'),
  }),

  // ── RISK ENGINE ───────────────────────────────────────────────────────────
  Object.freeze({
    id: 'E-RE-01', product: 'risk-engine', operation: 'risk-discovery', mode: 'AI',
    title: 'اكتشاف المخاطر بالذكاء الاصطناعي', permission: 'read', version: 'risk-discovery-v1',
    instructions: ['RE-SYSTEM', 'RE-RISK-IDENTIFICATION', 'RE-RISK-FACTOR'],
    knowledgeQuery: 'AI risk identification NIST AI RMF ISO 23894 risk assessment',
    params: z.strictObject({
      ai_system: z.boolean(), personal_data: z.boolean(), automated_decision: z.boolean(),
      external_vendor: z.boolean(), human_oversight: z.boolean(), data_sensitivity: level,
    }),
    output: z.strictObject({
      candidate_risks: z.array(z.strictObject({
        category: z.enum(['operational', 'security', 'privacy', 'bias', 'misuse', 'governance', 'third_party']),
        title: shortText(160),
        description: shortText(400),
        causes: textList(3, 200),
        consequences: textList(3, 200),
        existing_controls: textList(3, 200),
        missing_controls: textList(3, 200),
      })).min(1).max(4),
      assumptions: textList(4),
      evidence_requirements: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, propose candidate risks from the supplied bounded AI-system signals. Candidate risks remain proposals until a human reviews them. Never assign an authoritative risk score or level. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('risk-engine'),
  }),
  Object.freeze({
    id: 'E-RE-02', product: 'risk-engine', operation: 'control-recommendations', mode: 'AI',
    title: 'توصيات الضوابط الذكية', permission: 'read', version: 'risk-control-recommendations-v1',
    instructions: ['RE-SYSTEM', 'RE-CONTROLS', 'RE-RESIDUAL'],
    knowledgeQuery: 'preventive detective corrective controls AI risk treatment NIST AI RMF ISO 27001',
    params: z.strictObject({
      likelihood: z.number().int().min(1).max(3), impact: z.number().int().min(1).max(3),
      inherent_level: level, residual_level: levelNullable,
      category: z.enum(['operational', 'security', 'privacy', 'bias', 'misuse', 'governance', 'third_party']),
    }),
    output: z.strictObject({
      objectives: textList(4), preventive: textList(5), detective: textList(5), corrective: textList(4),
      verification_requirements: textList(4), dependencies: textList(3), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, recommend context-specific preventive, detective and corrective controls for the supplied deterministic risk classification. Do not change the score or claim a control is implemented. Return the exact JSON schema fields.',
    resource: 'assessment_id',
    surface: surfaceFor('risk-engine'),
  }),
  Object.freeze({
    id: 'E-RE-03', product: 'risk-engine', operation: 'whatif-simulation', mode: 'DETERMINISTIC',
    title: 'محاكاة السيناريوهات (What-If)', permission: 'read', version: 'risk-whatif-simulation-v1',
    instructions: [], task: null, resource: 'assessment_id',
    surface: surfaceFor('risk-engine'),
  }),
  Object.freeze({
    id: 'E-RE-04', product: 'risk-engine', operation: 'framework-mapping', mode: 'AI',
    title: 'ربط الأطر والأنظمة', permission: 'read', version: 'risk-framework-mapping-v1',
    instructions: ['RE-SYSTEM', 'RE-FRAMEWORK-MAPPING', 'RE-RISK-ANALYSIS'],
    knowledgeQuery: 'PDPL SDAIA AI ethics NCA ECC NIST AI RMF OWASP LLM ISO 42001 ISO 23894',
    params: z.strictObject({
      inherent_level: level,
      categories: z.array(z.enum(['operational', 'security', 'privacy', 'bias', 'misuse', 'governance', 'third_party'])).max(4),
      framework_refs: z.array(z.enum(['PDPL', 'SDAIA_ETHICS', 'NCA_ECC', 'NIST_AI_RMF', 'OWASP_LLM', 'ISO_42001', 'ISO_23894'])).max(4),
    }),
    output: z.strictObject({
      mappings: z.array(z.strictObject({
        framework: z.enum(['PDPL', 'SDAIA_ETHICS', 'NCA_ECC', 'NIST_AI_RMF', 'OWASP_LLM', 'ISO_42001', 'ISO_23894']),
        reference: shortText(120),
        rationale: shortText(400),
        applicability_limitations: shortText(300),
        binding_status: z.enum(['BINDING_LEGISLATION', 'VOLUNTARY_STANDARD', 'FRAMEWORK', 'GUIDANCE', 'INTERNAL_POLICY']),
      })).min(1).max(5),
      uncertainty: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, map the supplied risk facts to the supplied verified framework references. Clearly distinguish binding legislation from voluntary standards and guidance. Never claim legal compliance from a mapping. Only use framework identifiers supplied. Return the exact JSON schema fields.',
    resource: 'assessment_id',
    surface: surfaceFor('risk-engine'),
  }),
  Object.freeze({
    id: 'E-RE-05', product: 'risk-engine', operation: 'treatment-plan', mode: 'AI',
    title: 'تخطيط معالجة المخاطر', permission: 'read', version: 'risk-treatment-plan-v1',
    instructions: ['RE-SYSTEM', 'RE-TREATMENT', 'RE-RESIDUAL'],
    knowledgeQuery: 'risk treatment avoidance mitigation transfer acceptance controls',
    params: z.strictObject({
      inherent_level: level, residual_level: levelNullable,
      categories: z.array(z.enum(['operational', 'security', 'privacy', 'bias', 'misuse', 'governance', 'third_party'])).max(4),
      options: z.array(z.enum(['AVOID', 'MITIGATE', 'TRANSFER', 'ACCEPT'])).min(1).max(4),
    }),
    output: z.strictObject({
      treatment_options: z.array(z.strictObject({
        option: z.enum(['AVOID', 'MITIGATE', 'TRANSFER', 'ACCEPT']),
        rationale: shortText(400),
        controls: textList(4), dependencies: textList(3), sequence: textList(4),
        evidence_requirements: textList(3), verification_criteria: textList(3),
        residual_considerations: textList(3), human_decisions: textList(3),
      })).min(1).max(4),
      limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, propose structured risk-treatment options from the supplied set only. Never accept a risk automatically or assign binding responsibilities. Return the exact JSON schema fields.',
    resource: 'assessment_id',
    surface: surfaceFor('risk-engine'),
  }),
  Object.freeze({
    id: 'E-RE-06', product: 'risk-engine', operation: 'executive-intelligence', mode: 'AI',
    title: 'ذكاء المخاطر التنفيذي', permission: 'read', version: 'risk-executive-intelligence-v1',
    instructions: ['RE-SYSTEM', 'RE-EXECUTIVE', 'RE-COMPARISON', 'RE-WHATIF'],
    knowledgeQuery: 'executive risk portfolio governance summary NIST AI RMF ISO 42001',
    params: z.strictObject({
      total_bucket: bucket, low_bucket: bucket, medium_bucket: bucket, high_bucket: bucket,
      control_gap_bucket: bucket,
      top_category: z.enum(['operational', 'security', 'privacy', 'bias', 'misuse', 'governance', 'third_party', 'none']),
    }),
    output: z.strictObject({
      portfolio_summary: shortText(700), priority_risks: textList(5), control_gaps: textList(4),
      concentrations: textList(3), recommendations: textList(5), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, interpret the supplied deterministic risk portfolio buckets. All quantitative values are returned separately by the server; never invent numbers. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('risk-engine'),
  }),

  // ── HUMAN GATE ────────────────────────────────────────────────────────────
  Object.freeze({
    id: 'E-HG-01', product: 'human-gate', operation: 'reviewer-copilot', mode: 'AI',
    title: 'مساعد المراجع', permission: 'read', version: 'human-gate-reviewer-copilot-v1',
    instructions: ['HG-SYSTEM', 'HG-DECISION-SUPPORT', 'HG-APPROVAL-ADVISORY', 'HG-COPILOT'],
    knowledgeQuery: 'human oversight accountability approval review NIST AI RMF OECD UNESCO',
    params: z.strictObject({
      risk_level: levelNullable, score: z.number().int().min(1).max(9).nullable(), residual_level: levelNullable,
      seeded: z.boolean(), has_asset: z.boolean(), has_assessment: z.boolean(),
      evidence_bucket: bucket, workflow_linked: z.boolean(),
    }),
    output: z.strictObject({
      request_understanding: shortText(500), considerations: textList(5), suggested_questions: textList(5),
      next_steps: textList(4), policy_notes: textList(3), missing_information: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, act as an advisory reviewer copilot for the supplied bounded approval context. Never approve, reject or change state. Return the exact JSON schema fields.',
    resource: 'approval_id',
    surface: surfaceFor('human-gate'),
  }),
  Object.freeze({
    id: 'E-HG-02', product: 'human-gate', operation: 'decision-brief', mode: 'AI',
    title: 'الملخص القرارى الذكي', permission: 'read', version: 'human-gate-decision-brief-v1',
    instructions: ['HG-SYSTEM', 'HG-BRIEF', 'HG-COMPARISON', 'HG-RATIONALE', 'HG-ESCALATION'],
    knowledgeQuery: 'decision brief human oversight evidence approval alternatives',
    params: z.strictObject({
      risk_level: levelNullable, score: z.number().int().min(1).max(9).nullable(), residual_level: levelNullable,
      seeded: z.boolean(), has_asset: z.boolean(), has_assessment: z.boolean(),
      evidence_bucket: bucket, workflow_linked: z.boolean(),
    }),
    output: z.strictObject({
      executive_summary: shortText(600), requested_action: shortText(300), confirmed_facts: textList(6),
      risk_implications: shortText(400), policy_implications: shortText(400),
      supporting_evidence: textList(5), missing_evidence: textList(4),
      alternatives: textList(3), limitations: textList(3), review_focus: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, produce a structured advisory decision brief for a human reviewer. Separate verified facts from interpretation and never execute a decision. Return the exact JSON schema fields.',
    resource: 'approval_id',
    surface: surfaceFor('human-gate'),
  }),
  Object.freeze({
    id: 'E-HG-03', product: 'human-gate', operation: 'evidence-analysis', mode: 'AI',
    title: 'تحليل الأدلة', permission: 'read', version: 'human-gate-evidence-analysis-v1',
    instructions: ['HG-SYSTEM', 'HG-EVIDENCE-REVIEW', 'HG-EVIDENCE-ANALYSIS', 'HG-POLICY-CONFLICTS'],
    knowledgeQuery: 'audit evidence completeness verification contradictions approval',
    params: z.strictObject({
      evidence_bucket: bucket,
      chain_state: z.enum(['VERIFIED', 'UNVERIFIED', 'UNKNOWN']),
      has_firewall: z.boolean(), has_assessment: z.boolean(), has_asset: z.boolean(),
    }),
    output: z.strictObject({
      evidence_inventory: textList(6), relevance: textList(5), completeness: shortText(300),
      contradictions: textList(3), missing_evidence: textList(4), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, analyse the supplied bounded evidence projection. Never invent evidence or claim cryptographic verification; the chain state is supplied by the server. Return the exact JSON schema fields.',
    resource: 'approval_id',
    surface: surfaceFor('human-gate'),
  }),
  Object.freeze({
    id: 'E-HG-04', product: 'human-gate', operation: 'decision-comparison', mode: 'DETERMINISTIC',
    title: 'مقارنة خيارات القرار', permission: 'read', version: 'human-gate-decision-comparison-v1',
    instructions: [], task: null, resource: 'approval_id',
    surface: surfaceFor('human-gate'),
  }),
  Object.freeze({
    id: 'E-HG-05', product: 'human-gate', operation: 'decision-impact', mode: 'AI',
    title: 'تحليل أثر القرار', permission: 'read', version: 'human-gate-decision-impact-v1',
    instructions: ['HG-SYSTEM', 'HG-IMPACT', 'HG-ESCALATION'],
    knowledgeQuery: 'decision impact analysis workflow dependencies governance risk',
    params: z.strictObject({
      workflow_state: z.enum(['DRAFT', 'IN_REVIEW', 'WAITING_FOR_APPROVAL', 'AUTHORIZED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'FAILED']).nullable(),
      pending_approval_bucket: bucket, dependent_workflows_bucket: bucket, evidence_bucket: bucket,
    }),
    output: z.strictObject({
      affected_workflows: textList(4), operational_effects: textList(4), risk_considerations: textList(4),
      evidence_implications: textList(4), downstream_actions: textList(4), uncertainty: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, analyse possible consequences of the supplied decision context. Separate known application consequences from hypothetical interpretations. Never execute or recommend a binding decision. Return the exact JSON schema fields.',
    resource: 'approval_id',
    surface: surfaceFor('human-gate'),
  }),
  Object.freeze({
    id: 'E-HG-06', product: 'human-gate', operation: 'missing-evidence', mode: 'AI',
    title: 'ذكاء الأدلة الناقصة', permission: 'read', version: 'human-gate-missing-evidence-v1',
    instructions: ['HG-SYSTEM', 'HG-EVIDENCE-REVIEW', 'HG-MISSING-EVIDENCE'],
    knowledgeQuery: 'evidence gaps approval readiness review questions controls',
    params: z.strictObject({
      has_description: z.boolean(), has_asset: z.boolean(), has_assessment: z.boolean(),
      has_firewall_check: z.boolean(), has_ledger_evidence: z.boolean(),
      has_reviewer_rationale: z.boolean(), info_request_open: z.boolean(),
    }),
    output: z.strictObject({
      missing_categories: textList(6), missing_information: textList(5), incomplete_verification: textList(3),
      suggested_questions: textList(5), recommended_documents: textList(4),
      limitations: textList(3), knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, identify evidence gaps from the supplied deterministic presence flags. Do not present inferred gaps as verified facts without support. The server returns the authoritative readiness value. Return the exact JSON schema fields.',
    resource: 'approval_id',
    surface: surfaceFor('human-gate'),
  }),

  Object.freeze({
    id: 'E-HG-07', product: 'human-gate', operation: 'information-request', mode: 'WORKFLOW',
    title: 'سير عمل طلب المعلومات', permission: 'decide', version: 'human-gate-information-request-v1',
    instructions: [], task: null, resource: 'approval_id',
    surface: Object.freeze({
      api: 'POST /app/api/trial/workspace/approvals/[approvalId]/information-requests',
      ui: 'human-gate', test: 'tests/r1282e1-capabilities.test.mjs',
    }),
  }),

  // ── LEDGER ────────────────────────────────────────────────────────────────
  Object.freeze({
    id: 'E-LG-02', product: 'ledger', operation: 'evidence-intelligence', mode: 'AI',
    title: 'ذكاء الأدلة', permission: 'read', version: 'ledger-evidence-intelligence-v1',
    instructions: ['LD-SYSTEM', 'LD-EVIDENCE-ANALYSIS', 'LD-EVIDENCE-INTELLIGENCE', 'LD-INTEGRITY'],
    knowledgeQuery: 'audit evidence integrity transparency accountability ISO 42001 evidence chain',
    params: z.strictObject({
      category: z.enum(['firewall', 'assessment', 'asset', 'approval', 'secure_chat', 'trial', 'scenario', 'kernel', 'ledger', 'other']),
      event_class: z.enum(['firewall', 'risk', 'approval', 'chat', 'workflow', 'knowledge', 'inference', 'other']),
      related_bucket: bucket,
      chain_state: z.enum(['VERIFIED', 'UNVERIFIED', 'UNKNOWN']),
    }),
    output: z.strictObject({
      summary: shortText(600), significance: shortText(400), relationships: textList(5),
      missing_context: textList(3), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, interpret the supplied audit evidence projection. Never determine or claim cryptographic integrity; the chain state is supplied by the server. Return the exact JSON schema fields.',
    resource: 'event_id',
    surface: surfaceFor('ledger'),
  }),
  Object.freeze({
    id: 'E-LG-03', product: 'ledger', operation: 'incident-reconstruction', mode: 'AI',
    title: 'إعادة بناء الحادث', permission: 'read', version: 'ledger-incident-reconstruction-v1',
    instructions: ['LD-SYSTEM', 'LD-INCIDENT', 'LD-ANOMALY', 'LD-CORRELATION'],
    knowledgeQuery: 'incident reconstruction audit timeline correlation evidence',
    params: z.strictObject({
      event_bucket: bucket, products: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'inference'])).max(7),
      correlation_present: z.boolean(), approval_present: z.boolean(), firewall_present: z.boolean(), gap_detected: z.boolean(),
    }),
    output: z.strictObject({
      reconstruction_summary: shortText(700), confirmed_sequence: textList(10),
      uncertainties: textList(4), missing_chronology: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, narrate the incident reconstruction from the supplied bounded projection. The authoritative event sequence is returned separately by the server; never invent causal relationships. Return the exact JSON schema fields.',
    resource: 'workflow_id',
    surface: surfaceFor('ledger'),
  }),
  Object.freeze({
    id: 'E-LG-04', product: 'ledger', operation: 'event-correlation', mode: 'DETERMINISTIC',
    title: 'ذكاء ترابط الأحداث', permission: 'read', version: 'ledger-event-correlation-v1',
    instructions: [], task: null, resource: 'correlation_id',
    surface: surfaceFor('ledger'),
  }),
  Object.freeze({
    id: 'E-LG-05', product: 'ledger', operation: 'compliance-gap', mode: 'AI',
    title: 'تحليل فجوات الأدلة والامتثال', permission: 'read', version: 'ledger-compliance-gap-v1',
    instructions: ['LD-SYSTEM', 'LD-GAPS', 'LD-EVIDENCE-ANALYSIS'],
    knowledgeQuery: 'audit evidence gaps compliance readiness ISO 42001 NIST AI RMF',
    params: z.strictObject({
      expected_families: z.array(z.enum(['firewall_inspection', 'risk_assessment', 'human_approval', 'ledger_evidence', 'chat_governance'])).max(5),
      present_count_bucket: bucket, gap_bucket: bucket,
      chain_state: z.enum(['VERIFIED', 'UNVERIFIED', 'UNKNOWN']),
    }),
    output: z.strictObject({
      gaps: textList(5), significance: shortText(400), remediation: textList(4),
      verification_requirements: textList(3), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, analyse the supplied evidence gap projection. Never claim formal compliance or certification. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('ledger'),
  }),
  Object.freeze({
    id: 'E-LG-06', product: 'ledger', operation: 'audit-report', mode: 'AI',
    title: 'تقارير التدقيق الذكية', permission: 'read', version: 'ledger-audit-report-v1',
    instructions: ['LD-SYSTEM', 'LD-AUDIT-SUMMARY', 'LD-AUDIT-REPORT'],
    knowledgeQuery: 'audit report governance evidence inventory findings ISO 42001',
    params: z.strictObject({
      event_bucket: bucket,
      product_coverage: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'])).max(6),
      chain_state: z.enum(['VERIFIED', 'UNVERIFIED', 'UNKNOWN']),
      gap_bucket: bucket, period: z.enum(['HOURS', 'DAYS', 'WEEKS']),
    }),
    output: z.strictObject({
      report_scope: shortText(300), executive_summary: shortText(700), confirmed_findings: textList(8),
      potential_gaps: textList(5), recommendations: textList(5), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, produce a structured audit report from the supplied bounded inventory projection. Never invent evidence or authoritative audit conclusions; chain integrity is server-owned. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('ledger'),
  }),

  // ── SECURE CHAT ───────────────────────────────────────────────────────────
  Object.freeze({
    id: 'E-SC-01', product: 'secure-chat', operation: 'knowledge-assistant', mode: 'AI',
    title: 'مساعد المعرفة المتخصص', permission: 'read', version: 'secure-chat-knowledge-assistant-v1',
    instructions: ['SC-SYSTEM', 'SC-KNOWLEDGE', 'SC-GOVERNANCE', 'SC-ANALYSIS'],
    knowledgeQuery: 'AI governance safety security risk management human oversight privacy Saudi PDPL SDAIA NCA',
    params: z.strictObject({
      topic: z.enum(['ai_governance', 'ai_safety', 'ai_security', 'risk_management', 'human_oversight', 'evidence_management', 'privacy', 'saudi_regulation']),
      depth: z.enum(['brief', 'standard', 'detailed']),
    }),
    output: z.strictObject({
      answer: z.string().trim().min(10).max(1200), key_points: textList(5), recommendations: textList(4),
      uncertainty: textList(3), knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, answer as a specialized governance knowledge assistant using only the retrieved verified knowledge references. State uncertainty explicitly and never claim legal compliance. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('secure-chat'),
  }),
  Object.freeze({
    id: 'E-SC-02', product: 'secure-chat', operation: 'document-analysis', mode: 'AI',
    title: 'ذكاء المستندات المحكوم', permission: 'read', version: 'secure-chat-document-analysis-v1',
    instructions: ['SC-SYSTEM', 'SC-DOCUMENT', 'SC-CONTEXT', 'SC-STRUCTURED'],
    knowledgeQuery: 'AI governance document analysis requirements risks controls evidence',
    params: z.strictObject({
      format: z.enum(['TXT', 'MARKDOWN', 'JSON', 'PDF_TEXT', 'DOCX']),
      size_bucket: bucket, section_bucket: bucket, clause_bucket: bucket,
      has_headings: z.boolean(), has_tables: z.boolean(),
    }),
    output: z.strictObject({
      summary: shortText(600), key_requirements: textList(6), risks: textList(5),
      controls: textList(5), evidence: textList(4), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, analyse the supplied synthetic document projection. The document structure is parsed deterministically and returned separately by the server; never invent document content. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('secure-chat'),
  }),
  Object.freeze({
    id: 'E-SC-03', product: 'secure-chat', operation: 'dynamic-tool-synthesis', mode: 'AI',
    title: 'استدعاء الأدوات الديناميكي المحكوم', permission: 'read', version: 'secure-chat-dynamic-tool-synthesis-v1',
    instructions: ['SC-SYSTEM', 'SC-TOOLS', 'SC-RICH'],
    knowledgeQuery: 'governed tool execution read only authorization evidence AI governance',
    params: z.strictObject({
      tool_ids: z.array(z.string().regex(/^[a-z][a-z0-9-]{2,60}$/)).max(2),
      outcome: z.enum(['ALLOWED', 'DENIED', 'FAILED', 'NONE']),
      evidence_present: z.boolean(),
      intent: z.enum(['firewall_review', 'risk_review', 'approval_review', 'evidence_review', 'workflow_review', 'knowledge_question']),
    }),
    output: z.strictObject({
      answer: shortText(900), key_findings: textList(6), limitations: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, synthesize the supplied bounded tool execution outcome into an advisory answer. Never claim results for tools that were not executed. Return the exact JSON schema fields.',
    resource: 'resource_id',
    planOperation: Object.freeze({
      operation: 'dynamic-tool-plan', version: 'secure-chat-dynamic-tool-plan-v1',
      instructions: ['SC-SYSTEM', 'SC-TOOLS'],
      knowledgeQuery: 'governed read-only tool selection authorization',
      params: z.strictObject({
        intent: z.enum(['firewall_review', 'risk_review', 'approval_review', 'evidence_review', 'workflow_review', 'knowledge_question']),
        permitted_tools: z.array(z.enum(['firewall-findings', 'risk-assessment', 'approval-state', 'ledger-evidence', 'workflow-state', 'knowledge-search', 'workspace-metadata'])).min(1).max(6),
        resource_available: z.boolean(),
      }),
      output: z.strictObject({
        tool_id: z.string().regex(/^[a-z][a-z0-9-]{2,60}$/),
        rationale: shortText(300),
      }),
      task: 'In Arabic, choose exactly one tool identifier from the permitted_tools list supplied and justify the choice briefly. You cannot execute the tool and you cannot supply arguments. Return the exact JSON schema fields.',
    }),
    surface: surfaceFor('secure-chat'),
  }),
  Object.freeze({
    id: 'E-SC-04', product: 'secure-chat', operation: 'conversation-summary', mode: 'AI',
    title: 'ذكاء المحادثة المحكوم', permission: 'read', version: 'secure-chat-conversation-summary-v1',
    instructions: ['SC-SYSTEM', 'SC-CONVERSATION', 'SC-CONTEXT', 'SC-WRITING'],
    knowledgeQuery: 'conversation continuity governed memory consent session isolation',
    params: z.strictObject({
      turn_bucket: bucket, topic: z.enum(['governance', 'privacy', 'human-review', 'controls']),
      detail: z.enum(['brief', 'standard', 'detailed']), memory_items_bucket: bucket, consent: z.boolean(),
    }),
    output: z.strictObject({
      continuity_summary: shortText(600), active_context_notes: textList(5),
      preferences: textList(3), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, summarize authorised conversation continuity from the supplied bounded projection. Stored model summaries are never authoritative records. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('secure-chat'),
  }),
  Object.freeze({
    id: 'E-SC-05', product: 'secure-chat', operation: 'report-generation', mode: 'AI',
    title: 'توليد التقارير الذكية', permission: 'read', version: 'secure-chat-report-generation-v1',
    instructions: ['SC-SYSTEM', 'SC-REPORT', 'SC-RICH', 'SC-STRUCTURED'],
    knowledgeQuery: 'governance report security findings risk assessment evidence review executive briefing',
    params: z.strictObject({
      report_type: z.enum(['governance_assessment', 'security_findings', 'risk_assessment', 'control_recommendations', 'evidence_review', 'executive_briefing', 'policy_review']),
      event_bucket: bucket, assessment_bucket: bucket, pending_approval_bucket: bucket,
      chain_state: z.enum(['VERIFIED', 'UNVERIFIED', 'UNKNOWN']),
    }),
    output: z.strictObject({
      title: shortText(160), executive_summary: shortText(700),
      sections: z.array(z.strictObject({ heading: shortText(120), body: z.string().trim().min(10).max(800) })).min(1).max(5),
      recommendations: textList(5), references: textList(6), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, produce a structured report with named sections from the supplied bounded governance metrics. Do not invent metrics; the server returns authoritative counts separately. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('secure-chat'),
  }),
  Object.freeze({
    id: 'E-SC-06', product: 'secure-chat', operation: 'agentic-synthesis', mode: 'AI',
    title: 'سير العمل الوكيلي المحكوم', permission: 'read', version: 'secure-chat-agentic-synthesis-v1',
    instructions: ['SC-SYSTEM', 'SC-AGENTIC', 'SC-TECHNICAL'],
    knowledgeQuery: 'agentic workflow bounded plan evidence governance synthesis',
    params: z.strictObject({
      template: z.enum(['incident_triage', 'risk_review', 'governance_brief', 'missing_evidence', 'policy_analysis']),
      step_bucket: bucket,
      tool_ids: z.array(z.string().regex(/^[a-z][a-z0-9-]{2,60}$/)).max(3),
      outcome: z.enum(['ALLOWED', 'DENIED', 'FAILED', 'NONE']),
    }),
    output: z.strictObject({
      summary: shortText(800), findings: textList(6), evidence_refs: textList(5), limitations: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, synthesize a bounded multi-step analytical workflow outcome from the supplied projection. Never claim autonomous write actions. Return the exact JSON schema fields.',
    resource: 'resource_id',
    planOperation: Object.freeze({
      operation: 'agentic-plan', version: 'secure-chat-agentic-plan-v1',
      instructions: ['SC-SYSTEM', 'SC-AGENTIC'],
      knowledgeQuery: 'bounded analytical workflow plan steps evidence',
      params: z.strictObject({
        template: z.enum(['incident_triage', 'risk_review', 'governance_brief', 'missing_evidence', 'policy_analysis']),
        available_tools: z.array(z.enum(['firewall-findings', 'risk-assessment', 'approval-state', 'ledger-evidence', 'workflow-state', 'knowledge-search', 'workspace-metadata'])).min(1).max(6),
      }),
      output: z.strictObject({
        steps: z.array(z.strictObject({
          step: shortText(120),
          tool_id: z.string().regex(/^[a-z][a-z0-9-]{2,60}$/),
        })).min(1).max(2),
        rationale: shortText(300),
      }),
      task: 'In Arabic, propose a bounded plan of at most two steps choosing only tool identifiers from available_tools. Never propose write actions or arguments. Return the exact JSON schema fields.',
    }),
    surface: surfaceFor('secure-chat'),
  }),
  Object.freeze({
    id: 'E-SC-07', product: 'secure-chat', operation: 'cross-product-assistant', mode: 'AI',
    title: 'المساعد الحوكمي العابر للمنتجات', permission: 'read', version: 'secure-chat-cross-product-assistant-v1',
    instructions: ['SC-SYSTEM', 'SC-CROSS-PRODUCT', 'SC-GOVERNANCE'],
    knowledgeQuery: 'cross product governance firewall risk human gate ledger kernel collaboration',
    params: z.strictObject({
      products_enabled: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'])).max(6),
      finding_bucket: bucket, highest_risk_level: levelNullable,
      pending_approval_bucket: bucket,
      workflow_state_class: z.enum(['NONE', 'ACTIVE', 'WAITING', 'TERMINAL']),
      event_bucket: bucket,
    }),
    output: z.strictObject({
      cross_product_summary: shortText(700), findings: textList(6), recommendations: textList(5),
      limitations: textList(3), knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, interpret the supplied authorised cross-product governance projection. Respect product permissions and tenant boundaries; never assume access to a product that is not listed in products_enabled. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('secure-chat'),
  }),

  // ── AIGAS KERNEL ──────────────────────────────────────────────────────────
  Object.freeze({
    id: 'E-KR-01', product: 'kernel', operation: 'workflow-intelligence', mode: 'AI',
    title: 'ذكاء مسار العمل', permission: 'read', version: 'kernel-workflow-intelligence-v1',
    instructions: ['KN-SYSTEM', 'KN-WORKFLOW', 'KN-WORKFLOW-INTEL'],
    knowledgeQuery: 'workflow governance orchestration state steps dependencies NIST AI RMF ISO 42001',
    params: z.strictObject({
      workflow_state: z.string().trim().min(2).max(60), workflow_kind: z.string().trim().min(2).max(60).nullable(),
      step_bucket: bucket, pending_step_bucket: bucket, blocker_count: z.number().int().min(0).max(20),
      product_origins: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'inference'])).max(7),
      evidence_availability: z.enum(['AVAILABLE', 'PARTIAL', 'NONE']),
    }),
    output: z.strictObject({
      state_interpretation: shortText(400), completed_summary: shortText(500), pending_summary: shortText(500),
      blockers: textList(4), dependencies: textList(4), advisory_notes: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, interpret the supplied deterministic workflow context. Never invent states, steps or evidence. Return the exact JSON schema fields.',
    resource: 'workflow_id',
    surface: surfaceFor('kernel'),
  }),
  Object.freeze({
    id: 'E-KR-02', product: 'kernel', operation: 'cross-product-investigation', mode: 'AI',
    title: 'التحقيق العابر للمنتجات', permission: 'read', version: 'kernel-cross-product-investigation-v1',
    instructions: ['KN-SYSTEM', 'KN-CROSS-PRODUCT', 'KN-WORKFLOW'],
    knowledgeQuery: 'cross product investigation workflow relationships firewall risk approval ledger',
    params: z.strictObject({
      workflow_state: z.string().trim().min(2).max(60),
      product_origins: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel', 'inference'])).max(7),
      firewall_action: action.nullable(), highest_risk_level: levelNullable,
      approval_state_class: z.enum(['NONE', 'PENDING', 'APPROVED', 'REJECTED']),
      ledger_event_bucket: bucket,
    }),
    output: z.strictObject({
      relationships: textList(5), confirmed_relationships: textList(5),
      missing_context: textList(4), recommendations: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, interpret verified cross-product relationships for the supplied workflow context. Never invent relationships that are not supplied. Return the exact JSON schema fields.',
    resource: 'workflow_id',
    surface: surfaceFor('kernel'),
  }),
  Object.freeze({
    id: 'E-KR-03', product: 'kernel', operation: 'governance-copilot', mode: 'AI',
    title: 'مساعد الحوكمة الموحد', permission: 'read', version: 'kernel-governance-copilot-v1',
    instructions: ['KN-SYSTEM', 'KN-GOVERNANCE-SUMMARY', 'KN-COPILOT'],
    knowledgeQuery: 'governance copilot workflow approval evidence objectives NIST AI RMF OECD',
    params: z.strictObject({
      workflow_state: z.string().trim().min(2).max(60),
      role: z.enum(['OWNER', 'ADMIN', 'ANALYST', 'REVIEWER', 'TRIAL_WORKSPACE']),
      products_available: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'])).max(6),
      pending_approval_bucket: bucket,
      governance_objective: z.enum(['review_approval', 'close_incident', 'evidence_gap', 'general']),
    }),
    output: z.strictObject({
      situation_summary: shortText(600), pending_actions: textList(5), governance_considerations: textList(5),
      next_step: shortText(300), limitations: textList(3),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, act as a workflow-oriented governance copilot for the supplied context. Never approve, execute or change state. Return the exact JSON schema fields.',
    resource: 'workflow_id',
    surface: surfaceFor('kernel'),
  }),
  Object.freeze({
    id: 'E-KR-04', product: 'kernel', operation: 'workflow-recommendations', mode: 'AI',
    title: 'توصيات مسار العمل', permission: 'read', version: 'kernel-workflow-recommendations-v1',
    instructions: ['KN-SYSTEM', 'KN-ORCHESTRATION', 'KN-RECOMMENDATIONS'],
    knowledgeQuery: 'workflow next step recommendation prerequisites evidence governance',
    params: z.strictObject({
      workflow_state: z.string().trim().min(2).max(60),
      pending_approval_bucket: bucket, blocker_count: z.number().int().min(0).max(20),
      firewall_action: action.nullable(), highest_risk_level: levelNullable,
    }),
    output: z.strictObject({
      recommendations: z.array(z.strictObject({
        step: shortText(200), rationale: shortText(400),
        product: z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel']),
        required_permission: z.enum(['read', 'write', 'decide']),
        evidence: textList(3), prerequisites: textList(3), expected_result: shortText(300),
        operation_id: z.string().regex(/^[a-z][a-z0-9-]{1,80}$/).nullable(),
      })).min(1).max(5),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, propose structured next-step recommendations from the supplied workflow context. Only use operation identifiers from the allowed_operations context policy, otherwise null. Never execute actions automatically. Return the exact JSON schema fields.',
    resource: 'workflow_id',
    surface: surfaceFor('kernel'),
  }),
  Object.freeze({
    id: 'E-KR-05', product: 'kernel', operation: 'shared-operational-intelligence', mode: 'AI',
    title: 'الذكاء التشغيلي المشترك', permission: 'read', version: 'kernel-shared-operational-intelligence-v1',
    instructions: ['KN-SYSTEM', 'KN-SHARED', 'KN-CONTEXT-TRANSFER'],
    knowledgeQuery: 'shared operational intelligence blockers dependencies governance context',
    params: z.strictObject({
      products_used: z.array(z.enum(['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'])).max(6),
      open_blocker_bucket: bucket,
      governance_dependencies: z.array(z.enum(['firewall_review', 'risk_assessment', 'approval_pending', 'evidence_chain'])).max(4),
    }),
    output: z.strictObject({
      shared_context_summary: shortText(700), blockers: textList(5),
      dependencies: textList(5), recommendations: textList(4),
      knowledge_references: knowledgeRefs,
    }),
    task: 'In Arabic, summarize shared operational intelligence from the supplied authorised projection without duplicating Secure Chat general assistance. Never invent blockers. Return the exact JSON schema fields.',
    resource: null,
    surface: surfaceFor('kernel'),
  }),
]);

export const CAPABILITY_BY_ID = Object.freeze(Object.fromEntries(CAPABILITIES.map(c => [c.id, c])));

// Every AI operation (primary + optional plan operation) flattened for the
// prompt registry, scenario registry and operation contract layers.
export const CAPABILITY_OPERATIONS = Object.freeze(CAPABILITIES.flatMap(c => {
  const ops = [];
  if (c.mode === 'AI') {
    ops.push(Object.freeze({
      capabilityId: c.id, product: c.product, operation: c.operation, version: c.version,
      instructions: c.instructions, params: c.params, output: c.output, task: c.task,
      knowledgeQuery: c.knowledgeQuery, surface: c.surface, role: 'PRIMARY',
    }));
    if (c.planOperation) {
      ops.push(Object.freeze({
        capabilityId: c.id, product: c.product, operation: c.planOperation.operation,
        version: c.planOperation.version, instructions: c.planOperation.instructions,
        params: c.planOperation.params, output: c.planOperation.output, task: c.planOperation.task,
        knowledgeQuery: c.planOperation.knowledgeQuery, surface: c.surface, role: 'PLAN',
      }));
    }
  }
  return ops;
}));

export const CAPABILITY_OPERATION_BY_KEY = Object.freeze(Object.fromEntries(
  CAPABILITY_OPERATIONS.map(op => [`${op.product}/${op.operation}`, op]),
));

export function capabilityScenarioId(capability) {
  return `cap-${capability.id.toLowerCase()}-v1`;
}

export function capabilityScenarioIdForOperation(product, operation) {
  const op = CAPABILITY_OPERATION_BY_KEY[`${product}/${operation}`];
  return op ? `cap-${op.capabilityId.toLowerCase()}-${op.role === 'PLAN' ? 'plan-' : ''}v1` : null;
}

export function capabilityCatalog() {
  return Object.freeze(CAPABILITIES.map(c => Object.freeze({
    id: c.id, product: c.product, operation: c.operation, mode: c.mode, title: c.title,
    resource: c.resource ?? null,
  })));
}
