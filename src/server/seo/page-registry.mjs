// Central public-page registry.
//
// This file is the single source of SEO decisions for the public site:
// which routes may be indexed and listed in the sitemap, which search intent
// they own, and which primary/secondary keywords belong to them.
//
// Rules enforced by tests/seo-page-registry.test.mjs:
//   - A route is indexable only when it has an entry here with index && sitemap.
//   - Every indexable built page must have an entry (a new page cannot ship
//     discoverable without declaring metadata and intent).
//   - No two indexable entries may claim the same primary keyword.
//   - Every entry's primary keyword must actually appear in its rendered
//     title, description, H1 or opening copy.
//
// `isPublicIndexPath()` derives from this registry, so an unregistered path is
// never indexable and never enters the sitemap. That is deliberate: the policy
// fails closed instead of guessing.
//
// Paths below are canonical routes with a trailing slash (the site contract).
// `intent` is one search intent per page: informational | commercial |
// transactional | navigational. `goal` is the single business action the page
// is expected to produce; `null` means the page is supporting evidence.

import { labGuides, labGuidePath, labGuideRoot } from '../../data/lab-guides.mjs';

export const publicSite = 'https://brightai.live';

/** Cluster ids mirror the topical map: one owner per cluster head. */
export const clusters = {
  brand: 'الكيان والهوية',
  governance: 'حوكمة الذكاء الاصطناعي',
  security: 'أمن وسلامة الذكاء الاصطناعي',
  risk: 'إدارة المخاطر',
  oversight: 'الرقابة البشرية',
  audit: 'التدقيق والمساءلة',
  privacy: 'الخصوصية والبيانات',
  standards: 'المعايير والأنظمة',
  sector: 'القطاعات',
  product: 'المنتجات',
  commercial: 'النية التجارية',
  editorial: 'الأصول والورش',
  legal: 'البيانات القانونية',
};

const p = (path, type, cluster, intent, primary, keywords, goal) =>
  ({ path, type, cluster, intent, primary, keywords: [...new Set([primary, ...keywords])], goal, index: true, sitemap: true });

