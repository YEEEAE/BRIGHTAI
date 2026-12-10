# R10.0 — تحليل السبب الجذري

**الحالة:** ROOT CAUSE VERIFIED؛ الإغلاق الإنتاجي BLOCKED.  
**التاريخ:** 2026-12-10/11 UTC حسب سجلات الأدوات.  
**النطاق:** قراءة مباشرة للمستودع وRender وCloudflare وNeon وفحوص مصدر محلية؛ لم تُجر تغييرات خارجية.

## الخلاصة

الـ404 في الدومين ليس خللًا في تسجيل مسارات Astro: السبب الجذري هو توجيه `brightai.live` و`www.brightai.live` إلى Render Static Site `BRIGHTAI` (`srv-d7m5bcjbc2fs73826v20`) التي تنشر `dist/client` فقط، بينما المشروع مبني بـAstro `output: server` و`@astrojs/node`، والمسارات المتأثرة SSR وغير موجودة كملفات HTML ضمن الـstatic artifact. تؤكد خريطة DNS/Render الحية والفرق بين `/demo/governance/` المسبق توليدها (200) والمسارات الخادمية (404) هذا السبب.

يوجد blocker مستقل يمنع الإصلاح بمجرد تغيير التوجيه: خدمة Node المرشحة `brightai-r51-audit` ما زالت تخدم deploy `72050901a30c4d89fd87a53e1cf1f59deb36adb6`، ومحاولة بناء commit الحالي `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` فشلت في `build-version` بسبب تعارض claim: `AIGAS_RELEASE_SHA=72050901…` بينما commit المبني `69e872cc…`. لا يجوز تجاوز هذا الفحص؛ يلزم تصحيح قيمة/إزالة الـpin الخاطئ عبر Render بموافقة المالك ثم بناء جديد.

## أدلة السبب

1. Cloudflare DNS يعرض CNAME proxied لكل من `brightai.live` و`www.brightai.live` إلى `brightai-4x39.onrender.com`؛ Render يؤكد أن `BRIGHTAI` Static Site تنشر `dist/client`.
2. `astro.config.mjs`: `output: 'server'`, `@astrojs/node` standalone، و`trailingSlash: 'always'`.
3. build الحالي محليًا ولّد `/demo/governance/index.html` كـprerendered، بينما `src/pages/demo/[product].astro` يصرح `prerender = false`؛ `/auth/*`, `/app/*` وAPI تتطلب SSR.
4. الفحص الحي المسجل في الجولة السابقة: الصفحة الرئيسية و`/demo/governance/` = 200، ومسارات المنتج، تسجيل الدخول، trial/settings وAPI المطلوبة = 404 على الدومين؛ أصل Node أجاب `/healthz/` 200 و`/readyz/` 503 حين فُحص مباشرة. نتائج الحالة الحية توثق في `evidence/live-route-observations.json`.
5. Cloudflare Worker `brightai-ga4-edge` يغطي النطاقين، لكن الرسم يثبت عدم وجود bindings. قاعدة Cache bypass لمسارات `/app/*`, `/auth/*`, `/api/*` وغيرها لا تغيّر وجهة origin؛ لذلك ليست علاجًا للـ404.
6. Render سجل في 2026-12-10 21:34Z فشل build على commit الحالي بسبب `release_sha_mismatch(built=69e872…,claimed=720509…)`. أحدث deploy حي حسب Render يبقى SHA `720509…`.

## فصل الأسباب والحالات

| السبب/العامل | النتيجة | الحكم |
|---|---|---|
| DNS يوجه إلى static client-only | مسارات SSR وواجهات التطبيق/المصادقة لا تصل لخادم Astro | **سبب جذري مؤكد للـ404** |
| claim `AIGAS_RELEASE_SHA` قديم | بناء commit `69e872c` رُفض؛ Node بقي على إصدار سابق | **blocker نشر مؤكد** |
| `/readyz/` 503 في الفحص المباشر السابق | Node ليس جاهزًا للتحويل حتى معالجة الأسباب | **blocker مستقل؛ السبب التفصيلي الحالي NOT VERIFIED** |
| Neon Auth على `wispy-hat…/production` موثوق لـ`qclevel.top` فقط، وGoogle يستخدم shared credentials | لا تطابق إنتاج BRIGHTAI مثبت | **عائق محتمل/مشروط بربط الفرع؛ الربط غير مثبت** |
| Worker المصدر المنشور غير متاح في evidence هذه الجولة | سلوكه الداخلي وإمكانية تمرير origin لا تثبت بمجرد route | **NOT VERIFIED؛ شرط قبل اختيار cutover النهائي** |

## ما لم يثبت

- لم تُقرأ قيم أسرار Render ولا يجوز استنتاج صلاحيتها من وجود أسماء المتغيرات.
- لا دليل يثبت أن Neon project/branch المسمى `production` هو قاعدة Node؛ هو مرشح فقط. أسماء المتغيرات وحدها لا تكشف connection host.
- لا توجد جلسة/حساب اختبار مصرح، ولذلك لم تُختبر رحلة OAuth أو trial على بيئة منشورة.
- نتيجة `fetch` لاحقة لـ`/readyz/` أعادت JSON قديمًا مؤرخًا 2026-11-30 على commit `5387cdf…` مع `status=ready`، وهي تناقض آخر deploy معروف ونتيجة direct-origin 503؛ تُعامل كـstale/unreconciled evidence ولا تُستخدم لإثبات الجاهزية.
- DNS/Worker/Render/Neon لم تُعدّل. لا push ولا نشر بدأه الوكيل.

## القرار

لا تغيير في source code مطلوب لعلاج سبب الـ404 المكتشف؛ التطبيق يعرّف routes الخادمية الصحيحة ويفشل إغلاقًا عند تعارض هوية النشر. الإصلاح يتطلب تصحيح configuration/deployment وorigin routing خارج المستودع، ولذلك لن يتم قبل موافقة المالك على الخطة في `DEPLOYMENT-PLAN.md` و`ROLLBACK-PLAN.md`.