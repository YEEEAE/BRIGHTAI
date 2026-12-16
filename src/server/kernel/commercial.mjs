import { z } from 'zod';
import { products, KernelError } from './core.mjs';
import { PRODUCT_SLUGS, ENTITLEMENT_KINDS } from './entitlements.mjs';
import { setActorScope, transaction } from './db.mjs';

export const catalog = Object.freeze(PRODUCT_SLUGS.map(slug => {
  const { name, scope } = products.find(item => item.slug === slug);
  return Object.freeze({ slug, name, scope, licensing: ENTITLEMENT_KINDS,
    kernelIncluded: true, availability: 'CONTRACT_REQUIRED', automaticRenewal: false,
    automaticConversion: false, automaticCharge: false, independentProduct: true, separateKernelLicense: false });
}));
const reference = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{1,119}$/);
const line = { product: z.enum(PRODUCT_SLUGS), version: z.number().int().min(0).max(2147483646) };
const date = z.iso.datetime({ offset: true });
export const contractEvent = z.strictObject({
  eventId: z.uuid(), decision: reference, contract: reference,
  lines: z.array(z.discriminatedUnion('action', [
    z.strictObject({ ...line, action: z.literal('ACTIVATE'), kind: z.enum(ENTITLEMENT_KINDS),
      startsAt: date, endsAt: date.nullable() }),
    z.strictObject({ ...line, action: z.literal('RENEW'), endsAt: date }),
    z.strictObject({ ...line, action: z.enum(['SUSPEND','RESUME','EXPIRE','REVOKE']) }),
  ])).min(1).max(5),
});

export async function applyContract(identity, requested, body) {
  const parsed = contractEvent.safeParse(body);
  if (requested !== null || !parsed.success) throw new KernelError(400, 'INVALID_CONTRACT', 'تحقق من حقول العقد.');
  const { eventId, decision, contract, lines } = parsed.data;
  return transaction(async db => {
    await setActorScope(db, identity.userId);
    try {
      const { rows } = await db.query('SELECT public.aigas_apply_contract($1,$2,$3,$4) AS receipt',
        [eventId, decision, contract, JSON.stringify(lines)]);
      return { eventId, ...rows[0].receipt };
    } catch (error) {
      if (error.code === '42501') throw new KernelError(403, 'BILLING_OPERATOR_REQUIRED', 'تتطلب العملية تفويض إدارة العقود.');
      if (error.code === 'P0001') throw new KernelError(409, 'CONTRACT_CONFLICT', 'تعارض الحدث أو إصدار الترخيص أو حالته. راجع العقد قبل المحاولة.');
      if (['22023','23503','23514','22008','22007'].includes(error.code)) throw new KernelError(400, 'INVALID_CONTRACT', 'تعذر تطبيق بنود العقد.');
      throw error;
    }
  });
}
