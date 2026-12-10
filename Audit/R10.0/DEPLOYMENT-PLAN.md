# R10.0 — خطة النشر (لم تُنفذ)

**المقترح:** تهيئة خدمة Node SSR الحالية كمرشح isolated، ثم توجيه apex وwww إليها عبر DNS الحالي، مع الإبقاء على Worker GA4. لا تنفيذ قبل موافقة صريحة من المالك على الخطوات الخارجية التالية. لا push من الوكيل.

## الهدف/الـcommit

- SHA المطلوب الذي يطابق local `main` وGitHub `main`: `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` (`69e872c…`).
- Node candidate: `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`); auto deploy off؛ الحالي live SHA `72050901a30c4d89fd87a53e1cf1f59deb36adb6`.
- Render build فشل لهذا commit لأن `AIGAS_RELEASE_SHA` المعرّف للخدمة يعلن `72050901…`؛ لا تزل release guard. الخطوة المحتملة: تعيين claim إلى exact deploy SHA المعتمد (`69e872…`) بعد التحقق من branch وartifact وconfig، ثم بناء يدوي. لا تسجل القيمة كسر.
- يجب تأكيد أن `DATABASE_URL` يشير إلى Neon branch مؤقت/اختباري معتمد وليس production أو قاعدة QC؛ القيم لم تقرأ. إذا لم يثبت ذلك، **توقف**؛ لا deploy لتطبيق يكتب إلى قاعدة مجهولة.

## موافقات مطلوبة قبل التنفيذ

1. قبول تشغيل build/deploy يدوي في Render على `srv-dc400fk9v7es73df3cc0` مع تغيير `AIGAS_RELEASE_SHA` إلى SHA أعلاه، وتعيين Render health check `/readyz/` بعد معالجة/فهم سبب 503.
2. موافقة على اختبار الـservice باستخدام بيانات synthetic فقط وتأكيد Neon target/branch ودور DB قبلها. لا migration إنتاجية.
3. إضافة `brightai.live` و`www.brightai.live` إلى domains خدمة Node في Render (لا حذف domain من static إذا لم يكن ضروريًا) والتحقق من TLS.
4. فحص مصدر Worker المنشور أثبت أن `handleRequest` يعمل `originFetch(request)` ثم يحقن GA4 في HTML status 200؛ لا rewrite صريح للـhost. لذلك إذا تم تغيير DNS لـNode، يجب smoke-test أن `fetch(request)` يصل للـorigin Node ولا يحصل recursion/loop. GA4 should preserve existing HTML behavior. لا تعديل Worker مطلوب وفق الكود المقروء، لكن التوجيه ليس مقبولًا قبل اختبار ذلك.
5. تغيير Cloudflare DNS CNAME proxied لنطاقي apex/www من `brightai-4x39.onrender.com` إلى Render Node custom-domain target الموثق من Render. لا تخمّن اسم الهدف؛ اقرأه من custom-domain instructions بعد إضافة domains. اترك worker routes فعالة، لا تستبدل أو تحذف.
6. تقييم قاعدة cache bypass: أضف `/demo/*` إلى bypass إذا أكد اختبار origin أن مسارات labs محمية/خاصة؛ هذا تغيير Cloudflare منفصل ضمن نفس طلب الموافقة. لا purge واسع أو تغييرات Zone TLS ضمن هذه الخطة.

## خطوات التنفيذ/بوابات الخروج

**Gate 0 — Identity & scope:** مالك يؤكد production vs test DB وprovider/feature flags من لوحة Render metadata فقط؛ لا نشر إذا أي قيمة غامضة أو تشير لقاعدة production غير مصرح بها.

**Gate 1 — Candidate build:** تحديث release claim إلى SHA `69e872…`، فحص الخدمة/branch/secret names، build يدوي. إذا build لا ينجح أو report mismatch → STOP؛ لا تعطل guard ولا تستبدل الوظائف.

**Gate 2 — readiness:** اضبط Health Check `/readyz/`، افحص Render logs و`/healthz/` و`/readyz/` من Node origin مع عدم caching؛ يلزم `/readyz/` مستقر 200 وcommit=69e872، DB schema/role الصحيحين وno migrations. إذا 503 → STOP.

**Gate 3 — private smoke:** من origin فقط: `/`, `/demo/governance/`, dynamic five demos, auth entry/redirects, `/app/trial/`, workspace/settings, GET/POST APIs حسب manifests؛ اختبار status/header/content-type, cookies, no-store, path allowlist, release SHA. synthetic-only؛ لا OAuth حقيقي/production data.

**Gate 4 — edge/GA4:** إضافة domains وتحقق شهادة TLS، ثم DNS apex/www واحدًا تلو الآخر أو بتغيير ذري مخطط؛ تحقق redirect والـWorker. تأكد `brightai.live/*` and `www/*` route ما زال Worker ويرسل `originFetch(request)` إلى Node. اختبار GET/HEAD وerror paths وcache status. لا تقبل 404 cached.

**Gate 5 — قبول محدود:** تحقق unauthenticated response ومجموعة browser checks غير ذات بيانات حقيقية، قياس latency/errors، وصحة `/readyz/` لمدة 15 دقيقة على الأقل. لا OAuth/product E2E قبل توفير حساب اختبار وموافقة خاصة. أعلن partial acceptance فقط إذا جميع الشروط المنفذة دليلها محفوظ.

## شروط التوقف الفوري

- فرع/قاعدة البيانات غير مؤكدة؛ Ready 503؛ build provenance mismatch؛ domains/TLS غير verified؛ Worker loops أو يتجاوز GA4؛ وجود cache على مسار خاص أو `Set-Cookie`؛ زيادة 5xx/404؛ أي تسرب secret أو بيانات؛ أو الحاجة لأي تعديل جوهري غير مذكور.
- لا تغير Cloudflare `always_use_https`, min TLS أو HSTS ضمن هذه العملية؛ خطة منفصلة وتوافقية.
- لا تغييرات Neon/migrations، GitHub Actions، deploy production APIs أخرى أو حذف خدمة/سجل.

## قياسات قبل/بعد

احفظ baseline: 404 counts على مسارات SSR، `/readyz` state، DNS targets، Worker version/route، CF cache headers، Node deploy SHA. بعد التغيير استخدم نفس probes و15 min window. سجل timestamps وstatus فقط، بلا auth headers أو query tokens. التراجع كما في `ROLLBACK-PLAN.md`.