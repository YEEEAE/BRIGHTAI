// AI Governance Readiness Assessment — question bank and scoring model.
//
// Pure data + pure functions so the same logic is unit-tested in Node and the
// Astro page imports it for progressive enhancement. Weights, levels and
// thresholds are BRIGHTAI's own working model, NOT an ISO/NIST/SDAIA score.

export type AxisId = 'governance' | 'data' | 'security' | 'risk' | 'oversight' | 'monitoring';

export interface ReadinessAxis {
  id: AxisId;
  title: string;
  short: string;
  weight: number; // percent
  description: string;
}

export interface ReadinessQuestion {
  id: string;
  axis: AxisId;
  question: string;
  why: string;
  help: string;
  evidence: string[];
  /** Suggested action when the answer is a gap. */
  recommendation: string;
  priority: 'critical' | 'high' | 'medium';
  reference?: string;
}

export const AXES: ReadinessAxis[] = [
  { id: 'governance', title: 'الحوكمة والسياسات', short: 'الحوكمة', weight: 20, description: 'سياسة استخدام مكتوبة، أدوار واضحة، سجل استخدامات، ومسار اعتماد.' },
  { id: 'data', title: 'حماية البيانات والخصوصية', short: 'البيانات', weight: 20, description: 'تصنيف البيانات، الحد الأدنى للبيانات، أساس المعالجة، وعقود الموردين.' },
  { id: 'security', title: 'أمن الذكاء الاصطناعي', short: 'الأمن', weight: 20, description: 'ضوابط المدخلات والمخرجات، إدارة الوصول، ومراجعة مخاطر الهجوم.' },
  { id: 'risk', title: 'إدارة المخاطر', short: 'المخاطر', weight: 15, description: 'سجل مخاطر، تقييم قبل التشغيل، معالجة موثقة، وقبول خطر معتمد.' },
  { id: 'oversight', title: 'الرقابة البشرية', short: 'الرقابة', weight: 15, description: 'مراجعة بشرية للمخرجات المؤثرة، حدود الاستقلالية، ومسار تصعيد.' },
  { id: 'monitoring', title: 'التوثيق والمراقبة والمراجعة', short: 'المراقبة', weight: 10, description: 'سجلات الأحداث، مراجعة دورية، تدريب، وتوثيق الشكاوى والقرارات.' },
];

