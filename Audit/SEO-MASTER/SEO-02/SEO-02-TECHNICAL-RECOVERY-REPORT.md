# SEO-02 — الاسترداد التقني وحماية الانحدار

**PARTIAL للمرحلة. PASS لقبول الشفرة محليًا.** أُغلقت 4 أسباب جذرية محليًا وبقيت صفر أخطاء مانعة في أمر القبول. القبول 25 PASS و5 PARTIAL. الإصدار الكامل ينتظر قبولًا مصادقًا مستقرًا. بقيت الأدلة الخام وحكم Soft 404 ومرور الزواحف الفعلية ونطاق scenario جزئية.

## مصدر القياس

- SHA المحلي وGitHub main وRender عند القياس `1f9c480de06db64ffeb844bf65b18a45ca442b35`. القياس وبعده على Node 22.23.5 وAstro 7.4.13 وNode adapter 11.1.14 بإخراج server، مع 83 عنوانًا مؤهلًا معروضًا مسبقًا. خادم Node المركزي ينفذ التحويلات والترويسات، وBaseLayout يبني Metadata وJSON‑LD، وسجل الصفحات يحدد الفهرسة والخريطة.
- SEO‑01 أسهم بـ637 سجلًا. اتخذنا لكل سجل تصنيف مسار رسمي أو تحويل أو نسخة سياقية أو إجراء أو مورد أو مسار محمي. وجدنا استجابة حالية أو تاريخية لـ616 من السجلات، واستثنينا 21 عنوان مصادقة من إرسال طلب حي جديد. القياس الجديد للإنتاج شمل 172 عنوانًا عامًا أو موردًا، منها 148 استجابة 200 و22 تحويلًا و404 لعنوان Firewall بالأحرف الكبيرة ولوسيط بريد Cloudflare.
- أعادت الصفحات الرسمية الـ83 في الإنتاج HTTP 200 مباشرة في الطلبات المقاسة. التغطية المحلية شملت HTML الأولي وChrome للصفحات نفسها. اكتشفت الروابط الفعلية كل صفحة عامة خلال ثلاث نقرات أو أقل من الرئيسية. تغيرت بعض الروابط بعد JavaScript في 25 صفحة؛ شمل فحص الوجهات تلك الروابط. راجع نتيجة `render` لمقارنة الروابط والنص والعناوين لكل صفحة.
- أخفق SEO‑01 في إرسال عنوانين عربيين بسبب عدم ترميز الفراغات والحروف. أعادا 301 بعد ترميز UTF‑8 في الإنتاج ومحليًا، ثم تحققت استجابة 200 للوجهتين محليًا.
- احتفظنا بملفات SEO‑01 الـ36. ملفات `evidence/` السبعة المذكورة في الفهرس غائبة من نسخة العمل. تتضمن ملفات CSV التفصيلية أدلة HTTP والمحتوى والروابط والتغطية التاريخية.

[الأساس المحلي](BASELINE-BEFORE.json) · [زحف الإنتاج](PRODUCTION-HTTP.json) · [جرد 637 مسارًا](ROUTE-VALIDATION.csv) · [حفظ ملفات SEO-01](SEO-01-PRESERVATION.json)

## إصلاحات المصدر

1. يطبع الخادم حالة الأحرف للمسارات المسجلة العامة المعروفة. تحققنا من تحويل واحد لكل صيغة اختبار لمنتجات AIGAS، والاحتفاظ بـ`from` وUTM في التحويل.
2. يستخدم كل مقال تعريفًا واحدًا لـWebPage وإشارة إليه من Article. ينقل القالب بيانات المراجعة المعتمدة إلى كيان WebPage عند توفرها. شمل الإصلاح 33 مقالًا.
3. يشترك القالب وخادم Node في توجيه `noindex, follow` لأربع صفحات عامة مستبعدة عمدًا. بقيت ترويسات وسياسات المصادقة كما يثبت فحص الزائر والاختبار المصادق ببيانات اصطناعية.
4. يطابق build السجل مع HTML والخريطة ويرفض صفحات SSR وSSG غير المسجلة. يفحص `npm run seo:verify` التوجيهات والروابط والتحويلات وعناوين الصفحات والبيانات المنظمة وموارد `llms.txt` عبر خادم الإنتاج المحلي وChrome. يعيد خروجًا غير صفري للأخطاء المانعة. مرر ملف JSON اختياريًا باستخدام `npm run seo:verify -- <path.json>`.

[سجل الإصلاحات](TECHNICAL-FIX-REGISTER.csv) · [الملفات المعدلة](CHANGED-FILES.md)

## قبل وبعد

