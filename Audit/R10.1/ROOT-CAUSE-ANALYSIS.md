# R10.1 — تحليل السبب الجذري

**النتيجة: السبب الجذري للـ404 مؤكد؛ الإغلاق الإنتاجي BLOCKED.** النطاقان العامان يمران عبر Cloudflare إلى Render Static Site `BRIGHTAI` التي تنشر `dist/client`. المشروع يعرّف Astro `output: 'server'` مع `@astrojs/node` standalone. صفحات `/app/*` و`/auth/*` وواجهات API تحتاج Node SSR، ولا توجد لها ملفات HTML ضمن static publish.

## أدلة البنية والسلوك

- Cloudflare DNS: `brightai.live` و`www.brightai.live` هما CNAME proxied إلى `brightai-4x39.onrender.com`.
- Render يصنف `BRIGHTAI` كـStatic Site وينشر `dist/client`، وآخر SHA حي `69e872cc5b635a21af817e6a5ef4e2050c53c7d4`.
- `astro.config.mjs` يحدد `output: 'server'` و`@astrojs/node` standalone.
- Firecrawl بفحوص cache-miss أعاد 200 لـ`/` و`/demo/governance/`، و404 لـ`/demo/firewall/`, `/demo/risk-engine/`, `/demo/human-gate/`, `/demo/ledger/`, `/demo/secure-chat/`, `/app/trial/`, `/app/trial/workspace/`, `/app/profile/`, `/auth/sign-up/`, `/auth/trial/`, و`/readyz/`.
- `/demo/governance/` صفحة محاكاة اصطناعية، وتصرح بأنها لا ترسل طلبات لمزود خارجي. نجاحها لا يثبت عمل Backend.

## حواجز الإصلاح

خدمة Node المرشحة `brightai-r51-audit` ليست جاهزة. آخر deploy حي SHA `72050901a30c4d89fd87a53e1cf1f59deb36adb6`. محاولة SHA `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` فشلت في بناء Render مع `release_sha_mismatch`؛ `AIGAS_RELEASE_SHA` يطالب بالإصدار القديم. بوابة الإصدار صحيحة ويجب الحفاظ عليها.

إعداد Health Check الحي فارغ، رغم أن `render.yaml` يحدد `/readyz/`. فحص `/readyz/` على Node أعاد 200 للـartifact القديم مع `portal=DISABLED`، وليس دليلًا على SHA الحالي أو إتاحة التطبيق. الـreadiness في التطبيق تتطلب DB/Auth وهوية إصدار صحيحة، وتعيد 503 عند غيابها.

هوية قاعدة BRIGHT AI غير معروفة. Neon المرصود `wispy-hat-00021838` مرتبط بأدلة سابقة بنظام QC و`qclevel.top`، لذلك لم يُقرأ أو يُستخدم. لا يجوز ربطه بالخدمة.

## النتيجة

لا يلزم تعديل source code لمعالجة سبب 404 المحدد. يلزم أولًا تجهيز Node candidate بإصدار متطابق وبـHealth Check صحيح وقاعدة Neon معزولة معروفة، ثم اختبار التطبيق والهوية والمنتجات. بعد ذلك فقط يمكن إعداد خطة DNS وWorker وcustom domains. لم يجر أي تعديل خارجي أو نشر.