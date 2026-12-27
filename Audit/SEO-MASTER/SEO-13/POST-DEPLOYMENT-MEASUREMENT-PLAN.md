# خطة القياس بعد النشر المصرح به — SEO-13 AI Ledger

> لا تنشر هذه الخطة أي شيء ولا تفترض حدوث النشر. تُنفَّذ فقط بعد موافقة المالك وcommit/push/deploy وإعادة الزحف.

## الفترات

قياس متكافئ عند 7 / 14 / 28 / 60 / 90 يومًا بعد النشر، مع تقسيم السعودية/العالم والأجهزة والعلامة/غير العلامة عند كفاية البيانات، ومقارنة كل فترة بفترة سابقة متساوية الطول. تواريخ GSC تتأخر 2–3 أيام؛ يُسجَّل تاريخ الاستخراج وdata_state.

## خط الأساس (قبل التغيير، عند HEAD `ab6cc27`)

| المؤشر | القيمة الموثقة |
|---|---|
| GSC صفحة Ledger 7d | 9 ظهور، 0 نقرة، CTR 0%، متوسط 16.33 |
| GSC صفحة Ledger 28/90/180/365d | 14 ظهور، 0 نقرة، متوسط 13.29 (متطابق؛ لا اتجاه) |
| GSC استعلام «سجل الذكاء الاصطناعي» 365d | 4 ظهور، 0 نقرة، موضع 8، السعودية فقط |
| GSC الموقع كله 365d | 3195 ظهور، 42 نقرة، CTR 1.31%، متوسط 15.07 |
| العنوان التاريخي `/solutions/ai-audit-trail/` | 52 ظهورًا في 365d، تحويل 301 إلى `/products/ledger/` |
| سلطة Ledger السياقية (محاكاة SEO-09) | 3.5380% |
| المصادر التحريرية / المراسي / العمق | 21 / 15 / 1 |
| كلمات الصفحة (فحص قبول المنتجات) | 5031 قبل → 6878 بعد |
| FAQ | 4 قبل → 12 بعد |

## المؤشرات المرصودة

1. **Non-branded Impressions** لـ`/products/ledger/` والاستعلامات المرتبطة (سجل تدقيق الذكاء الاصطناعي، AI audit trail، أدلة الحوكمة الرقمية، تتبع قرارات الذكاء الاصطناعي).
2. **Organic Clicks وCTR** مع مقارنة المقتطف والعنوان المحميين.
3. **Commercial Rankings** لأعلى 10 كلمات تجارية في `LEDGER-KEYWORD-UNIVERSE.csv` عند توفر أداة ترتيب؛ وإلا GSC position فقط.
4. **Historical URL Replacement**: انخفاض ظهور `/solutions/ai-audit-trail/` وانتقاله إلى `/products/ledger/` مع بقاء 301.
5. **Top 10 / Top 3 Keywords** (عدد الكلمات في المراكز 1–3 و4–10) بمصدر GPS position إن توفر.
6. **Referring Domains وDeep Backlinks** عند ربط Ahrefs/Semrush/OpenSEO؛ لا يُقدَّر بالبحث العام.
7. **AI Citations / AI Recommendations** باختبارات prompts الـGEO الأربعة في ChatGPT Search وGoogle AI Overviews/AI Mode وGemini وPerplexity وCopilot، مع تسجيل Engine/Date/Location/Answer/Citation URL/Accuracy.
8. **Trial Conversions وQualified Leads** من أحداث GA4 (Organic Landing، Product Engagement، Demo Interaction، Trial CTA، Trial Start، Contact) ومن نظام التواصل؛ مع فصل الأحداث المحلية عن وصول المزود وعن التحويل الفعلي.

## قواعد التفسير

- لا تُنسب التغيرات إلى SEO-13 سببيًا؛ تُوصف كتغيرات مرصودة مع السياق.
- لا تُقارن أعداد كلمات من نطاقات HTML مختلفة.
- البيانات المنخفضة (مثل 14 ظهورًا) لا تكفي لاستنتاج اتجاه أو دلالة CTR.
- تُسجل البيانات غير المتاحة UNKNOWN/BLOCKED ولا تُعامل كصفر أو نجاح.
- تُراجع سلامة الفهرسة بعد النشر: HTTP 200، canonical ذاتي، robots index، sitemap، schema صالح، وعدم فهرسة مسارات `/app/*` و`/api/*` وسجلات الأدلة والتصدير.

## أدوات القياس

ChatSEO MCP/GSC (sc-domain:brightai.live)، google-seo MCP (GSC/GA4 عند إصلاح الصلاحيات)، تحليل محلي `scripts/seo-onpage-audit.mjs` و`scripts/seo12-authority.mjs`، اختبارات prompts GEO يدويًا، وتقارير conversion من مصدرها المعتمد.
