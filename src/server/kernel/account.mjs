import { transaction, setActorScope, setTenantScope } from './db.mjs';
import { assertActiveAccount } from './service.mjs';
import { trialHome } from './self-service-trial.mjs';
import { derivedState } from '../trial/lifecycle.mjs';
import { KernelError } from './core.mjs';

const fields = 'id, status, requested_at, cancelled_at';
const asInstant = value => value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const publicRequest = row => row ? ({ id: row.id, status: row.status, requestedAt: asInstant(row.requested_at), cancelledAt: row.cancelled_at ? asInstant(row.cancelled_at) : null }) : null;

async function scoped(identity, work) {
  return transaction(async db => {
    await setActorScope(db, identity.userId);
    await assertActiveAccount(db, identity.userId);
    return work(db);
  });
}
async function latest(db, userId, activeOnly = false) {
  const { rows } = await db.query(`SELECT ${fields} FROM public.aigas_account_deletion_requests WHERE user_id=$1 ${activeOnly ? "AND status IN ('PENDING','PROCESSING')" : ''} ORDER BY requested_at DESC, id DESC LIMIT 1`, [userId]);
  return publicRequest(rows[0]);
}
export async function exportAccount(identity) {
  const memberships = await scoped(identity, async db => (await db.query(`SELECT m.tenant_id, t.name, m.role, m.created_at
    FROM public.aigas_memberships m JOIN public.aigas_tenants t ON t.id=m.tenant_id
    WHERE m.user_id=$1 ORDER BY m.created_at, m.tenant_id`, [identity.userId])).rows.map(row => ({ tenantId: row.tenant_id, name: row.name, role: row.role, joinedAt: asInstant(row.created_at) })));
  const trial = await trialHome(identity, null);
  const trialWorkspace = await scoped(identity, async db => {
    const { rows: [catalog] } = await db.query("SELECT to_regclass('public.aigas_trial_workspaces') IS NOT NULL AS available");
    if (!catalog.available) return null;
    const { rows: [workspace] } = await db.query(`SELECT tenant_id, state, started_at, expires_at,
      expiring_at, read_only_until, clock_timestamp() AS observed_at
      FROM public.aigas_trial_workspaces WHERE owner_user_id=$1`, [identity.userId]);
    if (!workspace) return null;
    await setTenantScope(db, workspace.tenant_id, identity.userId);
    const { rows: [consent] } = await db.query(`SELECT text_version, accepted_at FROM public.aigas_trial_consents
      WHERE tenant_id=$1 AND user_id=$2 ORDER BY accepted_at DESC LIMIT 1`, [workspace.tenant_id, identity.userId]);
    return {
      tenantId: workspace.tenant_id, status: derivedState(workspace, workspace.observed_at),
      startedAt: asInstant(workspace.started_at), expiresAt: asInstant(workspace.expires_at),
      readOnlyUntil: asInstant(workspace.read_only_until),
      consent: consent ? { version: consent.text_version, acceptedAt: asInstant(consent.accepted_at) } : null,
    };
  });
  return { contract: 'aigas-account-export-v1', exportedAt: new Date().toISOString(), identity: { userId: identity.userId }, memberships, trial: trial.tenantId ? trial : null, trialWorkspace };
}
export async function readDeletion(identity) {
  return scoped(identity, async db => ({ request: await latest(db, identity.userId) }));
}
export async function mutateDeletion(identity, body) {
  if (body.operation === 'cancel') {
    return scoped(identity, async db => {
      const { rows } = await db.query(`UPDATE public.aigas_account_deletion_requests SET status='CANCELLED', cancelled_at=now()
        WHERE user_id=$1 AND status='PENDING' RETURNING ${fields}`, [identity.userId]);
      if (!rows.length) throw new KernelError(409, 'DELETION_NOT_PENDING', 'لا يوجد طلب حذف معلّق يمكن إلغاؤه.');
      return { request: publicRequest(rows[0]), created: false, cancelled: true };
    });
  }
  try {
    return await scoped(identity, async db => {
      const existing = await latest(db, identity.userId, true);
      if (existing) return { request: existing, created: false, cancelled: false };
      const { rows } = await db.query(`INSERT INTO public.aigas_account_deletion_requests (user_id, reason) VALUES ($1,$2) RETURNING ${fields}`, [identity.userId, body.reason ?? null]);
      return { request: publicRequest(rows[0]), created: true, cancelled: false };
    });
  } catch (error) {
    if (error?.code !== '23505' || error?.constraint !== 'aigas_account_deletion_active_user') throw error;
    return scoped(identity, async db => {
      const request = await latest(db, identity.userId, true);
      if (!request) throw new KernelError(409, 'DELETION_STATE_CHANGED', 'تغيرت حالة الطلب؛ حدّث الصفحة وأعد المحاولة.');
      return { request, created: false, cancelled: false };
    });
  }
}
