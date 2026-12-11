// One product vocabulary for the lab application.
//
// `/app/lab/` is the single real product surface of AIGAS and it serves two
// states from the same URL:
//   - anonymous / crawler: a server-rendered, indexable product entry page
//     built from `public` below. No user data, no backend call, no simulation.
//   - verified session: the real workspace shell (`LabApp.astro`) wired to the
//     governed backend.
// The branch happens on the server in `src/middleware.ts`; the HTML that a
// crawler receives is byte-for-byte what an anonymous visitor receives, so
// there is no cloaking. Deep links into private data (asset detail) remain
// private and redirect to sign-in.
export const labProducts = [
  {
    slug: 'kernel',
    name: 'Kernel',
    heading: 'نواة المنظومة ومساحة العمل',
    description: 'افحص العضوية والصلاحيات وسياسات kernel داخل مساحة العمل المؤسسية.',
    keywords: ['قرار الوصول', 'العضوية والسياسات'],
    public: {
      title: 'مختبر نواة الحوكمة AIGAS | العضوية والصلاحيات والسياسات — BRIGHTAI',
      metaDescription: 'مختبر نواة الحوكمة AIGAS: راجع قرارات الوصول والعضوية وسياسات المؤسسة داخل مساحة عمل واحدة، ثم اتبع القرار حتى الدليل.',
      primary: 'مختبر نواة الحوكمة',
      keywords: ['مختبر نواة الحوكمة', 'قرار الوصول والعضوية', 'سياسات المؤسسة في الذكاء الاصطناعي'],
      intro: 'النواة هي الطبقة المشتركة التي تقرر من يستطيع ماذا، وأي سياسة تحكم أي طلب. في هذا المدخل ترى ما تضبطه النواة قبل أن تراه داخل مساحتك.',
      capabilities: [
        { title: 'قرار وصول واحد', detail: 'عضوية المؤسسة والدور والترخيص تُحسم في النواة، لا في كل منتج على حدة.' },
        { title: 'سياسة قابلة للتتبع', detail: 'كل سياسة تحمل نسخة وحالة، وتُربط بالطلب الذي حكمته.' },
        { title: 'عزل مستأجرين', detail: 'كل قراءة وكتابة داخل نطاق مؤسستك، ولا تُخلط مساحة بأخرى.' },
      ],
      scenarios: [
        { title: 'عضو جديد يسأل عن صلاحيته', detail: 'تتبع كيف يتحول العضو إلى دور محدد، وما يمنعه الدور من إجراء.' },
        { title: 'سياسة تغيّرت نسختها', detail: 'قارن أثر النسخة السابقة واللاحقة على قرار واحد دون تغيير القاعدة.' },
      ],
      outcomes: [
        { title: 'خريطة صلاحيات', detail: 'من يملك أي إجراء، وأي دور يفصل بين الطلب والاعتماد.' },
        { title: 'أدلة قرار', detail: 'أثر واضح يربط الطلب بالسياسة التي حكمته.' },
      ],
    },
  },
  {
    slug: 'firewall',
    name: 'Firewall',
    heading: 'جدار حماية الذكاء الاصطناعي',
    description: 'افحص الطلبات ونتائج التنقيح والتصعيد والحجب باستخدام عينات اصطناعية داخل مساحة العمل.',
    keywords: ['عينات اصطناعية', 'التنقيح والتصعيد والحجب'],
    public: {
      title: 'اختبار جدار حماية الذكاء الاصطناعي | مختبر AIGAS Firewall — BRIGHTAI',
      metaDescription: 'اختبر جدار حماية الذكاء الاصطناعي على عينات اصطناعية: تنقيح وحجب وتصعيد وفق سياسة منشأتك، مع سبب قرار قابل للمراجعة.',
      primary: 'اختبار جدار حماية الذكاء الاصطناعي',
      keywords: ['اختبار جدار حماية الذكاء الاصطناعي', 'تنقيح المدخلات والمخرجات', 'حجب وتصعيد الطلبات'],
      intro: 'الجدار لا يمنع الذكاء الاصطناعي؛ يقرر ما يمرّ منه وما يُنقّح وما يُحجب وما يحتاج مراجعة بشرية — ثم يشرح السبب.',
      capabilities: [
        { title: 'فحص على المدخل والمخرج', detail: 'التنقيح لا يقتصر على الطلب؛ مخرجات النموذج تُفحص قبل أن تصل إلى المستخدم.' },
        { title: 'قرار بأربع حالات', detail: 'تمرير، تنقيح، حجب، وتصعيد — كل حالة مرتبطة بالقاعدة التي أنتجتها.' },
        { title: 'حدود معلنة', detail: 'يُعرض ما فُحص فعلًا وما لم يُفحص، بدل ادعاء تغطية كاملة.' },
      ],
      scenarios: [
        { title: 'طلب يحمل بيانات حساسة', detail: 'شاهد أي جزء يُنقّح قبل الإرسال وأي جزء يستدعي إيقاف الطلب.' },
        { title: 'مخرج يحمل تعليمات مشفّرة', detail: 'افحص كيف يتعامل الجدار مع تعليمات مخفية داخل نص عادي.' },
      ],
      outcomes: [
        { title: 'سجل فحص', detail: 'قرار ونسخة قاعدة وسبب، جاهزة للمراجعة أو التدقيق.' },
        { title: 'مقاس قابل للاختبار', detail: 'عينات اصطناعية معروفة النتيجة لمقارنة السلوك قبل النشر وبعده.' },
      ],
    },
  },
  {
    slug: 'risk-engine',
    name: 'Risk Engine',
    heading: 'تقييم مخاطر الذكاء الاصطناعي',
    description: 'قيّم مخاطر استخدامات الذكاء الاصطناعي بمصفوفة الاحتمال والأثر، ثم راجع الدرجة والضوابط.',
    keywords: ['مصفوفة الاحتمال والأثر', 'الدرجة داخل الجلسة'],
    public: {
      title: 'مختبر تقييم مخاطر الذكاء الاصطناعي | الاحتمال والأثر — BRIGHTAI',
      metaDescription: 'مختبر تقييم مخاطر الذكاء الاصطناعي: أصل اصطناعي، مصفوفة احتمال وأثر، درجة وضوابط وخطر متبقٍّ موثق بأساسه.',
      primary: 'مختبر تقييم مخاطر الذكاء الاصطناعي',
      keywords: ['مختبر تقييم مخاطر الذكاء الاصطناعي', 'مصفوفة الاحتمال والأثر', 'الخطر المتبقي والضوابط'],
      intro: 'التقييم ليس رقمًا يُعرض؛ هو احتمال وأثر وضابط ومبرر. في هذا المدخل ترى كيف تُبنى الدرجة وكيف تُراجع.',
      capabilities: [
        { title: 'منهجية معلنة', detail: 'المنهج ونسخته معروفان، والتبديل بينهما يحتاج قرارًا موثقًا لا ضغطة زر.' },
        { title: 'ضوابط قابلة للتحقق', detail: 'كل ضابط يُربط بمالك ومراجعة، لا يُحسب كخصم غير مبرر.' },
        { title: 'خطر متبقٍّ موثق', detail: 'يُحفظ الخطر بعد الضوابط مع سبب قبوله أو رفضه.' },
      ],
      scenarios: [
        { title: 'استخدام جديد بلا ضوابط', detail: 'ابدأ من حالة استخدام اصطناعية وشاهد الدرجة الأولية قبل أي تحسين.' },
        { title: 'إعادة تقييم بعد ضابط', detail: 'قارن الخطر قبل الضابط وبعده دون فقدان التقييم الأول.' },
      ],
      outcomes: [
        { title: 'تقييم قابل للدفاع', detail: 'درجة مع أساسها، لا رقم بلا مبرر.' },
        { title: 'قرار مراجعة', detail: 'متى يُعاد التقييم ومن يعتمده.' },
      ],
    },
  },
  {
    slug: 'human-gate',
    name: 'Human Gate',
    heading: 'المراجعة البشرية والموافقات',
    description: 'سجّل قرار الاعتماد أو الرفض لطلب اصطناعي، وتحقّق من فصل المهام وسجل القرار.',
    keywords: ['قرار الاعتماد أو الرفض', 'مراجعة مستقلة'],
    public: {
      title: 'مختبر الموافقات البشرية للذكاء الاصطناعي | Human Gate — BRIGHTAI',
      metaDescription: 'مختبر الموافقات البشرية للذكاء الاصطناعي: طلب قرار، صاحب صلاحية، فصل مهام، وسبب موثق قبل أي تنفيذ.',
      primary: 'مختبر الموافقات البشرية للذكاء الاصطناعي',
      keywords: ['مختبر الموافقات البشرية للذكاء الاصطناعي', 'فصل المهام في الاعتماد', 'سبب قرار موثق'],
      intro: 'بوابة الموافقة تحدد من يملك القرار فعلًا، وما يراه قبل أن يعتمد، وكيف يُسجَّل الرفض كما يُسجَّل القبول.',
      capabilities: [
        { title: 'صاحب صلاحية محدد', detail: 'لا يُقبل قرار من طالب التنفيذ نفسه؛ الطلب والاعتماد مساران منفصلان.' },
        { title: 'مهلة وقرار نهائي', detail: 'الطلب له مهلة وحالة نهائية، والقرار الذري يمنع الاعتماد المزدوج.' },
        { title: 'رأي استشاري فقط', detail: 'الرأي الآلي يظهر كاستشارة ولا يستبدل سلطة المعتمد.' },
      ],
      scenarios: [
        { title: 'طلب يعتمد أو يُرفض', detail: 'شاهد المعلومات التي يحتاجها المعتمد قبل القرار.' },
        { title: 'طلب تجاوز مهلته', detail: 'افحص ما يحدث للطلب بعد انتهاء نافذته دون قرار.' },
      ],
      outcomes: [
        { title: 'سجل قرار', detail: 'من قرر، ومتى، وبأي سبب، ومن طلب.' },
        { title: 'فصل مهام مُثبت', detail: 'دليل أن الطالب لم يعتمد طلبه.' },
      ],
    },
  },
  {
    slug: 'ledger',
    name: 'Ledger',
    heading: 'سجل الأدلة والتحقق',
    description: 'راجع أدلة القرارات وتحقّق من اتساق السلسلة والحدث داخل مساحة العمل.',
    keywords: ['اتساق سجل محلي', 'التحقق من الأدلة'],
    public: {
      title: 'مختبر سجل أدلة الذكاء الاصطناعي | تحقق من السلسلة — BRIGHTAI',
      metaDescription: 'مختبر سجل أدلة الذكاء الاصطناعي: حدث موقّع، تحقق مستقل من الاتساق، وتصدير دليل قابل لإعادة الفحص.',
      primary: 'مختبر سجل أدلة الذكاء الاصطناعي',
      keywords: ['مختبر سجل أدلة الذكاء الاصطناعي', 'تحقق من اتساق السلسلة', 'تصدير دليل قابل للفحص'],
      intro: 'السجل لا يحفظ نص القرار فقط؛ يحفظ ما يجعل القرار قابلًا لإعادة الفحص لاحقًا من دون الثقة بالراوي.',
      capabilities: [
        { title: 'حدث موقّع', detail: 'كل إلحاق يُوقّع، وتحمل السلسلة ما يكشف أي تغيير لاحق.' },
        { title: 'تحقق مستقل', detail: 'الفاحص يتحقق من الدليل دون أن يعتمد على ادعاء النظام.' },
        { title: 'تصدير قابل للنقل', detail: 'الدليل يخرج بصيغة يمكن لطرف آخر فحصها.' },
      ],
      scenarios: [
        { title: 'مراجعة حدث قديم', detail: 'افحص معرّف القرار وحالته والدليل المرتبط به.' },
        { title: 'محاولة تعديل بعد الإلحاق', detail: 'شاهد كيف يكشف التحقق الفرق بدل قبوله.' },
      ],
      outcomes: [
        { title: 'أثر كامل', detail: 'من الطلب إلى القرار إلى الدليل في سلسلة واحدة.' },
        { title: 'حدود معلنة', detail: 'ما يثبته الدليل فعلًا وما لا يثبته.' },
      ],
    },
  },
  {
    slug: 'secure-chat',
    name: 'Secure Chat',
    heading: 'محادثة مؤسسية محكومة',
    description: 'اختبر سياسات المحادثة وقارن طلبًا عاديًا بطلب حساس داخل مساحة مؤسسية محكومة.',
    keywords: ['سياسات المحادثة', 'محادثة مؤسسية محكومة'],
    public: {
      title: 'مختبر المحادثة المؤسسية الآمنة | سياسات الذكاء الاصطناعي — BRIGHTAI',
      metaDescription: 'مختبر المحادثة المؤسسية الآمنة: ما يمر قبل الإرسال، وأي طلب يحتاج ضابطًا أو مراجعة، وما يبقى خارج السجل.',
      primary: 'مختبر المحادثة المؤسسية الآمنة',
      keywords: ['مختبر المحادثة المؤسسية الآمنة', 'سياسات المحادثة قبل الإرسال', 'حدود تسجيل المحادثة'],
      intro: 'المحادثة المؤسسية ليست واجهة دردشة؛ هي مسار يقرر ما يُرسل، وما يُسجَّل، وما لا يُسجَّل، ومن يراجعه.',
      capabilities: [
        { title: 'ضوابط قبل الإرسال', detail: 'الطلب يُفحص قبل أن يصل إلى النموذج، لا بعده.' },
        { title: 'حدود تسجيل', detail: 'يُعلن ما يُحفظ من المحادثة وما لا يُحفظ، ولماذا.' },
        { title: 'مقارنة طلبين', detail: 'طلب عادي مقابل طلب حساس في نفس المساحة لإظهار الفرق.' },
      ],
      scenarios: [
        { title: 'مقارنة طلب عادي وحساس', detail: 'شاهد أين يتغير المسار وأي ضابط تدخّل.' },
        { title: 'مراجعة إجابة قبل الاعتماد', detail: 'افحص متى تحتاج الإجابة موافقة بشرية قبل استخدامها.' },
      ],
      outcomes: [
        { title: 'سياسة محادثة', detail: 'قواعد واضحة يعرفها الموظف قبل أن يكتب.' },
        { title: 'أثر استخدام', detail: 'سجل بلا محتوى المحادثة، يكفي للمراجعة دون كشف البيانات.' },
      ],
    },
  },
];

