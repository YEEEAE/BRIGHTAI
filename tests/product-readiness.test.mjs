import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCT_SLUGS, commercialOfferFor } from '../src/data/commercial-offer.mjs';
import { productReadiness, readinessManifest, claimRegister } from '../src/server/product-readiness.mjs';

test('all product claims are traceable and only synthetic demonstrations are evidenced', () => {
  for (const slug of ['kernel', ...PRODUCT_SLUGS]) {
    assert.deepEqual(productReadiness(slug).map(row => row.current), [true, false, false]);
    assert.match(readinessManifest[slug].demo.href, /^\//);
  }
  for (const claim of claimRegister) {
    for (const key of ['claim', 'evidence', 'owner', 'scope']) assert.ok(claim[key]);
    assert.ok(Object.hasOwn(claim, 'expiry'));
  }
  assert.ok(PRODUCT_SLUGS.every(slug => commercialOfferFor(slug).allowed === false));
  assert.ok(productReadiness('__proto__').every(row => row.current === false));
});

test('pilot and production require independent, scoped, unexpired owner decisions', () => {
  const proof = {
    claim: 'Synthetic pilot approval fixture',
    evidence: 'FIXTURE',
    owner: 'Test owner',
    ownerDecisionRef: 'TEST-ONLY',
    scope: 'pilot',
    expiry: '2030-01-01T00:00:00Z',
  };
  const expiry = Date.parse(proof.expiry);
  const manifest = { firewall: { pilot: proof, production: proof } };
  assert.deepEqual(productReadiness('firewall', expiry - 1, manifest).map(row => row.current), [false, true, false]);
  assert.ok(productReadiness('firewall', expiry, manifest).every(row => !row.current));
  manifest.firewall.pilot = { ...proof, ownerDecisionRef: null };
  assert.ok(productReadiness('firewall', expiry - 1, manifest).every(row => !row.current));
});
