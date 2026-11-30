import test from 'node:test';
import assert from 'node:assert/strict';
import { entitlementAccess, entitlementState } from '../src/server/kernel/entitlements.mjs';
import { resolveProductAccess } from '../src/server/kernel/access.mjs';
import { entitlementPolicyGate } from '../src/server/kernel/policies.mjs';

const now = Date.now();
const iso = offset => new Date(now + offset).toISOString();

const entitlement = (overrides = {}) => ({
  tenant_id: '11111111-1111-4111-8111-111111111111',
  product_slug: 'firewall',
  entitlement_kind: 'SUBSCRIPTION',
  state: 'ACTIVE',
  starts_at: iso(-60_000),
  ends_at: iso(86_400_000),
  owner_decision_reference: 'OWNER-DECISION-1',
  suspended_at: null,
  revoked_at: null,
  version: 1,
  ...overrides,
});

test('entitlement state derives from the server clock and licence kind', () => {
  assert.equal(entitlementState(entitlement()), 'ACTIVE');
  assert.equal(entitlementState(entitlement({ starts_at: iso(60_000), ends_at: iso(120_000) })), 'PENDING');
  assert.equal(entitlementState(entitlement({ ends_at: iso(-1_000) })), 'EXPIRED');
  assert.equal(entitlementState(entitlement({ state: 'SUSPENDED', suspended_at: iso(-1_000) })), 'SUSPENDED');
  assert.equal(entitlementState(entitlement({ state: 'REVOKED', revoked_at: iso(-1_000) })), 'REVOKED');
  assert.equal(entitlementState(entitlement({ state: 'EXPIRED' })), 'EXPIRED');
  // A perpetual licence has no end date and is active immediately.
  assert.equal(entitlementState(entitlement({ entitlement_kind: 'PERPETUAL', ends_at: null })), 'ACTIVE');
  assert.equal(entitlementState(entitlement({ entitlement_kind: 'PERPETUAL', ends_at: iso(1_000) })), 'NOT_CONFIGURED');
  // A term licence without an end date is not a licence.
  assert.equal(entitlementState(entitlement({ ends_at: null })), 'NOT_CONFIGURED');
  // Kernel is never a product row.
  assert.equal(entitlementState(entitlement({ product_slug: 'kernel' })), 'NOT_CONFIGURED');
  assert.equal(entitlementState(null), 'NOT_CONFIGURED');
});

test('an active entitlement grants only its own product', () => {
  const firewall = resolveProductAccess({ storedStatus: 'ENABLED', grant: null, trial: null, entitlement: entitlement() });
  assert.equal(firewall.state, 'ENABLED');
  assert.equal(firewall.source, 'SUBSCRIPTION');
  assert.equal(firewall.license.state, 'ACTIVE');
  assert.equal(firewall.license.grantsProduct, true);
  assert.equal(firewall.license.ownerDecisionReferencePresent, true);

  // A different product has no entitlement row and stays disabled.
  const ledger = resolveProductAccess({ storedStatus: 'ENABLED', grant: null, trial: null, entitlement: null });
  assert.equal(ledger.state, 'DISABLED');
  assert.equal(ledger.grantsProduct, false);
  assert.equal(ledger.source, null);

  // Suspension and expiry are reported as their own source state.
  const suspended = resolveProductAccess({ storedStatus: 'ENABLED', grant: null, trial: null, entitlement: entitlement({ state: 'SUSPENDED', suspended_at: iso(-1_000) }) });
  assert.equal(suspended.state, 'DISABLED');
  assert.equal(suspended.reason, 'LICENSE_SUSPENDED');
  const expired = resolveProductAccess({ storedStatus: 'ENABLED', grant: null, trial: null, entitlement: entitlement({ ends_at: iso(-1_000) }) });
  assert.equal(expired.state, 'EXPIRED');
  assert.equal(expired.reason, 'LICENSE_EXPIRED');
  assert.equal(expired.expired.license, true);
  const revoked = resolveProductAccess({ storedStatus: 'ENABLED', grant: null, trial: null, entitlement: entitlement({ state: 'REVOKED', revoked_at: iso(-1_000) }) });
  assert.equal(revoked.state, 'REVOKED');
  assert.equal(revoked.reason, 'LICENSE_REVOKED');

  // A stored ENABLED toggle alone is still never access.
  const toggled = resolveProductAccess({ storedStatus: 'ENABLED', grant: null, trial: null, entitlement: null });
  assert.equal(toggled.grantsProduct, false);
  assert.equal(toggled.license.state, 'NOT_CONFIGURED');
});

test('a licence never bypasses a Kernel policy deny', () => {
  const license = entitlementAccess(entitlement());
  assert.equal(entitlementPolicyGate(license, { decision: 'ALLOW', action: 'ALLOW' }).allowed, true);
  const blocked = entitlementPolicyGate(license, { decision: 'BLOCK', action: 'DENY', reason: 'MANDATORY_BLOCK' });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'MANDATORY_BLOCK');
  const missing = entitlementPolicyGate(entitlementAccess(null), null);
  assert.equal(missing.allowed, false);
  assert.equal(missing.reason, 'NO_APPROVED_LICENSE_ISSUER');
});
