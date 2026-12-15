import test from 'node:test';
import assert from 'node:assert/strict';
import { requireExploration } from '../src/server/kernel/exploration.mjs';

test('extended trial never treats quota as authority', async t => {
  const previous = process.env.AIGAS_TRIAL_OPERATIONS;
  t.after(() => {
    if (previous === undefined) delete process.env.AIGAS_TRIAL_OPERATIONS;
    else process.env.AIGAS_TRIAL_OPERATIONS = previous;
  });
  let charges = 0;
  const db = { async query(sql) {
    if (sql.includes('to_regclass')) return { rows: [{ ready: true }] };
    if (sql.includes('aigas_exploration_consume')) {
      charges++;
      return { rows: [{ allowed: true }] };
    }
    return { rows: ['firewall','risk-engine','human-gate','ledger','secure-chat'].map(product_slug => ({ product_slug, active:true })) };
  }};
  const check = (product, operation) => requireExploration(db,'tenant',product,operation);
  const deny = (...args) => assert.rejects(check(...args),{code:'EXPLORATION_CAPABILITY_DENIED'});
  delete process.env.AIGAS_TRIAL_OPERATIONS;
  await deny('firewall','evaluate');
  process.env.AIGAS_TRIAL_OPERATIONS='extended';
  for (const [product,op] of [['firewall','create'],['risk-engine','delete'],['human-gate','policy'],['human-gate','delegate'],['ledger','create'],['ledger','export'],['secure-chat',null],['secure-chat','agent.run.start'],['firewall','assess'],['ledger','unknown']]) await deny(product,op);
  assert.equal(charges,0);
  for (const [product,op] of [['firewall','evaluate'],['risk-engine','assess'],['human-gate','create'],['ledger','verify'],['secure-chat','browse']]) assert.equal(await check(product,op),true);
  assert.equal(charges,5);
  assert.equal(await check('missing','list'),false);
});
