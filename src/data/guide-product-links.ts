// One contextual, topic-specific sentence per knowledge page linking to the
// product the page's subject actually belongs to. Written per guide so the
// anchor sits inside a real explanation instead of repeating a fixed template.
// Keep anchors varied; do not point every guide at the same product.
export type ProductContextLink = {
  path: string;
  anchor: string;
  lead: string;
  tail: string;
};

export const productContextLinks: Readonly<Record<string, ProductContextLink>> = {
  // Guides (src/data/knowledge-guides.ts)
  'shadow-ai-detection': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وبعد الحصر، يفيد توجيه الاستخدام إلى نقطة تكامل معتمدة يمكن أن تفحص طلباتها ',
    tail: ' بدل الاعتماد على حجب المواقع وحده.',
  },
  'ai-hallucinations-controls': {
    path: '/products/risk-engine/', anchor: 'تقييم مخاطر الذكاء الاصطناعي',
    lead: 'ويرتبط ذلك بتقدير أثر الخطأ على القرار؛ ويساعد ',
    tail: ' في توثيق حالة الاستخدام والضابط الذي يحد من انتقال الادعاء غير الصحيح إلى إجراء.',
  },
  'deepfake-policy-organizations': {
    path: '/products/human-gate/', anchor: 'بوابة الموافقة البشرية',
    lead: 'وعندما يترتب على نشر معدّل أثر يخص شخصًا أو جهة، يفيد وجود نقطة مراجعة مخولة مثل ',
    tail: ' قبل الاعتماد أو النشر.',
  },
  'ai-inventory-register': {
    path: '/products/risk-engine/', anchor: 'AIGAS Risk Engine',
    lead: 'ويبدأ كل صف في السجل بما يحتاجه التقييم لاحقًا: الغرض والمالك والبيانات والضابط؛ ويمثل ',
    tail: ' السجل الذي تُكتب فيه حالة الاستخدام وما يعتمد عليه تقدير الخطر.',
  },
  'ai-employee-training': {
    path: '/products/secure-chat/', anchor: 'محادثة ذكاء اصطناعي مؤسسية',
    lead: 'ويكمل التدريب أن يجد الموظف مسار عمل معتمدًا يحدّد الصلاحيات والسياسة بدل الأدوات الشخصية؛ ويمثل ',
    tail: ' ذلك المسار داخل حدود المنشأة.',
  },
  'ai-vendor-assessment': {
    path: '/products/risk-engine/', anchor: 'إدارة مخاطر الذكاء الاصطناعي',
    lead: 'وقبل اعتماد المورد، سجّل الخطر المتبقي وضابطه ومالك مراجعته؛ وهذا ما تبنيه ',
    tail: ' على مستوى حالة الاستخدام لا مستوى اسم المورد.',
  },
  'data-classification-for-ai': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وعند مستوى الطلب، يترجم ',
    tail: ' تصنيف البيانات إلى قرار واضح: تمرير أو تنقيح أو تصعيد أو حجب.',
  },
  'ai-governance-committee-raci': {
    path: '/products/human-gate/', anchor: 'الموافقة البشرية على قرارات الذكاء الاصطناعي',
    lead: 'وتظهر مسؤولية كل دور في لحظة القرار: من يطلب ومن يراجع ومن يعتمد؛ وهو الفصل الذي تقوم عليه ',
    tail: ' عند نقطة التوقف قبل التنفيذ.',
  },
  'ai-impact-assessment': {
    path: '/products/risk-engine/', anchor: 'إدارة مخاطر الذكاء الاصطناعي',
    lead: 'ويربط ',
    tail: ' نتيجة تقييم الأثر بحالة الاستخدام والضابط الذي يعالج الخطر المحدد في السياق السعودي.',
  },
  'ai-audit-trail': {
    path: '/products/ledger/', anchor: 'AIGAS Ledger',
    lead: 'وعند إعداد السجل نفسه، يوضح ',
    tail: ' كيف تُربط الحقول بالحدث وبالقرار الذي نتج عنه، وما الذي يبقى خارج نطاق التسجيل.',
  },
  'saudi-ai-regulators-map': {
    path: '/products/ledger/', anchor: 'سجل تدقيق الذكاء الاصطناعي',
    lead: 'ولكل متطلب تحتاجه الجهة دليل يثبته؛ ويساعد ',
    tail: ' في تجميع هذا الدليل وربطه بنسخة السياسة السارية وقت القرار.',
  },
  'choose-ai-governance-platform': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'ومن أوضح الأسئلة التي تفرّق بين المنصات: كيف يُطبَّق قرار السياسة على الطلب الفعلي؟ وهذا ما يشرحه ',
    tail: ' عند نقطة التكامل.',
  },
  'ai-cybersecurity-nca': {
    path: '/products/firewall/', anchor: 'AIGAS Firewall',
    lead: 'وتلتقي حماية التطبيقات والبيانات بضوابط الأمن السيبراني عند فحص المدخل والمخرج؛ وهو موضع ',
    tail: ' بين التطبيق والنموذج.',
  },
  'ai-governance-financial-sector': {
    path: '/products/risk-engine/', anchor: 'تقييم مخاطر الذكاء الاصطناعي',
    lead: 'ولذلك يبدأ التقييم في المصارف من المعاملة نفسها لا من اسم النموذج؛ ويساعد ',
    tail: ' في توثيق الاحتمال والأثر والضابط والمالك.',
  },
  'ai-governance-healthcare': {
    path: '/products/human-gate/', anchor: 'الإشراف البشري على الذكاء الاصطناعي',
    lead: 'والفصل بين الدعم الإداري والقرار السريري يحتاج نقطة توقف قبل أي أثر على المريض؛ وهي وظيفة ',
    tail: ' في المسار المعتمد.',
  },
  'ai-bias-fairness': {
    path: '/products/risk-engine/', anchor: 'تقييم مخاطر الذكاء الاصطناعي',
    lead: 'وتُسجَّل نتيجة اختبار العدالة كدليل داخل ',
    tail: ' حتى تُقرأ مع السياق والضابط، لا كرقم منفصل عن حالة الاستخدام.',
  },
  'ai-contract-clauses': {
    path: '/products/ledger/', anchor: 'سجل تدقيق الذكاء الاصطناعي',
    lead: 'واجعل لكل بند إثباتًا: من يسجّل الحادث وكيف يُصدَّر الدليل ويُحفظ؛ وهو ما توضحه حدود ',
    tail: ' في الاحتفاظ والوصول.',
  },
  'data-breach-72-hours-ai': {
    path: '/products/ledger/', anchor: 'AIGAS Ledger',
    lead: 'ولمعرفة ما أُرسل فعلًا ومتى، يفيد وجود أثر يمكن الرجوع إليه في ',
    tail: ' بدل إعادة بناء الحادث من الذاكرة.',
  },
  'ai-data-residency-saudi': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وحيثما مرّ الطلب عبر نقطة تكامل، يساعد ',
    tail: ' في منع إرساله إلى وجهة غير معتمدة خارج النطاق المتفق عليه.',
  },
  'data-governance-vs-ai-governance': {
    path: '/products/risk-engine/', anchor: 'إدارة مخاطر الذكاء الاصطناعي',
    lead: 'ويمثل ',
    tail: ' نقطة الالتقاء بين الاثنين: يقرأ تصنيف البيانات ويسأل عن الضابط والأثر والمالك.',
  },
  'nist-ai-rmf-saudi': {
    path: '/products/risk-engine/', anchor: 'تقييم مخاطر الذكاء الاصطناعي',
    lead: 'ولتحويل وظائف الإطار إلى ملفات قابلة للمراجعة، يساعد ',
    tail: ' في ربط حالة الاستخدام بالخطر والضابط ودليل الاختبار.',
  },

  // Standalone knowledge pages with no product context link yet
  'ai-governance-saudi': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وأقرب نقطة تشغيلية لبدء الحوكمة هي حدود التطبيق: يوضح ',
    tail: ' كيف يتحول الغرض والسياسة إلى قرار على الطلب.',
  },
  'ai-risk-assessment': {
    path: '/products/risk-engine/', anchor: 'إدارة مخاطر الذكاء الاصطناعي',
    lead: 'وإذا أردت أداة عملية لسجل التقييم، فراجع ',
    tail: ' لفهم ما يغطيه المنتج وما يبقى قرارًا بشريًا خارج نطاقه.',
  },
  'ai-use-policy-employees': {
    path: '/products/secure-chat/', anchor: 'محادثة ذكاء اصطناعي مؤسسية',
    lead: 'وبعد كتابة السياسة، الاختبار الحقيقي أن يجد الموظف مسار عمل معتمدًا؛ ويمثل ',
    tail: ' ذلك المسار داخل حدود المنشأة.',
  },
  'pdpl-and-ai': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وعند نقطة الإدخال، يساعد ',
    tail: ' في تنقيح الحقول الشخصية قبل إرسالها إلى النموذج، مع تسجيل سبب التنقيح.',
  },
  'saudi-ai-ethics-principles': {
    path: '/products/human-gate/', anchor: 'الموافقة البشرية قبل التنفيذ',
    lead: 'وبين المبادئ، يتحول مبدأ المساءلة إلى سؤال عملي: من راجع القرار قبل نفاذه؟ وهذا ما تدعمه ',
    tail: ' بنقطة توقف موثقة.',
  },
  'saudi-ai-law-binding-vs-guidance': {
    path: '/products/ledger/', anchor: 'سجل تدقيق الذكاء الاصطناعي',
    lead: 'والفصل بين الملزم والإرشادي يحتاج دليلًا يبيّن أي قاعدة طُبّقت؛ ويساعد ',
    tail: ' في ربط الحدث بالسياسة التي كانت سارية.',
  },
  'sdaia-ai-adoption-framework': {
    path: '/products/risk-engine/', anchor: 'تقييم مخاطر الذكاء الاصطناعي',
    lead: 'ومن محاور الإطار ربط الاستخدام بالمخاطر والضوابط؛ وهو ما يقابل ',
    tail: ' عند تطبيق المحور على حالة استخدام واحدة.',
  },

  'iso-42001-saudi': {
    path: '/products/risk-engine/', anchor: 'إدارة مخاطر الذكاء الاصطناعي',
    lead: 'ويترجم نظام إدارة الذكاء الاصطناعي المخاطر والفرص إلى ضوابط وأدلة؛ ويساعد ',
    tail: ' في تسجيل حالة الاستخدام والخطر المتبقي وربطهما بمسؤول المعالجة.',
  },
  'prompt-injection': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وعند تصميم طبقة الدفاع، يقع فحص المدخل والمخرج عند نقطة التكامل؛ وهو دور ',
    tail: ' دون الادعاء بمنع جميع الهجمات.',
  },
  'protect-company-data-chatgpt': {
    path: '/products/secure-chat/', anchor: 'محادثة ذكاء اصطناعي مؤسسية',
    lead: 'وحين تحتاج المنشأة قناة استخدام معتمدة بدل الأدوات الشخصية، تمثل ',
    tail: ' المسار الذي يجري داخل حدود الهوية والصلاحيات والسياسة.',
  },
  'sdaia-ai-ethics-self-assessment': {
    path: '/products/ledger/', anchor: 'سجل تدقيق الذكاء الاصطناعي',
    lead: 'ولتحويل نتيجة التقييم إلى أدلة قابلة للمراجعة، يساعد ',
    tail: ' في ربط القرار بسياقه ونسخة السياسة التي كانت سارية.',
  },
  'sdaia-generative-ai-guidelines': {
    path: '/products/firewall/', anchor: 'جدار حماية الذكاء الاصطناعي',
    lead: 'وعند التشغيل، تُترجم الضوابط الإرشادية إلى قرار على الطلب عبر ',
    tail: ' الذي يطبق سياسة المنشأة على المدخل أو المخرج.',
  },
};
