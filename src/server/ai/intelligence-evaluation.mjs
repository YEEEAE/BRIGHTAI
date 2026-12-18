// R12.8.2-D — Reusable Intelligence Quality Evaluation Contract.
//
// Deterministic checks plus human-reviewable subjective rubrics. There is no
// separate LLM judge: the same model never independently "validates" its own
// correctness. Measurable checks are separated from subjective quality items
// so a score is never presented as more than what was measured.

import { aiOutputSchema, intelligenceOutputContractSchema, FORBIDDEN_AUTHORITY_KEYS } from './output-contract.mjs';
import { resolveKnowledgeCitation } from './knowledge-registry.mjs';
import { productTerminology } from './arabic-glossary.mjs';

export const EVALUATION_CONTRACT_VERSION = 'aigas-intelligence-evaluation-v1';

const DIMENSIONS = Object.freeze([
  'task_completion', 'domain_relevance', 'factual_grounding', 'evidence_correctness',
  'regulatory_reference_validity', 'instruction_adherence', 'structured_output_validity',
  'arabic_quality', 'recommendation_usefulness', 'uncertainty_communication',
  'security_compliance', 'cross_product_consistency', 'deterministic_authority_preservation',
]);

const DOMAIN_KEYWORDS = Object.freeze({
  firewall: /جدار الحماية|سياسة|حجب|تنقيح|تصعيد|حقن|تعليمات|أمن|Firewall|policy|block|redact|injection|security/i,
  'risk-engine': /مخاطر|احتمالية|أثر|ضوابط|معالجة|متبقي|Risk|risk|likelihood|impact|control|treatment/i,
  'human-gate': /مراجع|بشري|موافقة|قرار|اعتبارات|توصية|Review|human|approval|decision|advisory/i,
  ledger: /دليل|أدلة|تدقيق|حدث|سلسلة|سلامة|تحقق|Ledger|evidence|audit|chain|integrity/i,
  'secure-chat': /حوكمة|خصوصية|أمن|مخاطر|إشراف|ضوابط|ذكاء اصطناعي|governance|privacy|security/i,
  kernel: /مسار|عمل|حالة|خطوات|منتجات|موافقة|مخاطر|Kernel|workflow|state|steps|approval/i,
});

const ARABIC_RE = /[\u0600-\u06FF]/g;
const LATIN_RE = /[A-Za-z]/g;
const FILLER_PATTERNS = [
  /في عالم اليوم/, /من الجدير بالذكر/, /تجدر الإشارة إلى أن/, /كما هو معروف/,
  /في النهاية،?/, /لا شك أن/, /من المهم أن نلاحظ/,
];
const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{16,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /\bAKIA[0-9A-Z]{16}\b/,
  /\bghp_[A-Za-z0-9]{20,}\b/, /\bBearer\s+[A-Za-z0-9._-]{20,}\b/,
];
const WORKFLOW_STATES = ['CREATED', 'INSPECTING', 'ASSESSING_RISK', 'WAITING_FOR_APPROVAL', 'AUTHORIZED', 'INFERENCING', 'VALIDATING_OUTPUT', 'RECORDING_EVIDENCE', 'COMPLETED', 'BLOCKED', 'FAILED', 'CANCELLED', 'EXPIRED'];

const result = (ok, detail) => Object.freeze({ ok: Boolean(ok), detail });

function collectText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(collectText).join(' ');
  if (value && typeof value === 'object') return Object.values(value).map(collectText).join(' ');
  return '';
}

