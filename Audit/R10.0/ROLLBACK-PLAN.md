# R10.0 — خطة التراجع (لم تُنفذ)

التراجع لا يحذف Render services أو Neon branches، ولا يعطل auth/guard أو يعدّل history. إبقِ Static Site `srv-d7m5bcjbc2fs73826v20` والـWorker قائمين إلى ما بعد فترة الاستقرار.

## حالة ما قبل التغيير الواجب حفظها

- DNS: apex وwww CNAME proxied → `brightai-4x39.onrender.com`؛ Worker routes محفوظة لـ`brightai.live/*` و`www.brightai.live/*`.
- Worker: `brightai-ga4-edge`, version `12999260-8fae-4585-a11a-62df22e4342f`.
- Static deploy: SHA `69e872cc5b635a21af817e6a5ef4e2050c53c7d4` وpublish `dist/client`.
- Node candidate قبل: live SHA `72050901a30c4d89fd87a53e1cf1f59deb36adb6`؛ build `69e872…` فشل release mismatch. احفظ القيمة السابقة لـ`AIGAS_RELEASE_SHA` في لوحة Render secure history؛ لا تدوّن secret values في evidence.
- Snapshots مؤرخة من DNS/custom domains/health settings/worker routes/cache rules قبل التغيير.

## Trigger التراجع

أي 5xx أو 404 جديد على critical path، `/readyz/` غير 200/ثابت، تسرب جلسة/كاش، GA4/Worker loop، TLS failure، release SHA mismatch، أو فشل auth gate. لا تنتظر نافذة 15 دقيقة عند خطر بيانات/أمن.

## خطوات استعادة توجيه الخدمة

1. أوقف أي مزيد من deploys أو تغييرات config؛ لا تلمس DB ولا تدفع كود.
2. في Cloudflare أعد CNAME apex وwww إلى `brightai-4x39.onrender.com` كما كانا؛ حافظ على proxied=true وWorker routes/الإصدار كما هما.
3. لا تحذف custom domains من Node فورًا؛ اتركها لتسهيل إعادة المحاولة وتحقق TLS، إلا إذا كانت سببًا للحادث وبموافقة مالك.
4. لا تمسح Cache zone-wide. إذا ثبت وجود cache لرد خاص، امسح فقط URLs المعنية بعد الموافقة؛ خزّن headers كأدلة منقحة.
5. أعد اختبار `/`, `/demo/governance/`, `/auth/sign-in/`, `/app/trial/`, API smoke. يرجع المتوقع للمسارات SSR إلى الوضع المعروف 404 حتى إعادة محاولة cutover؛ وثق هذا كتدهور معروف وليس إصلاحًا.
6. إن كان سبب المشكلة Node deploy نفسه، أعد الخدمة إلى آخر deploy سليم باستخدام Render rollback controls فقط مع موافقة المالك. لا تقلل release safeguards.
7. أخطر مالك الخدمة، احتفظ بـlogs المنقحة، حدّد root cause، ولا تعاود المحاولة قبل تحديث الخطة وموافقة جديدة إذا خرج التغيير عن payload المعتمد.

## DB / app state

لا توجد migrations مقترحة؛ إذا اكتُشف أن أي build أو smoke غيّر بيانات فعلية، **لا تمسح/تعكس تلقائيًا**؛ أوقف الخدمة، احفظ السجلات واستشر مالك DB. لا rollback لبيانات Neon دون خطة مستقلة وbackup مجرّب.

## تحقق التراجع

سجل وقت تغيير DNS، تحقق records الفعلية والـWorker version/routes، certificate/redirect behavior، statuses/cache headers. لا تعلن رجوعًا ناجحًا حتى يعود resolver إلى origin السابق ويثبت smoke. لا تنفذ هذه الإجراءات إلا بموافقة صريحة.