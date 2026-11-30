import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { installSchema, localDatabaseUrl } from './helpers/database.mjs';

// Disposable localhost PostgreSQL 18 only. The owner connection prepares
// fixtures; the runtime connection enters aigas_runtime exactly like the server.
const url = localDatabaseUrl('KERNEL_AGENT_MEMORY_TEST_DATABASE_URL');
const RELEASE = 'b'.repeat(40);

test('P20-DB memory ACL, RLS and deletion receipts across two tenants', { skip: !url }, async () => {
  const owner = new pg.Pool({ connectionString: url, max: 4 });
  const runtimeUrl = new URL(url);
  runtimeUrl.username = 'aigas_app_login';
  const runtimePool = new pg.Pool({ connectionString: runtimeUrl.href, max: 4, options: '-c role=aigas_runtime' });
  try {
    await installSchema(owner);
    const ownerA = randomUUID(), adminA = randomUUID(), memberA = randomUUID(), viewerA = randomUUID(), ownerB = randomUUID();
    for (const [id, name] of [[ownerA, 'owner-a'], [adminA, 'admin-a'], [memberA, 'member-a'], [viewerA, 'viewer-a'], [ownerB, 'owner-b']]) {
      await owner.query('INSERT INTO neon_auth."user"(id,name,email) VALUES($1,$2,$3)', [id, `Synthetic ${name}`, `${name}@example.test`]);
    }
    const tenantA = randomUUID(), tenantB = randomUUID();
    await owner.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Synthetic A'),($2,'Synthetic B')", [tenantA, tenantB]);
    for (const [tenant, user, role] of [[tenantA, ownerA, 'OWNER'], [tenantA, adminA, 'ADMIN'], [tenantA, memberA, 'MEMBER'], [tenantA, viewerA, 'MEMBER'], [tenantB, ownerB, 'OWNER']]) {
      await owner.query('INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3)', [tenant, user, role]);
    }

    process.env.DATABASE_URL = runtimeUrl.href;
    process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
    process.env.AIGAS_REQUIRE_RLS = 'true';
    process.env.AIGAS_ENVIRONMENT = 'local';
    process.env.AIGAS_RELEASE_SHA = RELEASE;
    const { createAgentStore } = await import('../src/server/agents/repository.mjs');
    const { createAgentRuntime } = await import('../src/server/agents/runtime.mjs');
    const { createMemoryService } = await import('../src/server/agents/memory.mjs');
    const { setActorScope, setTenantScope } = await import('../src/server/kernel/db.mjs');
    const { KernelError } = await import('../src/server/kernel/core.mjs');

    const authorize = async (tx, identity, tenant) => {
      await setActorScope(tx.db, identity.userId);
      const role = (await tx.db.query('SELECT public.aigas_actor_role($1) AS role', [tenant])).rows[0]?.role;
      if (!role) throw new KernelError(403, 'TENANT_MISMATCH', 'مؤسسة غير مسموحة.');
      await setTenantScope(tx.db, tenant, identity.userId);
      return { role };
    };
    const runtime = createAgentRuntime({
      store: createAgentStore(), authorize, evaluatePolicy: async () => ({ decision: 'ALLOW', obligations: [] }),
      appendEvidence: async () => ({ recorded: true }),
    });
    const body = (over = {}) => ({ agentKey: 'ledger-agent', scope: 'USER', memoryKey: 'db.pref',
      value: 'ذاكرة اصطناعية في قاعدة البيانات', source: 'USER_INPUT', consent: true, correlationId: randomUUID(), ...over });
    const target = (over = {}) => ({ agentKey: 'ledger-agent', scope: 'USER', memoryKey: 'db.pref', ...over });

    await runtime.remember({ userId: ownerA }, tenantA, body());
    assert.equal((await runtime.recall({ userId: ownerA }, tenantA, target())).value, 'ذاكرة اصطناعية في قاعدة البيانات');
    // Another member of tenant A cannot read a user-scoped row.
    assert.equal(await runtime.recall({ userId: adminA }, tenantA, target()), null);
    // Tenant B cannot read or delete tenant A's memory.
    assert.equal(await runtime.recall({ userId: ownerB }, tenantB, target()), null);
    await assert.rejects(runtime.forget({ userId: ownerB }, tenantB, { ...target(), correlationId: randomUUID() }), { code: 'MEMORY_NOT_FOUND' });

    // A user row written as MEMBER is not retrievable after the role changes.
    await runtime.remember({ userId: memberA }, tenantA, body({ memoryKey: 'db.member', value: 'ذاكرة عضو' }));
    assert.equal((await runtime.recall({ userId: memberA }, tenantA, target({ memoryKey: 'db.member' }))).value, 'ذاكرة عضو');
    await owner.query("UPDATE aigas_memberships SET role='ADMIN' WHERE tenant_id=$1 AND user_id=$2", [tenantA, memberA]);
    await assert.rejects(runtime.recall({ userId: memberA }, tenantA, target({ memoryKey: 'db.member' })), { code: 'MEMORY_ROLE_CHANGED' });

    // Verifiable deletion removes every version and leaves a tenant-scoped receipt.
    const deleted = await runtime.forget({ userId: ownerA }, tenantA, { ...target(), reason: 'USER_REQUEST', correlationId: randomUUID() });
    assert.equal(deleted.verified, true);
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM aigas_tenant_memory WHERE tenant_id=$1 AND memory_key=$2', [tenantA, 'db.pref'])).rows[0].n, 0);
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM aigas_memory_deletions WHERE tenant_id=$1 AND receipt=$2', [tenantA, deleted.receipt])).rows[0].n, 1);

    // Retention purge is manager-only and removes expired rows of other users
    // through the reviewed SECURITY DEFINER function.
    await runtime.remember({ userId: ownerA }, tenantA, body({ memoryKey: 'db.expire', runId: null }));
    await owner.query("UPDATE aigas_tenant_memory SET expires_at=now()-interval '1 minute' WHERE tenant_id=$1 AND memory_key='db.expire'", [tenantA]);
    await assert.rejects(runtime.expireMemory({ userId: viewerA }, tenantA, { agentKey: 'ledger-agent', correlationId: randomUUID() }), { code: 'MEMORY_ROLE_CHANGED' });
    const purged = await runtime.expireMemory({ userId: ownerA }, tenantA, { agentKey: 'ledger-agent', correlationId: randomUUID() });
    assert.equal(purged.removed >= 1, true);
    assert.equal((await owner.query("SELECT count(*)::int AS n FROM aigas_tenant_memory WHERE tenant_id=$1 AND memory_key='db.expire'", [tenantA])).rows[0].n, 0);
    await assert.rejects(createAgentStore().transact(tx => createMemoryService({ authorize }).verifyDeletion(tx, { userId: ownerB }, tenantB, { deletionId: deleted.deletion_id })), { code: 'DELETION_NOT_FOUND' });

    // A real row in tenant B makes the raw RLS check meaningful.
    await runtime.remember({ userId: ownerB }, tenantB, body({ memoryKey: 'db.b', value: 'ذاكرة المؤسسة ب' }));
    // Raw RLS: a runtime connection scoped to A sees no row of B even with an
    // explicit tenant predicate, and cannot update or delete it.
    const raw = await runtimePool.connect();
    try {
      await raw.query('BEGIN');
      await setActorScope(raw, ownerA);
      await setTenantScope(raw, tenantA, ownerA);
      const leaked = (await raw.query('SELECT count(*)::int AS n FROM public.aigas_tenant_memory WHERE tenant_id=$1', [tenantB])).rows[0].n;
      assert.equal(leaked, 0);
      const updated = await raw.query("UPDATE public.aigas_tenant_memory SET value_text='tamper' WHERE tenant_id=$1", [tenantB]);
      assert.equal(updated.rowCount, 0);
      await raw.query('ROLLBACK');
    } finally { raw.release(); }
  } finally {
    await runtimePool.end();
    await owner.end();
  }
});
