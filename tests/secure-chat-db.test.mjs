import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash, generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { installSchema, localDatabaseUrl, grantProduct, runtime } from './helpers/database.mjs';
import { requireProductAccess } from '../src/server/kernel/access.mjs';
import { authorizeChatContext } from '../src/server/secure-chat/integration.mjs';
import { reserve, cancel, settleUnknown } from '../src/server/secure-chat/requests.mjs';
import { database } from '../src/server/kernel/db.mjs';

const connectionString = localDatabaseUrl('CHAT_TEST_DATABASE_URL');

test('Chat policy, durable metadata, refusal and conservative cancellation on restricted runtime', { skip: !connectionString }, async () => {
  const db = new pg.Client({ connectionString });
  await db.connect();
  let poolStarted = false;
  try {
    await installSchema(db);
    const { privateKey } = generateKeyPairSync('ed25519');
    process.env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' });
    process.env.AIGAS_LEDGER_SIGNING_KEY_ID = 'secure-chat-fixture-key';
    process.env.AIGAS_LEDGER_RETENTION_POLICY_REF = 'SYNTHETIC-TEST-POLICY';
    const tenant = randomUUID(), user = { userId: randomUUID() }, reviewer = randomUUID(), outsider = { userId: randomUUID() };
    for (const id of [user.userId, reviewer, outsider.userId]) await db.query('INSERT INTO neon_auth."user"(id) VALUES($1)', [id]);
    await db.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'BRIGHT AI synthetic local T05')", [tenant]);
    for (const [id, role] of [[user.userId, 'OWNER'], [reviewer, 'ADMIN']]) await db.query('INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,$3)', [tenant, id, role]);
    await grantProduct(db, tenant, 'secure-chat');
    const policyId = randomUUID();
    await db.query("INSERT INTO aigas_policies(id,tenant_id,scope,policy_family,rule_key,owner_user_id,current_version) VALUES($1,$2,'ENTERPRISE','synthetic','chat-local-allow',$3,1)", [policyId, tenant, user.userId]);
    const checksum = createHash('sha256').update(JSON.stringify({ conditions: {}, effect: 'ALLOW', mandatory: false, obligations: [] })).digest('hex');
    await db.query("INSERT INTO aigas_policy_versions(tenant_id,policy_id,version,status,effect,checksum,change_reason,created_by,approved_by,published_at) VALUES($1,$2,1,'PUBLISHED','ALLOW',$3,'Synthetic local fixture',$4,$5,now())", [tenant, policyId, checksum, user.userId, reviewer]);
    for (const [pattern, action] of [['SYNTHETIC', 'ALLOW'], ['DEMO-ID', 'REDACT'], ['DEMO-BLOCK', 'DENY']]) await db.query("INSERT INTO aigas_fw_rules(id,tenant_id,name,match_type,pattern,action,priority,enabled) VALUES($1,$2,$3,'CONTAINS',$4,$5,10,true)", [randomUUID(), tenant, `Synthetic ${action}`, pattern, action]);
    const model = { provider: 'groq', id: 'LOCAL_POLICY_FIXTURE_ONLY', providerModel: 'qwen/qwen3.8-27b', endpoint: 'https://api.groq.com/openai/v1/chat/completions', region: 'UNVERIFIED', maxRequestTokens: 4096 };
    const authorize = async (identity, requestId, messages) => {
      await db.query('BEGIN');
      try {
        await runtime(db);
        await requireProductAccess(db, identity, tenant, 'secure-chat');
        await db.query('SELECT id FROM aigas_tenants WHERE id=$1 FOR UPDATE', [tenant]);
        const result = await authorizeChatContext(db, identity, tenant, requestId, model, messages);
        await db.query('COMMIT'); return result;
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    const requestId = randomUUID();
    const allowed = await authorize(user, requestId, [{ role: 'user', content: 'SYNTHETIC DEMO-ID' }]);
    assert.equal(allowed.error, undefined);
    assert.doesNotMatch(allowed.outbound[0].content, /DEMO-ID/);
    assert.equal((await db.query('SELECT decision FROM aigas_kernel_policy_decisions WHERE request_id=$1', [requestId])).rows[0].decision, 'ALLOW');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM aigas_ld_events WHERE tenant_id=$1',[tenant])).rows[0].n,0);
    await grantProduct(db,tenant,'ledger');
    await db.query('UPDATE aigas_policies SET current_version=0 WHERE id=$1', [policyId]);
    const kernelDenied = await authorize(user, randomUUID(), [{ role: 'user', content: 'SYNTHETIC safe' }]);
    assert.equal(kernelDenied.error.code, 'CHAT_POLICY_DENIED');
    await db.query('UPDATE aigas_policies SET current_version=1 WHERE id=$1', [policyId]);
    const deniedId = randomUUID();
    const denied = await authorize(user, deniedId, [{ role: 'assistant', content: 'SYNTHETIC DEMO-BLOCK' }, { role: 'user', content: 'SYNTHETIC safe' }]);
    assert.equal(denied.error.code, 'CHAT_POLICY_DENIED');
    assert.equal(denied.outbound, undefined);
    assert.equal((await db.query("SELECT 1 FROM aigas_audit_events WHERE correlation_id=$1 AND action='secure_chat.policy.denied'", [deniedId])).rowCount, 1);
    const ledger = (await db.query(`SELECT l.metadata_json
      FROM aigas_ld_events l JOIN aigas_audit_events a ON a.id::text=l.metadata_json->>'audit_ref'
      WHERE a.correlation_id=$1`,[deniedId])).rows;
    assert.equal(ledger.length,1);
    assert.deepEqual(Object.keys(ledger[0].metadata_json).sort(),['action','audit_ref','synthetic']);
    assert.equal(ledger[0].metadata_json.action,'kernel.secure_chat.policy.denied');
    const sensitive = await authorize(user, randomUUID(), [{ role: 'user', content: 'password: synthetic-secret-value' }]);
    assert.equal(sensitive.error.code, 'SENSITIVE_CONTENT_BLOCKED');
    await assert.rejects(authorize(outsider, randomUUID(), [{ role: 'user', content: 'SYNTHETIC safe' }]), { status: 403 });
    // Owner-approved ceilings for this local fixture, not provider/model approval.
    process.env.AIGAS_SC_LIMITS_APPROVAL_REF = 'OWNER_2026_11_11_5_REQUESTS_30000_TOKENS_DAY_48H';
    process.env.AIGAS_SC_TENANT_REQUESTS_PER_DAY = '5';
    process.env.AIGAS_SC_TENANT_TOKENS_PER_DAY = '30000';
    await db.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='secure_chat_fixture_login') THEN
        CREATE ROLE secure_chat_fixture_login LOGIN NOINHERIT;
      END IF;
    END $$`);
    assert.ok(process.env.PGPASSWORD, 'Local database password is required for the runtime fixture role');
    const rolePassword = await db.query("SELECT format('ALTER ROLE %I PASSWORD %L', 'secure_chat_fixture_login', $1::text) AS sql", [process.env.PGPASSWORD]);
    await db.query(rolePassword.rows[0].sql);
    await db.query('GRANT aigas_runtime TO secure_chat_fixture_login');
    const runtimeUrl = new URL(connectionString);
    runtimeUrl.username = 'secure_chat_fixture_login';
    process.env.DATABASE_URL = runtimeUrl.href;
    poolStarted = true;
    process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
    const cancellationId = randomUUID();
    await reserve(user, tenant, cancellationId, model);
    await cancel(user, tenant, cancellationId);
    assert.equal(await settleUnknown(user, tenant, cancellationId, 'CANCELLED', null), 'CANCELLED');
    const charge = (await db.query('SELECT state,reserved_tokens,total_tokens FROM aigas_sc_requests WHERE id=$1', [cancellationId])).rows[0];
    assert.equal(charge.state, 'CANCELLED'); assert.equal(Number(charge.reserved_tokens), 4096); assert.equal(charge.total_tokens, null);
    // Each window is enforced against the durable v2 aggregate. Fixture limits
    // are intentionally tiny; they are not an approved operating policy.
    for (const [key, value] of [
      ['AIGAS_SC_USER_REQUESTS_PER_MINUTE', '1'],
      ['AIGAS_SC_TENANT_REQUESTS_PER_MINUTE', '1'],
      ['AIGAS_SC_USER_REQUESTS_PER_DAY', '1'],
      ['AIGAS_SC_TENANT_REQUESTS_PER_DAY', '1'],
      ['AIGAS_SC_USER_TOKENS_PER_DAY', '8191'],
      ['AIGAS_SC_TENANT_TOKENS_PER_DAY', '8191'],
    ]) {
      const previous = process.env[key];
      process.env[key] = value;
      await assert.rejects(reserve(user, tenant, randomUUID(), model), { code: 'USAGE_LIMIT_REACHED' });
      if (previous === undefined) delete process.env[key]; else process.env[key] = previous;
    }
    process.env.AIGAS_SC_QUOTAS_ENABLED = 'false';
    await assert.rejects(reserve(user, tenant, randomUUID(), model), { code: 'USAGE_POLICY_NOT_CONFIGURED' });
    delete process.env.AIGAS_SC_QUOTAS_ENABLED;
    const successId = randomUUID();
    await reserve(user, tenant, successId, model);
    await settleUnknown(user, tenant, successId, 'SUCCEEDED', { inputTokens: 20, outputTokens: 10, totalTokens: 30 });
    const actual = (await db.query('SELECT input_tokens,output_tokens,total_tokens FROM aigas_sc_requests WHERE id=$1', [successId])).rows[0];
    assert.deepEqual(Object.fromEntries(Object.entries(actual).map(([key, value]) => [key, Number(value)])), { input_tokens: 20, output_tokens: 10, total_tokens: 30 });
    await assert.rejects(reserve(user, tenant, successId, model), { code: 'REQUEST_ALREADY_SEEN' });
    // No text in persisted policy/audit/request rows, no provider calls or fake answers.
    const evidence = (await db.query('SELECT row_to_json(x) evidence FROM aigas_kernel_policy_decisions x UNION ALL SELECT row_to_json(x) FROM aigas_audit_events x UNION ALL SELECT row_to_json(x) FROM aigas_sc_requests x')).rows;
    assert.doesNotMatch(JSON.stringify(evidence), /DEMO-ID|DEMO-BLOCK|synthetic-secret-value/);
    await db.query("UPDATE aigas_product_grants SET expires_at=now()-interval '1 second',approved_at=now()-interval '2 days' WHERE tenant_id=$1 AND product_slug='secure-chat'", [tenant]);
    await assert.rejects(authorize(user, randomUUID(), [{ role: 'user', content: 'SYNTHETIC safe' }]), { status: 403 });
    console.log(JSON.stringify({ at: new Date().toISOString(), requestId, deniedId, cancellationId, providerStatus: 'NOT_CALLED', usage: null, conservativeQuotaCharge: 4096, result: 'LOCAL_POLICY_ONLY_PASS' }));
  } finally { if (poolStarted) await database().end(); await db.end(); }
});