// 36 questions: six per axis.
export const QUESTIONS: ReadinessQuestion[] = [
  // ---------------------------------------------------------------- governance
  {
    id: 'GOV-01', axis: 'governance', priority: 'critical',
    question: 'هل لدى المنشأة سياسة مكتوبة ومسموح بها لاستخدام الذكاء الاصطناعي؟',
    why: 'السياسة هي القاعدة التي يستند إليها كل قرار لاحق: ما المسموح، وما يحتاج مراجعة، ومن يعتمد.',
    help: 'السياسة لا تحتاج أن تكون طويلة؛ تكفي صفحتان تحددان الأدوات المعتمدة وفئات البيانات والمسؤوليات وقناة الإبلاغ.',
    evidence: ['ملف السياسة بإصدار وتاريخ اعتماد', 'إشعار الموظفين بالسياسة', 'إقرار الاطلاع'],
    recommendation: 'اعتمد نسخة أولى من سياسة استخدام الذكاء الاصطناعي وحدد مالكها ودورية مراجعتها.',
    reference: '/resources/ai-use-policy/',
  },
  {
    id: 'GOV-02', axis: 'governance', priority: 'critical',
    question: 'هل توجد أدوار محددة ومسندة لمسؤولية الذكاء الاصطناعي (مالك سياسة، مسؤول مخاطر، مسؤول بيانات)؟',
    why: 'غياب الدور يعني غياب المساءلة عند وقوع حادث أو مراجعة.',
    help: 'يكفي مسؤول واحد لكل نشاط؛ الأهم أن يكون مذكورًا في وصف وظيفي معتمد لا في اتفاق شفهي.',
    evidence: ['مصفوفة RACI أو وصف وظيفي', 'قرار تعيين موثق', 'محضر اجتماع الحوكمة'],
    recommendation: 'أنشئ مصفوفة مسؤوليات واضحة واعتمدها من الإدارة التنفيذية.',
    reference: '/resources/responsibility-evidence-matrix/',
  },
  {
    id: 'GOV-03', axis: 'governance', priority: 'high',
    question: 'هل يوجد سجل لجرد جميع استخدامات الذكاء الاصطناعي في المنشأة (بما فيها الأدوات المستخدمة بخلاف علم الإدارة)؟',
    why: 'لا يمكن حكم ما لا يُعرف. الجرد يكشف الاستخدام غير المعتمد (Shadow AI) ويربط النظام بمالكه وبياناته.',
    help: 'سجل بسيط: النظام، الاستخدام، المالك، البيانات، حالة الاعتماد، تاريخ المراجعة.',
    evidence: ['جدول جرد الاستخدامات', 'قائمة الأدوات المعتمدة', 'نتائج مسح استخدام الظل'],
    recommendation: 'ابدأ جردًا أوليًا للأدوات المستخدمة واربطه بمالك لكل حالة.',
    reference: '/knowledge/ai-inventory-register/',
  },
  {
    id: 'GOV-04', axis: 'governance', priority: 'high',
    question: 'هل يوجد مسار رسمي لطلب اعتماد أداة أو حالة استخدام جديدة قبل إدخالها في العمل؟',
    why: 'المسار الرسمي يميز الاستخدام المعتمد من الاستخدام الفردي، ويمنح المراجعة نقطة توقيت قبل التشغيل.',
    help: 'نموذج طلب قصير: الغرض، البيانات، الأداة، الذين يتأثرون، المراجع، القرار.',
    evidence: ['نموذج طلب اعتماد', 'قرار اعتماد موثق', 'قائمة الحالات المعتمدة'],
    recommendation: 'اعتمد نموذج طلب اعتماد بسيطًا وحدد الجهة التي تصدر القرار.',
  },
  {
    id: 'GOV-05', axis: 'governance', priority: 'medium',
    question: 'هل تُراجع السياسة والإجراءات عند تغيير أداة أو غرض أو بعد حادث؟',
    why: 'السياسة التي لا تُحدَّث تصبح غير مطابقة للواقع وتفقد قيمتها التنظيمية.',
    help: 'اربط مراجعة السياسة بحدث: تغيير أداة، حدث أمني، تحديث تنظيمي، أو مراجعة سنوية.',
    evidence: ['سجل إصدارات السياسة', 'محضر مراجعة دورية', 'قرار تحديث بعد حادث'],
    recommendation: 'أضف شرط المراجعة عند التغيير وسجل إصدارات موثقًا.',
  },
  {
    id: 'GOV-06', axis: 'governance', priority: 'medium',
    question: 'هل تعرف الإدارة التنفيذية حالات استخدام الذكاء الاصطناعي عالية الأثر وتشارك في قراراتها؟',
    why: 'القرار التنفيذي يمنح التقييم سلطة ويضمن الموارد لمعالجة الفجوات.',
    help: 'كافٍ أن يكون للحالات عالية الأثر مسار تقرير شهري أو محضر لجنة.',
    evidence: ['محضر لجنة أو اجتماع تنفيذي', 'تقرير حالة دوري', 'قرار بإيقاف أو تقييد حالة'],
    recommendation: 'اعرض الحالات عالية الأثر على المستوى التنفيذي بقرار محدد.',
  },

  // ---------------------------------------------------------------------- data
  {
    id: 'DATA-01', axis: 'data', priority: 'critical',
    question: 'هل البيانات المستخدمة في الذكاء الاصطناعي مصنفة قبل إدخالها (عام، داخلي، حساس، شخصي)؟',
    why: 'التصنيف يحدد الأداة والضوابط المسموحة ويمنع تسرب البيانات الحساسة إلى خدمات خارجية.',
    help: 'تصنيف مبدئي من أربع فئات يكفي؛ المهم أن يكون معلنًا للموظف.',
    evidence: ['مصفوفة تصنيف البيانات', 'قواعد الإدخال المسموح لكل فئة', 'سجل تصنيف'],
    recommendation: 'اعتمد تصنيفًا للبيانات وربطه بسياسة الاستخدام.',
    reference: '/knowledge/data-classification-for-ai/',
  },
  {
    id: 'DATA-02', axis: 'data', priority: 'critical',
    question: 'هل تُتخذ خطوات للحد من البيانات المدخلة (تقليل البيانات) قبل إرسالها للنموذج؟',
    why: 'التقليل يقلل الأثر عند أي تسرب أو معالجة غير مقصودة، ويوافق مبدأ الحد الأدنى في حماية البيانات.',
    help: 'إخفاء الأسماء والأرقام، استخدام بيانات وهمية للاختبار، تجميع البيانات.',
    evidence: ['إجراءات تنقيح', 'أمثلة قبل/بعد', 'أدوات إخفاء الهوية المعتمدة'],
    recommendation: 'أضف خطوة تنقيح إلزامية قبل إرسال البيانات إلى أي أداة خارجية.',
  },
  {
    id: 'DATA-03', axis: 'data', priority: 'high',
    question: 'هل تعرف أساس المعالجة (الغرض والمستند النظامي) عند إدخال بيانات شخصية في أداة ذكاء اصطناعي؟',
    why: 'نظام حماية البيانات الشخصية يتطلب تحديد الغرض والأساس قبل المعالجة، والذكاء الاصطناعي لا يعفي من ذلك.',
    help: 'وثّق الغرض والأساس في سجل المعالجة، وراجع الحالات التي تشمل فئات حساسة.',
    evidence: ['سجل أنشطة المعالجة', 'تقييم أثر الخصوصية', 'موافقة أو مستند نظامي'],
    recommendation: 'راجع حالات معالجة البيانات الشخصية وثبّت الأساس النظامي قبل الاستمرار.',
    reference: '/knowledge/pdpl-and-ai/',
  },
  {
    id: 'DATA-04', axis: 'data', priority: 'high',
    question: 'هل عقود موردي الذكاء الاصطناعي تحدد الاحتفاظ والتدريب على البيانات وموقع المعالجة؟',
    why: 'المعالجة قد تحدث خارج نطاق المنشأة؛ العقد هو الوسيلة لإثبات الشروط وحماية البيانات.',
    help: 'تحقق من: مدة الاحتفاظ، عدم استخدام البيانات للتدريب، المنطقة الجغرافية، المعالجون الفرعيون.',
    evidence: ['عقود أو ملاحق معالجة البيانات', 'دليل إعدادات عدم التدريب', 'سجل مراجعة الموردين'],
    recommendation: 'أضف ملحق حماية بيانات ومتطلبات الاحتفاظ والمنطقة لكل عقد مورد.',
    reference: '/knowledge/ai-vendor-assessment/',
  },
  {
    id: 'DATA-05', axis: 'data', priority: 'high',
    question: 'هل يُمنع إدخال بيانات حساسة أو سرية (كلمات مرور، أسرار تجارية، سجلات مرضية) في الأدوات غير المعتمدة؟',
    why: 'البيانات الحساسة قد تظهر في سجلات الخدمة أو تُستخدم للتدريب، وأثرها لا يُعالج بسهولة.',
    help: 'قاعدة واضحة + أمثلة + أداة فحص عند الحدود إن توفرت.',
    evidence: ['بند سياسة محظور', 'قائمة أمثلة محظورة', 'نتائج فحص عينات'],
    recommendation: 'أعلن قائمة البيانات المحظورة وأضف فحصًا أو تنبيهًا عند الإدخال.',
  },
  {
    id: 'DATA-06', axis: 'data', priority: 'medium',
    question: 'هل يوجد إجراء للتعامل مع طلب صاحب البيانات (وصول، تصحيح، حذف) عندما تشارك بياناته في أداة ذكاء اصطناعي؟',
    why: 'طلبات الأفراد تصل فعليًا، وغياب الإجراء يعني تأخرًا أو استجابة غير متسقة.',
    help: 'حدد من يستقبل الطلب وكيف يبحث في السجلات وكيف يحذف أو يصحح.',
    evidence: ['إجراء طلبات أصحاب البيانات', 'سجل الطلبات', 'مثال على معالجة طلب'],
    recommendation: 'أضف إجراءً لطلبات أصحاب البيانات يشمل الأدوات التي تعالج بياناتهم.',
  },

  // ------------------------------------------------------------------ security
  {
    id: 'SEC-01', axis: 'security', priority: 'critical',
    question: 'هل توجد ضوابط على المدخلات قبل إرسالها إلى النموذج (حدود الحجم، تصفية البيانات، رفض المحتوى المحظور)؟',
    why: 'المدخل هو سطح الهجوم الأول: تسرب بيانات، حقن تعليمات، أو أوامر ضارة.',
    help: 'ضوابط على المدخل يمكن أن تكون في التطبيق أو بوابة وسيطة أو أدوات الأداة نفسها.',
    evidence: ['إعدادات ضوابط المدخل', 'سياسة الفلترة', 'سجل الحالات المرفوضة'],
    recommendation: 'أضف ضوابط مدخلات أساسية واختبارها بحالات شرح مجهول.',
    reference: '/knowledge/prompt-injection/',
  },
  {
    id: 'SEC-02', axis: 'security', priority: 'critical',
    question: 'هل توجد ضوابط على المخرجات قبل استخدامها في قرار أو إرسالها للعميل (مراجعة، تنقيح، فحص)؟',
    why: 'المخرجات قد تحتوي معلومات خاطئة أو بيانات مسربة أو محتوى غير مناسب.',
    help: 'ضابط المخرج يشمل: مراجعة بشرية للمؤثر، فحص للبيانات الحساسة، وحدود على الإجراءات التلقائية.',
    evidence: ['قائمة ضوابط المخرج', 'آلية المراجعة قبل الإرسال', 'سجل حالات الحجب'],
    recommendation: 'اعتمد مراجعة بشرية للمخرجات ذات الأثر وضابطًا للبيانات الحساسة.',
  },
  {
    id: 'SEC-03', axis: 'security', priority: 'critical',
    question: 'هل الوصول إلى الأنظمة والأدوات الذكية محدود بالصلاحية والأدوار (أقل صلاحية)؟',
    why: 'الوصول الواسع يوسع الأثر المحتمل لأي خطأ أو هجوم.',
    help: 'تحقق من: حسابات مشتركة، صلاحيات زائدة، وصول الموظفين غير المخولين.',
    evidence: ['مصفوفة وصول', 'مراجعة صلاحيات دورية', 'إثبات إلغاء حساب'],
    recommendation: 'راجع صلاحيات الوصول إلى أنظمة الذكاء الاصطناعي وطبّق أقل صلاحية.',
  },
  {
    id: 'SEC-04', axis: 'security', priority: 'high',
    question: 'هل تُحدَّث النماذج والأدوات وتُراجع مخاطر التحديثات قبل التطبيق؟',
    why: 'تحديث النموذج قد يغير السلوك أو يفتح ثغرة جديدة أو يسبب انحدارًا في الجودة.',
    help: 'تتبع الإصدار، بيئة اختبار، ومقارنة قبل/بعد للتحديث.',
    evidence: ['سجل إصدارات النماذج', 'نتائج اختبار التحديث', 'قرار تبني إصدار'],
    recommendation: 'أنشئ سجل إصدارات للنماذج واختباران قبل التنفيذ في الإنتاج.',
  },
  {
    id: 'SEC-05', axis: 'security', priority: 'high',
    question: 'هل تُراجع مخاطر المورد والنموذج الخارجي (سمعة، بيانات، استمرارية الخدمة) قبل الاعتماد؟',
    why: 'المورد يمثل خطرًا مترابطًا: انقطاع، تغيير شروط، أو حادث تسرب.',
    help: 'قائمة أسئلة مورد موحدة وحفظ نتائجها مع مرجع قرار الاعتماد.',
    evidence: ['تقييم المورد', 'قائمة مخاطر المورد', 'خطة خروج أو بديل'],
    recommendation: 'اعتمد تقييم مورد موحدًا لكل أداة خارجية قبل الاعتماد.',
    reference: '/knowledge/ai-vendor-assessment/',
  },
  {
    id: 'SEC-06', axis: 'security', priority: 'medium',
    question: 'هل يوجد سجل للأحداث الأمنية المتعلقة بالذكاء الاصطناعي وإجراء استجابة موثق؟',
    why: 'بدون سجل لا يمكن اكتشاف النمط المتكرر ولا إثبات الاستجابة.',
    help: 'سجل بالحدث والوقت والتصنيف والقرار والدليل.',
    evidence: ['سجل الحوادث', 'إجراء استجابة', 'تمرين محاكاة'],
    recommendation: 'أضف إجراء استجابة للحوادث يشمل استخدامات الذكاء الاصطناعي.',
    reference: '/knowledge/ai-audit-trail/',
  },

  // ---------------------------------------------------------------------- risk
  {
    id: 'RISK-01', axis: 'risk', priority: 'critical',
    question: 'هل يوجد سجل مخاطر خاص بحالات استخدام الذكاء الاصطناعي (وليس سجلًا عامًا للشركة فقط)؟',
    why: 'المخاطر الخاصة بالذكاء الاصطناعي (هلوسة، تحيز، تسرب، اعتماد زائد) تحتاج سجلًا يربطها بالاستخدام.',
    help: 'يمكن أن يكون جدولًا أو ملف Excel بسيطًا؛ المهم أن يحتوي الخطر والمالك والضابط والدليل.',
    evidence: ['سجل مخاطر الذكاء الاصطناعي', 'صف مثال مع دليل', 'ربط بمالك الخطر'],
    recommendation: 'ابدأ سجل مخاطر باستخدام القالب وربط كل خطر بمالك وضابط ودليل.',
    reference: '/resources/ai-risk-register/',
  },
  {
    id: 'RISK-02', axis: 'risk', priority: 'high',
    question: 'هل يُقيَّم الخطر قبل تشغيل حالة استخدام جديدة وليس بعد ظهور مشكلة؟',
    why: 'التقييم المسبق هو التوقيت الذي يمكن فيه اختيار الضوابط بتكلفة أقل وأثر أكبر.',
    help: 'اختبار قصير: هل يمكن لأي حالة استخدام أن تنتقل إلى التشغيل دون تقييم موثق؟',
    evidence: ['تقييم قبل التشغيل', 'سجل قرار التشغيل', 'قائمة حالات التشغيل'],
    recommendation: 'أضف تقييمًا موجزًا إلزاميًا قبل التشغيل لأي حالة استخدام جديدة.',
  },
  {
    id: 'RISK-03', axis: 'risk', priority: 'high',
    question: 'هل تُقيَّم فعالية الضابط بعد تنفيذه لا مجرد وجوده؟',
    why: 'الضابط غير الفعّال يعطي طمأنينة كاذبة؛ تقييم الفعالية هو ما يخفض الخطر فعليًا.',
    help: 'دليل اختبار: ماذا جرّبنا، ما النتيجة، ومتى نعيد الاختبار؟',
    evidence: ['نتيجة اختبار الضابط', 'مقياس فعاليته', 'سجل إعادة الاختبار'],
    recommendation: 'أضف دليل اختبار لكل ضابط وحدد دورية لإعادة الاختبار.',
  },
  {
    id: 'RISK-04', axis: 'risk', priority: 'medium',
    question: 'هل توجد معايير موثقة لقبول الخطر المتبقي أو إيقاف الاستخدام؟',
    why: 'القبول غير الموثق يصبح قرارًا غير قابل للمراجعة أو الدفاع عند التدقيق.',
    help: 'حدد من يقبل الخطر المتبقي، وما مستوى الخطر الذي يستدعي إيقاف الاستخدام.',
    evidence: ['سلطة قبول الخطر', 'قرار قبول أو إيقاف', 'سجل خطر متبقٍ معتمد'],
    recommendation: 'وثّق سلطة قبول الخطر المتبقي وشروط إيقاف الاستخدام.',
  },
  {
    id: 'RISK-05', axis: 'risk', priority: 'medium',
    question: 'هل تُعاد مراجعة المخاطر عند تغير البيانات أو الأداة أو الأثر على الأفراد؟',
    why: 'ما يقيّم اليوم قد لا ينطبق على بيانات جديدة أو استخدام جديد.',
    help: 'اربط المراجعة بحدث وحدد مدة أقصاها، مثل مراجعة سنوية.',
    evidence: ['دورية المراجعة', 'سجل تحديث الخطر', 'مراجعة بعد التغيير'],
    recommendation: 'أضف شرط إعادة التقييم عند التغيير وحدد تاريخ مراجعة لكل خطر.',
  },
  {
    id: 'RISK-06', axis: 'risk', priority: 'medium',
    question: 'هل هناك تصنيف داخلي للمخاطر يشمل الأثر على الأفراد (بصراحة، سمعة، خصوصية) إلى جانب الأثر التشغيلي؟',
    why: 'الأثر على الأفراد قد يكون غير ظاهر في مؤشرات التشغيل لكنه الأعلى ضررًا.',
    help: 'أضف عمودًا للأثر على الأفراد إلى مصفوفة المخاطر الحالية.',
    evidence: ['مصفوفة المخاطر', 'أمثلة أثر على أفراد', 'حالة مصنفة عالية الأثر'],
    recommendation: 'أضف الأثر على الأفراد إلى تصنيف المخاطر وإلى شروط التصعيد.',
    reference: '/knowledge/ai-impact-assessment/',
  },

  // ----------------------------------------------------------------- oversight
  {
    id: 'HUM-01', axis: 'oversight', priority: 'critical',
    question: 'هل توجد مراجعة بشرية للمخرجات ذات الأثر على الأشخاص أو القرارات المهمة قبل تنفيذها؟',
    why: 'المراجعة البشرية هي الضابط الأخير لسلامة القرار؛ يجب أن تكون مسندة وموثقة.',
    help: 'حدد القرارات التي تستوجب مراجعة، ومن يراجع، وما الذي يراه المراجع.',
    evidence: ['قائمة القرارات المؤثرة', 'سجل مراجعة', 'دور وإبعاد المراجع'],
    recommendation: 'حدد القرارات المؤثرة التي تستوجب مراجعة بشرية موثقة قبل التنفيذ.',
    reference: '/products/human-gate/',
  },
  {
    id: 'HUM-02', axis: 'oversight', priority: 'high',
    question: 'هل المراجع البشري قادر فعليًا على الرفض أو التصحيح أو التوقف؟',
    why: 'مراجعة بلا سلطة رفض ليست رقابة حقيقية.',
    help: 'تحقق: هل يمكن للمراجع إيقاف القرار؟ هل يرى سبب العلاقة؟',
    evidence: ['صلاحيات المراجع', 'اختبار رفض', 'دليل مكاني للتوقف'],
    recommendation: 'امنح المراجع صلاحية رفض أو إيقاف القرار واختبرها فعليًا.',
  },
  {
    id: 'HUM-03', axis: 'oversight', priority: 'high',
    question: 'هل مستوى الاستقلالية في الأداة محدد بحسب حساسية القرار (اقتراح، مساعدة، تنفيذ مباشر)؟',
    why: 'الاستقلالية العالية مع قرار sensitive هي أعلى تركيبة خطرًا.',
    help: 'حدد لكل حالة استخدام: ماذا تستطيع الأداة أن تفعل وحدها ومتى تحتاج موافقة.',
    evidence: ['مصفوفة استقلالية', 'إعدادات الأداة', 'قرار تحديد المستوى'],
    recommendation: 'اعتمد مستويات استقلالية لكل حالة استخدام وربطها بحساسية القرار.',
  },
  {
    id: 'HUM-04', axis: 'oversight', priority: 'high',
    question: 'هل يوجد مسار تصعيد واضح عندما يرفض المراجع أو يرصد مشكلة؟',
    why: 'بدون مسار تصعيد يعود المراجع إلى نفس النظام أو يصمت عن المشكلة.',
    help: 'من يستقبل التصعيد، وما مدة الاستجابة، وماذا يحدث إذا لم يستجب.',
    evidence: ['مسارات تصعيد', 'سجل تصعيدات', 'مثال معالجة'],
    recommendation: 'وثّق مسار تصعيد للمراجع وأعلنه لمن يقوم بالمراجعة.',
  },
  {
    id: 'HUM-05', axis: 'oversight', priority: 'medium',
    question: 'هل يُدرَّب المراجعون على حدود النموذج وأنماط الفشل قبل تفويضهم للمراجعة؟',
    why: 'المراجع الذي لا يعرف كيف يفشل النموذج لن يلاحظ الخطأ.',
    help: 'جلسة توعية قصيرة + أمثلة فشل حقيقية + اختبار تمييز.',
    evidence: ['خطة تدريب المراجعين', 'سجل حضور', 'نتيجة اختبار'],
    recommendation: 'أضف تدريبًا للمراجعين على حدود النموذج وأنماط الفشل.',
  },
  {
    id: 'HUM-06', axis: 'oversight', priority: 'medium',
    question: 'هل ينفصل من يطلب القرار عن من يعتمد المراجعة النهائية؟',
    why: 'الفصل يمنع تعويض التحيز ويحفظ سلسلة المساءلة.',
    help: 'تحقق من أن مراجع القرار ليس هو طالب الاستخدام أو مالك النظام.',
    evidence: ['مصفوفة فصل المهام', 'سجل اعتماد', 'استثناء موثق'],
    recommendation: 'افصل بين مقدم الطلب ومعتمد المراجعة ووثّق الفصل.',
  },

  // ---------------------------------------------------------------- monitoring
  {
    id: 'MON-01', axis: 'monitoring', priority: 'critical',
    question: 'هل تُسجَّل أحداث الذكاء الاصطناعي المهمة (من طلب، إلى قرار، إلى أعلى تنفيذ) بشكل قابل للمراجعة؟',
    why: 'الدليل هو ما يحول الادعاء إلى حقيقة عند التحقيق أو التدقيق.',
    help: 'سجل يحفظ: الوقت، الطلب، القرار، المراجع، الإصدار، الدليل.',
    evidence: ['سجل أحداث', 'عينة قابلة للاستعلام', 'سياسة الاحتفاظ'],
    recommendation: 'أنشئ سجلًا للأحداث المهمة يمكن مراجعته والاستعلام منه.',
    reference: '/products/ledger/',
  },
  {
    id: 'MON-02', axis: 'monitoring', priority: 'high',
    question: 'هل تُراجع سجلات الذكاء الاصطناعي دوريًا للكشف عن الشذوذ أو الاختراق أو الإساءة؟',
    why: 'السجل دون مراجعة يصبح أرشيفًا لا ضابطًا.',
    help: 'حدد دورية المراجعة، ومن يراجع، وما المؤشرات التي يبحث عنها.',
    evidence: ['خطة مراجعة السجلات', 'تقرير مراجعة', 'حالة اكتشفت وعولجت'],
    recommendation: 'أضف مراجعة دورية للسجلات مع مؤشرات محددة للكشف.',
  },
  {
    id: 'MON-03', axis: 'monitoring', priority: 'medium',
    question: 'هل توجد مؤشرات جودة/دقة للمخرجات تُتابع بشكل مستمر (ليست فحصًا لمرة واحدة)؟',
    why: 'تدهور الجودة يحدث ببطء ويؤثر في القرارات قبل ملاحظته.',
    help: 'عينات دورية، معدل تصحيح، معدل شكوى المستخدم.',
    evidence: ['مؤشرات جودة', 'عينة تقييم', 'تقرير شهري'],
    recommendation: 'أضف مؤشرات جودة متابعة للمخرجات مع عينات دورية.',
  },
  {
    id: 'MON-04', axis: 'monitoring', priority: 'medium',
    question: 'هل يوجد تدريب دوري للموظفين على سياسة الاستخدام ومخاطر الذكاء الاصطناعي؟',
    why: 'السياسة التي لا يعرفها الموظف لا تطبق عمليًا.',
    help: 'برنامج توعية قصير، سجل حضور، مدونة سلوك.',
    evidence: ['خطة التدريب', 'سجل حضور', 'نتيجة اختبار وعي'],
    recommendation: 'اعتمد برنامج توعية دوريًا واربطه بإقرار الاطلاع على السياسة.',
    reference: '/knowledge/ai-employee-training/',
  },
  {
    id: 'MON-05', axis: 'monitoring', priority: 'medium',
    question: 'هل تُوثَّق قرارات الحوكمة (اعتماد حالة، قبول خطر، حادث) مع مبررها؟',
    why: 'القرار المبرر يمكن مراجعته وتعلّمه؛ القرار غير المبرر يفتح مساءلة.',
    help: 'سجل قرارات: التاريخ، القرار، المبرر، صاحب الصلاحية.',
    evidence: ['سجل القرارات', 'محضر اجتماع', 'قرار موثق بمبرره'],
    recommendation: 'أنشئ سجل قرارات حوكمة موثقًا يشمل المبرر وصاحب الصلاحية.',
  },
  {
    id: 'MON-06', axis: 'monitoring', priority: 'medium',
    question: 'هل تُدقَّق ممارسات الذكاء الاصطناعي داخليًا بشكل مستقل عن مالك النظام (تدقيق داخلي أو جهة مستقلة)؟',
    why: 'التقييم من داخل المالك لا يكشف نفس الفجوات التي تكشفها العين المستقلة.',
    help: 'حتى عينة سنوية صغيرة من تدقيق مستقل أفضل من عدم وجوده.',
    evidence: ['خطة تدقيق', 'تقرير تدقيق مستقل', 'متابعة توصيات'],
    recommendation: 'أضف مراجعة مستقلة دورية لممارسات الذكاء الاصطناعي.',
  },
];

