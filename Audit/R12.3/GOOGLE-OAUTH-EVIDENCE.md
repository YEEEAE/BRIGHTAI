# Google OAuth Evidence — R12.3

**Baseline:** `5fde9c850a6c2f36f9be3454899506fa8d1dbac1` + إصلاحات محلية غير منشورة.  
**تاريخ الفحص:** 2026-12-15.

## 1. الملفات المدققة

| الملف | ما تم التحقق منه |
|---|---|
| `src/components/Header.astro` | زر «جرّب، لا تتخيّل» ينفذ `startGoogleOAuth` مباشرة (بدون صفحة وسيطة)، ويسقط إلى `/auth/sign-in/?returnTo=…` فقط عند فشل JS/الطلب. |
| `src/scripts/google-start.ts` | يفحص الجلسة أولًا (`get-session?disableCookieCache=true`) ويتخطى Google للجلسة الموثقة؛ يشارك الآن وعدًا واحدًا للطلبات المتزامنة؛ يتحقق من هدف المزوّد بقائمة سماح صارمة بدل `https://` فقط. |
| `src/scripts/sign-in-start.ts` | يبدأ OAuth تلقائيًا عند تحميل `/auth/sign-in/` دون نقرة إضافية، مع حارس `started` ورسالة فشل دون حلقة. |
| `src/pages/auth/sign-in.astro` | يفحص الجلسة على الخادم (`hasVerifiedLabSession`) ويحوّل للوجهة الداخلية؛ عند عدم التفعيل يحوّل إلى `/auth/sign-up/`؛ `Cache-Control: private, no-store` و`X-Robots-Tag: noindex`. |
| `src/server/kernel/google-auth.mjs` | `POST` فقط + `Origin` مطابق + رفض `same-site/cross-site`؛ تطبيع `destination` عبر `authPageQuery/authDestination`؛ استدعاء Neon دون كوكيز المتصفح؛ قبول شكلين فقط لرابط المزوّد؛ كوكيز `__Host-brightai-google-flow` و`__Host-brightai-google-challenge` (`Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600`); تبادل verifier مع `challenge` فقط وتعطيل كاش الجلسة؛ التحقق من UUID وبريد موثق وتطابق `session.userId` وإصدار كوكي جلسة جديد؛ تنظيف الكوكيز والتحويل 303 إلى وجهة داخلية فقط. |
| `src/scripts/workspace-account.ts` | تسجيل الخروج يؤكد `result.data.success === true`، يضع `signingOut`، ثم `location.replace('/products/#lab')` — لا عودة تلقائية إلى Google. |
| `src/scripts/lab-app.ts` | يمنع سباق التحويل عند `workspace-session-ended` أثناء الخروج (dataset.signingOut). |
| `src/scripts/auth-page.ts` | وُحّد زر Google مع `startGoogleOAuth` بدل طلب خام يتحقق فقط من نوع `url`. |

## 2. قائمة المتطلبات

| المتطلب | الحالة | الدليل |
|---|---|---|
| بدء OAuth مباشرة من الزر دون نقرة إضافية | PASS محليًا | Header CTA → `POST /auth/google/start/` → Google؛ E2E يتتبع طلب Google مباشرة. |
| عدم إرسال طلبات OAuth مكررة عند النقر المتكرر | PASS | `pendingStart` في `google-start.ts`؛ E2E يبطئ endpoint ثم ينفذ نقرتين متتاليتين: `startInitiations === 1`. |
| التحقق من وجهة التحويل الصادرة من الخادم | PASS | الخادم يرفض ردود المزوّد غير المطابقة (`neonSocialInitUrl`/`googleAuthorizationUrl`)؛ العميل يفرض `isAllowedGoogleOAuthUrl`. اختبارات `google-oauth-target.test.mjs` (2 tests) و`google-auth.test.mjs` (7 tests). |
| حصر نطاقات التحويل وفق عقد Neon Auth | PASS | يُسمح فقط بـ`accounts.google.com/o/oauth2/v2/auth` بعقد Code+PKCE S256، أو `…/sign-in/social/init?token=` على مضيف Neon Auth. رفض `http`, credentials, fragments, hosts/paths أخرى, معاملات زائدة. |
| منع Open Redirect | PASS | `destination` يُطبع عبر `authPageQuery` (فقط `mode`, `returnTo` آمن، `trial`, `product`, `access`)؛ الاستجابة تعود إلى `authDestination(flow.query).path`؛ اختبارات `lab-routes.test.mjs` و`google-auth.test.mjs` ترفض `https://evil.invalid` و`//evil`. |
| OAuth State وCSRF | PASS وفق العقد | Neon يدير state وPKCE؛ التطبيق يربط المحاولة بـ`flow` UUID في كوكي `__Host` + `challenge` كوكي، ويرفض إعادة الاستخدام أو غياب التحدي أو verifier خاطئ. اختبار `Google callback distinguishes cancellation, missing flow and consumed verifier`. |
| التحقق الحقيقي من الجلسة على الخادم | PASS | `labSessionState`/`hasVerifiedLabSession` يستدعيان `get-session` مع `disableCookieCache=true` ويتحققان من `emailVerified === true`, `session.userId === user.id`, `expiresAt`. اختبار `lab-session-verification.test.mjs` وE2E انتهاء الجلسة (401 ثم الصفحة العامة). |
| عدم إعادة المصادقة لصاحب الجلسة الصالحة | PASS | Server redirect في `/auth/sign-in/` + `startGoogleOAuth` session probe؛ E2E يؤكد عدم زيادة طلبات Google بعد إعادة الاستخدام. |
| معالجة الفشل والإلغاء دون حلقات | PASS | `access_denied` → `/auth/sign-up/?google=cancelled` مع رسالة؛ فشل المزوّد → `google.failed` ثم fallback لصفحة الحساب؛ لا بدء تلقائي في sign-up؛ E2E يختبر الإلغاء وفشل المزوّد ويؤكد بقاء `google` query وعدم وجود كوكي جلسة. |
| تسجيل الخروج دون عودة تلقائية إلى Google | PASS | Server `/auth/api/sign-out` يمسح كوكيز الجلسة/Google/SSO بعد تأكيد provider؛ الواجهة تذهب إلى `/products/#lab`؛ `auth-page` ينهي الجلسة دون إعادة بدء. E2E: بعد الخروج لا كوكي جلسة ويعود الزر للظهور فقط. |
| `Cache-Control: no-store` للمصادقة والبيانات الخاصة | PASS | استجابات `/auth/*` الحية على المرشح `private, no-store, max-age=0` + `CDN-Cache-Control: no-store` (بعض المسارات العامة للـNode: `CDN-Cache-Control`). E2E يفحص `callback` و`/app/lab/` و`get-session`. |

