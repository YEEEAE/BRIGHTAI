# R12.6-D08 · حسابي

[المعاينة](index.html) تعمل محليًا داخل المستودع. انتقل بين الملف والإعدادات واختر الحالة من أسفل الصفحة. «فشل الإجراء التالي» يختبر التعافي داخل الحوار. كل البيانات والتغييرات افتراضية، والتنزيل ملف مثال محلي. روابط الخصوصية والثقة والدخول تفتح الموقع الفعلي.

| العرض | الملف | الإعدادات | تأكيد الخروج | طلب الحذف | خطأ الحفظ |
|---|---|---|---|---|---|
| سطح المكتب | [1440](profile-1440.png) | [1440](settings-1440.png) | [1440](signout-1440.png) | [1440](deletion-1440.png) | [1440](error-1440.png) |
| التابلت | [768](profile-768.png) | [768](settings-768.png) | [768](signout-768.png) | [768](deletion-768.png) | [768](error-768.png) |
| الجوال | [390](profile-390.png) | [390](settings-390.png) | [390](signout-390.png) | [390](deletion-390.png) | [390](error-390.png) |

## الربط عند التنفيذ

اعتمد التصميم رموز [D00](../R12.6-D00/DESIGN-SYSTEM.md) من [D01](../R12.6-D01/README.md) والخطوط المحلية. يختصر التنقل إلى وجهتي الحساب في صف واحد تحت 861 بكسل. عند الدمج استخدم إطار التطبيق الحالي مرة واحدة. راجع [حدود الهوية والعزل والخصوصية](../../docs/PLATFORM-ARCHITECTURE.md) وأقسام 10–12. لم يظهر Profile.html في المستودع.

- [/app/profile/](../../src/features/account/profile/controller.ts) يعرض العضوية والدور من /app/api/kernel/ وإدارة الأعضاء والمنتجات من canManageMembers وcanManageProducts للمساحة المحددة. طابق tenant_id قبل دمج بيانات الملخص. لا تستنتج السلطة من الدور.
- [ملخص المساحة](../../src/server/trial/service.mjs) في /app/api/trial/workspace/summary/ يحدد products وcounts وlifecycle. الوقت ثابت في المثال. عند الدمج استخدم remaining_ms وأعد الجلب عند الصفر. أخفِ المؤقت للمؤسسة واحجب المحتوى عند غياب إذن القراءة. لا تعرض نفاد الحصة إلا عند 429 مع INFERENCE_QUOTA_EXCEEDED للمنتج نفسه. لا يعيد الملخص رصيد المحاولات.
- [/app/settings/](../../src/scripts/settings.ts) يستخدم الجلسة وemailVerified و/auth/api/list-accounts/ لتحديد ارتباط Google. الاسم وحده قابل للتعديل عبر /auth/api/update-user/ بطول 2–100. استخدم list-sessions وrevoke-session وrevoke-other-sessions ضمن /auth/api/، مع تمييز الجلسة الحالية بمعرّفها. الخروج العادي عبر auth.signOut(). عند انتهاء الجلسة استخدم /auth/sign-in/ مع returnTo المسموح لبدء Google مباشرة.
- [بيانات الحساب](../../src/server/kernel/account.mjs) عبر GET /app/api/account/export/، وحالة الطلب عبر GET /app/api/account/deletion/، والطلب والإلغاء عبر POST للمسار نفسه. التأكيد العربي مع الإقرار يقابل confirmation=DELETE. الإلغاء في PENDING فقط. عند تعذر قراءة الحالة أخفِ الإجراء، وأعد جلب الحالة بعد كل عملية.

شغّل `node Design/R12.6-D08/verify.cjs` من الجذر مع Chrome وPlaywright. يشمل 320 بكسل أيضًا مع حجب الشبكة. لا يغطي جلسة حية أو اعتماد وصول شامل.
