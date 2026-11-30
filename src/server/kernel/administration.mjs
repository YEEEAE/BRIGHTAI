import { randomUUID } from 'node:crypto';
import { lockGovernance, transaction, setActorScope } from './db.mjs';
import { productGrants, resolveProductAccess } from './access.mjs';
import { trialProductAccess } from './trial.mjs';
import { productEntitlement, ENTITLEMENT_KINDS } from './entitlements.mjs';
import { tenantGuard, memberships, audit, enforceWorkspaceSso } from './service.mjs';
import { KernelError, requireRole, products, isUuid } from './core.mjs';
import { exact, uuid } from './http.mjs';
const auditContext = () => ({ correlationId: randomUUID() });
export async function adminScope(db, identity, requested, roles = ['OWNER','ADMIN']) {
  if (!requested) throw new KernelError(400, 'WORKSPACE_REQUIRED', 'حدد المؤسسة قبل تنفيذ العملية.');
  const scope = await tenantGuard(identity, uuid(requested), db);
  requireRole(scope.tenant, roles);
  const member = (await db.query('SELECT role FROM public.aigas_lock_member($1,$2)', [scope.tenant.tenant_id, identity.userId])).rows[0];
  requireRole(member, roles);
  return scope;
}
export async function updateProduct(identity, requested, body) {
  exact(body, ['slug','status','version']);
  if (!products.some(p => p.slug === body.slug) || !['FOUNDATION','ENABLED','DISABLED'].includes(body.status) || !Number.isSafeInteger(body.version) || body.version < 1) throw new KernelError(400, 'INVALID_PRODUCT', 'اختر منتجًا وحالة صحيحة وحدّث البيانات.');
  return transaction(async db => {
    const { tenant } = await adminScope(db, identity, requested, ['OWNER']);
    let decision = { grantsProduct: false, source: null, administrative: { state: 'NOT_APPROVED' }, trial: { state: 'NOT_CONFIGURED' } };
    if (body.status === 'ENABLED') {
      const stored = (await db.query('SELECT status FROM public.aigas_product_access WHERE tenant_id=$1 AND product_slug=$2 FOR SHARE', [tenant.tenant_id, body.slug])).rows[0]?.status ?? null;
      const grant = (await productGrants(db, tenant.tenant_id, body.slug))[0];
      const trial = await trialProductAccess(db, tenant.tenant_id, body.slug);
      const entitlement = await productEntitlement(db, tenant.tenant_id, body.slug);
      // One shared decision with the dashboard and the product guard. The toggle is
      // not a commercial licence; it needs one explicit active source and never
      // creates a subscription, a trial, a perpetual licence or a paid charge.
      decision = resolveProductAccess({ storedStatus: stored, grant, trial, entitlement });
      if (!decision.grantsProduct) throw new KernelError(403, 'APPROVAL_REQUIRED', 'يلزم قرار إتاحة إداري ساري أو استحقاق تجربة 48 ساعة أو ترخيص منتج معتمد مفعّل؛ طلب التجربة أو الموافقة وحدها لا يفعّل المنتج ولا ينشئ اشتراكًا أو ترخيصًا.');
    }
    const result = await db.query('UPDATE public.aigas_product_access SET status=$3,version=version+1,updated_at=clock_timestamp() WHERE tenant_id=$1 AND product_slug=$2 AND version=$4 RETURNING status,version', [tenant.tenant_id, body.slug, body.status, body.version]);
    if (!result.rowCount) throw new KernelError(409, 'STALE_PRODUCT', 'تغيرت حالة المنتج؛ حدّث اللوحة قبل إعادة المحاولة.');
    await audit(db, identity, tenant.tenant_id, `kernel.product.${body.slug}.${body.status.toLowerCase()}`, auditContext());
    return { persisted: true, ...result.rows[0], accessSource: decision.source, administrativeState: decision.administrative.state, trialState: decision.trial.state, licenseState: decision.license.state };
  });
}

