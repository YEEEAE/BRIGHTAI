# Render & Cloudflare Topology — R12.3

**وقت الرصد:** 2026-12-15 ~16:07–16:10 UTC.  
**المصادر:** Render CLI v2.15.1 + Render REST API (قراءة فقط عبر اعتماد CLI المخزن)، DNS العام، وفحوص HTTP فعلية. **Render MCP:** `unauthorized` في هذه الجلسة. **Cloudflare MCP/API:** غير متاح في الأدوات/الجلسة؛ لم تُجرَ أي تغييرات DNS/Workers/خدمات.

## 1. خدمات Render الحالية

| الخدمة | ID | النوع | autoDeploy | Commit الحي | Custom Domains | الغرض الحالي |
|---|---|---|---|---|---|---|
| `BRIGHTAI` | `srv-d7m5bcjbc2fs73826v20` | static_site | **yes** | `5fde9c850a6c2f36f9be3454899506fa8d1dbac1` (live 15:41Z) | `brightai.live` (verified), `www.brightai.live` (verified) | **يستقبل إنتاج brightai.live** — publishPath `dist/client` فقط |
| `brightai-r51-audit` | `srv-dc400fk9v7es73df3cc0` | web_service (Node) | no | `b17c37536f2338129ff5ad306c85ae4566d4f3de` (live 11:03Z) | لا شيء | مرشح Node SSR على نطاقه onrender فقط؛ يستخدم Neon audit |
| `brightai-auth-staging` | `srv-dc95jn8m7kps73fek4ng` | web_service (Node) | no | `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` (live 2026-12-10) | لا شيء | staging قديم؛ `/app/lab/` = 404 |

الأدلة الكاملة (الإعدادات، أسماء المتغيرات دون قيم سرية، آخر 3 نشرات): `evidence/render-topology.json`.

## 2. لماذا تعيد المسارات 404 على brightai.live؟

1. **DNS/Cloudflare:** `brightai.live` و`www.brightai.live` موجّهان (CNAME proxied) إلى `brightai-4x39.onrender.com`، وهو أصل Render **static** `srv-d7m5bcjbc2fs73826v20` (سجل CNAME الظاهر `gcp-us-west1-1.origin.onrender.com` عبر Cloudflare + A 172.67.169.70/104.21.27.121). الأدلة: `evidence/dns-observations.json` وR12.1 edge snapshot.
2. **البناء الثابت:** خدمة `BRIGHTAI` تبني `npm ci && npm run build` ثم تنشر `dist/client` فقط. لا تشغّل `scripts/server.mjs` ولا Astro SSR ولا APIs ولا `/auth/*`؛ لهذا:
   - المسارات الرسمية السبعة `/app/lab/*` → **404** (خطأ 404 ثابت بـ`cache-control: public, max-age=0, s-maxage=300`).
   - `/auth/*`, `/healthz/`, `/readyz/`, `/app/api/*`, `/api/*` → **404**.
   - **مهم:** `/lab/` و`/lab/firewall/` … `/lab/kernel/` (7 مسارات) و`/demo/governance/` ما زالت تعيد **200** بصفحات مختبر عام قديم (أثر ثابت قديم/غير محذوف على خدمة static). يجب إزالتها أو تحويلها عبر Node origin؛ هي ليست ضمن بناء الشيفرة الحالية (لا وجود لملفات `/lab/*` في `dist/client` المحلي).
3. **المرشح Node ليس مرتبطًا بالنطاق:** خدمة `brightai-r51-audit` لها 0 custom domains؛ تعمل فقط على `https://brightai-r51-audit.onrender.com`.
4. **حالة Worker/الحافة:** R12.1 سجّل قواعد `brightai.live/*` و`www.brightai.live/*` إلى `brightai-ga4-edge`؛ الردود الحية تُظهر `server: cloudflare` و`rndr-id` و`cf-cache-status: DYNAMIC`، لكن الهيدرات الأمنية الموجودة **`x-content-type-options: nosniff` فقط** (لا CSP/HSTS/Referrer/XFO/Permissions) — أي أن نسخة الحافة المنشورة قديمة/تمرر رأس الأصل. Worker `lab-public` المصدري لم يُثبت نشره؛ المسارات 404 تؤكد عدم توجيهها للمرشح. Cloudflare API/MCP غير متاح للتحقق من القواعد الحالية بدقة؛ يلزم تأكيد المالك.

## 3. المرشح Node الحالي — ما يعمل وما ينقص

**يعمل (رصد حي):**
- `/app/lab/` + المنتجات الخمسة + `/app/lab/kernel/` → **200** مع `Cache-Control: no-store, max-age=0` و`CDN-Cache-Control: no-store` و`Vary: Authorization, Cookie` و`X-Robots-Tag` المناسب.
- `/app/profile/`, `/app/settings/` → 302 إلى sign-in مع no-store.
- `/auth/sign-in/` → 302 sign-up؛ `/auth/sign-up/` و`/auth/trial/` → 200 no-store.
- `/auth/google/callback/` → 303 sign-up `google=unavailable` (لا علم Google).
- `/healthz/` → 200؛ `/readyz/` → 200: commit `b17c3753...`, `database: READY`, `auth: READY`, `authProbe: CACHED`, `portal: ENABLED`, `release.consistent: true`, service `brightai-r51-audit`.
- `/app/api/trial/workspace/summary/` و`/app/api/kernel/` بلا توثيق → **401**، `private, no-store, max-age=0`, `CDN-Cache-Control: no-store`.
- التحويلات القديمة: `/lab/*`, `/demo/` → **301** إلى `/app/lab/*`.

