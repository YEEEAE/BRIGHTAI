// Saudi AI regulatory tracker — source-backed reference data.
//
// Every entry links to its official publisher. Classification distinguishes
// binding law/regulation from guidance, voluntary standards and international
// frameworks. Where a date or binding status could not be verified this is
// stated as UNVERIFIED rather than invented.

export type BindingStatus = 'LAW' | 'REGULATION' | 'MANDATORY_CONTROL' | 'OFFICIAL_GUIDANCE' | 'VOLUNTARY_STANDARD' | 'INTERNATIONAL_FRAMEWORK' | 'SECTOR_SPECIFIC' | 'UNVERIFIED';

export interface RegulatoryRef {
  id: string;
  official_title: string;
  issuing_authority: string;
  source_url: string;
  document_type: string;
  jurisdiction: 'SA' | 'INTERNATIONAL';
  publication_date: string;
  effective_date: string;
  last_verified_at: string;
  applicability: string;
  binding_status: BindingStatus;
  binding_ar: string;
  summary: string;
  affected_entities: string;
  version: string;
  change_history: { date: string; note: string }[];
}

export const REGULATORY_REFS: RegulatoryRef[] = [
  {
    id: 'PDPL', official_title: 'نظام حماية البيانات الشخصية (PDPL)',
    issuing_authority: 'مجلس الوزراء — سدايا الجهة المختصة',
    source_url: 'https://sdaia.gov.sa/ar/SDAIA/about/Documents/Personal%20Data%20English%20V2-23April2023-%20Reviewed-.pdf',
    document_type: 'نظام', jurisdiction: 'SA',
    publication_date: '2021-09-17 (المرسوم الملكي م/19)', effective_date: '2023-09-14 (بعد فترة الإمهال)',
    last_verified_at: '2026-12-28',
    applicability: 'معالجة البيانات الشخصية في المملكة، ويشمل معالجتها عبر أنظمة الذكاء الاصطناعي.',
    binding_status: 'LAW', binding_ar: 'نظام ملزم',
    summary: 'يحدد أسس المعالجة وحقوق أصحاب البيانات والتزامات المتحكم والمعالج ونقل البيانات. استخدام البيانات الشخصية في أدوات الذكاء الاصطناعي معالجة تخضع له.',
    affected_entities: 'كل منشأة تعالج بيانات شخصية، بما فيها أدوات AI التي تدخل بيانات أفراد.',
    version: 'مع اللائحة التنفيذية المعدلة', change_history: [
      { date: '2021-09-17', note: 'صدور النظام بالمرسوم الملكي م/19.' },
      { date: '2023-04-27', note: 'صدور اللائحة التنفيذية المعدلة.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
  {
    id: 'SDAIA-GENAI', official_title: 'إرشادات الذكاء الاصطناعي التوليدي',
    issuing_authority: 'الهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا)',
    source_url: 'https://sdaia.gov.sa/ar/SDAIA/about/Documents/Generative%20AI%20Guidlines%20-%20Arabic.pdf',
    document_type: 'وثيقة إرشادية', jurisdiction: 'SA',
    publication_date: '2024-01 (الإصدار الأول)', effective_date: 'غير منطبق — إرشادي',
    last_verified_at: '2026-12-28',
    applicability: 'إرشادات استخدام الذكاء الاصطناعي التوليدي في الجهات الحكومية، ومرجع مفيد للقطاع الخاص.',
    binding_status: 'OFFICIAL_GUIDANCE', binding_ar: 'إرشاد رسمي غير ملزم بذاته',
    summary: 'يقدم مبادئ وضوابط لاستخدام آمن ومسؤول للذكاء التوليدي. يجب عدم الخلط بينه وبين نظام ملزم.',
    affected_entities: 'الجهات الحكومية أساسًا؛ القطاع الخاص استرشادًا.',
    version: 'الإصدار الأول', change_history: [
      { date: '2024-01', note: 'إصدار الوثيقة.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
  {
    id: 'SDAIA-ETHICS', official_title: 'مبادئ أخلاقيات الذكاء الاصطناعي',
    issuing_authority: 'الهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا)',
    source_url: 'https://sdaia.gov.sa/ar/SDAIA/about/Documents/ai-principles.pdf',
    document_type: 'وثيقة مبادئ وإرشاد', jurisdiction: 'SA',
    publication_date: '2023-09', effective_date: 'غير منطبق — إرشادي',
    last_verified_at: '2026-12-28',
    applicability: 'مبادئ عامة للذكاء الاصطناعي المسؤول في المملكة.',
    binding_status: 'OFFICIAL_GUIDANCE', binding_ar: 'إرشاد رسمي غير ملزم بذاته',
    summary: 'سبع مبادئ: العدالة، الخصوصية والأمن، المساءلة، الشفافية، الإنصاف، التفاعل البشري، المسؤولية الاجتماعية والبيئية.',
    affected_entities: 'مطورو ومشغلو أنظمة الذكاء الاصطناعي في المملكة.',
    version: 'الإصدار الأول', change_history: [
      { date: '2023-09', note: 'إصدار المبادئ.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
  {
    id: 'NCA-ECC', official_title: 'الضوابط الأساسية للأمن السيبراني (ECC)',
    issuing_authority: 'الهيئة الوطنية للأمن السيبراني (NCA)',
    source_url: 'https://nca.gov.sa/ar/legislation/Pages/essential-cybersecurity-controls.aspx',
    document_type: 'ضوابط إلزامية', jurisdiction: 'SA',
    publication_date: '2018 (ECC-1:2018)', effective_date: '2018',
    last_verified_at: '2026-12-28',
    applicability: 'تنطبق على الجهات المشمولة بنطاق الضوابط (الجهات الحكومية والبنى التحتية الحساسة)؛ ليست موجهة لكل منشأة.',
    binding_status: 'MANDATORY_CONTROL', binding_ar: 'ضوابط ملزمة على الجهات المشمولة',
    summary: 'ضوابط أساسية لحماية الأنظمة والبيانات. يرتبط استخدام الذكاء الاصطناعي بها عبر حماية الأصول والبيانات والوصول.',
    affected_entities: 'الجهات المشمولة بنطاق ECC، لا كل المنشآت تلقائيًا.',
    version: 'ECC-1:2018', change_history: [
      { date: '2018', note: 'إصدار الضوابط.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
  {
    id: 'NDMO-DGS', official_title: 'ضوابط ومعايير إدارة البيانات الوطنية',
    issuing_authority: 'مكتب إدارة البيانات الوطنية (NDMO)',
    source_url: 'https://ndmo.gov.sa/',
    document_type: 'ضوابط ومعايير', jurisdiction: 'SA',
    publication_date: '2020 وما بعده', effective_date: 'حسب الجهة المشمولة',
    last_verified_at: '2026-12-28',
    applicability: 'حوكمة البيانات في الجهات الحكومية والمشمولة؛ ترتبط بجودة البيانات وتصنيفها.',
    binding_status: 'MANDATORY_CONTROL', binding_ar: 'ضوابط على الجهات المشمولة',
    summary: 'تحدد ضوابط إدارة البيانات وجودتها وتصنيفها ومشاركتها وحمايتها. يرتبط الذكاء الاصطناعي بها من بوابة حوكمة البيانات.',
    affected_entities: 'الجهات الحكومية والمشمولة بالتنظيمات الوطنية للبيانات.',
    version: 'متعدد الإصدارات', change_history: [
      { date: '2020', note: 'إطلاق إطار حوكمة البيانات الوطني.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
  {
    id: 'ISO-42001', official_title: 'ISO/IEC 42001 — نظام إدارة الذكاء الاصطناعي (AIMS)',
    issuing_authority: 'المنظمة الدولية للتقييس (ISO/IEC)',
    source_url: 'https://www.iso.org/standard/42001',
    document_type: 'معيار دولي', jurisdiction: 'INTERNATIONAL',
    publication_date: '2023-12', effective_date: 'غير منطبق — معيار طوعي',
    last_verified_at: '2026-12-28',
    applicability: 'إطار نظام إدارة للذكاء الاصطناعي قابل للشهادة طوعًا؛ ليس نظامًا سعوديًا ولا إلزامًا على المنشآت.',
    binding_status: 'VOLUNTARY_STANDARD', binding_ar: 'معيار طوعي دولي',
    summary: 'يحدد متطلبات نظام إدارة للذكاء الاصطناعي يشمل السياسات والأدوار وتقييم الأثر وإدارة المخاطر ودورة التحسين.',
    affected_entities: 'المنشآت التي تختار اعتماد نظام إدارة AI وطلب شهادة.',
    version: 'ISO/IEC 42001:2023', change_history: [
      { date: '2023-12', note: 'إصدار المعيار.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
  {
    id: 'NIST-AI-RMF', official_title: 'NIST AI Risk Management Framework (AI RMF 1.0)',
    issuing_authority: 'المعهد الوطني الأمريكي للمعايير والتقنية (NIST)',
    source_url: 'https://www.nist.gov/itl/ai-risk-management-framework',
    document_type: 'إطار عمل', jurisdiction: 'INTERNATIONAL',
    publication_date: '2023-01-26', effective_date: 'غير منطبق — إطار طوعي',
    last_verified_at: '2026-12-28',
    applicability: 'إطار طوعي لإدارة مخاطر الذكاء الاصطناعي بوظائف GOVERN وMAP وMEASURE وMANAGE.',
    binding_status: 'INTERNATIONAL_FRAMEWORK', binding_ar: 'إطار دولي طوعي',
    summary: 'يساعد المنشآت على تنظيم إدارة المخاطر والموثوقية والشفافية، ويُستخدم استرشادًا لا إلزامًا في السعودية.',
    affected_entities: 'منشآت تختار تبني الإطار في إدارة مخاطر AI.',
    version: 'AI RMF 1.0', change_history: [
      { date: '2023-01-26', note: 'إصدار الإطار 1.0.' },
      { date: '2026-12-28', note: 'مراجعة إدراج المرجع في المرصد.' },
    ],
  },
];

export const AUTHORITIES = [...new Set(REGULATORY_REFS.map(r => r.issuing_authority))];
export const BINDING_LABELS: Record<BindingStatus, string> = {
  LAW: 'نظام ملزم', REGULATION: 'تنظيم ملزم', MANDATORY_CONTROL: 'ضابط إلزامي',
  OFFICIAL_GUIDANCE: 'إرشاد رسمي', VOLUNTARY_STANDARD: 'معيار طوعي',
  INTERNATIONAL_FRAMEWORK: 'إطار دولي', SECTOR_SPECIFIC: 'قطاعي', UNVERIFIED: 'غير متحقق منه',
};