// Operator-only licence lifecycle. It is not exposed as a tenant self-service
// action: the reviewed database function requires an active named operator from
// the same roster used by the trial channel. It never creates a charge, invoice
// or renewal, and it touches exactly one product row.
export async function setProductEntitlement(identity, body) {
  const allowed = ['operation','tenantId','productSlug','kind','ownerDecisionRef','contractRef','startsAt','endsAt','reason'];
  if (!body || typeof body !== 'object' || Object.keys(body).some(key => !allowed.includes(key))) {
    throw new KernelError(400, 'INVALID_BODY', 'حقول الطلب غير مسموحة.');
  }
  const operations = ['ACTIVATE','SUSPEND','RESUME','EXPIRE','REVOKE'];
  if (!operations.includes(body.operation)) throw new KernelError(400, 'INVALID_OPERATION', 'عملية الترخيص غير مدعومة.');
  if (!isUuid(body.tenantId)) throw new KernelError(400, 'INVALID_WORKSPACE', 'حدد مؤسسة صالحة.');
  if (!products.some(product => product.slug === body.productSlug)) throw new KernelError(400, 'INVALID_PRODUCT', 'المنتج غير معروف.');
  if (!ENTITLEMENT_KINDS.includes(body.kind)) throw new KernelError(400, 'INVALID_LICENSE_KIND', 'نوع الترخيص غير معتمد.');
  const ownerRef = typeof body.ownerDecisionRef === 'string' ? body.ownerDecisionRef.trim() : '';
  if (ownerRef.length < 2 || ownerRef.length > 120) throw new KernelError(400, 'OWNER_DECISION_REQUIRED', 'مرجع قرار المالك مطلوب لتفعيل أو تعليق أو إنهاء الترخيص.');
  const contractRef = body.contractRef == null ? null : String(body.contractRef).trim();
  if (contractRef !== null && (contractRef.length < 2 || contractRef.length > 120)) throw new KernelError(400, 'INVALID_CONTRACT_REFERENCE', 'مرجع العقد غير صالح.');
  const reason = body.reason == null ? null : String(body.reason).trim();
  if (reason !== null && (reason.length < 3 || reason.length > 500)) throw new KernelError(400, 'INVALID_REASON', 'سبب الإجراء غير صالح.');
  const parse = value => {
    if (value == null) return null;
    const at = new Date(value);
    if (!Number.isFinite(at.getTime())) throw new KernelError(400, 'INVALID_LICENSE_WINDOW', 'تاريخ نافذة الترخيص غير صالح.');
    return at.toISOString();
  };
  const starts = body.operation === 'ACTIVATE' ? parse(body.startsAt) : null;
  const ends = body.operation === 'ACTIVATE' ? parse(body.endsAt) : null;
  return transaction(async db => {
    await setActorScope(db, identity.userId);
    try {
      const row = (await db.query(`SELECT state,version,starts_at,ends_at
        FROM public.aigas_set_product_entitlement($1,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz,$9)`,
        [body.tenantId, body.productSlug, body.operation, body.kind, ownerRef, contractRef, starts, ends, reason])).rows[0];
      return { persisted: true, tenantId: body.tenantId, productSlug: body.productSlug, ...row };
    } catch (error) {
      if (error?.code === '42501' && error?.constraint === 'OPERATOR_REQUIRED') throw new KernelError(403, 'OPERATOR_REQUIRED', 'هذه القناة للمشغلين المعتمدين فقط.');
      if (error?.code === '42501') throw new KernelError(403, 'OPERATOR_REQUIRED', 'هذه القناة للمشغلين المعتمدين فقط.');
      if (error?.code === 'P0001') throw new KernelError(409, 'LICENSE_TRANSITION_NOT_ALLOWED', 'لا يمكن تنفيذ هذا الانتقال في الحالة الحالية للترخيص.');
      if (error?.code === '22023') throw new KernelError(400, 'INVALID_LICENSE', 'بيانات الترخيص غير صالحة.');
      if (error?.code === '42P01' || error?.code === '42883') throw new KernelError(503, 'LICENSE_SCHEMA_UNAVAILABLE', 'ترحيل تراخيص المنتجات غير مطبق على هذه البيئة.');
      throw error;
    }
  });
}
export async function manageMember(identity, requested, body) {
  if (!['set-role', 'revoke'].includes(body.operation)) throw new KernelError(400, 'INVALID_OPERATION', 'عملية العضوية غير مدعومة.');
  if (body.operation === 'set-role') {
    exact(body, ['operation','userId','role']); uuid(body.userId);
    if (!['ADMIN','MEMBER'].includes(body.role)) throw new KernelError(400, 'INVALID_ROLE', 'الدور المطلوب غير مسموح.');
  } else { exact(body, ['operation','userId']); uuid(body.userId); }
  return transaction(async db => {
    if (!requested) throw new KernelError(400, 'WORKSPACE_REQUIRED', 'حدد المؤسسة قبل تنفيذ العملية.');
    // Self-service role and membership changes are rejected before any row lookup.
    // Under the NOBYPASSRLS runtime role the UPDATE policy hides the actor's own row,
    // so a self-revoke would otherwise be reported as a false "unchanged" success.
    if (body.userId === identity.userId) throw new KernelError(409, body.operation === 'revoke' ? 'SELF_REVOCATION_REJECTED' : 'SELF_ROLE_CHANGE_REJECTED', body.operation === 'revoke' ? 'لا يمكن سحب عضويتك من هذه الشاشة. اطلب من مالك آخر إدارة عضويتك.' : 'لا يمكنك تغيير دورك بنفسك. اطلب من مالك أو مدير آخر إدارة دورك.');
    const scope = await tenantGuard(identity, uuid(requested), db);
    const tenant = scope.tenant;
    if (!tenant) throw new KernelError(403, 'FORBIDDEN', 'ليس لديك عضوية في المؤسسة المحددة.');
    await lockGovernance(db, tenant.tenant_id);
    // Lock tenant before member rows so concurrent changes serialize without stale authority.
    await db.query('SELECT id FROM public.aigas_tenants WHERE id=$1 FOR UPDATE', [tenant.tenant_id]);
    // The actor row is locked through the reviewed SECURITY DEFINER helper: the runtime
    // role may read its own membership but must not need UPDATE rights on it.
    const actor = (await db.query('SELECT role FROM public.aigas_lock_member($1,$2)', [tenant.tenant_id, identity.userId])).rows[0];
    requireRole(actor, ['OWNER','ADMIN']);
    const target = (await db.query('SELECT role FROM public.aigas_memberships WHERE tenant_id=$1 AND user_id=$2 FOR UPDATE', [tenant.tenant_id, body.userId])).rows[0];
    if (!target && body.operation === 'revoke') return { persisted: true, unchanged: true };
    if (!target) throw new KernelError(404, 'MEMBER_NOT_FOUND', 'العضوية غير موجودة أو سبق سحبها.');
    // Roles are never self-edited: a second authorized actor is required.
    if (body.operation === 'set-role' && body.userId === identity.userId) throw new KernelError(409, 'SELF_ROLE_CHANGE_REJECTED', 'لا يمكنك تغيير دورك بنفسك. اطلب من مالك أو مدير آخر إدارة دورك.');
    if (target.role === 'OWNER' && actor.role !== 'OWNER') throw new KernelError(403, 'OWNER_PROTECTED', 'لا يحق للمدير تغيير صلاحية المالك.');
    if (body.operation === 'revoke') {
      if (body.userId === identity.userId) throw new KernelError(409, 'SELF_REVOCATION_REJECTED', 'لا يمكن سحب عضويتك من هذه الشاشة. اطلب من مالك آخر إدارة عضويتك.');
      if (target.role === 'OWNER') {
        const owners = (await db.query("SELECT count(*)::int AS count FROM public.aigas_memberships WHERE tenant_id=$1 AND role='OWNER'", [tenant.tenant_id])).rows[0].count;
        if (owners <= 1) throw new KernelError(409, 'LAST_OWNER_REQUIRED', 'لا يمكن سحب آخر عضوية مالك للمؤسسة.');
      }
      await audit(db, identity, tenant.tenant_id, 'kernel.member.revoked', auditContext());
      const hierarchyReady=(await db.query("SELECT to_regclass('public.aigas_department_memberships') IS NOT NULL AND to_regclass('public.aigas_department_events') IS NOT NULL AS ready")).rows[0].ready;
      if (hierarchyReady) {
        const departments=(await db.query("UPDATE public.aigas_department_memberships SET status='REVOKED' WHERE tenant_id=$1 AND user_id=$2 AND status='ACTIVE' RETURNING department_id",[tenant.tenant_id,body.userId])).rows;
        for (const row of departments) await db.query("INSERT INTO public.aigas_department_events(id,tenant_id,department_id,actor_user_id,subject_user_id,action,reason) VALUES(gen_random_uuid(),$1,$2,$3,$4,'MEMBER_REVOKED','سُحبت عضوية Kernel؛ أوقفت عضوية الإدارة التابعة.')",[tenant.tenant_id,row.department_id,identity.userId,body.userId]);
      }
      const delegationsReady=(await db.query("SELECT to_regclass('public.aigas_policy_delegations') IS NOT NULL AS ready")).rows[0].ready;
      if (delegationsReady) await db.query("UPDATE public.aigas_policy_delegations SET revoked_at=clock_timestamp(),revoke_reason='سُحبت عضوية Kernel.' WHERE tenant_id=$1 AND delegate_user_id=$2 AND revoked_at IS NULL",[tenant.tenant_id,body.userId]);
      await db.query('DELETE FROM public.aigas_memberships WHERE tenant_id=$1 AND user_id=$2', [tenant.tenant_id, body.userId]);
      return { persisted: true };
    }
    if (actor.role !== 'OWNER' && (target.role === 'OWNER' || body.role === 'ADMIN')) throw new KernelError(403, 'OWNER_REQUIRED', 'ترقية الأعضاء إلى مدير من صلاحية المالك فقط.');
    if (target.role === 'OWNER' && body.role !== 'OWNER') {
      const owners = (await db.query("SELECT count(*)::int AS count FROM public.aigas_memberships WHERE tenant_id=$1 AND role='OWNER'", [tenant.tenant_id])).rows[0].count;
      if (owners <= 1) throw new KernelError(409, 'LAST_OWNER_REQUIRED', 'يجب أن يبقى مالك واحد على الأقل.');
    }
    if (target.role === body.role) return { persisted: true, unchanged: true };
    await db.query('UPDATE public.aigas_memberships SET role=$3 WHERE tenant_id=$1 AND user_id=$2', [tenant.tenant_id, body.userId, body.role]);
    if (target.role==='ADMIN' && body.role!=='ADMIN') {
      const delegationsReady=(await db.query("SELECT to_regclass('public.aigas_policy_delegations') IS NOT NULL AS ready")).rows[0].ready;
      if (delegationsReady) await db.query("UPDATE public.aigas_policy_delegations SET revoked_at=clock_timestamp(),revoke_reason='تغير دور العضو من ADMIN.' WHERE tenant_id=$1 AND delegate_user_id=$2 AND revoked_at IS NULL",[tenant.tenant_id,body.userId]);
    }
    await audit(db, identity, tenant.tenant_id, 'kernel.member.role_changed', auditContext());
    return { persisted: true, role: body.role };
  });
}
export async function invitationState(db, identity, tenant) {
  const ready = (await db.query("SELECT to_regclass('public.aigas_auth_organizations') IS NOT NULL AND to_regclass('public.aigas_member_invitations') IS NOT NULL AS ready")).rows[0].ready;
  if (!ready) return { available: false, canLink: false, reason: 'الدعوات معلّقة حتى تطبيق ترحيل إدارة Kernel على بيئة معتمدة.', invitations: [] };
  const mapping = (await db.query('SELECT organization_id FROM public.aigas_auth_organizations WHERE tenant_id=$1', [tenant.tenant_id])).rows[0];
  if (!mapping) return { available: false, canLink: tenant.role === 'OWNER', reason: 'لم تُربط مؤسسة Neon Auth بعد. المالك يستطيع ربط مؤسسة ينشئها بحسابه؛ لا تُستورد أدوار Auth إلى Kernel.', invitations: [] };
  const native = (await db.query('SELECT role FROM neon_auth.member WHERE "organizationId"=$1 AND "userId"=$2', [mapping.organization_id, identity.userId])).rows[0];
  const available = ['OWNER','ADMIN'].includes(tenant.role) && ['owner','admin'].includes(native?.role);
  const invitations = ['OWNER','ADMIN'].includes(tenant.role) ? (await db.query(`SELECT i.id,i.email,i.status,i."expiresAt" AS expires_at,k.accepted_at FROM public.aigas_member_invitations k JOIN neon_auth.invitation i ON i.id=k.invitation_id WHERE k.tenant_id=$1 ORDER BY k.created_at DESC LIMIT 30`, [tenant.tenant_id])).rows.map(row => {
    // Cancellation is a provider action confirmed by the server; only a pending, unaccepted
    // invitation that Kernel actually registered can be offered here.
    const status = row.status === 'pending' && new Date(row.expires_at) <= new Date() ? 'expired' : row.status;
    return { ...row, status, canCancel: status === 'pending' && !row.accepted_at };
  }) : [];
  return { available, canLink: false, organizationId: available ? mapping.organization_id : null, invitations, reason: available ? 'دعوة بدور عضو فقط. تُتابع داخل Kernel؛ إرسال البريد غير مؤكد، وإلغاء الدعوة يتم من هنا أو من Neon Auth.' : 'الدعوة تتطلب OWNER/ADMIN في Kernel وصلاحية دعوة لدى مؤسسة Auth المرتبطة.' };
}
export async function incomingInvitations(identity) {
  return transaction(async db => {
    await memberships(identity.userId, db);
    const ready = (await db.query("SELECT to_regprocedure('public.aigas_list_workspace_invitations()') IS NOT NULL AS ready")).rows[0].ready;
    if (!ready) return { invitations: [], available: false };
    const { rows } = await db.query('SELECT * FROM public.aigas_list_workspace_invitations()');
    return { invitations: rows, available: true };
  });
}