**ينقص للإنتاج:**
- Commit أقدم من الأساس (`b17c3753` مقابل `5fde9c85` + إصلاحات R12.3).
- **لا `AIGAS_GOOGLE_OAUTH_ENABLED`** في متغيرات الخدمة → `googleAuthEnabled()` false.
- لا `AIGAS_REQUIRE_PINNED_RELEASE` ولا `AIGAS_REQUIRE_CANONICAL_ORIGIN` في الخدمة الحية (موجودان/مطلوبان في `render.yaml`/العقد).
- `BRIGHTAI_STAGING_ORIGIN=https://brightai-r51-audit.onrender.com` موجود؛ يجب عدم وجوده في خدمة الإنتاج (وإلا يفرض عقد `isolatedStagingOrigin` سلوك staging).
- `AIGAS_TRIAL_OPERATIONS=extended` موجود على المرشح (يفتح عمليات التجربة)؛ قرار إنتاج منفصل.
- `DATABASE_URL` يشير إلى Neon audit `raspy-surf` (بيانات اصطناعية) — **لا يجوز كإنتاج**.
- `AIGAS_API_ORIGINS` مضبوط على نطاق onrender؛ الإنتاج يجب أن يضيف `https://brightai.live,https://www.brightai.live` (أو يعتمد الافتراضي المدمج في `trustedApiOrigin`).
- لا متغيرات نموذج (`AIGAS_SC_PROVIDER`, `OLLAMA_*`, `GROQ_*`) على المرشح → Secure Chat fail-closed.

## 4. متغيرات الخدمات (أسماء فقط؛ القيم السرية محجوبة)

- **`brightai-r51-audit`:** `AIGAS_API_ORIGINS, AIGAS_APP_ENABLED, AIGAS_DB_RUNTIME_ROLE, AIGAS_HEALTH_AUTH_PROBE, AIGAS_RELEASE_SHA, AIGAS_REQUIRE_RLS, AIGAS_TRIAL_AUTH_SECRET, AIGAS_TRIAL_IP_HASH_SECRET, AIGAS_TRIAL_OPERATIONS, BRIGHTAI_STAGING_ORIGIN, DATABASE_URL, HOST, NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL, NODE_VERSION`  
  **مفقود:** `AIGAS_GOOGLE_OAUTH_ENABLED`, `AIGAS_REQUIRE_PINNED_RELEASE`, `AIGAS_REQUIRE_CANONICAL_ORIGIN`, `AIGAS_SC_CONTEXT_KEY` (لازم لمتابعة المحادثة), ومتغيرات مزوّد الإنتاج.
- **`brightai-auth-staging`:** يحتوي `AIGAS_GOOGLE_OAUTH_ENABLED=true` و`AIGAS_REQUIRE_PINNED_RELEASE=true`، لكنه عند commit قديم و`/app/lab/` 404؛ لاحظ أن `NEON_AUTH_*` تشير إلى staging.
- **`BRIGHTAI` (static):** `GEMINI_API_KEY, GEMINI_MODEL, GROQ_API_KEY, GROQ_MODEL, NODE_ENV, NODE_VERSION, deepseekai_MODEL` — الأسرار غير مستخدمة في الشيفرة (لا مراجع لـ`GEMINI_API_KEY`/`deepseekai_MODEL`)، ويُوصى بإزالتها من خدمة ثابتة.

## 5. خطة الإصلاح (لا تُنفذ إلا بتفويض)

1. اختيار/إنشاء **خدمة Node إنتاجية** (يمكن ترقية `brightai-r51-audit` بعد إعادة تسميتها/توثيقها أو خدمة مستقلة) ببناء `npm ci && npm run build` وبدء `npm start` وفحص `/readyz/`؛ يجب أن يكون SHA البناء = HEAD المدموج وأن `AIGAS_REQUIRE_PINNED_RELEASE=true` و`AIGAS_REQUIRE_CANONICAL_ORIGIN=true` و`AIGAS_RELEASE_SHA` 40 حرفًا مطابقًا. لا تعطيل للتحقق.
2. ربط `DATABASE_URL` و`NEON_AUTH_*` بفرع **Neon الإنتاج** بعد ترحيل/تكافؤ معتمد (انظر `NEON-PARITY-REPORT.md`).
3. تفعيل `AIGAS_GOOGLE_OAUTH_ENABLED=true` بعد التحقق من Google provider/Trusted Origins في Neon الإنتاج.
4. اختبار الخدمة على نطاقها `*.onrender.com` (المسارات السبعة، OAuth، APIs، الجلسات) وتشغيل `verify:origin`/`smoke:healthz` مقابل commit.
5. تحويل Cloudflare CNAME لـapex/www من `brightai-4x39.onrender.com` إلى خدمة Node، مع الحفاظ على proxy ومراجعة قواعد الكاش/WAF/Worker؛ نشر Worker `ga4-edge` الحالي (لإضافة الهيدرات الأمنية) دون اعتراض `/app`/`/auth`؛ إزالة/تحويل أثر `/lab/*` القديم عبر Node (301) والتأكد من إزالة أي ملفات ثابتة قديمة.
6. تنفيذ تحقق ما بعد التحويل: `curl` للمسارات السبعة، `/readyz/` commit=SHA، إغلاق 404، `smoke:healthz`/`test:security:smoke`، ومراقبة 24 ساعة. خطة التراجع في `ROLLBACK-PLAN.md`.