export const publicPages = [
  // --- brand, identity and trust -------------------------------------------
  p('/', 'home', 'brand', 'navigational', 'حوكمة وأمان الذكاء الاصطناعي للمنشآت السعودية',
    ['حوكمة وأمان الذكاء الاصطناعي', 'BRIGHTAI', 'bright ai', 'brightai official website', 'حوكمة الذكاء الاصطناعي في السعودية', 'أمن الذكاء الاصطناعي', 'سلامة الذكاء الاصطناعي', 'حوكمة الذكاء الاصطناعي'], 'product_exploration'),
  p('/about/', 'about', 'brand', 'navigational', 'عن BRIGHTAI',
    ['عن BRIGHTAI', 'حوكمة وأمان الذكاء الاصطناعي', 'مؤسسة'], null),
  p('/authors/', 'editorial', 'brand', 'navigational', 'الناشر والمساهمون',
    ['الناشر والمساهمون', 'فريق التحرير', 'المراجعة التخصصية'], null),
  p('/authors/brightai-team/', 'editorial', 'brand', 'navigational', 'فريق التحرير القديم',
    ['فريق التحرير القديم', 'فريق التحرير', 'نسبة التأليف', 'حدود الأدلة'], null),
  p('/authors/yazeed-alshareef/', 'editorial', 'brand', 'navigational', 'ملف المؤلف الشخصي',
    ['المؤلف', 'التأليف', 'المراجعة'], null),
  p('/trust/', 'trust', 'brand', 'informational', 'الثقة والشفافية في حوكمة الذكاء الاصطناعي',
    ['الثقة', 'الشفافية', 'الأدلة المعلنة', 'حدود التحقق'], 'contact'),
  p('/data-handling/', 'trust', 'privacy', 'informational', 'معالجة بيانات التجربة',
    ['معالجة بيانات التجربة', 'الاحتفاظ', 'المعالجون الفرعيون'], null),

  // --- governance hub and knowledge ----------------------------------------
  p('/docs/', 'docs-hub', 'governance', 'informational', 'أدلة حوكمة الذكاء الاصطناعي في السعودية',
    ['أدلة حوكمة الذكاء الاصطناعي', 'حوكمة الذكاء الاصطناعي', 'دليل عملي'], 'guide_read'),
  p('/docs/topics/ai-governance/', 'topic', 'governance', 'informational', 'حوكمة الذكاء الاصطناعي',
    ['الرقابة البشرية', 'نموذج نضج حوكمة الذكاء الاصطناعي', 'الامتثال التنظيمي للذكاء الاصطناعي', 'حوكمة الذكاء الاصطناعي الوكالي', 'وتحويل الذكاء الاصطناعي إلى مشكلة حوكمة', 'حوكمة الذكاء الاصطناعي والتعلم الآلي', 'قائمة مراجعة حكم وأمن ذكاء اصطناعي LLM', 'مسؤوليات المراجعة'], 'guide_read'),
  p('/docs/topics/ai-risk/', 'topic', 'risk', 'informational', 'مسار تقييم مخاطر الذكاء الاصطناعي',
    ['مسار تقييم مخاطر الذكاء الاصطناعي', 'تقييم المخاطر', 'مخاطر المورد'], 'guide_read'),
  p('/docs/topics/ai-data-security/', 'topic', 'security', 'informational', 'أمان الذكاء الاصطناعي وحماية بيانات المنشأة',
    ['أمان الذكاء الاصطناعي', 'تصنيف البيانات', 'حقن التعليمات'], 'guide_read'),
  p('/knowledge/ai-governance-saudi/', 'article', 'governance', 'informational', 'تنفيذ حوكمة الذكاء الاصطناعي',
    ['حوكمة الذكاء الاصطناعي في السعودية', 'دليل التنفيذ', 'الجهات والشركات', 'حوكمة الذكاء الاصطناعي في تجارب المؤسسات'], 'guide_read'),
  p('/knowledge/choose-ai-governance-platform/', 'article', 'commercial', 'commercial', 'كيف تختار منصة حوكمة ذكاء اصطناعي',
    ['منصة حوكمة ذكاء اصطناعي', 'مقارنة منصات حوكمة AI', 'نطاق التكامل', 'إنفاذ السياسات'], 'contact'),
  p('/knowledge/ai-audit-trail/', 'article', 'audit', 'informational', 'سجل تدقيق الذكاء الاصطناعي ما الذي تحفظه كدليل',
    ['سجل تدقيق الذكاء الاصطناعي', 'تقليل البيانات', 'ضبط الوصول', 'سلامة السجل'], 'guide_read'),
  p('/knowledge/ai-impact-assessment/', 'article', 'risk', 'informational', 'تقييم أثر الذكاء الاصطناعي',
    ['تقييم أثر الذكاء الاصطناعي', 'الأشخاص والقرارات', 'بدائل الاستخدام'], 'guide_read'),
  p('/knowledge/ai-risk-assessment/', 'article', 'risk', 'informational', 'تقييم مخاطر الذكاء الاصطناعي',
    ['تقييم مخاطر الذكاء الاصطناعي', 'ورقة عمل المخاطر', 'الضابط والمالك'], 'guide_read'),
  p('/knowledge/ai-inventory-register/', 'article', 'governance', 'informational', 'سجل جرد استخدامات الذكاء الاصطناعي',
    ['سجل جرد استخدامات الذكاء الاصطناعي', 'حصر الاستخدامات', 'المالك والبيانات'], 'template_download'),
  p('/knowledge/ai-use-policy-employees/', 'article', 'governance', 'informational', 'سياسة استخدام الذكاء الاصطناعي للموظفين',
    ['سياسة استخدام الذكاء الاصطناعي', 'الموظفون', 'الاستخدام المسموح'], 'template_download'),
  p('/knowledge/ai-governance-committee-raci/', 'article', 'oversight', 'informational', 'لجنة حوكمة الذكاء الاصطناعي ومصفوفة RACI',
    ['لجنة حوكمة الذكاء الاصطناعي', 'مصفوفة RACI', 'المسؤوليات'], 'template_download'),
  p('/knowledge/ai-employee-training/', 'article', 'governance', 'informational', 'تدريب الموظفين على الذكاء الاصطناعي',
    ['تدريب الموظفين على الذكاء الاصطناعي', 'السياسة إلى السلوك', 'التصعيد والإبلاغ'], 'guide_read'),
  p('/knowledge/ai-hallucinations-controls/', 'article', 'security', 'informational', 'هلوسة الذكاء الاصطناعي',
    ['هلوسة الذكاء الاصطناعي', 'التحقق من الإجابات', 'المراجعة البشرية'], 'guide_read'),
  p('/knowledge/ai-bias-fairness/', 'article', 'oversight', 'informational', 'العدالة والتحيز في أنظمة الذكاء الاصطناعي',
    ['التحيز في الذكاء الاصطناعي', 'الإنصاف', 'أخطاء القرار'], 'guide_read'),
  p('/knowledge/ai-cybersecurity-nca/', 'article', 'standards', 'informational', 'حوكمة الذكاء الاصطناعي وضوابط NCA ECC',
    ['ضوابط NCA ECC', 'الأمن السيبراني', 'المواءمة والأدلة'], 'guide_read'),
  p('/knowledge/ai-contract-clauses/', 'article', 'commercial', 'commercial', 'بنود عقود الذكاء الاصطناعي',
    ['بنود عقود الذكاء الاصطناعي', 'قائمة مراجعة العقد', 'المعالجون الفرعيون'], 'contact'),
  p('/knowledge/ai-vendor-assessment/', 'article', 'commercial', 'commercial', 'تقييم موردي الذكاء الاصطناعي',
    ['تقييم موردي الذكاء الاصطناعي', 'أسئلة المورد', 'المناطق والمعالجون'], 'contact'),
  p('/knowledge/ai-data-residency-saudi/', 'article', 'privacy', 'informational', 'إقامة بيانات الذكاء الاصطناعي في السعودية',
    ['إقامة بيانات الذكاء الاصطناعي', 'منطقة المعالجة', 'نقل البيانات'], 'guide_read'),
  p('/knowledge/data-breach-72-hours-ai/', 'article', 'privacy', 'informational', 'تسرب بيانات عبر AI',
    ['تسرب البيانات', 'مهلة 72 ساعة', 'الإشعار النظامي'], 'guide_read'),
  p('/knowledge/data-classification-for-ai/', 'article', 'privacy', 'informational', 'تصنيف البيانات قبل استخدامها في الذكاء الاصطناعي',
    ['تصنيف البيانات', 'البيانات الشخصية', 'القناة والصلاحيات'], 'guide_read'),
  p('/knowledge/data-governance-vs-ai-governance/', 'article', 'governance', 'informational', 'حوكمة البيانات وحوكمة الذكاء الاصطناعي',
    ['حوكمة البيانات', 'حوكمة الذكاء الاصطناعي', 'الفرق والتكامل'], 'guide_read'),
  p('/knowledge/deepfake-policy-organizations/', 'article', 'security', 'informational', 'سياسة التزييف العميق للمنشآت',
    ['التزييف العميق', 'الصوت والصورة المولدة', 'التحقق من الطلبات'], 'guide_read'),
  p('/knowledge/pdpl-and-ai/', 'article', 'standards', 'informational', 'نظام حماية البيانات الشخصية PDPL والذكاء الاصطناعي',
    ['PDPL', 'حماية البيانات الشخصية', 'المتحكم والمعالج'], 'guide_read'),
  p('/knowledge/iso-42001-saudi/', 'article', 'standards', 'informational', 'ISO/IEC 42001 للمنشآت السعودية',
    ['ISO 42001', 'نظام إدارة الذكاء الاصطناعي', 'AIMS'], 'guide_read'),
  p('/knowledge/nist-ai-rmf-saudi/', 'article', 'standards', 'informational', 'NIST AI RMF لإدارة مخاطر الذكاء الاصطناعي',
    ['NIST AI RMF', 'إطار إدارة مخاطر الذكاء الاصطناعي', 'وظائف GOVERN وMAP وMEASURE وMANAGE', 'الفرق بين NIST AI RMF وISO 42001'], 'guide_read'),
  p('/knowledge/saudi-ai-ethics-principles/', 'article', 'standards', 'informational', 'مبادئ أخلاقيات الذكاء الاصطناعي في السعودية',
    ['أخلاقيات الذكاء الاصطناعي', 'سدايا', 'المبادئ السبعة'], 'guide_read'),
  p('/knowledge/sdaia-ai-ethics-self-assessment/', 'article', 'standards', 'informational', 'التقييم الذاتي لأخلاقيات الذكاء الاصطناعي من سدايا',
    ['التقييم الذاتي لأخلاقيات الذكاء الاصطناعي', 'سدايا', 'معالجة الفجوات'], 'guide_read'),
  p('/knowledge/sdaia-generative-ai-guidelines/', 'article', 'standards', 'informational', 'مبادئ الذكاء الاصطناعي التوليدي من سدايا',
    ['الذكاء الاصطناعي التوليدي', 'سدايا', 'نسخة الجهات الحكومية'], 'guide_read'),
  p('/knowledge/sdaia-ai-adoption-framework/', 'article', 'standards', 'informational', 'إطار تبني الذكاء الاصطناعي من سدايا',
    ['إطار تبني الذكاء الاصطناعي', 'سدايا', 'مستويات النضج'], 'guide_read'),
  p('/knowledge/saudi-ai-law-binding-vs-guidance/', 'article', 'standards', 'informational', 'قانون الذكاء الاصطناعي في السعودية',
    ['قانون الذكاء الاصطناعي', 'الملزم والإرشادي', 'سدايا'], 'guide_read'),
  p('/knowledge/saudi-ai-regulators-map/', 'article', 'standards', 'informational', 'الجهات والمتطلبات المرتبطة بالذكاء الاصطناعي في السعودية',
    ['الجهات التنظيمية', 'المتطلبات المنطبقة', 'سجل الجهات'], 'guide_read'),
  p('/knowledge/protect-company-data-chatgpt/', 'article', 'privacy', 'informational', 'حماية بيانات المنشأة عند استخدام ChatGPT',
    ['حماية بيانات المنشأة', 'الإدخال الآمن', 'هل البيانات آمنة مع ChatGPT', 'هل البيانات آمنة مع chatgpt', 'بيانات المنشأة'], 'guide_read'),
  p('/knowledge/prompt-injection/', 'article', 'security', 'informational', 'Prompt Injection',
    ['Prompt Injection', 'حقن التعليمات', 'طبقات الحماية'], 'guide_read'),
  p('/knowledge/shadow-ai-detection/', 'article', 'security', 'informational', 'اكتشاف Shadow AI',
    ['Shadow AI', 'الاستخدامات غير المعتمدة', 'حصر الأدوات'], 'guide_read'),
  p('/knowledge/ai-governance-financial-sector/', 'article', 'sector', 'informational', 'حوكمة الذكاء الاصطناعي في القطاع المالي السعودي',
    ['حوكمة الذكاء الاصطناعي في القطاع المالي', 'المخاطر والتوصيات', 'مسؤولية القرار'], 'guide_read'),
  p('/knowledge/ai-governance-healthcare/', 'article', 'sector', 'informational', 'حوكمة الذكاء الاصطناعي في الرعاية الصحية السعودية',
    ['حوكمة الذكاء الاصطناعي في الرعاية الصحية', 'القرار السريري', 'المراجعة المهنية'], 'guide_read'),

  // --- governance pillars --------------------------------------------------
  p('/pillars/privacy/', 'pillar', 'privacy', 'informational', 'الخصوصية وحماية البيانات في حوكمة الذكاء الاصطناعي',
    ['الخصوصية وحماية البيانات', 'الغرض والقناة', 'المستلمون'], 'guide_read'),
  p('/pillars/safety/', 'pillar', 'security', 'informational', 'السلامة والموثوقية في حوكمة الذكاء الاصطناعي',
    ['السلامة والموثوقية', 'حدود النظام', 'التحقق والإيقاف'], 'guide_read'),
  p('/pillars/transparency/', 'pillar', 'audit', 'informational', 'الشفافية والمساءلة في حوكمة الذكاء الاصطناعي',
    ['الشفافية والمساءلة', 'توثيق القرار', 'الملكية'], 'guide_read'),

  // --- products ------------------------------------------------------------
  p('/products/', 'product-index', 'product', 'commercial', 'منصة حوكمة الذكاء الاصطناعي',
    ['منتجات حوكمة الذكاء الاصطناعي', 'AIGAS', 'منتجات حوكمة وأمان الذكاء الاصطناعي', 'منتجات أمان الذكاء الاصطناعي'], 'product_exploration'),
  p('/products/firewall/', 'product', 'product', 'commercial', 'جدار حماية الذكاء الاصطناعي',
    ['حماية الذكاء الاصطناعي', 'أمن الذكاء الاصطناعي', 'فحص الطلبات', 'سياسة الحماية'], 'enterprise_trial'),
  p('/products/risk-engine/', 'product', 'product', 'commercial', 'إدارة مخاطر الذكاء الاصطناعي',
    ['Risk Engine', 'تقييم مخاطر الذكاء الاصطناعي', 'مخاطر الذكاء الاصطناعي'], 'enterprise_trial'),
  p('/products/human-gate/', 'product', 'product', 'commercial', 'الرقابة البشرية',
    ['الإشراف البشري', 'Human Gate', 'الموافقات البشرية على قرارات الذكاء الاصطناعي'], 'enterprise_trial'),
  p('/products/ledger/', 'product', 'product', 'commercial', 'سجل تدقيق الذكاء الاصطناعي',
    ['سجل AI', 'Ledger', 'تدقيق الذكاء الاصطناعي', 'توثيق قرارات الذكاء الاصطناعي'], 'enterprise_trial'),
  p('/products/secure-chat/', 'product', 'product', 'commercial', 'محادثة ذكاء اصطناعي مؤسسية',
    ['Secure Chat', 'محادثات الذكاء الاصطناعي المؤسسية', 'ذكاء اصطناعي مؤسسي'], 'enterprise_trial'),

  // --- sector solutions ----------------------------------------------------
  p('/solutions/', 'sector-index', 'sector', 'commercial', 'حلول حوكمة الذكاء الاصطناعي حسب القطاع',
    ['حوكمة الذكاء الاصطناعي حسب القطاع', 'مسارات القطاعات', 'الجهات الحكومية والمالية', 'الرعاية الصحية والتصنيع'], 'contact'),
  p('/solutions/government/', 'sector', 'sector', 'commercial', 'حوكمة الذكاء الاصطناعي للحكومات',
    ['حوكمة الذكاء الاصطناعي في الجهات الحكومية', 'استشارات حوكمة الذكاء الاصطناعي', 'الأمن السيبراني بالذكاء الاصطناعي للحكومات', 'حلول حوكمة الذكاء الاصطناعي في الجهات الحكومية', 'الخدمة والبيانات', 'الموافقات والتصعيد'], 'contact'),
  p('/solutions/finance/', 'sector', 'sector', 'commercial', 'حوكمة الذكاء الاصطناعي في المصارف',
    ['حوكمة الذكاء الاصطناعي في القطاع المالي', 'حوكمة البيانات في المصارف', 'حوكمة الذكاء الاصطناعي في القطاع المالي السعودي', 'هل التجارة القائمة على موافقة المستخدم ضرورية في مدفوعات الذكاء الاصطناعي؟', 'بيانات العملاء', 'المراجعة البشرية'], 'contact'),
  p('/solutions/healthcare/', 'sector', 'sector', 'commercial', 'حوكمة الذكاء الاصطناعي للرعاية الصحية',
    ['حوكمة الذكاء الاصطناعي في الرعاية الصحية', 'الذكاء الاصطناعي الصحي', 'الذكاء الاصطناعي السريري', 'بيانات المرضى', 'المراجعة المهنية'], 'contact'),
  p('/solutions/enterprise/', 'sector', 'sector', 'commercial', 'حوكمة الذكاء الاصطناعي للشركات',
    ['كيف يمكن للشركات ضمان الالتزام في المعاملات التي تتضمن الذكاء الاصطناعي؟', 'كيف يمكن لتجار التجزئة ضمان الالتزام في المعاملات التي تتضمن الذكاء الاصطناعي؟', 'الالتزام في المعاملات التي تتضمن الذكاء الاصطناعي', 'سياسة استخدام الموظفين', 'الأدوات المعتمدة'], 'contact'),
  p('/solutions/manufacturing/', 'sector', 'sector', 'commercial', 'حوكمة الذكاء الاصطناعي للتصنيع',
    ['حوكمة الذكاء الاصطناعي في التصنيع', 'حوكمة الذكاء الاصطناعي للتصنيع في السعودية', 'بيانات التشغيل', 'مسؤولية القرار البشري', 'المراجعة قبل التشغيل'], 'contact'),

  // --- commercial and editorial -------------------------------------------
  p('/pricing/', 'pricing', 'commercial', 'commercial', 'أسعار حوكمة الذكاء الاصطناعي',
    ['أسعار حوكمة الذكاء الاصطناعي', 'كم تبدأ أسعار منظومة AIGAS المتكاملة؟', 'تكلفة منصة الحوكمة', 'عرض سعر'], 'pricing_inquiry'),
  p('/compliance/', 'compliance', 'standards', 'informational', 'حوكمة ومتطلبات الذكاء الاصطناعي',
    ['متطلبات الذكاء الاصطناعي', 'حوكمة', 'الالتزامات حسب القطاع'], 'contact'),
  p('/services/', 'services', 'editorial', 'commercial', 'استشارات حوكمة الذكاء الاصطناعي',
    ['ورش وخدمات حوكمة الذكاء الاصطناعي', 'ورشة عربية', 'سياسة استخدام الذكاء الاصطناعي', 'تقييم المخاطر'], 'contact'),
  p('/contact/', 'contact', 'commercial', 'transactional', 'تواصل مع BRIGHTAI',
    ['تواصل', 'استفسار', 'طلب عرض سعر'], 'contact'),
  p('/resources/', 'resource-index', 'editorial', 'commercial', 'أصول حوكمة الذكاء الاصطناعي العربية',
    ['أصول حوكمة الذكاء الاصطناعي', 'قوالب عربية', 'أدوات العمل'], 'template_download'),
  p('/resources/ai-use-policy/', 'resource', 'editorial', 'commercial', 'قالب سياسة استخدام الذكاء الاصطناعي',
    ['قالب سياسة استخدام الذكاء الاصطناعي', 'تنزيل القالب القابل للتحرير', 'مسودة تعليمية'], 'template_download'),
  p('/resources/ai-use-policy-generator/', 'resource', 'editorial', 'commercial', 'مولد سياسة استخدام الذكاء الاصطناعي',
    ['نموذج سياسة استخدام الذكاء الاصطناعي', 'سياسة استخدام ChatGPT في العمل', 'تنزيل DOCX'], 'template_download'),
  p('/resources/ai-risk-register/', 'resource', 'editorial', 'commercial', 'سجل مخاطر الذكاء الاصطناعي Excel',
    ['قالب سجل مخاطر الذكاء الاصطناعي', 'نموذج سجل مخاطر الذكاء الاصطناعي', 'XLSX'], 'template_download'),
  p('/resources/ai-governance-readiness/', 'resource', 'editorial', 'commercial', 'تقييم جاهزية حوكمة الذكاء الاصطناعي',
    ['اختبار جاهزية الذكاء الاصطناعي للشركات', 'تقييم جاهزية الذكاء الاصطناعي', 'أداة تفاعلية'], 'template_download'),
  p('/resources/ai-risk-calculator/', 'resource', 'editorial', 'commercial', 'حاسبة مخاطر الذكاء الاصطناعي',
    ['تقييم مخاطر الذكاء الاصطناعي', 'حاسبة تقييم مخاطر الذكاء الاصطناعي', 'مصفوفة المخاطر'], 'template_download'),
  p('/resources/ai-security-checklist/', 'resource', 'editorial', 'commercial', 'قائمة تحقق أمن الذكاء الاصطناعي',
    ['قائمة فحص أمن الذكاء الاصطناعي', 'ضوابط استخدام الذكاء الاصطناعي', 'تقييم أمن أدوات الذكاء الاصطناعي'], 'template_download'),
  p('/resources/saudi-ai-regulatory-tracker/', 'resource', 'standards', 'informational', 'أنظمة الذكاء الاصطناعي في السعودية',
    ['ضوابط استخدام الذكاء الاصطناعي', 'مرصد التنظيمات', 'الإرشادات والمعايير'], 'guide_read'),
  p('/resources/ai-governance-solutions-comparison/', 'resource', 'commercial', 'commercial', 'مقارنة حلول حوكمة الذكاء الاصطناعي',
    ['مقارنة أدوات حوكمة الذكاء الاصطناعي', 'AI Gateway', 'AI Firewall'], 'product_exploration'),
  p('/resources/responsibility-evidence-matrix/', 'resource', 'editorial', 'commercial', 'مصفوفة المسؤوليات والأدلة لحوكمة الذكاء الاصطناعي',
    ['مصفوفة المسؤوليات والأدلة', 'من ينفذ ومن يعتمد', 'الدليل'], 'template_download'),
  p('/resources/secure-chat-evaluation/', 'resource', 'editorial', 'commercial', 'قائمة تقييم المحادثة المؤسسية الآمنة',
    ['قائمة تقييم المحادثة المؤسسية', 'Secure Chat Evaluation Checklist', 'تقييم منصة محادثة ذكاء اصطناعي', 'قائمة تحقق المحادثة المؤسسية'], 'template_download'),
  p('/kernel/', 'lab', 'product', 'commercial', 'حوكمة الذكاء الاصطناعي من السياسة إلى الدليل',
    ['AIGAS Kernel', 'مختبر حوكمة الذكاء الاصطناعي', 'حوكمة الذكاء الاصطناعي', 'من السياسة إلى الدليل'], 'lab_open'),

  p(labGuideRoot, 'lab', 'product', 'transactional', 'مختبر حوكمة الذكاء الاصطناعي',
    ['AIGAS Governance Lab', 'أدلة تجربة حوكمة الذكاء الاصطناعي'], 'lab_open'),
  ...labGuides.map(guide => p(labGuidePath(guide.slug), 'lab', 'product',
    'informational', guide.heading, guide.keywords, 'lab_open')),

  // --- legal ---------------------------------------------------------------
  p('/privacy/', 'legal', 'legal', 'navigational', 'الخصوصية',
    ['الخصوصية', 'Google Analytics', 'ملفات الارتباط'], null),
  p('/terms/', 'legal', 'legal', 'navigational', 'الشروط وحدود الاستخدام',
    ['الشروط', 'حدود الاستخدام', 'العقد'], null),

];

