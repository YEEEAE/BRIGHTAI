# R11.1 · استعادة المختبر وإغلاق اختبار القبول — تقرير الأدلة

**التاريخ:** 2026-12-15
**HEAD المحلي:** `5a405600d247832c4160dd5847ff1e10eedde282` (main = origin/main)
**أداة:** Node `22.23.5` / npm `10.9.9` / Astro `7.4.13`
**المرجع الغائب:** تقرير R11.0 غير موجود في المستودع (سُلّم في المحادثة فقط). استُخدم خط الأساس المنصوص عليه، وأُعيد بناء المصفوفة من أدلة R10.4 الموجودة (`LAB-ROUTE-MATRIX.json`, `LEGACY-REDIRECT-MATRIX.json`, `SEO-INDEXABILITY-MATRIX.json`) بنفس الأوزان والمقام 49.
**الصلاحيات:** محلي + قراءة حيّة + Render candidate قراءة. لا push، لا نشر إنتاج، لا Render/DNS/Cloudflare/Neon Production، ولا migrations، ولا تعديل `.env`.

---

## 1. إثبات مكان الخلل

### 1.1 مقارنة النقاط الثلاث على الحالة الحالية

| المسار | Local (Node 22، بلا DB) | Candidate `brightai-r51-audit.onrender.com` | Production `brightai.live` |
|---|---|---|---|
| `/app/lab/` | 200 · `no-store` · `index, follow` | 200 · `no-store` · `index, follow` | **404** · `public, max-age=0, s-maxage=300` |
| `/app/lab/firewall/` | 200 · `no-store` · `index, follow` | 200 · `no-store` · `index, follow` | **404** |
| `/auth/trial/` | 200 | 200 | **404** |
| `/demo/` (قديم) | 301 → `/app/lab/` | 301 → `/app/lab/` | **404** |
| `/lab/firewall/` (قديم) | 301 → `/app/lab/firewall/` | 301 → `/app/lab/firewall/` | **200 — محاكاة قديمة** |
| `/healthz/` | 200 | 200 | **404** |
| ترويسة الاستجابة | كاملة (CSP/XFO/HSTS حسب السطح) | كاملة | 404 موحّد بلا `X-Robots-Tag` |

بصمة HTML للرئيسية متطابقة بين Candidate وProduction: `fd99d483733e5c25…` → **نفس المصدر، خدمة استضافة مختلفة**.

### 1.2 السبب المثبت

`brightai.live` يخدمه **موقع Render ثابت** (ناتج `dist/client`) لا خدمة Node. الدليل:

1. كل طلب — بما فيه 404 — يحمل `server: cloudflare` و`cache-control: public, max-age=0, s-maxage=300`، وهي ترويسة السطح الثابت، لا ترويسات التطبيق (`no-store` / `private, no-store`) التي يضبطها `src/middleware.ts` و`scripts/server.mjs`.
2. كل مسار غير موجود يعيد **نفس بصمة 404** `714876aa52c793ad…` → صفحة `404.html` ثابتة واحدة.
3. `/healthz/` و`/app/*` و`/auth/*` مسارات SSR لا ملفات، فلا يوجد ما يُخدَم → 404.
4. جدول `redirects.json` (259 صاعدة) يُطبَّق في `scripts/server.mjs` و`src/middleware.ts` فقط؛ السطح الثابت لا يقرأه، لذلك `/lab/*` و`/demo/*` ما زالت تعيد **200 بالمحاكاة القديمة** بدل 301.

**هذا هو السبب الوحيد المثبت لكل حالات 404 و0/9 تحويلات.** لا عيب في الكود: نفس المصدر على Node يعطي 7/7 مدخلًا و85/85 تحويلًا.

### 1.3 هوية خدمة Node والإصدار

`GET https://brightai-r51-audit.onrender.com/readyz/`:

```
service      srv-dc400fk9v7es73df3cc0 · brightai-r51-audit · web
commit       1c0138433f227cf8cf71c76e31a3a4f46e61da9e   (consistent: true)
artifact     builtAt 2026-12-15T07:29:39Z · node v22.23.5 · digest sha256:f6e040ad…
dependencies database READY · auth READY · authProbe ACTIVE · portal ENABLED
```