/** The lab overview entry (no product selected). */
export const labOverviewPublic = {
  title: 'مختبر حوكمة الذكاء الاصطناعي | خمسة منتجات على نواة واحدة — BRIGHTAI',
  metaDescription: 'مختبر حوكمة الذكاء الاصطناعي AIGAS: جدار حماية، تقييم مخاطر، موافقات بشرية، سجل أدلة، ومحادثة محكومة — بمساحة عمل واحدة.',
  primary: 'مختبر حوكمة الذكاء الاصطناعي',
  keywords: ['مختبر حوكمة الذكاء الاصطناعي', 'خمسة منتجات على نواة واحدة', 'مساحة عمل واحدة وأدلة قرار'],
  intro: 'مختبر واحد، خمسة منتجات حقيقية، ونواة مشتركة تحكم الوصول والسياسة والمراجعة والدليل. هذا المدخل يعرض ما يفعله كل منتج قبل أن تدخل مساحتك.',
  capabilities: [
    { title: 'مساحة عمل واحدة', detail: 'لا خمس نسخ من التطبيق؛ دخول واحد وجلسة واحدة ودورة حياة تجربة واحدة.' },
    { title: 'نواة مشتركة', detail: 'الوصول والسياسات والمراجعة تسجل مرة واحدة وتُقرأ من كل منتج.' },
    { title: 'أدلة مترابطة', detail: 'قرار Firewall أو Risk يجلس في نفس سلسلة الأدلة لا في سجل منفصل.' },
  ],
  scenarios: [
    { title: 'من الطلب إلى الدليل', detail: 'اتبع طلبًا اصطناعيًا واحدًا عبر الفحص والقرار والمراجعة والتسجيل.' },
    { title: 'تبديل المنتج دون فقدان الحالة', detail: 'انتقل بين المنتجات وتبقى الجلسة والمساحة والمدة كما هي.' },
  ],
  outcomes: [
    { title: 'خريطة المنتجات', detail: 'أي منتج يفعل ماذا، وأين تتقاطع قراراتها.' },
    { title: 'دخول محكوم', detail: 'تسجيل دخول مرة واحدة ثم عودة إلى المنتج الذي اخترته.' },
  ],
};