export const ANSWER_VALUES = [0, 1, 2, 3, 4] as const;
export type AnswerValue = 0 | 1 | 2 | 3 | 4 | 'unknown' | 'na';
export type AnswerMap = Record<string, AnswerValue>;

export const ANSWER_LABELS: Record<string, string> = {
  '0': 'غير مطبق',
  '1': 'مخطط له',
  '2': 'مطبق جزئيًا',
  '3': 'مطبق',
  '4': 'مطبق وتتم مراجعته',
  unknown: 'لا أعرف',
  na: 'غير منطبق',
};

export interface AxisScore {
  axis: AxisId;
  title: string;
  weight: number;
  answered: number;
  applicable: number;
  total: number;
  /** Weighted mean (0–4) re-scaled to 0–100, null when coverage is insufficient. */
  score: number | null;
  status: 'complete' | 'partial' | 'insufficient' | 'not_applicable';
  points: number;
  maxPoints: number;
}

export interface ReadinessResult {
  overall: number | null;
  /** Weighted score from valid answers, even when the assessment is incomplete. */
  calculatedScore: number | null;
  coverage: number; // answered / total questions (0–1)
  applicableCoverage: number; // answered applicable / applicable
  validAnswerCount: number;
  invalidAnswerCount: number;
  unknownAnswerCount: number;
  notApplicableCount: number;
  missingAnswerCount: number;
  criticalUnanswered: string[];
  resultValidity: 'valid' | 'partial' | 'invalid';
  level: { title: string; range: string; key: string } | null;
  axes: AxisScore[];
  strengths: string[];
  gaps: { id: string; question: string; axis: AxisId; priority: string; recommendation: string; answer: AnswerValue }[];
  criticalRisks: { id: string; question: string; recommendation: string }[];
  recommendations: string[];
  plan30: string[];
  plan60: string[];
  plan90: string[];
  incomplete: boolean;
  warnings: string[];
}

