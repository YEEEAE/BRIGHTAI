import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { installSchema, applyFixtureMigrations, localDatabaseUrl } from './helpers/database.mjs';

const url = localDatabaseUrl('R128_CONTRACT_TEST_DATABASE_URL');
test('operator contract scope, concurrent replay, renewal, atomic bundle changes and revocation', { skip: !url }, async () => {
  const owner = new pg.Client({ connectionString: url });
  await owner.connect();
  const runtime = new URL(url);
  runtime.username = 'aigas_app_login';
  runtime.password = '';
  process.env.DATABASE_URL = runtime.href;
  process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
  process.env.AIGAS_REQUIRE_RLS = 'true';
  const { applyContract, catalog } = await import('../src/server/kernel/commercial.mjs');
  const { database } = await import('../src/server/kernel/db.mjs');
  try {
    await installSchema(owner, { through: '0066' });
    const a = randomUUID(), b = randomUUID(), userId = randomUUID(), other = randomUUID();
    await owner.query('INSERT INTO neon_auth."user"(id) VALUES ($1),($2)', [userId, other]);
    await owner.query("INSERT INTO aigas_tenants(id,name) VALUES ($1,'Synthetic A'),($2,'Synthetic B')", [a,b]);
    await owner.query("INSERT INTO aigas_trial_operators(user_id,status,approval_reference) VALUES ($1,'ACTIVE','TEST-OP')", [userId]);
    for (let i=0; i<2; i++) await applyFixtureMigrations(owner, { after:'0066', through:'0067' });
    await owner.query(`INSERT INTO aigas_billing_operators(contract_ref,tenant_id,user_id,approval_reference,expires_at)
      VALUES ('TEST-A',$1,$2,'TEST-APPROVAL',now()+interval '1 day')`, [a,userId]);
    const activate = product => ({ product, version:0, action:'ACTIVATE', kind:'SUBSCRIPTION',
      startsAt:new Date(Date.now()-60000).toISOString(), endsAt:new Date(Date.now()+86400000).toISOString() });
    const event = lines => ({ eventId:randomUUID(), contract:'TEST-A', decision:'TEST-1', lines });
    const send = body => applyContract({ userId },null,body);
    const first = event([activate('firewall')]);
    await assert.rejects(applyContract({ userId:other },null,first), {status:403});
    await assert.rejects(send({...first,contract:'TEST-B'}), {status:403});
    await assert.rejects(send({...first,tenantId:b}), {status:400});
    const receipts = await Promise.all([send(first),send(first)]);
    assert.deepEqual(receipts.map(x=>x.duplicate).sort(),[false,true]);
    await assert.rejects(send({...first,decision:'TEST-2'}), {status:409});
    const remaining = catalog.filter(p=>p.slug!=='firewall').map(p=>activate(p.slug));
    await assert.rejects(send(event([...remaining,{...activate('secure-chat'),version:2}].slice(1))),{status:400});
    await assert.rejects(send(event([activate('ledger'),{...activate('secure-chat'),version:2}])),{status:409});
    assert.equal((await owner.query('SELECT * FROM aigas_product_entitlements')).rowCount,1);
    assert.equal((await send(event(remaining))).lines.length,4);
    assert.equal((await owner.query("SELECT * FROM aigas_product_entitlements WHERE tenant_id=$1 AND state='ACTIVE'",[a])).rowCount,5);
    const change = (action,version,extra={}) => send(event([{product:'firewall',action,version,...extra}]));
    await change('RENEW',1,{endsAt:new Date(Date.now()+172800000).toISOString()});
    await change('SUSPEND',2);
    await assert.rejects(change('RENEW',3,{endsAt:new Date(Date.now()+259200000).toISOString()}),{status:409});
    await change('RESUME',3);
    await change('REVOKE',4);
    await assert.rejects(change('RESUME',5),{status:409});
    assert.equal((await owner.query('SELECT * FROM aigas_contract_events')).rowCount,6);
    assert.equal((await owner.query('SELECT * FROM aigas_product_entitlements WHERE tenant_id=$1',[b])).rowCount,0);
    await owner.query('UPDATE aigas_billing_operators SET revoked_at=now()');
    await assert.rejects(send(first),{status:403});
  } finally {
    await database().end();
    await owner.end();
  }
});
