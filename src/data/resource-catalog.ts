// Resource hub catalog — shared between the hub page and the tool registry.
// Only real, locally implemented resources appear here.

export interface ResourceEntry {
  slug: string;
  title: string;
  summary: string;
  benefit: string;
  type: 'interactive' | 'template' | 'checklist' | 'guide' | 'reference' | 'comparison';
  typeLabel: string;
  formats: string[];
  topic: string;
  role: string;
  version: string;
  updatedAt: string;
  usageTime: string;
  url: string;
  cta: string;
}

export const RESOURCE_CATALOG: ResourceEntry[] = [
  {
    slug: 'ai-governance-readiness', type: 'interactive', typeLabel: 'أداة تفاعلية',
    title: 'تقييم جاهزية حوكمة الذكاء الاصطناعي',
    summary: '36 سؤالًا عبر ستة محاور تقيس جاهزية منشأتك للحوكمة مع فجوات مرتبة بالأولوية.',
    benefit: 'تحصل على نتيجة عامة ولكل محور، ونقاط قوة وفجوات، وخطة 30/60/90 يومًا، وتقرير PDF.',
    formats: ['HTML', 'PDF', 'طباعة'], topic: 'الحوكمة', role: 'مسؤول الحوكمة',
    version: '1.0', updatedAt: '2026-12-28', usageTime: '15–20 دقيقة',
    url: '/resources/ai-governance-readiness/', cta: 'ابدأ التقييم',
  },
  {
    slug: 'ai-use-policy-generator', type: 'interactive', typeLabel: 'مولد',
    title: 'مولد سياسة استخدام الذكاء الاصطناعي',
    summary: 'استمارة قصيرة تنتج مسودة سياسة عربية بـ18 قسمًا مع معاينة مباشرة.',
    benefit: 'مسودة مخصصة قابلة للتعديل + DOCX + PDF + قالب فارغ.',
    formats: ['DOCX', 'PDF', 'Markdown', 'طباعة'], topic: 'السياسات', role: 'الموارد البشرية / القانونية',
    version: '1.0', updatedAt: '2026-12-28', usageTime: '5–10 دقائق',
    url: '/resources/ai-use-policy-generator/', cta: 'أنشئ السياسة',
  },
  {
    slug: 'ai-risk-calculator', type: 'interactive', typeLabel: 'أداة تفاعلية',
    title: 'حاسبة تقييم مخاطر الذكاء الاصطناعي',
    summary: 'مصفوفة 5×5 للاحتمالية والأثر مع إشارات السياق ومخاطر متبقية وتصعيد.',
    benefit: 'تصنيف الخطر والأسباب والضوابط المقترحة وتصدير CSV وPDF.',
    formats: ['HTML', 'CSV', 'PDF', 'طباعة'], topic: 'إدارة المخاطر', role: 'إدارة المخاطر',
    version: '1.0', updatedAt: '2026-12-28', usageTime: '3–5 دقائق',
    url: '/resources/ai-risk-calculator/', cta: 'احسب الخطر',
  },
  {
    slug: 'ai-risk-register', type: 'template', typeLabel: 'قالب Excel',
    title: 'سجل مخاطر الذكاء الاصطناعي (Excel)',
    summary: 'قالب XLSX حقيقي بست أوراق ومعادلات وقوائم منسدلة وتنسيق شرطي.',
    benefit: 'سجل كامل مع معادلة الدرجة والمخاطر المتبقية ومصفوفة وسجل معالجة.',
    formats: ['XLSX', 'CSV', 'Markdown'], topic: 'إدارة المخاطر', role: 'إدارة المخاطر',
    version: '1.1', updatedAt: '2026-12-28', usageTime: '20–40 دقيقة',
    url: '/resources/ai-risk-register/', cta: 'نزّل قالب Excel',
  },
  {
    slug: 'ai-security-checklist', type: 'checklist', typeLabel: 'قائمة فحص',
    title: 'قائمة فحص أمن الذكاء الاصطناعي',
    summary: '42 بندًا عبر 12 محورًا لتقييم ضوابط أمن الذكاء الاصطناعي.',
    benefit: 'تغطية ونسبة، وبنود حرجة مفتوحة، وقائمة إجراءات، وCSV/PDF.',
    formats: ['HTML', 'CSV', 'PDF', 'طباعة'], topic: 'أمن الذكاء الاصطناعي', role: 'الأمن السيبراني',
    version: '1.0', updatedAt: '2026-12-28', usageTime: '15–25 دقيقة',
    url: '/resources/ai-security-checklist/', cta: 'ابدأ الفحص',
  },
  {
    slug: 'responsibility-evidence-matrix', type: 'template', typeLabel: 'مصفوفة RACI',
    title: 'مصفوفة المسؤوليات والأدلة (RACI)',
    summary: 'مصفوفة قابلة للتخصيص بـ10 أدوار و11 نشاطًا مع تحقق من المسؤوليات.',
    benefit: 'كشف غياب المسؤول وصاحب الاعتماد وتعدد الاعتماد والتضارب، وتصدير Excel/CSV.',
    formats: ['HTML', 'XLSX', 'CSV', 'طباعة'], topic: 'الحوكمة', role: 'مسؤول الحوكمة',
    version: '1.1', updatedAt: '2026-12-28', usageTime: '10–15 دقيقة',
    url: '/resources/responsibility-evidence-matrix/', cta: 'خصّص المصفوفة',
  },
  {
    slug: 'ai-use-policy', type: 'template', typeLabel: 'قالب',
    title: 'قالب سياسة استخدام الذكاء الاصطناعي',
    summary: 'قالب Markdown عربي ببنود السياسة ومثال اصطناعي وقراءة HTML.',
    benefit: 'مسودة قابلة للتحرير مع حقول واضحة ومثال مترابط مع بقية الأصول.',
    formats: ['Markdown', 'HTML'], topic: 'السياسات', role: 'الموارد البشرية / القانونية',
    version: '1.0', updatedAt: '2026-11-17', usageTime: '15 دقيقة',
    url: '/resources/ai-use-policy/', cta: 'افتح القالب',
  },
  {
    slug: 'secure-chat-evaluation', type: 'checklist', typeLabel: 'قائمة تقييم',
    title: 'قائمة تقييم المحادثة المؤسسية الآمنة',
    summary: 'قائمة معايير لتقييم منصة محادثة مؤسسية قبل الاعتماد.',
    benefit: 'معايير الصلاحيات والبيانات والمزود والسجلات والأدلة.',
    formats: ['Markdown', 'HTML'], topic: 'المحادثات المؤسسية', role: 'تقنية المعلومات / الأمن',
    version: '1.0', updatedAt: '2026-12-27', usageTime: '15 دقيقة',
    url: '/resources/secure-chat-evaluation/', cta: 'افتح قائمة التقييم',
  },
  {
    slug: 'ai-governance-solutions-comparison', type: 'comparison', typeLabel: 'دليل مقارنة',
    title: 'مقارنة حلول حوكمة الذكاء الاصطناعي',
    summary: 'جدول موضوعي بين سبع فئات: بوابة، جدار حماية، منصة، رقابة بشرية، مخاطر، أدلة، محادثات.',
    benefit: 'اختيار الفئة المناسبة بناءً على الفجوة لا على الاسم التسويقي.',
    formats: ['HTML'], topic: 'اختيار الحلول', role: 'صناع القرار',
    version: '1.0', updatedAt: '2026-12-28', usageTime: '10 دقائق',
    url: '/resources/ai-governance-solutions-comparison/', cta: 'اقرأ المقارنة',
  },
  {
    slug: 'saudi-ai-regulatory-tracker', type: 'reference', typeLabel: 'مرصد تنظيمي',
    title: 'مرصد التنظيمات والإرشادات للذكاء الاصطناعي في السعودية',
    summary: 'مرجع مصنف بالمصادر الرسمية: نظام، تنظيم، ضابط إلزامي، إرشاد، معيار طوعي، إطار دولي.',
    benefit: 'فصل الملزم عن الإرشادي، فلترة وبحث، روابط مصادر رسمية وسجل تحديثات.',
    formats: ['HTML', 'JSON'], topic: 'التنظيمات والمعايير', role: 'الامتثال / القانونية',
    version: '1.0', updatedAt: '2026-12-28', usageTime: '10–15 دقيقة',
    url: '/resources/saudi-ai-regulatory-tracker/', cta: 'استعرض المرصد',
  },
];