export const LEVELS = [
  { min: 0, max: 24, key: 'initial', title: 'جاهزية أولية', range: '0–24' },
  { min: 25, max: 49, key: 'establishing', title: 'قيد التأسيس', range: '25–49' },
  { min: 50, max: 69, key: 'moderate', title: 'جاهزية متوسطة', range: '50–69' },
  { min: 70, max: 84, key: 'advanced', title: 'جاهزية متقدمة', range: '70–84' },
  { min: 85, max: 100, key: 'high', title: 'جاهزية مرتفعة', range: '85–100' },
];

export const levelFor = (score: number) => LEVELS.find(level => score >= level.min && score <= level.max) ?? null;

/** A minimum of three answered questions per axis is required for the axis score. */
export const MIN_ANSWSER_PER_AXIS = 3;

export function scoreReadiness(answers: AnswerMap): ReadinessResult {
  const warnings: string[] = [];
  const validAnswers: AnswerMap = {};
  let invalidCount = 0;
  let unknownCount = 0;
  let notApplicableCount = 0;
  for (const question of QUESTIONS) {
    const value = answers?.[question.id];
    if (value === 'unknown' || value === 'na' ||
      (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 4)) {
      if (value !== undefined) {
        validAnswers[question.id] = value;
        if (value === 'unknown') unknownCount++;
        if (value === 'na') notApplicableCount++;
      }
    } else if (value !== undefined) invalidCount++;
  }
  if (invalidCount) warnings.push(`تم استبعاد ${invalidCount} إجابة غير صالحة؛ استخدم قيمة من 0 إلى 4 أو «لا أعرف» أو «غير منطبق».`);
  const axes: AxisScore[] = AXES.map(axis => {
    const questions = QUESTIONS.filter(q => q.axis === axis.id);
    const applicable = questions.filter(q => validAnswers[q.id] !== 'na');
    const answeredApplicable = applicable.filter(q => {
      const value = validAnswers[q.id];
      return value !== undefined && value !== 'na' && value !== 'unknown';
    });
    const answered = answeredApplicable.length;
    const total = questions.length;
    const points = answeredApplicable.reduce((sum, q) => sum + Number(validAnswers[q.id] as number), 0);
    // Unanswered/unknown questions affect coverage, not the score denominator.
    const maxPoints = answered * 4;
    const coverage = applicable.length ? answered / applicable.length : 0;
    let status: AxisScore['status'] = 'complete';
    let score: number | null = null;
    if (applicable.length === 0) status = 'not_applicable';
    else if (answered < MIN_ANSWSER_PER_AXIS || coverage < 0.5) status = 'insufficient';
    else if (answered < applicable.length) status = 'partial';
    if (status !== 'not_applicable' && status !== 'insufficient') {
      score = Math.round((points / maxPoints) * 1000) / 10;
    }
    return {
      axis: axis.id, title: axis.title, weight: axis.weight, answered, applicable: applicable.length,
      total, score, status, points, maxPoints,
    };
  });

  // Overall: weighted mean of scored axes, re-normalized over the axes that
  // produced a score, so a missing axis is not silently treated as a zero.
  const scored = axes.filter(axis => axis.score !== null);
  const weightSum = scored.reduce((sum, axis) => sum + axis.weight, 0);
  const overall = weightSum > 0
    ? Math.round((scored.reduce((sum, axis) => sum + (axis.score as number) * axis.weight, 0) / weightSum) * 10) / 10
    : null;
  const totalAnswered = QUESTIONS.filter(q => {
    const v = validAnswers[q.id];
    return v !== undefined && v !== 'unknown' && v !== 'na';
  }).length;
  const totalApplicable = QUESTIONS.filter(q => validAnswers[q.id] !== 'na').length;
  const coverage = Math.round((totalAnswered / QUESTIONS.length) * 100) / 100;
  const applicableCoverage = totalApplicable ? Math.round((totalAnswered / totalApplicable) * 100) / 100 : 0;

  const criticalUnanswered = QUESTIONS.filter(q => q.priority === 'critical')
    .filter(q => validAnswers[q.id] === undefined || validAnswers[q.id] === 'unknown')
    .map(q => q.id);
  const missingCount = QUESTIONS.filter(q => validAnswers[q.id] === undefined).length;
  const incomplete = overall === null || scored.length < 4 || totalAnswered < 18 ||
    invalidCount > 0 || criticalUnanswered.length > 0;
  const resultValidity: ReadinessResult['resultValidity'] = overall === null
    ? 'invalid'
    : incomplete ? 'partial' : 'valid';
  if (criticalUnanswered.length > 0) {
    warnings.push(`توجد ${criticalUnanswered.length} ضوابط حرجة بلا إجابة صالحة؛ لا تُعامل النتيجة كاعتماد مكتمل.`);
  }
  if (overall === null || scored.length < 4 || totalAnswered < 18) {
    warnings.push('التغطية غير كافية لحساب نتيجة إجمالية مضللة: أجب عن 18 سؤالًا على الأقل وفي أربعة محاور على الأقل.');
  }

  const gapList = QUESTIONS.filter(q => {
    const value = validAnswers[q.id];
    return typeof value === 'number' && value <= 1;
  }).map(q => ({
    id: q.id, question: q.question, axis: q.axis, priority: q.priority,
    recommendation: q.recommendation, answer: validAnswers[q.id]!,
  }));

  const priorityRank: Record<string, number> = { critical: 0, high: 1, medium: 2 };
  const sortedGaps = [...gapList].sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]);

  const strengths = axes
    .filter(axis => axis.score !== null && (axis.score as number) >= 70)
    .map(axis => `${axis.title}: ${axis.score} / 100`);

  const criticalRisks = QUESTIONS.filter(q => q.priority === 'critical').filter(q => {
    const value = validAnswers[q.id];
    return typeof value === 'number' && value <= 1;
  }).map(q => ({ id: q.id, question: q.question, recommendation: q.recommendation }));

  const recommendations = sortedGaps.slice(0, 5).map(gap => gap.recommendation);
  if (!recommendations.length) {
    recommendations.push('حافظ على المراجعة الدورية ووثّق نتائجها؛ لا تكتفِ بمستوى ثابت.');
  }

  const plan30 = [
    ...sortedGaps.filter(gap => gap.priority === 'critical').slice(0, 2).map(gap => `اعتمد إجراءً مؤقتًا لمعالجة: ${gap.question}`),
    sortedGaps.length ? `أكمل بيانات التقييم الناقصة وأعد الحساب` : 'راجع التقييم مع فريق الحوكمة وحدد مالكًا محدثًا',
    'وثّق مالك السياسة وسجل الاستخدامات',
  ].slice(0, 4);

  const plan60 = [
    ...sortedGaps.filter(gap => gap.priority === 'high').slice(0, 2).map(gap => `نفّذ ضابطًا موثقًا لـ: ${gap.question}`),
    'أضف سجل مخاطر وسجل قرارات حوكمة',
    'اعتمد تصنيف البيانات وقواعد الإدخال',
  ].slice(0, 4);

  const plan90 = [
    'أجرِ مراجعة مستقلة لعينة من القرارات والسجلات',
    'اختبر الضوابط بأدلة فعلية وسجّل النتائج',
    'أعد التقييم وقارن النتيجة بالخط الأساس',
    'درّب الموظفين والمراجعين واربطه بإقرار الاطلاع',
  ];

  return {
    overall: resultValidity === 'valid' ? overall : null,
    calculatedScore: overall,
    coverage, applicableCoverage,
    validAnswerCount: totalAnswered,
    invalidAnswerCount: invalidCount, unknownAnswerCount: unknownCount, notApplicableCount,
    missingAnswerCount: missingCount, criticalUnanswered, resultValidity,
    level: resultValidity === 'valid' && overall !== null ? levelFor(overall) : null,
    axes, strengths, gaps: sortedGaps, criticalRisks, recommendations, plan30, plan60, plan90,
    incomplete, warnings,
  };
}

/** Flatten the question bank for the serialized page payload. */
export const READINESS_MODEL = { axes: AXES, questions: QUESTIONS, labels: ANSWER_LABELS, levels: LEVELS };
