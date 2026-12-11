// One product vocabulary for the unified lab.
//
// Every entry backs a single official route under /app/lab/. The same route
// serves public product content to visitors and the real governed workspace to
// an authenticated member, so the copy must stay truthful for both states:
// synthetic fixtures are allowed, but a public page never claims live results.
export const labProducts = [
  {
    slug: 'kernel',
    name: 'Kernel',
    heading: 'اختبار صلاحيات الأدوار في Kernel',
    description: 'افحص كيف يقرر Kernel صلاحية الوصول بين القارئ والمدير داخل مساحة العمل، ثم قارن القرار بالسياسة المعتمدة لمؤسستك.',
    exercise: 'اختر دور القارئ وقيّم المثال، ثم أعد التقييم بدور المدير. قارن النتيجتين لمعرفة متى تسمح قاعدة الوصول بالإجراء.',
    functions: 'تقييم قاعدة الوصول حسب الدور وقراءة سبب نتيجة السياسة داخل مساحة العمل.',
    scenario: 'قارن صلاحية قارئ ومدير عند تنفيذ إجراء يتطلب دورًا أعلى.',
    value: 'يساعد فريق الحوكمة على تحديد الأدوار التي يحتاج إلى فصلها قبل ربط المنتجات.',
    outcome: 'قرار وصول لكل دور يوضّح متى يمر الإجراء في قاعدة المثال.',
    limits: 'قاعدة العرض توضيحية. إدارة الهوية والصلاحيات الفعلية مرتبطة بمساحة المؤسسة في Kernel.',
    keywords: ['قرار الوصول', 'القارئ والمدير'],
  },
  {
    slug: 'firewall',
    name: 'Firewall',
    heading: 'فحص الطلبات في مختبر Firewall',
    description: 'افحص الطلبات في مختبر Firewall وتعرّف على نتائج التنقيح والتصعيد والحجب باستخدام عينات اصطناعية داخل مساحة العمل.',
    exercise: 'اختر طلبًا اصطناعيًا وشغّل الفحص. جرّب أكثر من عينة وقارن القرار بين السماح والتحذير والتنقيح والتصعيد والحجب.',
    functions: 'فحص عينة اصطناعية وقراءة قرار السياسة وسببه، ثم مراجعة أثر الفحص في سجل الأدلة.',
    scenario: 'قارن طلبًا روتينيًا بعينة تحتوي بيانات تستدعي التنقيح أو التصعيد.',
    value: 'يساعد فريق الأمن على صياغة قواعد قبول واضحة وتحديد متى يحتاج الطلب مراجعة بشرية.',
    outcome: 'قرار واضح وسبب يمكن مراجعته لكل عينة، من السماح إلى الحجب.',
    limits: 'العينات الاصطناعية تساعد على فهم المسار. قياس دقة الكشف على حركة المؤسسة يحتاج مجموعة تقييم معتمدة.',
    keywords: ['عينات اصطناعية', 'التنقيح والتصعيد والحجب'],
  },
  {
    slug: 'risk-engine',
    name: 'Risk Engine',
    heading: 'تقييم المخاطر في Risk Engine',
    description: 'قيّم مخاطر استخدامات الذكاء الاصطناعي بمصفوفة الاحتمال والأثر، ثم راجع الدرجة والضوابط داخل مساحة العمل.',
    exercise: 'اختر قيمة للاحتمال وقيمة للأثر على مقياس من ١ إلى ٣. شغّل التقييم، ثم غيّر إحدى القيم وقارن الدرجة الجديدة بحاصل ضرب القيمتين.',
    functions: 'تقييم أصل اصطناعي وحساب الدرجة ومراجعة العوامل، مع توثيق الضوابط والخطر المتبقي في مساحة العمل.',
    scenario: 'قيّم أصلًا محدود الأثر، ثم أعد التقييم لأثر جسيم وسجّل سبب الاختلاف.',
    value: 'يساعد فرق المخاطر على توحيد طريقة المقارنة وتحديد الحالات التي تحتاج معالجة أولًا.',
    outcome: 'درجة قابلة لإعادة الحساب من الاحتمال والأثر، مع عوامل تساعد على شرح النتيجة.',
    limits: 'المصفوفة التعليمية ٣×٣. اختيار منهج المؤسسة ومعايرته يحتاجان اعتمادًا مستقلًا.',
    keywords: ['مصفوفة الاحتمال والأثر', 'الدرجة داخل الجلسة'],
  },
  {
    slug: 'human-gate',
    name: 'Human Gate',
    heading: 'المراجعة البشرية في Human Gate',
    description: 'سجّل قرار الاعتماد أو الرفض لطلب اصطناعي في Human Gate، وتحقّق من فصل المهام وسجل القرار داخل مساحة العمل.',
    exercise: 'شغّل مراجعة مستقلة، أو اختر إحالة من فحص أو تقييم سابق في الجلسة. سجّل قرار الاعتماد أو الرفض وراجع النتيجة المعروضة.',
    functions: 'اختيار طلب مراجعة أو إحالة قائمة وتسجيل قرار اعتماد أو رفض؛ يتحقق الخادم من صلاحية صاحب القرار وفصل المهام.',
    scenario: 'راجع طلبًا صعّده تقييم خطر، وجرّب قرار رفض عندما يكون سياق الإجراء ناقصًا.',
    value: 'يساعد فرق العمليات على تحديد الإجراءات التي تحتاج مراجعة والأدلة التي يجب أن تصل لصاحب القرار.',
    outcome: 'حالة مراجعة تعكس القرار المسجل ويمكن ربطها بالإحالة.',
    limits: 'قرارات التدريب تبقى في مساحة التجربة. التنفيذ الفعلي يتطلب تكاملًا وسياسة صلاحيات معتمدة.',
    keywords: ['قرار الاعتماد أو الرفض', 'مراجعة مستقلة'],
  },
  {
    slug: 'ledger',
    name: 'Ledger',
    heading: 'التحقق من الأدلة في Ledger',
    description: 'راجع أدلة القرارات في Ledger وتحقّق من اتساق السلسلة والحدث، مع مقارنة نسخة محفوظة بأخرى قبل العبث وبعده.',
    exercise: 'سجّل دليلًا اصطناعيًا وتحقق من اتساق النسخة. فعّل محاكاة العبث وأعد التحقق لترى كيف يظهر التغيير مع بقاء السجل المحفوظ كما هو.',
    functions: 'قراءة تسلسل الأحداث، وتفاصيل الدليل، ومقارنة نتيجة التحقق قبل تعديل نسخة محلية وبعده.',
    scenario: 'تتبّع دليل قرار مراجعة، ثم غيّر نسخة من الدليل وتحقق من ظهور الاختلاف.',
    value: 'يساعد فريق التدقيق على تحديد البيانات اللازمة لإعادة بناء سياق القرار ومراجعة المسؤوليات.',
    outcome: 'نتيجة تحقق تدل على اتساق النسخة وتكشف تعديلها في التمرين.',
    limits: 'سجل العرض العام غير موقّع. التحقق المحلي من الاتساق وحده لا يثبت مصدر الدليل.',
    keywords: ['اتساق سجل محلي', 'محاكاة العبث'],
  },
  {
    slug: 'secure-chat',
    name: 'Secure Chat',
    heading: 'سياسات المحادثة في Secure Chat',
    description: 'اختبر سياسات المحادثة في Secure Chat وقارن طلب تلخيص عاديًا بطلب اصطناعي حساس داخل مساحة مؤسسية محكومة.',
    exercise: 'اختر مثال التلخيص وشغّله، ثم اختر العينة الحساسة وقارن الرد التعليمي برسالة الحجب.',
    functions: 'تشغيل عينة رسالة عادية أو طلب اصطناعي حساس وقراءة القرار؛ في مساحة العمل تظهر جاهزية المعالجة وضوابط المحادثة.',
    scenario: 'قارن طلب تلخيص عاديًا بطلب اصطناعي يحاول الوصول إلى بيانات محمية.',
    value: 'يساعد فريق الأمن والعمليات على تقييم ما يراه الموظف عند قبول الطلب أو رفضه.',
    outcome: 'رد تعليمي للعينة المقبولة وسبب حجب الطلب الحساس؛ في مساحة العمل تظهر حالة التوافر الفعلية للمزوّد.',
    limits: 'المحاكاة العامة تستخدم ردودًا محلية ثابتة. إكمال المحادثة بالنموذج في مساحة العمل يعتمد على موافقة المعالجة وجاهزية المزوّد.',
    keywords: ['سياسات المحادثة في Secure Chat', 'طلب تلخيص', 'محادثة مؤسسية محكومة'],
  },
];

