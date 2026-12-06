# AUTH R4 — التحقق من المصادقة الحقيقية

**الحالة: PARTIAL — بدء Google وOTP مُثبَّت حيًّا على Staging؛ الإكمال بجلسة إنسان NOT TESTED.**

## ما أُثبت حيًّا الآن (Staging على المرشّح `f3aed4f4`)

### Google
- ضغط زر Google يُرسل `POST /auth/google/start/` بجسم `{"destination": …}`.
- الخادم يتصل بـNeon Auth الحقيقي (`ep-soft-firefly-bee0gzzl.neonauth.../sign-in/social`).
- النتيجة: تحويل إلى **`accounts.google.com`** مع:
  - `response_type=code`
  - `client_id` = بيانات Google المشتركة من Neon لبيئة Staging (`516759701042…`)
  - `redirect_uri = https://neonauth.c-9.us-east-2.aws.neon.tech/auth/oauth/callback/google`
  - `scope = email profile openid`
  - `state` بطول 212 و`code_challenge` (PKCE S256)
- التطبيق يضبط `__Host-brightai-google-flow` و`__Host-brightai-google-challenge` (HttpOnly/Secure/SameSite=Lax/600s).
- callback بلا state → 303 آمن إلى `sign-up?google=invalid`، بلا خطأ خادم.
- سجل: `{"component":"auth","event":"oauth.flow_denied"}` للطلب المرفوض.

**هذا يثبت أن المزوّد الحقيقي يعمل، ولا يثبت إنشاء جلسة.**

### OTP
- `/auth/trial/` يصدر `__Host-brightai-trial-challenge`.
- الرفض السالب الحقيقي: 403 للمصدر، 400 لغياب التحدي، 400 للبريد غير الصالح، 400 للـhoneypot.
- **لم يُرسل** رمز فعلي: لا صندوق بريد اختبار مصرّح به، والإرسال إلى عنوان عشوائي مرفوض.

## ما يمنع الإكمال

| الحاجة | السبب |
|---|---|
| اختيار حساب Google | يتطلب تسجيل دخول بشري وربما 2FA؛ لا بيانات اعتماد اختبار |
| صندوق بريد OTP | لا وصول إلى بريد؛ رمز Neon يُرسل إلى البريد الفعلي |
| جلسة مصادق عليها | كلاهما أعلاه شرط لها |

لا يمكن استخدام Mock لإثبات مصادقة حقيقية، ولم يُستخدم.

## إعداد المزوّد (Neon Auth)

| العنصر | Staging | Production |
|---|---|---|
| Base URL | `ep-soft-firefly-bee0gzzl.neonauth…` | `ep-quiet-resonance-b4ad4356.neonauth…` |
| Trusted origin | `https://brightai-auth-staging.onrender.com` | `https://brightai.live` |
| Google | **shared** (Neon) | **standard** (`830892895661-…`) |
| Email verification | false | true |
| OTP method | `email_verification_method: otp` | `otp` |
| Sender | `auth@mail.myneon.app` (shared) | نفسه |
| allow_localhost | **true** (P3) | false |

**فارق مقبول بشرط:** Google المشترك على Staging يمنع اعتباره دليلًا على سلوك بيانات اعتماد الإنتاج؛ يكفي لاختبار التدفق.

## ما أُثبت محليًا (بمزوّد اصطناعي — ليس مصادقة حقيقية)

- `npm run test:auth:e2e` PASS: تبادل Google اصطناعي (JWKS محلي)، عودة منتج، تجربة 48h واحدة، Escape من القائمة، خروج، إبطال نسخة، axe.
- `npm run test:trial:workspace` PASS: OTP cookies، سياق منتج، موافقة، Secure Chat، خروج جهازين، axe، ثم sign-up → verified → workspace → approval → expiry → purge.

## خطوات الإكمال المطلوبة (بشرية، ~5 دقائق)

1. افتح `https://brightai-auth-staging.onrender.com/auth/sign-up/`.
2. «المتابعة باستخدام Google» → اختر حساب اختبار → وافق.
3. تحقق: وصول إلى `/app/`، وجود مستخدم في `neon_auth.user`، جلسة صالحة، ثم نفس UUID عند إعادة الدخول.
4. لـOTP: استخدم بريد اختبار تملكه، اطلب الرمز، أدخله، وتحقق من رفض إعادة الاستخدام.
5. أرسل لي البريد/الوقت فقط؛ لا ترسل كلمة مرور أو رمزًا.
