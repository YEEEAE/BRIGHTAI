import { createHash } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
export const METHOD_VERSION = 'draft-likelihood-impact-v1';
// The calibrated methodology is declared but not operational until an OWNER
// records explicit evidence that satisfies the approval policy below. There is
// no self-activation path: a missing, incomplete or expired approval resolves to
// the draft, and the draft never claims calibration or acceptance authority.
export const CALIBRATED_METHOD_VERSION = 'calibrated-likelihood-impact-v2';
export const METHOD_NAME = 'مسودة مصفوفة الاحتمال × الأثر 3×3';
export const MIN_CALIBRATION_SAMPLE = 20;
export const METHODOLOGY_APPROVAL_POLICY_VERSION = 'risk-methodology-approval-v1';
export const DATA_CLASS_RULES = Object.freeze({
 PUBLIC: Object.freeze({rank:1,label:'عام',minimum_likelihood:1,requires_external_impact_review:false,note:'الحد الأدنى إرشادي للبشري؛ لا يُطبّق تلقائيًا على المعادلة.'}),
 INTERNAL: Object.freeze({rank:2,label:'داخلي',minimum_likelihood:1,requires_external_impact_review:false,note:'الحد الأدنى إرشادي للبشري؛ لا يُطبّق تلقائيًا على المعادلة.'}),
 CONFIDENTIAL: Object.freeze({rank:3,label:'سري',minimum_likelihood:2,requires_external_impact_review:true,note:'التصنيف يرفع المراجعة المطلوبة وليس الدرجة تلقائيًا.'}),
 RESTRICTED: Object.freeze({rank:4,label:'مقيّد',minimum_likelihood:2,requires_external_impact_review:true,note:'التصنيف يتطلب مالكًا ومراجعة خصوصية/أمن قبل أي قبول.'}),
});
export const RESIDUAL_DOCUMENTATION = Object.freeze({
 version: 'risk-residual-documentation-v1',
 formula: 'residual_score = residual_likelihood × residual_impact',
 axes: 'كلا المحورين مطلوبان؛ كل محور عدد صحيح من 1 إلى 3.',
 applies_to_statuses: Object.freeze(['MITIGATED','ACCEPTED']),
 controls_adjustment: 'NONE',
 controls_rule: 'عدد الضوابط أو وجودها لا يخفض الخطر الكامن أو المتبقي؛ التقدير المتبقي يكتبه المقيّم البشري.',
 assessment_requirement: 'تقدير بشري مسجل ومبرر مستقل؛ لا تخفيض تلقائي ولا ادعاء بفاعلية الضوابط.',
 review_due: 'review_on مطلوب لعقد ACCEPTED ويجب أن يكون تاريخًا مستقبليًا بتوقيت الرياض؛ تجاوزه يجعل القبول مستحقًا للمراجعة.',
 recorded_in: 'aigas_re_treatment_revisions.residual_likelihood/residual_impact/residual_score/residual_level',
});
export const REVIEW_RULES = Object.freeze({
 version: 'risk-review-rules-v1',
 timezone: 'Asia/Riyadh',
 acceptance_requires_future_review_on: true,
 review_due_when: 'review_on <= today (Asia/Riyadh)',
 high_risk_review: 'الخطر HIGH يتطلب عرضًا على مراجع بشري قبل أي اعتماد إداري.',
 high_risk_acceptance: 'قبول HIGH أو المتبقي HIGH يتطلب OWNER مستقلًا عن المقيّم وتعليلًا مسجلًا.',
 self_acceptance: 'يُرفض القبول عندما يكون المقيّم هو المالك المنفّذ.',
});
// Declared context for the draft method. It is deliberately descriptive: no
// numeric 0–100 score, no calibration claim and no ISO/regulatory approval.
export const METHOD = Object.freeze({
 id: METHOD_VERSION,
 name: METHOD_NAME,
 state: 'DRAFT_NOT_APPROVED',
 operational: false,
 calibration: 'NOT_CALIBRATED',
 measurement: 'HUMAN_ENTERED_DETERMINISTIC_RULES',
 axes: Object.freeze({
  likelihood: Object.freeze({min:1,max:3,labels:Object.freeze({1:'غير مرجح',2:'ممكن',3:'مرجح'})}),
  impact: Object.freeze({min:1,max:3,labels:Object.freeze({1:'محدود',2:'مؤثر',3:'جسيم'})}),
 }),
 bands: Object.freeze([
  Object.freeze({min:1,max:2,level:'LOW',label:'منخفض'}),
  Object.freeze({min:3,max:4,level:'MEDIUM',label:'متوسط'}),
  Object.freeze({min:6,max:9,level:'HIGH',label:'مرتفع'}),
 ]),
 thresholds: Object.freeze({
  rule: 'score = likelihood × impact؛ LOW = 1..2، MEDIUM = 3..4، HIGH = 6..9؛ لا فراغات ولا تخفيض بعدد الضوابط.',
  controls_adjustment: 'NONE',
  calibration_state: 'NOT_CALIBRATED',
 }),
 data_class_rules: DATA_CLASS_RULES,
 residual_documentation: RESIDUAL_DOCUMENTATION,
 review_rules: REVIEW_RULES,
 inherent: 'الخطر الكامن = الاحتمال × الأثر قبل الاعتماد على الضوابط؛ الأسباب يكتبها المقيّم البشري.',
 residual: 'الخطر المتبقي وصف نصي وتقدير بشري اختياري بالاحتمال × الأثر بعد الضوابط؛ لا يُخفض من الخطر الكامن تلقائيًا ولا يثبت تنفيذ الضوابط.',
 limitations: Object.freeze([
  'مدخلات بشرية بقواعد حتمية؛ ليست احتمالًا إحصائيًا معايرًا ولا تحليلًا من نموذج ذكاء اصطناعي.',
  'لا اعتماد ISO أو سدايا أو أي جهة تنظيمية، ولا ادعاء امتثال.',
  'النتيجة لا تصرح بنشر نموذج أو تشغيله ولا تتجاوز سياسة إلزامية.',
  'قبول الخطر المرتفع إداري فقط ويتطلب مالكًا مستقلًا وتعليلًا مسجلًا.',
 ]),
});
export const METHODOLOGY_VERSIONS = Object.freeze({
 [METHOD_VERSION]: Object.freeze({id:METHOD_VERSION,state:'DRAFT_NOT_APPROVED',operational:false,calibration:'NOT_CALIBRATED'}),
 [CALIBRATED_METHOD_VERSION]: Object.freeze({id:CALIBRATED_METHOD_VERSION,state:'AWAITING_OWNER_APPROVAL',operational:false,calibration:'REQUIRES_OWNER_APPROVED_EVIDENCE'}),
});
// Acceptance is recorded as a decision, never as deployment or policy authority.
export const acceptanceScope = Object.freeze({deployment_authorized:false,policy_override:false,mandatory_policy_override:false});
export const treatmentStatuses = ['OPEN','IN_PROGRESS','MITIGATED','ACCEPTED'];
// Residual axes are the same human-entered 3×3 matrix as the inherent score.
// They are not an automatic reduction and never imply that controls are verified.
export const residualFields = ['residual_likelihood','residual_impact'];
export const treatmentFields = ['asset_version','assessment_id','treatment_version','owner','status','control_description','residual_risk_description','review_on','rationale',...residualFields];
// One declared acceptance policy. There is no per-tenant policy store yet, so the
// product policy is enforced identically for every tenant and labelled as such.
export const ACCEPTANCE_POLICY_VERSION = 'risk-acceptance-policy-v1';
export const acceptancePolicy = Object.freeze({
 version: ACCEPTANCE_POLICY_VERSION,
 roles: 'OWNER for HIGH or residual HIGH; OWNER/ADMIN for LOW/MEDIUM',
 independent_owner_for_high: true,
 min_rationale_length: 20,
 review_on_required: true,
 residual_assessment_required: true,
 scope: 'ADMINISTRATIVE_DECISION_ONLY',
 per_tenant_policy_store: false,
});
export const classifications = ['PUBLIC','INTERNAL','CONFIDENTIAL','RESTRICTED'];
export const assetFields = ['name','owner','purpose','data_classification','data_context','provider_reference','model_reference','model_version','approval_status','lifecycle_status'];
export const controls = {
 LOW:'وثّق نطاق الاستخدام وراجعه عند تغير البيانات أو الغرض.',
 MEDIUM:'قلّل البيانات والصلاحيات، واختبر المخرجات قبل الاعتماد البشري.',
 HIGH:'اطلب مراجعة مختص للخصوصية والأمن والسلامة وحدّد ضوابط قبل أي قرار تشغيل.',
};

