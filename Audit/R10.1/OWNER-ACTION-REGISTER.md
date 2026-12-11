# سجل إجراءات المالك — R10.1

**لا يوجد Production GO.** كل ما يلي تغييرات خارجية لم تُنفّذ. الموافقة على بند لا تعني الموافقة على غيره.

## الحقائق التي تستند إليها الطلبات

- الإنتاج `brightai.live` + `www` → Cloudflare → Render Static Site `brightai-4x39` → 404 لكل مسار SSR.
- `brightai-auth-staging` يخدم `69e872cc…` بجاهزية `database=READY, auth=READY, portal=ENABLED`، وكل مصفوفة المسارات ناجحة.
- `brightai-r51-audit` يخدم بناءً قديمًا `72050901…`؛ أي deploy للحالي يفشل بـ`release_sha_mismatch(built=69e872cc, claimed=72050901)` بسبب `AIGAS_RELEASE_SHA` قديم في اللوحة.
- Neon: staging عند `0062` (76 جدولًا، 149 سياسة، جدولان بلا RLS، وأعمدة `0064/0065` غائبة)؛ الإنتاج 31 جدولًا، سياستان، 124 منحة مفتوحة، بلا سجل ترحيل.
- الإصلاح `0066` + ثابت الـrehearsal جاهزان محليًا، والـrehearsal PASS (76 جدولًا، 0 بلا RLS).
- تدفق Google مثبت حتى شاشة موافقة Google؛ لا يوجد consent بشري.

---

## إجراء A — إصلاح مرشح Node ونشر SHA معتمد (مطلوب الآن)

الخدمة: `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`). Auto Deploy يبقى **Off**.

1. احذف متغير اللوحة `AIGAS_RELEASE_SHA` فقط (قيمته الحالية `72050901a30c4d89fd87a53e1cf1f59deb36adb6`). لا تلمس `scripts/build-version.mjs` ولا تعطّل البوابة؛ `RENDER_GIT_COMMIT` يبقى المصدر الملزم.
2. اضبط Health Check Path إلى `/readyz/`.
3. تحقق أن `DATABASE_URL` و`NEON_AUTH_*` تشير إلى قاعدة القبول المعتمدة (البند B)، دون إرسال أي سر.
4. نفّذ Manual Deploy لـ`b4f4363a9eea17f037a950ba8df637d74efd1b1b` (أو SHA معتمد أحدث تعلنه أنت).
5. اقبل المرشح فقط إذا: `/readyz/` = 200 و`release.consistent=true` وcommit = SHA المنشور، ثم مسارات `/`, `/products/*`, `/app/*`, `/auth/*`, `/readyz/`, `/app/api/*` حسب مصفوفة القبول.
6. لا DNS، لا custom domains، لا Worker، ولا deploy لخدمة Static.

## إجراء B — ترقية مخطط قاعدة القبول (مطلوب مع A)

اختر واحدًا:

**B1 (المفضل):** ترقية `rapid-smoke-85386515` / `br-cold-fog-be0qasyy` من `0062` إلى `0066`:

- خذ restore point/نسخة احتياطية موثقة قبل أي كتابة.
- طبّق `0063` ثم `0064` ثم `0065` ثم `0066` عبر runner المشروع فقط (لا SQL يدوي).
- تحقق من مطابقة checksums في `ops.aigas_migration_ledger`، ثم أعد تشغيل `npm run db:migration:rehearsal` على نسخة staging.
- تحقق أن `tables_without_rls = 0` وأن عمودي `details` و`description` موجودان.

**B2:** اعتماد مشروع Neon جديد معزول بالكامل، وتطبيق كل الترحيلات من `0001` إلى `0066`.

في الحالتين: **لا تلمس `young-frog-60183055` (الإنتاج)**. قاعدته 31 جدولًا/124 منحة وتحتاج خطة منفصلة (البند F).

## إجراء C — cutover الإنتاج (لا يُطلب الآن)

بعد نجاح A+B فقط، أرسل طلبًا منفصلًا يحدد:

1. Render custom domains النهائية لكل من `brightai.live` و`www.brightai.live` على خدمة Node، مع تحقق TLS.
2. مصدر Worker `brightai-ga4-edge` المنشور ومطابقته للمصدر، وإثبات أن `originFetch` لا يعيد الدخول إلى نفس route (لا حلقة).
3. قيم CNAME الجديدة، وسلوك proxy، وSSL mode، وقواعد cache: `no-store` لـ`/app/`, `/auth/`, `/api/` والردود الخاصة، وعدم كسر `/sitemap`/`robots`.
4. خطة rollback: إعادة CNAME إلى `brightai-4x39.onrender.com` مع إبقاء Static Site.
5. نافذة تنفيذ ومراقبة وSHA متوقع.

لا تغيير DNS أو Worker أو custom domains قبل هذه الموافقة.

## إجراء D — مصادقة Google الحقيقية (مطلوب للقبول النهائي)

1. سجّل الدخول بحساب اختبار معتمد وأكمل شاشة موافقة Google على staging.
2. تحقق: إنشاء جلسة، فتح `/app/trial/workspace/`، بدء تجربة، رفض/قبول، انتهاء 48 ساعة، إلغاء/تجديد، تسجيل خروج.
3. أكّد أن redirect/callback مسجلان في Neon Auth لكل بيئة، وأن `returnTo` محصور في المسارات المسموحة.
4. سجّل النتائج دون لقطات تحتوي بيانات شخصية.

## إجراء E — مزود الذكاء الاصطناعي للإنتاج (قرار)

اختر واحدًا:

- **E1:** اعتماد بوابة خاصة/موثقة + سياسة معالجة + أسرار في Render، مع إبقاء 11434 غير عام وعدم وجود fallback صامت.
- **E2:** إبقاء المزود مغلقًا في الإنتاج، والاكتفاء بـ`synthetic` المعلن صراحة، دون ادعاء inference حي.

لا تفعيل لأي مزود قبل قرار مكتوب منك + توقيع مختص على `docs/DATA-PROCESSING-ENVELOPE.md`.

## إجراء F — قاعدة الإنتاج (خطر عالٍ، منفصل تمامًا)

لا يُنفّذ في R10.1. يحتاج: نسخة استعادة معزولة، diff كامل مقابل رأس المخطط، خطة إغلاق 124 منحة مفتوحة، سد فجوة السياسات، rehearsal على نسخة، ثم موافقة صريحة منفصلة.

---

## صيغة موافقة A+B (انسخها كما هي مع تحديد SHA إن اختلف)

> «أوافق على: (1) حذف `AIGAS_RELEASE_SHA=72050901…` من خدمة Render `brightai-r51-audit` فقط، وضبط Health Check على `/readyz/`، وإبقاء Auto Deploy متوقفًا؛ (2) نشر SHA `b4f4363a9eea17f037a950ba8df637d74efd1b1b` على المرشح فقط؛ (3) ترقية قاعدة staging `rapid-smoke-85386515` من `0062` إلى `0066` عبر runner المشروع بعد restore point، دون لمس قاعدة الإنتاج. لا أوافق بهذا على DNS أو Cloudflare أو custom domains أو نشر الإنتاج.»

## ما لا يشمله أي من هذه الموافقات

- لا تغيير DNS أو Worker أو custom domains.
- لا migration على قاعدة الإنتاج.
- لا كشف أسرار أو قيم `DATABASE_URL` في المحادثة.
- لا `npm audit fix --force`.
- لا فتح منفذ Ollama للعامة.