| المؤشر المحلي | قبل | بعد | الدليل |
|---|---:|---:|---|
| المسارات العامة في السجل | 83 | 83 | [BASELINE-AFTER.json](BASELINE-AFTER.json) |
| GET وHEAD 200 للصفحات المؤهلة | 83 | 83 | [HTTP-VALIDATION.csv](HTTP-VALIDATION.csv) |
| HTML أولي وعرض فعلي في Chrome | 83 | 83 | [BASELINE-AFTER.json](BASELINE-AFTER.json) |
| روابط ووجهات داخلية فريدة مفحوصة | 1147 | 1147 | [BASELINE-AFTER.json](BASELINE-AFTER.json) |
| روابط داخلية مكسورة أو مراسي غير صالحة | 0 | 0 | [BASELINE-AFTER.json](BASELINE-AFTER.json) |
| 404 أو 5xx لمسار رسمي مؤهل | 0 | 0 | [HTTP-VALIDATION.csv](HTTP-VALIDATION.csv) |
| صفحات 200 تطابق قالب 404 المحلي | 0 | 0 | [BASELINE-AFTER.json](BASELINE-AFTER.json) |
| Canonical مفقود أو غير مطابق | 0 | 0 | [CANONICAL-VALIDATION.csv](CANONICAL-VALIDATION.csv) |
| صفحات Sitemap غير صالحة أو خاصة | 0 | 0 | [SITEMAP-VALIDATION.csv](SITEMAP-VALIDATION.csv) |
| صفحات مؤهلة عليها noindex | 0 | 0 | [ROBOTS-VALIDATION.csv](ROBOTS-VALIDATION.csv) |
| صفحات مستبعدة بلا X-Robots-Tag مطابق | 4 | 0 | [ROBOTS-VALIDATION.csv](ROBOTS-VALIDATION.csv) |
| أخطاء صياغة JSON-LD | 0 | 0 | [STRUCTURED-DATA-VALIDATION.csv](STRUCTURED-DATA-VALIDATION.csv) |
| تعريفات WebPage المتعددة على ID واحد | 33 | 0 | [STRUCTURED-DATA-VALIDATION.csv](STRUCTURED-DATA-VALIDATION.csv) |
| عينات أحرف كبيرة بلا 301 إلى الوجهة | 10 | 0 | [HTTP-VALIDATION.csv](HTTP-VALIDATION.csv) |
| صفحات Metadata غير متناسقة | 0 | 0 | [BASELINE-AFTER.json](BASELINE-AFTER.json) |
| المنتجات التي احتفظت بنص main وروابطه وعناوينه | 5 | 5 | [CONTENT-PRESERVATION.json](CONTENT-PRESERVATION.json) |
| الأخطاء المانعة في تشغيل أمر القبول | 43 | 0 | [SEO-REGRESSION-RESULTS.json](SEO-REGRESSION-RESULTS.json) |

كان خط الأساس يسجل غياب ترويسات noindex الخاصة بصفحات الإجراء في بيانات المسارات. أصبحت مطابقة هذه الترويسات شرطًا مانعًا في الأمر النهائي. وسم `lastmod` غائب عن ملفات Sitemap الحالية. أبقينا `/sitemap.xml` كتحويل قديم إلى الفهرس. اختبرت حالات Soft 404 بمقارنة HTML الرئيسي بقالب الخطأ الفعلي وفحص حالات المسار المعروف والمفقود وslug عربي مشفر. لم يظهر تطابق خاطئ محليًا.

## المنتجات والمختبر

