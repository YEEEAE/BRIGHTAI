// Owner decision register for the commercial display of AIGAS products.
//
// The owner supplied a non-binding marketing starting price for the suite.
// Licence approval, individual licence decisions and service terms remain gated.
//
// Kernel is the shared foundation. It is never a product row here, never a
// separately licensed line and never a billable item. The five products are
// independent; approving one product never approves another.

export const PRODUCT_SLUGS = Object.freeze(['firewall', 'ledger', 'human-gate', 'risk-engine', 'secure-chat']);

export const LICENCE_MODELS = Object.freeze(['SUBSCRIPTION', 'PERPETUAL', 'ON_PREMISE']);

const notApproved = slug => Object.freeze({
  slug,
  state: 'NOT_APPROVED',
  model: null,
  price: null,
  currency: null,
  billingPeriod: null,
  ownerDecisionRef: null,
  approvedAt: null,
  note: 'لم يصدر قرار مالك معتمد بسعر أو نموذج ترخيص لهذا المنتج.',
});

// Owner decisions are appended here only after a written approval that names the
// product, the licence model, the price, the currency, the billing period and
// the decision reference. An entry without all of them is ignored by the reader.
export const OWNER_DECISIONS = Object.freeze([]);

export const COMMERCIAL_OFFER = Object.freeze({
  version: '2026-12-02',
  state: 'NOT_APPROVED',
  approvedBy: null,
  approvedAt: null,
  suiteStartingPrice: Object.freeze({
    amount: 1999,
    currency: 'SAR',
    billingPeriod: 'MONTHLY',
    ownerDecisionRef: '2026-12-21 explicit owner instruction; marketing starting price only',
  }),
  products: Object.freeze(Object.fromEntries(PRODUCT_SLUGS.map(slug => [slug, notApproved(slug)]))),
  kernel: Object.freeze({
    separatelyLicensed: false,
    fee: 0,
    note: 'AIGAS Kernel أساس مشترك ضمن المنتجات المعتمدة، ولا يُباع أو يُرخّص كمنتج مستقل ولا يحمل رسمًا منفصلًا.',
  }),
  terms: Object.freeze({
    state: 'NOT_APPROVED',
    sla: null,
    support: null,
    retention: null,
    note: 'شروط الخدمة وSLA والاحتفاظ غير معتمدة للنشر التجاري؛ لا تُعرض كالتزام.',
  }),
});

const isNonEmpty = value => typeof value === 'string' && value.trim().length >= 2;

function approvedDecision(slug, decision) {
  if (!decision || decision.state !== 'APPROVED') return null;
  if (!LICENCE_MODELS.includes(decision.model)) return null;
  if (!Number.isFinite(decision.price) || decision.price < 0) return null;
  if (!isNonEmpty(decision.currency) || !isNonEmpty(decision.ownerDecisionRef)) return null;
  if (!isNonEmpty(decision.billingPeriod)) return null;
  if (!PRODUCT_SLUGS.includes(slug)) return null;
  return Object.freeze({
    slug,
    state: 'APPROVED',
    model: decision.model,
    price: decision.price,
    currency: decision.currency,
    billingPeriod: decision.billingPeriod,
    ownerDecisionRef: decision.ownerDecisionRef,
    approvedAt: decision.approvedAt ?? null,
  });
}

// Per-product commercial display. A missing or partial owner decision is never
// rounded up into a price. When not approved, no numeric field is returned.
export function commercialOfferFor(slug, offer = COMMERCIAL_OFFER) {
  const base = offer?.products?.[slug] ?? notApproved(slug);
  const decision = (offer?.ownerDecisions ?? OWNER_DECISIONS).find(item => item?.slug === slug);
  const approved = approvedDecision(slug, decision);
  if (offer?.state !== 'APPROVED' || !approved) {
    return {
      allowed: false,
      state: 'NOT_APPROVED',
      reason: 'NO_OWNER_APPROVED_PRICE',
      model: null,
      price: null,
      currency: null,
      billingPeriod: null,
      ownerDecisionRef: null,
      note: base.note,
      kernel: offer?.kernel ?? COMMERCIAL_OFFER.kernel,
      terms: offer?.terms ?? COMMERCIAL_OFFER.terms,
    };
  }
  return {
    allowed: true,
    state: 'APPROVED',
    reason: 'OWNER_DECISION_RECORDED',
    ...approved,
    note: null,
    kernel: offer.kernel,
    terms: offer.terms,
  };
}

export function offerIsApproved(offer = COMMERCIAL_OFFER) {
  return offer?.state === 'APPROVED'
    && PRODUCT_SLUGS.every(slug => commercialOfferFor(slug, offer).allowed === true);
}

// Fails closed for any page that asks to display a price without an approval.
export function priceForDisplay(slug, offer = COMMERCIAL_OFFER) {
  const entry = commercialOfferFor(slug, offer);
  return entry.allowed ? { price: entry.price, currency: entry.currency, model: entry.model, billingPeriod: entry.billingPeriod } : null;
}

// Server-side invariant used by tests and by any future offer loader: Kernel is
// not a product, no product is implied by another, and no price exists without
// an approved decision that names its owner reference.
export function validateCommercialOffer(offer = COMMERCIAL_OFFER) {
  if (offer.products && Object.hasOwn(offer.products, 'kernel')) {
    throw new Error('KERNEL_MUST_NOT_BE_A_PRODUCT');
  }
  for (const slug of PRODUCT_SLUGS) {
    const entry = commercialOfferFor(slug, offer);
    if (entry.allowed && (!Number.isFinite(entry.price) || !entry.ownerDecisionRef)) {
      throw new Error(`UNAPPROVED_PRICE:${slug}`);
    }
    if (!entry.allowed && entry.price !== null) {
      throw new Error(`PRICE_WITHOUT_APPROVAL:${slug}`);
    }
  }
  return true;
}
