// Access acceptance matrix against a real PostgreSQL 18 schema.
//
// Proves the entitlement architecture the unified lab depends on:
//   * a new account sees consent and nothing else,
//   * an active trial writes, an expired trial is read-only,
//   * a paying workspace is not bound by the trial window,
//   * an enterprise member reaches the workspace with ANALYST authority,
//   * an enterprise manager reaches it with ADMIN authority,
//   * an invited trial member is never promoted to ADMIN,
//   * a workspace id is a selector, never a grant.
//
// Disposable localhost fixture only; no Neon, no customer data.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { installSchema, localDatabaseUrl, runtime } from './helpers/database.mjs';

const url = localDatabaseUrl('TRIAL_ENTITLEMENT_TEST_DATABASE_URL');

const statusOf = async promise => {
  try {
    await promise;
    return 'OK';
  } catch (error) {
    return error?.code ?? error?.message ?? 'UNKNOWN';
  }
};

test('entitlement matrix: trial, paid, enterprise, limited role and isolation', { skip: !url }, async () => {
  const owner = new pg.Pool({ connectionString: url, max: 4 });
  try {
    await installSchema(owner);
    await owner.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='aigas_app_login') THEN
        CREATE ROLE aigas_app_login LOGIN NOSUPERUSER NOBYPASSRLS;
      END IF;
    END $$`);
    await owner.query('GRANT aigas_runtime TO aigas_app_login');
    const runtimeUrl = new URL(url);
    runtimeUrl.username = 'aigas_app_login';
    runtimeUrl.password = '';

    const ids = {
      trialOwner: randomUUID(), trialMember: randomUUID(),
      enterpriseOwner: randomUUID(), enterpriseAdmin: randomUUID(), enterpriseMember: randomUUID(),
      stranger: randomUUID(),
    };
    for (const [key, id] of Object.entries(ids)) {
      await owner.query(
        'INSERT INTO neon_auth."user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',
        [id, `Synthetic ${key}`, `${key}@acme-sa.test`],
      );
    }
    const enterprise = randomUUID();
    await owner.query("INSERT INTO aigas_tenants(id,name) VALUES($1,'Synthetic Enterprise')", [enterprise]);
    await owner.query(
      "INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'OWNER'),($1,$3,'ADMIN'),($1,$4,'MEMBER')",
      [enterprise, ids.enterpriseOwner, ids.enterpriseAdmin, ids.enterpriseMember],
    );
    // The enterprise holds one product entitlement, not a bundle: Risk Engine.
    // Every other product must stay closed even though the workspace is licensed.
    await owner.query(
      "INSERT INTO aigas_product_access(tenant_id,product_slug,status) VALUES($1,'risk-engine','ENABLED')",
      [enterprise],
    );
    await owner.query(
      `INSERT INTO aigas_product_entitlements(tenant_id,product_slug,entitlement_kind,state,starts_at,ends_at,owner_decision_reference)
       VALUES($1,'risk-engine','SUBSCRIPTION','ACTIVE',now()-interval '1 day',now()+interval '30 days','OWNER-DECISION-RISK')`,
      [enterprise],
    );

    // The trial workspace is created by the real definer, exactly as the app does.
    const startTrial = async userId => {
      const client = await owner.connect();
      try {
        await client.query('BEGIN');
        await runtime(client);
        await client.query("SELECT set_config('aigas.user_id',$1,true)", [userId]);
        const { rows: [row] } = await client.query(
          'SELECT public.aigas_start_trial_workspace($1,$2,NULL) AS tenant_id', [userId, 'trial-consent-v1'],
        );
        await client.query('COMMIT');
        return row.tenant_id;
      } finally {
        client.release();
      }
    };
    const trial = await startTrial(ids.trialOwner);
    await owner.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES($1,$2,'MEMBER')", [trial, ids.trialMember]);

    process.env.DATABASE_URL = runtimeUrl.href;
    process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
    process.env.AIGAS_REQUIRE_RLS = 'true';
    const svc = await import('../src/server/trial/service.mjs');

    // 1. A new account has no workspace: consent only, no invented data.
    const fresh = await svc.summary({ userId: ids.stranger }, null);
    assert.equal(fresh.state, 'pending_consent');
    assert.equal(fresh.access.mode, 'NONE');
    assert.equal(fresh.tenant_id, null);
    assert.equal(await statusOf(svc.addAsset({ userId: ids.stranger }, null, { name: 'Synthetic', purpose: 'Synthetic purpose' })), 'TRIAL_NOT_STARTED');

    // 2. An enterprise member reaches the workspace as ANALYST, not ADMIN.
    const member = await svc.summary({ userId: ids.enterpriseMember }, null);
    assert.equal(member.state, 'licensed');
    assert.equal(member.tenant_id, enterprise);
    assert.equal(member.role, 'ANALYST');
    assert.equal(member.access.mode, 'ENTERPRISE');
    assert.equal(member.access.source, 'MEMBERSHIP');
    assert.equal(member.access.can_write, true);
    assert.equal(member.lifecycle.state, 'licensed');
    assert.equal(member.lifecycle.remaining_ms, null);
    const created = await svc.addAsset({ userId: ids.enterpriseMember }, null, { name: 'Enterprise asset', purpose: 'Synthetic enterprise purpose' });
    assert.equal(created.blocked, false);
    const listed = await svc.listAssets({ userId: ids.enterpriseMember }, null);
    assert.equal(listed.assets.length, 1);
    // A Risk Engine licence never opens Firewall, Human Gate or Secure Chat.
    assert.equal(member.products['risk-engine'].enabled, true);
    assert.equal(member.products.firewall.enabled, false);
    assert.equal(member.products['secure-chat'].enabled, false);
    assert.equal(
      await statusOf(svc.addCheck({ userId: ids.enterpriseMember }, null, { text: 'نص اصطناعي للمراجعة فقط' })),
      'PRODUCT_NOT_ENABLED',
    );
    assert.equal(
      await statusOf(svc.listApprovals({ userId: ids.enterpriseMember }, null)),
      'PRODUCT_NOT_ENABLED',
    );
    // A limited member cannot decide a Human Gate request.
    assert.equal(await statusOf(svc.decideApproval({ userId: ids.enterpriseMember }, null, randomUUID(), { decision: 'approve', reason: 'synthetic' })), 'FORBIDDEN');

    // 3. An enterprise manager keeps managerial authority.
    const admin = await svc.summary({ userId: ids.enterpriseAdmin }, null);
    assert.equal(admin.role, 'ADMIN');
    assert.equal(admin.access.can_write, true);

    // 4. An invited trial member is an ANALYST, never promoted to ADMIN.
    const trialMember = await svc.summary({ userId: ids.trialMember }, null);
    assert.equal(trialMember.state, 'active');
    assert.equal(trialMember.role, 'ANALYST');
    assert.equal(trialMember.access.mode, 'TRIAL');
    assert.equal(await statusOf(svc.decideApproval({ userId: ids.trialMember }, null, randomUUID(), { decision: 'approve', reason: 'synthetic' })), 'FORBIDDEN');

    // 5. The 48-hour window is enforced by the backend, not the countdown.
    await owner.query(
      `UPDATE aigas_trial_workspaces SET state='active', started_at=now()-interval '60 hours',
         expires_at=now()-interval '12 hours', expiring_at=now()-interval '18 hours',
         read_only_until=now()+interval '6 days' WHERE tenant_id=$1`, [trial],
    );
    const expired = await svc.summary({ userId: ids.trialOwner }, null);
    assert.equal(expired.state, 'read_only_export');
    assert.equal(expired.lifecycle.can_write, false);
    assert.equal(expired.lifecycle.can_read, true);
    assert.equal(await statusOf(svc.addAsset({ userId: ids.trialOwner }, null, { name: 'Late asset', purpose: 'Synthetic late purpose' })), 'TRIAL_READ_ONLY');

    // 6. A paying customer is not forced onto the expired trial window.
    const { applyContract } = await import('../src/server/kernel/commercial.mjs');
    const operator = randomUUID();
    await owner.query('INSERT INTO neon_auth."user"(id) VALUES ($1)', [operator]);
    await owner.query("INSERT INTO aigas_trial_operators(user_id,status,approval_reference) VALUES ($1,'ACTIVE','TEST-OP')", [operator]);
    await owner.query(`INSERT INTO aigas_billing_operators(contract_ref,tenant_id,user_id,approval_reference,expires_at)
      VALUES ('TEST-CONVERSION',$1,$2,'TEST-APPROVAL',now()+interval '1 day')`, [trial,operator]);
    const issue = line => applyContract({userId:operator},null,{contract:'TEST-CONVERSION',decision:'TEST-1',
      eventId:randomUUID(),lines:[line]});
    const activate = product => issue({product,version:0,action:'ACTIVATE',kind:'SUBSCRIPTION',
      startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString()});
    await assert.rejects(activate('firewall'),{status:409});
    const clock = async () => (await owner.query('SELECT started_at,expires_at,read_only_until FROM aigas_trial_workspaces WHERE tenant_id=$1',[trial])).rows[0];
    const before = await clock();
    await owner.query("UPDATE aigas_billing_operators SET retention_reference='TEST-RETENTION', retain_until=now()+interval '31 days' WHERE contract_ref='TEST-CONVERSION'");
    await activate('firewall');
    const after = await clock();
    assert.deepEqual(after.started_at,before.started_at);
    assert.deepEqual(after.expires_at,before.expires_at);
    assert.ok(after.read_only_until>before.read_only_until);
    const paid = await svc.summary({ userId: ids.trialOwner }, null);
    assert.equal(paid.state, 'licensed');
    assert.equal(paid.access.mode, 'ENTERPRISE');
    assert.equal(paid.access.source, 'LICENSE');
    assert.equal(paid.access.can_write, true);
    assert.equal(paid.tenant_id,trial);
    assert.deepEqual(paid.counts,expired.counts);
    assert.equal(paid.products.firewall.enabled,true);
    assert.equal(paid.products['risk-engine'].enabled,false);
    assert.equal(await statusOf(svc.addAsset({userId:ids.trialOwner},null,{name:'Paid asset',purpose:'Synthetic paid purpose'})), 'PRODUCT_NOT_ENABLED');
    assert.equal(await statusOf(svc.report({userId:ids.trialOwner},null)), 'EXPORT_DENIED');
    await activate('risk-engine');
    const paidWrite = await svc.addAsset({ userId: ids.trialOwner }, null, { name: 'Paid asset', purpose: 'Synthetic paid purpose' });
    assert.equal(paidWrite.blocked, false);

    await issue({action:'SUSPEND',product:'risk-engine',version:1});
    assert.equal(await statusOf(svc.listAssets({userId:ids.trialOwner},null)), 'PRODUCT_NOT_ENABLED');
    await owner.query("INSERT INTO aigas_memberships(tenant_id,user_id,role) VALUES ($1,$2,'MEMBER')",[enterprise,ids.trialOwner]);
    const switched = await svc.summary({userId:ids.trialOwner},enterprise);
    assert.equal(switched.tenant_id,enterprise);
    assert.equal(switched.role,'ANALYST');
    assert.equal((await svc.summary({userId:ids.trialOwner},trial)).tenant_id,trial);

    // 7. A workspace id never grants scope.
    assert.equal(
      await statusOf(svc.listAssets({ userId: ids.enterpriseMember }, trial)),
      'WORKSPACE_FORBIDDEN',
    );

    // 8. Tenant isolation still holds: the enterprise query never sees trial rows.
    const enterpriseAssets = await svc.listAssets({ userId: ids.enterpriseMember }, null);
    assert.ok(enterpriseAssets.assets.every(asset => asset.tenant_id === enterprise));
  } finally {
    await owner.end();
  }
});
