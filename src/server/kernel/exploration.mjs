import { KernelError } from './core.mjs';

// Browse is the default. Product handlers still enforce roles, ownership and policy.
export const EXPLORATION_CAPABILITIES = Object.freeze({
 firewall: Object.freeze(['dashboard']),
 ledger: Object.freeze(['list']),
 'human-gate': Object.freeze(['list']),
 'risk-engine': Object.freeze(['list','actions','history','revisions','treatments']),
 'secure-chat': Object.freeze(['browse']),
});
export const explorationOperationsExtended = () => process.env.AIGAS_TRIAL_OPERATIONS === 'extended';
const extended = Object.freeze({
 firewall: Object.freeze(['evaluate','enforce']),
 ledger: Object.freeze(['detail','verify']),
 'human-gate': Object.freeze(['create','decide','cancel']),
 'risk-engine': Object.freeze(['create','update','assess','save-treatment']),
 // Provider dispatch and standalone agents require separate approval.
 'secure-chat': Object.freeze([]),
});

export function explorationOperations(slug) {
 if (!Object.hasOwn(EXPLORATION_CAPABILITIES, slug)) return [];
 const browse = EXPLORATION_CAPABILITIES[slug];
 return explorationOperationsExtended() ? [...browse, ...extended[slug]] : browse;
}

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
 if (!explorationOperations(slug).includes(operation)) {
  denied(403,'EXPLORATION_CAPABILITY_DENIED',slug,'هذه العملية غير متاحة ضمن صلاحيات التجربة.');
 }
 // Charge inside the caller's transaction. A rollback also rolls back the debit.
 const result=(await db.query('SELECT allowed,reason FROM public.aigas_exploration_consume($1,$2)',[tenantId,slug])).rows[0];
 if(result?.reason==='TRIAL_DEPENDENCIES_UNAVAILABLE')denied(503,result.reason,slug,'خدمة التجربة غير مهيأة لهذا المنتج.');
 if(!result?.allowed)denied(result?.reason==='EXPLORATION_QUOTA_EXCEEDED'?429:403,result?.reason??'EXPLORATION_UNAVAILABLE',slug,'انتهت نافذة الاستكشاف أو حصتها؛ راجع مسؤول المؤسسة.');
 return true;
}