// Surfaces that must never be indexed or listed. Protection is server-side
// (auth gate, portal gate, noindex header) — robots.txt alone never protects a
// private page. `reason` is required so the exclusion is a recorded decision,
// not a silent side effect of a regex.
export const gatedSurfaces = [
  { path: '/app/', reason: 'تطبيق AIGAS الخاص — كل ما تحت /app/ محمي بالمصادقة', protection: 'server auth guard + private no-store + X-Robots-Tag' },
  { path: '/auth/', reason: 'المصادقة وcallbacks — قد تحمل رموزًا', protection: 'noindex layout + route-level no-store' },
  { path: '/app/api/', reason: 'واجهات API داخلية', protection: 'api-boundary' },
  { path: '/api/', reason: 'واجهات API عامة غير قابلة للفهرسة', protection: 'api-boundary' },
  { path: '/demo/', reason: 'أُلغيت المحاكاة القديمة كتجربة مستقلة؛ كل روابطها تُحوَّل 301 إلى /app/lab/*', protection: '301 redirect table' },
  { path: '/demo/workshop-preview/', reason: 'معاينة تطوير أُزيلت نهائيًا دون بديل', protection: '410 Gone + X-Robots-Tag' },
  { path: '/status/', reason: 'حالة تشغيلية متغيرة — لا قيمة بحثية', protection: 'noindex, follow', robots: 'noindex, follow' },
  { path: '/request-access/', reason: 'صفحة إجراء وحالة query متغيرة — القيمة التجارية في /contact/ و/pricing/', protection: 'noindex, follow', robots: 'noindex, follow' },
  { path: '/docs/design-system/', reason: 'مرجع داخلي للتصميم', protection: 'noindex, follow', robots: 'noindex, follow' },
  { path: '/docs/api-contract/', reason: 'مرجع تقني داخلي مولّد', protection: 'noindex, follow', robots: 'noindex, follow' },
  { path: '/404/', reason: 'استجابة خطأ — لا تمثل صفحة بحث', protection: 'HTTP 404 + noindex', robots: 'noindex, follow' },
  { path: '/products/:product/complaint/', reason: 'أُلغيت رحلة الشكوى المحاكاة محلياً؛ كل مساراتها تُحوَّل 301 إلى صفحة المنتج', protection: '301 redirect table' },
  { path: '/healthz/', reason: 'فحص صحة الخدمة — واجهة تشغيلية غير عامة', protection: 'API contract' },
  { path: '/readyz/', reason: 'فحص جاهزية الخدمة — واجهة تشغيلية غير عامة', protection: 'API contract' },
];

