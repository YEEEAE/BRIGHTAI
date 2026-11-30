import test from 'node:test';
import assert from 'node:assert/strict';
import { accessPath, povJourney, productJourney, trialPath } from '../src/shared/access-journey.mjs';
import { productNavigation } from '../src/shared/product-navigation.mjs';

test('each product exposes show, trial, result and access-request stages', () => {
  for (const product of productNavigation) {
    const stages = productJourney(product.slug, { track: 'production' });
    assert.deepEqual(stages.map(stage => stage.id), ['show', 'trial', 'result', 'request']);
    assert.equal(stages[0].href, `/products/${product.slug}/`);
    assert.equal(stages[1].href, `/app/trial/?product=${product.slug}`);
    assert.match(stages[2].href, new RegExp(`^/demo/governance/\\?product=${product.slug}$`));
    assert.equal(stages[3].href, `/request-access/?track=production&product=${product.slug}`);
    for (const stage of stages) assert.match(stage.href, /^\/(?!\/)/);
  }
  assert.deepEqual(productJourney('unknown'), []);
});

test('the PoV journey stays synthetic and never implies an automatic charge', () => {
  const stages = povJourney('firewall');
  assert.equal(stages.length, 4);
  assert.equal(stages[1].syntheticData, true);
  assert.equal(stages[2].syntheticData, true);
  for (const stage of stages) {
    assert.equal(stage.automaticCharge, false);
    assert.equal(stage.automaticRenewal, false);
  }
});

test('access and trial paths stay same-origin and product-scoped', () => {
  assert.equal(accessPath('ledger'), '/request-access/?product=ledger');
  assert.equal(accessPath('ledger', 'beta'), '/request-access/?track=beta&product=ledger');
  assert.equal(accessPath('unknown'), '/request-access/');
  assert.equal(trialPath('ledger'), '/app/trial/?product=ledger');
  assert.equal(trialPath('unknown'), '/app/trial/');
});
