# الأدلة الخارجية — تدقيق SEO/AEO/GEO لـBRIGHTAI

**تاريخ اللقطة:** 2026-12-21 (+03)؛ البيانات مبنية على نتائج الأدوات المذكورة أدناه، وليست فحصًا إنتاجيًا كاملًا.

## 1) Google Search Console عبر ChatSEO

- **الخاصية:** `sc-domain:brightai.live`؛ Search type `Web` فقط.
- **مصدر القراءة:** ChatSEO conversation `b7645ede-ff1c-4c0d-9df9-e7ffe93dde79`, request message `EJCFkL583W9psMps`, returned message `WJeELVMdNu7OFOJV`. استرجع من أدوات GSC: `gscGetSitePerformance`, `gscGetTopPages`, `gscGetTopQueries`, `gscGetPageReport`, `sitemapSearchPages`. لا Actions أو brief/article أُنشئ.
- **الفترة الحالية:** 2026-09-21–2026-12-19؛ **المقارنة:** 2026-06-23–2026-09-20؛ أداة GSC نبّهت أن البيانات بعد 2026-12-17 حديثة وقابلة للتغير.

### الموقع والسعودية

| النطاق | الفترة الحالية: Clicks / Impressions / CTR / Avg position | المقارنة |
|---|---|---|
| الموقع | 40 / 2,888 / 1.39% / 15.1 | 0 / 94 / 0% / 13.4 |
| السعودية (SAU) | 13 / 1,708 / 0.76% / 17.4 | 0 / 25 / 0% / 36.8 |

تقسيم الموقع وفق تقرير ChatSEO: Non-brand ‏7 clicks و1,350 impressions وCTR ‏0.52% وترتيب 20.1؛ Brand ‏0 clicks و61 impressions و0% وترتيب 29.6؛ Unattributable ‏33 clicks و1,477 impressions وCTR ‏2.23% وترتيب غير متاح. المجهول = 82.5% من النقرات و51.1% من مرات الظهور. لذلك لا تنسب النقرات المجهولة لاستعلامات بعينها.

السعودية: صفوف الاستعلامات المعروفة إجمالًا 1 click و1,198 impressions وCTR ‏0.08% ومتوسط ترتيب 20.9؛ التقرير أظهر 10 من 67 استعلامًا فقط. من أعلى الاستعلامات السعودية المعروضة، وجميعها صفر clicks: «حوكمة الذكاء الاصطناعي للحكومات» 190 impressions / position 16.7؛ «حوكمة الذكاء الاصطناعي في المصارف» 164 / 14.9؛ «حوكمة الذكاء الاصطناعي للرعاية الصحية» 155 / 17.8؛ «تنفيذ حوكمة الذكاء الاصطناعي» 100 / 22.5؛ «استشارات حوكمة الذكاء الاصطناعي» 89 / 23.5. هذه عينة الـtop rows وليست كامل الاستعلامات.

### صفحات وأبعاد مهمة

| الصفحة | عالميًا: clicks / impressions / CTR / position | السعودية: clicks / impressions / CTR / position |
|---|---|---|
| `/solutions/enterprise/` | 0 / 67 / 0% / 5.8 | 0 / 32 / 0% / 5.7 |
| `/solutions/finance/` | 0 / 37 / 0% / 9.4 | 0 / 31 / 0% / 9.6 |
| `/knowledge/ai-governance-financial-sector/` | 0 / 23 / 0% / 8.8 | 0 / 12 / 0% / 12.1 |
| `/knowledge/ai-use-policy-employees/` | 0 / 16 / 0% / 8.8 | غير مُبلّغ عنها (لا تُعامل كصفر) |
| `/solutions/government-ai-governance/` | 2 / 371 / 0.54% / 20.0 | 0 / 284 / 0% / 20.7 |
| `/solutions/healthcare-ai-governance/` | 3 / 140 / 2.14% / 15.3 | 0 / 107 / 0% / 17.8 |
| `/solutions/manufacturing-ai-governance/` | 0 / 129 / 0% / 26.7 | 0 / 114 / 0% / 28.7 |
| `/kernel/` | 0 / 7 / 0% / 6.3 | غير مُبلّغ عنها |
| `/kernel/scenarios/` | 1 / 11 / 9.09% / 7.4 | غير مُبلّغ عنها |

