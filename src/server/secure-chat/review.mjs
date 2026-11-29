import { randomUUID } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { requireProductAccess } from '../kernel/access.mjs';
import { binding } from '../human-gate/core.mjs';
import { lockHumanGate, recordIntegratedReviewCreation } from '../human-gate/integration.mjs';

export async function createChatReview(db, identity, tenantId, run, checkpoint, correlation) {
  await requireProductAccess(db, identity, tenantId, 'human-gate', 'create');
  await lockHumanGate(db, tenantId);
  const policy = (await db.query('SELECT version,pending_minutes FROM public.aigas_hg_policies WHERE tenant_id=$1 AND enabled FOR SHARE',[tenantId])).rows[0];
  if (!policy) throw new KernelError(503,'HUMAN_GATE_NOT_CONFIGURED','سياسة المراجعة غير مهيأة.');
  const id = randomUUID();
  const payload = { checkpoint: checkpoint.approval_fingerprint, version: checkpoint.version, correlation };
  const digest = binding({ tenant_id: tenantId, requester_id: identity.userId, operation_type: 'SECURE_CHAT_RESUME',
    subject_ref: run.id, policy_version: policy.version, payload });
  await db.query(`INSERT INTO public.aigas_hg_requests
    (id,tenant_id,requester_id,title,description,reason,operation_scope,operation_type,subject_ref,payload,payload_digest,policy_version,provider_ref,expires_at)
    VALUES ($1,$2,$3,'استئناف Secure Chat','استئناف تشغيل متوقف','مراجعة مستقلة مطلوبة',
    'SECURE_CHAT_RESUME','SECURE_CHAT_RESUME',$4,$5,$6,$7,'aigas-kernel',least($8::timestamptz,clock_timestamp()+make_interval(mins=>$9)))`,
    [id,tenantId,identity.userId,run.id,payload,digest,policy.version,run.expires_at,policy.pending_minutes]);
  await recordIntegratedReviewCreation(db,identity,tenantId,id,policy.version);
  return id;
}
