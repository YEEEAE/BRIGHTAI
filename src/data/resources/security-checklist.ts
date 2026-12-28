// AI Security Checklist — 42 practical items across twelve control areas.
// Each item has a description, why it matters, expected evidence, improvement
// action, priority and a related resource. Answers are self-assessment, never
// a certification claim.

export type CheckStatus = 'implemented' | 'partial' | 'not_implemented' | 'not_applicable' | 'needs_verification';

export const CHECK_STATUS_LABELS: Record<CheckStatus, string> = {
  implemented: 'مطبّق',
  partial: 'مطبّق جزئيًا',
  not_implemented: 'غير مطبّق',
  not_applicable: 'غير منطبق',
  needs_verification: 'بحاجة إلى تحقق',
};

export type CheckArea =
  | 'data_protection' | 'classification' | 'access' | 'input' | 'output' | 'injection'
  | 'vendors' | 'human_approval' | 'logging' | 'incident' | 'model_management' | 'review';

export const CHECK_AREAS: { id: CheckArea; title: string }[] = [
  { id: 'data_protection', title: 'حماية البيانات' },
  { id: 'classification', title: 'تصنيف المعلومات' },
  { id: 'access', title: 'إدارة الوصول' },
  { id: 'input', title: 'حماية المدخلات' },
  { id: 'output', title: 'التحكم في المخرجات' },
  { id: 'injection', title: 'مخاطر حقن التعليمات (Prompt Injection) دفاعيًا' },
  { id: 'vendors', title: 'إدارة الموردين' },
  { id: 'human_approval', title: 'الموافقات البشرية' },
  { id: 'logging', title: 'تسجيل الأحداث' },
  { id: 'incident', title: 'الاستجابة للحوادث' },
  { id: 'model_management', title: 'إدارة النماذج' },
  { id: 'review', title: 'المراجعة الدورية' },
];

export interface CheckItem {
  id: string; area: CheckArea; priority: 'critical' | 'high' | 'medium';
  title: string; description: string; why: string; evidence: string; action: string; related?: string;
}

const item = (id: string, area: CheckArea, priority: CheckItem['priority'], title: string, description: string, why: string, evidence: string, action: string, related?: string): CheckItem =>
  ({ id, area, priority, title, description, why, evidence, action, related });

