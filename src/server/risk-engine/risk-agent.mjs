import { KernelError } from '../kernel/core.mjs';
import { METHOD, METHODOLOGY_VERSIONS, RESIDUAL_DOCUMENTATION, classifications, acceptancePolicy, assessmentStatus, treatmentNeedsReview, evaluate } from './core.mjs';

export const EVIDENCE_INDEX_VERSION = 'risk-evidence-index-v1';
export const EVIDENCE_LIMITS = Object.freeze({ max_entries: 50, max_matches: 20, max_query: 80 });

// The caller supplies an authenticated tenant-scoped transaction. The agent
// cannot choose a tenant, change a record, or invoke an acceptance operation.
export async function readRiskSnapshot(db, tenantId, assetId, expectedVersion) {
  const asset = (await db.query('SELECT id,version,lifecycle_status FROM public.aigas_re_assets WHERE tenant_id=$1 AND id=$2 FOR SHARE', [tenantId, assetId])).rows[0];
  if (!asset) throw new KernelError(404, 'NOT_FOUND', 'الأصل غير موجود ضمن مؤسستك.');
  if (asset.version !== expectedVersion) throw new KernelError(409, 'STALE_ASSET', 'تغير الأصل؛ حدّث تفاصيله قبل طلب المسودة.');
  const assessment = (await db.query('SELECT id,asset_version,likelihood,impact,risk_level,method_version,evidence_references FROM public.aigas_re_assessments WHERE tenant_id=$1 AND asset_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1', [tenantId, assetId])).rows[0] ?? null;
  const treatment = (await db.query('SELECT id,version,asset_version,assessment_id,status,owner,residual_level,review_on FROM public.aigas_re_treatment_revisions WHERE tenant_id=$1 AND asset_id=$2 ORDER BY version DESC LIMIT 1', [tenantId, assetId])).rows[0] ?? null;
  return { asset, assessment, treatment };
}

// Only tenant-owned, explicitly authorized metadata enters the search index.
// Free text, customer data, file paths and evidence bodies are dropped before
// the agent or a provider can see them.
export function authorizedEvidenceIndex(entries = [], tenantId = null) {
  if (!Array.isArray(entries) || typeof tenantId !== 'string') return [];
  return entries
    .filter(entry => entry && entry.authorized === true && entry.tenant_id === tenantId && classifications.includes(entry.classification))
    .slice(0, EVIDENCE_LIMITS.max_entries)
    .map(entry => ({
      id: String(entry.id).slice(0, 120),
      kind: String(entry.kind ?? 'document').slice(0, 40),
      classification: entry.classification,
      version: Number.isSafeInteger(entry.version) && entry.version > 0 ? entry.version : 1,
    }));
}

export function searchEvidence(query, index = []) {
  const normalized = typeof query === 'string' ? query.trim().slice(0, EVIDENCE_LIMITS.max_query).toLowerCase() : '';
  if (!normalized) return { query: '', matches: [], total: index.length, truncated: false };
  const matches = index
    .filter(item => item.id.toLowerCase().includes(normalized) || item.kind.toLowerCase().includes(normalized) || item.classification.toLowerCase() === normalized)
    .slice(0, EVIDENCE_LIMITS.max_matches);
  return { query: normalized, matches, total: index.length, truncated: index.length > EVIDENCE_LIMITS.max_entries };
}

// Fixed server-owned order and arguments: model output never controls tool
// execution. No free-text evidence or customer data is sent to the provider.
// `search_evidence` is deterministic metadata search over an authorized,
// tenant-scoped index; it cannot fetch a document or change the equation.
export function runRiskTools(snapshot = null, { tenantId = null, evidence = [], evidenceQuery = 'evidence', methodology = METHOD } = {}) {
  const { asset = null, assessment = null, treatment = null } = snapshot ?? {};
  const current = asset && assessmentStatus(asset, assessment) === 'ASSESSED';
  const draft = current && assessment.method_version === methodology.id ? evaluate(assessment.likelihood, assessment.impact, { methodology }) : null;
  if (draft && draft.risk_level !== assessment.risk_level) throw new KernelError(409, 'ASSESSMENT_INCONSISTENT', 'تعذر إعادة إنتاج تصنيف التقييم المحفوظ.');
  const index = authorizedEvidenceIndex(evidence, tenantId);
  const found = searchEvidence(evidenceQuery, index);
  const steps = [
    { tool:'read_asset', source:asset ? { type:'asset', id:asset.id, version:asset.version } : { type:'unsaved_synthetic_input' }, result:asset ? { lifecycle_status:asset.lifecycle_status } : { status:'UNSAVED' } },
    { tool:'read_policy', source:{ type:'product_policy', version:acceptancePolicy.version }, result:{ methodology:methodology.id, methodology_state:methodology.state, methodology_operational:methodology.operational === true, acceptance:'HUMAN_ONLY' } },
    { tool:'read_evidence', source:assessment ? { type:'assessment', id:assessment.id, asset_version:assessment.asset_version } : { type:'assessment', status:'NOT_AVAILABLE' }, result:{ references_present:Boolean(assessment?.evidence_references), references_verified:false } },
    { tool:'search_evidence', source:{ type:'authorized_evidence_index', version:EVIDENCE_INDEX_VERSION, scope:'TENANT_AUTHORIZED_ONLY' }, result:{ authorized_entries:index.length, matches:found.matches.length, matched_refs:found.matches.map(item => item.id), total:found.total, truncated:found.truncated, content_returned:false } },
    { tool:'assess', source:assessment ? { type:'assessment', id:assessment.id, method_version:assessment.method_version } : { type:'assessment', status:'NOT_AVAILABLE' }, result:{ status:asset ? assessmentStatus(asset, assessment) : 'NOT_ASSESSED', draft_level:draft?.risk_level ?? null, draft_score:draft?.score ?? null, approved_score:null, method_state:methodology.state, controls_adjustment:'NONE' } },
    { tool:'propose_treatment', source:treatment ? { type:'treatment', id:treatment.id, version:treatment.version } : { type:'treatment', status:'NOT_AVAILABLE' }, result:{ status:treatment?.status ?? 'NOT_PLANNED', owner_recorded:Boolean(treatment?.owner), review_on:treatment?.review_on ?? null, residual_level:current && !treatmentNeedsReview(asset, assessment, treatment) ? treatment?.residual_level ?? null : null, review_required:asset ? treatmentNeedsReview(asset, assessment, treatment) : false, residual_documentation:RESIDUAL_DOCUMENTATION.version, controls_adjustment:'NONE', proposal_only:true } },
  ];
  const advisory = Object.freeze({
    schema: 'risk-agent-advisory-v1',
    version: 'risk-agent-advisory-v1',
    advisory_only: true,
    acceptance_authority: false,
    persisted: false,
    methodology: { id:methodology.id, state:methodology.state, operational:methodology.operational === true, calibration:methodology.calibration, versions:Object.keys(METHODOLOGY_VERSIONS) },
    equation: { likelihood:methodology.axes.likelihood, impact:methodology.axes.impact, bands:methodology.bands, controls_adjustment:'NONE', human_acceptance_required:true },
    evidence: { index_version:EVIDENCE_INDEX_VERSION, authorized_entries:index.length, matches:found.matches.length, content_returned:false },
    tools: steps.map(step => step.tool),
  });
  return { steps, advisory_only:true, acceptance_authority:false, persisted:false, json_advisory:advisory };
}
