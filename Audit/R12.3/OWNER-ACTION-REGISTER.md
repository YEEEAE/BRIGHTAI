# Owner Action Register — R12.3

> كل إجراء خارجي أدناه **لم يُنفذ** ويحتاج تفويض المالك الصريح. الوكيل نفّذ الإصلاحات المحلية فقط.

| # | الإجراء | القيمة المطلوبة | الأثر | المخاطر | التراجع |
|---|---|---|---|---|---|
| **A** | مراجعة تغييرات R12.3 ثم `git add/commit/push` | Commit على main بـSHA كامل 40 حرفًا يحتوي: إصلاح 7 اختبارات، تقوية OAuth (`google-oauth-target.mjs`, `google-start.ts`, `auth-page.ts`), إصلاح متابعة Secure Chat، `render.yaml`, اختبارات/E2E | يثبت الإصدار ويمكّن `AIGAS_RELEASE_SHA` من مطابقة بناء نظيف | دفع إلى main يطلق static autoDeploy وGitHub Actions (خارج النطاق)؛ راجع diff أولًا | `git revert <sha>` (إنشاء commit عكسي)؛ static autoDeploy يعيد نشر السابق عند نجاح CI |
| **B** | اعتماد خطة Neon production: نسخة/فرع اختبار، دلتا ترحيلات، إثبات 76 جدولًا/RLS، ثم تطبيق في نافذة صيانة + إنشاء دور login محدود عضو `aigas_runtime` | فرع `young-frog-60183055 / br-young-bird-b43proeb`؛ `aigas_runtime` NOLOGIN + login role؛ `DATABASE_URL` للدور المحدود فقط | يزيل P0 (مخطط قديم/بلا RLS/بلا دور) ويسمح بتشغيل Node على الإنتاج | فقدان بيانات إن لم تُؤخذ نسخة؛ فشل ترحيل؛ توقف مؤقت | استعادة فرع Neon من نقطة الاستعادة؛ لا حذف جداول/IP revocations؛ الخطة في `NEON-PARITY-REPORT.md` و`ROLLBACK-PLAN.md` |
| **C** | تجهيز خدمة Node إنتاجية على Render (أو ترقية `brightai-r51-audit` كإنتاجية): تعيين commit HEAD، متغيرات البيئة، `AIGAS_GOOGLE_OAUTH_ENABLED=true`, `AIGAS_REQUIRE_PINNED_RELEASE=true`, `AIGAS_REQUIRE_CANONICAL_ORIGIN=true`, `AIGAS_RELEASE_SHA=<SHA>`, `AIGAS_SC_CONTEXT_KEY`, `AIGAS_TRIAL_AUTH_SECRET`, `AIGAS_TRIAL_IP_HASH_SECRET`; إزالة `BRIGHTAI_STAGING_ORIGIN`; إزالة أسرار `GROQ_API_KEY`/`GEMINI_API_KEY` من خدمة static | قائمة المتغيرات كاملة في `DEPLOYMENT-PLAN.md` §2 | يفعّل SSR/OAuth/APIs على Node ويزيل تسريب/فوضى الإعداد | نشر يفشل (SHA/بناء/readyz)، تعطّل مصادقة إن أخطئ في Neon؛ استخدام DB خطأ | إعادة نشر الخدمة السابقة/CNAME؛ إيقاف العلم Google؛ راجع `ROLLBACK-PLAN.md` |
| **D** | Cloudflare cutover: تحويل CNAME لـ`brightai.live` و`www.brightai.live` من `brightai-4x39.onrender.com` إلى Node origin؛ مراجعة routes/Worker `ga4-edge` ونشر نسخته الحالية للهيدرات؛ إزالة/تنظيف أثر static `/lab/*` القديم وقواعد الكاش | حفظ DNS/routes السابقة أولًا؛ proxy مفعّل؛ TLS full | يحوّل النطاق الرسمي إلى التطبيق، يزيل 404 و`/lab/*` 200، ويعيد CSP/HSTS... | انقطاع/تسرب كاش/تعارض Worker؛ 404/loop مؤقت | استعادة CNAME إلى `brightai-4x39.onrender.com` وحفظ/استعادة routes؛ إعادة نشر Worker السابق؛ `ROLLBACK-PLAN.md` §4 |
| **E** | اختبار Google OAuth الحقيقي بحساب اختبار مخوّل | إدخال البريد/كلمة مرور/موافقة Google **يدويًا** من المالك (لا ترسل أسرارًا في المحادثة)؛ التأكد من Redirect URI في Google Console = URI مزوّد Neon Auth وليس `/auth/google/callback/`؛ اختبار مستخدم جديد ثم خروج ثم عودة | إثبات Google الحقيقي وإغلاق `NOT RUN` | فشل redirect URI/state أو رفض بريد/إقامة | إيقاف `AIGAS_GOOGLE_OAUTH_ENABLED=false`؛ استعادة إعداد Google/Trusted Origins السابق |
| **F** | قرار مزوّد AI الإنتاجي: (1) نقطة Ollama خاصة بـHTTPS + `AIGAS_SC_OLLAMA_ENROLLMENT=approved` + `AIGAS_SC_OLLAMA_CONNECTIVITY=approved-private`، أو (2) سجل اعتماد Groq كامل + مفاتيح؛ أو الإبقاء مغلقًا | لا `localhost` من Render ولا تعرّض 11434؛ قرار مكتوب للاعتماد والإقامة والاحتفاظ | يفعّل Secure Chat الإنتاجي أو يبقيه fail-closed | بيانات/تكلفة/إقامة/أمن | إبقاء `AIGAS_SC_PROVIDER` غير مضبوط أو إزالة العلم؛ Secure Chat يعيد 403/503 مغلقًا بأمان |
| **G** | قرار `AIGAS_TRIAL_OPERATIONS` في الإنتاج | `extended` فقط بموافقة (حصة 100/منتج) أو تركه browse-only | يفتح عمليات التجربة الخمس | استهلاك حصة/كتابة بيانات اصطناعية | إزالة المتغير وإعادة النشر |
| **H** | إصلاح هارنس PG (`verify-contracts-local`) اختياريًا | إضافة أسماء env الناقصة للتخطي 13 اختبارًا | رفع تغطية DB المحلية | وقت تنفيذ أطول | تعديل سكربت محلي فقط |
| **I** | التحقق من قواعد Cloudflare الحالية (MCP غير متاح) | لقطة DNS/routes/WAF/Cache + نشر Worker الحالي | تأكيد الهيدرات ومنع الكاش الخاص | تغيير إعداد حافة | استعادة اللقطة |

## ترتيب التنفيذ المقترح

`A` (commit/push) → `B` (Neon) → `C` (Render Node + env) → اختبار على onrender → `D` (Cloudflare) → `E` (Google حقيقي) → `F/G` (مزوّد/تجربة) → `I` (تحقق الحافة).

## ما يمكن للوكيل فعله فور التفويض

- تنفيذ إعدادات Render عبر API/CLI (مع عدم طباعة الأسرار)، تشغيل النشر ومراقبة `/readyz/`.
- مساعدة المالك في أوامر التحقق (curl/smoke/preflight) وقراءة النتائج.
- تحديث التقارير بالأدلة بعد كل خطوة.
- **لا** يدخل بيانات Google ولا يوافق نيابة عن المالك، ولا يدفع/ينشر دون نص تفويض صريح.