export const CHECK_ITEMS: CheckItem[] = [
  // data_protection (4)
  item('SEC-D01', 'data_protection', 'critical', 'تصنيف البيانات قبل إدخالها في أي أداة',
    'تحديد فئة كل بيانات (عام، داخلي، سري، شخصي، حساس) قبل إرسالها إلى نموذج أو أداة.', 'المعالجة غير المصنفة قد تنقل بيانات محمية إلى خدمة خارجية دون أساس.',
    'مصفوفة تصنيف معلنة وقواعد إدخال لكل فئة.', 'اعتماد تصنيف من أربع فئات وربطه بسياسة الاستخدام.', '/knowledge/data-classification-for-ai/'),
  item('SEC-D02', 'data_protection', 'critical', 'تنقيح المعرّفات قبل الإدخال',
    'إخفاء الأسماء والأرقام والهويات وأي معرّف شخصي قبل إرسال النص إلى أداة خارجية.', 'التسرب قد يحدث في أي معالجة لاحقة أو سجل خدمة.',
    'إجراء تنقيح وأمثلة قبل/بعد.', 'أضف خطوة تنقيح إلزامية قبل أي أداة خارجية.'),
  item('SEC-D03', 'data_protection', 'high', 'حظر إدخال الأسرار وكلمات المرور',
    'منع إدخال مفاتيح وكلمات مرور وأسرار تجارية في أي أداة.', 'السرّ الذي يظهر في سجل أو مخرَج لا يمكن سحبه من السلاسل.',
    'قاعدة محظورة وقائمة أمثلة.', 'أعلن قائمة الأسرار المحظورة وفعّل فحصًا عند الحدود.'),
  item('SEC-D04', 'data_protection', 'high', 'الحد الأدنى للبيانات المدخلة',
    'إرسال أقل قدر من البيانات يكفي للغرض.', 'كل حقل إضافي يوسع سطح التعرض والمسؤولية.',
    'دليل تقليل الحقول في نموذج أو تدفق.', 'راجع الحقول المرسلة وألغِ غير الضروري.'),

  // classification (3)
  item('SEC-C01', 'classification', 'high', 'وسم فئات البيانات في الأنظمة',
    'وسم الحقول والمستندات ومسارات العمل بفئتها.', 'الوسم يجعل الضوابط قابلة للتطبيق آليًا ومراجعة.', 'وسم في النظام أو سجل بيانات.', 'أضف وسم تصنيف إلى الحقول الحساسة.'),
  item('SEC-C02', 'classification', 'medium', 'سياسة معلنة للموظف بالمسموحات والمحظورات',
    'سياسة واضحة تعرف الموظف ما يُدخل وما لا يُدخل.', 'الموظف هو خط الدفاع الأول عند الإدخال.', 'سياسة منشورة وإقرار اطلاع.', 'انشر السياسة وربطها بإقرار الاطلاع.', '/resources/ai-use-policy/'),
  item('SEC-C03', 'classification', 'medium', 'سجل جرد للاستخدامات والأدوات',
    'سجل يعرف جميع استخدامات الذكاء الاصطناعي وأدواته ومالكيها.', 'لا يمكن حماية ما لا يُعرف.', 'جدول جرد محدث.', 'أنشئ سجل جرد وحدثه دوريًا.', '/knowledge/ai-inventory-register/'),

  // access (4)
  item('SEC-A01', 'access', 'critical', 'أقل صلاحية للوصول إلى الأنظمة الذكية',
    'منح المستخدم فقط الصلاحيات اللازمة لعمله.', 'الصلاحيات الواسعة توسع أثر أي خطأ أو هجوم.', 'مصفوفة وصول مراجعة.', 'طبّق أقل صلاحية وأزل الحسابات المشتركة.'),
  item('SEC-A02', 'access', 'high', 'حسابات مؤسسية لا شخصية لبيانات العمل',
    'استخدام الحسابات المؤسسية المعتمدة للحسابات التي تتعامل مع بيانات المنشأة.', 'الحسابات الشخصية تبتلع البيانات خارج الرقابة.', 'قائمة حسابات معتمدة.', 'اعتمد حسابات مؤسسية ومنع الحسابات الشخصية.'),
  item('SEC-A03', 'access', 'high', 'مصادقة متعددة العوامل للأدوات المعتمدة',
    'تفعيل MFA على حسابات الأدوات ذات الصلاحية.', 'سرقة الحساب تفتح بيانات وسياق المنشأة.', 'إعداد MFA موثق.', 'فعّل MFA على كل حساب إداري.'),
  item('SEC-A04', 'access', 'medium', 'إلغاء الوصول عند مغادرة الموظف',
    'إلغاء الحسابات والصلاحيات فور انتهاء العلاقة.', 'الحسابات المتروكة تبقى مسارًا للوصول.', 'إجراء إلغاء وسجل تنفيذ.', 'اربط إلغاء الوصول بإجراءات الموارد البشرية.'),

  // input (4)
  item('SEC-I01', 'input', 'critical', 'حدود حجم وبنية للمدخلات',
    'تقييد حجم وبنية الطلب قبل إرساله إلى النموذج.', 'المدخلات الضخمة أو غير المنضبطة قد تتجاوز السياق أو تستغل أخطاء.', 'إعدادات حدّ للطلب.', 'أضف حدود حجم وتحقق مخططًا للمدخل.'),
  item('SEC-I02', 'input', 'high', 'تصفية المحتوى المحظور أو الضار',
    'فحص المدخل لمحتوى ضار أو غير مسموح.', 'يمنع استخدام الأداة في إنتاج محتوى مسيء أو ضار.', 'قاعدة تصفية وسجل الحالات.', 'أضف تصفية أساسية واختبرها.'),
  item('SEC-I03', 'input', 'high', 'فصل بيانات المستخدم عن التعليمات',
    'عدم دمج نص المستخدم مع تعليمات النظام في سياق واحد قابل للتحكم.', 'خليط النص والتعليمات يفتح باب حقن التعليمات.', 'بنية رسالة النظام والمستخدم.', 'استخدم بنية رسائل منفصلة وقيود المخرج.'),
  item('SEC-I04', 'input', 'medium', 'اختبار المدخلات الخبيثة قبل الإنتاج',
    'اختبار حالات معروفة من حقن التعليمات على الأداة.', 'الاختبار يكشف الثغرة قبل مهاجم حقيقي.', 'نتائج اختبار وحالات محلولة.', 'نفّذ اختبارًا دفاعياً بقياسات قبل/بعد.', '/knowledge/prompt-injection/'),

  // output (4)
  item('SEC-O01', 'output', 'critical', 'مراجعة بشرية للمخرجات المؤثرة',
    'إلزام مراجعة بشرية قبل أي إجراء مؤثر على شخص.', 'القرار النهائي يجب أن يبقى مسؤولية إنسان.', 'سجل مراجعة ودور.', 'حدد القرارات المؤثرة واعتمد مراجعة موثقة.', '/products/human-gate/'),
  item('SEC-O02', 'output', 'high', 'فحص المخرجات للبيانات الحساسة قبل الإرسال',
    'كشف تسرب بيانات أو أسرار في المخرج قبل أن يصل للعميل.', 'المخرج قد يعيد بيانات من السياق دون قصد.', 'أداة فحص أو قاعدة.', 'أضف فحصًا للمخرج قبل الإرسال.'),
  item('SEC-O03', 'output', 'high', 'منع الإجراءات التلقائية غير المعتمدة',
    'تحديد الأفعال التي تستطيع الأداة تنفيذها دون موافقة.', 'الاستقلالية العالية على قرار حساس أعلى تركيبة خطراً.', 'إعدادات واقعية وسجل موافقات.', 'حدّد مستوى الاستقلالية واربطه بحساسية القرار.'),
  item('SEC-O04', 'output', 'medium', 'علامة واضحة على المحتوى المولّد',
    'إشعار المتلقي أن المحتوى مولّد عند الحاجة.', 'الشفافية يدعم الثقة والمساءلة.', 'سياسة وسم.', 'اعتمد وسمًا واضحًا للمحتوى المولّد.'),

  // injection (4)
  item('SEC-J01', 'injection', 'critical', 'لا تُعامل مخرجات الأداة كأوامر',
    'عدم تنفيذ تعليمات مستخرجة من مخرج أو مستند أو صفحة.', 'حقن التعليمات غير المباشر يأتي من بيانات لا يراها المستخدم.', 'قاعدة تصميم وفصل مسؤولية.', 'افصل المخرجات عن مسار الأوامر وقيّد الأدوات.'),
  item('SEC-J02', 'injection', 'high', 'تقييد الأدوات والوظائف المتاحة للنموذج',
    'منح النموذج أقل قدر من الأدوات والوظائف.', 'كل أداة إضافية توسع الأثر عند الاختراق.', 'قائمة أدوات.', 'قلّل الأدوات إلى الضروري وقيّد الصلاحيات.', '/knowledge/prompt-injection/'),
  item('SEC-J03', 'injection', 'high', 'مراجعة المصادر الخارجية قبل استخدامها في السياق',
    'فحص المستند والصفحة التي تُدخل السياق.', 'المصادر الخارجية قد تحمل تعليمات خفية.', 'إجراء مراجعة.', 'أضف مراجعة للمصادر الخارجية قبل الإدخال.'),
  item('SEC-J04', 'injection', 'medium', 'اختبار دفاعي دوري لحقن التعليمات',
    'اختبار حالات جديدة دوريًا بعد أي تغيير.', 'التهديدات تتطور والاختبار الثابت يفقد قيمته.', 'خطة اختبار ودورية.', 'جدول اختبارًا دوريًا وسجّل النتائج.'),

  // vendors (4)
  item('SEC-V01', 'vendors', 'high', 'تقييم المورد قبل الاعتماد',
    'مراجعة سمعة المورد وضوابطه وقدراته.', 'المورد يمثل خطرًا مترابطًا.', 'تقييم مورد موحد.', 'اعتمد قائمة أسئلة مورد وأكملها قبل الاعتماد.', '/knowledge/ai-vendor-assessment/'),
  item('SEC-V02', 'vendors', 'high', 'التحقق من الاحتفاظ والتدريب وموقع المعالجة',
    'معرفة مدة الاحتفاظ وهل تُستخدم البيانات للتدريب وأين تعالج.', 'شروط المورد تحدد ما يحدث لبيانات المنشأة.', 'ملحق بيانات وقرار.', 'أضف ملحق حماية بيانات ومتطلبات الاحتفاظ.'),
  item('SEC-V03', 'vendors', 'medium', 'خطة خروج أو بديل',
    'قدرة المنشأة على الانتقال إلى مورد آخر.', 'الاعتماد على مورد واحد خطر استمرارية.', 'خطة خروج.', 'حدد بديلًا وخطة نقل عند توقف الخدمة.'),
  item('SEC-V04', 'vendors', 'medium', 'مراجعة التغييرات في شروط المورد',
    'متابعة إشعارات التغيير في الشروط أو الميزات.', 'تغيير غير ملحوظ قد يغيّر مستوى الحماية.', 'إشعارات مراجعة وسجل.', 'تابع التغييرات وسجل مراجعتها.'),

  // human_approval (4)
  item('SEC-H01', 'human_approval', 'critical', 'سلطة رفض للمراجع البشري',
    'المراجع يمكنه فعلاً رفض أو تصحيح أو إيقاف القرار.', 'مراجعة بلا سلطة ليست رقابة.', 'صلاحيات المراجع.', 'امنح المراجع سلطة رفض واختبرها.', '/products/human-gate/'),
  item('SEC-H02', 'human_approval', 'high', 'توثيق الموافقة (من، متى، على ماذا)',
    'سجل قرار المراجعة يبين من اعتمد وماذا رأى.', 'المساءلة تحتاج أثرًا قابلاً للمراجعة.', 'سجل موافقة.', 'أضف سجل موافقة يربط القرار بالمخرج.'),
  item('SEC-H03', 'human_approval', 'high', 'فصل مقدم الطلب عن المعتمد',
    'من يطلب القرار غير من يعتمد المراجعة.', 'الفصل يقلل تعويض التحيز.', 'مصفوفة فصل مهام.', 'افصل الأدوار ووثّق الفصل.'),
  item('SEC-H04', 'human_approval', 'medium', 'حدود زمنية ومعايير إعادة الإصدار',
    'الموافقة صالحة لزمن محدد وتعيد الحساب عند التغيير.', 'موافقة قديمة قد لا تنطبق على مدخل جديد.', 'إعداد انتهاء.', 'أضف صلاحية للموافقة وحالة إعادة الإصدار.'),

  // logging (3)
  item('SEC-L01', 'logging', 'critical', 'سجل أحداث قابل للمراجعة',
    'سجل يحفظ الطلب والقرار والمراجع والإصدار والوقت.', 'الدليل هو ما يحول الادعاء إلى حقيقة.', 'سجل أحداث.', 'أنشئ سجلًا للأحداث المهمة قابلًا للاستعلام.', '/products/ledger/'),
  item('SEC-L02', 'logging', 'high', 'سياسة احتفاظ بالسجلات',
    'مدة الاحتفاظ والحذف المخول.', 'الاحتفاظ غير المحدد خطر والاحتفاظ القصير يمحو الدليل.', 'سياسة احتفاظ.', 'حدد مدة الاحتفاظ والحذف المخول.'),
  item('SEC-L03', 'logging', 'medium', 'حماية السجل من التلاعب',
    'ضبط وصول وسلامة السجل.', 'سجل قابل للتعديل يفقد قيمته كدليل.', 'ضوابط وصول وتحقق.', 'قيّد الوصول للسجل وثبّت سلامته.'),

  // incident (3)
  item('SEC-N01', 'incident', 'high', 'قناة إبلاغ عن الحوادث',
    'قناة معلنة يبلغ منها الموظف عن حادث استخدام.', 'سرعة الإبلاغ تحدد حجم الأثر.', 'قناة منشورة.', 'انشر قناة إبلاغ داخلية واضحة.'),
  item('SEC-N02', 'incident', 'high', 'إجراء استجابة للحوادث',
    'خطوات الاحتواء والتحقيق والتصعيد.', 'الاستجابة المرتجلة تفوتها تفاصيل.', 'إجراء معتمد.', 'اعتمد إجراء استجابة يشمل حالات الذكاء الاصطناعي.'),
  item('SEC-N03', 'incident', 'medium', 'مراجعة ما بعد الحادث',
    'تحليل السبب الجذري ومنع التكرار.', 'الدروس المستفادة تمنع تكرار الخطأ.', 'تقرير ما بعد حادث.', 'أضف مراجعة إلزامية بعد كل حادث.', '/knowledge/data-breach-72-hours-ai/'),

  // model_management (3)
  item('SEC-M01', 'model_management', 'high', 'سجل إصدارات النماذج',
    'معرفة إصدار النموذج المستخدم لكل حالة.', 'تحديث النموذج قد يغير السلوك.', 'سجل إصدارات.', 'سجل الإصدارات لكل نموذج مستخدم.'),
  item('SEC-M02', 'model_management', 'high', 'اختبار قبل التحديث ومقارنة بعده',
    'بيئة اختبار ومقارنة جودة قبل الإنتاج.', 'التحديث قد يفتح ثغرة أو يسبب انحدارًا.', 'نتائج اختبار.', 'اعتمد اختبارًا ومقارنة قبل التحديث.'),
  item('SEC-M03', 'model_management', 'medium', 'خطورة السلوك غير المتوقع وعودة سريعة',
    'إمكانية إيقاف أو استرجاع الحالة عند خطأ.', 'التدفق غير المنضبط قد يسبب ضررًا واسعًا.', 'خطة استرجاع.', 'أضف زر إيقاف وخطة استرجاع.'),

  // review (2)
  item('SEC-R01', 'review', 'high', 'مراجعة دورية للضوابط والسجلات',
    'مراجعة منظمة دورية تشمل السجلات والصلاحيات.', 'الضابط القديم يفقد فعاليته.', 'تقرير مراجعة.', 'حدد دورية مراجعة ومؤشراتها.'),
  item('SEC-R02', 'review', 'medium', 'تحديث قائمة الفحص عند تغير المخاطر',
    'مراجعة القائمة عند تغيير أداة أو تهديد.', 'القائمة الثابتة لا تكشف المخاطر الجديدة.', ' سجل تحديث.', 'اربط مراجعة القائمة بتغير الأداة أو التهديد.'),
];

