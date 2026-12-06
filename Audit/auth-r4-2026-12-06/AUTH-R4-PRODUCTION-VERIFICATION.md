# AUTH R4 — التحقق من الإنتاج

**الوقت:** 2026-12-06 15:33–15:36 UTC. **قراءة فقط** عبر Neon MCP وHTTP عام. لا تعديل.

## قاعدة البيانات

| العنصر | المرصود | المطلوب للإصدار |
|---|---|---|
| Public tables | 31 | ≥76 (أو ما ينتجه DELTA_ORDER) |
| RLS policies | 2 | ≥149 |
| `ops.aigas_migration_ledger` | غائب | موجود، head 0062 |
| `aigas_runtime` / `aigas_app_login` / `aigas_trial_lifecycle` | غائبة | موجودة |
| `aigas_auth_revocations` | غائب | موجود |
| `aigas_account_deletion_requests` | غائب | موجود |
| `aigas_trial_workspaces` | غائب | موجود |
| `neon_auth` schema | موجود (9 جداول) | بدون تغيير |
| الحجم | 9.9 MB | — |

## الموقع العام

| المسار | الحالة | الملاحظة |
|---|---|---|
| `/` | 200 | يخدمه Static Site (`x-content-type-options: nosniff` فقط) |
| `/products/` | 200 | — |
| `/trust/` | 200 | — |
| `/healthz/` | **404** | Node غير مربوط بالنطاق |
| `/auth/sign-in/` | **404** | المصادقة غير متاحة على النطاق العام |
| `/demo/governance/` | **404** | — |

**الرؤوس:** لا CSP/HSTS/Referrer-Policy على `brightai.live`؛ `cache-control: public, max-age=0, s-maxage=300`. هذا يعكس خدمة Static Site كما في R3، لا Node.

## DNS

لم تُقرأ سجلات CNAME عبر `dig` (استجابة فارغة). الاعتماد على رصد R3: CNAME proxied إلى `brightai-4x39.onrender.com` للنطاقين، مع Worker `brightai-ga4-edge`. هذا **ليس** تحققًا جديدًا من لوحة Cloudflare.

## شروط التحويل (كلها غير مكتملة)

- [ ] اعتماد خدمة Node النهائية.
- [ ] نشر المرشّح ونجاح `/readyz/` مع `authProbe: LIVE`.
- [ ] ترقية قاعدة الإنتاج والتحقق من المخطط.
- [ ] Google OAuth وOTP حقيقيان يعملان على Staging.
- [ ] فحص رؤوس الحافة والتخزين المؤقت.
- [ ] خطة رجوع مجرّبة وTTL منخفض.
- [ ] اعتماد المالك.

## القرار

**NO-GO.** الإنتاج لم يُلمس، ولا يوجد أي دليل على أن المصادقة أو المختبر تعمل على `brightai.live`.
