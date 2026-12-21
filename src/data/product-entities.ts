// Stable public identities for the AIGAS platform and its five products.
// Definitional only: no availability, pricing, certification, performance or
// third-party endorsement is asserted here. `@id` values are permanent and
// must be reused wherever a page, document or dataset references the entity.
export const publicOrigin = 'https://brightai.live';
export const organizationId = `${publicOrigin}/#organization`;
export const aigasEntityId = `${publicOrigin}/#aigas`;

export type ProductSlug = 'firewall' | 'risk-engine' | 'human-gate' | 'ledger' | 'secure-chat';

type ProductEntity = {
  slug: ProductSlug;
  name: string;
  arabicName: string;
  entityId: string;
  path: string;
  category: string;
  definition: string;
};

export const productEntityList: readonly ProductEntity[] = [
  {
    slug: 'firewall', name: 'AIGAS Firewall', arabicName: 'جدار حماية الذكاء الاصطناعي',
    entityId: `${publicOrigin}/products/firewall/#software`, path: '/products/firewall/', category: 'SecurityApplication',
    definition: 'منتج مستقل لفحص طلبات الذكاء الاصطناعي ومخرجاتها عند نقطة تكامل معتمدة، وتطبيق قرار السياسة (سماح أو تنبيه أو تنقيح أو تصعيد أو حجب) وفق هوية الفاعل والبيانات والوجهة.',
  },
  {
    slug: 'risk-engine', name: 'AIGAS Risk Engine', arabicName: 'إدارة مخاطر الذكاء الاصطناعي',
    entityId: `${publicOrigin}/products/risk-engine/#software`, path: '/products/risk-engine/', category: 'BusinessApplication',
    definition: 'منتج مستقل لتسجيل حالات استخدام الذكاء الاصطناعي وأصولها، وتقدير الخطر الأولي والمتبقي في سياق محدد، وإنتاج نتائج مفسّرة قابلة للمراجعة وإعادة الاعتماد.',
  },
  {
    slug: 'human-gate', name: 'AIGAS Human Gate', arabicName: 'الإشراف البشري والموافقات',
    entityId: `${publicOrigin}/products/human-gate/#software`, path: '/products/human-gate/', category: 'BusinessApplication',
    definition: 'منتج مستقل يوقف الإجراء الحساس على الذكاء الاصطناعي حتى يراجعه مخوّل ويقرر، ويربط الإذن بالطلب والسياق والصلاحية والمهلة قبل التنفيذ.',
  },
  {
    slug: 'ledger', name: 'AIGAS Ledger', arabicName: 'سجل تدقيق الذكاء الاصطناعي',
    entityId: `${publicOrigin}/products/ledger/#software`, path: '/products/ledger/', category: 'BusinessApplication',
    definition: 'منتج مستقل لتوثيق أحداث وقرارات حوكمة الذكاء الاصطناعي وربطها بسياقها ونسخة السياسة، وتجميع أدلة قابلة للتصدير والتحقق.',
  },
  {
    slug: 'secure-chat', name: 'AIGAS Secure Chat', arabicName: 'محادثات الذكاء الاصطناعي المؤسسية',
    entityId: `${publicOrigin}/products/secure-chat/#software`, path: '/products/secure-chat/', category: 'BusinessApplication',
    definition: 'منتج مستقل لمحادثة ذكاء اصطناعي مؤسسية تجري ضمن حدود الهوية والصلاحيات وسياسة البيانات المعتمدة للمنشأة.',
  },
];

export const productEntityBySlug = new Map(productEntityList.map(product => [product.slug, product]));

export const aigasPlatformEntity = {
  '@type': 'SoftwareApplication',
  '@id': aigasEntityId,
  name: 'AIGAS',
  alternateName: ['AIGAS Suite', 'منظومة AIGAS', 'منصة حوكمة الذكاء الاصطناعي AIGAS'],
  description: 'منظومة حوكمة وأمان الذكاء الاصطناعي من BRIGHTAI: خمسة منتجات مستقلة وظيفيًا فوق طبقة مشتركة للهوية والصلاحيات والسياسة تُعرف باسم AIGAS Kernel.',
  applicationCategory: 'BusinessApplication',
  url: `${publicOrigin}/products/`,
  inLanguage: ['ar-SA', 'ar', 'en'],
  provider: { '@id': organizationId },
} as const;

// One SoftwareApplication node per product. Built from the canonical page so
// the node's url and description always match the page that declares it.
export function productApplicationEntity(slug: ProductSlug) {
  const product = productEntityBySlug.get(slug);
  if (!product) throw new Error(`Unknown product entity: ${slug}`);
  return {
    '@type': 'SoftwareApplication',
    '@id': product.entityId,
    name: product.name,
    alternateName: [product.arabicName],
    description: product.definition,
    applicationCategory: product.category,
    url: `${publicOrigin}${product.path}`,
    inLanguage: 'ar-SA',
    isPartOf: { '@id': aigasEntityId },
    provider: { '@id': organizationId },
  };
}

// Referenced from the Organization node so the five products stay attached to
// the publisher in one graph instead of being re-declared per page.
export const productReferences = productEntityList.map(product => ({ '@id': product.entityId }));