export const labOverviewPath = '/app/lab/';

export const labProductForSlug = slug => labProducts.find(product => product.slug === slug) ?? null;

export const labRouteForSlug = slug => `/app/lab/${slug}/`;

/** The seven public, indexable entry points of the one lab. */
export const labEntryPaths = Object.freeze([
  labOverviewPath,
  ...labProducts.map(product => labRouteForSlug(product.slug)),
]);

const labEntrySet = new Set(labEntryPaths);

/**
 * True only for an exact public entry route. Anything deeper (asset detail,
 * query variants) is not an entry point and stays behind the session guard.
 */
export const isLabEntryPath = value => typeof value === 'string'
  && labEntrySet.has(value.endsWith('/') ? value : `${value}/`);

/** Public entry metadata for a route, or the overview entry for `/app/lab/`. */
export const labEntryForPath = pathname => {
  const slug = labSectionFromPath(pathname);
  return (slug ? labProductForSlug(slug)?.public : null) ?? labOverviewPublic;
};

export const labRoutes = Object.freeze([
  { path: labOverviewPath, slug: null, name: 'مساحة العمل', heading: 'مساحة عمل AIGAS' },
  ...labProducts.map(({ slug, name, heading }) => ({ path: labRouteForSlug(slug), slug, name, heading })),
]);

