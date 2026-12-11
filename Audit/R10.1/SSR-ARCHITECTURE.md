# بنية SSR — R10.1

## الوضع الحالي المثبت

`المستخدم → Cloudflare → brightai.live/www → Render Static Site → dist/client`

Static يخدم ملفات client فقط. مسارات Astro الديناميكية (`/app/*`, `/auth/*`, `/readyz/`, `/api/*`) موجودة في `dist/server` وتعيد 404.

## المسار المستهدف

`المستخدم → Cloudflare (+Worker GA4) → brightai.live/www → Render Node → Astro SSR + dist/client → Neon (Auth + AIGAS Kernel) → مزود AI معتمد`

## الدليل أن البنية تعمل

- staging Node (`69e872cc`) يخدم كل المسارات العامة والخاصة والتحقيقات وواجهات API بعقودها الصحيحة.
- `/readyz/` 200 مع `database=READY, auth=READY, portal=ENABLED, release.consistent=true`.
- الصفحات العامة متطابقة بايتًا ببايت مع الإنتاج، أي أن الانتقال لا يغيّر المحتوى العام.
- الرؤوس الأمنية تُفرض في العملية: CSP، HSTS، XFO، RP، PP، COOP، و`no-store` للأسطح الخاصة.
- العملية ترفض أي Host غير مضيفها (421)، لذلك staging ليست إنتاجًا ولا يمكن اعتمادها كذلك.

## لماذا Node واحد أفضل من Static + Worker routing

| المعيار | Unified Node | Static + Worker path routing |
|---|---|---|
| `/app`, `/auth`, `/api` | أصل واحد | قواعد match يجب صيانتها |
| الجلسات والكوكيز | نفس host/runtime | يحتاج تحققًا دقيقًا من headers |
| الأصول العامة | Node يخدم `dist/client` | CDN static أسرع ظاهريًا |
| التعقيد | أقل بعد ربط النطاق | rules/cache overlap أكثر |
| الحالة | مثبت على staging | غير مثبت |

## قيود يجب حسمها قبل cutover

1. مصدر Worker المنشور: أثره المرصود إضافة GA4 على نطاق الإنتاج فقط. يجب مقارنة المصدر وإثبات عدم وجود loop عند تمرير النطاق إلى Node.
2. Custom domains على خدمة Node + TLS، لا DNS وحده.
3. قاعدة قبول عند رأس المخطط (`0066`) قبل تشغيل مسارات Trial الجديدة.
4. `AIGAS_RELEASE_SHA` القديم على المرشح يمنع أي نشر.
5. لا cache لمسارات الجلسة/API/الحساب.

## ما لم يُنفذ

لا DNS، لا Worker change، لا custom domain، ولا نشر إنتاج. staging ليست إنتاجًا ولا تُحذف Static Site.