- `1c013843` موجود في المستودع وهو السلف المباشر لـ`5a405600`؛ الفرق بينهما **ملفات تدقيق فقط** + `cloudflare/workers/lab-public/index.mjs` (غير منشور)، وصفر تغيير في `src/`.
- **تصحيح للعقل:** السطر الذي يقول إن `1c013843` هو «Render Static» وإن خدمة Node عند `72050901` و`portal DISABLED` غير مطابق للواقع المُقاس. الخدمة Node هي `1c013843`، والبوابة **ENABLED**، وقاعدة البيانات **READY**.
- **هوية غير مثبتة:** `Render MCP` يعيد `unauthorized`، فلا يمكن قراءة `RENDER_GIT_COMMIT`/إعداد الموقع الثابت من لوحة Render. الإثبات كله من `/readyz/` والرؤوس.

---

## 2. العيوب المثبتة والمُصلحة في هذه الجولة

| # | العيب | الطبقة | الإصلاح | الدليل |
|---|---|---|---|---|
| D1 | أي مسار خاص **غير مُطابَق** تحت `/app` أو `/auth` يعيد 404 من `404.html` المُولَّد **قبل** middleware، بلا `Cache-Control` → استجابة قابلة للحفظ في المتصفح/الوسيط على سطح خاص | نقطة تشغيل Node (`scripts/server.mjs`) | عند `privateSurface` تُضبط `Cache-Control: private, no-store`, `CDN-Cache-Control`, `Cloudflare-CDN-Cache-Control`, `X-Robots-Tag: noindex` قبل التسليم، والترويسات التي يضبطها المعالج تتفوق عند `writeHead` فلا يتغير أي مسار مُثبَّت | قبل: `/app/lab/firewall/deep/` → 404 بلا كاش. بعد: 404 · `private, no-store, max-age=0` · `noindex`. المداخل العامة بقيت `no-store` + `index, follow` |
| D2 | تحويل حارس `/app/profile|settings/` إلى الدخول يحمل `CDN-Cache-Control` لكنه **يفتقد `Cloudflare-CDN-Cache-Control`** (استُخدم `portal: false`) → استجابة تحويل خاصة بلا سياسة حافة Cloudflare الكاملة | `src/middleware.ts` | صار `portal: true` فيُطبَّق كامل سياسة السطح الخاص | قبل: `cf=null`. بعد: `cloudflare-cdn-cache-control: no-store` |

اختبار انحدار جديد: `tests/private-surface-cache.test.mjs` (3/3، يغطي حالتَي تشغيل البوابة + يثبت أن 404 العام لم يُقيَّد ولم تُقيَّد المداخل العامة).

---

## 3. ما لا يُصلح داخل النطاق (طبقة الاستضافة)

| # | المطلوب | الطبقة الصحيحة | لماذا لم يُنفَّذ |
|---|---|---|---|
| H1 | ربط `brightai.live` + `www` بخدمة Node بدل الموقع الثابت، أو نشر نفس المصدر كخدمة Node وربط النطاق بها | Render (service/domain) + DNS/Cloudflare | تغيير إنتاج صريح خارج التفويض |
| H2 | تحويلات 301 على السطح الثابت. Render يطبّقها من لوحة الخدمة (rules) لا من ملف في المستودع، والخدمة الثابتة غير معلنة في `render.yaml` | Render Dashboard | تغيير إنتاج خارج التفويض |
| H3 | تنظيف أي 404 مخزَّن بعد التحويل | Cloudflare/Render | مترتب على H1؛ لا كاش قديم حاليًا (`cf-cache-status: DYNAMIC`) لكن `s-maxage=300` يدعو لذلك إن أُضيفت قاعدة كاش |

الملف `cloudflare/workers/lab-public/index.mjs` موجود كجسر مؤقت (proxy للمداخل السبعة من Node) لكنه **غير منشور**، ونشره تغيير Cloudflare ممنوع في هذه الجولة.

---

## 4. اختبار القبول — مصفوفة 49 حالة

