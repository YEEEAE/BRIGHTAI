# R12.3 — Production Activation & Real Google Authentication Closure

**التاريخ:** 2026-12-15  
**الأساس (Baseline):** `5fde9c850a6c2f36f9be3454899506fa8d1dbac1`  
**حالة شجرة العمل:** إصلاحات محلية غير مدفوعة/غير منشورة على الأساس (بدون commit أو push أو deploy).  
**البيئة المحلية المنفذة:** macOS / Node `v22.23.5` / npm `10.9.7` / Chrome (Playwright `1.65.1`) / PostgreSQL `18.6` محلي معزول / Ollama `0.40.18` على `127.0.0.1:11434` بموديل `qwen3.5:4b`.

---

## 1. الحكم النهائي

| البيئة | الحكم | الملخص |
|---|---|---|
| **LOCAL ACCEPTANCE** | **PASS (محدود)** | البناء وtypecheck والحزمة (962 نجاح / 0 فشل / 29 متجاوز) وE2E المتصفح مع Google Fixture والمنتجات الخمسة وإكمال Secure Chat المحلي الحقيقي ومتابعة المحادثة: PASS. التحقق من حساب Google الحقيقي نفسه يبقى خارج المحلي (OWNER). |
| **STAGING ACCEPTANCE** | **BLOCKED / PARTIAL** | المرشح `brightai-r51-audit` يخدم SSR والمسارات السبعة، لكنه عند `b17c3753` (أقدم من الأساس)، بلا `AIGAS_GOOGLE_OAUTH_ENABLED`، ويستخدم قاعدة audit لا قاعدة إنتاج. staging (`brightai-auth-staging`) عند `69e872cc` و`/app/lab/` = 404. |
| **PRODUCTION ACCEPTANCE** | **NO-GO / BLOCKED** | `brightai.live` ما زال يخدم الموقع الثابت: المسارات الرسمية السبعة و`/auth/*` و`/healthz/` و`/readyz/` و`/app/api/*` تعيد **404**، و`/lab/*` القديمة ما زالت تعيد **200** بمختبر عام قديم، والهيدرات الأمنية الحيّة `nosniff` فقط. لا يوجد Node origin مرتبط بالنطاق، وقاعدة Neon الإنتاج (31 جدولًا، 2 سياسة، بلا `aigas_runtime`) ليست متكافئة. |

> **لا يُمنح قبول الإنتاج بناءً على نجاح المحلي.** الإجراءات الخارجية (commit/push، ترحيل Neon الإنتاج، نشر Render، DNS/Cloudflare، حساب Google الحقيقي) تحتاج تفويض المالك وهي مسجلة في `OWNER-ACTION-REGISTER.md`.

---

## 2. ما تم إصلاحه وتنفيذه محليًا

### 2.1 الاختبارات السبعة الفاشلة (R12.2: 953 PASS / 7 FAIL / 29 SKIP)

- **السبب الجذري:** عقد قديم في `tests/api-contract.test.mjs` يتوقع `503` لكل `/auth/api/*` عند غياب الإعداد، بينما قرار R12.2 المعتمد (commit `2323fd10`) ألغى مسارات البريد/OTP وأعاد لها `404 AUTH_ROUTE_UNAVAILABLE` قبل الاتصال بالمزوّد. الاختبار الصريح `tests/auth-password-recovery.test.mjs` يوثق القرار.
- **الإصلاح:** أُضيفت قائمة `retiredAuthRoutes` في عقد الاختبار، وتُتحقق الآن من `404` **وكود `AUTH_ROUTE_UNAVAILABLE`** مع بقاء `503` لبقية مسارات `/auth/api/*`. لم يُحذف أي اختبار ولم تُخفف أي شروط.
- **النتيجة:** **962 PASS / 0 FAIL / 29 SKIP** من 991 اختبارًا (أُضيف اختباران جديدان لتحقق هدف OAuth على العميل). التفاصيل: `FAILED-TESTS-CLOSURE.md`.

### 2.2 تقوية Google OAuth المباشر

- `src/shared/google-oauth-target.mjs` (جديد): تحقق صارم من هدف التحويل الصادر من الخادم؛ يقبل فقط:
  1. `https://accounts.google.com/o/oauth2/v2/auth` بعقد `response_type=code` و`S256` و`code_challenge` 43 حرفًا و`redirect_uri` HTTPS و`state`،
  2. أو نقطة `Neon Auth` `…/sign-in/social/init?token=…` على مضيف `*.neonauth.*.aws.neon.tech` بمعامل `token` وحيد.
  يرفض أي HTTPS آخر، أو credentials/fragment/port/path/params مخالفة.
