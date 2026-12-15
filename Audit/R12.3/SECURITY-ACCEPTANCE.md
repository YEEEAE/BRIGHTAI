# Security Acceptance — R12.3

**النطاق:** مراجعة الكود + الاختبارات + الفحوص الحية (قراءة فقط). **لا يُمنح أمان الإنتاج** قبل إغلاق عوائق `PRODUCTION-READINESS.json`.

## 1. مصفوفة الضوابط

| الضابط | الحالة المحلية | الحالة الإنتاجية | الدليل والتفاصيل |
|---|---|---|---|
| Tenant Isolation | PASS محليًا | **BLOCKED** | RLS + `setTenantScope`/`setActorScope` مع `SAVEPOINT` وقراءة GUC؛ E2E: مساحة A لا تكتب/تقرأ B، ورفض معرف موافقة من مؤسسة أخرى (404) في `trial-workspace`/وحدات؛ `verify-trial-local` DB tests لها عيوب env تسمية. الإنتاج 31 جدولًا/2 سياسة و0 FORCE RLS ولا `aigas_runtime` → غير مقبول. |
| RBAC وEntitlements | PASS محليًا | BLOCKED | `labRoleForKernelRole` (MEMBER→ANALYST)، `withTrial` يتطلب `can(role, operation)` واستحقاق المنتج، فصل المهام في Human Gate (E2E: requester لا يعتمد طلبه). |
| Session Revocation | PASS محليًا | NOT VERIFIED حيًا | قطع `aigas_auth_revocations` ذري + منع JWT قديم؛ `auth-revocation-db` (يتخطى بلا DB)، وتسجيل الخروج يمسح الكوكيز ويثبت E2E اختفاء الجلسة و401. |
| Secure Cookies | PASS | NOT VERIFIED حيًا | `__Host-brightai-auth.*` بلا Domain، `Secure; HttpOnly; SameSite=Lax`؛ E2E يفحص الخصائص؛ كوكيز Google flow/challenge `__Host` Hellip. |
| Cache-Control: no-store | PASS (Node) | **FAIL على static** | Node (المرشح): `private, no-store, max-age=0` + `CDN-Cache-Control: no-store` لكل `/app/*` و`/auth/*` وAPIs؛ الإنتاج الثابت يرسل `public, max-age=0, s-maxage=300` لكل شيء (ومنها 404)، ولا يوجد `CDN/Cloudflare-CDN` على مسارات خاصة. |
| Rate Limiting | PASS (اختبارات/كود) | NOT VERIFIED حيًا | `consumeDatabaseRateLimit` لعمليات الكتابة في `withTrial`، حدود endpoint، `authEvents`؛ اختبارات المرحلة تمر؛ production SQLite/Neon غير مقبول بعد. |
| Trial Expiration | PASS محليًا | NOT VERIFIED حيًا | آلة حالات 48h → expiring → read_only_export → purged؛ E2E يثبت 48h دون تصفير بعد إعادة الدخول؛ اختبارات lifecycle/window تمر؛ purge يحتاج سياسة احتفاظ معتمدة. |
| Data Retention | PARTIAL | BLOCKED | سياسة 48h + 7d export ثم purge في الكود؛ وظيفة `aigas_run_trial_retention` تتطلب صلاحية خاصة؛ سياسة الاحتفاظ/النسخ الاحتياطية غير معتمدة (`PENDING_APPROVAL`) — لا ادعاء امتثال. |
| RLS | PASS محليًا | **FAIL** | Rehearsal PG18: 76 جدولًا، 0 جدول `aigas_*` بلا RLS، 16 حالة سلبية، `SECDEF-0016-ACL` مغلق. Neon: audit 76/0 بلا RLS، staging-rapid جدولان بلا RLS، production 31 جدولًا/2 سياسة/0 FORCE. |
| منع الوصول غير المصرح APIs | PASS (Node) | **FAIL (static)** | المرشح: `/app/api/trial/workspace/summary/` و`/app/api/kernel/` بلا توثيق = 401 + no-store (`evidence/live-http-probes`). الإنتاج: 404 لأن static. APIs تستخدم `apiBoundary` مع منع CORS، ترويسات `X-Request-ID`، رسائل أخطاء منقحة. |
| منع تسريب الأسرار | PASS (اختبارات) مع ملاحظة | ملاحظة | `security-t19-secrets` ضمن الحزمة الناجحة؛ لا أسرار في `render.yaml` ولا في السجلات/الأدلة. **ملاحظة:** خدمة `BRIGHTAI` الثابتة تحمل `GROQ_API_KEY`/`GEMINI_API_KEY` غير مستخدمة في الشيفرة؛ يجب إزالتها (P1). لا طباعة لقيم env في أدلة R12.3. |
| الخصوصية والتحليلات (GA4/PostHog) | PASS محليًا | NOT VERIFIED حيًا | `GoogleAnalytics.astro` يعمل فقط على `brightai.live`/`www` ويستبعد `/app`, `/auth` (privateSurface) ويقصر query/referrer على allowlist. PostHog خادمي فقط بلا SDK عميل، خلف بوابة صارمة (`AIGAS_MONITORING_APPROVAL_REF`, environment, full release SHA, `AIGAS_ANALYTICS_APPROVAL_REF`, beta scope, `phc_` key, host HTTPS، kill switch) وأحداث محددة فقط بلا معرّف مستخدم/مؤسسة/GeoIP. Edge `ga4-edge` يطابق السياسة محليًا باختبار تكافؤ؛ النسخة الحية على Cloudflare لا تضيف CSP (رأس nosniff فقط) ويجب نشر النسخة الحالية بعد الاعتماد. |
| OAuth/Open Redirect/CSRF | PASS محليًا | BLOCKED (لا Node origin/علم) | تفاصيل في `GOOGLE-OAUTH-EVIDENCE.md`؛ اختبار النقر المزدوج، رفض الوجهات الخارجية، تحديات التدفق، جلسة موثقة. |
| Fake Runtime / Fake Results | PASS محليًا | FAIL على static؟ | Secure Chat fail-closed بلا مزوّد (E2E production-mode)؛ عند تعطل النموذج لا رد مساعد وهمي. اختبار T16 حقيقي محلي. أما `/lab/*` القديمة على الإنتاج فهي مختبر عام قديم/محتوى سابق يجب إزالته. |