الأوزان كما في R11.0: الوصول والفهرسة 15% · المصادقة 20% · المنتجات 40% (كل منتج 8%) · Kernel 10% · الخصوصية والتخزين 10% · الجوال وسطح المكتب 5%.
الحالة `BLOCKED` تبقى في المقام بلا نقاط، و`Coverage` تحسب المُنفَّذ فقط.
المصفوفة الكاملة والقيم لكل حالة: `matrix-<env>.json`؛ المُشغِّل: `matrix.mjs`.

| البيئة | الإصدار | ناجح / فاشل / محجوب | التغطية | الجاهزية |
|---|---|---|---|---|
| Local — البوابة مغلقة، بلا DB | `5a405600` | 21 / 2 / 26 | 46.94% | 26.50% |
| Local — البوابة مفتوحة، بلا DB | `5a405600` | 21 / 2 / 26 | 46.94% | 26.50% |
| **Candidate (Node)** | `1c013843` | **22 / 1 / 26** | 46.94% | **28.00%** |
| **Production (static)** | `1c013843` (HTML) | 1 / 22 / 26 | 46.94% | **2.50%** |
| Candidate بعد نشر D1+D2 | `5a405600` | — | — | 30.50% (متوقع: D2 = +2.5) |

| المجال | Candidate | Production |
|---|---|---|
| الوصول والفهرسة (15%) | 16/16 → **15.00** | 0/16 → 0.00 |
| المصادقة (20%) | 4/10 → **8.00** (6 محجوب) | 0/10 → 0.00 |
| المنتجات (40%) | 0/15 → **0.00** (كلها محجوبة) | 0/15 → 0.00 |
| Kernel (10%) | 0/2 → **0.00** (محجوب) | 0/2 → 0.00 |
| الخصوصية والتخزين (10%) | 3/4 → **7.50** (E3 محجوب) | 0/4 → 0.00 |
| الجوال وسطح المكتب (5%) | 0/2 → **0.00** (محجوب) | 0/2 → 0.00 |

**درجة المنتجات:** Firewall 0/8 · Human Gate 0/8 · Risk Engine 0/8 · Ledger 0/8 · Secure Chat 0/8 — **محجوبة لا فاشلة**. **Kernel 0/10 محجوب.**

فشل Local المحلي (B2, B3) بيئي لا وظيفي: بلا `NEON_AUTH_*` يظهر `/auth/trial/` بحالة مغلقة بلا روابط دخول، فلا يمكن تتبع مسار `returnTo`. Candidate ببيئته الحقيقية ينجح فيهما.

### 4.1 المقارنة مع R11.0

| | R11.0 (كما ورد) | R11.1 المُقاس |
|---|---|---|
| المداخل السبعة | 0/7 | Production 0/7 · Candidate 7/7 · Local 7/7 |
| التحويلات التسعة | 0/9 | Production 0/9 · Candidate 9/9 · Local 9/9 |
| `/auth/trial/` | 404 | Production 404 · Candidate 200 |
| الجاهزية | 6.25% | Production 2.50% · Candidate 28.00% |
| التغطية | 59.18% | 46.94% (23/49) |

الأرقام غير قابلة للمقارنة حرفيًا: ملف حالات R11.0 مفقود، وتغطيته المحسوبة سابقًا تشمل بنودًا تفاعلية دون حساب. لم أُخفِض التغطية بحذف حالات؛ الحالات نفسها في المقام، لكن ما لا يمكن إثباته بلا حساب صار `BLOCKED` صراحة.

---

## 5. فحوص مستقلة عن المصفوفة