الصفحات الأعلى ظهورًا الأخرى: `/hub/ai-governance/` 1/281، CTR ‏0.36%، position 23.6؛ `/solutions/banking-ai-governance/riyadh/` 0/188، position 17.8؛ `/solutions/ai-firewall/` 0/48، position 6.0. التقرير أعاد 20 من 201 صف صفحة عالميًا؛ الصفوف غير المعروضة مجهولة لا أصفار. مجموع impressions في صفوف صفحات GSC قد يتجاوز إجمالي الموقع لأن الانطباع الواحد يمكن أن يعرض أكثر من URL.

استعلامات التصنيع المنقولة في التقرير لا تطابق موضوع الصفحة: «حوكمة الذكاء الاصطناعي للحكومات» 56 impressions position 22.2 و«حوكمة الذكاء الاصطناعي» 37 impressions position 41.9؛ فلتر استعلامات Saudi على `manufacturing / التصنيع` أعاد صفر صفوف معروفة، مع وجود 114 impression للصفحة. هذا قد يكون intent-mapping/URL-state concern، لكنه لا يثبت السبب.

### حدود وقراءة صحيحة

- 1,477 impression و33 click غير منسوبة إلى نص استعلام في تقرير ChatSEO؛ هذا حجم إخفاء مهم.
- صفحات الاستعلامات المجهولة، Search appearance، Discover، Images، فهرسة URL Inspection، snippet texts، GA4 والتحويلات خارج التقرير.
- عدم وجود نتيجة صف أو dimension يعني «غير مُبلّغ عنه»، لا صفرًا مقاسًا. تغيّر الترتيب وحده لا يثبت سبب تغير CTR.
- صفحات مثل Government/Healthcare/Manufacturing في GSC تحمل slugs legacy تشبه المصادر المُحوّلة في `redirects.json` إلى الصفحات القطاعية الحالية؛ يجب ربطها بالـcanonical destination قبل نسبة النتائج إلى الصفحة الحالية.

## 2) Firecrawl — خريطة الموقع الحية

- **مصدر:** `firecrawl_map` على `https://brightai.live`, `includeSubdomains=false`, `ignoreQueryParameters=true`, `sitemap=include`, limit 500. **Map ID:** `01a29571-44fa-72fc-a1e0-b2c9f85972e6`.
- أعاد URLs مع عناوين/أوصاف ظاهرة؛ من الأمثلة: الصفحة الرئيسية «BRIGHTAI | حوكمة وأمان الذكاء الاصطناعي للمنشآت السعودية»؛ `/solutions/enterprise`؛ `/solutions/government`; `/solutions/manufacturing`; `/solutions/finance`; `/knowledge/ai-governance-saudi`; `/products`; `/pricing`; `/trust`; `/privacy`؛ إلى جانب ملفات resources وsitemap.
- من النصوص الظاهرة في العناوين/الأوصاف فقط (ليست إثباتًا لصحة المحتوى): صفحة LEAP تتضمن «أكبر حدث تقني عالمي» و«تمكّن كبرى الشركات والجهات الحكومية»؛ صفحة newsletter تقول «آلاف المختصين»؛ وصف `/solutions/ai-risk-classification/` يصف آلية تلقائية ودرجات خطورة. هذه claims تستلزم تحققًا من المصدر/الصفحة قبل استخدامها أو ترويجها؛ لا يُستنتج كونها كاذبة من map وحده.
- **زحف `firecrawl_crawl` الشامل:** بدأ لـ`https://brightai.live`، limit 120, maxConcurrency 3, sitemap include، formats markdown/links/images، لكن منفذ الجهاز انتهى بمهلة 300 ثانية ولم يُعد crawl ID أو المحتوى. رصيد Firecrawl قبل المحاولة 1,252 credits وبعدها 1,186؛ فرق 66 خلال النافذة التي تشمل map ومحاولة الزحف ولا يمكن نسبته لأحدهما بدقة لأن MCP لم يُرجع تكلفة عملية لكل نداء. لا تعاد محاولة الزحف الكامل بلا داعٍ.
- استجابة الخريطة ليست بيانًا بعدد الصفحات HTTP 200 ولا تكفي لإثبات حالة التحويلات أو محتوى كل صفحة؛ مقابلة قائمة map بـsitemap وroutes المحلي مطلوبة.

