import { KernelError } from './core.mjs';

// Fixed server-owned operations. No outgoing AI, writes or execution permits.
// Owner switch: AIGAS_TRIAL_OPERATIONS=extended widens the trial to every
// operation its granted quota allows (100 units per product by default). The
// default stays browse-only, so nothing changes until the operator opts in on a
// chosen environment. The quota, the 48-hour window and the server-side
// entitlement check still apply in both modes.
export const EXPLORATION_CAPABILITIES = Object.freeze({
 firewall: Object.freeze(['dashboard']),
 ledger: Object.freeze(['list']),
 'human-gate': Object.freeze(['list']),
 'risk-engine': Object.freeze(['list','actions','history','revisions','treatments']),
 'secure-chat': Object.freeze(['browse']),
});
export const explorationOperationsExtended = () => process.env.AIGAS_TRIAL_OPERATIONS === 'extended';
export async function explorationGrants(db, tenantId) {
 const exists=(await db.query("SELECT to_regclass('public.aigas_exploration_grants') IS NOT NULL AS ready")).rows[0]?.ready;
 if(!exists)return [];
 return (await db.query(`SELECT product_slug,starts_at,ends_at,limit_units,used,
 revoked_at IS NULL AND starts_at<=clock_timestamp() AND ends_at>clock_timestamp() AS active
 FROM public.aigas_exploration_grants WHERE tenant_id=$1`,[tenantId])).rows;
}
export async function selfServiceAccessState(db, tenantId) {
 const { state } = (await db.query('SELECT public.aigas_self_service_access_state($1) AS state', [tenantId])).rows[0];
 return state;
}
function denied(status,code,slug,message) {
 // Internal structured refusal record. No token, identity, tenant or content.
 process.stderr.write(`${JSON.stringify({event:'exploration.denied',product:slug,code,at:new Date().toISOString()})}\n`);
 throw new KernelError(status,code,message);
}
export async function requireExploration(db, tenantId, slug, operation) {
 const grants=await explorationGrants(db,tenantId);
 const grant=grants.find(row=>row.product_slug===slug);
 if(!grant)return false;
 // The operation allowlist is the throttle. In extended mode the granted quota
 // becomes the throttle instead, so a trial can perform real product work while
 // every call still consumes a unit and stops at the cap.
 if(!explorationOperationsExtended()&&!EXPLORATION_CAPABILITIES[slug]?.includes(operation))denied(403,'EXPLORATION_CAPABILITY_DENIED',slug,'منحة الاستكشاف تسمح بالتصفح فقط؛ هذه العملية تحتاج قرار إتاحة مستقل.');
 const result=(await db.query('SELECT allowed,reason FROM public.aigas_exploration_consume($1,$2)',[tenantId,slug])).rows[0];
 if(result?.reason==='TRIAL_DEPENDENCIES_UNAVAILABLE')denied(503,result.reason,slug,'خدمة التجربة غير مهيأة لهذا المنتج.');
 if(!result?.allowed)denied(result?.reason==='EXPLORATION_QUOTA_EXCEEDED'?429:403,result?.reason??'EXPLORATION_UNAVAILABLE',slug,'انتهت نافذة الاستكشاف أو حصتها؛ راجع مسؤول المؤسسة.');
 return true;
}