| الفحص | النتيجة | الدليل |
|---|---|---|
| `check-origin.mjs candidate` (7 مداخل + 9 تحويلات + auth + api-contract) | **19/19 PASS** | `candidate.json` (أُعيد توليده) |
| `check-origin.mjs production` | 1/19 | `production.json` |
| `check-origin.mjs local` (7 + 85 تحويلًا) | **95/95 PASS** | `local.json` |
| سلامة جدول التحويلات | 259 صاعدة · 0 سلسلة · 0 مصدر مكرر · كل الأهداف بصيغة تامة | تحليل `redirects.json` |
| روابط داخلية قديمة في HTML المبني (`/lab/`, `/demo/`) | **0** | مسح `dist/client` |
| `tests/internal-link-graph` · `sitemap-regression` · `seo-build` · `seo-redirects` | 17/17 | تشغيل على البناء الحالي |
| `tests/lab-routes` · `settings-auth-navigation` · `google-auth` · `trial-lifecycle` · `trial-policy` · `healthz` · new | 41/41 | — |
| `npm run build` | exit 0 · 75 صفحة (7 SSR) | `sitemap` + `llms.txt` = 75 |
| `npm run typecheck` | 0 error · 0 warning · 12 hint | — |
| متصفح 390 و1440: الرئيسية → مدخل → منتج → الدخول مع `returnTo` → رجوع → تحديث | Candidate **18/18** · Local **18/18** · Production 8/18 | `browser-guest-*.json` |
| `robots`/`sitemap`/`llms` لا تضم `/app/profile`, `/app/settings`, `/app/trial`, `/auth` | PASS | E2 |
| 404 الإنتاج قابل للتخزين المشترك | مؤكد: `public, max-age=0, s-maxage=300` بلا `X-Robots-Tag` (لكن `cf-cache-status: DYNAMIC` الآن) | رؤوس مباشرة |

---

## 6. المحجوب وسببه

| الحالة | السبب المثبت | ما يلزم |
|---|---|---|
| B4–B9 (جلسة، رجوع، تحديث، تنقل، خروج) | لا حساب اختبار مصرَّح | حساب على بيئة معزولة |
| C1–C15 (تشغيل المنتجات الخمسة) | لا حساب + لا بيئة معزولة | نفس السبب |
| D1–D2 (Kernel) | نفس السبب | نفس السبب |
| E3 (لا بيانات بعد الخروج) | نفس السبب | نفس السبب |
| F1–F2 (الجوال/سطح المكتب داخل المختبر) | نفس السبب | نفس السبب |

**عائق مكتشف يمنع فتح ذلك آمنًا:** `.env` في شجرة العمل يربط `DATABASE_URL` و`NEON_AUTH_BASE_URL` بمشروع **`young-frog-60183055` / فرع `production`** (الفرع الافتراضي الأساسي)، و`branch_id` يخص فرع استعادة داخله. أي تشغيل بـ`npm run start:local` أو `start:trial` سيصادق ويكتب على إنتاج Neon. لذلك:
- لم يُشغَّل خادم بـ`.env`.
- لم يُنشأ حساب اختبار.
- `Google OAuth` يحتاج مزوّدًا مضبوطًا في Neon Auth (`AIGAS_GOOGLE_OAUTH_ENABLED` غير موجود، ومفاتيح `ClientـID`/`Clientـsecret` في `.env` لا يقرأها أي ملف في المستودع — اسم المفتاح يحتوي محرف تطويل).

**الإجراء المطلوب:** إنشاء/تسمية فرع Neon معزول، وضبط `.env` المحلي عليه، ثم تفعيل مزوّد Google في Neon Auth إن أريد اختبار الدخول التفاعلي.

---

## 7. الحكم

- **Local:** المداخل السبعة والتحويلات وSSR والفهرسة والسياسة الخاصة **مثبتة** على `5a405600`.
- **Candidate:** نفس الإثبات على `1c013843`؛ السياسة الخاصة تحتاج نشر D1/D2 لإكمال 30.50%.
- **Production:** **NO-GO**. لا مدخل واحد ولا تحويل واحد؛ السبب خدمة استضافة ثابتة على النطاق، لا الكود.
- **تشغيل المنتجات الخمسة وKernel والجلسة:** **BLOCKED** بلا حساب/بيئة معزولة، ولا تُحتسب جاهزية.

الطريق إلى قبول الإنتاج: تنفيذ H1 (ربط النطاق بخدمة Node على `5a405600` بعد نشر D1/D2) ثم إعادة تشغيل `check-origin.mjs production` و`matrix.mjs production` والرحلة التفاعلية بحساب مصرَّح؛ القبول عند 7/7 مداخل، 9/9 تحويلات، 5 منتجات، Kernel، وسلامة جلسة خاصة — لا قبل ذلك.