## 2. عوائق أمنية للإنتاج

1. **P0 — أصل static على النطاق:** لا يطبق أي من ضوابط الترويسات الخاصة أو تحويلات الحماية؛ يخدم `/lab/*` قديمة.
2. **P0 — Neon production:** مخطط قديم/RLS ناقص/بلا دور least-privilege؛ استخدام audit/staging قاعدة إنتاج ممنوع.
3. **P1 — الهيدرات الحية:** `brightai.live` يعيد `X-Content-Type-Options: nosniff` فقط؛ CSP/HSTS/Referrer-Policy/X-Frame-Options/Permissions-Policy غائبة (المرشح Node يعيدها كاملة).
4. **P1 — أسرار في خدمة static:** إزالة `GROQ_API_KEY`/`GEMINI_API_KEY` من خدمة الموقع الثابت (حتى إن لم تُستخدم في الكود).
5. **P1 — مزوّد AI:** غير معتمد للإنتاج؛ لا تعرّض Ollama 11434 ولا تفترض أن `127.0.0.1` على Render يصل لجهاز المالك.
6. **P1 — Worker/Edge:** يجب نشر نسخة `ga4-edge` الحالية التي تضيف الهيدرات الستة وتكافؤ CSP، والتأكد أن قواعد الكاش لا تتجاوز `no-store` للأسطح الخاصة.

## 3. الأدلة

- `evidence/unit-tests.log` (962 PASS، يشمل suites الأمن/العقود/الترويسات/الخصوصية).
- `evidence/db-migration-rehearsal.json` (RLS/سياسات/أدوار/حالات سلبية).
- `evidence/live-http-probes.json` + `evidence/local-http-probes.json` (ترويسات no-store/الأمن).
- `evidence/google-direct-e2e.log` (كوكيز/جلسة/خروج/انتهاء جلسة/CSRF عمليًا).
- `evidence/neon-parity.json`.