export interface ChecklistResult {
  answers: Record<string, CheckStatus>;
  completed: number;
  applicable: number;
  coverage: number;
  openCritical: CheckItem[];
  openHigh: CheckItem[];
  actions: { id: string; title: string; action: string; priority: string }[];
  areaCoverage: { area: CheckArea; title: string; done: number; total: number }[];
  status: 'empty' | 'partial' | 'complete';
  note: string;
}

export function scoreChecklist(answers: Record<string, CheckStatus>): ChecklistResult {
  const applicable = CHECK_ITEMS.filter(item => answers[item.id] !== 'not_applicable');
  const answered = applicable.filter(item => answers[item.id] && answers[item.id] !== 'not_applicable');
  const implemented = answered.filter(item => answers[item.id] === 'implemented');
  const open = CHECK_ITEMS.filter(item => ['not_implemented', 'partial', 'needs_verification'].includes(answers[item.id] ?? ''));
  const openCritical = open.filter(item => item.priority === 'critical');
  const openHigh = open.filter(item => item.priority === 'high');
  const coverage = applicable.length ? answered.length / applicable.length : 0;
  const status: ChecklistResult['status'] = answered.length === 0 ? 'empty' : answered.length < CHECK_ITEMS.length ? 'partial' : 'complete';
  return {
    answers, completed: implemented.length, applicable: applicable.length,
    coverage: Math.round(coverage * 1000) / 1000,
    openCritical, openHigh,
    actions: [...openCritical, ...openHigh, ...open.filter(item => item.priority === 'medium')]
      .map(item => ({ id: item.id, title: item.title, action: item.action, priority: item.priority })),
    areaCoverage: CHECK_AREAS.map(area => {
      const items = applicable.filter(item => item.area === area.id);
      return { area: area.id, title: area.title, done: items.filter(item => answers[item.id] === 'implemented').length, total: items.length };
    }),
    status,
    note: 'هذه قائمة فحص استرشادية للتقييم الذاتي؛ ليست شهادة أمنية ولا إثبات امتثال.',
  };
}