| المنتج | كلمات عربية في main قبل وبعد | كلمات ظاهرة على الجوال دون JS | محتوى وعناوين وروابط main | حكم Google |
|---|---:|---:|---|---|
| [firewall](https://brightai.live/products/firewall/) | 5876 | 5730 | مطابق | مفهرس على canonical الرسمي |
| [human-gate](https://brightai.live/products/human-gate/) | 5526 | 5478 | مطابق | مفهرس على canonical الرسمي |
| [ledger](https://brightai.live/products/ledger/) | 5697 | 5558 | مطابق | مفهرس على canonical الرسمي |
| [risk-engine](https://brightai.live/products/risk-engine/) | 5596 | 5490 | مطابق | مفهرس على canonical الرسمي |
| [secure-chat](https://brightai.live/products/secure-chat/) | 5697 | 5533 | مطابق | مفهرس على canonical الرسمي |

قارنّا بصمة نص main، العناوين، الروابط، CTA وHTML المتاح. فحص Chrome الجوال 390px وسطح المكتب 1440px، وRTL، وReduced Motion، والجوال دون JavaScript. لم تتغير ملفات العروض التسويقية أو الحركة. نجحت جولة أولى لمساحات المختبر الست على PostgreSQL 18 محلي وChrome ومزود Neon Auth اصطناعي. بعد تحديث ملف الاختبار ومساعد قاعدة البيانات ضمن عمل موازٍ، فشلت جولة في إعادة عرض القرار المسجل بعد إعادة تحميل Human Gate عند السطر 910. نتيجة الإعادة على النسخة المعدلة `PASS`، ونتيجة الضبط بإزالة تغييرات SEO من نسخة مؤقتة `PASS`. اختبارات معاينات المنتجات الخمسة ووجهة زر المختبر وقيمة العودة إلى المنتج اجتازت. سجل الفحص 65 اختبارًا ناجحًا و0 فشل و1 تخطٍّ (اختبار القياس الاختياري على هدف منشور). نجح Typecheck بلا أخطاء أو تحذيرات وبـ20 hint، ونجح Build.

[قبول المنتجات](PRODUCT-REGRESSION.json) · [تفاعلات المعاينات والوجهات](PRODUCT-INTERACTIONS.json) · [دليل حفظ المحتوى](CONTENT-PRESERVATION.json) · [نتائج الاختبارات](SEO-REGRESSION-RESULTS.json)

## أدلة الإنتاج والحدود

- Google Search Console عبر HYPD أكد فهرسة المنتجات الخمسة والـcanonical الصحيح. الصفحات الـ14 ما زالت مجهولة لدى Google. أحدث تنزيل مسجل لفهرس Sitemap سبق إضافتها. بقيت نتائج الفهرسة حية على إصدار الإنتاج المقروء.
- ChatSEO أعاد 10 إجراءات محفوظة، مرتبطة بالمحتوى والاستهداف. لم يظهر بينها إصلاح لمسار HTTP أو canonical يغني عن الزحف. GitHub وRender أثبتا SHA عند القياس. Cloudflare أعاد قراءة المنطقة وقائمة القواعد وإعدادات البوت والبريد.
- يسمح الإنتاج بطلبات العينة ذات User-Agent المسمى لستة زواحف على Firewall. تختبر المحاكاة استجابة الطلب فقط. قواعد `robots.txt` المحلية تسمح لزواحف البحث وتحجب زواحف التدريب. غاب دليل حركة زاحف موثّق عبر WAF.
- إعداد Email Obfuscation مفعّل. يظهر وسيط البريد في مخطط روابط SEO‑01 ويعيد 404 عند طلبه مباشرة. طلب HTML إضافي بـPython urllib الافتراضي أعاد 403. تحقق المالك من رابط البريد على الحافة مع JavaScript وبدونه قبل اتخاذ قرار بخصوص إعداد صفحة التواصل. مسار المصدر يولد `mailto:`.
- لم نستخدم Sentry أو Context7 لعدم توفر موصل مناسب. اعتمدنا الوثائق الرسمية بدلًا من Context7، وطلبات HTTP وChrome المحلي بدل استخراج Firecrawl المحتمل احتسابه من الرصيد. أُجل Lighthouse وPageSpeed ومؤشرات الحقل إلى SEO‑05.
- أظهر المتصفح استعادة بحث عربي عند الرجوع من مقال المعرفة. تحافظ نسخ `scenario` المقاسة على canonical النظيف، ولم يثبت مولّدها القديم أو أثر القيمة على اختيار سيناريو.

[Search Console وChatSEO](CONNECTOR-BASELINE.json) · [Cloudflare للقراءة](CLOUDFLARE-READONLY.json) · [مسار البريد](EDGE-EMAIL.json) · [سجل الفجوات](DEFERRED-GAPS-REGISTER.csv)

## الجاهزية

النسخة المحلية تجتاز بوابة SEO التقنية. الإصدار ينتظر قبول Human Gate المصادق قبل قرار النشر عند المالك. حزمة SEO‑03 تحدد العناوين الـ14 وتواريخ إضافتها وروابطها الواردة والعمق. يعتمد إثبات الأثر وتغير أحكام الفهرسة على قراءة ما بعد النشر.

[التقرير التفاعلي](SEO-02-INTERACTIVE-REPORT.html) · [معايير القبول الثلاثون](SEO-02-ACCEPTANCE.json) · [تسليم SEO-03](SEO-03-EXECUTION-HANDOFF.md)

## مراجع تقنية

- [Google Search Central — Canonical](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) · [Sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Astro routing](https://docs.astro.build/en/guides/routing/) · [Schema.org BreadcrumbList](https://schema.org/BreadcrumbList)
- [Bing crawlers](https://www.bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0) · [OpenAI Crawlers](https://developers.openai.com/api/docs/bots) · [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers)
- [Cloudflare Email Address Obfuscation](https://developers.cloudflare.com/waf/tools/scrape-shield/email-address-obfuscation/)
