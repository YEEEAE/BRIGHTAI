import { PRODUCT_SLUGS, COMMERCIAL_OFFER } from '../data/commercial-offer.mjs';
import { accessPath } from '../shared/access-journey.mjs';

export const readinessManifest = Object.freeze(Object.fromEntries(
  ['kernel', ...PRODUCT_SLUGS].map(slug => {
    const demo = Object.freeze({
      claim: slug === 'kernel' ? 'مسار Kernel الاصطناعي' : 'مختبر بحساب ببيانات اصطناعية',
      evidence: 'T01-E02',
      owner: 'فريق المنتج',
      scope: 'authenticated-synthetic',
      expiry: null, // Source-bound demonstration. Reverify on each candidate build.
      href: `/app/lab/${slug}/`,
    });
    return [slug, Object.freeze({ demo, pilot: null, production: null })];
  }),
));

export const localModelClaim = Object.freeze({
  claim: 'وثّق اختبار R6.1 تشغيل qwen3.5:4b على Ollama محليًا بمدخلات اصطناعية. نطاق الدليل هو محوّل التطبيق في ذلك الاختبار.',
  evidence: 'T01-E04',
  owner: 'مالك سجل النماذج',
  scope: 'historical-local-synthetic',
  expiry: null,
});

export const claimRegister = Object.freeze([
  ...Object.values(readinessManifest).map(entry => entry.demo),
  localModelClaim,
  { claim: 'إتاحة Pilot أو تشغيل إنتاجي', evidence: 'E71-20', owner: 'مالك المنتج', scope: 'غير مثبتة', expiry: null },
  { claim: 'سعر وترخيص وSLA ودعم واحتفاظ', evidence: 'E71-20', owner: 'المالك التجاري', scope: COMMERCIAL_OFFER.terms.state, expiry: null },
  { claim: 'حجم النموذج ومنشأ تدريبه', evidence: 'E71-07', owner: 'مالك سجل النماذج', scope: 'محجوب عن العرض العام', expiry: null },
]);

export const launchStages = Object.freeze(['demo', 'pilot', 'production']);
const stageCopy = {
  demo: ['مختبر بحساب', 'التجربة متاحة الآن ببيانات اصطناعية بعد تسجيل الدخول.', 'لا يوجد مختبر موثق.'],
  pilot: ['تقييم مؤسسي محدود', 'متاح ضمن النطاق المعتمد.', 'الإتاحة غير مثبتة.'],
  production: ['تشغيل إنتاجي', 'متاح ضمن النطاق المعتمد.', 'الجاهزية التشغيلية غير مثبتة.'],
};

export function productReadiness(slug, now = Date.now(), manifest = readinessManifest) {
  const entry = Object.hasOwn(manifest, slug) ? manifest[slug] : null;
  return launchStages.map(stage => {
    const proof = entry?.[stage];
    const current = Number.isFinite(now) && Boolean(proof?.claim && proof.evidence && proof.owner && proof.scope)
      && (stage === 'demo'
        ? proof.scope === 'authenticated-synthetic' && (proof.expiry === null || Date.parse(proof.expiry) > now)
        : proof.scope === stage && Boolean(proof.ownerDecisionRef) && Date.parse(proof.expiry) > now);
    const [label, available, unavailable] = stageCopy[stage];
    return { stage, label, current, text: current ? available : unavailable, href: current ? proof.href : null };
  });
}

export function scopeInquiry(slug) {
  return { href: accessPath(slug), label: 'استفسر عن نطاق التقييم' };
}

export function readinessFaq(rows, question = 'ما مراحل الوصول المثبتة؟') {
  return publicFaq(question, rows.map(({ label, text }) => `${label} — ${text}`).join(' '));
}

export function publicFaq(question, answer) {
  return {
    question,
    answer,
    schema: {
      '@type': 'FAQPage',
      mainEntity: [{ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } }],
    },
  };
}

export function publicLaunchDescription() {
  const rows = Object.keys(readinessManifest).flatMap(slug => productReadiness(slug));
  const demo = rows.some(row => row.stage === 'demo' && row.current);
  const institutional = rows.some(row => row.stage !== 'demo' && row.current);
  return [
    demo ? 'تجربة منتجات AIGAS متاحة الآن ببيانات اصطناعية بعد تسجيل الدخول.' : 'إتاحة المنتجات التجريبية غير مثبتة.',
    institutional ? 'راجع نطاق الإتاحة لكل منتج.' : 'إتاحة التقييم المؤسسي والجاهزية الإنتاجية غير مثبتتين.',
  ].join(' ');
}
