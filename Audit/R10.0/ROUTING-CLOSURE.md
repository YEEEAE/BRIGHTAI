# R10.0 — إغلاق التوجيه والمسارات

**النتيجة:** SOURCE ROUTES PRESENT؛ LIVE ROUTING BLOCKED.  
مصدر route manifest الكامل: [`ROUTE-MANIFEST.json`](./ROUTE-MANIFEST.json).

## الحكم

المسارات موجودة في Astro/مسجل API. سبب 404 المنشور هو وصول النطاق إلى Static Site، وليس غياب تعريفها من المصدر. `npm run build` يبين أن صفحات مثل `/demo/governance/` تُ prerender، لكن `/demo/[product]/` و`/auth/*` و`/app/*` وAPI خادمية. لا تنشئ fallback static عشوائيًا ولا تحول 404 إلى صفحة نجاح.

## تحقق قائمة التكليف

| المسار/المجموعة | المصدر/السلوك | الحالة الحية على الدومين الحالي |
|---|---|---|
| `/demo/governance/` | `src/pages/demo/governance.astro`, prerendered | 200 مرصود؛ مختبر توضيحي عام لا يثبت تجربة backend مصادق عليها |
| `/demo/firewall/`, `/demo/risk-engine/`, `/demo/human-gate/`, `/demo/ledger/`, `/demo/secure-chat/` | صفحة ديناميكية `src/pages/demo/[product].astro` ومقيدة بـ`products` | 404 على Static؛ NOT AVAILABLE LIVE |
| `/demo/kernel/` | dynamic demo slug في registry | 404 على Static؛ NOT AVAILABLE LIVE |
| `/demo/developer-workbench/` | `src/pages/demo/developer-workbench.astro` | 404 على Static حسب الرصد السابق |
| `/auth/sign-in/` | redirect source إلى sign-up مع `mode=sign-in` | 404 على Static؛ Node-origin أعاد 302 في الجولة السابقة |
| `/auth/trial/` و`/auth/sign-up/` | صفحات SSR | NOT VERIFIED current live; `/auth/*` العامة مرصودة 404 على Static |
| `/app/trial/` | redirect إلى `/app/trial/workspace/` مع allowlisted product | 404 على Static |
| `/app/trial/workspace/` | workspace SSR/auth | 404 على Static |
| `/app/api/trial/workspace/*` | catch-all endpoint عبر source handlers وAPI boundary | 404 على Static |
| `/app/profile/`, `/app/settings/` | صفحات SSR خاصة | 404 على Static |
| `/auth/google/start/`, `/auth/google/callback/`, `/auth/sso/*`, `/auth/api/*` | handlers SSR في ملفات Astro | 404 على Static؛ OAuth E2E NOT RUN |
| `/healthz/`, `/readyz/` | Node handlers | Static لا يملك runtime؛ direct Node سابقًا 200 و503 على التوالي |

أوامر المصدر الحالية تعطي: `129` ملف route/page بManifest (بعد استبعاد ملف مكرر باسم ` 2`)، `97` API patterns و`161` method variants. `npm run test:links` الحالي PASS: 73 صفحة، 298 targets فريدة، 132 server routes، صفر أهداف مكسورة. هذا فحص source/build وليس إثبات live routing.

## Return URL وlegacy routing

- التنقل القديم إلى `/demo/{product}/` عند session غائبة يحفظ return path داخليًا ويحوّل إلى `/auth/sign-in/?returnTo=...` عبر middleware؛ بعد المصادقة يوجه إلى الوجهة allowlisted. هذا السلوك موصوف في `src/shared/auth-navigation.mjs` و`src/middleware.ts`.
- المنتجات الخمسة المدعومة في workspace: Firewall, Ledger, Human Gate, Risk Engine, Secure Chat. `productForReturnTo` يقبل workspace path حرفيًا فقط؛ لا يمرر URL خارجي أو path مشفر. `productEntryPath()` يوجه إلى `/app/kernel/?returnTo=<workspacePath>`.
- `redirects.json` يحوي canonical/legacy redirects للصفحات العامة؛ لا تغييرات مقترحة عليه دون اختبار SEO/روابط.
- لا تضف `/auth/` أو `/app/` كـملفات static أو soft-404 fallback. أظهر auth/unauthorized/expired/not-available عبر runtime الحقيقي فقط.

## إغلاق مطلوب بعد موافقة المالك

1. قبول Node build على SHA verified وإصلاح release pin.
2. Ready 200 موثق على service URL مع إعداد health check مطابق.
3. تحقق domains وWorker origin؛ بدّل origin دون تغيير GA4/الـpublic routes.
4. اختبر كل مسارات الجدول GET/HEAD، redirect locations، method errors وheaders من النطاق والأصل.
5. اختبر unauthenticated: تحويل sign-in مع returnTo آمن؛ authenticated journey تتطلب مستخدمًا اختبار مصرحًا.
6. افحص cache status و`Cache-Control` و`Set-Cookie` و`X-Robots-Tag`; لا cache للمسارات الخاصة أو الأخطاء المؤقتة.

لا يمثل هذا التقرير قبولًا حيًا أو staging.