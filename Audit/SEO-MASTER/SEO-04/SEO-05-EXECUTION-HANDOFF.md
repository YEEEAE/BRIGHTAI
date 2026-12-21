# تسليم SEO-05 — الأداء والتوفر

> نطاق SEO-04 انتهى عند عزل مشاكل التوجيه عن الأداء. لم تُغيَّر إعدادات Render/Cloudflare، ولم تُنفّذ تحسينات أداء شاملة.

## 1. استجابات 5xx

- **Googlebot 503 = 18** (2 لكل مسار) في 2026-12-14..21 على: `/privacy-policy/` (الآن 301→/privacy/ محليًا)، `/authors/brightai-team/`، `/pillars/safety/`، `/pricing/`، `/docs/`، `/blog/ai-vs-machine-learning-explained/` (الآن 301 محليًا).
- مسارات المسارات العامة الأربعة الحالية تعيد 200 حاليًا؛ لا سبب توجيهي.
- Render: أحداث آخر النشرات كلها `succeeded` ولا فشل build/restart ظاهر في الصفحة الأخيرة (Render MCP `list_events`، read-only).
- Cloudflare WAF/firewallEventsAdaptive غير متاح على الخطة؛ لا تحقق من هوية الزاحف (`botManagement`).
- **مطلوب من SEO-05:** ربط الطلبات باستخدام Request ID/Origin logs/Instance availability (غير متوفرة في الأدلة الحالية)، وفحص cold start، وtimeouts، وتحديد السبب بدقة.
- التفاصيل: `Audit/SEO-MASTER/SEO-04/CRAWLER-5XX-INVESTIGATION.json`.

## 2. زمن الاستجابة وCore Web Vitals

- لا قياس ميداني متاح هذه الجلسة (GSC/CrUX/PageSpeed quota سابقًا); لا أرقام LCP/CLS/INP مُختلقة.
- طلب الصحة العامة: TTFB، cache headers للأصول `_astro/*`، ضغط، تحميل الخطوط (`font-display: swap`)، حجم JS في الصفحات التفاعلية (المنتجات، `/governance-lab/*`).
- الحركة/الرسوم: `prefers-reduced-motion` مُطبق ويُتحقق منه في `seo:verify product-view`؛ قياس أثر GSAP/Canvas على INP والمعدات المنخفضة يحتاج تتبع أداء حقيقي.
- الجلب للمنتجات (5) يعرض HTML كاملًا عبر SSR/static؛ لا hydration ضخمة مضافة في SEO-04.

## 3. قابلية الزحف والأداء

- التحويلات الجديدة كلها 301/410 رخيصة ولا تضيف سلاسل؛ لا تؤثر على زمن الاستجابة (تُعالج قبل Astro middleware وقبل أي I/O).
- 83 صفحة عامة، 1,147 رابطًا داخليًا، أقصى عمق 3 — لا تغيير في الحجم من SEO-04.
- `llms.txt` وSitemap ثابتان؛ لا عبء إضافي.

## 4. ملفات ومكونات ذات صلة

| الملف | الصلة |
|---|---|
| `scripts/server.mjs` | معالجة 410 وجميع التحويلات قبل التصيير |
| `src/middleware.ts` | 410/301 المبكر قبل قرار السطح |
| `src/server/seo/redirects.mjs` | lookup خفيف (Map) لكل طلب |
| `src/server/seo/parameter-policy.mjs` | تحقق allowlist للمعلمات |
| `scripts/seo-verify.mjs` | بوابة التحقق (Playwright) |
| `src/pages/products/*.astro` | صفحات المنتجات (محتوى/أداء) |
| `src/features/governance-lab/**` | مساحات العمل التفاعلية |

## 5. أولويات مقترحة (لم تُنفذ)

- P1: تحديد سبب 503 عبر سجلات الأصل/Request ID ومراقبة 5xx بعد النشر.
- P1: قياس TTFB وLCP الميداني للصفحات العامة الخمس الأكثر زيارة (الرئيسية، risk-engine، firewall، healthcare، compliance).
- P2: مراجعة cache headers للأصول الثابتة وضغط النقل.
- P2: قياس INP للصفحات التفاعلية ومراجعة تحميل الخطوط.
- P3: أتمتة فحص أداء دوري بعد النشر.

## 6. اختبارات قبول SEO-05 المقترحة

- [ ] TTFB p75 ≤ 0.8s وLCP p75 ≤ 2.5s على الموبايل للصفحات العامة الأساسية (على بيانات CrUX حقيقية عند توفرها).
- [ ] CLS < 0.1 وINP < 200ms عينيًا على أجهزة متوسطة.
- [ ] تفسير موثق لـ503 مع سبب جذري أو إثبات أنها حادثة عابرة مع مراقبة.
- [ ] عدم وجود أثر أداء لإضافة حماية/تحويلات (قياس زمن استجابة endpoint ثابت قبل/بعد).
- [ ] تقرير أداء مع أرقام قبل/بعد ونفس الظروف.

## 7. حالة SEO-05

`READY FOR HANDOFF` — الأدلة والملفات أعلاه جاهزة؛ التنفيذ ينتظر تفويضًا منفصلًا بعد SEO-04.
