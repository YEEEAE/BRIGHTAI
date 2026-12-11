# القبول الأمني والخصوصية — R10.1

**الحالة: PARTIAL — طبقة HTTP والعزل منخفض المستوى مثبتة على staging؛ الإنتاج ما زال Static بلا رؤوس أمنية؛ فحص حي على قاعدة الإنتاج BLOCKED.**

لا يوجد ادعاء امتثال (PDPL/NCA/ISO) أو «اختبار اختراق» أو «Production Ready». كل بند أدناه يقابل دليلًا محددًا أو يُصنّف NOT TESTED.

## 1) رؤوس الأمان — مقاسة الآن

| الرأس | staging (Node) | production (Static) |
|---|---|---|
| Content-Security-Policy | موجود، مع 3 تجزئات `sha256` للنصوص المضمنة | **غائب** |
| Strict-Transport-Security | `max-age=15552000` | **غائب** |
| X-Frame-Options | `SAMEORIGIN` عام، و`DENY` على `/app/*` | **غائب** |
| Referrer-Policy | `strict-origin-when-cross-origin` عام، `no-referrer` على `/app/*` | **غائب** |
| Permissions-Policy | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` | **غائب** |
| X-Content-Type-Options | `nosniff` | `nosniff` |
| Cross-Origin-Opener-Policy | `same-origin` | **غائب** |
| Cache-Control على `/app/*` | `private, no-store, max-age=0` | الموقع static: `public, s-maxage=300` |

ملاحظة مهمة: تجزئة سكربت GA4 المضمن `sha256-rXFghexfQr0YH3VpkNUqc0owijMnd5VBvAIUyE0QhrE=` موجودة فعلًا ضمن CSP على staging، بعد حساب التجزئة من HTML الحي ومطابقتها. أي cutover إلى Node يحافظ على عمل GA4 دون `unsafe-inline`.

## 2) ملفات تعريف الارتباط

- `__Host-brightai-google-flow`: `Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`
- `__Host-brightai-google-challenge`: نفس الخصائص.
- `__Host-brightai-trial-challenge`: نفس الخصائص على `/auth/trial/`.
- لا كوكي جلسة يُكتب قبل نجاح OAuth؛ ولا كوكي يُرسل على نطاق غير آمن.

## 3) CSRF / Origin

مثبت حيًا على `/auth/google/start/`:

- `POST` من origin مختلف → **403** «Cross-site form submissions are forbidden.»
- `POST` مع `sec-fetch-site: cross-site` → **403**.
- `POST` بجسم فارغ أو مفتاح زائد → **400 INVALID_BODY**.
- `GET` → **404** (المسار POST فقط).
- `POST` صحيح → 200 مع URL من Neon Auth، ثم 302 إلى Google مع `state` عشوائي (212 محرفًا) وPKCE `S256`.
- `callback` بلا state أو بـstate مزوّر → **303** إلى `google=invalid`، ولا جلسة.

## 4) تفويض API

غير مصادق، كل المسارات التالية أعادت **401 `UNAUTHORIZED`** مع `requestId`:

`/app/api/kernel/`، `/app/api/ledger/events/`، `/app/api/risk-engine/assets/`، `/app/api/secure-chat/models/`، `/app/api/human-gate/requests/`، `/app/api/account/export/`.

وطلبات `GET` على مسارات كتابة أعادت **405**. `/app/api/kernel/health/` عام ويعيد `operational` فقط. `/app/api/kernel/products/` لا يسرّب UUID ولا بيانات مستأجر لغير المصادق.

## 5) RLS واستقلال المستأجرين

- فجوة حقيقية: جدولا `aigas_trial_auth_events` و`aigas_trial_rate_limits` بلا RLS بعد `0060`، ما يعطّل كل سياساتهما بما فيها `aigas_client_deny`.
- أُغلقت في المصدر بـ`0066` وأُثبتت بـrehearsal: 76 جدولًا، 0 بلا RLS، 16/16 حالة سلبية.
- staging ما زال يعرض `tables_without_rls = 2` لأن `0066` لم يُطبّق سحابيًا.
- لم يُجرَ اختبار cross-tenant بجلسة حقيقية → **NOT TESTED**.

## 6) الحزمة والاعتمادات

- `npm run test:security:smoke`: **PASS — 73 مستندًا مبنيًا** (auth, app, Secure Chat, API GET/POST/OPTIONS, GA4 fixture, Astro assets, CSP reporting).
- الحزمة الكاملة: **994 اختبار، 965 PASS، 1 FAIL، 28 SKIP**. الفشل الوحيد `ci-workflow-contract` (401) بسبب وظيفة GitHub Actions إضافية خارج نطاق R10.1 وغير قابلة للتعديل دون تفويض.
- فحص الأسرار `security-t19-secrets`: **26/26 PASS** بعد استثناء مجلد fixture مخصص أصلًا لاحتواء علامة PEM، مع الإبقاء على اختبار كشف العلامة.
- `npm audit`: 5 حزم **moderate**، 0 high، 0 critical (`astro`, `@astrojs/node`, `css-select`, `css-what`, `svgo`). لم يُنفّذ `audit fix --force`.
- لا تعطيل لـRLS/Auth/CSRF/RBAC/ABAC/release provenance.

## 7) ما لم يُفحص

| البند | الحالة |
|---|---|
| Rate limiting 429 حيًا | NOT TESTED (اختبار وحدة فقط) |
| 500/timeout حي | NOT TESTED (لا طريقة آمنة لإجبار خطأ) |
| RBAC/ABAC بجلسة حقيقية | NOT TESTED |
| Worker المنشور ومطابقته للمصدر | NOT VERIFIED (لا أدوات Cloudflare) |
| backup/restore فعلي | NOT TESTED |
| retention/purge scheduler حي | NOT TESTED |
| فحص أمني لقاعدة الإنتاج | BLOCKED (124 منحة، 2 سياسة، لا سجل ترحيل) |
| inference حي بسياسة معالجة معتمدة | BLOCKED (NOT_APPROVED) |

## 8) أثر على قرار الإطلاق

الرؤوس والكوكيز وCSRF وتفويض API كلها سليمة على Node. لكن الإنتاج ما زال يخدم Static، أي أن المستخدم الفعلي على `brightai.live` لا يحصل على CSP ولا HSTS ولا XFO. هذا عيب إنتاج حقيقي، وليس عيبًا في الكود. إصلاحه = cutover مصرح به إلى Node، وليس تعديل تطبيق.

الأدلة: `Audit/R10.1/evidence/http-surface-2026-12-11.json`، `google-oauth-chain-2026-12-11.json`، `migration-rehearsal-2026-12-11.json`.