- `src/scripts/google-start.ts`: منع إرسال طلبات OAuth مكررة عند النقر المتكرر عبر مشاركة وعد (promise) واحد قيد التنفيذ لنفس الوجهة؛ واستبدال شرط `startsWith('https://')` بفحص القائمة المسموحة أعلاه.
- `src/scripts/auth-page.ts`: توحيد زر Google في صفحة الحساب مع `startGoogleOAuth` بدل طلب خام مكرر.
- أثبت E2E المتصفح أن نقرتين سريعتين على CTA ترسلان **طلب بدء واحدًا فقط** (`/auth/google/start/` POST = 1)، وأن الإلغاء/الفشل لا يسببان حلقة تحويل، وأن الجلسة الصالحة تتخطى Google، وأن الخروج لا يعيد الدخول إلى Google، وأن إعادة الدخول تحافظ على نافذة التجربة 48 ساعة دون تصفير.

### 2.3 عيب واجهة Secure Chat

- `src/features/governance-lab/secure-chat/controller.ts`: أزرار «متابعة المحادثة» بقيت مخفية بعد نجاح الرد لأن `renderFollowUps()` كانت تُستدعى قبل تحرير `controller`. أُصلح الشرط واستُدعيت بعد `finally`، وأثبت E2E إرسال متابعة حقيقية ثانية إلى `qwen3.5:4b` عبر Ollama المحلي (`assistant-block` = 2).

### 2.4 تجهيز مصدر النشر

- `render.yaml`: إعلان أسماء متغيرات الإنتاج المطلوبة دون قيم (`AIGAS_GOOGLE_OAUTH_ENABLED`, `AIGAS_API_ORIGINS`, `AIGAS_TRIAL_AUTH_SECRET`, `AIGAS_TRIAL_IP_HASH_SECRET`, `AIGAS_SC_CONTEXT_KEY`, `AIGAS_TRIAL_OPERATIONS`) مع توضيح أن الإنتاج يستخدم فرع Neon الإنتاج فقط، وعدم تعطيل `AIGAS_REQUIRE_PINNED_RELEASE` أو `AIGAS_RELEASE_SHA`.

---

## 3. نتائج التحقق الفعلية (أدلة)

| الفحص | النتيجة | الدليل |
|---|---|---|
| `npm run typecheck` | **PASS** — 0 أخطاء / 0 تحذيرات / 12 تلميحات (279 ملفًا) | `evidence/typecheck.log` |
| `npm run build` | **PASS** — 75 صفحة عامة، 7 SSR، `version.json: 5fde9c850a6c` | `evidence/build.log` |
| `node --test --test-concurrency=3 tests/*.test.mjs` | **PASS** — 991 اختبارًا: 962 PASS، 0 FAIL، 29 SKIP (المتجاوزة مصنفة ومبررة) | `evidence/unit-tests.log`, `evidence/tests-summary.json` |
| DB migration rehearsal (PG18.6) | **PASS** — fresh/delta/resume/failureResume = 76 جدولًا، 16 حالة سلبية، 0 findings مفتوحة | `evidence/db-migration-rehearsal.json` |
| E2E متصفح: Google Fixture + 5 منتجات + Kernel/Profile/Settings + جلسة/خروج/عودة + جوال | **PASS** — `no404=true`, `sessionReuse=true`, `reLoginPreservedTrialWindow=true`, `secureChatProvider=FAIL_CLOSED` (وضع production بلا مزوّد) | `evidence/google-direct-e2e.log` |
| E2E متصفح + Ollama محلي (`NODE_ENV=test`, `qwen3.5:4b`) | **PASS** — `secureChatProvider=LIVE` مع رد حقيقي ومتابعة محادثة ثانية | `evidence/google-direct-live-ollama.log` |
| اختبار الإكمال المحلي الحقيقي T16 | **PASS** — `servedModel=qwen3.5:4b`, tokens 24/7/31, correlation مثبت | `evidence/t16-live-synthetic.log` |
| فحوص HTTP الحية | الإنتاج: 7 مسارات 404 + `/lab/*` 200 قديمة؛ المرشح: 7 مسارات 200 + APIs 401 + redirects 301 | `evidence/live-http-probes.json`, `evidence/legacy-routes-probes.json`, `ROUTING-MATRIX.json` |
| Render topology (قراءة فقط) | 3 خدمات؛ static `BRIGHTAI` autoDeploy=yes وcustom domains verified؛ المرشح `b17c3753`؛ staging `69e872cc` | `evidence/render-topology.json` |
| Neon parity (قراءة فقط) | الإنتاج 31 جدولًا/2 سياسة/بلا `aigas_runtime`؛ audit 76/152/0 بلا RLS؛ staging-rapid 76/149 و2 بلا RLS | `evidence/neon-parity.json` |

