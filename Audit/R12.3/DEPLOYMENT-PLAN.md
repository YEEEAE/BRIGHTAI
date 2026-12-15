# Deployment Plan — R12.3 (Owner-Approved, Not Executed)

> **لا تنفيذ تلقائي.** كل خطوة خارجية تحتاج تفويض المالك. الهدف: نقل `brightai.live` من static إلى Node SSR مع Google الحقيقي دون تعطيل التحقق من Release SHA أو استخدام قاعدة staging/audit إنتاجًا.

## 0. الشروط المسبقة (بوابة قرار)

- [ ] المالك راجع فرق R12.3 المحلي، ثم commit/push (الوكيل لا يدفع). يجب أن يكون SHA الجديد 40 حرفًا نظيفًا.
- [ ] موافقة على خطة Neon production (نسخة/فرع اختبار + ترحيل + دور تشغيل).
- [ ] موافقة على Render (خدمة/متغيرات/نشر) وCloudflare (DNS/Worker/كاش).
- [ ] حساب Google اختبار مخوّل (بريد حقيقي) لإدخال الموافقة يدويًا.
- [ ] قرار مزوّد AI إنتاجي أو إبقاء Secure Chat fail-closed.

## 1. Neon Production (بعد اعتماد منفصل)

1. **حفظ نقطة استعادة:** أنشئ فرع/نسخة من `young-frog-60183055 / br-young-bird-b43proeb` أو snapshot موثقًا قبل أي تغيير.
2. **فرع اختبار:** طبّق عليه دلتا الترحيلات حتى المخطط الحالي (مرجع rehearsed: 76 جدولًا، 0 جدول `aigas_*` بلا RLS، 18 FORCE على الأقل، سياسات ≥152 مقارنة audit). شغّل:
   ```bash
   # على فرع اختبار فقط
   npm run db:migration:rehearsal
   # ثم نسخة/فرع فعلي مع سجل الإيصالات؛ تحقق كتالوج:
   npm run db:catalog -- --help   # استخدم السكربت الحالي وفق وثائقه
   npm run db:parity
   ```
3. **تحقق المجموعة:** `aigas_auth_revocations` (RLS+FORCE+صلاحيات)، `aigas_trial_*`، دوال `aigas_run_trial_retention`/`aigas_purge_trial_workspace` مع منع EXECUTE عن الأدوار العميلة؛ `aigas_runtime` `NOSUPERUSER NOBYPASSRLS`.
4. **دور تسجيل دخول محدود:** أنشئ/اضبط دور login (مثل `aigas_app_login`) عضوا في `aigas_runtime` (SET ROLE)، بكلمة مرور مولدة وتدوير، ولا تستخدم `neondb_owner` في `DATABASE_URL`. تحقق بـ`SET ROLE aigas_runtime` و`SELECT current_user, rolsuper, rolbypassrls`.
5. **تطبيق الإنتاج:** في نافذة صيانة مع نسخة احتياطية مؤكدة، طبّق نفس الترحيلات على `production`، ثم شغّل فحوص `audit-runtime-posture.mjs` و`verify-runtime-rls.mjs` (قراءة رفض الكتابة) مقابل الإنتاج. **لا تنسخ بيانات staging/audit إلى الإنتاج.**
6. **Google Auth الإنتاج:** تحقق من Google Console أن Redirect URI المطابق هو URI الخاص بـNeon Auth production (وليس `/auth/google/callback/`). تحقق من `trusted_origins=https://brightai.live`, `allow_localhost=false`, `require_email_verification=true`. لا تغيّر provider دون سبب.

## 2. Render — خدمة Node الإنتاجية

**الخيار الموصى به:** خدمة Node مستقلة للإنتاج (أو ترقية `brightai-r51-audit` بعد إعادة تسميتها/اعتمادها كإنتاجية) بالإعدادات التالية (لا تغيّر `autoDeployTrigger` إلى auto قبل القفل):

