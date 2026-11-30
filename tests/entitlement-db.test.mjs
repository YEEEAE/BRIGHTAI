import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

// Disposable localhost PG18 only. Skips when the explicit fixture is absent.
const url = localDatabaseUrl('KERNEL_ENTITLEMENT_TEST_DATABASE_URL');

test('product entitlements: independent lifecycle, RLS isolation and no Kernel row', { skip: !url }, async () => {
  const owner = new pg.Pool({ connectionString: url, max: 4 });
  const runtimeUrl = new URL(url);
  runtimeUrl.username = 'aigas_app_login';
  const runtime = new pg.Pool({ connectionString: runtimeUrl.href, max: 4, options: '-c role=aigas_runtime' });
  try {
    await installSchema(owner);
    const ids = {
      owner: randomUUID(), member: randomUUID(), outsider: randomUUID(), operator: randomUUID(),
    };
    for (const [key, id] of Object.entries(ids)) {
      await owner.query('INSERT INTO neon_auth."user"(id,name,email) VALUES($1,$2,$3)', [id, `Synthetic ${key}`, `${key}@example.test`]);
    }
    const a = randomUUID(), b = randomUUID();
    await owner.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Synthetic A'),($2,'Synthetic B')", [a, b]);
    await owner.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER'),($1,$3,'MEMBER'),($4,$5,'OWNER')", [a, ids.owner, ids.member, b, ids.outsider]);
    await owner.query("INSERT INTO aigas_trial_operators(user_id,status,approval_reference) VALUES($1,'ACTIVE','LOCAL_SYNTHETIC_OPERATOR')", [ids.operator]);
    await owner.query("INSERT INTO aigas_product_access(tenant_id,product_slug,status,version) VALUES($1,'firewall','DISABLED',1),($1,'ledger','DISABLED',1)", [a]);

    process.env.DATABASE_URL = runtimeUrl.href;
    process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
    process.env.AIGAS_REQUIRE_RLS = 'true';
    const { setProductEntitlement, updateProduct } = await import('../src/server/kernel/administration.mjs');
    const { productEntitlement, productEntitlements } = await import('../src/server/kernel/entitlements.mjs');
    const { transaction, setActorScope, setTenantScope } = await import('../src/server/kernel/db.mjs');
    const { tenantGuard } = await import('../src/server/kernel/service.mjs');
    const { requireProductAccess } = await import('../src/server/kernel/access.mjs');

    const readAs = (tenant, user) => transaction(async db => {
      await tenantGuard({ userId: user }, tenant, db);
      return productEntitlements(db, tenant);
    });

    const activate = (slug, overrides = {}) => setProductEntitlement({ userId: ids.operator }, {
      operation: 'ACTIVATE', tenantId: a, productSlug: slug, kind: 'SUBSCRIPTION',
      ownerDecisionRef: 'OWNER-DECISION-1', startsAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(), ...overrides,
    });

    const activated = await activate('firewall');
    assert.equal(activated.state, 'ACTIVE');
    assert.equal(activated.version, 1);

    const visible = await readAs(a, ids.member);
    assert.equal(visible.length, 1);
    assert.equal(visible[0].product_slug, 'firewall');
    assert.equal(visible[0].entitlement_kind, 'SUBSCRIPTION');
    assert.equal(visible[0].ownerDecisionReferencePresent, true);
    // Another tenant cannot read tenant A's entitlement.
    assert.deepEqual(await readAs(b, ids.outsider), []);

    // The product toggle accepts the licence as an independent source.
    const enabled = await updateProduct({ userId: ids.owner }, a, { slug: 'firewall', status: 'ENABLED', version: 1 });
    assert.equal(enabled.accessSource, 'SUBSCRIPTION');
    assert.equal(enabled.licenseState, 'ACTIVE');

    // Suspension removes access and blocks re-enabling.
    await setProductEntitlement({ userId: ids.operator }, {
      operation: 'SUSPEND', tenantId: a, productSlug: 'firewall', kind: 'SUBSCRIPTION', ownerDecisionRef: 'OWNER-DECISION-1',
    });
    await assert.rejects(
      () => updateProduct({ userId: ids.owner }, a, { slug: 'firewall', status: 'ENABLED', version: 2 }),
      error => error.status === 403 && error.code === 'APPROVAL_REQUIRED',
    );
    await assert.rejects(
      () => transaction(db => requireProductAccess(db, { userId: ids.member }, a, 'firewall', 'dashboard')),
      error => error.status === 403,
    );

    // Independence: activating ledger does not change the suspended firewall.
    const ledger = await activate('ledger');
    assert.equal(ledger.state, 'ACTIVE');
    const after = await readAs(a, ids.member);
    const firewall = after.find(row => row.product_slug === 'firewall');
    const ledgerRow = after.find(row => row.product_slug === 'ledger');
    assert.equal(firewall.entitlementState, 'SUSPENDED');
    assert.equal(ledgerRow.entitlementState, 'ACTIVE');

    // Expiry is explicit and only after the window ends.
    const expiring = await activate('human-gate', {
      startsAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      endsAt: new Date(Date.now() - 3_600_000).toISOString(),
    });
    assert.equal(expiring.state, 'ACTIVE');
    const expired = await setProductEntitlement({ userId: ids.operator }, {
      operation: 'EXPIRE', tenantId: a, productSlug: 'human-gate', kind: 'SUBSCRIPTION', ownerDecisionRef: 'OWNER-DECISION-1',
    });
    assert.equal(expired.state, 'EXPIRED');

    // Kernel is not a product and cannot receive an entitlement.
    await assert.rejects(
      () => setProductEntitlement({ userId: ids.operator }, {
        operation: 'ACTIVATE', tenantId: a, productSlug: 'kernel', kind: 'SUBSCRIPTION',
        ownerDecisionRef: 'OWNER-DECISION-1', startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
      error => error.status === 400 && error.code === 'INVALID_PRODUCT',
    );

    // A tenant role is not an operator.
    await assert.rejects(
      () => setProductEntitlement({ userId: ids.owner }, {
        operation: 'SUSPEND', tenantId: a, productSlug: 'ledger', kind: 'SUBSCRIPTION', ownerDecisionRef: 'OWNER-DECISION-1',
      }),
      error => error.status === 403 && error.code === 'OPERATOR_REQUIRED',
    );

    const single = await transaction(async db => {
      await setActorScope(db, ids.member);
      await setTenantScope(db, a, ids.member);
      return productEntitlement(db, a, 'firewall');
    });
    assert.equal(single.entitlementState, 'SUSPENDED');
  } finally {
    delete process.env.DATABASE_URL;
    delete process.env.AIGAS_DB_RUNTIME_ROLE;
    delete process.env.AIGAS_REQUIRE_RLS;
    await runtime.end();
    await owner.end();
  }
});
