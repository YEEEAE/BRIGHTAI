import assert from 'node:assert/strict';
import test from 'node:test';
import {
  effectiveAccess, entitlementGrantsAccess, labRoleForKernelRole, licensedLifecycle,
  LAB_PRODUCTS, productAccessMap, productEntitled,
} from '../src/server/trial/access.mjs';

// Pure acceptance matrix for the lab's access decision. No database, no
// browser clock: every case is resolved from server facts only.

test('a Kernel MEMBER is never promoted to the lab ADMIN role', () => {
  assert.equal(labRoleForKernelRole('OWNER'), 'ADMIN');
  assert.equal(labRoleForKernelRole('ADMIN'), 'ADMIN');
  assert.equal(labRoleForKernelRole('MEMBER'), 'ANALYST');
  assert.equal(labRoleForKernelRole('GUEST'), null);
  assert.equal(labRoleForKernelRole(null), null);
});

test('an active 48-hour trial grants write to the owner and read-only to a viewer', () => {
  const owner = effectiveAccess({ mode: 'TRIAL', role: 'ADMIN', state: 'active' });
  assert.equal(owner.mode, 'TRIAL');
  assert.equal(owner.source, 'TRIAL_48H');
  assert.equal(owner.can_write, true);
  assert.equal(owner.can_read, true);
  assert.equal(owner.can_export, true);

  const viewer = effectiveAccess({ mode: 'TRIAL', role: 'VIEWER', state: 'active' });
  assert.equal(viewer.can_write, false);
  assert.equal(viewer.can_read, true);
});

test('an expired trial can read and export but cannot write', () => {
  const expired = effectiveAccess({ mode: 'TRIAL', role: 'ADMIN', state: 'read_only_export' });
  assert.equal(expired.can_write, false);
  assert.equal(expired.can_read, true);
  assert.equal(expired.can_export, true);

  const purged = effectiveAccess({ mode: 'TRIAL', role: 'ADMIN', state: 'purged' });
  assert.equal(purged.can_read, false);
  assert.equal(purged.can_export, false);
});

test('an enterprise member keeps write regardless of any trial window', () => {
  const member = effectiveAccess({ mode: 'ENTERPRISE', role: 'ANALYST' });
  assert.equal(member.mode, 'ENTERPRISE');
  assert.equal(member.source, 'MEMBERSHIP');
  assert.equal(member.can_write, true);
  assert.equal(member.can_read, true);
  assert.equal(member.permissions.decide, false);
  assert.equal(member.permissions.manage, false);
});

test('a paying trial workspace is licensed and never expires on the 48-hour clock', () => {
  const paid = effectiveAccess({ mode: 'TRIAL', role: 'ADMIN', state: 'read_only_export', commercial: true });
  assert.equal(paid.mode, 'ENTERPRISE');
  assert.equal(paid.source, 'LICENSE');
  assert.equal(paid.can_write, true);
  assert.equal(paid.state, 'licensed');

  const lifecycle = licensedLifecycle(paid);
  assert.equal(lifecycle.state, 'licensed');
  assert.equal(lifecycle.remaining_ms, null);
  assert.equal(lifecycle.can_write, true);
});

test('a licence row grants access only inside its own valid window', () => {
  const now = Date.parse('2026-12-11T12:00:00Z');
  const base = { state: 'ACTIVE', starts_at: '2026-12-01T00:00:00Z', ends_at: '2027-01-01T00:00:00Z' };
  assert.equal(entitlementGrantsAccess(base, now), true);
  assert.equal(entitlementGrantsAccess({ ...base, state: 'SUSPENDED' }, now), false);
  assert.equal(entitlementGrantsAccess({ ...base, revoked_at: '2026-12-10T00:00:00Z' }, now), false);
  assert.equal(entitlementGrantsAccess({ ...base, starts_at: '2026-12-20T00:00:00Z' }, now), false);
  assert.equal(entitlementGrantsAccess({ ...base, ends_at: '2026-12-10T00:00:00Z' }, now), false);
  assert.equal(entitlementGrantsAccess({ ...base, ends_at: null }, now), true, 'perpetual');
  assert.equal(entitlementGrantsAccess(null, now), false);
});

test('no membership and no trial resolves to no access', () => {
  const none = effectiveAccess({ mode: 'NONE' });
  assert.equal(none.mode, 'NONE');
  assert.equal(none.can_read, false);
  assert.equal(none.can_write, false);
});

test('product access is independent: one licence never implies another', () => {
  const enterprise = productAccessMap({
    mode: 'ENTERPRISE',
    decisions: {
      firewall: { state: 'ENABLED', source: 'SUBSCRIPTION', reason: 'GRANTS_PRODUCT' },
      'risk-engine': { state: 'DISABLED', reason: 'NO_ACTIVE_ACCESS_SOURCE' },
    },
  });
  assert.equal(productEntitled(enterprise, 'firewall'), true);
  assert.equal(productEntitled(enterprise, 'risk-engine'), false);
  assert.equal(productEntitled(enterprise, 'secure-chat'), false, 'a missing decision is not access');
  assert.equal(enterprise['secure-chat'].reason, 'NO_DECISION');

  // A trial workspace is the approved exception: it carries all five products.
  const trial = productAccessMap({ mode: 'TRIAL' });
  assert.deepEqual(LAB_PRODUCTS.filter(slug => productEntitled(trial, slug)), [...LAB_PRODUCTS]);

  // No workspace means no product, even for a product named in a request.
  assert.equal(productEntitled(productAccessMap({ mode: 'NONE' }), 'firewall'), false);
});
