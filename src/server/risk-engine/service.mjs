import { lockIdempotentCreate } from '../api/idempotency.mjs';
import { ledgerDependency, recordProductEvent } from '../ledger/writer.mjs';
import { lockHumanGate } from '../human-gate/integration.mjs';
import { riskReviewOperation } from '../human-gate/core.mjs';
import { requestAssessmentReview } from './review.mjs';
import { requireProductAccess } from '../kernel/access.mjs';
import { randomUUID } from 'node:crypto';
import { transaction } from '../kernel/db.mjs';
import { audit as kernelAudit, tenantGuard } from '../kernel/service.mjs';
import { KernelError, requireRole } from '../kernel/core.mjs';
import { HTTP_CONTRACT_VERSION } from '../kernel/contracts.mjs';
import { exact,uuid,assetFields,assetInput,assessmentInput,version,classifications,treatmentFields,treatmentInput,treatmentStatuses,text,METHOD,METHODOLOGY_VERSIONS,RESIDUAL_DOCUMENTATION,DATA_CLASS_RULES,REVIEW_RULES,acceptanceScope,assessmentStatus,treatmentNeedsReview,acceptanceDecision,acceptancePolicy,ACCEPTANCE_POLICY_VERSION,recordState,reviewDue,acceptanceIsCurrent,acceptanceEvidence,methodologyRollbackImpact } from './core.mjs';

const redactedExportFields = Object.freeze(['created_by','evaluator_id','changed_by','actor_role','asset_snapshot','evidence_references','previous_assessment_id','tenant_id','data_context']);
function exportAssessment(a) {
 if(!a)return null;
 return {id:a.id,asset_version:a.asset_version,likelihood:a.likelihood,impact:a.impact,score:a.likelihood*a.impact,risk_level:a.risk_level,method_name:a.method_name,method_version:a.method_version,requires_human_review:a.risk_level==='HIGH',likelihood_reason:a.likelihood_reason,impact_reason:a.impact_reason,controls_reason:a.controls_reason,suggested_control:a.suggested_control,explanation:a.explanation,created_at:a.created_at};
}
function exportTreatment(t) {
 if(!t)return null;
 return {id:t.id,version:t.version,asset_version:t.asset_version,assessment_id:t.assessment_id,owner:t.owner,status:t.status,control_description:t.control_description,residual_risk_description:t.residual_risk_description,residual_likelihood:t.residual_likelihood??null,residual_impact:t.residual_impact??null,residual_score:t.residual_score??null,residual_level:t.residual_level??null,review_on:t.review_on,rationale:t.rationale,acceptance_policy_version:t.acceptance_policy_version??null,created_at:t.created_at};
}
function exportAsset(a) {
 return {id:a.id,name:a.name,owner:a.owner,purpose:a.purpose,data_classification:a.data_classification,data_context_present:Boolean(a.data_context),lifecycle_status:a.lifecycle_status,version:a.version,provider_reference:a.provider_reference,model_reference:a.model_reference,model_version:a.model_version,organization_reported_approval:a.approval_status?{value:a.approval_status,verified_by_system:false}:null,created_at:a.created_at,updated_at:a.updated_at};
}
function acceptanceDeniedMessage(reasons) {
 const labels={ASSET_RETIRED:'الأصل مؤرشف',ASSESSMENT_STALE:'التقييم ليس للنسخة الحالية',METHODOLOGY_REVIEW_REQUIRED:'المنهج المحفوظ ليس النسخة النشطة',ROLE_NOT_PERMITTED:'الدور لا يسمح بالقبول',REVIEW_DATE_REQUIRED:'موعد المراجعة مطلوب',RESIDUAL_ASSESSMENT_REQUIRED:'تقييم الخطر المتبقي مطلوب',RATIONALE_REQUIRED:'التعليل المسجل غير كافٍ',OWNER_REQUIRED:'قبول الخطر المرتفع يتطلب OWNER',SELF_ACCEPTANCE_DENIED:'القبول يتطلب مالكًا مستقلًا عن المقيّم'};
 return `قبول الخطر غير مسموح: ${reasons.map(reason=>labels[reason]||reason).join('؛ ')}.`;
}