## 3. إصلاحات R12.3

1. **منع التكرار:** `startGoogleOAuth` يشارك وعدًا قيد التنفيذ لنفس `(destination, destinationPath)`.
2. **تحقق هدف التحويل:** وحدة `src/shared/google-oauth-target.mjs` بدل شرط `https://` فقط.
3. **توحيد المسار:** `auth-page.ts` يستخدم `startGoogleOAuth`.
4. **اختبارات جديدة:** `tests/google-oauth-target.test.mjs` (رفض/قبول الأشكال الحقيقية وOpen Redirect).
5. **سلوك إضافي موثق:** `AIGAS_SC_CONTEXT_KEY` مطلوب لمتابعة المحادثة الموقعة؛ أُعلن في `render.yaml` وأضيف لبيئة E2E.

## 4. أدلة حية

- **المرشح `brightai-r51-audit`:**
  - `/auth/sign-in/` → `302 /auth/sign-up/?mode=sign-in` لأن `AIGAS_GOOGLE_OAUTH_ENABLED` **غير موجود** في متغيرات الخدمة.
  - `/auth/google/callback/` → `303 /auth/sign-up/?mode=sign-in&google=unavailable`.
  - `POST /auth/google/start/` (Origin خبيث) → `503 AUTH_SETUP_REQUIRED` (لأن الإعداد غير مفعّل أصلًا؛ عند التفعيل يرفض Origin بـ403 حسب الاختبارات).
  - `/auth/api/get-session/` → `200 null` مع `private, no-store`.
- **الإنتاج `brightai.live` (Static):** كل مسارات `/auth/*` تعيد **404**؛ `POST /auth/google/start/` على الأصل الثابت يعيد 200 فارغ (لا يوجد معالج مصادقة).
- **Neon Auth Production (`young-frog-60183055 / br-young-bird-b43proeb`):**
  - `provider: standard` لمزوّد Google مع `clientIdConfigured: true` و`client_secret` محجوب.
  - `trusted_origins: ["https://brightai.live"]`, `allow_localhost: false`, `require_email_verification: true`.
  - نشط: `email_password` وGoogle standard. `oauth_providers` يحتوي Google standard (ليس shared).
  - **مطلوب من المالك:** مطابقة Redirect URI في Google Console مع redirect URI الخاص بـNeon Auth (وفق العقد: `https://ep-quiet-resonance-b4ad4356.neonauth.c-6.us-east-2.aws.neon.tech/neondb/auth/callback/google`، وليس `/auth/google/callback/` الخاص بالتطبيق)، واختبار حساب اختبار حقيقي بعد cutover.

## 5. ما لم يُتحقق (صريح)

- **اختيار حساب Google الحقيقي وإتمام الموافقة:** `NOT RUN` — لا توجد بيانات اعتماد حساب اختبار مصرح بها في الجلسة. Google Fixture محلي نجح ولا يُعد بديلًا عن Google الحقيقي.
- **التحقق من جلسة Neon Auth الإنتاج فعليًا عبر متصفح:** يتطلب Node origin إنتاجيًا على `brightai.live` + علم Google + DNS؛ غير موجود حاليًا.
- **المرشح والإنتاج:** لا يمكن منح نجاح OAuth حقيقي قبل إجراءات `OWNER-ACTION-REGISTER.md` (B/C/D/E).
