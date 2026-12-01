// Invitation read-model, kept in its own module with no imports so the Kernel
// module graph has no cycle: service.mjs (tenantMembers) and administration.mjs
// (invitation actions) both read it, and neither has to import the other to do so.
// The caller supplies the transaction handle; this module never opens a connection
// and never mutates state.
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
