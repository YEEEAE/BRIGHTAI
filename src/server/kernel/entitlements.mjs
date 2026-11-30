import { isUuid } from './core.mjs';

// Commercial entitlement sources for the five independent products.
//
// Kernel is not a product here. It is the shared foundation and never owns a
// row, a licence or a separate fee. Each product has at most one current
// entitlement row, so activating or suspending one product never changes
// another and never forces a second purchase.
export const ENTITLEMENT_KINDS = Object.freeze(['SUBSCRIPTION', 'PERPETUAL', 'ON_PREMISE']);
export const ENTITLEMENT_STATES = Object.freeze(['PENDING', 'ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED']);
export const PRODUCT_SLUGS = Object.freeze(['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']);

const kindSet = new Set(ENTITLEMENT_KINDS);
const stateSet = new Set(ENTITLEMENT_STATES);
const productSet = new Set(PRODUCT_SLUGS);

const time = value => (value == null ? NaN : new Date(value).getTime());

// Pure derivation shared by the dashboard, the product guard and tests. A
// malformed row is NOT_CONFIGURED, never ACTIVE. A perpetual licence must have
// no end date; a term licence must have a real, ordered window. Expiry is
// computed from server time, never from a browser clock or a stored boolean.
export function entitlementState(row, now = Date.now()) {
  if (!row) return 'NOT_CONFIGURED';
  if (!kindSet.has(row.entitlement_kind) || !stateSet.has(row.state)) return 'NOT_CONFIGURED';
  if (!productSet.has(row.product_slug)) return 'NOT_CONFIGURED';
  if (row.revoked_at) return 'REVOKED';
  if (row.state === 'REVOKED') return 'REVOKED';
  if (row.state === 'SUSPENDED') return 'SUSPENDED';
  if (row.state === 'EXPIRED') return 'EXPIRED';
  const starts = time(row.starts_at);
  if (!Number.isFinite(starts)) return 'NOT_CONFIGURED';
  if (row.entitlement_kind === 'PERPETUAL') {
    if (row.ends_at != null) return 'NOT_CONFIGURED';
  } else {
    const ends = time(row.ends_at);
    if (!Number.isFinite(ends) || ends <= starts) return 'NOT_CONFIGURED';
    if (ends <= now) return 'EXPIRED';
  }
  if (starts > now) return 'PENDING';
  return row.state === 'PENDING' ? 'PENDING' : 'ACTIVE';
}

export function entitlementGrantsProduct(row, now = Date.now()) {
  return entitlementState(row, now) === 'ACTIVE';
}

const reasonFor = state => ({
  NOT_CONFIGURED: 'NO_APPROVED_LICENSE_ISSUER',
  PENDING: 'LICENCE_NOT_STARTED',
  SUSPENDED: 'LICENCE_SUSPENDED',
  EXPIRED: 'LICENCE_EXPIRED',
  REVOKED: 'LICENCE_REVOKED',
  ACTIVE: 'ENTITLED',
}[state] ?? 'LICENCE_STATE_UNKNOWN');

// The entitlement value itself never leaves the server. Only the presence of an
// owner decision reference is exposed as evidence.
export function entitlementAccess(row, now = Date.now()) {
  const state = entitlementState(row, now);
  return {
    kind: 'LICENSE',
    entitlementKind: kindSet.has(row?.entitlement_kind) ? row.entitlement_kind : null,
    state,
    grantsProduct: state === 'ACTIVE',
    reason: reasonFor(state),
    startsAt: row?.starts_at ?? null,
    endsAt: row?.ends_at ?? null,
    ownerDecisionReferencePresent: typeof row?.owner_decision_reference === 'string'
      && row.owner_decision_reference.trim().length >= 2,
    version: Number.isSafeInteger(row?.version) ? row.version : null,
  };
}

// Read-only projection for one tenant. Missing schema or a refused read is an
// empty list, never a fabricated entitlement.
export async function productEntitlements(db, tenantId, slug = null) {
  if (!isUuid(tenantId)) return [];
  let ready;
  try {
    ready = (await db.query("SELECT to_regclass('public.aigas_product_entitlements') IS NOT NULL AS ready")).rows[0]?.ready;
  } catch {
    return [];
  }
  if (!ready) return [];
  let rows;
  try {
    rows = (await db.query(`SELECT tenant_id,product_slug,entitlement_kind,state,starts_at,ends_at,
      owner_decision_reference,contract_reference IS NOT NULL AS contract_reference_present,
      suspended_at,revoked_at,version,clock_timestamp() AS checked_at
      FROM public.aigas_product_entitlements
      WHERE tenant_id=$1 AND ($2::text IS NULL OR product_slug=$2)
      ORDER BY product_slug`, [tenantId, slug])).rows;
  } catch (error) {
    if (['42P01', '42703', '42501'].includes(error?.code)) return [];
    throw error;
  }
  const now = Date.now();
  return rows.map(row => {
    const { owner_decision_reference, ...rest } = row;
    const projected = {
      ...rest,
      ownerDecisionReferencePresent: typeof owner_decision_reference === 'string'
        && owner_decision_reference.trim().length >= 2,
      entitlementState: entitlementState({ ...row, owner_decision_reference }, now),
    };
    return projected;
  });
}

export async function productEntitlement(db, tenantId, slug) {
  if (!productSet.has(slug)) return null;
  return (await productEntitlements(db, tenantId, slug))[0] ?? null;
}