const invitationErrors = {
  INVALID_INVITATION: [403, 'الدعوة غير متاحة.'],
  IDENTITY_NOT_VERIFIED: [403, 'وثّق بريدك الإلكتروني لقبول الدعوة.'],
  INVITATION_ALREADY_CONSUMED: [403, 'سبق اعتماد الدعوة ثم سُحبت العضوية. اطلب دعوة جديدة.'],
  INVITATION_EXPIRED: [410, 'انتهت مدة الدعوة. اطلب دعوة جديدة.'],
  INVITATION_REVOKED: [403, 'أُلغيت الدعوة أو رُفضت. لم تُمنح عضوية.'],
  INVITER_AUTHORITY_REVOKED: [403, 'لم تعد صلاحية الداعي تسمح بإنهاء العضوية.'],
  INVITATION_NOT_ACCEPTED: [409, 'أكمل قبول الدعوة لدى Auth بالبريد الموثّق. لم تُمنح عضوية.'],
};

export async function manageInvitation(identity, requested, body) {
  if (body.operation === 'accept') {
    exact(body, ['operation','invitationId']); uuid(body.invitationId);
    return transaction(async db => {
      await memberships(identity.userId, db);
      try {
        const { rows: [accepted] } = await db.query(
          'SELECT * FROM public.aigas_accept_workspace_invitation_v2($1)', [body.invitationId],
        );
        await enforceWorkspaceSso(db, identity, accepted.workspace_id);
        const result = { persisted: true, tenantId: accepted.workspace_id, role: accepted.membership_role };
        return accepted.idempotent ? { ...result, idempotent: true } : result;
      } catch (error) {
        if (error.code === '42501' && Object.hasOwn(invitationErrors, error.constraint)) {
          const [status, message] = invitationErrors[error.constraint];
          throw new KernelError(status, error.constraint, message);
        }
        if (error.code === '42883') throw new KernelError(503, 'INVITATION_BOOTSTRAP_REQUIRED', 'يلزم تطبيق ترحيل قبول الدعوات. لم تُمنح أي عضوية.');
        throw error;
      }
    });
  }
  if (body.operation === 'cancel') {
    exact(body, ['operation','invitationId']); uuid(body.invitationId);
    return transaction(async db => {
      const { tenant } = await adminScope(db, identity, requested, ['OWNER','ADMIN']);
      const record = (await db.query('SELECT accepted_at,accepted_by FROM public.aigas_member_invitations WHERE invitation_id=$1 AND tenant_id=$2 FOR UPDATE', [body.invitationId, tenant.tenant_id])).rows[0];
      if (!record) throw new KernelError(404, 'INVITATION_NOT_FOUND', 'الدعوة غير مسجلة لهذه المؤسسة.');
      if (record.accepted_at || record.accepted_by) throw new KernelError(409, 'INVITATION_ALREADY_ACCEPTED', 'الدعوة مقبولة؛ لا يمكن إلغاؤها من هذه الشاشة.');
      // The browser performs the provider cancellation. The server only records it after
      // reading the real provider state for this tenant's mapped organization; a pending
      // invitation is never treated as canceled.
      const provider = (await db.query(`SELECT i.status FROM neon_auth.invitation i
        JOIN public.aigas_auth_organizations o ON o.organization_id=i."organizationId" AND o.tenant_id=$2
        WHERE i.id=$1`, [body.invitationId, tenant.tenant_id])).rows[0];
      if (!provider || provider.status !== 'canceled') throw new KernelError(409, 'CANCELLATION_NOT_CONFIRMED', 'لم يؤكد Auth إلغاء الدعوة. ألغِها من إدارة الدعوات ثم أعد المحاولة.');
      await audit(db, identity, tenant.tenant_id, 'kernel.invitation.canceled', auditContext());
      return { persisted: true, status: 'canceled' };
    });
  }
  return transaction(async db => {
    const { tenant } = await adminScope(db, identity, requested, body.operation === 'link' ? ['OWNER'] : ['OWNER','ADMIN']);
    if (body.operation === 'link') {
      exact(body, ['operation','organizationId']); uuid(body.organizationId);
      const owner = (await db.query(`SELECT o.id FROM neon_auth.organization o JOIN neon_auth.member m ON m."organizationId"=o.id WHERE o.id=$1 AND m."userId"=$2 AND m.role='owner'`, [body.organizationId, identity.userId])).rows[0];
      if (!owner) throw new KernelError(403, 'AUTH_OWNER_REQUIRED', 'يلزم أن تكون مالك مؤسسة Auth المراد ربطها.');
      const inserted = await db.query('INSERT INTO public.aigas_auth_organizations(tenant_id,organization_id,linked_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING tenant_id', [tenant.tenant_id, body.organizationId, identity.userId]);
      if (!inserted.rowCount) throw new KernelError(409, 'ALREADY_LINKED', 'المؤسسة مرتبطة مسبقًا؛ حدّث الأعضاء.');
      await audit(db, identity, tenant.tenant_id, 'kernel.auth.linked', auditContext());
      return { persisted: true };
    }
    if (body.operation !== 'register') throw new KernelError(400, 'INVALID_OPERATION', 'عملية الدعوة غير مدعومة.');
    exact(body, ['operation','invitationId']); uuid(body.invitationId);
    const valid = (await db.query(`SELECT i.id FROM neon_auth.invitation i JOIN public.aigas_auth_organizations o ON o.organization_id=i."organizationId" JOIN neon_auth.member m ON m."organizationId"=o.organization_id AND m."userId"=$2 WHERE i.id=$1 AND o.tenant_id=$3 AND i."inviterId"=$2 AND i.role='member' AND i.status='pending' AND i."expiresAt">now() AND m.role IN ('owner','admin')`, [body.invitationId, identity.userId, tenant.tenant_id])).rows[0];
    if (!valid) throw new KernelError(403, 'INVALID_INVITATION', 'لا توجد دعوة معلقة صحيحة من حسابك بدور عضو للمؤسسة المحددة.');
    const result = await db.query('INSERT INTO public.aigas_member_invitations(invitation_id,tenant_id,invited_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING invitation_id', [body.invitationId, tenant.tenant_id, identity.userId]);
    if (result.rowCount) await audit(db, identity, tenant.tenant_id, 'kernel.invitation.created', auditContext());
    return { persisted: true, delivery: 'NOT_CONFIRMED' };
  });
}
