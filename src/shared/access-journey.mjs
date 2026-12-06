import { productForSlug } from './product-navigation.mjs';

export const accessTracks = Object.freeze({
  trial: { label: 'تجربة محدودة', request: 'طلب تجربة محدودة' },
  beta: { label: 'نسخة تجريبية مغلقة', request: 'طلب دعوة للنسخة التجريبية المغلقة' },
  production: { label: 'تشغيل مؤسسي', request: 'طلب مراجعة للتشغيل المؤسسي' },
});

export const accessTrack = value => Object.hasOwn(accessTracks, value) ? value : 'trial';

export function accessPath(slug, track = 'trial') {
  const query = new URLSearchParams();
  if (track !== 'trial') query.set('track', accessTrack(track));
  const product = productForSlug(slug);
  if (product) query.set('product', product.slug);
  return query.size ? `/request-access/?${query}` : '/request-access/';
}

export function trialPath(slug) {
  const product = productForSlug(slug);
  return product ? `/app/trial/?product=${product.slug}` : '/app/trial/';
}

export function trialWorkspaceEntryPath(slug) {
  const product = productForSlug(slug);
  return product ? '/auth/trial/?' + new URLSearchParams({ product: product.slug }) : '/auth/trial/';
}

export function trialAccountPath(slug) {
  const product = productForSlug(slug);
  return `/auth/sign-up/?trial=48h${product ? `&product=${product.slug}` : ''}`;
}

// One ordered public journey per product. It is navigation only: every stage
// re-authorizes on the server, and a product page never implies that another
// product is purchased or that a trial has been approved.
export const productJourneyStages = Object.freeze(['show', 'trial', 'result', 'request']);

export function productJourney(slug, { track = 'trial' } = {}) {
  const product = productForSlug(slug);
  if (!product) return [];
  const resultQuery = new URLSearchParams({ product: product.slug });
  return [
    { id: 'show', label: 'شاهد الدور', detail: 'افهم دور المنتج وحدوده قبل أي التزام.', href: product.publicPath },
    { id: 'trial', label: 'جرّب ببيانات اصطناعية', detail: 'تجربة محدودة ببيانات اصطناعية افتراضيًا؛ لا دفع تلقائي.', href: trialWorkspaceEntryPath(product.slug) },
    { id: 'result', label: 'راجع النتيجة', detail: 'نتيجة المختبر توضيحية ولا تُعد قياس أثر أو امتثالًا.', href: `/demo/governance/?${resultQuery}` },
    { id: 'request', label: 'اطلب الوصول', detail: 'يُراجع النطاق قبل أي عرض سعر أو ترخيص معتمد.', href: accessPath(product.slug, track) },
  ];
}

// PoV is a pre-purchase evaluation, not a sale. The public view shows the same
// four stages with explicit synthetic-data and no-automatic-charge constraints.
export const povStages = Object.freeze([
  { id: 'show', label: 'عرض النطاق' },
  { id: 'trial', label: 'تجربة PoV ببيانات اصطناعية' },
  { id: 'result', label: 'تقرير مخرجات (مسودة)' },
  { id: 'request', label: 'طلب وصول أو عرض معتمد' },
]);

export function povJourney(slug, options = {}) {
  const stages = productJourney(slug, options);
  if (!stages.length) return [];
  return stages.map((stage, index) => ({
    ...stage,
    label: povStages[index].label,
    syntheticData: stage.id === 'trial' || stage.id === 'result',
    automaticCharge: false,
    automaticRenewal: false,
  }));
}
