# R10.0 — جاهزية المصادقة للإنتاج

**الحالة: BLOCKED / NOT ACCEPTED.** لم يُستخدم حساب اختبار أو جلسة مزيفة، ولم تُعدّل إعدادات Neon.

## الأدلة الحالية

- صفحات وendpoints المصادقة موجودة في source (`src/pages/auth/*`, `src/pages/auth/api/[...operation].ts`, callbacks Google وSSO)، لكنها تُنفذ على Astro SSR؛ Static Site لا تقدمها. `/auth/sign-in/` مرصود 404 على الدومين العام، بينما أصل Node أعاد 302 إلى sign-up في الجولة السابقة.
- خدمة Node تعرض أسماء `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `AIGAS_APP_ENABLED`, `AIGAS_RELEASE_SHA` وغيرها؛ القيم لم تُقرأ. وجود الأسماء لا يثبت صحة URL أو هوية الفرع أو صلاحية الاتصال.
- Neon candidate branch `br-bitter-river-b59dpz92` (`production`) في project `wispy-hat-00021838`: trusted origin الوحيد `https://qclevel.top`, `allow_localhost=true`, Google OAuth `shared` بلا client ID/secret خاص. هذا لا يطابق `brightai.live` إذا كانت تلك هي قاعدة التطبيق؛ لكن الربط بـRender **غير مثبت**.
- Google OAuth shared credentials صالحة للاختبار/pre-production وفق وصف Neon، وليست إعداد إنتاج موثق. لا callback allowlisting مطابق لـ`brightai.live` ثبت.
- `AIGAS_HEALTH_AUTH_PROBE` موجود بالاسم في Render وNeon JWKS probe ممكن نظريًا؛ لا دليل جاهزية حديث موثوق لأن نتائج `/readyz/` متعارضة/قديمة.
- local `npm run test:trial:workspace:unit` PASS 25/25 ويتضمن Google auth unit behavior؛ هذا لا يختبر OAuth الحقيقي أو cookies أو Neon في البيئة المنشورة.

## ما يلزم قبل قبول المصادقة

1. تثبيت اسم/ID مشروع Neon والفرع/DB/الدور الفعلي من إعدادات تشغيل Render بأمان، دون كشف السر؛ تحقق من أنه ليس QC أو branch غير مقصود.
2. تحقق من trusted origins (`https://brightai.live` وwww إذا استُخدم)، callback URL الفعلي والـprovider credentials المملوكة للمالك؛ أوقف localhost في قاعدة الإنتاج.
3. راجع `Secure`, `HttpOnly`, `SameSite`, `Path`, `Domain`, session max age, revocation, CSRF وlogout على الاستجابة الحية، مع `Cache-Control: no-store` وبدون تخزين `Set-Cookie`.
4. نفذ تسجيل دخول/خروج فعلي بحساب اختبار مصرح بعد موافقة المالك أو تدخل يدوي منه؛ اختبر Google redirect وعودة الوجهة الآمنة وحالات الإلغاء والانتهاء.
5. لا تفتح `AIGAS_APP_ENABLED` ولا تعدّل provider أو trusted origins على أي خدمة/فرع قبل خطة وowner approval.

## الحكم

`LOCAL`: جزء من unit tests PASS؛ local auth journey E2E NOT RUN. `STAGING`: NOT VERIFIED. `PRODUCTION`: BLOCKED. لا ادعاء مصادقة إنتاجية.