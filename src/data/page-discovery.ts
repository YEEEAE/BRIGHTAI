// Search snippets and reading paths for canonical, public pages.
type PageDiscovery = { description: string; next: { href: string; label: string } };

export const pageDiscovery: Readonly<Partial<Record<string, PageDiscovery>>> = {
  "/": {
    description: "حوكمة وأمان الذكاء الاصطناعي للمنشآت السعودية عبر AIGAS. تعرّف على المنتجات الخمسة وقيّم ضوابطها في المختبر ببيانات اصطناعية بعد تسجيل الدخول.",
    next: { href: "/knowledge/choose-ai-governance-platform/", label: "قارن معايير اختيار منصة الحوكمة قبل بدء التقييم" },
  },
  "/about/": {
    description: "BRIGHTAI مؤسسة عربية متخصصة في حوكمة وأمان الذكاء الاصطناعي للمنشآت السعودية. اقرأ نطاق عملها وعلاقة أدلتها العربية بتجربة AIGAS.",
    next: { href: "/knowledge/choose-ai-governance-platform/", label: "راجع معايير تقييم المنصة ضمن نطاق عمل BRIGHTAI" },
  },
  "/authors/": {
    description: "ناشر أدلة BRIGHTAI مؤسسة مُشرقة، وتوضح الصفحات نسبة التأليف والمراجعة التخصصية وما تثبته ملفات المساهمين المنشورة وحدود ذلك.",
    next: { href: "/compliance/", label: "راجع نطاق المواد التوعوية المنشورة ومتى تحتاج مراجعة مختصة" },
  },
  "/authors/brightai-team/": {
    description: "بيان حالة ملف فريق التحرير القديم في BRIGHTAI، وحدود استخدامه لإسناد تأليف دليل أو مراجعة تخصصية حالية، وما يلزم لإثبات النسبة.",
    next: { href: "/knowledge/saudi-ai-ethics-principles/", label: "اطّلع على طريقة الاستناد إلى وثائق سدايا في دليل الأخلاقيات" },
  },
  "/authors/yazeed-alshareef/": {
    description: "بيان BRIGHTAI عن ملف المؤلف الشخصي القديم: حدود إثبات الهوية والمؤهلات ونسبة التأليف أو المراجعة، وما لا يثبته اسم المسار.",
    next: { href: "/trust/", label: "فرّق بين نسبة التأليف وحدود الأدلة التشغيلية المنشورة" },
  },
  "/compliance/": {
    description: "ابدأ مراجعة حوكمة ومتطلبات الذكاء الاصطناعي في السعودية من نوع البيانات وأثر القرار والقطاع، ثم افصل المتطلب المنطبق عن الدليل المطلوب لإثباته.",
    next: { href: "/knowledge/saudi-ai-regulators-map/", label: "حدد الجهات والمتطلبات التي تحتاج إلى مراجعتها" },
  },
  "/contact/": {
    description: "تواصل مع BRIGHTAI لمناقشة منتج AIGAS أو ورشة أو عرض سعر. جهّز وصف الاستخدام والقطاع ونطاق التقييم ليسهل توجيه استفسارك إلى المسار المناسب.",
    next: { href: "/knowledge/choose-ai-governance-platform/", label: "حوّل متطلبات مشروعك إلى معايير تقييم قبل التواصل" },
  },
  "/data-handling/": {
    description: "راجع معالجة بيانات التجربة في AIGAS قبل البدء. تعرّف على نوع العينات المستخدمة وما يُحفظ وما توضحه الصفحة عن الاحتفاظ والمعالجين.",
    next: { href: "/governance-lab/input-policy/", label: "استخدم عينات اصطناعية في اختبار سياسة المدخلات" },
  },
  "/docs/": {
    description: "تصفّح أدلة حوكمة الذكاء الاصطناعي في السعودية بحسب مهمتك، من بناء السياسة وتحديد المسؤوليات إلى تقييم المخاطر وحماية بيانات المنشأة.",
    next: { href: "/governance-lab/risk-matrix/", label: "جرّب مصفوفة الاحتمال والأثر بعد قراءة أدلة المخاطر" },
  },
  "/docs/topics/ai-data-security/": {
    description: "اتبع مسار أمان الذكاء الاصطناعي وحماية بيانات المنشأة. ابدأ بتصنيف المدخلات، ثم قارن ضوابط المشاركة والتعامل مع النص غير الموثوق.",
    next: { href: "/governance-lab/input-policy/", label: "اختبر أثر تصنيف المدخلات على قرار السماح أو التنقيح" },
  },
  "/docs/topics/ai-governance/": {
    description: "مسار حوكمة الذكاء الاصطناعي من النضج والسياسة إلى الرقابة البشرية ودليل القرار. اختر دليلًا يناسب دور فريقك في المنشأة السعودية.",
    next: { href: "/governance-lab/workspace-access/", label: "طبّق فصل الأدوار على مساحة عمل اصطناعية" },
  },
  "/docs/topics/ai-risk/": {
    description: "اتبع مسار تقييم مخاطر الذكاء الاصطناعي من وصف حالة الاستخدام وتقييم الأثر إلى فحص فعالية الضوابط ومراجعة أدلة المورد قبل الاعتماد.",
    next: { href: "/governance-lab/risk-treatment/", label: "قارن الخطر الأولي بالخطر المتبقي في المختبر" },
  },
  "/governance-lab/": {
    description: "أدلة مختبر حوكمة الذكاء الاصطناعي AIGAS. اختر تمرينًا لصلاحيات النواة أو فحص الطلبات أو المخاطر أو الموافقات أو الأدلة أو المحادثة.",
    next: { href: "/knowledge/ai-governance-saudi/", label: "ضع معيار قبول للتجربة ضمن خطة الحوكمة" },
  },
  "/governance-lab/approval-information/": {
    description: "طبّق طلب الاستكمال في Human Gate عندما تنقص المراجع معلومة محددة. راجع أثر الاستفسار على حالة الطلب قبل قرار الموافقة أو الرفض.",
    next: { href: "/governance-lab/evidence-verification/", label: "تتبّع دليل الإجراء بعد استكمال سياق طلب المراجعة" },
  },
  "/governance-lab/approval-review/": {
    description: "اختبر فصل المهام في الموافقة على الذكاء الاصطناعي داخل Human Gate. حدّد صاحب الطلب والمعتمد وراجع الأثر الذي يربط القرار بالإجراء.",
    next: { href: "/governance-lab/evidence-verification/", label: "تتبّع الحدث الذي يوثق قرار المراجع" },
  },
  "/governance-lab/chat-request-review/": {
    description: "راجع طلب المحادثة قبل الإرسال للنموذج في Secure Chat. قارن عينتين اصطناعيتين وسجّل سبب قرار السياسة عندما تتغير فئة المدخلات.",
    next: { href: "/governance-lab/input-policy/", label: "وسّع اختبار الطلب إلى قواعد الفحص في Firewall" },
  },
  "/governance-lab/chat-response-review/": {
    description: "قيّم إجابة اصطناعية في Secure Chat بمقارنتها بمرجع موثوق. حدّد الادعاءات التي تحتاج تحققًا ومتى تتطلب الإجابة مراجعة قبل مشاركتها.",
    next: { href: "/knowledge/ai-hallucinations-controls/", label: "ضع معيارًا للتحقق من الادعاءات الواردة في الإجابة" },
  },
  "/governance-lab/evidence-export/": {
    description: "قيّم تصدير أدلة تدقيق الذكاء الاصطناعي من Ledger. اختر حدثًا اصطناعيًا وافحص حقول الدليل وحدود الصلاحية قبل تحديد جهة التسليم.",
    next: { href: "/data-handling/", label: "طابق إجراء تسليم الدليل مع حدود معالجة بيانات التجربة" },
  },
  "/governance-lab/evidence-verification/": {
    description: "نفّذ تمرين التحقق من سجل قرارات الذكاء الاصطناعي في Ledger. اربط الحدث بقراره واقرأ نتيجة التحقق وحدود النطاق الذي يغطيه الدليل.",
    next: { href: "/governance-lab/policy-versioning/", label: "راجع مرجع السياسة عند تفسير حدث التدقيق" },
  },
  "/governance-lab/input-policy/": {
    description: "اختبر سياسة مدخلات الذكاء الاصطناعي في Firewall بطلبين اصطناعيين. قارن قرار الحجب أو التنقيح، وحدد البيانات اللازمة لإنجاز المهمة.",
    next: { href: "/knowledge/data-classification-for-ai/", label: "حدّد فئة البيانات التي ستستخدمها في تمرين الفحص" },
  },
  "/governance-lab/output-review/": {
    description: "استخدم Firewall في تمرين تنقيح مخرجات الذكاء الاصطناعي. قارن عيّنتين وحدد ما إذا كان المخرج المنقح ما زال كافيًا للغرض المطلوب.",
    next: { href: "/governance-lab/chat-response-review/", label: "تحقق من دقة الإجابة بعد مراجعة صلاحية مشاركتها" },
  },
  "/governance-lab/policy-versioning/": {
    description: "راجع إصدارات سياسات الذكاء الاصطناعي في Kernel. حدّد مرجع السياسة السارية وحالتها وأثر تغير النسخة على دليل القرار الذي تراجعه.",
    next: { href: "/governance-lab/evidence-export/", label: "حدّد الحقول التي يحتاجها المراجع عند تصدير دليل القرار" },
  },
  "/governance-lab/risk-matrix/": {
    description: "طبّق مصفوفة مخاطر الذكاء الاصطناعي على أصل اصطناعي في Risk Engine. وثّق الاحتمال والأثر وغيّر أحدهما لفهم سبب تغير التصنيف.",
    next: { href: "/knowledge/ai-impact-assessment/", label: "وسّع تقييم المصفوفة إلى أثر القرار على المتأثرين" },
  },
  "/governance-lab/risk-treatment/": {
    description: "قيّم الخطر المتبقي للذكاء الاصطناعي في Risk Engine. اختر ضابطًا ومالكًا وحدد الدليل الذي يبرر تغيير التقييم بعد المعالجة.",
    next: { href: "/knowledge/nist-ai-rmf-saudi/", label: "اربط معالجة الخطر بوظائف إطار NIST AI RMF" },
  },
  "/governance-lab/workspace-access/": {
    description: "راجع صلاحيات مساحة عمل AIGAS في Kernel: ابدأ بقائمة مهام لكل دور، واختبر حدود العضوية والوصول، وسجّل نتيجة الاختبار قبل اعتماد خطة القبول.",
    next: { href: "/governance-lab/approval-review/", label: "اختبر الفصل بين الطالب والمعتمد بعد تحديد الأدوار" },
  },
  "/kernel/": {
    description: "AIGAS Kernel هي طبقة الحوكمة المشتركة بين منتجات AIGAS: تتبّع الأدوار والسياسات والأدلة في مختبر ببيانات اصطناعية بعد تسجيل الدخول.",
    next: { href: "/governance-lab/policy-versioning/", label: "راجع أثر إصدار السياسة على القرار في تمرين النواة" },
  },
  "/knowledge/ai-audit-trail/": {
    description: "صمّم سجل تدقيق الذكاء الاصطناعي حول الحدث وصاحب القرار ونسخة السياسة. اختر ما يُحفظ وكيف يُراجع دون نسخ بيانات تزيد على حاجة التدقيق.",
    next: { href: "/governance-lab/evidence-export/", label: "طبّق الحد الأدنى من حقول الدليل عند التصدير" },
  },
  "/knowledge/ai-bias-fairness/": {
    description: "افحص التحيز والعدالة في أنظمة الذكاء الاصطناعي عبر تحديد الفئات المتأثرة ومقارنة أخطاء القرار وتوثيق حدود القياس والمراجعة.",
    next: { href: "/governance-lab/risk-matrix/", label: "أدرج أثر التحيز ضمن تمرين تقييم المخاطر" },
  },
  "/knowledge/ai-contract-clauses/": {
    description: "راجع بنود عقود الذكاء الاصطناعي قبل التوقيع، من الغرض والتدريب والمعالجين إلى الحوادث والخروج، وحدد الدليل الذي يثبت تنفيذ كل شرط.",
    next: { href: "/governance-lab/evidence-export/", label: "طبّق اختبار تسليم الدليل ضمن مراجعة بند الخروج" },
  },
  "/knowledge/ai-cybersecurity-nca/": {
    description: "ابدأ ربط حوكمة الذكاء الاصطناعي بضوابط NCA ECC عبر تحديد الأصل والنطاق والوصول والمورد، ثم عيّن الدليل المناسب لما ينطبق على حالتك.",
    next: { href: "/governance-lab/input-policy/", label: "حوّل ضابط المدخلات إلى اختبار قبول اصطناعي" },
  },
  "/knowledge/ai-data-residency-saudi/": {
    description: "افحص إقامة بيانات الذكاء الاصطناعي في السعودية عبر تتبع مواضع المعالجة والسجلات والدعم والنسخ، ثم ميّز الاستضافة عن نقل البيانات.",
    next: { href: "/data-handling/", label: "راجع مواقع المعالجة والحقول المتاحة في إفصاح التجربة" },
  },
  "/knowledge/ai-employee-training/": {
    description: "حوّل تدريب الموظفين على الذكاء الاصطناعي إلى تمارين حسب الدور. قيّم اختيار البيانات والتحقق من الإجابات ومعرفة قناة التصعيد والإبلاغ.",
    next: { href: "/governance-lab/chat-request-review/", label: "أضف تمرينًا لمراجعة البيانات قبل إرسال طلب المحادثة" },
  },
  "/knowledge/ai-governance-committee-raci/": {
    description: "وزّع مسؤوليات لجنة حوكمة الذكاء الاصطناعي بمصفوفة RACI. افصل مالك الاستخدام عن المعتمد وحدد صلاحيات قبول الخطر والإيقاف.",
    next: { href: "/governance-lab/workspace-access/", label: "حوّل توزيع المسؤوليات إلى توقعات وصول تختبرها في النواة" },
  },
  "/knowledge/ai-governance-financial-sector/": {
    description: "راجع حوكمة الذكاء الاصطناعي في القطاع المالي السعودي من منظور أثر التوصية على العميل. حدّد مسار الاعتماد والتفويض والاعتراض قبل التشغيل.",
    next: { href: "/governance-lab/approval-review/", label: "اختبر أثر فصل دور الطالب عن دور المعتمد على المعاملة" },
  },
  "/knowledge/ai-governance-healthcare/": {
    description: "ابدأ حوكمة الذكاء الاصطناعي في الرعاية الصحية السعودية بتحديد غرض الاستخدام وفئة البيانات والمراجعة المهنية قبل أي أثر على قرار المريض.",
    next: { href: "/governance-lab/input-policy/", label: "افحص ضابط المدخلات في مهمة إدارية صحية اصطناعية" },
  },
  "/knowledge/ai-governance-saudi/": {
    description: "نفّذ حوكمة الذكاء الاصطناعي في السعودية عبر ست خطوات تبدأ بحصر الاستخدامات وتحديد المسؤوليات وتصل إلى اختبار الضوابط وتوثيق الموافقات.",
    next: { href: "/governance-lab/policy-versioning/", label: "اختبر كيف تتبّع إصدار السياسة التي حكمت القرار" },
  },
  "/knowledge/ai-hallucinations-controls/": {
    description: "تعامل مع هلوسة الذكاء الاصطناعي عبر تتبع الادعاءات إلى مصادرها واختبار الإجابات وتحديد الحالات التي تحتاج رفضًا أو مراجعة بشرية.",
    next: { href: "/governance-lab/chat-response-review/", label: "نفّذ مراجعة جواب اصطناعي بمقارنته بمرجع معروف" },
  },
  "/knowledge/ai-impact-assessment/": {
    description: "أنجز تقييم أثر الذكاء الاصطناعي بتحديد من يتأثر بالقرار، وما البدائل، وكيف يُختبر الضابط ويُوثق القرار، مع تمييزه عن تقييم أثر الخصوصية.",
    next: { href: "/governance-lab/risk-treatment/", label: "حوّل أثر القرار إلى ضابط وخطر متبقٍ قابل للمراجعة" },
  },
  "/knowledge/ai-inventory-register/": {
    description: "ابنِ سجل جرد استخدامات الذكاء الاصطناعي حول الغرض والمالك والبيانات والمورد وحالة الموافقة. استخدم المثال لتحديث السجل عند تغير الاستخدام.",
    next: { href: "/governance-lab/risk-matrix/", label: "اختر أصلًا من الجرد وحوّله إلى سيناريو تقييم" },
  },
  "/knowledge/ai-risk-assessment/": {
    description: "نفّذ تقييم مخاطر الذكاء الاصطناعي باستخدام ورقة عمل تربط سيناريو الضرر بضابط ومالك واختبار وقرار. فرّق بين التقييم العام وأثر الخصوصية.",
    next: { href: "/governance-lab/risk-treatment/", label: "انقل نتيجة التقييم إلى تمرين قياس الخطر المتبقي" },
  },
  "/knowledge/ai-use-policy-employees/": {
    description: "صغ سياسة استخدام الذكاء الاصطناعي للموظفين عبر جدول للبيانات والأدوات والموافقات والاستثناءات والإبلاغ. ابدأ بمثال اصطناعي وقالب عربي.",
    next: { href: "/governance-lab/policy-versioning/", label: "اضبط مرجع نسخة سياسة الاستخدام عند تحديثها" },
  },
  "/knowledge/ai-vendor-assessment/": {
    description: "قيّم مورد الذكاء الاصطناعي قبل التعاقد عبر أسئلة المورد عن المعالجة والصلاحيات والاختبار والخروج. سجّل جواب المورد والدليل الذي تحتاجه للتحقق منه.",
    next: { href: "/governance-lab/evidence-export/", label: "اختبر ما يمكن تسليمه للمراجع عند إنهاء تقييم المورد" },
  },
  "/knowledge/choose-ai-governance-platform/": {
    description: "قارن منصات حوكمة الذكاء الاصطناعي على نفس سيناريو الاختبار. افحص إنفاذ السياسة والمراجعة والأدلة والعزل والخروج قبل قبول عرض المنصة.",
    next: { href: "/governance-lab/evidence-export/", label: "اختبر قابلية تصدير الدليل قبل قبول عرض المنصة" },
  },
  "/knowledge/data-breach-72-hours-ai/": {
    description: "راجع متى قد تنطبق مهلة 72 ساعة عند تسرب البيانات الشخصية عبر AI في السعودية، وما يوثّق عند الاشتباه أو العلم وأثناء الاحتواء.",
    next: { href: "/governance-lab/evidence-export/", label: "جرّب تحديد حقول الدليل المطلوبة لتسليم سجل الحادثة" },
  },
  "/knowledge/data-classification-for-ai/": {
    description: "طبّق تصنيف البيانات قبل إدخالها في الذكاء الاصطناعي وفق الغرض والقناة والصلاحية. قارن أمثلة للبيانات العامة والداخلية والشخصية.",
    next: { href: "/governance-lab/input-policy/", label: "حوّل فئة البيانات إلى حالة اختبار للتمرير أو التنقيح" },
  },
  "/knowledge/data-governance-vs-ai-governance/": {
    description: "قارن بين حوكمة البيانات وحوكمة الذكاء الاصطناعي بحسب الملكية والجودة والقرار والدليل، ثم حدّد متى تتكامل المسؤوليات في إجراء واحد.",
    next: { href: "/governance-lab/policy-versioning/", label: "راجع دور إصدار السياسة في توثيق القرار المشترك" },
  },
  "/knowledge/deepfake-policy-organizations/": {
    description: "ابنِ سياسة للتزييف العميق في المنشأة تشمل التحقق من طلبات الصوت والصورة والإفصاح والموافقات والاستجابة عند الاشتباه بالانتحال.",
    next: { href: "/governance-lab/approval-information/", label: "صمّم مسار استكمال الأدلة عند نقص التحقق من الطلب" },
  },
  "/knowledge/iso-42001-saudi/": {
    description: "افهم ISO/IEC 42001 للمنشآت السعودية، من نظام إدارة الذكاء الاصطناعي وضوابط Annex A إلى مراحل الشهادة ومقارنته بأطر الأمن والمخاطر.",
    next: { href: "/governance-lab/policy-versioning/", label: "أدرج مراجعة إصدار السياسة ضمن اختبار أدلة الإدارة" },
  },
  "/knowledge/nist-ai-rmf-saudi/": {
    description: "طبّق وظائف NIST AI RMF الأربع على حالة استخدام واحدة في منشأة سعودية. اربط الحوكمة وتوصيف السياق والقياس والمعالجة بأدلة القبول.",
    next: { href: "/governance-lab/risk-treatment/", label: "جرّب وظيفة المعالجة على أصل اصطناعي" },
  },
  "/knowledge/pdpl-and-ai/": {
    description: "دليل عملي: متى ينطبق نظام حماية البيانات الشخصية PDPL على إدخال البيانات في أدوات الذكاء الاصطناعي؟ حدّد دورك بين المتحكم والمعالج، والأسئلة الست قبل الإدخال.",
    next: { href: "/governance-lab/input-policy/", label: "حوّل قرار مشاركة البيانات إلى تمرين اصطناعي قابل للفحص" },
  },
  "/knowledge/prompt-injection/": {
    description: "حقن التعليمات Prompt Injection يوجّه النموذج عبر مدخلات غير موثوقة. راجع طبقات الحماية ومواضع فحص المدخل والمخرج وحدودها العملية.",
    next: { href: "/governance-lab/output-review/", label: "راجع أين يدخل فحص المخرج ضمن ضوابط التطبيق" },
  },
  "/knowledge/protect-company-data-chatgpt/": {
    description: "هل البيانات آمنة مع ChatGPT؟ استخدم قائمة قرار للموظف تفحص فئة البيانات وإعدادات الأداة والحاجة إلى التنقيح قبل مشاركة معلومات الشركة.",
    next: { href: "/governance-lab/chat-request-review/", label: "تدرّب على مراجعة طلب محادثة دون استخدام بيانات الشركة" },
  },
  "/knowledge/saudi-ai-ethics-principles/": {
    description: "حوّل مبادئ أخلاقيات الذكاء الاصطناعي السبعة في السعودية إلى أسئلة تحقق وأدلة ومالكين. ابدأ بحالة استخدام وحدد مستوى المخاطر والمراجعة.",
    next: { href: "/governance-lab/evidence-verification/", label: "افحص كيف توثّق نتيجة المراجعة في السجل" },
  },
  "/knowledge/saudi-ai-law-binding-vs-guidance/": {
    description: "هل يوجد قانون للذكاء الاصطناعي في السعودية؟ تعلّم كيف تفرز الأنظمة الملزمة والإرشادات والمسودات وتحدد الوثائق التي تحتاج مراجعة مختصة.",
    next: { href: "/governance-lab/policy-versioning/", label: "اربط إصدار السياسة الداخلية بالوثيقة التي استندت إليها المراجعة" },
  },
  "/knowledge/saudi-ai-regulators-map/": {
    description: "حدّد الجهات والمتطلبات المرتبطة بالذكاء الاصطناعي في السعودية. فرّز الجهات التنظيمية بحسب البيانات والأمن والقطاع، ورتّب أدلة النظام والإرشاد والعقد.",
    next: { href: "/governance-lab/approval-information/", label: "حدّد المعلومات اللازمة عندما يتوقف القرار على متطلب قطاعي" },
  },
  "/knowledge/sdaia-ai-adoption-framework/": {
    description: "افهم محاور إطار تبني الذكاء الاصطناعي من سدايا ومستويات النضج، وحدد أين تبدأ منشأتك بخطة 90 يومًا تربط الجاهزية بالتنفيذ.",
    next: { href: "/governance-lab/workspace-access/", label: "ابدأ اختبار جاهزية الأدوار من حدود الوصول في النواة" },
  },
  "/knowledge/sdaia-ai-ethics-self-assessment/": {
    description: "استعد للتقييم الذاتي لأخلاقيات الذكاء الاصطناعي من سدايا. جهّز أدلة الاستخدام واقرأ مستوى النتيجة وحدّد الفجوات التي تحتاج خطة معالجة.",
    next: { href: "/governance-lab/risk-treatment/", label: "اختبر إجراء معالجة لفجوة واحدة قبل اعتماد الخطة" },
  },
  "/knowledge/sdaia-generative-ai-guidelines/": {
    description: "قارن مبادئ الذكاء الاصطناعي التوليدي من سدايا للعموم والجهات الحكومية. حدّد النسخة المناسبة للجهة وما يتغير في تطبيق ضوابط الاستخدام.",
    next: { href: "/governance-lab/chat-request-review/", label: "اختبر حدود مشاركة المدخلات التي اعتمدتها الجهة" },
  },
  "/knowledge/shadow-ai-detection/": {
    description: "ابدأ اكتشاف Shadow AI بحصر الاستخدامات غير المعتمدة وجمع أدلة تراعي الخصوصية، ثم قرّر كيف تخفف المخاطر أو تتيح بديلًا للموظف.",
    next: { href: "/governance-lab/workspace-access/", label: "حدّد من يملك صلاحية تقييم البديل المعتمد" },
  },
  "/pillars/privacy/": {
    description: "طبّق الخصوصية وحماية البيانات في حوكمة الذكاء الاصطناعي عبر تحديد نوع البيانات والغرض والقناة والمستلمين قبل اختبار أي أداة.",
    next: { href: "/governance-lab/chat-request-review/", label: "قارن بيانات الطلب المسموحة والمقيّدة في تمرين محادثة" },
  },
  "/pillars/safety/": {
    description: "حوّل السلامة والموثوقية إلى شروط تشغيل: صِف حدود النظام وما يحتاج تحققًا أو مراجعة، وحدد متى يوقف الفريق الاستخدام عند ظهور الخطر.",
    next: { href: "/governance-lab/risk-treatment/", label: "عرّف مع فريقك متى يكفي الضابط لمعالجة الخطر" },
  },
  "/pillars/transparency/": {
    description: "طبّق الشفافية والمساءلة بربط استخدام الذكاء الاصطناعي بغرض ومالك ومسؤولية ودليل قرار، ليتمكن المراجع من تتبع الإجراء لاحقًا.",
    next: { href: "/governance-lab/evidence-verification/", label: "اقرأ نتيجة التحقق من حدث قرار داخل Ledger" },
  },
  "/pricing/": {
    description: "راجع أسعار حوكمة الذكاء الاصطناعي لمنظومة AIGAS وكيف يؤثر نطاق الاستخدام والتشغيل على العرض النهائي. حدّد المنتجات المطلوبة قبل طلب السعر.",
    next: { href: "/governance-lab/risk-matrix/", label: "قيّم وظيفة واحدة لتضييق نطاق عرض السعر" },
  },
  "/privacy/": {
    description: "اطّلع على بيان الخصوصية لموقع BRIGHTAI وحدود معالجة بيانات الزائر وملفات الارتباط، وحالة اعتماد التفاصيل القانونية والتشغيلية.",
    next: { href: "/data-handling/", label: "اقرأ تفاصيل معالجة البيانات داخل مساحة تجربة AIGAS" },
  },
  "/products/": {
    description: "قارن منتجات منصة حوكمة الذكاء الاصطناعي AIGAS بحسب حاجتك: فحص المحتوى، تقييم المخاطر، الموافقات، أدلة التدقيق، أو المحادثة المؤسسية.",
    next: { href: "/knowledge/choose-ai-governance-platform/", label: "طابق المنتج مع متطلبات التكامل والقبول في منشأتك" },
  },
  "/products/firewall/": {
    description: "AIGAS Firewall جدار حماية الذكاء الاصطناعي: يفحص طلبات ومخرجات النماذج وفق سياسة منشأتك ويسجّل قرار الحماية. جرّب المختبر ببيانات اصطناعية وراجع سعر البداية.",
    next: { href: "/governance-lab/chat-request-review/", label: "قارن قرار الفحص بتجربة الموظف في المحادثة المؤسسية" },
  },
  "/products/human-gate/": {
    description: "AIGAS Human Gate ينظّم الرقابة البشرية على إجراءات الذكاء الاصطناعي: السياق والصلاحية والدليل قبل التنفيذ. جرّب المختبر ببيانات اصطناعية.",
    next: { href: "/governance-lab/evidence-verification/", label: "اتبع قرار الاعتماد إلى أثره القابل للمراجعة" },
  },
  "/products/ledger/": {
    description: "AIGAS Ledger سجل تدقيق الذكاء الاصطناعي يربط القرارات بأدلتها ونسخة السياسة والصلاحيات. افحص سجل التدقيق في المختبر ببيانات اصطناعية.",
    next: { href: "/governance-lab/policy-versioning/", label: "اربط حدث التدقيق بمرجع السياسة السارية" },
  },
  "/products/risk-engine/": {
    description: "AIGAS Risk Engine لإدارة مخاطر الذكاء الاصطناعي: قدّر الاحتمال والأثر، واربط الضوابط والمعالجة، وراجع الخطر المتبقي. جرّب المختبر ببيانات اصطناعية.",
    next: { href: "/governance-lab/approval-review/", label: "حدّد نقطة التصعيد لمراجع بشري عند ارتفاع الخطر" },
  },
  "/products/secure-chat/": {
    description: "AIGAS Secure Chat محادثة ذكاء اصطناعي مؤسسية محكومة بسياسات البيانات والوصول ومراجعة الطلبات والإجابات. افحص المعاينة والمختبر ببيانات اصطناعية.",
    next: { href: "/governance-lab/output-review/", label: "قارن مراجعة المحادثة بفحص سياسة مخرجات النموذج" },
  },
  "/resources/": {
    description: "نزّل أصول حوكمة الذكاء الاصطناعي العربية القابلة للتحرير. اختر قالب السياسة أو سجل المخاطر أو مصفوفة المسؤوليات والأدلة مع عينات تعليمية.",
    next: { href: "/governance-lab/policy-versioning/", label: "جرّب توثيق النسخة المعتمدة بعد تعبئة القالب" },
  },
  "/resources/ai-risk-register/": {
    description: "نزّل سجل مخاطر الذكاء الاصطناعي Excel عربي بمعادلات حقيقية: الدرجة الأولى والمخاطر المتبقية، مصفوفة 5×5، وإجراءات معالجة ومراجعة.",
    next: { href: "/resources/ai-risk-calculator/", label: "قيّم خطر حالة استخدام واحدة بالحاسبة التفاعلية" },
  },
  "/resources/ai-use-policy-generator/": {
    description: "أنشئ مسودة سياسة استخدام الذكاء الاصطناعي لمنشأتك بالعربية خلال دقائق: استمارة قصيرة، معاينة مباشرة، وتنزيل DOCX وPDF وقالب فارغ.",
    next: { href: "/resources/ai-use-policy/", label: "راجع القالب الأصلي ونص البنود ومثال التطبيق" },
  },
  "/resources/ai-governance-readiness/": {
    description: "اختبار جاهزية الذكاء الاصطناعي للشركات: 36 سؤالًا عبر ستة محاور، نتيجة لكل محور، فجوات، وخطة تحسين 30/60/90 يومًا مع PDF.",
    next: { href: "/resources/ai-use-policy-generator/", label: "عالج فجوة السياسة بمسودة عربية قابلة للتخصيص" },
  },
  "/resources/ai-risk-calculator/": {
    description: "حاسبة مخاطر الذكاء الاصطناعي بمصفوفة 5×5: احتمالية وأثر، إشارات سياق، مخاطر متبقية، وضوابط مقترحة مع تقرير PDF.",
    next: { href: "/resources/ai-risk-register/", label: "انقل نتيجة التقييم إلى سجل مخاطر Excel" },
  },
  "/resources/ai-security-checklist/": {
    description: "قائمة تحقق أمن الذكاء الاصطناعي من 42 بندًا عمليًا عبر 12 محورًا، مع التغطية والبنود الحرجة وقائمة إجراءات وCSV وPDF.",
    next: { href: "/resources/ai-risk-register/", label: "وثّق المخاطر المفتوحة في سجل مخاطر Excel" },
  },
  "/resources/saudi-ai-regulatory-tracker/": {
    description: "مرصد أنظمة الذكاء الاصطناعي في السعودية: PDPL وسدايا وNCA وNDMO وISO 42001 وNIST AI RMF مع فصل الملزم عن الإرشادي وروابط المصادر الرسمية.",
    next: { href: "/knowledge/saudi-ai-law-binding-vs-guidance/", label: "اقرأ دليل الفرق بين المتطلب الملزم والإرشادي" },
  },
  "/resources/ai-governance-solutions-comparison/": {
    description: "قارن أنواع حلول حوكمة الذكاء الاصطناعي: AI Gateway وAI Firewall ومنصة الحوكمة والرقابة البشرية والمخاطر والأدلة والمحادثات المؤسسية.",
    next: { href: "/resources/ai-governance-readiness/", label: "حدّد فجواتك قبل اختيار نوع الحل" },
  },
  "/resources/ai-use-policy/": {
    description: "نزّل قالب سياسة استخدام الذكاء الاصطناعي بالعربية. املأ قواعد الأدوات والبيانات والموافقات والاستثناءات، وحدّد قناة الإبلاغ ومسؤول النسخة.",
    next: { href: "/governance-lab/policy-versioning/", label: "وثّق النسخة السارية من السياسة في تمرين النواة" },
  },
  "/resources/responsibility-evidence-matrix/": {
    description: "نزّل مصفوفة المسؤوليات والأدلة لحوكمة الذكاء الاصطناعي، وعيّن من ينفذ ومن يعتمد، وحدّد الدليل اللازم لإغلاق كل ضابط ومتى يُراجع.",
    next: { href: "/governance-lab/approval-review/", label: "اختبر عمليًا فصل التنفيذ عن سلطة الاعتماد" },
  },
  "/resources/secure-chat-evaluation/": {
    description: "قائمة عربية لتقييم المحادثة المؤسسية الآمنة: الصلاحيات، تصنيف البيانات، فحص المدخل والمخرج، المزوّد والنقل، الاحتفاظ، السجلات، الحصص، العزل، والأدلة.",
    next: { href: "/governance-lab/chat-request-review/", label: "طبّق قائمة التقييم على تمرين اصطناعي لمراجعة طلب المحادثة" },
  },
  "/services/": {
    description: "حدّد نطاق استشارات حوكمة الذكاء الاصطناعي أو ورش BRIGHTAI بحسب احتياج المنشأة، من سياسة الاستخدام إلى تقييم المخاطر وتدريب الفريق.",
    next: { href: "/governance-lab/approval-review/", label: "اطّلع على تمرين فصل المهام لتحديد هدف الورشة" },
  },
  "/solutions/": {
    description: "اختر حلول حوكمة الذكاء الاصطناعي حسب القطاع. قارن نقاط المراجعة في الحكومة والمصارف والصحة والشركات والتصنيع قبل تحديد حالة الاستخدام.",
    next: { href: "/governance-lab/risk-matrix/", label: "قارن احتياجات القطاعات بمصفوفة احتمال وأثر واحدة" },
  },
  "/solutions/enterprise/": {
    description: "خطّط لحوكمة الذكاء الاصطناعي للشركات بمعاملة أو مهمة محددة. عيّن الأدوات والبيانات المسموحة ونقاط مراجعة القرار قبل التنفيذ.",
    next: { href: "/governance-lab/workspace-access/", label: "راجع من يحق له استخدام الأداة المعتمدة داخل المنشأة" },
  },
  "/solutions/finance/": {
    description: "قيّم حوكمة الذكاء الاصطناعي في المصارف عبر حالة معاملة واحدة. اختبر ضوابط بيانات العميل ومخاطر التوصية وصلاحية المراجع قبل الاعتماد.",
    next: { href: "/governance-lab/approval-review/", label: "افحص فصل المهام في مراجعة توصية تمس معاملة مصرفية" },
  },
  "/solutions/government/": {
    description: "خطّط لحوكمة الذكاء الاصطناعي للحكومات السعودية عبر خدمة واحدة. عيّن صاحب القرار ومجال البيانات، وحدد مسار التصعيد ودليل الاعتماد.",
    next: { href: "/governance-lab/evidence-verification/", label: "تتبّع الدليل الذي يحتاجه مراجع قرار الخدمة" },
  },
  "/solutions/healthcare/": {
    description: "خطّط لحوكمة الذكاء الاصطناعي للرعاية الصحية السعودية. فرّق بين مهمة إدارية وتوصية سريرية وحدّد حدود بيانات المرضى والمراجعة المهنية.",
    next: { href: "/governance-lab/risk-matrix/", label: "قارن أثر الحالة الإدارية والسريرية في تقييم المخاطر" },
  },
  "/solutions/manufacturing/": {
    description: "ابدأ حوكمة الذكاء الاصطناعي للتصنيع بحالة صيانة أو جودة. حدّد صلاحية التوصية ومالك القرار التشغيلي والضابط المطلوب قبل التنفيذ.",
    next: { href: "/governance-lab/approval-review/", label: "حدّد متى تحتاج توصية الصيانة إلى اعتماد بشري" },
  },
  "/terms/": {
    description: "اطّلع على الشروط وحدود الاستخدام لمحتوى BRIGHTAI، وعلى حالة مراجعة الشروط التي تحكم الخدمة والمنتج قبل الاتفاق على التشغيل.",
    next: { href: "/data-handling/", label: "اطّلع على حدود معالجة البيانات في مساحة التجربة" },
  },
  "/trust/": {
    description: "راجع الثقة والشفافية في حوكمة الذكاء الاصطناعي عبر حالة الأدلة التي تنشرها BRIGHTAI عن المنتجات والبيانات والموردين والضوابط.",
    next: { href: "/governance-lab/evidence-verification/", label: "اطّلع على مثال عملي للتحقق من دليل داخل المختبر" },
  },
};
