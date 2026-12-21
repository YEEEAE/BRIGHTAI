import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMERCIAL_OFFER, OWNER_DECISIONS, PRODUCT_SLUGS,
  commercialOfferFor, offerIsApproved, priceForDisplay, validateCommercialOffer,
} from '../src/data/commercial-offer.mjs';

test('marketing starting prices are separate from individual licence and SLA approval gates', async () => {
  const { MARKETING_STARTING_PRICES } = await import('../src/data/marketing-prices.mjs');
  assert.deepEqual(MARKETING_STARTING_PRICES, {
    currency: 'SAR',
    billingPeriod: 'MONTHLY',
    individualProduct: 488,
    completeSuite: 1999,
    finalPriceNote: 'السعر النهائي يتحدد بعد فهم نطاق الاستخدام والبنية التحتية والتكاملات ومتطلبات التشغيل، ويثبت في عرض مكتوب.',
    source: 'Explicit owner instruction received 2026-12-21',
  });
  const { amount, currency, billingPeriod, ownerDecisionRef } = COMMERCIAL_OFFER.suiteStartingPrice;
  assert.deepEqual({ amount, currency, billingPeriod }, { amount: 1999, currency: 'SAR', billingPeriod: 'MONTHLY' });
  assert.match(ownerDecisionRef, /marketing starting price only/);
  assert.equal(COMMERCIAL_OFFER.state, 'NOT_APPROVED');
  assert.equal(offerIsApproved(), false);
  for (const slug of PRODUCT_SLUGS) {
    const offer = commercialOfferFor(slug);
    assert.equal(offer.allowed, false);
    assert.equal(offer.reason, 'NO_OWNER_APPROVED_PRICE');
    assert.equal(offer.price, null);
    assert.equal(offer.model, null);
    assert.equal(priceForDisplay(slug), null);
  }
  assert.equal(COMMERCIAL_OFFER.terms.state, 'NOT_APPROVED');
  assert.equal(COMMERCIAL_OFFER.terms.sla, null);
  assert.equal(COMMERCIAL_OFFER.kernel.separatelyLicensed, false);
  assert.equal(COMMERCIAL_OFFER.kernel.fee, 0);
  assert.equal(Object.hasOwn(COMMERCIAL_OFFER.products, 'kernel'), false);
  assert.equal(validateCommercialOffer(), true);
});

test('a complete synthetic owner decision is the only way a price appears', () => {
  const approved = {
    ...COMMERCIAL_OFFER,
    state: 'APPROVED',
    ownerDecisions: [
      { slug: 'firewall', state: 'APPROVED', model: 'SUBSCRIPTION', price: 0, currency: 'SAR', billingPeriod: 'ANNUAL', ownerDecisionRef: 'SYNTHETIC-OWNER-1', approvedAt: '2026-11-30T00:00:00.000Z' },
    ],
  };
  const firewall = commercialOfferFor('firewall', approved);
  assert.equal(firewall.allowed, true);
  assert.equal(firewall.price, 0);
  assert.equal(firewall.currency, 'SAR');
  assert.equal(firewall.billingPeriod, 'ANNUAL');
  // Another product is not approved by the same decision.
  assert.equal(commercialOfferFor('ledger', approved).allowed, false);
  // A partial decision is not enough.
  const partial = { ...approved, ownerDecisions: [{ slug: 'firewall', state: 'APPROVED', model: 'SUBSCRIPTION', price: 10 }] };
  assert.equal(commercialOfferFor('firewall', partial).allowed, false);
  // An unknown licence model is refused.
  const unknown = { ...approved, ownerDecisions: [{ ...approved.ownerDecisions[0], model: 'FREE' }] };
  assert.equal(commercialOfferFor('firewall', unknown).allowed, false);
  // Kernel can never be inserted as a product.
  assert.throws(() => validateCommercialOffer({ ...approved, products: { ...approved.products, kernel: {} } }), /KERNEL_MUST_NOT_BE_A_PRODUCT/);
  assert.equal(OWNER_DECISIONS.length, 0);
});
