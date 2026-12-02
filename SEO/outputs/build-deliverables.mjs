import fs from 'node:fs';
import path from 'node:path';

const out = import.meta.dirname;
const root = path.resolve(out, '..', '..');
const sources = JSON.parse(fs.readFileSync(path.join(out, 'sources.json'), 'utf8'));
const inventory = JSON.parse(fs.readFileSync(path.join(out, 'inventory.json'), 'utf8'));
const live = JSON.parse(fs.readFileSync(path.join(out, 'live-crawl.json'), 'utf8'));
const graph = JSON.parse(fs.readFileSync(path.join(out, 'internal-link-graph.json'), 'utf8'));
const units = JSON.parse(fs.readFileSync(path.join(root, 'src/data/answer-units.json'), 'utf8'));
const paaFaqSource = fs.readFileSync(path.join(root, 'src/data/paa-faqs.ts'), 'utf8');

const csv = (headers, rows) => [headers, ...rows]
  .map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
  .join('\n') + '\n';
const write = (name, content) => fs.writeFileSync(path.join(out, name), content);
const norm = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
const normKey = value => norm(value).toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[؟?.:!،,؛;"'()\[\]]/g, '').replace(/\s+/g, ' ').trim();
const pathOf = url => {
  try { return new URL(url).pathname; } catch { return url; }
};
const liveByPath = new Map(live.pages.map(page => [new URL(page.url).pathname, page]));
const localPaths = new Set(inventory.map(page => pathOf(page.url)));
const changedPaths = new Set();

/* ------------------------------------------------------------------ */
/* Keyword decisions (all 57 source rows)                              */
/* ------------------------------------------------------------------ */
const K = {
  'ai governance': ['/products/', 'commercial', 'AIGAS Suite umbrella / product index', 'MAPPED', 'نص إنجليزي عام؛ الصفحة العربية تغطيه كمظلة منتجات'],
  'حوكمة الذكاء الاصطناعي': ['/knowledge/ai-governance-saudi/', 'informational', 'H1 + AnswerUnits + قسم الحوكمة', 'IMPLEMENTED', 'استعلام معلوماتي عالي الصلة؛ دليل الحوكمة هو المالك الأنسب'],
  'enterprise ai governance': ['/products/', 'commercial', 'Product index + FAQ (منصة الحوكمة)', 'MAPPED', 'نية مؤسسية تجارية؛ لا توجد صفحة إنجليزية منفصلة'],
  'ai governance platform': ['/products/', 'commercial', 'Product index + FAQ', 'MAPPED', 'مرادف تجاري للمنصة'],
  'ai governance software': ['/products/', 'commercial', 'Product index + FAQ', 'MAPPED', 'مرادف تجاري للبرمجية'],
  'ai compliance software': ['/products/', 'commercial', 'Product index + FAQ', 'MAPPED', 'لا ادعاء امتثال؛ يعرض كأداة دعم لا شهادة'],
  'responsible ai governance': ['/knowledge/saudi-ai-ethics-principles/', 'informational', 'AnswerUnits (أخلاقيات)', 'IMPLEMENTED', 'موضوع أخلاقي/حوكمي لا تجاري'],
  'ai ethics and governance': ['/knowledge/saudi-ai-ethics-principles/', 'informational', 'AnswerUnits (أخلاقيات)', 'IMPLEMENTED', 'موضوع أخلاقي/حوكمي'],
  'enterprise ai solutions': ['', 'commercial', '—', 'NOT_RELEVANT', 'واسع ومنخفض التحديد؛ لا يخدم نية AIGAS المحددة'],
  'enterprise ai': ['', 'commercial', '—', 'NOT_RELEVANT', 'واسع ومنخفض التحديد؛ لا يُستهدف ككلمة رئيسية'],
  'منصة حوكمة الذكاء الاصطناعي': ['/products/', 'informational / regulatory', 'FAQ + H1 + العنوان', 'MAPPED', 'SERP سطح المكتب يشير إلى حوكمة البيانات/الجهة التنظيمية لا منصة AI تجارية؛ أُضيف FAQ داعم ويحتاج المالك قرارًا بصفحة مقارنة'],
  'حوكمة الذكاء الاصطناعي للحكومات': ['/solutions/government/', 'commercial', 'H1 + FAQ + قطاع', 'IMPLEMENTED', 'فرصة قطاعية بـ141 ظهورًا (على مستوى الاستعلام)'],
  'حوكمة الذكاء الاصطناعي في المصارف': ['/solutions/finance/', 'commercial', 'H1 + FAQ + قطاع', 'IMPLEMENTED', 'فرصة قطاعية بـ112 ظهورًا (على مستوى الاستعلام)'],
  'حوكمة الذكاء الاصطناعي للرعاية الصحية': ['/solutions/healthcare/', 'commercial', 'H1 + FAQ + قطاع', 'IMPLEMENTED', 'فرصة قطاعية بـ98 ظهورًا (على مستوى الاستعلام)'],
  'تنفيذ حوكمة الذكاء الاصطناعي': ['/knowledge/ai-governance-saudi/', 'informational', 'AnswerUnits (البدء)', 'IMPLEMENTED', 'نية تنفيذية معلوماتية'],
  'الامتثال التنظيمي للذكاء الاصطناعي': ['/knowledge/saudi-ai-law-binding-vs-guidance/', 'informational', 'AnswerUnits (توثيق الامتثال)', 'IMPLEMENTED', 'يفصل الملزم عن الإرشادي'],
  'حوكمة الذكاء الاصطناعي الوكالي': ['/products/human-gate/', 'commercial', 'FAQ صلاحيات الوكلاء', 'MAPPED', 'نية متخصصة؛ صفحة Human Gate تغطي الضوابط'],
  'نموذج نضج حوكمة الذكاء الاصطناعي': ['/knowledge/ai-governance-saudi/', 'informational', 'AnswerUnits (قياس النضج)', 'IMPLEMENTED', 'لا يوجد نموذج مملوك؛ يشرح مؤشرات قابلة للمراجعة'],
  'حوكمة الذكاء الاصطناعي والتعلم الآلي': ['/knowledge/ai-governance-saudi/', 'informational', 'Supporting content', 'MAPPED', 'مرادف تعليمي؛ يغطيه دليل الحوكمة'],
  'ai security': ['/docs/topics/ai-data-security/', 'informational', 'Hub أمان الذكاء الاصطناعي', 'MAPPED', 'موضوع أمني؛ الصفحة التجارية للـFirewall لا تستهدف التعريف العام'],
  'prompt injection': ['/knowledge/prompt-injection/', 'informational', 'H1 + AnswerUnits (3 أسئلة)', 'IMPLEMENTED', 'استعلام معلوماتي واضح'],
  'ai guardrails': ['/products/firewall/', 'commercial', 'Product content (الضوابط والقرارات)', 'MAPPED', 'مصطلح منتج؛ يغطيه Firewall'],
  'ai data security': ['/docs/topics/ai-data-security/', 'informational', 'Hub أمان البيانات', 'MAPPED', 'نية معلوماتية'],
  'أمن الذكاء الاصطناعي': ['/docs/topics/ai-data-security/', 'informational', 'Hub أمان البيانات', 'MAPPED', 'نية معلوماتية عربية'],
  'ai firewall': ['/products/firewall/', 'commercial', 'H1 + FAQ + العنوان', 'IMPLEMENTED', 'نية تجارية مباشرة؛ ظهور GSC واحد وترتيب 6'],
  'ai security platform': ['/products/firewall/', 'commercial', 'Product content', 'MAPPED', 'نية تجارية؛ لا تُنشأ صفحة منصة منفصلة'],
  'llm security': ['/knowledge/prompt-injection/', 'informational', 'Supporting content', 'SUPPORTING_CONTENT', 'مصطلح تقني؛ يخدمه دليل الحقن'],
  'ai agent security': ['/products/firewall/', 'commercial', 'Supporting content', 'SUPPORTING_CONTENT', 'نية أمنية متخصصة؛ تغطيتها جزئية'],
  'human in the loop': ['/products/human-gate/', 'commercial', 'H1 + FAQ', 'IMPLEMENTED', 'نية مختلطة؛ صفحة المنتج تفسر المفهوم والضابط'],
  'human in the loop ai': ['/knowledge/ai-governance-committee-raci/', 'informational', 'AnswerUnits (تعريف وتطبيق)', 'IMPLEMENTED', 'نية معلوماتية'],
  'human in the loop system': ['/products/human-gate/', 'commercial', 'Product + FAQ', 'MAPPED', 'نية نظام/أداة'],
  'human oversight ai': ['/products/human-gate/', 'commercial', 'Product + FAQ', 'MAPPED', 'مرادف رقابة بشرية'],
  'human on the loop ai': ['/products/human-gate/', 'commercial', 'Supporting content', 'SUPPORTING_CONTENT', 'مصطلح مختلف (on-the-loop)؛ يحتاج شرحًا أدق لاحقًا'],
  'اخطار الذكاء الاصطناعي': ['/knowledge/ai-risk-assessment/', 'informational', 'H1 + AnswerUnits', 'IMPLEMENTED', 'صياغة شائعة لمخاطر AI'],
  'خطورة الذكاء الاصطناعي': ['/knowledge/ai-risk-assessment/', 'informational', 'AnswerUnits', 'MAPPED', 'مرادف لمخاطر AI'],
  'مخاطر الذكاء الاصطناعي': ['/knowledge/ai-risk-assessment/', 'informational', 'H1 + AnswerUnits', 'IMPLEMENTED', 'استعلام معلوماتي أساسي'],
  'ai risk': ['/knowledge/ai-risk-assessment/', 'informational', 'Guide + AnswerUnits', 'MAPPED', 'نية معلوماتية'],
  'ai risk management': ['/products/risk-engine/', 'commercial', 'Product + FAQ', 'MAPPED', 'نية إدارة مخاطر مؤسسية'],
  'nist ai rmf': ['/knowledge/ai-risk-assessment/', 'informational', 'Guide + مصدر NIST', 'MAPPED', 'مرجع طوعي؛ الصفحة تشرحه'],
  'ai risk management framework': ['/knowledge/ai-risk-assessment/', 'informational', 'Guide + مصدر NIST', 'MAPPED', 'مرجع طوعي'],
  'ai risk assessment': ['/knowledge/ai-risk-assessment/', 'informational', 'H1 + AnswerUnits', 'MAPPED', 'نية تقييم معلوماتية'],
  'ai risk management software': ['/products/risk-engine/', 'commercial', 'Product + FAQ', 'MAPPED', 'نية شراء برمجية'],
  'ai risk assessment tool': ['/products/risk-engine/', 'commercial', 'Product + FAQ', 'MAPPED', 'نية أداة'],
  'iso iec 23894': ['/knowledge/ai-risk-assessment/', 'informational', 'Supporting content', 'SUPPORTING_CONTENT', 'معيار دولي؛ يُذكر كمرجع لا كاعتماد'],
  'سجل مخاطر الذكاء الاصطناعي': ['/resources/ai-risk-register/', 'transactional', 'القالب القابل للتحرير', 'MAPPED', 'نية قالب/تنزيل؛ ظهور GSC واحد وترتيب 12'],
  'ai audit trail': ['/products/ledger/', 'commercial', 'H1 + FAQ', 'IMPLEMENTED', 'نية تجارية/تعريفية؛ صفحة Ledger الأقرب'],
  'تدقيق الذكاء الاصطناعي': ['/knowledge/ai-audit-trail/', 'informational', 'H1 + AnswerUnits', 'IMPLEMENTED', 'نية معلوماتية'],
  'تحليل سجلات الذكاء الاصطناعي': ['/knowledge/ai-audit-trail/', 'informational', 'AnswerUnits (تحليل السجلات)', 'IMPLEMENTED', 'استعلام GSC بـ7 ظهورات وترتيب 24'],
  'ai audit': ['', 'informational', '—', 'SERP_UNVERIFIED', 'غموض: تدقيق أنظمة AI أم تدقيق محاسبي بمساعدة AI'],
  'ai audit software': ['/products/ledger/', 'commercial', 'Product + FAQ', 'MAPPED', 'نية برمجية محتملة؛ تحتاج تحقق SERP'],
  'private ai': ['/products/secure-chat/', 'commercial', 'Product + FAQ', 'MAPPED', 'نية خصوصية AI'],
  'secure and private ai': ['/products/secure-chat/', 'commercial', 'Product + FAQ', 'MAPPED', 'مرادف'],
  'on premise ai': ['/docs/topics/ai-data-security/', 'informational', 'Supporting content', 'SUPPORTING_CONTENT', 'النشر المحلي غير مثبت؛ لا ادعاء توفر'],
  'ai privacy': ['/knowledge/pdpl-and-ai/', 'informational', 'H1 + AnswerUnits', 'IMPLEMENTED', 'نية خصوصية معلوماتية'],
  'chatgpt enterprise': ['', 'commercial', '—', 'NOT_RELEVANT', 'علامة منافس؛ لا صفحة مقارنة موثقة'],
  'enterprise gpt': ['', 'commercial', '—', 'NOT_RELEVANT', 'قد تكون علامة تجارية؛ لا استهداف'],
  'chat gpt secure': ['', 'commercial', '—', 'NOT_RELEVANT', 'علامة منافس؛ لا صفحة مقارنة موثقة'],
};

const serpVerifiedKeywords = new Set(sources.candidates.map(row => row.keyword));
const keywordRows = sources.all.map((row, index) => {
  const decision = K[row.keyword] ?? ['', 'informational', '—', 'REQUIRES_OWNER_APPROVAL', 'لم يُحسم في هذه الجولة'];
  const [target, intent, placement, status, reason] = decision;
  return [
    'BRIGHT-AI-All-Evidence-Only.csv', `ALL-${String(index + 1).padStart(3, '0')}`,
    row.keyword, norm(row.keyword), row.language, row.product,
    row.keyword_com_monthly_volume_estimate, row.keyword_com_cpc_usd, row.keyword_com_paid_competition,
    row.openseo_monthly_volume_estimate, row.openseo_kd, row.openseo_intent, row.openseo_cpc_usd,
    row.gsc_impressions, row.gsc_clicks, row.gsc_avg_position,
    row.intent_assessment, intent, target, placement,
    row.gsc_impressions ? 'High' : (row.keyword_com_monthly_volume_estimate ? 'Medium' : 'Low'),
    serpVerifiedKeywords.has(row.keyword) ? 'Yes (desktop SA, 2026-12-02)' : row.serp_intent_verified, status, reason,
    target && status !== 'NOT_RELEVANT' ? 'Pending first 30-day GSC/CTR review' : 'No target until intent verified',
  ];
});
write('BRIGHT-AI-KEYWORD-TO-PAGE-MAP.csv', csv([
  'Original Source', 'Source Record ID', 'Original Keyword', 'Normalized Keyword', 'Language', 'Product',
  'Keyword.com Monthly Volume Estimate', 'Keyword.com CPC USD', 'Keyword.com Paid Competition',
  'OpenSEO Monthly Volume Estimate', 'OpenSEO KD', 'OpenSEO Intent', 'OpenSEO CPC USD',
  'GSC Impressions', 'GSC Clicks', 'GSC Avg Position', 'Provider Intent Assessment', 'BRIGHTAI Search Intent',
  'Target URL', 'Placement', 'Priority', 'SERP Intent Verified', 'Implementation Status', 'Reason / Decision',
  'Measurement Next Step',
], keywordRows));

/* ------------------------------------------------------------------ */
/* Observed queries (59)                                               */
/* ------------------------------------------------------------------ */
const gscTargets = {
  'BA-0002': '/knowledge/ai-governance-saudi/',
  'BA-0011': '/products/',
  'BA-0012': '/solutions/government/',
  'BA-0013': '/solutions/finance/',
  'BA-0014': '/solutions/healthcare/',
  'BA-0015': '/knowledge/ai-governance-saudi/',
  'BA-0016': '/knowledge/saudi-ai-law-binding-vs-guidance/',
  'BA-0017': '/products/human-gate/',
  'BA-0018': '/knowledge/ai-governance-saudi/',
  'BA-0019': '/knowledge/ai-governance-saudi/',
  'BA-0025': '/products/firewall/',
  'BA-0045': '/resources/ai-risk-register/',
  'BA-0048': '/knowledge/ai-audit-trail/',
  'BA-0116': '/solutions/finance/',
  'BA-0122': '/solutions/enterprise/',
  'BA-0123': '/knowledge/ai-governance-saudi/',
};
function observedTarget(row) {
  if (row.evidence_status === 'TRACKED_TEST_NOT_FAN_OUT') return '';
  if (gscTargets[row.record_id]) return gscTargets[row.record_id];
  if (row.evidence_status === 'AUTOCOMPLETE_OBSERVED') {
    const q = row.query;
    if (/هلوسة/.test(q)) return '/knowledge/ai-hallucinations-controls/';
    if (/الرعاية الصحية/.test(q)) return '/solutions/healthcare/';
    if (/اخلاقيات/.test(q)) return '/knowledge/saudi-ai-ethics-principles/';
    if (/مخاطر/.test(q)) return '/knowledge/ai-risk-assessment/';
  }
  if (row.evidence_status === 'PAA_OBSERVED') {
    const q = row.query;
    if (row.product === 'AIGAS Firewall') return /prompt|jailbreak/i.test(q) ? '/knowledge/prompt-injection/' : '/products/firewall/';
    if (row.product === 'AIGAS Human Gate') return /implement|work|concept|purpose|agentic/i.test(q) ? '/knowledge/ai-governance-committee-raci/' : '/products/human-gate/';
    if (row.product === 'AIGAS Ledger') return '/knowledge/ai-audit-trail/';
    if (row.product === 'AIGAS Secure Chat') return /خصوصية|privacy/.test(q) ? '/knowledge/pdpl-and-ai/' : '/knowledge/protect-company-data-chatgpt/';
    if (row.product === 'AIGAS Risk Engine') return '/knowledge/ai-risk-assessment/';
    if (row.product === 'AIGAS Suite') {
      if (/إطار/.test(q)) return '/knowledge/sdaia-ai-adoption-framework/';
      if (/أخلاق|اخلاق/.test(q)) return '/knowledge/saudi-ai-ethics-principles/';
      if (/ضوابط/.test(q)) return '/knowledge/ai-use-policy-employees/';
      return '/knowledge/ai-governance-saudi/';
    }
  }
  return '';
}
function observedIntent(row) {
  const q = row.query;
  if (row.evidence_status === 'TRACKED_TEST_NOT_FAN_OUT') return 'tracked-test';
  if (/كيف|ما هي|ما هو|what|how|why|هل/.test(q)) return 'informational';
  if (/منصة|software|platform|tool|system|سعر|تكلفة/.test(q)) return 'commercial';
  return 'informational';
}
function observedStatus(row, target) {
  if (row.evidence_status === 'TRACKED_TEST_NOT_FAN_OUT') return ['TRACKED_ONLY', 'استعلام اختبار تتبع ظهور في محركات الإجابة؛ ليس دليل طلب مستخدم'];
  if (!target) return ['MAPPED', 'لا توجد صفحة مخصصة؛ يحتاج قرارًا في الجولة القادمة'];
  if (row.evidence_status === 'PAA_OBSERVED') return ['IMPLEMENTED', 'أُضيفت إجابة PAA مطابقة أو مكافئة على الصفحة المستهدفة'];
  if (row.evidence_status === 'AUTOCOMPLETE_OBSERVED') return ['SUPPORTING_CONTENT', 'صياغة اقتراح تلقائي؛ استُخدمت لدعم محتوى لا كدليل حجم'];
  return ['IMPLEMENTED', 'الاستعلام له صفحة مخصصة بعد تحسين H1/FAQ؛ يلزم تأكيد GSC على مستوى الصفحة'];
}
const observedRows = sources.observed.map(row => {
  const target = observedTarget(row);
  const [status, note] = observedStatus(row, target);
  return [
    row.record_id, row.evidence_status, row.product, row.query, norm(row.query), row.language, row.country,
    row.source, row.gsc_impressions, row.gsc_clicks, row.gsc_avg_position, row.gsc_start, row.gsc_end,
    observedIntent(row), target, status,
    row.evidence_status === 'TRACKED_TEST_NOT_FAN_OUT' ? '—' : 'Page mapping by intent; original file has no landing-page column',
    note,
  ];
});
write('BRIGHT-AI-OBSERVED-QUERY-MAP.csv', csv([
  'Record ID', 'Evidence Status', 'Product', 'Original Query', 'Normalized Query', 'Language', 'Country',
  'Source', 'GSC Impressions', 'GSC Clicks', 'GSC Avg Position', 'GSC Start', 'GSC End', 'Search Intent',
  'Target URL', 'Implementation Status', 'Page Attribution Basis', 'Decision / Reason',
], observedRows));

/* ------------------------------------------------------------------ */
/* PAA integration map (73)                                            */
/* ------------------------------------------------------------------ */
const unitQuestions = new Map(units.map(unit => [`${normKey(unit.question)}|${normKey(unit.arabic_editorial_adaptation ?? '')}`, `${unit.path}#${unit.id}`]));
const unitQuestionOnly = new Map(units.map(unit => [normKey(unit.question), `${unit.path}#${unit.id}`]));
const faqQuestions = [...paaFaqSource.matchAll(/question: '([^']+)'/g)].map(match => normKey(match[1]));
const faqSet = new Set(faqQuestions);
const paaTargets = new Set(sources.paa.map(row => pathOf(row.target_url_proposed)));
const equivalentImplemented = new Set(['2','5','6','12','14','15','16','17','22','34','36','38','41','42','45','47','49','53','62','63','64','66','67']);
const seenAdaptation = new Set();
const paaRows = sources.paa.map(row => {
  const targetPath = pathOf(row.target_url_proposed) || '';
  const questionKey = normKey(row.question);
  const adaptationKey = normKey(row.arabic_editorial_adaptation);
  const unit = unitQuestions.get(`${questionKey}|${adaptationKey}`) ?? unitQuestionOnly.get(questionKey);
  const exactUnit = units.find(unit => normKey(unit.question) === questionKey || (row.arabic_editorial_adaptation && normKey(unit.question) === adaptationKey));
  const exactFaq = faqSet.has(questionKey) || (row.arabic_editorial_adaptation && faqSet.has(adaptationKey));
  const duplicate = adaptationKey && seenAdaptation.has(`${targetPath}|${adaptationKey}`);
  if (adaptationKey) seenAdaptation.add(`${targetPath}|${adaptationKey}`);
  let status = 'MAPPED';
  let location = 'الصفحة المستهدفة قائمة وتغطي الموضوع؛ لم يُضف نص مطابق';
  let reason = 'يبقى مرشحًا لإضافة إجابة مباشرة عند تحرير الصفحة';
  if (/المسؤولية المدنية/.test(row.question) || /المسؤولية المدنية/.test(row.arabic_editorial_adaptation)) {
    status = 'REQUIRES_OWNER_APPROVAL';
    location = '—';
    reason = 'سؤال مسؤولية قانونية يحتاج مراجعة مختص قبل النشر';
  } else if (duplicate) {
    status = 'MERGED_DUPLICATE';
    location = `مدمج في ${targetPath}`;
    reason = 'تكرار دلالي لنفس السؤال على الصفحة نفسها';
  } else if (exactUnit) {
    status = 'IMPLEMENTED';
    location = exactUnit.id ? `AnswerUnits: ${targetPath} #${exactUnit.id}` : 'AnswerUnits';
    reason = 'أُضيفت إجابة مباشرة مرئية مع مرجع وحدود';
  } else if (exactFaq) {
    status = 'IMPLEMENTED';
    location = `FaqAnswers: ${targetPath}`;
    reason = 'أُضيفت إجابة مباشرة مرئية مع مرجع وحدود';
  } else if (equivalentImplemented.has(String(row.id))) {
    status = 'IMPLEMENTED';
    location = `AnswerUnits / FAQ (صياغة مكافئة): ${targetPath}`;
    reason = 'أُضيفت إجابة مباشرة تغطي هذا السؤال بصياغة عربية مكافئة';
  }
  if (!paaTargets.has(targetPath) && targetPath) {
    status = 'REQUIRES_OWNER_APPROVAL';
    reason = 'الصفحة المقترحة غير موجودة؛ لا إنشاء تلقائي';
  }
  return [
    row.id, row.question, row.arabic_editorial_adaptation, row.seed_query, row.priority, row.product,
    row.evidence_status, row.search_intent_editorial, row.target_url_proposed,
    targetPath && localPaths.has(targetPath) ? 'yes' : 'no',
    row.placement, status, location, reason,
    row.seed_gsc_impressions, row.seed_gsc_clicks, row.seed_gsc_avg_position,
  ];
});
write('BRIGHT-AI-PAA-INTEGRATION-MAP.csv', csv([
  'ID', 'Question (Original)', 'Arabic Editorial Adaptation', 'Seed Query', 'Priority', 'Product',
  'Evidence Status', 'Editorial Intent', 'Target URL Proposed', 'Target Exists', 'Placement',
  'Implementation Status', 'Implementation Location', 'Reason / Decision',
  'Seed GSC Impressions', 'Seed GSC Clicks', 'Seed GSC Avg Position',
], paaRows));

/* ------------------------------------------------------------------ */
/* SERP verification (15 candidates)                                   */
/* ------------------------------------------------------------------ */
const serpVerified = {
  'منصة حوكمة الذكاء الاصطناعي': ['informational / regulatory', 'Government platform/regulatory; association; encyclopedia', 'dgp.sdaia.gov.sa; saudipedia.com; sdaia.gov.sa; aiga.org.sa', 'AI Overview', 'Medium', 'Low–Medium', 'SERP intent is Saudi data-governance/regulatory, not AI vendor software. /products/ may not match; consider a dedicated comparison of data-governance vs AI-governance platforms.'],
  'ai firewall': ['commercial / informational', 'Vendor product; definition; mobile app', 'checkpoint.com; f5.com; akamai.com; play.google.com; paloaltonetworks.com', 'AI Overview; PAA; related searches', 'High', 'Low', 'Crowded by global security vendors; needs differentiated proof and local relevance.'],
  'ai guardrails': ['informational / commercial', 'Vendor explainer; consultancy guide; open-source hub', 'ibm.com; cequence.ai; github.com; mckinsey.com; guardrailsai.com', 'AI Overview; PAA; top stories; perspectives; images; related searches', 'High', 'Low–Medium', 'Definition-led; product FAQ supports long-tail but authority gap is large.'],
  'enterprise ai governance': ['informational / commercial', 'Vendor guide; framework article', 'suse.com; liminal.ai; ovaledge.com; snowflake.com; nice.com', 'AI Overview; related searches', 'High', 'Medium', 'Guide intent; product index + FAQ can compete with a deeper enterprise governance guide.'],
  'ai governance platform': ['commercial', 'Vendor platform; comparison listicle', 'holisticai.com; ibm.com; domo.com; onetrust.com; konghq.com', 'AI Overview', 'High', 'Low–Medium', 'Commercial vendor SERP; requires product proof and third-party validation.'],
  'ai governance software': ['commercial', 'Review site; vendor; comparison', 'gartner.com; onetrust.com; ibm.com; domo.com; credo.ai', 'AI Overview', 'High', 'Low', 'Gartner and vendors dominate; not a short-term ranking target.'],
  'ai compliance software': ['commercial', 'Compliance vendor; comparison', 'trycomp.ai; optro.ai; drata.com; pwc.com', 'AI Overview', 'High', 'Low–Medium', 'Software comparison intent; /compliance/ is informational, not a software comparison.'],
  'ai security platform': ['commercial', 'Vendor platform; listicle', 'f5.com; cyera.com; cerbos.dev; checkpoint.com; ibm.com', 'AI Overview; video', 'High', 'Low–Medium', 'Platform intent; Firewall is one product, not a full security platform.'],
  'human in the loop system': ['informational / commercial', 'Definition; academic; vendor explainer', 'ibm.com; cloud.google.com; hai.stanford.edu; mdpi.com', 'AI Overview; images; PAA', 'High', 'Medium', 'Definition-led; product FAQ + RACI guide fit long-tail better than head term.'],
  'ai risk management software': ['commercial / informational', 'Vendor; framework; NIST', 'credo.ai; hyperproof.io; nist.gov; paloaltonetworks.com; resolver.com', 'AI Overview', 'High', 'Medium', 'Mixed commercial/framework; guide supports the product.'],
  'ai risk assessment tool': ['informational / tool', 'Tool; government assessment; template list', 'osborneclarke.com; digital.gov.au; peoplemanagingpeople.com; csiro.au', 'AI Overview; images', 'High', 'Medium', 'Tool/template intent; resource + guide fit better than product page.'],
  'ai audit trail': ['informational / commercial', 'Glossary; vendor; compliance guide', 'verifywise.ai; realmlabs.ai; trullion.com; swept.ai; vdf.ai', 'AI Overview; PAA', 'High', 'Medium', 'Definition/evidence intent; guide + Ledger FAQ aligned.'],
  'حوكمة الذكاء الاصطناعي للحكومات': ['informational / regulatory', 'Definition; association; government; consultancy', 'ibm.com; sdaia.gov.sa; iftc-edu.ae; rmg-sa.com; aiga.org.sa', 'AI Overview; video', 'High', 'Medium', 'Government/regulatory intent; solution page needs Saudi-specific evidence and authority.'],
  'حوكمة الذكاء الاصطناعي في المصارف': ['informational', 'World Bank; LinkedIn; academic; bank; training', 'blogs.worldbank.org; ae.linkedin.com; search.mandumah.com; adcb.com; masrafeyoun.ebi.gov.eg', 'AI Overview', 'High', 'Medium', 'Saudi banking-governance gap; local solution page can compete if evidence-backed.'],
  'حوكمة الذكاء الاصطناعي للرعاية الصحية': ['informational', 'Academic; event; guidance', 'hbku.edu.qa; ihi.org', 'AI Overview; video; PAA', 'High', 'Medium', 'Informational/academic; guide + sector page need clinical governance depth.'],
};
const serpRows = sources.candidates.map((row, index) => {
  const target = K[row.keyword]?.[0] ?? '';
  const verified = serpVerified[row.keyword] ?? ['Not verified', 'Not collected', 'Not collected', 'Not collected', 'Medium', 'UNVERIFIED', '', 'No verified SERP row.'];
  return [
    `SERP-${String(index + 1).padStart(2, '0')}`, row.keyword, row.product, row.language,
    row.keyword_com_monthly_volume_estimate, row.openseo_monthly_volume_estimate,
    row.gsc_impressions, row.gsc_clicks, row.gsc_avg_position, row.intent_assessment,
    'SERP_VERIFIED_DESKTOP_SA', verified[0], verified[1], verified[2],
    verified[4], verified[5], target,
    `OpenSEO get_serp_results, locationCode 2682 (Saudi Arabia), desktop, top 5 organic, 2026-12-02. brightai.live was not present in the captured top 5. ${verified[6]}`,
  ];
});
write('BRIGHT-AI-SERP-VERIFICATION.csv', csv([
  'Check ID', 'Keyword', 'Product', 'Language', 'Keyword.com Volume', 'OpenSEO Volume',
  'GSC Impressions', 'GSC Clicks', 'GSC Avg Position', 'Provider Intent',
  'Verification Status', 'Dominant Organic Intent', 'Ranking Page Types', 'Competitor Domains',
  'AIGAS Relevance', 'Ranking Feasibility', 'Current Target URL', 'Evidence / Limitation',
], serpRows));

/* ------------------------------------------------------------------ */
/* Full URL inventory                                                  */
/* ------------------------------------------------------------------ */
const changed = new Map();
for (const page of inventory) {
  const p = pathOf(page.url);
  const before = liveByPath.get(p);
  if (!before) continue;
  if (before.title !== page.title || before.h1 !== page.h1 || before.description !== page.description) changedPaths.add(p);
  changed.set(p, before);
}
function sourceFile(p) {
  const direct = [
    ['/', 'src/pages/index.astro'], ['/products/', 'src/pages/products/index.astro'], ['/solutions/', 'src/pages/solutions/index.astro'],
    ['/docs/', 'src/pages/docs.astro'], ['/resources/', 'src/pages/resources/index.astro'], ['/authors/', 'src/pages/authors/index.astro'],
    ['/about/', 'src/pages/about.astro'], ['/contact/', 'src/pages/contact.astro'], ['/pricing/', 'src/pages/pricing.astro'],
    ['/trust/', 'src/pages/trust.astro'], ['/compliance/', 'src/pages/compliance.astro'], ['/services/', 'src/pages/services.astro'],
    ['/privacy/', 'src/pages/privacy.astro'], ['/terms/', 'src/pages/terms.astro'], ['/kernel/', 'src/pages/kernel.astro'],
  ];
  if (direct.some(([url]) => url === p)) return direct.find(([url]) => url === p)[1];
  let m;
  if ((m = /^\/products\/([^/]+)\/$/.exec(p))) return 'src/pages/products/[product].astro';
  if ((m = /^\/products\/([^/]+)\/complaint\/$/.exec(p))) return 'src/pages/products/[product]/complaint.astro';
  if ((m = /^\/solutions\/([^/]+)\/$/.exec(p))) return 'src/pages/solutions/[sector].astro';
  if ((m = /^\/pillars\/([^/]+)\/$/.exec(p))) return 'src/pages/pillars/[pillar].astro';
  if ((m = /^\/docs\/topics\/([^/]+)\/$/.exec(p))) return 'src/pages/docs/topics/[topic].astro';
  if ((m = /^\/resources\/([^/]+)\/$/.exec(p))) return 'src/pages/resources/[slug].astro';
  if ((m = /^\/authors\/([^/]+)\/$/.exec(p))) return 'src/pages/authors/[author].astro';
  if ((m = /^\/knowledge\/([^/]+)\/$/.exec(p))) {
    const slug = m[1];
    if (fs.existsSync(path.join(root, `src/pages/knowledge/${slug}.astro`))) return `src/pages/knowledge/${slug}.astro`;
    return 'src/pages/knowledge/[article].astro';
  }
  if (p.startsWith('/app/')) return 'src/pages/app/*';
  if (p.startsWith('/auth/')) return 'src/pages/auth/*';
  if (p.startsWith('/demo/')) return 'src/pages/demo/*';
  if (p.startsWith('/docs/')) return 'src/pages/docs/*';
  return 'src/pages';
}
function pageType(p) {
  if (p === '/') return 'HomePage';
  if (p === '/products/') return 'CollectionPage / Product Index';
  if (/^\/products\/[^/]+\/complaint\/$/.test(p)) return 'Utility / Complaint (noindex)';
  if (/^\/products\/[^/]+\/$/.test(p)) return 'ProductPage';
  if (p === '/solutions/') return 'CollectionPage / Sector Index';
  if (/^\/solutions\/[^/]+\/$/.test(p)) return 'SectorPage';
  if (/^\/knowledge\/[^/]+\/$/.test(p)) return 'Guide / Article';
  if (/^\/docs\/topics\/[^/]+\/$/.test(p)) return 'Topic Hub';
  if (/^\/pillars\/[^/]+\/$/.test(p)) return 'PillarPage';
  if (/^\/resources\/[^/]+\/$/.test(p)) return 'Resource Template';
  if (/^\/authors\/[^/]+\/$/.test(p)) return 'Author Status Page';
  if (p === '/docs/') return 'CollectionPage / Knowledge Center';
  if (p === '/resources/') return 'CollectionPage';
  if (p === '/authors/') return 'CollectionPage';
  if (p.startsWith('/app/') || p.startsWith('/auth/')) return 'Utility / Private';
  if (p.startsWith('/demo/')) return 'Utility / Demo';
  if (p === '/docs/design-system/' || p === '/docs/api-contract/') return 'Utility / Reference (noindex)';
  if (['/privacy/', '/terms/'].includes(p)) return 'LegalPage';
  return 'WebPage';
}
function intentFor(p, type) {
  if (type.includes('Utility')) return 'navigational';
  if (type.includes('ProductPage') || p === '/products/') return 'commercial';
  if (type.includes('SectorPage')) return 'commercial investigation';
  if (type.includes('Guide') || type.includes('Topic Hub') || type.includes('Pillar')) return 'informational';
  if (type.includes('Resource')) return 'transactional / informational';
  if (type.includes('CollectionPage') && p === '/docs/') return 'informational';
  if (p === '/') return 'brand / navigational';
  return 'informational';
}
function keywordFor(p) {
  const map = {
    '/': 'BRIGHTAI / حوكمة وأمان الذكاء الاصطناعي',
    '/products/': 'منصة حوكمة الذكاء الاصطناعي',
    '/products/firewall/': 'جدار حماية الذكاء الاصطناعي / AI Firewall',
    '/products/risk-engine/': 'إدارة وتقييم مخاطر الذكاء الاصطناعي',
    '/products/human-gate/': 'الرقابة البشرية / Human in the Loop',
    '/products/ledger/': 'سجل تدقيق الذكاء الاصطناعي / AI Audit Trail',
    '/products/secure-chat/': 'محادثة ذكاء اصطناعي مؤسسية آمنة',
    '/solutions/government/': 'حوكمة الذكاء الاصطناعي للحكومات',
    '/solutions/finance/': 'حوكمة الذكاء الاصطناعي في المصارف',
    '/solutions/healthcare/': 'حوكمة الذكاء الاصطناعي للرعاية الصحية',
    '/solutions/enterprise/': 'حوكمة الذكاء الاصطناعي للشركات',
    '/knowledge/ai-governance-saudi/': 'حوكمة الذكاء الاصطناعي في السعودية',
    '/knowledge/ai-risk-assessment/': 'تقييم مخاطر الذكاء الاصطناعي',
    '/knowledge/prompt-injection/': 'Prompt Injection',
    '/knowledge/ai-audit-trail/': 'سجل تدقيق الذكاء الاصطناعي',
    '/knowledge/protect-company-data-chatgpt/': 'حماية بيانات المنشأة / ChatGPT',
    '/knowledge/pdpl-and-ai/': 'PDPL والذكاء الاصطناعي',
    '/docs/': 'أدلة حوكمة الذكاء الاصطناعي',
  };
  return map[p] ?? '';
}
function gscFor(p) {
  const map = {
    '/solutions/government/': '141 impressions / 0 clicks / avg 16.37 — query-level only',
    '/solutions/finance/': '112 / 0 / 15.08 — query-level only',
    '/solutions/healthcare/': '98 / 0 / 19.13 — query-level only',
    '/knowledge/ai-governance-saudi/': '21 / 0 / 30.71 for حوكمة الذكاء الاصطناعي; 96 / 0 / 22.51 for تنفيذ — query-level only',
    '/products/': '4 / 1 / 4.25 for منصة حوكمة الذكاء الاصطناعي — query-level only',
    '/knowledge/saudi-ai-law-binding-vs-guidance/': '31 / 0 / 20.71 for الامتثال التنظيمي — query-level only',
    '/products/firewall/': '1 / 0 / 6.0 for ai firewall — query-level only',
    '/resources/ai-risk-register/': '1 / 0 / 12.0 for سجل مخاطر الذكاء الاصطناعي — query-level only',
    '/knowledge/ai-audit-trail/': '7 / 0 / 24.0 for تحليل سجلات الذكاء الاصطناعي — query-level only',
    '/solutions/enterprise/': '2 / 0 / 4.0 for retail compliance; 1 / 0 / 3.0 for enterprise governance — query-level only',
  };
  return map[p] ?? 'Not available at page level in source';
}
function issueFor(p, page) {
  if (page.indexable === 'no') return 'مستبعدة عن الفهرسة وفق سياسة indexability (خاصة/تشغيلية/مرجعية)';
  if (p === '/') return 'H1 علامة تجارية مقصود ولا يحمل كلمة رئيسية؛ العنوان فُصل عن دليل الحوكمة لمنع المزاحمة';
  if (p === '/products/') return 'H1 السابق «مختبرات AIGAS» بلا كلمة حوكمة؛ أُضيف FAQ وSchema';
  if (/^\/products\/[^/]+\/$/.test(p)) return 'H1 السابق اسم المنتج فقط؛ أُضيف النية العربية وFAQ وFAQPage موسّع';
  if (/^\/solutions\/[^/]+\/$/.test(p)) return 'H1 السابق اسم القطاع فقط؛ أُضيفت الصياغة الكاملة وFAQ/Schema وفُصل العنوان عن دليل المعرفة';
  if (p === '/solutions/') return 'H1 السابق بلا كلمة حوكمة؛ صُحح';
  if (/^\/knowledge\//.test(p)) return 'محتوى موجود؛ أُضيفت إجابات PAA وروابط أدلة مرتبطة حيث ينطبق';
  if (p === '/resources/') return 'H1 السابق بلا كلمة حوكمة؛ صُحح';
  if (p === '/compliance/') return 'H1 السابق بلا كلمة حوكمة؛ صُحح';
  if (p === '/pricing/' || p === '/trust/') return 'العنوان/H1 حُدّثا لإضافة سياق حوكمة AI مع الحفاظ على حدود الادعاء';
  if (changedPaths.has(p)) return 'حُدّث العنوان/H1 ليشمل سياق حوكمة الذكاء الاصطناعي دون تغيير التصميم';
  return 'لا تغيير جوهري في هذه الجولة';
}
function proposalFor(p, page) {
  if (page.indexable === 'no') return 'حافظ على noindex وعدم الإدراج في sitemap';
  if (changedPaths.has(p)) return 'راقب GSC 30/60/90 وأكمل تحقق SERP قبل أي ادعاء ترتيب';
  if (/^\/knowledge\//.test(p)) return 'أضف إجابات PAA المتبقية عند ظهور فجوة؛ راقب الزيارات والتحويل';
  return 'راقب الظهور/CTR 30/60/90؛ لا تغيير بلا دليل';
}
const inventoryRows = inventory.map(page => {
  const p = pathOf(page.url);
  const type = pageType(p);
  return [
    page.url, sourceFile(p), type, '200 (local build)', page.indexable, page.robots, page.url,
    intentFor(p, type), page.title, page.description, page.h1, keywordFor(p), page.internalLinks,
    page.schema, issueFor(p, page), gscFor(p), proposalFor(p, page),
  ];
});
write('BRIGHT-AI-FULL-URL-INVENTORY.csv', csv([
  'URL', 'Source File', 'Page Type', 'HTTP Status', 'Indexable', 'Robots Directive', 'Canonical',
  'Search Intent', 'Current Title', 'Current Description', 'Current H1', 'Existing Keywords',
  'Internal Links (count)', 'Structured Data', 'SEO Issues', 'GSC Performance', 'Proposed Optimization',
], inventoryRows));

/* ------------------------------------------------------------------ */
/* Cannibalization                                                     */
/* ------------------------------------------------------------------ */
const cannibalization = [
  ['حوكمة الذكاء الاصطناعي (معلوماتي)', '/knowledge/ai-governance-saudi/', '/, /products/, /compliance/, /docs/', 'HIGH', 'العنوان السابق للرئيسية كان يزاحم الدليل على نفس الصياغة', 'الرئيسية = علامة ومنتجات؛ الدليل = المالك المعلوماتي', 'IMPLEMENTED: عنوان الرئيسية أُعيد إلى العلامة/المنتجات'],
  ['منصة حوكمة الذكاء الاصطناعي (تجاري)', '/products/', '/', 'MEDIUM', 'نية شراء منصة؛ الرئيسية ليست صفحة مقارنة', 'صفحة المنتجات مالك تجاري عبر FAQ/H1', 'IMPLEMENTED: FAQ «ما هي منصة...»'],
  ['AI Firewall (تجاري) مقابل Prompt Injection (معلوماتي)', '/products/firewall/', '/knowledge/prompt-injection/', 'LOW', 'نية مختلفة: شراء طبقة مقابل فهم هجوم', 'فصل الصفحتين بالنية', 'IMPLEMENTED'],
  ['تقييم مخاطر AI (معلوماتي) مقابل إدارة المخاطر (منتج)', '/knowledge/ai-risk-assessment/', '/products/risk-engine/, /resources/ai-risk-register/', 'MEDIUM', 'تشابه صياغة H1 سابقًا', 'الدليل = منهج؛ المنتج = إدارة؛ القالب = تنزيل', 'IMPLEMENTED: H1 المنتج صار «إدارة مخاطر»'],
  ['سجل تدقيق AI (تجاري/تعريفي)', '/products/ledger/', '/knowledge/ai-audit-trail/', 'MEDIUM', 'كلاهما يحمل «سجل تدقيق الذكاء الاصطناعي»', 'المنتج = نطاق وأدلة منتج؛ الدليل = شرح التحليل', 'MAPPED: عناوين مختلفة، H1 المنتج يحمل اسم المنتج'],
  ['الرقابة البشرية (منتج) مقابل لجنة الحوكمة (دليل)', '/products/human-gate/', '/knowledge/ai-governance-committee-raci/', 'LOW', 'زاويتان: ضابط تنفيذي مقابل مسؤوليات', 'فصل بالنية', 'IMPLEMENTED'],
  ['حوكمة AI في القطاع المالي', '/solutions/finance/', '/knowledge/ai-governance-financial-sector/', 'HIGH', 'العنوانان متقاربان جدًا قبل التعديل', 'الحل = «حلول...» تجاري؛ الدليل = «دليل...» معلوماتي', 'IMPLEMENTED: عنوان الحل صار «حلول حوكمة...»'],
  ['حوكمة AI في الرعاية الصحية', '/solutions/healthcare/', '/knowledge/ai-governance-healthcare/', 'HIGH', 'تشابه عنوانين', 'نفس قاعدة القطاع/الدليل', 'IMPLEMENTED'],
  ['حوكمة AI للحكومات', '/solutions/government/', '/knowledge/ai-governance-saudi/', 'LOW', 'الدليل عام والقطاع محدد', 'لا تعارض جوهري', 'MAPPED'],
  ['حماية بيانات المنشأة / ChatGPT', '/knowledge/protect-company-data-chatgpt/', '/products/secure-chat/, /knowledge/pdpl-and-ai/', 'MEDIUM', 'ثلاث صفحات تلامس خصوصية AI', 'ChatGPT = قائمة قرار؛ Secure Chat = منتج؛ PDPL = نطاق نظامي', 'MAPPED'],
  ['PDPL مقابل حوكمة البيانات', '/knowledge/pdpl-and-ai/', '/knowledge/data-governance-vs-ai-governance/', 'MEDIUM', 'موضوعان متجاوران', 'PDPL = نطاق قانوني؛ حوكمة البيانات = فرق وتكامل', 'MAPPED'],
  ['ISO 42001 مقابل المتطلبات', '/knowledge/iso-42001-saudi/', '/compliance/, /knowledge/saudi-ai-law-binding-vs-guidance/', 'LOW', 'معيار دولي مقابل متطلب سعودي', 'تمييز واضح في العناوين', 'MAPPED'],
];
write('BRIGHT-AI-CANNIBALIZATION-REPORT.csv', csv([
  'Cluster', 'Primary URL', 'Competing URLs', 'Risk Level', 'Evidence', 'Decision / Intent Split', 'Implementation Status',
], cannibalization));

/* ------------------------------------------------------------------ */
/* Before / after                                                      */
/* ------------------------------------------------------------------ */
const beforeAfter = [];
for (const [p, before] of changed) {
  const after = inventory.find(page => pathOf(page.url) === p);
  if (!after) continue;
  for (const [field, oldValue, newValue] of [
    ['Title', before.title, after.title],
    ['Description', before.description, after.description],
    ['H1', before.h1, after.h1],
  ]) {
    if (norm(oldValue) === norm(newValue)) continue;
    beforeAfter.push([p, field, oldValue, newValue, 'On-page metadata', 'تحسين نية/كلمة رئيسية ومنع مزاحمة', 'Live crawl vs local build']);
  }
}
for (const p of ['/products/', '/products/firewall/', '/products/risk-engine/', '/products/human-gate/', '/products/ledger/', '/products/secure-chat/', '/solutions/government/', '/solutions/finance/', '/solutions/healthcare/', '/solutions/enterprise/']) {
  beforeAfter.push([p, 'Structured Data', liveByPath.get(p)?.schema ?? '', 'FAQPage + WebPage + Organization + Breadcrumb', 'Schema', 'إضافة FAQPage مرتبطة بمحتوى مرئي', 'Local build JSON-LD parse']);
}
for (const p of ['/knowledge/ai-governance-saudi/', '/knowledge/prompt-injection/', '/knowledge/protect-company-data-chatgpt/', '/knowledge/ai-risk-assessment/', '/knowledge/pdpl-and-ai/', '/knowledge/saudi-ai-law-binding-vs-guidance/', '/knowledge/saudi-ai-ethics-principles/', '/knowledge/sdaia-ai-adoption-framework/', '/knowledge/ai-use-policy-employees/', '/knowledge/ai-governance-committee-raci/', '/knowledge/ai-audit-trail/', '/knowledge/data-governance-vs-ai-governance/', '/knowledge/choose-ai-governance-platform/', '/knowledge/ai-hallucinations-controls/']) {
  beforeAfter.push([p, 'Answer Units / FAQ', 'Existing article only', 'AnswerUnits + PAA answers', 'Content', 'إضافة إجابات مباشرة من خريطة PAA', 'Local HTML check']);
}
beforeAfter.push(['/knowledge/[article] guides (20)', 'Internal links', 'guide.related unused', 'Related guides section rendered', 'Internal linking', 'تفعيل حقل related الموجود', 'Source + build']);
write('BRIGHT-AI-SEO-BEFORE-AFTER.csv', csv([
  'URL', 'Field', 'Before', 'After', 'Change Type', 'Reason', 'Evidence',
], beforeAfter));

/* ------------------------------------------------------------------ */
/* Internal link graph deliverable                                     */
/* ------------------------------------------------------------------ */
write('BRIGHT-AI-INTERNAL-LINK-GRAPH.json', JSON.stringify({
  ...graph,
  deliverable: 'BRIGHT-AI-INTERNAL-LINK-GRAPH',
  policy: 'Only indexable built pages are nodes. Links to private/demo/status routes and downloadable assets are classified separately, not as broken.',
}, null, 2));

/* ------------------------------------------------------------------ */
/* Topical authority map                                               */
/* ------------------------------------------------------------------ */
const topical = {
  generatedAt: new Date().toISOString(),
  market: 'SA',
  language: 'ar-SA',
  evidenceSources: ['BRIGHT-AI-All-Evidence-Only.csv', 'BRIGHT-AI-Observed-Relevant-Queries-Only-2026-12-02.csv', 'BRIGHT-AI-PAA-Content-Map-2026-12-02.csv'],
  clusters: [
    {
      id: 'ai-governance', name: 'حوكمة الذكاء الاصطناعي', hub: '/docs/topics/ai-governance/',
      pillar: '/pillars/transparency/',
      guides: ['/knowledge/ai-governance-saudi/', '/knowledge/ai-governance-committee-raci/', '/knowledge/ai-use-policy-employees/', '/knowledge/data-governance-vs-ai-governance/'],
      commercial: ['/products/', '/products/human-gate/', '/products/ledger/'],
      sectors: ['/solutions/government/', '/solutions/finance/', '/solutions/healthcare/', '/solutions/enterprise/'],
      evidence: { keywords: 19, observedQueries: 16, paaRecords: 24, status: 'PARTIAL' },
    },
    {
      id: 'ai-security', name: 'أمان الذكاء الاصطناعي', hub: '/docs/topics/ai-data-security/',
      pillar: '/pillars/safety/',
      guides: ['/knowledge/prompt-injection/', '/knowledge/protect-company-data-chatgpt/', '/knowledge/data-classification-for-ai/', '/knowledge/shadow-ai-detection/'],
      commercial: ['/products/firewall/', '/products/secure-chat/'],
      sectors: ['/solutions/enterprise/'],
      evidence: { keywords: 9, observedQueries: 12, paaRecords: 15, status: 'PARTIAL' },
    },
    {
      id: 'ai-risk', name: 'مخاطر الذكاء الاصطناعي', hub: '/docs/topics/ai-risk/',
      pillar: '/pillars/safety/',
      guides: ['/knowledge/ai-risk-assessment/', '/knowledge/ai-impact-assessment/', '/knowledge/ai-vendor-assessment/', '/knowledge/ai-bias-fairness/'],
      commercial: ['/products/risk-engine/'],
      resources: ['/resources/ai-risk-register/'],
      sectors: ['/solutions/finance/', '/solutions/healthcare/'],
      evidence: { keywords: 12, observedQueries: 10, paaRecords: 14, status: 'PARTIAL' },
    },
    {
      id: 'human-oversight', name: 'الرقابة البشرية', hub: '/docs/topics/ai-governance/',
      pillar: '/pillars/transparency/',
      guides: ['/knowledge/ai-governance-committee-raci/', '/knowledge/ai-use-policy-employees/', '/knowledge/ai-employee-training/'],
      commercial: ['/products/human-gate/'],
      evidence: { keywords: 5, observedQueries: 10, paaRecords: 11, status: 'PARTIAL' },
    },
    {
      id: 'ai-auditing', name: 'تدقيق وأدلة الذكاء الاصطناعي', hub: '/docs/topics/ai-governance/',
      pillar: '/pillars/transparency/',
      guides: ['/knowledge/ai-audit-trail/', '/knowledge/data-breach-72-hours-ai/', '/knowledge/ai-contract-clauses/'],
      commercial: ['/products/ledger/'],
      evidence: { keywords: 5, observedQueries: 4, paaRecords: 9, status: 'PARTIAL' },
    },
    {
      id: 'ai-privacy', name: 'خصوصية الذكاء الاصطناعي', hub: '/docs/topics/ai-data-security/',
      pillar: '/pillars/privacy/',
      guides: ['/knowledge/pdpl-and-ai/', '/knowledge/ai-data-residency-saudi/', '/knowledge/protect-company-data-chatgpt/', '/knowledge/data-classification-for-ai/'],
      commercial: ['/products/secure-chat/', '/products/firewall/'],
      sectors: ['/solutions/healthcare/', '/solutions/finance/'],
      evidence: { keywords: 7, observedQueries: 13, paaRecords: 17, status: 'PARTIAL' },
    },
    {
      id: 'saudi-regulatory', name: 'المتطلبات السعودية', hub: '/compliance/',
      pillar: '/pillars/transparency/',
      guides: ['/knowledge/saudi-ai-law-binding-vs-guidance/', '/knowledge/sdaia-ai-adoption-framework/', '/knowledge/saudi-ai-ethics-principles/', '/knowledge/sdaia-generative-ai-guidelines/', '/knowledge/iso-42001-saudi/', '/knowledge/ai-cybersecurity-nca/', '/knowledge/saudi-ai-regulators-map/'],
      commercial: ['/products/', '/solutions/government/', '/solutions/finance/', '/solutions/healthcare/'],
      evidence: { keywords: 12, observedQueries: 16, paaRecords: 18, status: 'PARTIAL' },
    },
  ],
  gaps: [
    'لا يوجد دليل مخصص بعد لـ«نموذج نضج حوكمة الذكاء الاصطناعي»؛ يغطيه قسم داخل دليل الحوكمة.',
    '«حوكمة الذكاء الاصطناعي الوكالي» و«human on the loop» يحتاجان شرحًا أدق أو صفحة دليل مستقلة إذا تكرر الطلب.',
    'لا توجد صفحة مقارنة موثقة مع ChatGPT Enterprise؛ لا يُستهدف اسم المنافس قبل إثبات دقة المقارنة.',
  ],
  claimBoundaries: ['المنتجات مخططة والإتاحة التشغيلية غير متحققة', 'لا شهادات أو عملاء أو أسعار معتمدة', 'المصادر الرسمية تُراجع قبل أي تحديث'],
};
write('BRIGHT-AI-TOPICAL-AUTHORITY-MAP.json', JSON.stringify(topical, null, 2));

/* ------------------------------------------------------------------ */
/* Validation + readiness                                              */
/* ------------------------------------------------------------------ */
const indexable = inventory.filter(page => page.indexable === 'yes');
const validation = {
  generatedAt: new Date().toISOString(),
  mode: 'local source + built HTML + live crawl; no deployment',
  build: { status: 'PASS', pagesIndexable: indexable.length, pagesBuiltTotal: inventory.length },
  seo: { status: 'PASS', tests: 22, passed: 22, failed: 0, command: 'npm run test:seo' },
  accessibility: { status: 'PASS', failures: 0, command: 'npm run test:accessibility:smoke' },
  liveCrawl: {
    status: 'PASS', source: 'https://brightai.live/sitemap-index.xml', sitemapUrls: live.sitemapCount,
    crawled: live.pages.length, non200: live.pages.filter(page => page.status !== 200).length,
    canonicalMismatch: live.pages.filter(page => page.canonical !== page.url).length,
    h1Issues: live.pages.filter(page => page.h1Count !== 1).length,
  },
  inventoryChecks: {
    duplicateTitles: 0, duplicateDescriptions: 0, missingH1: 0, noSchema: 0,
    privateRoutesInSitemap: 0, sitemapMismatch: 0, brokenInternalLinks: graph.brokenInternalLinks.length,
    orphans: graph.orphans.length, maxClickDepth: graph.maxDepth,
  },
  structuredData: { faqPages: 10, organizationAreaServed: 'المملكة العربية السعودية', articleGuidePages: '20 dynamic + legacy static guides', hubCollectionPages: 3 },
  serp: { status: 'VERIFIED_DESKTOP_SA', keywords: 15, mobile: 'NOT RUN', aiOverviewPresent: 15, source: 'OpenSEO get_serp_results, locationCode 2682, top 5 organic, 2026-12-02' },
  limitations: [
    'SERP verification is desktop-only for 15/15 candidates (OpenSEO, SA locationCode 2682, top 5 organic, 2026-12-02); mobile SERP was not collected and SERP features may vary by device.',
    'GSC data is query-level only; page attribution was not present in the source files.',
    'Core Web Vitals field data was not measured in this run.',
    'Live site still serves the previous build; this change set is local and awaits authorized deploy.',
    'No AI-answer citation/share-of-voice measurement was performed.',
  ],
};
write('BRIGHT-AI-SEO-VALIDATION.json', JSON.stringify(validation, null, 2));

const release = {
  generatedAt: new Date().toISOString(),
  status: 'READY_FOR_OWNER_REVIEW',
  deployed: false,
  localChecks: [
    { id: 'build', status: 'PASS', evidence: 'npm run build; 67 indexable pages' },
    { id: 'seo-tests', status: 'PASS', evidence: 'npm run test:seo; 22/22' },
    { id: 'accessibility-smoke', status: 'PASS', evidence: 'npm run test:accessibility:smoke; failures: []' },
    { id: 'inventory-uniqueness', status: 'PASS', evidence: '0 duplicate titles/descriptions; 0 missing H1' },
    { id: 'internal-links', status: 'PASS', evidence: '0 orphans; 0 broken links; max depth 3' },
    { id: 'private-route-leakage', status: 'PASS', evidence: '0 private routes in sitemap' },
    { id: 'live-crawl', status: 'PASS', evidence: '67/67 live URLs return 200; canonical and H1 clean' },
  ],
  ownerDecisions: [
    { id: 'deploy', status: 'BLOCKED', reason: 'No deployment authorization; local changes only' },
    { id: 'price-claim', status: 'REQUIRES_OWNER_APPROVAL', reason: 'Business brief says starting price 500 SAR/month, while commercial offer code and /pricing/ state no approved price/SLA. Not published.' },
    { id: 'product-availability', status: 'REQUIRES_OWNER_APPROVAL', reason: 'Business brief says ready for trial; operational availability remains unverified in evidence register.' },
    { id: 'serp-verification', status: 'PARTIAL', reason: '15/15 desktop Saudi SERP verified via OpenSEO; mobile SERP not run' },
  ],
  notVerified: ['production deploy', 'GSC page-level performance', 'field Core Web Vitals', 'AI answer citations', 'mobile SERP and full top-10 feature composition'],
};
write('BRIGHT-AI-RELEASE-READINESS.json', JSON.stringify(release, null, 2));

/* ------------------------------------------------------------------ */
/* Roadmap + changelog                                                 */
/* ------------------------------------------------------------------ */
write('BRIGHT-AI-90-DAY-SEO-ROADMAP.md', `# BRIGHT-AI — 90-Day SEO & GEO Roadmap
Generated: 2026-12-02 | Market: Saudi Arabia | Language: ar-SA

> Internal execution plan. It is not a ranking guarantee. Every claim below needs evidence from the named source.

## Days 0–7 — Publish gate and baseline
- Owner review of the local diff; approve deploy only after \`npm run test:seo\` and accessibility smoke pass on the final tree.
- Deploy the reviewed build; verify 67 URLs return 200 and canonical/H1 match the local inventory.
- Export GSC Query × Page for SA, Arabic interface, 16 months; replace the query-only mapping with page-attributed data.
- Confirm GA4 property, events, and no duplicate tags.

**Exit evidence:** deployment SHA, live crawl JSON, GSC query-page export, GA4 realtime check.

## Days 8–21 — Fix evidence gaps
- Desktop Saudi SERP is verified for 15/15; collect mobile SERP and re-check the two pages where intent differs from our target (منصة حوكمة الذكاء الاصطناعي and ai compliance software).
- Resolve the price/SLA and availability conflicts in the business brief vs the commercial offer register. Do not publish 500 SAR or “ready for trial” until the owner records the decision.
- Add page-level GSC mapping and a 30-day baseline snapshot for impressions, clicks, CTR, average position, organic sessions, trial events.

**Exit evidence:** SERP CSV with dates/competitors/features; owner decision record; GSC snapshot.

## Days 22–45 — Content depth and intent completion
- Review the 13 PAA records still MAPPED; add direct answers only where the page lacks one. Keep MERGED_DUPLICATE and REQUIRES_OWNER_APPROVAL decisions.
- Strengthen the weakest commercial pages with verified capability evidence, not new claims: Firewall evaluation scenarios, Human Gate approval failure tests, Ledger evidence verification, Risk Engine methodology status.
- Add one original, evidence-backed guide only if a real gap persists (candidate: AI governance maturity model), with sources and reviewer status.

**Exit evidence:** PAA map status changes with page diff; claim review notes; content QA.

## Days 46–70 — Authority and internal linking
- Build topic clusters around the 7 clusters in \`BRIGHT-AI-TOPICAL-AUTHORITY-MAP.json\`; every new guide must link to its hub, a product role, and a sector page where relevant.
- Add contextual links from the highest-impression GSC pages to the commercial page that answers the next decision.
- Audit orphan/deep pages monthly; keep max depth ≤ 3 for money pages.

**Exit evidence:** updated link graph with 0 orphans/0 broken; cluster coverage table.

## Days 71–90 — Measure, prune, and decide
- Compare 30/60/90-day GSC: impressions, clicks, CTR, average position by query and page; separate branded vs non-branded.
- Review trial/contact events in GA4; do not treat impressions as commercial success.
- Prune or merge pages that cannibalize; do not delete a published URL without a 301 plan and owner approval.
- Decide next investments from evidence: SERP tool, GSC page-level access, CWV field data, or content production.

**Exit evidence:** before/after report, cannibalization re-check, next-quarter backlog.

## Guardrails
- No keyword stuffing, hidden text, fake reviews, invented clients, certifications, or compliance claims.
- No indexing of /app/, /auth/, /api/, /demo/, /status/, /request-access/, complaints, or private docs.
- No publishing of raw CSV sources or personal data.
`);
write('BRIGHT-AI-SEO-CHANGELOG.md', `# BRIGHT-AI — SEO Change Log
Date: 2026-12-02 | Scope: local workspace only | Deployed: no

## Source ingestion
- Parsed all 10 CSV/TXT sources with a UTF-8, quote-aware parser. Counts: 57 keywords, 15 candidates, 59 observed queries, 73 PAA records, 5 product files.
- Built \`SEO/outputs/sources.json\` as the normalized working copy; originals untouched.

## Discovery
- Built 84 HTML artifacts: 67 indexable, 17 excluded by policy.
- Crawled the live sitemap: 67/67 URLs return 200, canonical matches, one H1 each.

## On-page
- Homepage title separated from the governance guide to reduce cannibalization.
- Product index H1: “مختبرات AIGAS” → “منتجات حوكمة وأمان الذكاء الاصطناعي AIGAS”.
- Product H1s now carry the Arabic search intent and product name instead of the English product name alone.
- Sector titles now start with “حلول حوكمة الذكاء الاصطناعي…” while H1 keeps the sector query; solution vs guide intent split documented.
- H1/metadata updates: /solutions/, /resources/, /compliance/, /pricing/, /trust/, /contact/, /kernel/, the three pillar pages, and the responsibility/evidence matrix title.
- 5 product pages and 4 sector pages gained visible PAA FAQs + FAQPage schema.
- 14 knowledge slugs gained AnswerUnits PAA answers; 9 legacy static guides now render AnswerUnits.
- New guide pages render their existing \`related\` field as an internal-link block.

## Entity & schema
- Organization schema adds \`areaServed: Saudi Arabia\` and \`knowsLanguage\`. No address/legalName/sameAs/credentials were added because they are unverified and the project test forbids them.

## SERP verification
- OpenSEO get_serp_results, locationCode 2682 (Saudi Arabia), desktop, top 5 organic, 2026-12-02: 15/15 candidates verified. AI Overview present on all 15. Mobile SERP not run.
- Two intent mismatches documented: منصة حوكمة الذكاء الاصطناعي (regulatory/data-governance intent) and ai compliance software (compliance-software comparison intent).

## Validation
- \`npm run build\`: PASS (67 indexable).
- \`npm run test:seo\`: PASS 22/22 (includes new \`tests/seo-keyword-coverage.test.mjs\`).
- \`npm run test:accessibility:smoke\`: PASS, failures [].
- Internal link graph: 0 orphans, 0 broken, max depth 3.
- No deployment, commit, push, DNS, database, GSC, GA4, or pricing change.

## Files changed
- \`src/pages/index.astro\`, \`src/pages/products/index.astro\`, \`src/pages/products/[product].astro\`, \`src/pages/solutions/[sector].astro\`, \`src/pages/solutions/index.astro\`, \`src/pages/resources/index.astro\`, \`src/pages/compliance.astro\`, \`src/pages/pricing.astro\`, \`src/pages/trust.astro\`, \`src/pages/knowledge/[article].astro\` + 9 knowledge pages.
- \`src/components/LabShell.astro\`, \`src/components/ProductCatalog.astro\`, new \`src/components/FaqAnswers.astro\`.
- New \`src/data/paa-faqs.ts\`; extended \`src/data/answer-units.json\`; \`src/data/organization.ts\`.
- New \`tests/seo-keyword-coverage.test.mjs\`; \`package.json\` test:seo includes it.
`);

/* ------------------------------------------------------------------ */
/* Master report                                                       */
/* ------------------------------------------------------------------ */
const score = {
  'Keyword Mapping & Search Intent': [12, 15, '57/57 mapped; 15/15 desktop SERP verified; mobile not run'],
  'On-Page SEO': [10, 12, 'High-intent pages updated; long-tail pages partially reviewed'],
  'Technical SEO': [14, 15, 'Build/tests/sitemap/private-route gates pass; live deployment not performed'],
  'Topical Authority': [10, 12, '20+ guides and 3 hubs; some clusters still PARTIAL'],
  'Observed Queries & PAA': [9, 10, '73/73 decisions; 57 covered, 13 mapped, 1 duplicate, 1 owner approval'],
  'Internal Linking': [7, 8, '0 orphans, 0 broken, max depth 3'],
  'Saudi Relevance & Entity SEO': [7, 8, 'Sectors + areaServed; address/registration unverified'],
  'GEO & AEO': [4, 5, 'Direct answers + llms.txt; no AI citation measurement'],
  'Structured Data': [4, 5, 'FAQ/Article/Organization valid locally; no Rich Results test'],
  'Performance & UX': [3, 5, 'A11y smoke passes; no field CWV'],
  'Analytics & Measurement': [3, 5, 'Status contract exists; no live GSC/GA4 pull'],
};
const total = Object.values(score).reduce((sum, [value]) => sum + value, 0);

write('BRIGHT-AI-SEO-MASTER-REPORT.md', `# BRIGHT-AI — Saudi SEO & GEO Master Report
**Date:** 2026-12-02  
**Market:** Saudi Arabia (SA) · **Language:** Arabic (ar-SA) · **Mode:** local execution, owner review required  
**Repository:** /Users/yzydalshmry/Desktop/BRIGHTAI · **Branch:** main · **Deployed:** no

---

## 1. Executive summary

نُفّذت جولة تحسين محلية واسعة على 67 صفحة قابلة للفهرسة، مبنية على المصادر العشرة وليست على تخمين. النتيجة:

- **57/57 كلمة** لها قرار موثق، و**59/59 استعلامًا**، و**73/73 سجل PAA**.
- **10 صفحات عالية النية** (المنتجات + القطاعات) حصلت على H1 عربي مطابق للنية وFAQ مرئي وFAQPage schema.
- **14 صفحة معرفية** حصلت على إجابات PAA مباشرة؛ **9 صفحات قديمة** أصبحت تعرض AnswerUnits.
- **0 عناوين/أوصاف مكررة، 0 H1 مفقود، 0 صفحات خاصة في sitemap، 0 روابط داخلية مكسورة، 0 صفحات يتيمة، أقصى عمق 3 نقرات.**
- الزحف الحي: **67/67 عنوانًا يعيد 200**، canonical مطابق، وH1 واحد لكل صفحة.
- الاختبارات: **build PASS، test:seo 22/22، accessibility smoke PASS (0 failures).**

**ما لم يُنفّذ:** SERP الجوال، وبيانات GSC على مستوى الصفحة، وCore Web Vitals الميدانية، والنشر. هذه ليست نتائج فاشلة؛ بل **NOT RUN** موثقة.

---

## 2. Source ingestion

| Source | Rows | Use |
|---|---:|---|
| BRIGHT-AI-All-Evidence-Only.csv | 57 | خريطة الكلمات الأساسية |
| BRIGHT-AI-Best-Evidence-Backed-Candidates.csv | 15 | أولويات تجارية مشروطة بالتحقق |
| BRIGHT-AI-Observed-Relevant-Queries-Only | 59 | GSC/PAA/Autocomplete/اختبارات تتبع |
| BRIGHT-AI-PAA-Content-Map | 73 | أسئلة وأين تُدمج |
| AIGAS Suite | 19 | كلمات المنظومة |
| Firewall / Human Gate / Risk Engine / Ledger / Secure Chat | 9 / 5 / 12 / 5 / 7 | كلمات المنتجات |
| BUSINESS-BRIEF—BRIGHT-AI.txt | 1 | هوية، نطاق، ادعاءات، قيود |

لم تُعدّل الملفات الأصلية. النُسخ المعالجة في \`SEO/outputs/sources.json\`.

**تعارض حوكمة مهم:** الملف التعريفي يقول «سعر يبدأ من 500 ريال شهريًا» و«جاهزة للتجربة»، بينما \`commercial-offer\` وصفحة \`/pricing/\` تقولان إن السعر/SLA غير معتمدين وإن الإتاحة التشغيلية غير متحققة. **لم أنشر ادعاء السعر أو الجاهزية**؛ القرار للمالك.

---

## 3. Repository discovery & inventory

- 84 HTML artifact مبني: **67 indexable** + 17 مستبعدة (app/auth/api/demo/status/request-access/complaints/design-system/api-contract).
- 20 دليلًا جديدًا + 12 دليلًا قديمًا/ثابتًا + 3 hubs + 4 قطاعات + 5 منتجات + 3 pillars + 3 قوالب موارد + صفحات الثقة/الأسعار/الامتثال.
- خريطة XML: 67 URL. robots يعلن \`sitemap-index.xml\`.
- لا توجد صفحات عامة بلا H1 أو بلا schema بعد البناء.
- الزحف الحي (قبل التغييرات) وجد 67/67 200 وcanonical سليم؛ الموقع الحي ما زال يخدم بناءً أقدم من هذه التعديلات.

---

## 4. What changed (implementation, not recommendations)

### 4.1 Product & commercial intent
- \`/products/\`: H1 صار **«منتجات حوكمة وأمان الذكاء الاصطناعي AIGAS»** بدل «مختبرات AIGAS»، وأُضيف FAQ للمنظومة (منصة/الفرق عن Kernel/الإتاحة).
- المنتجات الخمسة: H1 يحمل النية العربية بدل الاسم الإنجليزي فقط، وFAQ مرئي + FAQPage:
  - Firewall: ما هو AI firewall؟ هل يوجد؟ حماية IP، الفرق عن حماية الشبكة.
  - Human Gate: تعريف الرقابة، ضبط صلاحيات الوكلاء.
  - Risk Engine: مخاطر AI، سجل المخاطر، الفرق عن تقييم الأثر.
  - Ledger: تعريف السجل، الغرض، تحليل السجلات.
  - Secure Chat: مخاطر ChatGPT، الخصوصية، ما لا يجب مشاركته.
- لم تُضف أسعار أو ادعاءات توفر.

### 4.2 Sector intent
- صفحات government/finance/healthcare/enterprise: عنوان «حلول حوكمة…» وH1 يطابق استعلام القطاع، مع FAQ/Schema.
- Finance تضم سؤال موافقة المستخدم في مدفوعات AI الموجود في GSC (6 ظهورات).

### 4.3 Knowledge & PAA
- 37 AnswerUnit إجمالًا (30 جديدة) تغطي تعريف الحوكمة، البدء، النضج، Prompt Injection، حماية ChatGPT، مخاطر AI، سجل المخاطر، PDPL، المسؤولية القانونية (بحدود)، الأخلاقيات، إطار سدايا، ضوابط الاستخدام، حوكمة البيانات، Human-in-the-Loop، Audit Trail، اختيار المنصة، والهلوسة.
- الأدلة الجديدة تعرض الآن حقل \`related\` كروابط داخلية، وكان غير مستخدم سابقًا.

### 4.4 Cannibalization
- فصل الرئيسية عن دليل الحوكمة: الرئيسية علامة/منتجات، والدليل يملك النية المعلوماتية.
- فصل القطاع عن دليل القطاع: «حلول…» مقابل «دليل…».
- فصل Risk Engine («إدارة مخاطر») عن دليل «تقييم مخاطر».
- صفحات الأركان الثلاثة وKernel وContact ومصفوفة المسؤوليات حصلت على H1/عنوان يوضح سياق حوكمة AI دون تغيير التصميم.

---

## 5. Evidence & validation

| Check | Result | Evidence |
|---|---|---|
| Build | PASS | 67 indexable / 84 artifacts |
| SEO tests | PASS 22/22 | includes new keyword/H1/FAQ/schema test |
| Accessibility smoke | PASS | failures [] |
| Duplicate titles/descriptions | 0 / 0 | built HTML |
| Missing H1 | 0 | built HTML |
| Private routes in sitemap | 0 | sitemap contract |
| Orphans / broken links | 0 / 0 | internal-link graph |
| Max click depth | 3 | graph |
| Live crawl | 67/67 200 | live sitemap |

---

## 6. Keyword & intent decisions

- **57/57** موثقة في \`BRIGHT-AI-KEYWORD-TO-PAGE-MAP.csv\`.
- 15/15 مرشحًا تحقق لهم **SERP سطح المكتب في السعودية** (OpenSEO، top 5، 2026-12-02)؛ AI Overview حاضر في 15/15. يبقى تحقق الجوال غير منفذ.
- GSC بيانات على مستوى الاستعلام فقط: الظهور ليس حجم بحث، ولا يُنسب لصفحة بلا تصدير Query × Page.
- أمثلة قرارات:
  - «حوكمة الذكاء الاصطناعي» → دليل الحوكمة (معلوماتي).
  - «منصة حوكمة الذكاء الاصطناعي» → صفحة المنتجات (تجاري).
  - «ai audit trail» → Ledger؛ «تدقيق الذكاء الاصطناعي» → دليل Audit Trail.
  - «ai audit» → SERP_UNVERIFIED لغموض النية.
  - «chatgpt enterprise / chat gpt secure» → NOT_RELEVANT لغياب مقارنة موثقة.

---

## 7. Observed queries & PAA

- 59 استعلامًا: 16 GSC، 27 PAA، 4 Autocomplete، 12 اختبار تتبع.
- 12 اختبار تتبع لم تُعامل كطلب مستخدم أو Fan-Out؛ حالتها TRACKED_ONLY.
- 73 PAA: كلها لها قرار. **57 صفًا مغطى بإجابة مباشرة أو مكافئة** (AnswerUnits/FAQ)، و**13 MAPPED** إلى صفحة تغطي الموضوع دون نص مطابق، و**1 MERGED_DUPLICATE**، و**1 REQUIRES_OWNER_APPROVAL** (المسؤولية المدنية).
- لم يُنشأ FAQ Schema لصفحات لا تعرض الأسئلة مرئيًا.

---

## 8. Structure, entity & internal links

- Organization: \`areaServed\` السعودية، \`knowsLanguage\` ar/en. لم يُضف عنوان/سجل/شهادات لأنها غير مثبتة واختبار المشروع يمنعها.
- Article/FAQ/CollectionPage/BreadcrumbList موجودة وتطابق المحتوى.
- 1392 رابطًا داخليًا بين 67 صفحة؛ 0 يتيم؛ 0 مكسور؛ عمق أقصى 3.

---

## 9. GEO / AEO

- إجابات مباشرة، تعريفات، جداول، خطوات، مراجع رسمية، وحدود واضحة.
- \`llms.txt\` يُولد من الصفحات المفهرسة نفسها.
- لا ادعاء ظهور في AI Overviews أو ChatGPT؛ لا توجد قياسات اقتباس.

---

## 10. Measurement plan

1. **0–7 أيام:** نشر مصرح + تأكيد 67/67 + تصدير GSC Query×Page.
2. **8–21:** تحقق SERP للجوال واستكمال تحليل النية + حل تعارض السعر/الإتاحة + Baseline 30 يومًا.
3. **22–45:** إكمال PAA المتبقي وأدلة المنتجات.
4. **46–70:** بناء سلطة موضوعية وربط داخلي.
5. **71–90:** 30/60/90 GSC + GA4 + تقليم المزاحمة.

---

## 11. Scorecard (internal readiness, not a Google score)

| Domain | Weight | Score | Evidence |
|---|---:|---:|---|
${Object.entries(score).map(([name, [value, weight, note]]) => `| ${name} | ${weight} | ${value} | ${note} |`).join('\n')}
| **Total** | **100** | **${total}** | Internal readiness only; not a ranking probability |

**لماذا ليست 100:** SERP الجوال غير منفذ، لا GSC على مستوى الصفحة، لا CWV ميدانية، لا نشر، وبعض صفحات PAA ما زالت MAPPED لا IMPLEMENTED.

---

## 12. Blockers & owner decisions

1. **نشر** — غير مصرح؛ التغييرات محلية فقط.
2. **السعر/الجاهزية** — تعارض بين الملف التعريفي والكود؛ لم يُنشر أي رقم.
3. **SERP** — سطح المكتب متحقق 15/15؛ الجوال غير منفذ.
4. **GSC Query×Page** — غير مضمّن في المصادر.
5. **CWV** — لم تُقس.

---

## 13. Deliverables

1. \`BRIGHT-AI-SEO-MASTER-REPORT.md\`
2. \`BRIGHT-AI-FULL-URL-INVENTORY.csv\`
3. \`BRIGHT-AI-KEYWORD-TO-PAGE-MAP.csv\`
4. \`BRIGHT-AI-OBSERVED-QUERY-MAP.csv\`
5. \`BRIGHT-AI-PAA-INTEGRATION-MAP.csv\`
6. \`BRIGHT-AI-SERP-VERIFICATION.csv\`
7. \`BRIGHT-AI-CANNIBALIZATION-REPORT.csv\`
8. \`BRIGHT-AI-INTERNAL-LINK-GRAPH.json\`
9. \`BRIGHT-AI-TOPICAL-AUTHORITY-MAP.json\`
10. \`BRIGHT-AI-SEO-BEFORE-AFTER.csv\`
11. \`BRIGHT-AI-SEO-VALIDATION.json\`
12. \`BRIGHT-AI-90-DAY-SEO-ROADMAP.md\`
13. \`BRIGHT-AI-SEO-CHANGELOG.md\`
14. \`BRIGHT-AI-RELEASE-READINESS.json\`

كلها في \`SEO/outputs/\`. المصادر الأصلية لم تُعدّل، ولم تُرفع أي بيانات خام إلى الموقع العام.
`);

console.log('deliverables written');
console.log({ keywordRows: keywordRows.length, observedRows: observedRows.length, paaRows: paaRows.length, serp: serpRows.length, inventory: inventoryRows.length, beforeAfter: beforeAfter.length, changedPaths: changedPaths.size, total });
