# AUTH R4 — أدلة Staging

**الخدمة:** https://brightai-auth-staging.onrender.com
**الإصدار المنشور:** `f3aed4f472da24a24bac3c986536668020d3da33` (`dep-dcaodmm7bikc73d79opg`، live 16:02:52Z)
**وقت الفحص:** 2026-12-06 16:02–16:10 UTC

## هوية الإصدار (منقّحة)

```json
{"status":"ready","state":"ready","commit":"f3aed4f472da24a24bac3c986536668020d3da33",
 "dependencies":{"database":"READY","auth":"READY","authProbe":"CACHED","portal":"ENABLED"},
 "release":{"commit":"f3aed4f4…","consistent":true,
   "artifact":{"commit":"f3aed4f4…","builtAt":"2026-12-06T16:01:49.112Z","node":"v22.23.5",
     "digest":"sha256:4a240838…"},
   "deploy":{"claimedCommit":"f3aed4f4…"}},
 "service":{"id":"srv-dc95jn8m7kps73fek4ng","name":"brightai-auth-staging","type":"web"}}
```

`authProbe: CACHED` يعني أن فحص المصادقة الدوري لم يُحدَّث خلال عتبة الكاش؛ الحالة نفسها `READY`. لا يُدّعى فحص حي للمزوّد من هذا الحقل وحده.

## مصفوفة HTTP (22 مسارًا)

| المسار | الحالة | ملاحظة |
|---|---|---|
| `/` | 200 | رؤوس أمان كاملة |
| `/healthz/` | 200 | commit = المرشّح |
| `/readyz/` | 200 | ready، database/auth READY |
| `/auth/sign-in/` | 302 → `/auth/sign-up/?mode=sign-in` | تحويل مقصود |
| `/auth/sign-up/` | 200 | — |
| `/auth/trial/` | 200 | يصدر `__Host-brightai-trial-challenge` |
| `/app/` | 302 → `/app/kernel/` | — |
| `/app/trial/` | 200 | بوابة تسجيل دخول |
| `/app/trial/workspace/` | 200 | بوابة؛ لا بيانات قبل الجلسة |
| `/app/settings/` | 200 | بوابة |
| `/app/profile/` | 200 | بوابة |
| `/app/ledger/` | 200 | بوابة |
| `/app/firewall/` | 200 | بوابة |
| `/app/human-gate/` | 200 | بوابة |
| `/app/risk-engine/` | 200 | بوابة |
| `/app/secure-chat/` | 200 | بوابة |
| `/app/operator/trials/` | 200 | بوابة |
| `/data-handling/` | 200 | صفحة سياسة |
| `/demo/governance/` | 303 → sign-in مع `returnTo` | حماية صحيحة |
| `/robots.txt` | 200 | — |
| `/sitemap-index.xml` | 200 | — |
| `/auth/google/start/` (GET) | 404 | المسار POST فقط (مقصود) |

**مسارات R3 الأربعة التي كانت 404 على البناء القديم تعمل الآن كلها.**

## Google OAuth — بدء حقيقي

`POST /auth/google/start/` بجسم `{"destination":"/app/"}` وOrigin صحيح + `Sec-Fetch-Site: same-origin`:

- 200 مع كوكيز `__Host-brightai-google-flow` و`__Host-brightai-google-challenge` (HttpOnly, Secure, SameSite=Lax, Max-Age=600).
- `url` الناتج: `ep-soft-firefly-bee0gzzl.neonauth.../sign-in/social/init`.
- تتبّع التحويل أعطى:
  - `host: accounts.google.com`, `path: /o/oauth2/v2/auth`
  - `client_id` = data Neon المشتركة (`516759701042…`) — بيئة Staging فقط
  - `redirect_uri: https://neonauth.c-9.us-east-2.aws.neon.tech/auth/oauth/callback/google`
  - `scope: email profile openid`
  - `code_challenge_method` موجود (PKCE)، `state` بطول 212
- `GET /auth/google/callback/` بدون state → 303 إلى `/auth/sign-up/?mode=sign-in&google=invalid` (فشل آمن، بلا 5xx).

## OTP — تحقق سلبي حقيقي

| الحالة | النتيجة |
|---|---|
| POST بلا Origin | 403 `ORIGIN_REJECTED` |
| POST مع Origin بلا challenge cookie | 400 `CHALLENGE_REQUIRED` |
| challenge + بريد غير صالح | 400 `INVALID_EMAIL` |
| challenge + honeypot ممتلئ | 400 `BOT_REJECTED` |
| صفحة `/auth/trial/` | 200 + `set-cookie: __Host-brightai-trial-challenge` |

لم يُطلب رمز OTP فعلي لعدم وجود صندوق بريد اختبار مصرّح به؛ إرسال بريد حقيقي إلى عنوان عشوائي مرفوض أخلاقيًا.

## حماية APIs بدون جلسة

| المسار | الحالة |
|---|---|
| `/app/api/ledger/events/` | 401 `UNAUTHORIZED` |
| `/app/api/account/export/` | 401 |
| `/app/api/trial/` | 401 |
| `/app/api/trial/workspace/assets/` | 401 |
| `/app/api/kernel/health/` | 200 (حالة عامة، بلا بيانات مستأجر) |
| `/app/api/kernel/products/` | 405 (GET غير مسموح) |

## رؤوس الأمان (عيّنة `/`)

`content-security-policy` كامل مع nonce/hash و`frame-ancestors 'self'`، `strict-transport-security: max-age=15552000`، `referrer-policy: strict-origin-when-cross-origin`، `permissions-policy` مقيّد، `cross-origin-opener-policy: same-origin`، `x-frame-options: SAMEORIGIN`، `x-content-type-options: nosniff`، `cache-control: public, max-age=0` للصفحة العامة، و`private, no-store` لمسارات المصادقة.

## السجلات

آخر 10 دقائق بعد النشر: 142 سطرًا، لا أخطاء خادم. الحدثان «المشبوهان» هما رفضان مقصودان ناتجان عن اختباراتي:
`auth oauth.flow_denied` و`trial.denied 401`. لا `5xx` ولا `42501` غير متوقع.

## ما لم يُتحقق

- إكمال تدفق Google باختيار حساب (بشري).
- تسليم بريد OTP فعلي (يحتاج صندوق بريد).
- جلسة مصادق عليها → تجربة → منتجات → عزل بين مستأجرين عبر HTTP.
- `AIGAS_RELEASE_SHA` غير مضبوط على الخدمة؛ الاعتماد على `RENDER_GIT_COMMIT` (يُقبل حسب `verify-trial`/build-version). الهوية متسقة عبر `/healthz` و`/readyz` واللوحة.