export function createRiskEngineService(transact=transaction, { methodology = METHOD } = {}) {
 return async(identity,requested,operation,body={},params=new URLSearchParams(),id,key=null)=>{
  if(!['list','create','update','assess','history','revisions','treatments','save-treatment','archive','actions','export'].includes(operation))throw new KernelError(404,'NOT_FOUND','المسار غير موجود.');
  const mutating=['create','update','assess','save-treatment','archive'].includes(operation);
  const allowed=operation==='create'?assetFields:operation==='update'?[...assetFields,'asset_version']:operation==='assess'?['asset_version','likelihood','impact','likelihood_reason','impact_reason','controls_reason','evidence_references']:operation==='save-treatment'?treatmentFields:operation==='archive'?['asset_version','reason']:[];
  exact(body,mutating?[...allowed,'synthetic_data_confirmed']:allowed);
  if(mutating&&body.synthetic_data_confirmed!==true)throw new KernelError(400,'SYNTHETIC_DATA_REQUIRED','أكد استخدام أوصاف اصطناعية وغير حساسة؛ بيانات العملاء الحقيقية غير متاحة في هذا المسار.');
  if(['update','assess','history','revisions','treatments','save-treatment','archive'].includes(operation)&&!uuid(id))throw new KernelError(400,'INVALID_ID','معرّف الحالة غير صالح.');
  const page=Number(params.get('page')||1);
  if(!Number.isInteger(page)||page<1||page>10000)throw new KernelError(400,'INVALID_PAGE','رقم الصفحة غير صالح.');
  const search=(params.get('q')||'').trim();
  if(search.length>80||/[\u0000-\u001f\u007f]/u.test(search))throw new KernelError(400,'INVALID_SEARCH','عبارة البحث طويلة أو غير صالحة.');
  const classification=params.get('classification')||'';
  if(classification&&!classifications.includes(classification))throw new KernelError(400,'INVALID_CLASSIFICATION','مرشح تصنيف البيانات غير صالح.');
  const riskLevel=params.get('risk_level')||'';
  if(riskLevel&&!['LOW','MEDIUM','HIGH'].includes(riskLevel))throw new KernelError(400,'INVALID_RISK_LEVEL','مرشح مستوى المخاطر غير صالح.');
  const assessmentStatusFilter=params.get('assessment_status')||'';
  if(assessmentStatusFilter&&!['NOT_ASSESSED','REASSESSMENT_REQUIRED','ASSESSED'].includes(assessmentStatusFilter))throw new KernelError(400,'INVALID_ASSESSMENT_STATUS','مرشح حالة التقييم غير صالح.');
  const treatmentStatus=params.get('treatment_status')||'';
  if(treatmentStatus&&!treatmentStatuses.includes(treatmentStatus))throw new KernelError(400,'INVALID_TREATMENT_STATUS','مرشح حالة المعالجة غير صالح.');
  const dueOnly=params.get('due')==='1';
  return transact(async db=>{
   const scope=await tenantGuard(identity,requested,db);
   if(!scope.tenant)throw new KernelError(403,'NO_WORKSPACE','أنشئ مساحة عمل من Kernel أولًا.');
   const tenantId=scope.tenant.tenant_id;
   // These mutations can retire or supersede the review target.
   if(['update','assess','archive'].includes(operation))await lockHumanGate(db,tenantId);
   await requireProductAccess(db,identity,tenantId,'risk-engine',operation);
   const member=(await db.query('SELECT role FROM public.aigas_lock_member($1,$2)',[tenantId,identity.userId])).rows[0];
   requireRole(member,['OWNER','ADMIN','MEMBER']);
   const canWrite=['OWNER','ADMIN'].includes(member.role);
   if(['create','update','assess','save-treatment','archive','export'].includes(operation))requireRole(member,['OWNER','ADMIN']);
   const audit=async(action,context={})=>{
    return kernelAudit(db,identity,tenantId,action,context);
    
   };
   const snapshot=a=>Object.fromEntries([...assetFields,'version'].map(k=>[k,a[k]]));
   const saveRevision=async asset=>db.query('INSERT INTO public.aigas_re_asset_revisions(tenant_id,asset_id,asset_version,asset_snapshot,changed_by) VALUES($1,$2,$3,$4,$5)',[tenantId,asset.id,asset.version,snapshot(asset),identity.userId]);
   if(operation==='export'){
    const rows=(await db.query(`SELECT a.*,to_jsonb(s) AS assessment,to_jsonb(t) AS mitigation,
      CASE WHEN s.id IS NULL THEN 'NOT_ASSESSED' WHEN s.asset_version<>a.version THEN 'REASSESSMENT_REQUIRED' ELSE 'ASSESSED' END AS assessment_status,
      COALESCE(t.id IS NOT NULL AND (t.asset_version<>a.version OR t.assessment_id IS DISTINCT FROM s.id),false) AS treatment_review_required,
      (t.review_on IS NOT NULL AND t.review_on<=timezone('Asia/Riyadh',now())::date) AS review_due
      FROM public.aigas_re_assets a
      LEFT JOIN LATERAL(SELECT * FROM public.aigas_re_assessments WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON true
      LEFT JOIN LATERAL(SELECT * FROM public.aigas_re_treatment_revisions WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY version DESC LIMIT 1)t ON true
      WHERE a.tenant_id=$1 ORDER BY a.id LIMIT 10001`,[tenantId])).rows;
    if(rows.length>10000)throw new KernelError(422,'EXPORT_TOO_LARGE','يتجاوز السجل حد التصدير التقني 10000 أصل؛ لم يُنشأ ملف جزئي.');
    const summary={total:rows.length,low:0,medium:0,high:0,needs_reassessment:0};
    const dataQuality={assessed:0,not_assessed:0,reassessment_required:0,methodology_review_required:0,treatment_review_required:0,missing_review_date:0,residual_assessed:0,residual_missing:0,acceptance_review_due:0,accepted:0,accepted_current:0};
    const assets=[];
    for(const row of rows){
     if(row.assessment_status!=='ASSESSED')summary.needs_reassessment++;else summary[row.assessment.risk_level.toLowerCase()]++;
     if(row.assessment_status==='ASSESSED')dataQuality.assessed++;
     else if(row.assessment_status==='REASSESSMENT_REQUIRED')dataQuality.reassessment_required++;
     else dataQuality.not_assessed++;
     const methodologyReviewRequired=Boolean(row.assessment)&&row.assessment.method_version!==methodology.id;
     if(methodologyReviewRequired)dataQuality.methodology_review_required++;
     if(row.treatment_review_required===true)dataQuality.treatment_review_required++;
     if(row.mitigation&&!row.mitigation.review_on)dataQuality.missing_review_date++;
     if(row.mitigation?.residual_level)dataQuality.residual_assessed++;
     else if(row.mitigation&&['MITIGATED','ACCEPTED'].includes(row.mitigation.status))dataQuality.residual_missing++;
     const acceptanceReviewDue=row.mitigation?.status==='ACCEPTED'&&reviewDue(row.mitigation.review_on);
     if(acceptanceReviewDue)dataQuality.acceptance_review_due++;
     if(row.mitigation?.status==='ACCEPTED'){dataQuality.accepted++;if(acceptanceIsCurrent({assessmentStatus:row.assessment_status,treatmentReviewRequired:row.treatment_review_required,acceptanceReviewDue,methodologyReviewRequired}))dataQuality.accepted_current++;}
     assets.push({asset:exportAsset(row),assessment_status:row.assessment_status,assessment:exportAssessment(row.assessment),methodology_review_required:methodologyReviewRequired,treatment_review_required:row.treatment_review_required===true,treatment:exportTreatment(row.mitigation),review_due:row.review_due===true,acceptance_review_due:acceptanceReviewDue,rollback_impact:methodologyRollbackImpact({activeMethodId:methodology.id,assessment:row.assessment,treatment:row.mitigation}),record_state:recordState({asset:{version:row.version,lifecycle_status:row.lifecycle_status},assessment:row.assessment,treatment:row.mitigation,treatmentReviewRequired:row.treatment_review_required===true,acceptanceReviewDue,methodologyReviewRequired})});
    }
    summary.not_assessed=dataQuality.not_assessed;
    summary.reassessment_required=dataQuality.reassessment_required;
    await audit('risk_engine.summary.exported');
    return {schema_version:'risk-register-v2',tenant_id:tenantId,exported_at:new Date().toISOString(),scope:'All organization assets in this tenant; latest assessment and latest treatment revision per asset; UI filters do not narrow this export',method:methodology,methodology_versions:METHODOLOGY_VERSIONS,methodology_activation:{state:methodology.state,operational:methodology.operational===true,approval:methodology.approval??null,source:methodology.approval?'OWNER_APPROVAL_RECORD':'NO_STORED_OWNER_APPROVAL'},residual_documentation:RESIDUAL_DOCUMENTATION,data_class_rules:DATA_CLASS_RULES,review_rules:REVIEW_RULES,acceptance_policy:acceptancePolicy,authorization_scope:acceptanceScope,export_controls:{sensitivity:'SYNTHETIC_ONLY',redacted_fields:redactedExportFields,note:'User identifiers, immutable snapshots, evidence references and free-text data context are omitted; approval status is organization-reported and not verified by the system.'},limitations:'Rules-only draft; approval status is descriptive only; treatment acceptance is not deployment authorization, policy override or compliance certification. No customer data training and no ISO/regulatory review is implied.',summary,data_quality:dataQuality,assets};
   }
   if(operation==='actions'){
    const rows=(await db.query(`SELECT a.id AS asset_id,a.name,a.version AS asset_version,s.id AS latest_assessment_id,s.risk_level,s.method_version,to_jsonb(t) AS treatment,
      COALESCE(t.asset_version<>a.version OR t.assessment_id IS DISTINCT FROM s.id,true) AS review_required,
      (t.review_on IS NOT NULL AND t.review_on<=timezone('Asia/Riyadh',now())::date) AS review_due,
      (t.status='ACCEPTED' AND t.review_on IS NOT NULL AND t.review_on<=timezone('Asia/Riyadh',now())::date) AS acceptance_review_due,
      CASE WHEN s.id IS NULL THEN 'NOT_ASSESSED' WHEN s.asset_version<>a.version THEN 'REASSESSMENT_REQUIRED' ELSE 'ASSESSED' END AS assessment_status
      FROM public.aigas_re_assets a JOIN LATERAL(SELECT * FROM public.aigas_re_treatment_revisions WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY version DESC LIMIT 1)t ON true
      LEFT JOIN LATERAL(SELECT id,risk_level,asset_version,method_version FROM public.aigas_re_assessments WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON true
      WHERE a.tenant_id=$1 AND ($2='' OR t.status=$2) AND (NOT $3::boolean OR t.review_on<=timezone('Asia/Riyadh',now())::date)
      ORDER BY t.review_on ASC NULLS LAST,a.id LIMIT 26 OFFSET $4`,[tenantId,treatmentStatus,dueOnly,(page-1)*25])).rows;
    const actions=rows.slice(0,25).map(row=>{
      const methodologyReviewRequired=Boolean(row.latest_assessment_id)&&row.method_version!==methodology.id;
      return {...row,methodology_review_required:methodologyReviewRequired,record_state:row.assessment_status==='NOT_ASSESSED'?'NOT_ASSESSED':row.assessment_status==='REASSESSMENT_REQUIRED'?'REASSESSMENT_REQUIRED':methodologyReviewRequired?'METHODOLOGY_REVIEW_REQUIRED':row.review_required?'TREATMENT_REVIEW_REQUIRED':row.acceptance_review_due?'ACCEPTANCE_REVIEW_DUE':'CURRENT'};
    });
    return {actions,hasMore:rows.length>25&&page<10000,page,canWrite,methodology_activation:{state:methodology.state,operational:methodology.operational===true},acceptance_policy:acceptancePolicy,contract_version:HTTP_CONTRACT_VERSION};
   }
   if(operation==='create'){
    const a=assetInput(body);
    const reservation = await lockIdempotentCreate(db, { identity, tenantId, operation: 'risk-engine.asset.create', key, input: a });
    if (reservation?.resourceId) {
      const asset = (await db.query('SELECT * FROM public.aigas_re_assets WHERE tenant_id=$1 AND id=$2', [tenantId, reservation.resourceId])).rows[0];
      if (!asset) throw new KernelError(409, 'IDEMPOTENCY_RESOURCE_UNAVAILABLE', 'نتيجة الطلب السابقة غير متاحة.');
      const latest = (await db.query('SELECT asset_version FROM public.aigas_re_assessments WHERE tenant_id=$1 AND asset_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1', [tenantId, asset.id])).rows[0];
      return { asset, persisted: true, assessment_status: assessmentStatus(asset, latest), method: methodology, replayed: true };
    }
    const asset=(await db.query(`INSERT INTO public.aigas_re_assets(id,tenant_id,name,owner,purpose,data_classification,data_context,provider_reference,model_reference,model_version,approval_status,lifecycle_status,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,[randomUUID(),tenantId,a.name,a.owner,a.purpose,a.data_classification,a.data_context,a.provider_reference,a.model_reference,a.model_version,a.approval_status,a.lifecycle_status,identity.userId])).rows[0];
    await saveRevision(asset);
    await audit(`risk_engine.asset.created:${asset.id}`,{correlationId:asset.id,policyVersion:'risk-asset-schema-v2',idempotencyKey:`risk-engine:asset:${asset.id}:created:v${asset.version}`});
    await recordProductEvent(db,identity,tenantId,{source:'risk-engine',event_type:'risk_engine.asset.created',correlation_id:asset.id,decision_id:asset.id,policy_version:'risk-asset-schema-v2',metadata_json:{synthetic:false,asset_ref:asset.id,asset_version:asset.version},idempotency_key:`asset:${asset.id}:v${asset.version}`});
    await reservation?.save(asset.id);
    return {asset,persisted:true,assessment_status:'NOT_ASSESSED',method:methodology};
   }
   if(operation==='list'){
    const summary=(await db.query(`SELECT count(*)::int AS total,count(*) FILTER(WHERE s.id IS NULL OR s.asset_version<>a.version)::int AS needs_reassessment,
      count(*) FILTER(WHERE s.id IS NULL)::int AS not_assessed,count(*) FILTER(WHERE s.id IS NOT NULL AND s.asset_version<>a.version)::int AS reassessment_required,
      count(*) FILTER(WHERE s.asset_version=a.version)::int AS assessed,
      count(*) FILTER(WHERE s.asset_version=a.version AND s.risk_level='LOW')::int AS low,count(*) FILTER(WHERE s.asset_version=a.version AND s.risk_level='MEDIUM')::int AS medium,
      count(*) FILTER(WHERE s.asset_version=a.version AND s.risk_level='HIGH')::int AS high
      FROM public.aigas_re_assets a LEFT JOIN LATERAL(SELECT id,risk_level,asset_version FROM public.aigas_re_assessments WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON true WHERE a.tenant_id=$1`,[tenantId])).rows[0];
    const rows=(await db.query(`SELECT a.*,s.risk_level,s.method_version,s.id AS latest_assessment_id,s.asset_version AS assessed_version,
      CASE WHEN s.id IS NULL THEN 'NOT_ASSESSED' WHEN s.asset_version<>a.version THEN 'REASSESSMENT_REQUIRED' ELSE 'ASSESSED' END AS assessment_status
      FROM public.aigas_re_assets a LEFT JOIN LATERAL(SELECT id,risk_level,asset_version,method_version FROM public.aigas_re_assessments WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON true
      WHERE a.tenant_id=$1 AND ($2='' OR a.name ILIKE '%'||$2||'%' OR a.owner ILIKE '%'||$2||'%' OR a.purpose ILIKE '%'||$2||'%' OR a.provider_reference ILIKE '%'||$2||'%' OR a.model_reference ILIKE '%'||$2||'%')
      AND ($3='' OR a.data_classification=$3) AND ($4='' OR (s.asset_version=a.version AND s.risk_level=$4))
      AND ($6='' OR $6=CASE WHEN s.id IS NULL THEN 'NOT_ASSESSED' WHEN s.asset_version<>a.version THEN 'REASSESSMENT_REQUIRED' ELSE 'ASSESSED' END)
      ORDER BY a.created_at DESC,a.id DESC LIMIT 26 OFFSET $5`,[tenantId,search,classification,riskLevel,(page-1)*25,assessmentStatusFilter])).rows;
    const filteredTotal=(await db.query(`SELECT count(*)::int AS total FROM public.aigas_re_assets a LEFT JOIN LATERAL(SELECT id,risk_level,asset_version FROM public.aigas_re_assessments WHERE tenant_id=a.tenant_id AND asset_id=a.id ORDER BY created_at DESC,id DESC LIMIT 1)s ON true WHERE a.tenant_id=$1 AND ($2='' OR a.name ILIKE '%'||$2||'%' OR a.owner ILIKE '%'||$2||'%' OR a.purpose ILIKE '%'||$2||'%' OR a.provider_reference ILIKE '%'||$2||'%' OR a.model_reference ILIKE '%'||$2||'%') AND ($3='' OR a.data_classification=$3) AND ($4='' OR (s.asset_version=a.version AND s.risk_level=$4)) AND ($5='' OR $5=CASE WHEN s.id IS NULL THEN 'NOT_ASSESSED' WHEN s.asset_version<>a.version THEN 'REASSESSMENT_REQUIRED' ELSE 'ASSESSED' END)`,[tenantId,search,classification,riskLevel,assessmentStatusFilter])).rows[0].total;
    return {tenant:{...scope.tenant,role:member.role},memberships:scope.memberships,canWrite,assets:rows.slice(0,25).map(row=>({...row,methodology_review_required:Boolean(row.latest_assessment_id)&&row.method_version!==methodology.id})),hasMore:rows.length>25&&page<10000,page,summary,filteredTotal,method:methodology,methodology_activation:{state:methodology.state,operational:methodology.operational===true},contract_version:HTTP_CONTRACT_VERSION};
   }
   // Read paths share-lock so a saved revision cannot tear a multi-query view;
   // only mutating operations take the row lock that serializes versions.
   const lock=['update','assess','save-treatment','archive'].includes(operation)?'FOR UPDATE':'FOR SHARE';
   const asset=(await db.query(`SELECT * FROM public.aigas_re_assets WHERE tenant_id=$1 AND id=$2 ${lock}`,[tenantId,id])).rows[0];
   if(!asset)throw new KernelError(404,'NOT_FOUND','الحالة غير موجودة ضمن مؤسستك.');
   const latestAssessment=(await db.query('SELECT * FROM public.aigas_re_assessments WHERE tenant_id=$1 AND asset_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1',[tenantId,id])).rows[0]||null;
   const latestTreatment=(await db.query('SELECT * FROM public.aigas_re_treatment_revisions WHERE tenant_id=$1 AND asset_id=$2 ORDER BY version DESC LIMIT 1',[tenantId,id])).rows[0]||null;
   const currentAssessmentStatus=assessmentStatus(asset,latestAssessment);
   const currentTreatmentReview=treatmentNeedsReview(asset,latestAssessment,latestTreatment);
   const acceptanceReviewDue=latestTreatment?.status==='ACCEPTED'&&reviewDue(latestTreatment.review_on);
   const methodologyReviewRequired=Boolean(latestAssessment)&&latestAssessment.method_version!==methodology.id;
   const currentRecordState=recordState({asset,assessment:latestAssessment,treatment:latestTreatment,treatmentReviewRequired:currentTreatmentReview,acceptanceReviewDue,methodologyReviewRequired});
   const acceptancePreview=acceptanceDecision(asset,latestAssessment,{review_on:null,residual_level:null,rationale:''},member,identity.userId,{methodologyReviewRequired});
   const methodologyActivation={state:methodology.state,operational:methodology.operational===true,methodology_id:methodology.id};
   if(operation==='treatments'){
    const rows=(await db.query('SELECT * FROM public.aigas_re_treatment_revisions WHERE tenant_id=$1 AND asset_id=$2 ORDER BY version DESC LIMIT 26 OFFSET $3',[tenantId,id,(page-1)*25])).rows;
    return {asset,treatments:rows.slice(0,25),latestTreatment,latestAssessment,page,hasMore:rows.length>25&&page<10000,canWrite,assessment_status:currentAssessmentStatus,reviewRequired:currentTreatmentReview,methodology_review_required:methodologyReviewRequired,record_state:currentRecordState,acceptance_review_due:acceptanceReviewDue,canAcceptHigh:member.role==='OWNER'&&currentAssessmentStatus==='ASSESSED'&&!methodologyReviewRequired&&latestAssessment.evaluator_id!==identity.userId,acceptance_policy:acceptancePolicy,acceptance_requirements:acceptancePreview.reasons,acceptance_scope:acceptanceScope,methodology_activation:methodologyActivation,residual_documentation:RESIDUAL_DOCUMENTATION,method:methodology};
   }
   if(operation==='history'){
    const rows=(await db.query(`SELECT s.*,CASE WHEN r.id IS NOT NULL THEN jsonb_build_object(
      'id',r.id,'status',r.status,'current',s.id=$4 AND s.asset_version=$5 AND $6='ACTIVE'
      AND (r.status NOT IN ('PENDING','APPROVED') OR (p.enabled AND to_jsonb(p)->>'risk_assessment_review_enabled'='true'
       AND p.version::text=r.policy_version AND r.expires_at>clock_timestamp()))) END AS human_review
      FROM public.aigas_re_assessments s
      LEFT JOIN public.aigas_hg_requests r ON r.tenant_id=s.tenant_id AND r.subject_ref=s.id
       AND r.operation_type=$7 AND r.requester_id=$8
      LEFT JOIN public.aigas_hg_policies p ON p.tenant_id=r.tenant_id
      WHERE s.tenant_id=$1 AND s.asset_id=$2 ORDER BY s.created_at DESC,s.id DESC LIMIT 26 OFFSET $3`,
    [tenantId,id,(page-1)*25,latestAssessment?.id??null,asset.version,asset.lifecycle_status,riskReviewOperation,identity.userId])).rows;
    return {asset,assessments:rows.slice(0,25),latestAssessment,page,hasMore:rows.length>25&&page<10000,canWrite,assessment_status:currentAssessmentStatus,treatment_review_required:currentTreatmentReview,methodology_review_required:methodologyReviewRequired,record_state:currentRecordState,acceptance_review_due:acceptanceReviewDue,acceptance_policy:acceptancePolicy,methodology_activation:methodologyActivation,method:methodology};
   }
   if(operation==='revisions'){
    const rows=(await db.query('SELECT asset_version,asset_snapshot,changed_by,changed_at FROM public.aigas_re_asset_revisions WHERE tenant_id=$1 AND asset_id=$2 ORDER BY asset_version DESC LIMIT 26 OFFSET $3',[tenantId,id,(page-1)*25])).rows;
    return {asset,revisions:rows.slice(0,25),page,hasMore:rows.length>25&&page<10000,canWrite,assessment_status:currentAssessmentStatus,methodology_review_required:methodologyReviewRequired,methodology_activation:methodologyActivation};
   }
   if(version(body.asset_version)!==asset.version)throw new KernelError(409,'STALE_ASSET','تغيرت الحالة؛ حدّث بياناتها قبل التعديل أو التقييم.');
   if(operation==='archive'){
    const reason=text(body.reason,500);
    if(asset.lifecycle_status==='RETIRED')return {asset,persisted:true,changed:false,assessment_status:currentAssessmentStatus,reason};
    const archived=(await db.query("UPDATE public.aigas_re_assets SET lifecycle_status='RETIRED',version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *",[tenantId,id])).rows[0];
    await saveRevision(archived);
    await audit(`risk_engine.asset.archived:${id}:${reason}`,{correlationId:id,policyVersion:'risk-asset-schema-v2',idempotencyKey:`risk-engine:asset:${id}:archived:v${archived.version}`});
    return {asset:archived,persisted:true,changed:true,reason,assessment_status:assessmentStatus(archived,latestAssessment),treatment_review_required:treatmentNeedsReview(archived,latestAssessment,latestTreatment)};
   }
   if(operation==='update'){
    const a=assetInput(body);
     if(asset.lifecycle_status==='ACTIVE'&&a.lifecycle_status==='RETIRED')throw new KernelError(400,'ARCHIVE_ENDPOINT_REQUIRED','استخدم إجراء الأرشفة لإضافة سبب وحفظ أثر الأرشفة.');
     const changedFields=assetFields.filter(k=>a[k]!==asset[k]);
    if(!changedFields.length)return {asset,persisted:true,changed:false,changed_fields:[],assessment_status:currentAssessmentStatus,treatment_review_required:currentTreatmentReview};
    const updated=(await db.query(`UPDATE public.aigas_re_assets SET name=$3,owner=$4,purpose=$5,data_classification=$6,data_context=$7,provider_reference=$8,model_reference=$9,model_version=$10,approval_status=$11,lifecycle_status=$12,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND id=$2 RETURNING *`,[tenantId,id,a.name,a.owner,a.purpose,a.data_classification,a.data_context,a.provider_reference,a.model_reference,a.model_version,a.approval_status,a.lifecycle_status])).rows[0];
    await saveRevision(updated);
    await audit(`risk_engine.asset.updated:${id}`,{correlationId:id,policyVersion:'risk-asset-schema-v2',idempotencyKey:`risk-engine:asset:${id}:updated:v${updated.version}`});
    await recordProductEvent(db,identity,tenantId,{source:'risk-engine',event_type:'risk_engine.asset.updated',correlation_id:id,decision_id:id,policy_version:'risk-asset-schema-v2',metadata_json:{synthetic:false,asset_ref:id,asset_version:updated.version},idempotency_key:`asset:${id}:v${updated.version}`});
    return {asset:updated,persisted:true,changed:true,changed_fields:changedFields,assessment_status:assessmentStatus(updated,latestAssessment),reassessment_required:assessmentStatus(updated,latestAssessment)==='REASSESSMENT_REQUIRED',treatment_review_required:treatmentNeedsReview(updated,latestAssessment,latestTreatment)};
   }
   if(['assess','save-treatment'].includes(operation)&&asset.lifecycle_status!=='ACTIVE')throw new KernelError(409,'ASSET_RETIRED','الأصل مؤرشف؛ أعد تفعيله عبر تحرير الأصل قبل التقييم أو تحديث المعالجة.');
   if(operation==='save-treatment'){
    const t=treatmentInput(body);
    if(t.asset_version!==asset.version||!latestAssessment||latestAssessment.asset_version!==asset.version||t.assessment_id!==latestAssessment.id)throw new KernelError(409,'ASSESSMENT_STALE','يلزم تقييم محفوظ للنسخة الحالية؛ حدّث التفاصيل وأعد التقييم أولًا.');
    if(t.treatment_version!==(latestTreatment?.version||0))throw new KernelError(409,'STALE_TREATMENT','تغيرت خطة المعالجة؛ حدّث التفاصيل قبل الحفظ.');
    let decision=null;
    if(t.status==='ACCEPTED'){
     if(methodologyReviewRequired)throw new KernelError(409,'METHODOLOGY_REVIEW_REQUIRED','منهج التقييم المحفوظ ليس النسخة النشطة؛ أعد التقييم والمراجعة قبل قبول الخطر.');
     decision=acceptanceDecision(asset,latestAssessment,t,member,identity.userId,{methodologyReviewRequired});
     if(!decision.allowed)throw new KernelError(403,'ACCEPTANCE_POLICY_DENIED',acceptanceDeniedMessage(decision.reasons));
    }
    const treatment=(await db.query(`INSERT INTO public.aigas_re_treatment_revisions(id,tenant_id,asset_id,asset_version,assessment_id,version,owner,status,control_description,residual_risk_description,review_on,rationale,residual_likelihood,residual_impact,residual_score,residual_level,acceptance_policy_version,changed_by,actor_role)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,[randomUUID(),tenantId,id,asset.version,latestAssessment.id,t.treatment_version+1,t.owner,t.status,t.control_description,t.residual_risk_description,t.review_on,t.rationale,t.residual_likelihood,t.residual_impact,t.residual_score,t.residual_level,t.status==='ACCEPTED'?ACCEPTANCE_POLICY_VERSION:null,identity.userId,member.role])).rows[0];
    await audit(`risk_engine.treatment.${t.status==='ACCEPTED'?'accepted':'saved'}:${treatment.id}`,{correlationId:treatment.id,policyVersion:latestAssessment.method_version,idempotencyKey:`risk-engine:treatment:${treatment.id}:v${treatment.version}`});
    const evidence=t.status==='ACCEPTED'?acceptanceEvidence({asset,assessment:latestAssessment,treatment,decision,actorId:identity.userId}):null;
    const acceptance=t.status==='ACCEPTED'?{...acceptanceScope,policy_version:ACCEPTANCE_POLICY_VERSION,methodology_version:latestAssessment.method_version,risk_level:latestAssessment.risk_level,residual_level:t.residual_level,review_on:t.review_on,review_due:reviewDue(t.review_on),independent_owner:latestAssessment.evaluator_id!==identity.userId,actor_role:member.role,rationale_recorded:true,evidence_digest:evidence.digest,recorded_at:treatment.created_at}:null;
    return {treatment:{...treatment,residual_documentation_version:RESIDUAL_DOCUMENTATION.version},persisted:true,acceptance,acceptance_evidence:evidence,deployment_authorized:false,policy_override:false,assessment_status:'ASSESSED',methodology_review_required:false,treatment_review_required:false,record_state:recordState({asset,assessment:latestAssessment,treatment,treatmentReviewRequired:false,acceptanceReviewDue:t.status==='ACCEPTED'&&reviewDue(t.review_on),methodologyReviewRequired:false}),acceptance_policy:acceptancePolicy,residual_documentation:RESIDUAL_DOCUMENTATION};
   }
   if(operation==='assess'){
    const a=assessmentInput(body,methodology,asset);
    if(a.asset_version!==asset.version)throw new KernelError(409,'STALE_ASSET','تغيرت الحالة؛ حدّث بياناتها قبل التقييم.');
    const assetSnapshot=snapshot(asset);
    const assessment=(await db.query(`INSERT INTO public.aigas_re_assessments(id,tenant_id,asset_id,asset_version,asset_snapshot,likelihood,impact,likelihood_reason,impact_reason,controls_reason,risk_level,method_version,explanation,suggested_control,evaluator_id,method_name,evidence_references,previous_assessment_id,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,clock_timestamp()) RETURNING *`,[randomUUID(),tenantId,id,asset.version,assetSnapshot,a.likelihood,a.impact,a.likelihood_reason,a.impact_reason,a.controls_reason,a.risk_level,a.method_version,a.explanation,a.suggested_control,identity.userId,a.method_name,a.evidence_references,latestAssessment?.id||null])).rows[0];
    await audit(`risk_engine.assessment.created:${assessment.id}`,{correlationId:assessment.id,policyVersion:assessment.method_version,idempotencyKey:`risk-engine:assessment:${assessment.id}`});
    const {request:human_review,dependency:humanGate}=await requestAssessmentReview(db,identity,tenantId,assessment);
    const evidence=await recordProductEvent(db,identity,tenantId,{source:'risk-engine',event_type:'risk_engine.assessment.created',correlation_id:assessment.id,decision_id:assessment.id,policy_version:assessment.method_version,metadata_json:{synthetic:false,asset_ref:id,asset_version:asset.version,assessment_ref:assessment.id,risk_level:assessment.risk_level},idempotency_key:`assessment:${assessment.id}`});
    return {assessment:{...assessment,requires_human_review:assessment.risk_level==='HIGH',deployment_authorized:false,human_review},persisted:true,assessment_status:'ASSESSED',methodology_review_required:assessment.method_version!==methodology.id,methodology_activation:methodologyActivation,treatment_review_required:!!latestTreatment,method:methodology,dependencies:{humanGate,ledger:ledgerDependency(evidence)}};
   }
   throw new KernelError(404,'NOT_FOUND','المسار غير موجود.');
  });
 };
}
export const operate=createRiskEngineService();