- **Build:** `npm ci && npm run build`
- **Start:** `npm start` (`scripts/server.mjs`)
- **Health Check:** `/readyz/`
- **Region/Plan:** ohio / وفق قرار المالك (المرشح free؛ الأداء الإنتاجي يحتاج قرار خطة).
- **Commit:** SHA المدموج الكامل من main؛ اربطه في `AIGAS_RELEASE_SHA` (40 حرفًا) مع `AIGAS_REQUIRE_PINNED_RELEASE=true`. **لا تعطّل التحقق ولا تستخدم SHA مختصرًا.**
- **`render.yaml` مصدر الحقيقة** لاسم الخدمة الواحدة وعقد الأصل: إذا أنشأت خدمة جديدة فحدّث `name` في `render.yaml` (يتطلب اعتماد المالك) وتأكد `AIGAS_REQUIRE_CANONICAL_ORIGIN=true`.

**متغيرات الإنتاج (القيم السرية في لوحة Render فقط):**

| المتغير | القيمة/الشرط |
|---|---|
| `NODE_VERSION` | `22.23.5` |
| `HOST` / `PORT` | `0.0.0.0` / `10000` (أو قيمة Render) |
| `AIGAS_APP_ENABLED` | `true` |
| `AIGAS_REQUIRE_RLS` | `true` |
| `AIGAS_DB_RUNTIME_ROLE` | `aigas_runtime` |
| `AIGAS_REQUIRE_PINNED_RELEASE` | `true` |
| `AIGAS_REQUIRE_CANONICAL_ORIGIN` | `true` |
| `AIGAS_RELEASE_SHA` | SHA commit الإنتاج 40 حرفًا |
| `AIGAS_API_ORIGINS` | `https://brightai.live,https://www.brightai.live` (+ نطاق onrender للاختبار قبل cutover) |
| `AIGAS_GOOGLE_OAUTH_ENABLED` | `true` (بعد تحقق Neon Google) |
| `AIGAS_HEALTH_AUTH_PROBE` | `true` |
| `AIGAS_TRIAL_AUTH_SECRET` / `AIGAS_TRIAL_IP_HASH_SECRET` | أسرار ≥32 عشوائية (توليد آمن، لا تطبع) |
| `AIGAS_SC_CONTEXT_KEY` | HMAC ≥32 بايت لمتابعة المحادثة |
| `AIGAS_TRIAL_OPERATIONS` | `extended` فقط بقرار مالك (يفتح عمليات التجربة ضمن حصة 100) |
| `DATABASE_URL` | اتصال دور التسجيل المحدود على **Neon production** (وليس audit/staging) |
| `NEON_AUTH_BASE_URL` / `NEON_AUTH_JWKS_URL` | قيم فرع الإنتاج (`ep-quiet-resonance-b4ad4356.neonauth.c-6.us-east-2.aws.neon.tech`) |
| `BRIGHTAI_STAGING_ORIGIN` | **يجب ألا يُضبط** في الإنتاج |
| `AIGAS_SC_PROVIDER` / `OLLAMA_*` | فقط عند اعتماد مزوّد: Ollama يتطلب HTTPS خاص + `AIGAS_SC_OLLAMA_ENROLLMENT=approved` و`AIGAS_SC_OLLAMA_CONNECTIVITY=approved-private` + `OLLAMA_MODEL=qwen3.5:4b`؛ لا loopback في الإنتاج. بدونه Secure Chat fail-closed. |

**تنظيف:** أزل `GROQ_API_KEY`/`GEMINI_API_KEY`/نماذج غير مستخدمة من خدمة `BRIGHTAI` الثابتة (P1)، وأزل `AIGAS_TRIAL_OPERATIONS` من المرشح إذا لم يعد اختبارًا.

## 3. نشر والتحقق قبل DNS

