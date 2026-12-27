# SEO‑15 — الملفات المتغيرة محليًا

> HEAD قبل SEO‑15: `4796412d719709050bf5091aeefa9c90dc7a9002`. لا commit ولا push ولا deploy. تعديلات مصدر فقط محدودة؛ لم تُعدّل صفحات المنتجات أو أسعارها أو سياسة التجربة أو Runtime أو API أو DB أو مصادقة أو CSP أو OpenAI/Groq provider أو ملفات SEO‑14 التاريخية.

## المصدر والتسليم
- `package.json` — إضافة `tests/seo-topical-quality.test.mjs` إلى `test:seo` (61 اختبارًا بعد البناء). لا تغيير في الأوامر الأخرى.
- `src/data/knowledge-hubs.ts` — محور الحوكمة: إضافة مداخل موجودة للتبني، الحصر، التدريب، اختيار المنصة، الملزم/الإرشادي. محور أمن البيانات: إضافة إقامة البيانات وShadow AI. لا صفحات جديدة.
- `src/data/knowledge-guides.ts` — روابط contextual rules لربط القواعد والقطاع ببعض المراجع؛ FAQ شراء منصة ذكاء اصطناعي في `/knowledge/ai-vendor-assessment/` بحدود لا ادعاء امتثال.
- `src/pages/knowledge/sdaia-ai-adoption-framework.astro` — فقرة تعليمية إضافية عند الحاجة لاكتشاف Shadow AI وربطه بالحوكمة، مع التنبيه أن الإطار إرشادي.
- `scripts/seo-topical-audit.mjs` — فاحص قابل لإعادة الاستخدام: baseline freeze + page inventory + sitemap gate، canonical، schema، paths، fragments، duplicate ownership، product main digest، historical redirect protection، contextual link graph/attribution.
- `scripts/seo15-interactive-report.mjs` — يُنشئ تقرير HTML عربي RTL خفيف قابل للترشيح بدون مكتبات.
- `scripts/seo-evidence-manifests/SEO-14.json` و`SEO-15.json` — manifests صريحة (history readonly للحالي SEO-14، source digest مستقل للمرحلتين).
- `scripts/seo-evidence-index.mjs` و`scripts/run-with-evidence.mjs` — فهرسة Schema 3 للمرحلة الحالية، إعادة التحقق من snapshot قديم عبر Git، تقييد المسارات، منع symlink/التصفية/الكتابة فوق سجل قائم، sanitize لقيم env الحساسة والـargv، طريق manifests.
- `tests/evidence-index-integrity.test.mjs` — 9 اختبارات لغياب/تغيير/فهرس قديم/سر/مسار مغلق/حالات الرمز.
- `tests/seo-topical-quality.test.mjs` — 4 اختبارات لبوابة الملكية والمنتج والروابط والاستثناءات التحريرية.

## اختبار Secure Chat المعزول
- `tests/secure-chat-security.e2e.mjs` — يستخدم fixtures اصطناعية و policy/keyring اختبارية معزولة، ومسار trial المتصدر الموثق؛ رفض payload قديم/PENDING envelope قبل مزود، ومصادقة/تحقق/`review→send`/replay.
- `tests/secure-chat-browser.e2e.mjs` — Chrome حقيقي مع synthetic IdP، redirect من legacy والزائر، authenticated lab route، CSP/cache/noindex، عدم وجود تليمتري أو نص محادثة في التخزين.
- `tests/helpers/secure-chat-lab-fixture.mjs` و`secure-chat-lab-transport.mjs` — خادم محلي HTTPS للاختبار، DB PG18 مؤقتة ومنفصلة، stub للنقل لا اتصال مزود خارجي.
- لم يُعدّل `src/server/**`، `src/pages/app/**`، `public/measurement*.mjs`، `.env*`، أو CSP.

## مخرجات
كل ما تحت `Audit/SEO-MASTER/SEO-15/` هو جديد، بينما لم تُكتب ملفات SEO‑14. `EVIDENCE-INDEX.json` و`evidence/**` (بصمات SHA‑256 عند التنشيط، سجلات منقحة + صور اختبار). قائمة كاملة: `EXECUTION-REGISTER.csv`, `SEO-15-ACCEPTANCE.json`.
