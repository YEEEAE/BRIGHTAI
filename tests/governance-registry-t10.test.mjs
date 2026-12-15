import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';
import { requestSchemaFor } from '../src/server/api/request-schemas.mjs';
import { products as governanceProducts } from '../src/server/governance/contract.mjs';
import { registryMutationSchema } from '../src/server/governance/persistent-contract.mjs';

// T10 acceptance is exercised at three layers:
//  - UI: the shipped Kernel screen calls the same registry and policy endpoints.
//  - API: the published request schema validates the exact payloads used below.
//  - DB: the real service and PostgreSQL 18 enforce tenant, role and approval rules.
const url = localDatabaseUrl('REGISTRY_T10_TEST_DATABASE_URL');

const productPolicies = ['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat'];
const registryKinds = ['ASSET', 'MODEL', 'THIRD_PARTY_AGENT', 'VENDOR'];

test('T10 UI contract reads registry status and posts policy actions to the API', async () => {
  const source = await readFile(new URL('../src/scripts/kernel.ts', import.meta.url), 'utf8');
  assert.match(source, /\/app\/api\/kernel\/registry\/\?workspace=/);
  assert.match(source, /entry\.status/);
  assert.match(source, /endpoint\('policies',\s*'GET'/);
  assert.match(source, /endpoint\('policies',\s*'POST'/);
  assert.match(source, /operation:'create'/);
});

test('T10 contract keeps Secure Chat in both product enums and rejects unscoped entries', () => {
  assert.ok(governanceProducts.includes('secure-chat'));
  for (const product of productPolicies) {
    const body = {
      operation: 'create',
      entry: {
        kind: 'ASSET', name: `Synthetic ${product}`, ownerId: '11111111-1111-4111-8111-111111111111',
        mandate: 'Synthetic lifecycle fixture', productSlug: product,
        capabilities: [`${product}.read`], sourceReference: 'fixture.pack.v1',
        links: [{ requirement: 'req.1', control: 'ctl.1', finding: 'find.1', evidence: 'evidence.1' }],
      },
    };
    assert.equal(registryMutationSchema.safeParse(body).success, true, product);
  }
  const base = {
    operation: 'create',
    entry: {
      kind: 'ASSET', name: 'Synthetic invalid', ownerId: '11111111-1111-4111-8111-111111111111',
      mandate: 'Synthetic lifecycle fixture', productSlug: 'billing',
      capabilities: ['billing.read'], sourceReference: 'fixture.pack.v1',
      links: [{ requirement: 'req.1', control: 'ctl.1', finding: 'find.1', evidence: 'evidence.1' }],
    },
  };
  assert.equal(registryMutationSchema.safeParse(base).success, false, 'unknown product must not be accepted');
  assert.equal(registryMutationSchema.safeParse({ ...base, entry: { ...base.entry, productSlug: 'secure-chat', links: [] } }).success, false, 'evidence links are required');
  assert.equal(registryMutationSchema.safeParse({ ...base, entry: { ...base.entry, productSlug: 'secure-chat', capabilities: ['read', 'read'] } }).success, false, 'duplicate capabilities must not pad the record');
});

test('T10 registry lifecycle, policy publish/rollback/revoke and stale/revoked denial on PG18', { skip: !url }, async () => {
  const pool = new pg.Pool({ connectionString: url, max: 6 });
  try {
    await installSchema(pool);
    const ids = {
      owner1: randomUUID(), owner2: randomUUID(), owner3: randomUUID(), owner4: randomUUID(),
      admin: randomUUID(), member: randomUUID(), outsider: randomUUID(), soleOwner: randomUUID(),
      cApprover: randomUUID(), cPublisher: randomUUID(),
    };
    for (const [key, id] of Object.entries(ids)) {
      await pool.query('INSERT INTO neon_auth."user"(id,name,email,banned) VALUES($1,$2,$3,false)', [id, `Synthetic ${key}`, `${key}@example.test`]);
    }
    const a = randomUUID(), b = randomUUID(), c = randomUUID();
    await pool.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Registry A'),($2,'Registry B'),($3,'Registry C')", [a, b, c]);
    for (const [tenant, user, role] of [
      [a, ids.owner1, 'OWNER'], [a, ids.owner2, 'OWNER'], [a, ids.owner3, 'OWNER'], [a, ids.owner4, 'OWNER'],
      [a, ids.admin, 'ADMIN'], [a, ids.member, 'MEMBER'],
      [b, ids.outsider, 'OWNER'], [c, ids.soleOwner, 'OWNER'], [c, ids.cApprover, 'OWNER'], [c, ids.cPublisher, 'OWNER'],
    ]) await pool.query('INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3)', [tenant, user, role]);
    for (const tenant of [a, b, c]) {
      await pool.query("INSERT INTO aigas_product_access(tenant_id,product_slug,status) SELECT $1, unnest($2::text[]), 'FOUNDATION'", [tenant, productPolicies]);
    }

    const runtimeUrl = new URL(url); runtimeUrl.username = 'aigas_app_login';
    process.env.DATABASE_URL = runtimeUrl.href;
    process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
    process.env.AIGAS_REQUIRE_RLS = 'true';
    delete process.env.NEON_AUTH_BASE_URL; delete process.env.NEON_AUTH_URL;
    delete process.env.NEON_AUTH_JWKS_URL; delete process.env.NEON_JWKS_URL;
    const { registryOperation, registryAuthorization } = await import('../src/server/governance/persistent-registry.mjs');
    const { policyOperation, evaluateKernelPolicy } = await import('../src/server/kernel/policies.mjs');
    const { tenantGuard } = await import('../src/server/kernel/service.mjs');
    const { transaction } = await import('../src/server/kernel/db.mjs');
    const evaluate = (userId, tenant, context) => transaction(async db => {
      await tenantGuard({ userId }, tenant, db);
      return evaluateKernelPolicy(db, { userId }, tenant, context);
    });
    const invoke = (actor, tenant, body) => registryOperation({ userId: actor }, tenant, body);

    assert.equal(registryAuthorization({ status: 'REVOKED' }).allowed, false);
    assert.equal(registryAuthorization({ status: 'REVOKED' }).reason, 'REGISTRY_VERSION_REVOKED');
    assert.equal(registryAuthorization({ status: 'EXPIRED' }).allowed, false);
    assert.equal(registryAuthorization({ status: 'EXPIRED' }).reason, 'REGISTRY_VERSION_STALE');
    assert.equal(registryAuthorization({ status: 'APPROVED' }).allowed, true);

    const entry = (kind, overrides = {}) => ({
      kind, name: `Synthetic ${kind}`, ownerId: ids.admin,
      mandate: 'Synthetic lifecycle for an asset, model, agent or vendor.',
      productSlug: 'secure-chat', capabilities: ['secure-chat.read'],
      sourceReference: 'fixture.pack.v1',
      links: [{ requirement: 'req.1', control: 'ctl.1', finding: 'find.1', evidence: 'evidence.1' }],
      ...overrides,
    });
    const apiPayload = { operation: 'create', entry: entry('ASSET') };
    assert.equal(requestSchemaFor('/app/api/kernel/registry', 'POST').safeParse(apiPayload).success, true);

    const created = [];
    for (const kind of registryKinds) {
      const result = await invoke(ids.admin, a, { operation: 'create', entry: entry(kind) });
      assert.equal(result.status, 'DRAFT');
      assert.equal(result.version, 1);
      created.push(result);
    }
    await assert.rejects(invoke(ids.member, a, { operation: 'create', entry: entry('ASSET') }), { status: 403 });
    await assert.rejects(invoke(ids.outsider, a), { status: 403 });
    const listed = await invoke(ids.member, a);
    assert.equal(listed.entries.length, registryKinds.length);
    assert.ok(listed.entries.every(item => item.authorized === false && item.denial === 'REGISTRY_NOT_APPROVED'));
    assert.deepEqual(listed.entries[0].capabilities, ['secure-chat.read']);
    assert.equal(listed.entries[0].links[0].evidence, 'evidence.1');
    assert.equal(listed.entries[0].source_reference, 'fixture.pack.v1');
    const persisted = (await pool.query('SELECT capabilities,links,source_reference FROM aigas_registry_entries WHERE tenant_id=$1 AND id=$2', [a, created[0].id])).rows[0];
    assert.deepEqual(persisted.capabilities, ['secure-chat.read']);
    assert.equal(persisted.links[0].requirement, 'req.1');
    assert.equal(persisted.source_reference, 'fixture.pack.v1');

    for (const item of created) {
      assert.equal((await invoke(ids.owner1, a, { operation: 'approve', id: item.id, version: 1, expiresAt: '2099-01-01T00:00:00Z', reason: 'Owner approval for synthetic lifecycle.' })).status, 'APPROVED');
    }
    const approved = await invoke(ids.member, a);
    assert.ok(approved.entries.every(item => item.authorized === true && item.denial === 'REGISTRY_APPROVED'));
    const decisions = (await pool.query("SELECT actor_id FROM aigas_registry_decisions WHERE tenant_id=$1 AND decision='APPROVED'", [a])).rows;
    assert.equal(decisions.length, created.length);
    assert.ok(decisions.every(row => row.actor_id === ids.owner1));

    const own = await invoke(ids.owner1, a, { operation: 'create', entry: entry('ASSET', { ownerId: ids.owner1 }) });
    await assert.rejects(invoke(ids.owner1, a, { operation: 'approve', id: own.id, version: 1, expiresAt: '2099-01-01T00:00:00Z', reason: 'Self approval must be blocked.' }), { code: 'SEPARATION_OF_DUTIES' });

    const revised = await invoke(ids.admin, a, { operation: 'revise', id: created[0].id, expectedVersion: 1, entry: entry('ASSET', { name: 'Synthetic ASSET revised' }) });
    assert.equal(revised.version, 2);
    assert.equal(revised.status, 'DRAFT');
    assert.equal((await invoke(ids.member, a)).entries.find(item => item.id === created[0].id).version, 2);
    await invoke(ids.owner1, a, { operation: 'approve', id: created[0].id, version: 2, expiresAt: '2099-01-01T00:00:00Z', reason: 'Approval of the revised synthetic entry.' });
    assert.equal((await invoke(ids.owner1, a, { operation: 'revoke', id: created[0].id, version: 2, reason: 'Synthetic revocation of the revised entry.' })).status, 'REVOKED');
    const revokedEntry = (await invoke(ids.member, a)).entries.find(item => item.id === created[0].id);
    assert.equal(revokedEntry.status, 'REVOKED');
    assert.equal(revokedEntry.authorized, false);
    assert.equal(revokedEntry.denial, 'REGISTRY_VERSION_REVOKED');
    await assert.rejects(invoke(ids.owner1, a, { operation: 'revoke', id: created[0].id, version: 2, reason: 'Repeated revocation.' }), { code: 'REGISTRY_REVOCATION_INVALID' });

    await pool.query("UPDATE aigas_registry_decisions SET expires_at=clock_timestamp()-interval '1 second' WHERE tenant_id=$1 AND entry_id=$2 AND version=1 AND decision='APPROVED'", [a, created[1].id]);
    const expired = (await invoke(ids.member, a)).entries.find(item => item.id === created[1].id);
    assert.equal(expired.status, 'EXPIRED');
    assert.equal(expired.authorized, false);
    assert.equal(expired.denial, 'REGISTRY_VERSION_STALE');
    await assert.rejects(invoke(ids.owner1, a, { operation: 'approve', id: created[1].id, version: 1, expiresAt: '2099-01-01T00:00:00Z', reason: 'Expired approval cannot be replayed.' }), { code: 'REGISTRY_DECISION_EXISTS' });

    const other = await invoke(ids.outsider, b, { operation: 'create', entry: entry('ASSET', { ownerId: ids.outsider }) });
    assert.equal((await invoke(ids.outsider, b)).entries[0].id, other.id);
    assert.ok((await invoke(ids.member, a)).entries.every(item => item.id !== other.id), 'cross-tenant entries must never be visible');

    // API schema agrees with the service on product scoping: every product policy
    // names exactly one product; Kernel is not a product policy target.
    const definition = (overrides = {}) => ({
      scope: 'ENTERPRISE', family: 't10', ruleKey: 't10-allow', conditions: {},
      effect: 'ALLOW', obligations: [], mandatory: false, requiredApprovals: 1,
      effectiveFrom: null, expiresAt: null, reason: 'T10 synthetic policy fixture', ...overrides,
    });
    const create = async (user, def) => policyOperation({ userId: user }, a, { operation: 'create', definition: def });
    const submit = (user, policy) => policyOperation({ userId: user }, a, { operation: 'submit', policyId: policy.policyId, version: 1, reason: 'Submit the synthetic policy.' });
    const approve = (user, policy) => policyOperation({ userId: user }, a, { operation: 'approve', policyId: policy.policyId, version: 1, reason: 'Independent synthetic approval.' });
    const publish = (user, policy) => policyOperation({ userId: user }, a, { operation: 'publish', policyId: policy.policyId, version: 1, expectedVersion: 0, reason: 'Synthetic publication.' });
    const publishPolicy = async (user, policy) => {
      await submit(user, policy);
      await approve(ids.owner2, policy);
      return publish(ids.owner3, policy);
    };

    assert.equal(registryMutationSchema.safeParse({ operation: 'create', entry: entry('MODEL', { productSlug: 'secure-chat' }) }).success, true);
    const policySchema = requestSchemaFor('/app/api/kernel/policies', 'POST');
    assert.equal(policySchema.safeParse({ operation: 'rollback', policyId: randomUUID(), version: 1, expectedVersion: 2, reason: 'Synthetic rollback schema fixture' }).success, true);

    for (const product of productPolicies) {
      const policy = await create(ids.owner1, definition({ scope: 'PRODUCT', productSlug: product, ruleKey: `scoped-${product}` }));
      assert.equal(policy.status, 'DRAFT');
      const row = (await pool.query('SELECT scope,product_slug FROM aigas_policies WHERE tenant_id=$1 AND id=$2', [a, policy.policyId])).rows[0];
      assert.deepEqual(row, { scope: 'PRODUCT', product_slug: product });
    }
    assert.equal(requestSchemaFor('/app/api/kernel/policies', 'POST').safeParse({ operation: 'create', definition: definition({ scope: 'PRODUCT', productSlug: 'kernel' }) }).success, false);
    // The service rejects an unscoped PRODUCT policy before it reaches the DB.
    await assert.rejects(create(ids.owner1, definition({ scope: 'PRODUCT', productSlug: undefined })), { status: 400, code: 'INVALID_POLICY' });

    const allow = await create(ids.owner1, definition({ ruleKey: 'chat-allow' }));
    await publishPolicy(ids.owner1, allow);
    assert.equal((await evaluate(ids.member, a, { operation: 'chat.send', productSlug: 'secure-chat', resource_type: 'message' })).decision, 'ALLOW');

    const firewallBlock = await create(ids.owner1, definition({ scope: 'PRODUCT', productSlug: 'firewall', effect: 'BLOCK', ruleKey: 'firewall-block' }));
    await publishPolicy(ids.owner1, firewallBlock);
    assert.equal((await evaluate(ids.member, a, { operation: 'chat.send', productSlug: 'secure-chat', resource_type: 'message' })).decision, 'ALLOW', 'a firewall policy must not leak into secure-chat');
    assert.equal((await evaluate(ids.member, a, { operation: 'fw.evaluate', productSlug: 'firewall', resource_type: 'text' })).decision, 'BLOCK');

    const selfPolicy = await create(ids.owner1, definition({ ruleKey: 'self-review' }));
    await submit(ids.owner1, selfPolicy);
    await assert.rejects(approve(ids.owner1, selfPolicy), { status: 403, code: 'SEPARATION_OF_DUTIES' });

    // Publish, then a stricter version, then rollback to the already-approved v1.
    const revision = await policyOperation({ userId: ids.owner1 }, a, {
      operation: 'revise', policyId: allow.policyId, expectedVersion: 1,
      definition: definition({ ruleKey: 'chat-allow', effect: 'BLOCK', reason: 'Tighter synthetic revision' }),
    });
    assert.equal(revision.version, 2);
    await policyOperation({ userId: ids.owner1 }, a, { operation: 'submit', policyId: allow.policyId, version: 2, reason: 'Submit the tighter synthetic revision.' });
    await policyOperation({ userId: ids.owner2 }, a, { operation: 'approve', policyId: allow.policyId, version: 2, reason: 'Approve the tighter synthetic revision.' });
    await policyOperation({ userId: ids.owner3 }, a, { operation: 'publish', policyId: allow.policyId, version: 2, expectedVersion: 1, reason: 'Publish the tighter synthetic revision.' });
    assert.equal((await evaluate(ids.member, a, { operation: 'chat.send', productSlug: 'secure-chat', resource_type: 'message' })).decision, 'BLOCK');

    await assert.rejects(policyOperation({ userId: ids.owner1 }, a, {
      operation: 'rollback', policyId: allow.policyId, version: 1, expectedVersion: 2,
      reason: 'The creator of the current version cannot roll it back.',
    }), { status: 403, code: 'SEPARATION_OF_DUTIES' });
    const rolled = await policyOperation({ userId: ids.owner4 }, a, {
      operation: 'rollback', policyId: allow.policyId, version: 1, expectedVersion: 2,
      reason: 'Restore the approved synthetic baseline.',
    });
    assert.equal(rolled.status, 'PUBLISHED');
    assert.equal(rolled.version, 1);
    assert.equal(rolled.rolledBackFrom, 2);
    assert.equal((await evaluate(ids.member, a, { operation: 'chat.send', productSlug: 'secure-chat', resource_type: 'message' })).decision, 'ALLOW');
    const policyApprovals = (await pool.query('SELECT actor_user_id,action FROM aigas_policy_approvals WHERE tenant_id=$1 AND policy_id=$2 ORDER BY created_at', [a, allow.policyId])).rows;
    assert.ok(policyApprovals.some(row => row.action === 'PUBLISHED' && row.actor_user_id === ids.owner4));
    assert.ok(policyApprovals.every(row => [ids.owner1, ids.owner2, ids.owner3, ids.owner4].includes(row.actor_user_id)), 'no placeholder approver may be recorded');
    await assert.rejects(policyOperation({ userId: ids.owner4 }, a, { operation: 'rollback', policyId: allow.policyId, version: 2, expectedVersion: 1, reason: 'A newer version cannot be restored as an older baseline.' }), { status: 409 });

    // A mandatory current version cannot be rolled back to a softer older version.
    const mandatoryBase = await create(ids.owner1, definition({ ruleKey: 'mandatory-base', effect: 'ALLOW' }));
    await publishPolicy(ids.owner1, mandatoryBase);
    const mandatory = await policyOperation({ userId: ids.owner1 }, a, {
      operation: 'revise', policyId: mandatoryBase.policyId, expectedVersion: 1,
      definition: definition({ ruleKey: 'mandatory-base', effect: 'HARD_DENY', mandatory: true, reason: 'Mandatory synthetic deny' }),
    });
    await policyOperation({ userId: ids.owner1 }, a, { operation: 'submit', policyId: mandatoryBase.policyId, version: 2, reason: 'Submit mandatory synthetic deny.' });
    await policyOperation({ userId: ids.owner2 }, a, { operation: 'approve', policyId: mandatoryBase.policyId, version: 2, reason: 'Approve mandatory synthetic deny.' });
    await policyOperation({ userId: ids.owner3 }, a, { operation: 'publish', policyId: mandatoryBase.policyId, version: 2, expectedVersion: 1, reason: 'Publish mandatory synthetic deny.' });
    await assert.rejects(policyOperation({ userId: ids.owner4 }, a, {
      operation: 'rollback', policyId: mandatoryBase.policyId, version: 1, expectedVersion: 2, reason: 'Attempt to soften a mandatory policy.',
    }), { status: 409, code: 'MANDATORY_POLICY_IMMUTABLE' });
    assert.equal(mandatory.version, 2);

    // Stale (outside its effective window) and revoked (retired current pointer)
    // versions deny with distinct reasons.
    const stale = await policyOperation({ userId: ids.soleOwner }, c, {
      operation: 'create',
      definition: definition({ ruleKey: 'stale-allow', effectiveFrom: new Date(Date.now() + 86_400_000).toISOString() }),
    });
    await policyOperation({ userId: ids.soleOwner }, c, { operation: 'submit', policyId: stale.policyId, version: 1, reason: 'Submit future-effective policy.' });
    await assert.rejects(policyOperation({ userId: ids.soleOwner }, c, { operation: 'approve', policyId: stale.policyId, version: 1, reason: 'Self approval blocked.' }), { status: 403 });
    await policyOperation({ userId: ids.cApprover }, c, { operation: 'approve', policyId: stale.policyId, version: 1, reason: 'Synthetic independent approval.' });
    await policyOperation({ userId: ids.cPublisher }, c, { operation: 'publish', policyId: stale.policyId, version: 1, expectedVersion: 0, reason: 'Publish future-effective policy.' });
    const staleDecision = await evaluate(ids.soleOwner, c, { operation: 'stale.op', productSlug: 'ledger', resource_type: 'record' });
    assert.equal(staleDecision.decision, 'BLOCK');
    assert.equal(staleDecision.reason, 'POLICY_VERSION_STALE');
    await policyOperation({ userId: ids.soleOwner }, c, { operation: 'retire', policyId: stale.policyId, version: 1, reason: 'Retire the synthetic policy.' });
    const revokedDecision = await evaluate(ids.soleOwner, c, { operation: 'stale.op', productSlug: 'ledger', resource_type: 'record' });
    assert.equal(revokedDecision.decision, 'BLOCK');
    assert.equal(revokedDecision.reason, 'POLICY_VERSION_REVOKED');

    assert.equal((await policyOperation({ userId: ids.owner1 }, a, { operation: 'list' })).policies.length > 0, true);
    await assert.rejects(policyOperation({ userId: ids.outsider }, a, { operation: 'list' }), { status: 403 });
    assert.equal((await policyOperation({ userId: ids.outsider }, b, { operation: 'list' })).policies.length, 0);
  } finally {
    await pool.end();
  }
});
