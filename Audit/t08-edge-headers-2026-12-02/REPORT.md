# T-08 — ترويسات أمنية كاملة على الحافة

- التاريخ: 2026-12-02
- المهمة: `T-08` (الموجة 1، P1) — يغلق `F-15`/`A5`/`K2`
- النطاق: `cloudflare/workers/ga4-injector/`, `tests/security-headers-edge.test.mjs`, `tests/ga4-edge-worker.test.mjs`, `tests/security-headers-smoke.mjs`, `docs/DATA-PRIVACY-AND-SECURITY.md`

## ما تغيّر

1. **الحافة** (`cloudflare/workers/ga4-injector/index.mjs`): `hardenEdgeResponse` يضع الستة على كل استجابة `text/html` — بما فيها 404 و5xx وHEAD و206 — قبل مغادرة الـWorker. غير HTML يمرّ كما هو.
2. **تطابق مع Node**: `applyEdgeSecurityPolicy` يكرّر قيم `src/server/observability/security-policy.mjs` حرفيًا (عام/بوابة/سري) لتبقى الحزمة ملفًا واحدًا قابلًا للنشر.
3. **منع الانحراف**: `tests/security-headers-edge.test.mjs` يقارن كل ترويسة بين الطبقتين لكل سطح ويفشل عند أي فرق، ويتحقق أن بصمة سكربت GA المحقون مطابقة.
4. **التحقق البعيد**: `npm run test:security:smoke -- <origin>` صار يفحص الصفحات ويسجّل الرؤوس ونتيجة `POST /api/security/csp-report/` في `ci-reports/security-headers-<host>.json`، ويفشل إذا غاب أي ترويسة أو لم يُقبل البلاغ.

## الرؤوس الستة (المصدر)

| الترويسة | القيمة |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; …; script-src 'self' https://www.googletagmanager.com 'sha256-…'×3; style-src 'self'; img-src 'self' https://www.googletagmanager.com https://*.google-analytics.com; font-src 'self'; connect-src 'self' …; frame-src 'none'; frame-ancestors 'self'; report-uri /api/security/csp-report/` |
| `Strict-Transport-Security` | `max-age=15552000` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` عام / `no-referrer` لـ`/app` و`/auth` |
| `X-Frame-Options` | `SAMEORIGIN` عام / `DENY` لـ`/app` و`/auth` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `X-Content-Type-Options` | `nosniff` |

## التحقق المحلي — PASS

```
node --test tests/security-headers-edge.test.mjs tests/ga4-edge-worker.test.mjs \
  tests/csp-report.test.mjs tests/observability.test.mjs tests/security-t19-boundary.test.mjs
# 52/52 pass

npm run test:security:smoke
# PASS: 84 built documents, auth, app, Secure Chat, API GET/POST/OPTIONS,
#       GA4 fixture, Astro assets (script/stylesheet/font/image), CSP reporting
```

- صفر مخالفة CSP على كل الصفحات المبنية في Chrome، وصفر كسر للخطوط والصور والأنماط.
- `/api/security/csp-report/` يقبل بلاغًا صالحًا بـ`204`، ويرفض 403/400/413/415/429 كما هو.
- صفحات الخطأ داخلة في الفحص: `404.html` المبني يُفحص ضمن الـ84 مستندًا.

## توافق CSP مع البناء الحي — PASS

قبل النشر، حُمّلت صفحات `brightai.live` الفعلية في Chrome مع حقن سياسة الحافة في استجابة المستند (بلا تغيير الأصل):

```
PASS /        status=200 css=5  images=2/2 font="Plex Arabic"
PASS /404/    status=200 css=6  images=2/2
PASS /trust/  status=200 css=8  images=2/2
PASS /pricing status=200 css=10 images=2/2
LIVE-BUILD CSP COMPATIBLE — zero violations
```

وبصمات السكربتات الداخلية في البناء الحي تطابق المسموح: سكربت GA `KNOWN`، وJSON-LD غير خاضع للتنفيذ ولا يولّد بلاغًا، ولا توجد `<style>` داخلية ولا `style=""` على الصفحات المفحوصة.

## الحالة الحية قبل النشر — FAIL (متوقّع)

`npm run test:security:smoke -- https://brightai.live` → **exit 1** (السجل الكامل في `ci-reports/security-headers-brightai.live.json`):

| المسار | الحالة | CSP | HSTS | RP | XFO | PP | nosniff |
|---|---|---|---|---|---|---|---|
| `/` | 200 html | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/404/` | 200 html | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/app/` | 404 html | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| `/trust/` | 200 html | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |

`POST /api/security/csp-report/` يعيد `200` من الأصل الساكن بدل `204`.

## العائق

- **النشر غير مصرّح به لهذه الجلسة.** الـWorker المنشور (`brightai-ga4-edge`) ما زال النسخة السابقة؛ `wrangler deploy` أو تعديل Zone Transform Rules عملية نشر تتطلب تفويضًا صريحًا (AGENTS §2).
- **تقرير CSP** يحتاج خدمة Node مربوطة بالنطاق؛ `brightai.live` ما زال الأصل الساكن (T-01). الحافة تمرّر `POST` كما هو، لكن لا مستقبل حيًا قبل ربط Node.
- صفحات أخطاء Cloudflare نفسها (مثل 522 قبل وصول الطلب إلى الـWorker) لا تمر بالـWorker؛ تتطلب إعدادًا على مستوى المنطقة إن طُلب لاحقًا.

## الخطوة التالية المصرّح بها

1. نشر `cloudflare/workers/ga4-injector` بالنسخة الحالية ثم إعادة `npm run test:security:smoke -- https://brightai.live` (المتوقع PASS للرؤوس).
2. بعد ربط Node (T-01): تأكيد `204` لتقرير CSP على النطاق.

## الرجوع

- `git revert` لتغييرات الـWorker/الاختبارات، أو نشر نسخة الـWorker السابقة. لا تغيير DNS أو قواعد الحافة مطلوب للرجوع.
