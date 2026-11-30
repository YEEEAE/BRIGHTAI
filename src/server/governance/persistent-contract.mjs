import { z } from 'zod';

const ref = z.string().trim().min(3).max(255).regex(/^[\w.:/\-]+$/);
const unique = values => new Set(values).size === values.length;
const link = z.strictObject({ requirement: ref, control: ref, finding: ref, evidence: ref });
// A registry record is only meaningful when it names at least one capability and
// carries the requirement/control/finding/evidence chain a policy pack is assessed
// against. Duplicates are rejected so an approval cannot be padded by repetition.
const details = z.strictObject({
  kind: z.enum(['ASSET','MODEL','TOOL','VENDOR','GOVERNING_AGENT','THIRD_PARTY_AGENT','POLICY_PACK']),
  name: z.string().trim().min(2).max(120), ownerId: z.uuid(), mandate: z.string().trim().min(3).max(500),
  productSlug: z.enum(['kernel','firewall','risk-engine','human-gate','ledger','secure-chat']),
  capabilities: z.array(ref).min(1).max(30).refine(unique, 'Duplicate capability'),
  sourceReference: ref,
  links: z.array(link).min(1).max(30).refine(items => unique(items.map(item => item.requirement)), 'Duplicate requirement reference'),
});
export const registryMutationSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('create'), entry: details }),
  z.strictObject({ operation: z.literal('revise'), id: z.uuid(), expectedVersion: z.number().int().positive(), entry: details }),
  z.strictObject({ operation: z.literal('approve'), id: z.uuid(), version: z.number().int().positive(), expiresAt: z.iso.datetime({ offset: true }), reason: z.string().trim().min(3).max(500) }),
  z.strictObject({ operation: z.literal('revoke'), id: z.uuid(), version: z.number().int().positive(), reason: z.string().trim().min(3).max(500) }),
]);