/** Normalize a pathname for registry lookup: leading slash, no trailing slash. */
export const normalizePathname = pathname => {
  if (typeof pathname !== 'string' || pathname.charAt(0) !== '/') return null;
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1) || '/';
  return pathname;
};

const byPath = new Map(publicPages.map(entry => [normalizePathname(entry.path), entry]));

/** The registry entry for a public route, or undefined for an unregistered one. */
export const pageFor = pathname => byPath.get(normalizePathname(pathname));

/** Explicit noindex policy for public HTML and auth layouts. */
export function declaredNoindex(pathname) {
  if (/^\/auth(?:\/|$)/.test(pathname)) return 'noindex, nofollow';
  const path = normalizePathname(pathname === '/404.html' ? '/404/' : pathname);
  return gatedSurfaces.find(surface => normalizePathname(surface.path) === path)?.robots;
}

/** True only when a registered public page is both indexable and sitemap-listed. */
export const isPublicIndexPath = pathname => {
  const entry = byPath.get(normalizePathname(pathname));
  return Boolean(entry?.index && entry?.sitemap);
};

/** Sitemap-eligible canonical paths, used by reporting and validation. */
export const sitemapPaths = () => publicPages.filter(entry => entry.index && entry.sitemap)
  .map(entry => entry.path).sort();

/**
 * Registered indexable pages that are rendered on demand instead of written to
 * `dist/client`. The sitemap integration cannot discover them from the build,
 * so the build and the tests both take them from here. Keeping the set next to
 * the registry means an SSR page cannot be sitemap-listed without a decision.
 */
export const serverRenderedIndexablePaths = new Set();