## 3) Ahrefs — لقطة مجانية

- `public-domain-rating-free`, target `brightai.live`, version `dr3`, 2026-12-21: `Domain Rating = 0.2`، مجاني (unitCost free). أُعيد الرابط للترخيص `http://ahrefs.com/legal/domain-rating-license`.
- خطة Ahrefs المرتبطة: Free، `api_add_ons=[]`، وحدات workspace = 0؛ لذلك لم تُستخدم أي API tool مدفوعة/مشروطة بـLite+، ولا تُستنتج أحجام الكلمات أو referring domains من DR وحده.

## حدود هذه اللقطة

هذه الأدلة خارجية منفصلة عن أدلة البناء المحلي والاختبارات. الاتصال المباشر من الجهاز إلى `brightai.live` فشل DNS في المحاولة المحلية السابقة. لم تُثبت هنا رموز HTTP الفعلية لكل route أو تقييم CWV ميداني أو Indexed status أو AI-engine citations.

## 4) توثيق Google Search Central

- توصي Google بإدراج canonical URLs المطلوبة للبحث في sitemap، لا كل aliases التي تؤدي للمحتوى نفسه؛ sitemap المحلي الحالي يسرد 69 صفحة canonical. [Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- توصي Google بعناوين واضحة ومختصرة ومميزة لكل صفحة، وتوضح أنه لا يوجد حد ثابت لطول `<title>` وأن Google قد يختار title link مختلفًا. [Title links](https://developers.google.com/search/docs/appearance/title-link)
- توضح Google أن AI Overviews وAI Mode مبنيان على أنظمة البحث المعتادة، وأن صفحات AI تحتاج شروط الفهرسة والأهلية المعتادة. كما تؤكد أن `llms.txt` والـspecial markup ليست مطلوبة لظهور Google Search أو AI، ولا تحسن ولا تضر ترتيب Google. [AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- أزالت Google توثيق FAQ rich results في يونيو 2026 بعد إيقاف ظهورها في نتائج Google ابتداءً من 7 مايو 2026؛ وجود FAQ structured data محليًا لا يعني ظهور rich result. [FAQ structured data changelog](https://developers.google.com/search/docs/appearance/structured-data/faqpage)
- يوضح تقرير Search Console أن الاستعلامات النادرة لا تظهر لحماية الخصوصية؛ هذا يتسق مع وجود بيانات أداء غير منسوبة لنص استعلام في لقطة ChatSEO. كما يوفّر Search Console تقريرًا منفصلًا لأداء ميزات البحث التوليدي عند توفّره للخاصية. [Performance report](https://support.google.com/webmasters/answer/7576553?hl=en) [Generative AI performance report](https://support.google.com/webmasters/answer/16984139)


### توضيحات موثقة من الصفحات الرسمية

- Sitemap: Google تنصح بقائمة canonical URL المطلوب ظهوره، وتوضح أن `<lastmod>` يُستخدم عندما يكون دقيقًا وقابلًا للتحقق: https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
- Title links: لا يوجد حد طول ثابت لعنوان `<title>`؛ المطلوب عنوان واضح، مختصر، مميز، بلا تكرار أو حشو: https://developers.google.com/search/docs/appearance/title-link
- AI search: Google تقول إن متطلبات SEO الأساسية والفهرسة هي الأساس لـAI Overviews/AI Mode؛ لا يلزم `llms.txt` أو markup خاص، وGoogle Search لا يستخدم الملف ولا يرفع أو يخفض الظهور بسببه: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- FAQ rich results: أُوقف عرضها في Google Search في 2026-05-07، وأزيل توثيقها في 2026-06: https://developers.google.com/search/docs/appearance/structured-data/faqpage
- Search Console: الاستعلامات النادرة لا تظهر لحماية الخصوصية، وSearch Console يوثق تقريرًا منفصلًا لأداء ميزات البحث التوليدي: https://support.google.com/webmasters/answer/7576553?hl=en ؛ https://support.google.com/webmasters/answer/16984139