export const labProductForSlug = slug => labProducts.find(product => product.slug === slug) ?? null;

export const labRouteForSlug = slug => `/app/lab/${slug}/`;

export const labRoutes = Object.freeze([
  { path: '/app/lab/', slug: null, name: 'مختبر الحوكمة', heading: 'مختبر حوكمة الذكاء الاصطناعي' },
  ...labProducts.map(({ slug, name, heading }) => ({ path: labRouteForSlug(slug), slug, name, heading })),
]);

export const labPublicPaths = Object.freeze(labRoutes.map(route => route.path));

const labPublicSet = new Set(labPublicPaths);

export const isLabPublicPath = value => typeof value === 'string' && labPublicSet.has(value);

export const labSitemapPaths = () => [...labPublicPaths];

// Search metadata mirrors what the public component actually renders, so the
// build-time coverage gate and the served page cannot disagree.
export const labSeoPages = () => labRoutes.map(route => ({
  path: route.path,
  title: route.slug ? `${route.heading} | BRIGHTAI` : 'مختبر حوكمة الذكاء الاصطناعي | BRIGHTAI',
  description: route.slug
    ? labProductForSlug(route.slug).description
    : 'مختبر حوكمة الذكاء الاصطناعي من BRIGHTAI: خمسة منتجات حقيقية على نواة Kernel مشتركة، بمساحة عمل واحدة وأدلة قرار قابلة للمراجعة.',
}));

export const isLabRoute = value => typeof value === 'string' && value.startsWith('/app/lab/');