const labSlugs = new Set(labProducts.map(product => product.slug));
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Every path that belongs to the private lab application. Trailing slash
// variants are handled by normalizePath before this runs.
export const isLabPath = value => typeof value === 'string'
  && (value === '/app/lab' || value.startsWith('/app/lab/'));

// Canonical product route for a pathname, or null for the overview/unknown.
export function labSectionFromPath(pathname) {
  if (typeof pathname !== 'string' || !isLabPath(pathname)) return null;
  const segment = pathname.slice('/app/lab/'.length).split('/')[0];
  return labSlugs.has(segment) ? segment : null;
}

// Strict allowlist for post-sign-in return destinations. Only exact canonical
// lab routes and the UUID asset deep link are accepted; anything else returns
// the safe overview. Encoded aliases, queries, fragments, protocol-relative
// URLs, backslashes and traversal segments are rejected instead of normalized.
export function safeLabReturnTo(value) {
  if (typeof value !== 'string' || value.length > 200) return labOverviewPath;
  if (value === labOverviewPath) return value;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return labOverviewPath;
  if (value.includes('?') || value.includes('#')) return labOverviewPath;
  if (/%2f|%5c|%00/i.test(value)) return labOverviewPath;
  if (value.split('/').some(segment => segment === '.' || segment === '..')) return labOverviewPath;
  const asset = /^\/app\/lab\/risk-engine\/([0-9a-f-]{36})\/$/i.exec(value);
  if (asset && uuid.test(asset[1])) return value;
  const section = /^\/app\/lab\/([a-z0-9-]+)\/$/.exec(value);
  if (section && labSlugs.has(section[1])) return value;
  return labOverviewPath;
}

export const labSignInFor = pathname => `/auth/sign-in/?returnTo=${encodeURIComponent(safeLabReturnTo(pathname))}`;