1. commit/push بواسطة المالك؛ تأكد `git status` نظيف.
2. على الخدمة (onrender URL): تحقق:
   ```bash
   curl -sS https://<service>.onrender.com/readyz/ | jq '.release.commit,.dependencies,.state'
   # يجب commit == SHA، state=ready، portal=ENABLED، release.consistent=true
   for p in /app/lab/ /app/lab/firewall/ /app/lab/risk-engine/ /app/lab/human-gate/ /app/lab/ledger/ /app/lab/secure-chat/ /app/lab/kernel/; do
     curl -sS -o /dev/null -w "%{http_code} %{redirect_url} $p\n" https://<service>.onrender.com$p
   done
   curl -sS -o /dev/null -w '%{http_code}\n' https://<service>.onrender.com/auth/google/callback/
   npm run smoke:healthz -- --base https://<service>.onrender.com
   ```
3. اختبر Google OAuth على نطاق الخدمة (أضف origin في Neon Auth Trusted Origins مؤقتًا إن لزم، مع حفظ القيمة السابقة) بحساب اختبار؛ لا تعدّل الإنتاج قبل اعتماد.
4. تأكد من `301` لـ`/lab/*` و`/demo/*` على Node ومن `Cache-Control: no-store` للأسطح الخاصة.

## 4. Cloudflare Cutover (بعد الاعتماد)

1. احفظ DNS الحالي (CNAME `brightai.live` و`www` → `brightai-4x39.onrender.com`, proxied) وقواعد Worker `brightai-ga4-edge` (routes `brightai.live/*`, `www.brightai.live/*`) ولقطة إعدادات الكاش/WAF.
2. غيّر CNAME/ربط النطاق للخدمة Node الإنتاجية (أو Custom Domains على Render) مع إبقاء proxy؛ TLS full.
3. تحقق أن Worker الحافة لا يعترض `/app`/`/auth` (يجب أن يمررها مع رؤوس الأمان؛ راجع `cloudflare/workers/ga4-injector` — انشره فقط بتفويض للحصول على CSP/HSTS...). أزل worker `lab-public` المؤقت إن وجد.
4. نظّف/أصلح أثر `/lab/*` القديم: بعد تحويل النطاق إلى Node ستعيد `redirects.json` 301 إلى `/app/lab/*`. تحقق من عدم وجود ملفات static متبقية تُخدم من أصل قديم أو كاش Cloudflare (purge إن لزم).
5. تحقق نهائي على `https://brightai.live`:
   - 7 مسارات رسمية: 200 (أو 302 للدخول في حالة عدم جلسة؟ عام 200) مع no-store.
   - `/auth/*`, `/healthz/`, `/readyz/`, `/app/api/*` تعمل؛ `/readyz/` 200 commit=SHA.
   - `/lab/*`, `/demo/*` 301 إلى `/app/lab/*` وليس 200.
   - هيدرات CSP/HSTS/Referrer/XFO/Permissions/nosniff موجودة على HTML (public/private/confidential).
   - Google OAuth: CTA → accounts.google.com → consent → callback → `/app/lab/`؛ اختبار مستخدم جديد/حالي/خروج/عودة دون 404 أو حلقة.
   - مراقبة 24–48h: 5xx، 404، auth failures، rate limits، ledger integrity.

## 5. معايير الإيقاف (Kill Criteria)

أوقف/ارجع فورًا إذا: `/readyz/` غير ready أو commit ≠ SHA، حلقة تحويل في الدخول، ظهور 404 في رسم المسارات، تسرب no-store أو كاش للأسطح الخاصة، فشل عزل مستأجر أو RLS، أو فشل Google consent. راجع `ROLLBACK-PLAN.md`.

## 6. ما بعد الإطلاق

- تفعيل مراقبة PostHog/Sentry إن كانا معتمدين (بدون بيانات حساسة؛ GA4 يبقى على المضيفين العامين فقط).
- توثيق نتيجة Google الحقيقي وتحديث `Audit/R12.3/GOOGLE-OAUTH-EVIDENCE.md` بالـSHA واللقطات المنقحة.
- إغلاق المتغيرات القديمة وإزالة أسرار static.
