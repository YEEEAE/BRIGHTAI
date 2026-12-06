# AUTH R4 — الإغلاق الأمني

**النطاق:** التغييرات المرصودة على Staging + فحص الكود + الاختبارات المحلية. لا ادعاء امتثال شامل.

## 1. قاعدة البيانات

| الضابط | الحالة | الدليل |
|---|---|---|
| فصل دور التطبيق عن دور دورة الحياة | PASS | `aigas_runtime` بلا EXECUTE على purge/scheduler؛ `aigas_trial_lifecycle` بلا SELECT على محتوى العملاء |
| منع الحذف المجدول من التطبيق | PASS | رفض سلوكي `42501` على الدالة و`permission denied for table` |
| عزل المستأجرين (RLS) | PASS محليًا + كتالوج Staging | 16 جدول تجربة بـRLS، 36 سياسة، إدخال عبر نطاق مختلف مرفوض |
| Ledger append-only | PASS | runtime بلا UPDATE/DELETE؛ purge فقط عبر definer بعد انتهاء الاحتفاظ |
| SECURITY DEFINER آمن | PASS | المالك `neondb_owner`، `search_path = pg_catalog, pg_temp` لكل الدوال الست |
| منع أدوار API من الدوال | PASS | REVOKE صريح لـauthenticated/anonymous/authenticator عند وجودها (0061) |
| تنظيف أدوار الاختبار | PASS | `pg_auth_members` عاد مطابقًا (admin=true, inherit=false, set=false، grantor=cloud_admin)؛ صفر صفوف تجريبية |

## 2. إعدادات المصادقة

| الملاحظة | الخطورة | الحالة |
|---|---|---|
| Staging: `allow_localhost: true` | P3 | مفتوح — يُغلق بعد اختبار OAuth على Staging |
| Staging: `require_email_verification: false` | P3 | مقصود للتطوير؛ يخالف الإنتاج (true) ويجب توثيقه قبل أي اعتماد |
| Staging: Google shared credentials | P2 | مقبول لـStaging فقط؛ ليس دليلًا على سلوك اعتماد الإنتاج |
| Production: Google standard + trusted origin `brightai.live` | — | مطابق للمتوقع |

## 3. رؤوس HTTP

| السطح | المرصود | التقييم |
|---|---|---|
| `brightai-auth-staging.onrender.com` | CSP كامل + HSTS 180d + Referrer-Policy + Permissions-Policy + COOP/CORP + X-Frame-Options + nosniff؛ `no-store` لمسارات المصادقة | **PASS** |
| `brightai.live` | `nosniff` فقط، بلا CSP/HSTS/Referrer-Policy | **FAIL** مقابل سياسة Node المعلنة — الموقع يخدم Static Site، والحافة لم تُنشر |

تحقق رؤوس الحافة عبر Cloudflare ما زال ممنوعًا بدون API؛ ما سبق رصد HTTP عام.

## 4. حدود الادعاء

- لا اختبار اختراق، لا مراجعة اعتماديات، لا فحص أسرار في تاريخ Git في هذه الجولة.
- `npm run test:security:smoke` PASS محليًا على 72 مستندًا مبنياً.
- لا حذف بيانات إنتاج، ولا لمس RLS/CSP لتسهيل التشغيل.

## 5. ملاحظات كود (Phase 07)

### 5.1 نموذج كلمة المرور لمستخدم Google — أُصلح محليًا

كان `src/pages/app/settings/index.astro` يعرض نموذج تغيير كلمة المرور دائمًا. الآن:

- يُستدعى `GET /auth/api/list-accounts/` عبر البروكسي، ويُمرَّر عبر مُنقٍّ يُبقي `providerId` و`createdAt` فقط.
- إن لم تكن هناك طريقة `credential`، يُخفى النموذج وتظهر ملاحظة أن الحساب عبر Google؛ وتبقى إدارة الجلسات متاحة.
- فشل الفحص لا يخفي النموذج (حماية مستخدمي كلمة المرور).
- التحقق: 21 اختبار وحدة/عقد + 8 فحوص متصفح (منها Google-only) + axe بلا مخالفات.
- **الحالة:** مصلح في شجرة العمل، غير ملتزم/غير منشور.

### 5.2 مسار معالجة طلب حذف الحساب

الطلب يُنشأ `PENDING` ويمكن للمستخدم إلغاؤه. المسار التشغيلي المقصود، **غير المنفّذ عمدًا** لأنه يعتمد سياسة احتفاظ وحجز قانوني وسلطة مشغّل معتمدة:

| الانتقال | الشرط | المسؤول |
|---|---|---|
| `PENDING → PROCESSING` | بدء المعالجة مع تسجيل هوية المشغّل | مشغّل مخوَّل |
| `PROCESSING → REJECTED` | حجز قانوني/التزام تعاقدي | مشغّل + مراجعة |
| `PROCESSING → COMPLETED` | انتهاء الاحتفاظ وتنفيذ الحذف/التجهيل | مشغّل |

لا تُحذف بيانات تلقائيًا عند الطلب، ولا يمنح الوكيل صلاحية تنفيذ هذا المسار.

### 5.3 Staging

`allow_localhost: true` ما زال مفتوحًا (P3) حتى انتهاء اختبار OAuth.
