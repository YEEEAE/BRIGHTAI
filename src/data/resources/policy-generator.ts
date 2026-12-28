// AI Acceptable Use Policy — generator model (pure).
// Produces an Arabic policy draft from optional organization inputs. Nothing
// is sent anywhere: the generator runs in the browser and the empty template
// ships as a static file.

export interface PolicyInputs {
  organization: string;
  sector: string;
  size: 'small' | 'medium' | 'large' | 'unspecified';
  tools: string[];
  dataTypes: string[];
  approval: 'manager' | 'committee' | 'security' | 'unspecified';
  reviewOwner: string;
  reviewCycle: 'quarterly' | 'semiannual' | 'annual' | 'on-change' | 'unspecified';
  allowance: 'conservative' | 'balanced' | 'permissive';
  sharing: 'no-external' | 'approved-tools' | 'anonymized' | 'unspecified';
  policyId: string;
  effectiveDate: string;
}

export const POLICY_DEFAULTS: PolicyInputs = {
  organization: '', sector: '', size: 'unspecified', tools: [], dataTypes: [],
  approval: 'unspecified', reviewOwner: '', reviewCycle: 'unspecified', allowance: 'balanced', sharing: 'approved-tools',
  policyId: 'POL-AI-001', effectiveDate: '',
};

export const SIZE_LABELS: Record<string, string> = {
  small: 'منشأة صغيرة (أقل من 50 موظفًا)', medium: 'منشأة متوسطة (50–250 موظفًا)',
  large: 'منشأة كبيرة (أكثر من 250 موظفًا)', unspecified: '[حجم المنشأة غير محدد]',
};
export const APPROVAL_LABELS: Record<string, string> = {
  manager: 'المدير المباشر', committee: 'لجنة حوكمة الذكاء الاصطناعي',
  security: 'مسؤول الأمن السيبراني', unspecified: '[جهة الاعتماد غير محددة]',
};
export const REVIEW_CYCLE_LABELS: Record<string, string> = {
  quarterly: 'كل ثلاثة أشهر', semiannual: 'كل ستة أشهر', annual: 'سنويًا',
  'on-change': 'عند تغيير أداة أو غرض أو بعد حادث', unspecified: '[دورية المراجعة غير محددة]',
};
export const SHARING_LABELS: Record<string, string> = {
  'no-external': 'لا تُشارك البيانات خارج الأدوات المعتمدة مطلقًا.',
  'approved-tools': 'تُشارك البيانات الداخلية فقط في الأدوات المعتمدة وبعد تصنيفها.',
  anonymized: 'لا تُشارك إلا بيانات مجهولة الهوية بعد مراجعة مالك البيانات.',
  unspecified: '[سياسة مشاركة البيانات غير محددة]',
};
export const ALLOWANCE_LABELS: Record<string, string> = {
  conservative: 'الاستخدام مقيد بالأغراض المكتوبة صريحًا ويحتاج اعتمادًا فرديًا لأي غرض جديد.',
  balanced: 'الاستخدام المسموح يغطي الأغراض التشغيلية المعتادة، وما عداها يحتاج اعتمادًا.',
  permissive: 'يسمح بالاستخدام الواسع ضمن ضوابط البيانات والمراجعة المحددة في هذه السياسة.',
};
export const TOOL_CHOICES = [
  'أدوات محادثة عامة (ChatGPT، Gemini، Claude)',
  'أدوات ملخصات وكتابة مؤسسية',
  'أدوات تحليل بيانات وتقارير',
  'أدوات برمجة مساعدة (Copilot ونحوه)',
  'أدوات خدمة عملاء ومحادثات آلية',
  'أدوات داخلية مبنية على واجهات نماذج',
];
export const DATA_CHOICES = [
  'بيانات عامة منشورة',
  'بيانات داخلية غير حساسة',
  'بيانات عملاء',
  'بيانات موظفين',
  'بيانات مالية',
  'بيانات صحية أو فئات حساسة',
];

export interface PolicySection { id: string; title: string; paragraphs: string[]; bullets?: string[] }

const placeholder = (value: string, fallback: string) => value.trim() || fallback;

