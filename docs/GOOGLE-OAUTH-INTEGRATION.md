# تكامل Google مع Neon Better Auth

1. يرسل المتصفح اختيار الوجهة إلى `POST /auth/google/start/`. يحصر الخادم الحقول والحجم ويفرض مصدرًا معتمدًا وHTTPS.
2. يرسل الخادم `provider=google` إلى `sign-in/social`. ينشئ وجهتي النجاح والخطأ على المصدر نفسه ويربطهما بمعرّف محاولة. يقبل خادم التطبيق إما رابط تهيئة Neon المحدد على الفرع بمعامل `token` حصريًا، أو رابط Google المباشر المقيد بوجهة callback الخاصة بالفرع وAuthorization Code وPKCE S256. يدير Neon التحويل إلى Google عندما يبدأ التدفق من نقطة التهيئة.
3. يعود Google إلى callback الذي يديره Neon. مع اسم عميل Google المخصص يكون المسار `{NEON_AUTH_BASE_URL}/callback/google`، ومع بيانات التطوير المشتركة يستخدم Neon وسيط callback المُدار. مسؤولية OAuth state وPKCE والتحقق من الهوية وربط الحساب عند مزوّد المصادقة.
4. يبقى تحدي Neon، مع دعم الاسمين اللذين يرسلهما المزوّد، ومعرّف محاولة التطبيق في كوكيز قصيرة العمر، Host-only وHttpOnly وSecure وSameSite=Lax. يحصر الخادم نداء `get-session` في التحدي الموافق للمحاولة ومحقّق Neon مع تعطيل كاش الجلسة.
5. يتطلب الخادم UUID موثقًا وبريدًا متحققًا ومعرّف جلسة مرتبطًا بالمستخدم وكوكي جلسة جديدة. ينظف بقايا السياق ويعيد 303 إلى الوجهة الداخلية.
6. يعمل تفعيل المسار بالمتغير الخادمي `AIGAS_GOOGLE_OAUTH_ENABLED=true` على بيئة معتمدة. يسجل Neon وجهة Google بحسب الفرع ومصدر التطبيق ضمن Trusted Domains.

يعكس التسلسل بروتوكول التبادل في حزمة `@neon/auth 0.8.2` المثبتة. يحتاج التحقق من رفض إعادة استخدام المحقّق وتطابق الحسابات الفعلية إلى فرع Auth معزول. [Neon OAuth](https://neon.com/docs/auth/guides/setup-oauth) · [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect) · [Better Auth](https://better-auth.com/docs/introduction)

## بيئة اختبار 4 ديسمبر 2026

- [Neon Staging](https://console.neon.tech/app/projects/rapid-smoke-85386515) مشروع PostgreSQL 18 مستقل، وفرعه `br-cold-fog-be0qasyy` بدأ فارغًا. سجّل المشغّل 54 ترحيلًا ناجحًا من ضمنها `0034` و`0058`. أكد فحص الكتالوج وجود الجدولين وسياسات RLS، وعدّت قاعدة الاختبار صفر مستخدمين وتجارب وسجلات إبطال قبل الاختبار البشري.
- [Render Staging](https://dashboard.render.com/web/srv-dc95jn8m7kps73fek4ng) خدمة منفصلة. عناوين Auth وJWKS ومصدر التطبيق تشير إلى Staging. اعتماد التشغيل محدود الصلاحية ومحفوظ في Render Secret Files بعد موافقة المالك. نجح الاتصال بهذا الدور مباشرة واختبار `SET ROLE aigas_runtime`. تظل الجاهزية على رابط Render معلّقة على رفع فرع الاختبار ونشر الإصدار المرفوع.
- أعاد `startGoogleAuth` حالة 200 باستخدام Neon Staging الفعلي. ثم أعادت نقطة تهيئة Neon حالة 302 إلى `accounts.google.com` مع `S256` و`state` وcallback التطوير المُدار. إتمام الدخول ورؤية رابط الحساب الفعلي ينتظر نشر النسخة وقيام المستخدم باختيار حساب الاختبار في Google.
- فحص Neon الإنتاج بالقراءة فقط أكد غياب `aigas_self_service_trials` و`aigas_auth_revocations` ودور `aigas_runtime`، وصفر روابط Google. الترحيلات وتغييرات الإعداد أعلاه تخص Staging.

يقبل بناء Render خدمة Staging بالمعرّف والاسم المحددين في عقد المنشأ. يرفض تشغيل Staging طلبات أي مضيف غير `brightai-auth-staging.onrender.com`. ما زالت مطابقة الالتزام ونظافة المصدر وسلامة أثر البناء مطلوبة. يحذف أمر بناء Staging نسخة السر التي يضعها Render داخل مجلد البناء، ويقرأ التشغيل السر من `/etc/secrets/`.
