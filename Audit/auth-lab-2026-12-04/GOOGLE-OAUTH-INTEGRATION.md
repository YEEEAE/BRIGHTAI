# تكامل Google مع Neon Better Auth

1. يرسل المتصفح اختيار الوجهة إلى `POST /auth/google/start/`. يحصر الخادم الحقول والحجم ويفرض مصدرًا معتمدًا وHTTPS.
2. يرسل الخادم `provider=google` إلى `sign-in/social`. ينشئ وجهتي النجاح والخطأ على المصدر نفسه ويربطهما بمعرّف محاولة. يقصر وجهة التفويض على accounts.google.com، ويطلب مسار callback الخاص بفرع Neon ونمط authorization code وPKCE S256.
3. يعود Google إلى `{NEON_AUTH_BASE_URL}/callback/google`. مسؤولية OAuth state وPKCE والتحقق من الهوية وربط الحساب عند مزوّد المصادقة.
4. يبقى تحدي Neon ومعرّف محاولة التطبيق في كوكيز قصيرة العمر، Host-only وHttpOnly وSecure وSameSite=Lax. يحصر الخادم نداء `get-session` في التحدي الموافق للمحاولة ومحقّق Neon مع تعطيل كاش الجلسة.
5. يتطلب الخادم UUID موثقًا وبريدًا متحققًا ومعرّف جلسة مرتبطًا بالمستخدم وكوكي جلسة جديدة. ينظف بقايا السياق ويعيد 303 إلى الوجهة الداخلية.
6. يعمل تفعيل المسار بالمتغير الخادمي `AIGAS_GOOGLE_OAUTH_ENABLED=true` على بيئة معتمدة. يسجل Neon وجهة Google بحسب الفرع ومصدر التطبيق ضمن Trusted Domains.

يعكس التسلسل بروتوكول التبادل في حزمة `@neon/auth 0.8.2` المثبتة. يحتاج التحقق من رفض إعادة استخدام المحقّق وتطابق الحسابات الفعلية إلى فرع Auth معزول. [Neon OAuth](https://neon.com/docs/auth/guides/setup-oauth) · [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect) · [Better Auth](https://better-auth.com/docs/introduction)
