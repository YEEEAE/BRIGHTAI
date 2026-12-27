// Secondary editorial links from evidence-heavy guides to the Ledger product
// and the downloadable evidence-register checklist. Each sentence is authored
// for its guide's subject; the primary product link on the page is unchanged.
export type EvidenceContextLink = {
  path: string;
  anchor: string;
  lead: string;
  tail: string;
  extra?: { href: string; anchor: string; suffix: string };
};

export const evidenceContextLinks: Readonly<Record<string, EvidenceContextLink>> = {
  'ai-governance-committee-raci': {
    path: '/products/ledger/',
    anchor: 'سجل الأدلة التشغيلي',
    lead: 'وبعد توزيع الأدوار، يحتاج كل دور إلى أثر يمكن الرجوع إليه عند المراجعة؛ ويمثل ',
    tail: ' المكان الذي تُربط فيه الوقائع بمرجع القرار ونسخة السياسة دون نقل محتوى الطلب.',
    extra: { href: '/resources/ai-evidence-register-checklist.md', anchor: 'قائمة تحقق سجل أدلة الذكاء الاصطناعي', suffix: ' لتحديد الحد الأدنى من الحقول قبل الربط.' },
  },
  'ai-inventory-register': {
    path: '/products/ledger/',
    anchor: 'تدقيق أحداث الذكاء الاصطناعي',
    lead: 'والجرد يحدد ما لديك، أما إثبات ما حدث فعلًا فيحتاج ',
    tail: ' الذي يسجل قرارات Firewall وRisk Engine وHuman Gate وأحداث Kernel ضمن عقد حقول محدد.',
  },
  'ai-vendor-assessment': {
    path: '/products/ledger/',
    anchor: 'الأدلة القابلة للتحقق',
    lead: 'وعند تقييم المورد، اطلب عينة قابلة للفحص لا وصفًا تسويقيًا؛ ويساعدك ',
    tail: ' في فهم ما تعنيه حزمة الأدلة الموقعة وما لا تثبته من صدق المصدر أو اكتمال الذيل.',
    extra: { href: '/governance-lab/evidence-export/', anchor: 'تمرين تصدير أدلة التدقيق', suffix: ' على بيانات اصطناعية.' },
  },
  'data-classification-for-ai': {
    path: '/products/ledger/',
    anchor: 'سجل تدقيق الذكاء الاصطناعي',
    lead: 'وبعد تصنيف البيانات، يساعد ',
    tail: ' في إثبات أن الحقول المقيدة لم تُنسخ إلى السجل، وأن التصدير المنقّح يعرض الروابط والتوقيعات فقط.',
  },
  'ai-governance-financial-sector': {
    path: '/products/ledger/',
    anchor: 'أدلة الحوكمة الرقمية',
    lead: 'وفي بيئة مصرفية تتعدد فيها الأنظمة، تحتاج المراجعة إلى أثر موحد؛ ويعرض ',
    tail: ' كيف ترتبط أحداث المعاملة والقرار والصلاحية دون استبدال سجل المعاملة الأصلي.',
    extra: { href: '/governance-lab/evidence-verification/', anchor: 'تمرين التحقق من سجل القرار', suffix: ' ضمن نطاق محدد.' },
  },
  'ai-governance-healthcare': {
    path: '/products/ledger/',
    anchor: 'سجل أدلة مساعدات الذكاء الاصطناعي',
    lead: 'ولفصل الدعم الإداري عن القرار السريري عند المراجعة، يفيد ',
    tail: ' الذي يوثق من راجع ومتى وبأي صلاحية دون نسخ المحتوى الصحي.',
  },
};
