/** @type {Array<{id: string, product: keyof typeof governanceProducts, title: string, input: string, inspect: string, evidence: string, next: keyof typeof governanceProducts}>} */
export const governanceScenarios = [
  {
    id: 'sensitive-data', product: 'firewall', title: 'حماية البيانات الحساسة',
    input: 'طلب تلخيص ملاحظة تحتوي على معرّف عميل اصطناعي.',
    inspect: 'افحص الطلب في Firewall، ثم راجع الفئات المكتشفة والسياسة والإجراء الظاهر.',
    evidence: 'راجع مرجع الدليل إذا ظهر في نتيجة الفحص.',
    next: 'risk-engine',
  },
  {
    id: 'enterprise-use', product: 'kernel', title: 'استخدام الذكاء الاصطناعي داخل المؤسسة',
    input: 'فريق اصطناعي يريد استخدام مساعد لتلخيص إجراءات داخلية.',
    inspect: 'راجع مساحة العمل والمنتجات المتاحة وسياق التجربة في Kernel.',
    evidence: 'تحقق مما تعرضه المساحة عن الاستحقاق قبل اختيار المنتج.',
    next: 'firewall',
  },
  {
    id: 'risk-assessment', product: 'risk-engine', title: 'تقييم مخاطر حالة استخدام',
    input: 'أصل اصطناعي يصنّف طلبات الدعم قبل مراجعتها.',
    inspect: 'افتح تقييمًا متاحًا وافحص احتمال الخطر وأثره. استخدم المحاكاة عند توفرها لمقارنة سيناريو بديل.',
    evidence: 'راجع التقييم المسجل وإصدار المنهجية عند توفره.',
    next: 'human-gate',
  },
  {
    id: 'human-review', product: 'human-gate', title: 'مراجعة طلب حساس',
    input: 'طلب اصطناعي يحتاج قرارًا من مراجع مخوّل.',
    inspect: 'افتح طلب مراجعة متاحًا، ثم افحص سياق القرار والأدلة والتتبع التقني.',
    evidence: 'تحقق من حالة الطلب والقرار المسجل إن وجد. يبقى اتخاذ القرار للمراجع المخوّل.',
    next: 'ledger',
  },
  {
    id: 'event-investigation', product: 'ledger', title: 'التحقيق في حدث حوكمة',
    input: 'حدث اصطناعي يحتاج الفريق إلى معرفة مصدره وتوقيت تسجيله.',
    inspect: 'اختر حدثًا متاحًا وافحص تفاصيله وحالة التحقق والموارد المرتبطة.',
    evidence: 'استخدم مرجع المصدر إذا أظهره الحدث وكان متاحًا لدورك.',
    next: 'human-gate',
  },
  {
    id: 'decision-trace', product: 'ledger', title: 'تتبع قرار وأدلته',
    input: 'عملية مراجعة اصطناعية يريد الفريق تتبع قرارها.',
    inspect: 'افتح الحدث المرتبط بالقرار عند توفره وافحص تسلسله الزمني.',
    evidence: 'قارن معرّفات الموارد المسجلة في الحدث بمراجع الأدلة الظاهرة.',
    next: 'human-gate',
  },
  {
    id: 'governed-chat', product: 'secure-chat', title: 'محادثة مؤسسية محكومة',
    input: 'لخّص خطوات استقبال طلب دعم اصطناعي.',
    inspect: 'اكتب الطلب في Secure Chat وأرسله عند توفر الاستحقاق، ثم راجع الرد والمخرجات المنظمة عند ظهورها.',
    evidence: 'افحص الاستشهادات المتاحة وحدود الرد الاستشاري.',
    next: 'kernel',
  },
];

export const governanceProducts = {
  firewall: 'AI Firewall',
  'risk-engine': 'Risk Engine',
  'human-gate': 'Human Gate',
  ledger: 'Ledger',
  'secure-chat': 'Secure Chat',
  kernel: 'AIGAS Kernel',
};