export function generatePolicy(input: PolicyInputs): { title: string; meta: { label: string; value: string }[]; sections: PolicySection[]; checklist: string[] } {
  const org = placeholder(input.organization, '[اسم المنشأة]');
  const sector = placeholder(input.sector, '[القطاع]');
  const owner = placeholder(input.reviewOwner, '[مسؤول مراجعة السياسة]');
  const approval = APPROVAL_LABELS[input.approval] ?? APPROVAL_LABELS.unspecified;
  const cycle = REVIEW_CYCLE_LABELS[input.reviewCycle] ?? REVIEW_CYCLE_LABELS.unspecified;
  const size = SIZE_LABELS[input.size] ?? SIZE_LABELS.unspecified;
  const tools = input.tools.length ? input.tools.join('، ') : '[الأدوات المعتمدة وإصداراتها]';
  const dataTypes = input.dataTypes.length ? input.dataTypes.join('، ') : '[فئات البيانات المسموح بها]';
  const allowance = ALLOWANCE_LABELS[input.allowance] ?? ALLOWANCE_LABELS.balanced;
  const sharing = SHARING_LABELS[input.sharing] ?? SHARING_LABELS.unspecified;
  const effective = placeholder(input.effectiveDate, '[تاريخ النفاذ]');
  const policyId = placeholder(input.policyId, 'POL-AI-001');

  const sections: PolicySection[] = [
    {
      id: 'purpose', title: '1. الهدف', paragraphs: [
        `تحدد هذه السياسة قواعد استخدام الذكاء الاصطناعي في ${org} (${sector})، وتضع حدودًا واضحة بين الاستخدام المسموح والمشروط والمحظور، وتحدد المسؤوليات ومسار الاعتماد والإبلاغ، بما يحمي البيانات والمستفيدين ويحفظ مساءلة القرار.`,
        `هذه السياسة مسودة تنظيمية أولية تحتاج تخصيصًا واعتمادًا داخليًا، ولا تُعد وثيقة قانونية معتمدة ولا استشارة قانونية.`,
      ],
    },
    {
      id: 'scope', title: '2. نطاق التطبيق', paragraphs: [
        `تسري على جميع الموظفين والمتعاقدين والمتطوعين في ${org}، وعلى كل أداة ذكاء اصطناعي تُستخدم لأغراض العمل بمختلف أشكالها: الأدوات العامة، والأدوات المدمجة في الأنظمة، والأدوات الداخلية المبنية على واجهات نماذج.`,
        `تشمل المدخلات والمخرجات والتكاملات وحسابات الأطراف الثالثة التي تعالج بيانات المنشأة.`,
      ],
    },
    {
      id: 'definitions', title: '3. التعريفات', paragraphs: ['لأغراض هذه السياسة:'], bullets: [
        'الذكاء الاصطناعي: أي نظام يولّد محتوى أو يصنف أو يتنبأ أو يتخذ إجراءً آليًا أو يساعد فيه.',
        'الأداة المعتمدة: أداة صدر بها اعتماد موثق وفق مسار الاعتماد في البند 4.',
        'المخرَج المؤثر: مخرج يُستخدم في قرار يمس شخصًا أو حقًا أو مصلحة أو يظهر خارجيًا باسم المنشأة.',
        'البيانات الحساسة: البيانات الشخصية والفئات الحساسة والأسرار التجارية وكلمات المرور والبيانات الصحية والمالية.',
        'الدليل: سجل مكتوب أو إلكتروني يثبت النشاط أو الاختبار أو القرار.',
      ],
    },
    {
      id: 'roles', title: '4. الأدوار والمسؤوليات', paragraphs: [`تعتمد المنشأة (${size}) المسؤوليات التالية، ويمكن تخصيصها وفق الهيكل التنظيمي:`], bullets: [
        `مالك السياسة: ${owner}، ويحدّث السياسة ويراجع تطبيقها.`,
        `سلطة الاعتماد: ${approval}، وتعتمد الأدوات الجديدة والاستثناءات.`,
        'الأمن السيبراني: يراجع مخاطر الأدوات والصلاحيات والمدخلات والمخرجات ويستقبل الحوادث.',
        'مسؤول حماية البيانات: يراجع أساس المعالجة وشروط الموردين وطلبات أصحاب البيانات.',
        'الإدارة القانونية: تراجع الالتزامات والعقود والملكية الفكرية.',
        'المدير المباشر: يضمن أن استخدام فريقه يقع ضمن الأغراض المعتمدة.',
        'الموظف: يطبّق السياسة ويبلّغ عن الحوادث ويطلب اعتماد الأدوات الجديدة.',
      ],
    },
    {
      id: 'allowed', title: '5. الاستخدامات المسموحة', paragraphs: [allowance, `يُسمح باستخدام ${tools} في الأغراض الآتية:`], bullets: [
        'تلخيص وصياغة مسودات من معلومات عامة أو داخلية مصرح بها بعد التحقق من الحق في استخدامها.',
        'تحليل بيانات مجمعة أو مجهولة الهوية دون أسماء أو معرفات للأفراد.',
        'اقتراح أفكار ومراجعة جودة لا يترتب عليها قرار مؤثر مباشر على شخص.',
        'المساعدة في البرمجة والاختبار للمطورين وفق ضوابط لا تُدخل بيانات إنتاج حساسة.',
      ],
    },
    {
      id: 'prohibited', title: '6. الاستخدامات المحظورة', paragraphs: ['يحظر على أي موظف:'], bullets: [
        'إدخال كلمات المرور أو المفاتيح أو الأسرار أو رموز الوصول في أي أداة.',
        'إدخال بيانات شخصية أو صحية أو مالية أو فئات حساسة في أداة غير معتمدة.',
        'تجاوز صلاحيات الوصول أو استخدام حساب شخصي لبيانات المنشأة.',
        'اعتماد مخرج مؤثر على شخص دون مراجعة بشرية مختصة وموثقة.',
        'تقديم مخرَج الأداة للجمهور بوصفه قرارًا مؤسسيًا دون تحقق من الدقة والمصادر.',
        'استخدام الأداة في انتحال شخصية أو تعمية أو تحيز ضد فئة.',
      ],
    },
    {
      id: 'data', title: '7. حماية البيانات', paragraphs: [`البيانات المسموح بإدخالها: ${dataTypes}.`, sharing], bullets: [
        'تُصنَّف البيانات قبل الإدخال (عام، داخلي، سري، شخصي، حساس).',
        'تُطبَّق قاعدة الحد الأدنى للبيانات وتنقيح المعرّفات قبل الإرسال.',
        'تُستخدم الحسابات المؤسسية لا الشخصية، وتُضبط الصلاحيات بأقل صلاحية.',
        'يُمنع تدريب النماذج على بيانات المنشأة إلا بقرار موثق.',
      ],
    },
    {
      id: 'personal', title: '8. البيانات الشخصية والحساسة', paragraphs: [
        'يُحدد الغرض والأساس النظامي قبل أي معالجة لبيانات شخصية عبر أداة ذكاء اصطناعي، وتُسجَّل الأنشطة في سجل المعالجة.',
        'تُراجع الحالات التي تشمل فئات حساسة أو أثرًا مرتفعًا بتقييم أثر على الخصوصية، وتُطلب الموافقة عند الحاجة.',
      ],
    },
    {
      id: 'external', title: '9. استخدام الأدوات الخارجية', paragraphs: ['لا تُستخدم أداة خارجية جديدة إلا بعد:'], bullets: [
        'طلب اعتماد يتضمن الغرض والبيانات والذين يتأثرون.',
        'مراجعة شروط الاحتفاظ واستخدام البيانات للتدريب وموقع المعالجة.',
        'قرار اعتماد موثق من السلطة المحددة.',
        'تسجيل الأداة في سجل الأدوات المعتمدة.',
      ],
    },
    {
      id: 'human', title: '10. المراجعة البشرية', paragraphs: [
        'تكون المراجعة البشرية إلزامية لكل مخرج مؤثر، ويكون للمراجع سلطة الرفض أو التصحيح أو التوقف، ولا يُعد رد الأداة قرارًا مؤسسيًا.',
        'يُوثَّق اسم المراجع وتاريخ المراجعة وقراره في السجل المخصص.',
      ],
    },
    {
      id: 'accuracy', title: '11. التحقق من دقة المخرجات', paragraphs: [
        'يتحقق الموظف من الحقائق والأرقام والأسماء والمصادر قبل الاعتماد، ويراجع المخرجات الطويلة أو الحساسة بعين فاحصة.',
        'لا يُنقل المخرج إلى مستند رسمي دون مراجعة بشرية وتوثيق للمصدر عند الحاجة.',
      ],
    },
    {
      id: 'ip', title: '12. الملكية الفكرية', paragraphs: [
        'لا يُستخدم المخرج إن كان مشابهًا لعمل محمي دون إذن أو مرخصًا دون التزام بالترخيص، ويُتحقق من التراخيص قبل الاستخدام التجاري.',
        'تبقى حقوق المنشأة في محتواها الأصلي وأدلتها وبياناتها.',
      ],
    },
    {
      id: 'incidents', title: '13. الإبلاغ عن الحوادث', paragraphs: ['يوقف الموظف المشاركة ويبلّغ فورًا عبر القناة المعتمدة عند الاشتباه بأي من الحالات الآتية:'], bullets: [
        'تسرب بيانات أو ظهور بيانات في مخرج غير متوقع.',
        'مخرج ضار أو مسيء أو متحيز أو مخالف للسياسة.',
        'اشتباه اختراق حساب أو أداة.',
        'نشر محتوى مؤسسي غير دقيق أو غير معتمد.',
      ],
    },
    {
      id: 'exceptions', title: '14. إدارة الاستثناءات', paragraphs: [
        'الاستثناء محدد الغرض والمدة والمالك والضوابط، ويُعتمد كتابةً من السلطة المخولة، ولا يتجاوز النظام المنطبق.',
        'يُسجَّل كل استثناء في سجل الاستثناءات مع تاريخ انتهائه ومراجعته.',
      ],
    },
    {
      id: 'training', title: '15. التدريب والتوعية', paragraphs: [
        'يلتزم الموظف بإكمال التوعية عند الالتحاق وبشكل دوري، ويوقّع إقرار الاطلاع على هذه السياسة.',
        'يُدرب المراجعون على حدود النموذج وأنماط الفشل قبل تفويضهم.',
      ],
    },
    {
      id: 'review', title: '16. المراجعة الدورية', paragraphs: [
        `تُراجع هذه السياسة ${cycle}، أو عند تغيير أداة أو غرض أو بعد حادث.`,
        'يُسجَّل الإصدار والتغيير واعتماد كل مراجعة.',
      ],
    },
    {
      id: 'versions', title: '17. سجل الإصدارات', paragraphs: ['يُحفظ سجل الإصدارات في الجدول الآتي:'], bullets: [
        `الإصدار: [الإصدار] | التاريخ: ${effective} | التغيير: [وصف التغيير] | المعتمد: ${approval}`,
      ],
    },
    {
      id: 'signoff', title: '18. جدول الاعتماد والتوقيع', paragraphs: ['يعتمد الجدول الآتي عند اعتماد السياسة:'], bullets: [
        'مالك السياسة: ______________ التاريخ: ______ التوقيع: ______',
        `سلطة الاعتماد (${approval}): ______________ التاريخ: ______ التوقيع: ______`,
        'الموارد البشرية: ______________ التاريخ: ______ التوقيع: ______',
        'الأمن السيبراني: ______________ التاريخ: ______ التوقيع: ______',
        'حماية البيانات: ______________ التاريخ: ______ التوقيع: ______',
      ],
    },
  ];

  const checklist = [
    'استبدل جميع الحقول بين الأقواس قبل الاعتماد.',
    'عيّن مالك السياسة وسلطة الاعتماد كتابةً.',
    'راجع البنود المحظورة مع الأمن وحماية البيانات.',
    'اعتمد قائمة الأدوات المعتمدة وسجلها.',
    'أعلن السياسة للموظفين وخذ إقرار الاطلاع.',
    'حدد موعد المراجعة التالي ووثّقه.',
  ];

  return {
    title: `سياسة استخدام الذكاء الاصطناعي — ${org}`,
    meta: [
      { label: 'معرف السياسة', value: policyId },
      { label: 'المنشأة', value: org },
      { label: 'القطاع', value: sector },
      { label: 'الإصدار', value: 'مسودة 1.0' },
      { label: 'تاريخ النفاذ', value: effective },
      { label: 'مالك السياسة', value: owner },
      { label: 'سلطة الاعتماد', value: approval },
      { label: 'دورية المراجعة', value: cycle },
    ],
    sections, checklist,
  };
}

export function policyAsPlainText(policy: ReturnType<typeof generatePolicy>): string {
  const lines: string[] = [policy.title, ''];
  for (const item of policy.meta) lines.push(`${item.label}: ${item.value}`);
  lines.push('');
  for (const section of policy.sections) {
    lines.push(section.title);
    for (const paragraph of section.paragraphs) lines.push(paragraph);
    if (section.bullets) for (const bullet of section.bullets) lines.push(`- ${bullet}`);
    lines.push('');
  }
  lines.push('حدود الاستخدام: هذه مسودة تنظيمية أولية تحتاج تخصيصًا ومراجعة من المختصين قبل الاعتماد؛ ليست استشارة قانونية ولا وثيقة معتمدة.');
  return lines.join('\n');
}