### ما لم يُنفذ (بصدق)

- **حساب Google الحقيقي وإدخال بيانات الاعتماد:** لم يُنفذ؛ يحتاج المالك/حساب اختبار مخوّل. Google Fixture ليس دليلًا على نجاح Google الحقيقي. إعداد Neon Auth الإنتاج لـGoogle (standard provider، trusted origin `https://brightai.live`) مُتحقق منه قراءةً فقط.
- **نشر commit/push أو Render deploy أو تغيير DNS/Cloudflare أو ترحيل Neon الإنتاج:** لم يُنفذ؛ ممنوع دون تفويض المالك.
- **مزوّد الإنتاج:** `AIGAS_SC_PROVIDER=ollama` محليًا يعمل مع `qwen3.5:4b` على loopback؛ الإنتاج يحتاج قرار مالك + نقطة HTTPS خاصة معتمدة (أو Groq مع سجل اعتماد). لا `localhost` من Render ولا تعريض 11434.
- **GitHub Actions:** لم يُعالج حسب التعليمات.

---

## 4. العوائق الحرجة (P0/P1) قبل الإنتاج

**P0:**
1. `brightai.live` يخدم Render static `srv-d7m5bcjbc2fs73826v20` (`dist/client`) وليس Node؛ كل مسارات التطبيق والمصادقة والـAPIs تعيد 404.
2. `/lab/*` القديمة (7 مسارات) و`/demo/governance/` ما زالت تعيد 200 على الموقع الثابت (مختبر عام قديم/تطبيق موازٍ)، بينما Node يحوّلها 301 إلى `/app/lab/*`.
3. لا يوجد Node origin إنتاجي: المرشح `brightai-r51-audit` عند `b17c3753` وليس HEAD، بلا `AIGAS_GOOGLE_OAUTH_ENABLED`، ويستخدم قاعدة audit (سنتثيتك) وليس قاعدة الإنتاج.
4. Neon الإنتاج `young-frog` بمخطط قديم (31 جدولًا/2 سياسة) وبلا دور `aigas_runtime`/جداول التجربة والإبطال → تشغيل التطبيق عليه يفشل/غير آمن.

**P1:**
5. الهيدرات الأمنية الحية على `brightai.live` `nosniff` فقط (غياب CSP/HSTS/Referrer-Policy/XFO/Permissions-Policy) بسبب Worker قديم/عدم مرور الطلبات على Node.
6. المرشح ينقصه `AIGAS_REQUIRE_PINNED_RELEASE` و`AIGAS_REQUIRE_CANONICAL_ORIGIN`، وعليه `BRIGHTAI_STAGING_ORIGIN` يجب إزالته في الإنتاج.
7. الخدمة الثابتة `BRIGHTAI` تحمل متغيرات أسرار (`GROQ_API_KEY`, `GEMINI_API_KEY`) غير مستخدمة في الكود؛ يجب إزالتها من بيئة الموقع الثابت.
8. مزوّد النموذج الإنتاجي غير معتمد (`NOT_APPROVED`)؛ Secure Chat الإنتاجي يجب أن يبقى fail-closed حتى الاعتماد.

---

## 5. المخرجات

- `PRODUCTION-READINESS.json` — حالة البوابات والبيئات.
- `GOOGLE-OAUTH-EVIDENCE.md` — تدقيق وتسلسل التحقق.
- `ROUTING-MATRIX.json` — مصفوفة المسارات والأدلة.
- `RENDER-CLOUDFLARE-TOPOLOGY.md` — الطوبولوجيا الحية وسبب 404.
- `NEON-PARITY-REPORT.md` — تكافؤ الفروع والفجوة.
- `FIVE-PRODUCT-E2E.json` — نتائج المنتجات الخمسة.
- `FAILED-TESTS-CLOSURE.md` — إغلاق 7 فاشلة وتصنيف 29 متجاوزة.
- `SECURITY-ACCEPTANCE.md` — نتائج الأمان والقيود.
- `DEPLOYMENT-PLAN.md` — خطة تنفيذ قابلة للتطبيق فور الاعتماد.
- `ROLLBACK-PLAN.md` — خطة التراجع.
- `OWNER-ACTION-REGISTER.md` — الإجراءات الخارجية المطلوبة من المالك.
- `FINAL-SCORECARD.json` — الدرجات والفصل بين القبولات.
- `evidence/` — الأدلة الخام (بدون أسرار).
