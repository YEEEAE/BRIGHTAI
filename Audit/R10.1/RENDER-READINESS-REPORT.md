# جاهزية Render — R10.1

**الحالة: BLOCKED.** الخدمة العامة الحالية Static Site، وخدمة Node candidate ليست جاهزة. لم تُجر أي تغييرات Render.

## الخدمة العامة

`BRIGHTAI` (`srv-d7m5bcjbc2fs73826v20`) حية، وتنشر `dist/client` على `https://brightai-4x39.onrender.com`. لا تشغل SSR ولا Backend API. هذا يفسر 404 للمسارات الخادمية على `brightai.live`.

## خدمة Node المرشحة

`brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`) فرعها `main`، وAuto Deploy متوقف. Build command `npm ci && npm run build` وStart command `npm start`. Health Check في Render فارغ؛ الملف `render.yaml` يطلب `/readyz/`.

آخر نسخة حية SHA `72050901a30c4d89fd87a53e1cf1f59deb36adb6`. آخر محاولة لبناء `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` فشلت لأن `AIGAS_RELEASE_SHA` ظل على SHA القديم. `/readyz/` أعاد 200 من النسخة القديمة مع `portal=DISABLED`؛ لا يثبت readiness الحالية.

أسماء متغيرات البيئة المرصودة: `AIGAS_RELEASE_SHA`, `AIGAS_APP_ENABLED`, `NODE_VERSION`, `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` وغيرها. لم تُقرأ أي قيم سرية. لا يوجد دليل على هوية قاعدة BRIGHT AI أو اتصالها.

## Staging

`brightai-auth-staging` (`srv-dc95jn8m7kps73fek4ng`) عند SHA `69e872cc…`، وHealth Check `/readyz/`. الفحص الخارجي الأخير رجع 503 مع بيانات cache أقدم؛ الجاهزية الحالية غير مثبتة. لا تستخدم staging كإنتاج.

## التحقق المحلي

على Node `22.23.5` نجح `npm run build` سابقًا وأنشأ `dist/server/entry.mjs`. خادم Node استجاب `/healthz` بـ200 وأعاد `/readyz` بـ503 عند غياب dependencies أو هوية release نظيفة؛ هذا سلوك fail-closed صحيح. `npm ci` لم يُنفذ. npm المرصود `10.9.9` مقابل `10.9.7` المعلن. لا يُدّعى تطابق lockfile install.

## الإجراء المطلوب قبل أي تحويل

1. المالك يحدد Neon project/branch/database معزولة لـBRIGHT AI؛ لا تستخدم `wispy-hat-00021838` المرتبطة بأدلة QC.
2. بعد موافقة محددة، إزالة المتغير القديم `AIGAS_RELEASE_SHA=72050901…` من خدمة candidate، والإبقاء على `AIGAS_REQUIRE_PINNED_RELEASE=true` حتى يعتمد SHA من Render.
3. ضبط Health Check على `/readyz/` مع إبقاء Auto Deploy متوقفًا.
4. ضبط أسرار الاتصال في Render بعد تحديد قاعدة BRIGHT AI؛ لا ترسل الأسرار في التقرير أو المحادثة.
5. بناء SHA موثق على candidate، والتحقق من `/healthz/`, `/readyz/`, المسارات وE2E. لا تغيير DNS خلال هذه الخطوة.

هذه الخطوات لم تنفذ.