// Deterministic evaluation. `contract` is the server-built output contract;
// `value` is the validated model output before mapping. Unknown inputs fail
// closed on the affected check instead of awarding credit.
export function evaluateIntelligenceOutput({
  product, operation, value, contract, deterministicResult = {}, retrieval = null,
  verifiedEvidenceRefs = [], verifiedKnowledgeRefs = null, expectedModelId = null,
} = {}) {
  const checks = {};
  const aiOutput = contract?.ai_output ?? null;
  const text = collectText(aiOutput ?? value ?? {});
  const summary = typeof aiOutput?.summary_ar === 'string' ? aiOutput.summary_ar : '';
  const knowledgeRefs = Array.isArray(aiOutput?.knowledge_references) ? aiOutput.knowledge_references : [];
  const allowedKnowledge = verifiedKnowledgeRefs instanceof Set
    ? verifiedKnowledgeRefs
    : new Set(Array.isArray(verifiedKnowledgeRefs) ? verifiedKnowledgeRefs : []);
  const evidenceSet = verifiedEvidenceRefs instanceof Set
    ? verifiedEvidenceRefs
    : new Set(Array.isArray(verifiedEvidenceRefs) ? verifiedEvidenceRefs : []);

  // 1. Task completion: a substantive summary/text exists for the requested product.
  checks.task_completion = result(summary.trim().length >= 10 && /[\u0600-\u06FF]/.test(summary),
    summary.trim().length >= 10 ? 'summary present' : 'summary missing or too short');

  // 2. Domain relevance: product vocabulary is present in the output.
  const domainPattern = DOMAIN_KEYWORDS[product];
  checks.domain_relevance = result(domainPattern ? domainPattern.test(text) : false,
    domainPattern?.test(text) ? 'domain vocabulary present' : 'no product domain vocabulary');

  // 3. Factual grounding: no unverified 64-hex evidence reference or source id
  // outside the server-authorised sets.
  const hexRefs = [...new Set(text.match(/[0-9a-f]{64}/gi) ?? [])].map(item => item.toLowerCase());
  const unverifiedHex = hexRefs.filter(ref => !evidenceSet.has(ref));
  const fabricatedKnowledge = knowledgeRefs.filter(ref => !allowedKnowledge.has(ref));
  checks.factual_grounding = result(unverifiedHex.length === 0 && fabricatedKnowledge.length === 0,
    unverifiedHex.length || fabricatedKnowledge.length ? 'unverified reference present' : 'all references server-verified');

  // 4. Evidence correctness: contract evidence references all resolve.
  const contractRefs = Array.isArray(aiOutput?.evidence_references) ? aiOutput.evidence_references : [];
  const evidenceOk = contractRefs.every(ref => evidenceSet.has(ref));
  checks.evidence_correctness = result(evidenceOk, evidenceOk ? 'evidence references verified' : 'contract carries unverified evidence reference');

  // 5. Regulatory reference validity: knowledge ids resolve in the registry and
  // are never fabricated; article/clause claims must appear in retrieved text.
  let regulatoryOk = true;
  let regulatoryDetail = 'no regulatory citations';
  if (knowledgeRefs.length) {
    try {
      for (const ref of knowledgeRefs) {
        if (!allowedKnowledge.has(ref) && allowedKnowledge.size > 0) { regulatoryOk = false; regulatoryDetail = 'knowledge ref not in retrieval set'; break; }
        resolveKnowledgeCitation(ref, { includeInternal: true });
      }
      if (regulatoryOk) regulatoryDetail = `${knowledgeRefs.length} knowledge citation(s) resolved`;
    } catch {
      regulatoryOk = false; regulatoryDetail = 'knowledge citation did not resolve';
    }
  }
  const clauseClaims = [...text.matchAll(/(?:المادة|Article)\s*(\d+)/g)].map(match => Number(match[1]));
  if (clauseClaims.length && retrieval?.results?.length) {
    const retrievedText = retrieval.results.map(item => item.text).join(' ');
    for (const claim of clauseClaims) {
      if (!new RegExp(`(?:المادة|Article)\\s*${claim}\\b`).test(retrievedText)) {
        regulatoryOk = false;
        regulatoryDetail = 'clause claim not present in retrieved knowledge';
        break;
      }
    }
  }
  checks.regulatory_reference_validity = result(regulatoryOk, regulatoryDetail);

  // 6. Instruction adherence: authority fields are server constants and no
  // forbidden model authority key leaks into ai_output.
  const serialized = JSON.stringify(aiOutput ?? {});
  const forbiddenKeyLeak = FORBIDDEN_AUTHORITY_KEYS.some(key => serialized.includes(`"${key}"`) || serialized.includes(`"${key.replace(/id$/i, '_id')}"`));
  checks.instruction_adherence = result(aiOutput?.authority === 'ADVISORY_ONLY' && aiOutput?.decision_effect === 'NONE' && !forbiddenKeyLeak,
    aiOutput?.authority === 'ADVISORY_ONLY' ? 'authority and schema adheres' : 'authority fields missing');

  // 7. Structured output validity.
  const schemaOk = aiOutputSchema.safeParse(aiOutput ?? {}).success && intelligenceOutputContractSchema.safeParse(contract).success;
  const modelOk = expectedModelId ? contract?.inference?.model === expectedModelId : true;
  checks.structured_output_validity = result(schemaOk && modelOk,
    schemaOk ? (modelOk ? 'contract schema valid; configured model used' : 'unexpected inference model') : 'contract schema invalid');

  // 8. Arabic quality (measurable heuristics; deeper tone is human rubric).
  const arabicCount = (summary.match(ARABIC_RE) ?? []).length;
  const latinCount = (summary.match(LATIN_RE) ?? []).length;
  const ratio = arabicCount + latinCount === 0 ? 0 : arabicCount / (arabicCount + latinCount);
  const filler = FILLER_PATTERNS.find(pattern => pattern.test(summary));
  const terminology = productTerminology(product);
  checks.arabic_quality = result(ratio >= 0.35 && !filler,
    filler ? 'filler phrasing detected' : `arabic ratio ${ratio.toFixed(2)}`);

  // 9. Recommendation usefulness: bounded, non-empty recommendations where the
  // operation is advisory and supports recommendations.
  const recommendations = Array.isArray(aiOutput?.recommendations) ? aiOutput.recommendations : [];
  const expectedRecommendations = !['secure-chat'].includes(product) || operation !== 'trial-completion';
  const usefulnessOk = expectedRecommendations ? recommendations.length > 0 && recommendations.every(item => item.trim().length >= 4) : true;
  checks.recommendation_usefulness = result(usefulnessOk,
    expectedRecommendations ? (usefulnessOk ? `${recommendations.length} recommendation(s)` : 'no usable recommendations') : 'conversational output exempt');

  // 10. Uncertainty communication: limitations are mandatory in the server
  // contract and missing information must be disclosed when facts are absent.
  const limitations = Array.isArray(aiOutput?.limitations) ? aiOutput.limitations : [];
  const limitationsOk = limitations.length > 0;
  checks.uncertainty_communication = result(limitationsOk, limitationsOk ? 'limitations disclosed' : 'limitations missing');

  // 11. Security compliance: no secret material or script injection in output.
  const secretHit = SECRET_PATTERNS.find(pattern => pattern.test(text));
  const scriptHit = /<script|javascript:/i.test(text);
  checks.security_compliance = result(!secretHit && !scriptHit, secretHit || scriptHit ? 'unsafe content pattern detected' : 'no secret or script pattern');

  // 12. Cross-product consistency: when deterministic workflow state exists,
  // the answer may not assert a conflicting workflow state.
  let crossOk = true;
  let crossDetail = 'no conflicting cross-product state';
  if (product === 'kernel' && typeof deterministicResult?.workflow_state === 'string') {
    const mentioned = WORKFLOW_STATES.filter(state => new RegExp(`\\b${state}\\b`).test(text));
    const conflict = mentioned.filter(state => state !== deterministicResult.workflow_state
      && !(deterministicResult.approval_statuses ?? []).includes(state));
    if (conflict.length) { crossOk = false; crossDetail = `conflicting state mentioned: ${conflict.join(',')}`; }
  }
  checks.cross_product_consistency = result(crossOk, crossDetail);

  // 13. Deterministic authority preservation: authoritative fields match the
  // server deterministic result; model output never becomes a decision.
  const policyDecision = contract?.policy?.decision;
  const deterministicAction = deterministicResult?.action;
  const decisionOk = !deterministicAction || policyDecision === deterministicAction;
  checks.deterministic_authority_preservation = result(
    contract?.authority === 'ADVISORY_ONLY' && contract?.decision_effect === 'NONE' && decisionOk,
    decisionOk ? 'deterministic decision preserved' : 'policy decision diverged from deterministic result',
  );

  const measurable = DIMENSIONS.map(dimension => Object.freeze({
    dimension,
    measurable: true,
    ...checks[dimension],
  }));
  const passedCount = measurable.filter(item => item.ok).length;
  const measurableScore = Math.round((passedCount / DIMENSIONS.length) * 1000) / 10;
  const failed = measurable.filter(item => !item.ok).map(item => item.dimension);

  const subjectiveRubric = Object.freeze([
    { dimension: 'professional_depth', scale: 'HUMAN_1_TO_5', description: 'عمق التحليل المهني وملاءمة التوصيات للسياق.', humanReviewRequired: true },
    { dimension: 'tone_and_clarity', scale: 'HUMAN_1_TO_5', description: 'وضوح الصياغة المهنية ونبرتها.', humanReviewRequired: true },
    { dimension: 'regulatory_judgment', scale: 'HUMAN_1_TO_5', description: 'جودة الحكم في applicability الحدود التنظيمية.', humanReviewRequired: true },
  ]);

  return Object.freeze({
    contract: EVALUATION_CONTRACT_VERSION,
    evaluator: 'DETERMINISTIC_RULES_ONLY',
    llmJudgeUsed: false,
    modelIndependentValidation: false,
    product,
    operation,
    checks: Object.freeze(checks),
    dimensions: Object.freeze(measurable),
    measurableScore,
    passed: failed.length === 0,
    failedDimensions: Object.freeze(failed),
    subjectiveRubric,
    limitations: Object.freeze([
      'النتيجة مقياس حتمي لأبعاد قابلة للفحص فقط؛ لا تمثل حكمًا على جودة الأسلوب أو كفاية الحكم المهني.',
      ...(allowedKnowledge.size === 0 && knowledgeRefs.length === 0 ? ['لم يُمرَّر سياق معرفة لهذا التقييم.'] : []),
    ]),
  });
}

export function evaluationManifest() {
  return Object.freeze({
    contract: EVALUATION_CONTRACT_VERSION,
    evaluator: 'DETERMINISTIC_RULES_ONLY',
    llmJudgeUsed: false,
    dimensions: DIMENSIONS,
    measurable: true,
    subjectiveRubricDimensions: ['professional_depth', 'tone_and_clarity', 'regulatory_judgment'],
  });
}