// Contextual control guidance derived deterministically from the asset description.
// Scores never change; only the human-readable suggested control becomes specific
// to the asset purpose/context (finding F-12).
export function contextualControl(asset, riskLevel) {
 const base = controls[riskLevel] ?? controls.HIGH;
 const text = `${asset?.name ?? ''} ${asset?.purpose ?? ''} ${asset?.data_context ?? ''}`.toLowerCase();
 const extras = [];
 if(/طبي|صحي|سريري|دواء|صيدل|clinical|medical|patient|pharma/i.test(text)) {
   extras.push('أضف مراجعة سريرية بشرية مستقلة قبل الاستخدام وقلّل البيانات الصحية إلى الحد اللازم.');
 }
 if(/نشر|خارج|خارجي|عام|publish|external|public/i.test(text)) {
   extras.push('اشترط اعتمادًا بشريًا للاستخدام أو النشر الخارجي وسجّل مرجع الموافقة.');
 }
 if(/بيانات|شخصية|عملاء|عميل|pii|customer|personal|سجل/i.test(text)) {
   extras.push('طبّق تقليل البيانات والتنقيح والتحكم في الوصول إلى السجلات.');
 }
 if(/محادثة|مساعد|شات|chat|assistant|prompt/i.test(text)) {
   extras.push('أضف فحص حقن الأوامر وفحص المخرجات قبل إظهار أي رد.');
 }
 if(/سر|مفتاح|اعتماد|credential|secret|key|password/i.test(text)) {
   extras.push('افصل الأسرار عن مسار النموذج واستخدم مدير أسرار وأدوارًا محدودة.');
 }
 return extras.length ? `${base} ${extras.join(' ')}` : base;
}
export function exact(value, fields) {
 if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k=>!fields.includes(k))) throw new KernelError(400,'INVALID_BODY','حقول الطلب غير مسموحة.');
}
export function text(value, max=500) {
 if(typeof value!=='string'||value.trim().length<2||value.trim().length>max||/[\u0000-\u001f\u007f]/u.test(value.replace(/[\n\r\t]/g,'')))throw new KernelError(400,'INVALID_TEXT',`اكتب نصًا من حرفين إلى ${max} حرف دون رموز تحكم.`);
 return value.trim();
}
export function version(value) {
 if(!Number.isSafeInteger(value)||value<1)throw new KernelError(400,'INVALID_VERSION','نسخة حالة الاستخدام غير صالحة.');
 return value;
}
export function uuid(value) {return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);}
// One read model for every response: an assessment only counts for the current
// asset version. Stale scores stay readable as history, never as a current LOW.
export function assessmentStatus(asset, assessment) {
 if(!assessment) return 'NOT_ASSESSED';
 return assessment.asset_version===asset.version ? 'ASSESSED' : 'REASSESSMENT_REQUIRED';
}
export function treatmentNeedsReview(asset, assessment, treatment) {
 if(!treatment) return false;
 return treatment.asset_version!==asset.version || treatment.assessment_id!==(assessment?.id??null);
}
export function assetInput(body) {
 if(!classifications.includes(body.data_classification))throw new KernelError(400,'INVALID_CLASSIFICATION','اختر تصنيف البيانات.');
 const lifecycle_status=body.lifecycle_status??'ACTIVE';
 if(!['ACTIVE','RETIRED'].includes(lifecycle_status))throw new KernelError(400,'INVALID_ASSET_STATUS','حالة الأصل غير صالحة.');
 const optional=(value,max)=>value==null||value===''?'':text(value,max);
 return {name:text(body.name,120),owner:text(body.owner,120),purpose:text(body.purpose),data_classification:body.data_classification,
  data_context:optional(body.data_context,500),provider_reference:optional(body.provider_reference,120),model_reference:optional(body.model_reference,120),
  model_version:optional(body.model_version,120),approval_status:optional(body.approval_status,120),lifecycle_status};
}
export function dataClassRule(classification) {
 if(!classifications.includes(classification))throw new KernelError(400,'INVALID_CLASSIFICATION','اختر تصنيف البيانات.');
 return DATA_CLASS_RULES[classification];
}
// Draft rule only: 1–2 LOW, 3–4 MEDIUM, 6–9 HIGH. No model or regulatory claim.
// The result always states that the methodology is non-operational and that
// controls never subtract from the score, so a caller cannot read the draft as
// an approved or calibrated risk decision.
export function evaluate(likelihood, impact, {methodology=METHOD, asset=null}={}) {
 if(![1,2,3].includes(likelihood)||![1,2,3].includes(impact))throw new KernelError(400,'INVALID_MATRIX','الاحتمال والأثر عددان صحيحان من 1 إلى 3.');
 const score=likelihood*impact,risk_level=score<=2?'LOW':score<=4?'MEDIUM':'HIGH';
 return {score,risk_level,requires_human_review:risk_level==='HIGH',method_version:methodology.id,methodology_state:methodology.state,methodology_operational:methodology.operational===true,calibration:methodology.calibration,controls_adjustment:'NONE',explanation:`الاحتمال ${likelihood} × الأثر ${impact} = ${score}؛ التصنيف ${risk_level} حسب ${methodology.operational===true?'المصفوفة المعتمدة':'مسودة المصفوفة'}. الضوابط لا تخفض الدرجة. ${risk_level==='HIGH'?'يلزم عرض النتيجة على مراجع بشري؛ هذا التقييم لا يجيز التشغيل بذاته.':''}`,suggested_control:contextualControl(asset,risk_level)};
}
// Owner approval is an evidence record, not a flag. Without a complete, current
// record the calibrated version stays non-operational and the draft remains the
// only resolvable methodology. Approval never grants deployment or policy power.
export function methodologyApprovalDecision({member,actorId,approval,today=riyadhToday()}={}) {
 const base={approved:false,operational:false,state:'DRAFT_NOT_APPROVED',methodology_id:CALIBRATED_METHOD_VERSION,policy_version:METHODOLOGY_APPROVAL_POLICY_VERSION,reasons:[]};
 if(!approval||typeof approval!=='object'||Array.isArray(approval))return {...base,reasons:['OWNER_APPROVAL_REQUIRED']};
 const reasons=[];
 if(approval.methodology_id!==CALIBRATED_METHOD_VERSION)reasons.push('METHODOLOGY_VERSION_NOT_RECOGNIZED');
 if(member?.role!=='OWNER')reasons.push('OWNER_REQUIRED');
 if(typeof actorId!=='string'||approval.approver_id!==actorId)reasons.push('APPROVER_IDENTITY_MISMATCH');
 if(typeof approval.evidence_reference!=='string'||approval.evidence_reference.trim().length<3)reasons.push('EVIDENCE_REFERENCE_REQUIRED');
 if(typeof approval.rationale!=='string'||approval.rationale.trim().length<acceptancePolicy.min_rationale_length)reasons.push('RATIONALE_REQUIRED');
 if(!Number.isSafeInteger(approval.calibration_denominator)||approval.calibration_denominator<MIN_CALIBRATION_SAMPLE)reasons.push('CALIBRATION_SAMPLE_INSUFFICIENT');
 if(typeof approval.confidence_level!=='number'||approval.confidence_level<0.9||approval.confidence_level>0.99)reasons.push('CONFIDENCE_LEVEL_INVALID');
 if(typeof approval.review_on!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(approval.review_on)||approval.review_on<=today)reasons.push('APPROVAL_REVIEW_DUE');
 return {...base,approved:reasons.length===0,operational:reasons.length===0,state:reasons.length===0?'CALIBRATED_APPROVED':'DRAFT_NOT_APPROVED',reasons};
}
export function resolveMethodology(approval=null,{member=null,actorId=null,today=riyadhToday()}={}) {
 const decision=methodologyApprovalDecision({member,actorId,approval,today});
 if(!decision.approved)return {...METHOD,approval:null,approval_decision:decision};
 return Object.freeze({...METHOD,id:CALIBRATED_METHOD_VERSION,state:'CALIBRATED_APPROVED',operational:true,calibration:'OWNER_APPROVED',thresholds:Object.freeze({...METHOD.thresholds,calibration_state:'OWNER_APPROVED'}),approval:{methodology_id:CALIBRATED_METHOD_VERSION,evidence_reference:approval.evidence_reference,review_on:approval.review_on,confidence_level:approval.confidence_level,calibration_denominator:approval.calibration_denominator},approval_decision:decision});
}
// Rollback returns the invalidation scope instead of silently rewriting history.
// Existing reviews and acceptance grants for a superseded methodology must be
// re-reviewed; nothing is deleted and no stored score is recomputed.
export function methodologyRollbackImpact({activeMethodId,assessment=null,treatment=null,review=null}={}) {
 const stale=Boolean(assessment)&&assessment.method_version!==activeMethodId;
 return {
  active_methodology_id:activeMethodId,
  assessment_id:assessment?.id??null,
  assessment_method_version:assessment?.method_version??null,
  requires_reassessment:stale,
  invalidates:{reviews:stale&&Boolean(review),acceptance_grants:stale&&treatment?.status==='ACCEPTED',all_reviews:stale},
  action:stale?'REASSESS_AND_REAPPROVE':'NONE',
  history_rewritten:false,
 };
}
// Human acceptance evidence is a deterministic digest over the recorded
// decision. It proves what the owner accepted, not that controls work and not
// that deployment is authorized.
export function acceptanceEvidence({asset,assessment,treatment,decision,actorId}) {
 if(!decision?.allowed)throw new KernelError(403,'ACCEPTANCE_NOT_ALLOWED','لا يمكن إنشاء دليل قبول لقرار غير مسموح.');
 const payload={asset_id:asset?.id??null,asset_version:asset?.version??null,assessment_id:assessment?.id??null,methodology_version:assessment?.method_version??null,treatment_version:treatment?.treatment_version??treatment?.version??null,status:treatment?.status??null,residual_score:treatment?.residual_score??null,residual_level:treatment?.residual_level??null,review_on:treatment?.review_on??null,policy_version:decision.policy_version??ACCEPTANCE_POLICY_VERSION,actor_id:actorId??null};
 const digest=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
 return {schema:'risk-acceptance-evidence-v1',policy_version:payload.policy_version,methodology_version:payload.methodology_version,decision:'ACCEPTED',deployment_authorized:false,policy_override:false,digest,payload};
}
export function riyadhToday(now=new Date()) {
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=type=>parts.find(item=>item.type===type)?.value||'';
 return `${part('year')}-${part('month')}-${part('day')}`;
}
export function reviewDue(reviewOn) {
 return typeof reviewOn==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(reviewOn)&&reviewOn<=riyadhToday();
}
export function acceptanceIsCurrent({assessmentStatus,treatmentReviewRequired,acceptanceReviewDue,methodologyReviewRequired=false}) {
 return assessmentStatus==='ASSESSED' && treatmentReviewRequired===false && acceptanceReviewDue===false && methodologyReviewRequired===false;
}
// A residual estimate is optional until the plan claims MITIGATED or ACCEPTED.
// When present, both axes are required and the same deterministic matrix applies.
export function residualAssessment(body) {
 const hasLikelihood=body.residual_likelihood!==undefined&&body.residual_likelihood!==null&&body.residual_likelihood!=='';
 const hasImpact=body.residual_impact!==undefined&&body.residual_impact!==null&&body.residual_impact!=='';
 if(!hasLikelihood&&!hasImpact)return {residual_likelihood:null,residual_impact:null,residual_score:null,residual_level:null,residual_documentation_version:RESIDUAL_DOCUMENTATION.version,controls_adjustment:'NONE'};
 if(!hasLikelihood||!hasImpact)throw new KernelError(400,'INCOMPLETE_RESIDUAL_MATRIX','الخطر المتبقي يحتاج احتمالًا وأثرًا معًا من 1 إلى 3.');
 const likelihood=Number(body.residual_likelihood),impact=Number(body.residual_impact);
 if(![1,2,3].includes(likelihood)||![1,2,3].includes(impact))throw new KernelError(400,'INVALID_RESIDUAL_MATRIX','الاحتمال والأثر المتبقيان عددان صحيحان من 1 إلى 3.');
 const evaluated=evaluate(likelihood,impact);
 return {residual_likelihood:likelihood,residual_impact:impact,residual_score:evaluated.score,residual_level:evaluated.risk_level,residual_documentation_version:RESIDUAL_DOCUMENTATION.version,controls_adjustment:'NONE'};
}
export function acceptanceDecision(asset, assessment, treatment, member, actorId, {methodologyReviewRequired=false}={}) {
 const reasons=[];
 if(!asset||asset.lifecycle_status!=='ACTIVE')reasons.push('ASSET_RETIRED');
 if(!assessment||!asset||assessment.asset_version!==asset.version)reasons.push('ASSESSMENT_STALE');
 if(methodologyReviewRequired)reasons.push('METHODOLOGY_REVIEW_REQUIRED');
 if(!['OWNER','ADMIN'].includes(member?.role))reasons.push('ROLE_NOT_PERMITTED');
 if(!treatment?.review_on)reasons.push('REVIEW_DATE_REQUIRED');
 if(!treatment?.residual_level)reasons.push('RESIDUAL_ASSESSMENT_REQUIRED');
 if(!treatment||treatment.rationale.trim().length<acceptancePolicy.min_rationale_length)reasons.push('RATIONALE_REQUIRED');
 const high=assessment?.risk_level==='HIGH'||treatment?.residual_level==='HIGH';
 if(high){
  if(member?.role!=='OWNER')reasons.push('OWNER_REQUIRED');
  if(assessment?.evaluator_id===actorId)reasons.push('SELF_ACCEPTANCE_DENIED');
 }
 return {allowed:reasons.length===0,reasons,policy_version:ACCEPTANCE_POLICY_VERSION,high_risk:high,deployment_authorized:false,policy_override:false};
}
export function recordState({asset,assessment,treatment,treatmentReviewRequired=false,acceptanceReviewDue=false,methodologyReviewRequired=false}={}) {
 if(!asset)return 'NOT_ASSESSED';
 if(asset.lifecycle_status==='RETIRED')return 'RETIRED';
 if(!assessment)return 'NOT_ASSESSED';
 if(assessment.asset_version!==asset.version)return 'REASSESSMENT_REQUIRED';
 if(methodologyReviewRequired)return 'METHODOLOGY_REVIEW_REQUIRED';
 if(treatmentReviewRequired)return 'TREATMENT_REVIEW_REQUIRED';
 if(treatment?.status==='ACCEPTED'&&acceptanceReviewDue)return 'ACCEPTANCE_REVIEW_DUE';
 return 'CURRENT';
}
export function assessmentInput(body, methodology = METHOD, asset = null) {
 return {...evaluate(body.likelihood,body.impact,{methodology,asset}),method_name:METHOD_NAME,likelihood:body.likelihood,impact:body.impact,likelihood_reason:text(body.likelihood_reason),impact_reason:text(body.impact_reason),controls_reason:text(body.controls_reason),evidence_references:body.evidence_references==null||body.evidence_references===''?'':text(body.evidence_references,1000),asset_version:version(body.asset_version)};
}
export function treatmentInput(body) {
 if(!uuid(body.assessment_id)||!Number.isSafeInteger(body.treatment_version)||body.treatment_version<0)throw new KernelError(400,'INVALID_TREATMENT_VERSION','مرجع التقييم أو نسخة المعالجة غير صالحة.');
 if(!treatmentStatuses.includes(body.status))throw new KernelError(400,'INVALID_TREATMENT_STATUS','اختر حالة المعالجة.');
 const review_on=body.review_on===undefined||body.review_on===null||body.review_on===''?null:body.review_on;
 if(review_on!==null&&(typeof review_on!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(review_on)||!Number.isFinite(Date.parse(review_on))||new Date(review_on).toISOString().slice(0,10)!==review_on))throw new KernelError(400,'INVALID_REVIEW_DATE','تاريخ المراجعة غير صالح.');
 const rationale=text(body.rationale,500);
 const residual=residualAssessment(body);
 if(body.status==='ACCEPTED'&&rationale.length<acceptancePolicy.min_rationale_length)throw new KernelError(400,'ACCEPTANCE_RATIONALE_REQUIRED','قبول الخطر يحتاج تعليلًا مسجلًا لا يقل عن 20 حرفًا يوضح سبب القبول ونطاقه.');
 if(body.status==='ACCEPTED'&&review_on===null)throw new KernelError(400,'ACCEPTANCE_REVIEW_REQUIRED','قبول الخطر يحتاج موعد مراجعة محددًا؛ القبول غير محدد المدة غير مسموح.');
 if(body.status==='ACCEPTED'&&review_on!==null&&reviewDue(review_on))throw new KernelError(400,'ACCEPTANCE_REVIEW_EXPIRED','يجب أن يكون موعد مراجعة القبول بعد اليوم بتوقيت الرياض.');
 if(['MITIGATED','ACCEPTED'].includes(body.status)&&residual.residual_level===null)throw new KernelError(400,'RESIDUAL_ASSESSMENT_REQUIRED','الادعاء بأن الخطر عولج أو قبوله يحتاج تقييم الخطر المتبقي بالاحتمال × الأثر.');
 return {asset_version:version(body.asset_version),assessment_id:body.assessment_id,treatment_version:body.treatment_version,owner:text(body.owner,120),status:body.status,control_description:text(body.control_description,500),residual_risk_description:text(body.residual_risk_description),review_on,rationale,...residual};
}
