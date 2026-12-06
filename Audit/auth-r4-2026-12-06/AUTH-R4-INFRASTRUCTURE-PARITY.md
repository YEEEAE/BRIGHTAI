# AUTH R4 — تكافؤ البنية التحتية

**وقت الفحص:** 2026-12-06 15:24–15:40 UTC. كل القيم المرصودة مباشرة من MCP/CLI/HTTP، لا منقولًا عن R3.

## Neon

| العنصر | Staging | Production |
|---|---|---|
| Project | `rapid-smoke-85386515` | `young-frog-60183055` |
| Branch | `br-cold-fog-be0qasyy` (staging, default) | `br-young-bird-b43proeb` (production) |
| PostgreSQL | 18.7 (كتالوج) / pg_version 18 | 18.7 / pg_version 18 |
| Compute | `ep-soft-firefly-bee0gzzl` (active) | يعمل (`ready`) |
| Public tables | 63 → **76** بعد 0059–0062 | **31** |
| RLS policies | 126 → **149** | **2** |
| `ops.aigas_migration_ledger` | موجود، **58 APPLIED**، head **0062** | **غائب** |
| `aigas_runtime` | موجود | **غائب** |
| `aigas_trial_lifecycle` | **أُنشئ في 0061** | غائب |
| Trial workspace / deletion / revocation attempts | موجودة بعد الترقية | **غائبة** |
| حجم القاعدة | 37.4 MB | 9.9 MB |
| Neon Auth base | `ep-soft-firefly-bee0gzzl.neonauth…` | `ep-quiet-resonance-b4ad4356.neonauth…` |
| Trusted origin | `https://brightai-auth-staging.onrender.com` | `https://brightai.live` |
| Google provider | **shared** (Neon shared credentials) | **standard** (client_id `830892895661-…`) |
| require_email_verification | false | true |
| allow_localhost | **true** | false |

**فجوة Staging أمنية P3:** `allow_localhost: true` يسمح لأصول localhost ببدء تدفقات Auth على Staging. لا أثر على الإنتاج. يوصى بإغلاقه بعد اختبار OAuth.

## Render

| الخدمة | المعرف | النوع | SHA المنشور | ملاحظة |
|---|---|---|---|---|
| `brightai-auth-staging` | `srv-dc95jn8m7kps73fek4ng` | Node | **`f3aed4f4`** | نُشر 2026-12-06 16:02Z، `ready`، release consistent |
| `brightai-r51-audit` | `srv-dc400fk9v7es73df3cc0` | Node | `72050901a30c4d89fd87a53e1cf1f59deb36adb6` | لم يُفحص (مرشح الإنتاج المحتمل) |
| `BRIGHTAI` | `srv-d7m5bcjbc2fs73826v20` | Static | `f3aed4f4…` | يخدم النطاق العام حاليًا |

**الوصول:** استُخدم Render REST API بمفتاح المالك (بلا طباعة). `autoDeploy: no` على الخدمتين. لا توجد Cron Jobs متاحة عبر API للخدمة (404).

**متغيرات Staging (أسماء فقط):** `BRIGHTAI_STAGING_ORIGIN`, `AIGAS_APP_ENABLED`, `AIGAS_GOOGLE_OAUTH_ENABLED`, `AIGAS_REQUIRE_PINNED_RELEASE`, `AIGAS_HEALTH_AUTH_PROBE`, `AIGAS_DB_RUNTIME_ROLE=aigas_runtime`, `AIGAS_REQUIRE_RLS`, `AIGAS_API_ORIGINS`, `NEON_AUTH_JWKS_URL`, `NEON_AUTH_BASE_URL`, `NODE_VERSION=22.23.5`, `HOST`, و**`AIGAS_TRIAL_AUTH_SECRET` / `AIGAS_TRIAL_IP_HASH_SECRET` مضبوطان (64 hex، وُلّدا في هذه الجولة ولم يُطبعا)**.

**ملاحظة نشر:** أول نشر (`dep-dcao5pgjo6nc73c347ig`) أعلن `live` بينما ظل يخدم `50b5994d` (RENDER_GIT_COMMIT قديم + Port scan timeout). الحل: إعادة نشر بـ`clearCache=clear` → `dep-dcaodmm7bikc73d79opg`، وبعدها تطابق `/healthz` و`/readyz` مع المرشّح. **`deploy.status=live` ليس دليل هوية.**

Staging الحيّ:
- `/healthz/` → commit = `f3aed4f4…`.
- `/readyz/` → `ready`, `database: READY`, `auth: READY`, `portal: ENABLED`, `release.consistent: true`.
- 22 مسارًا: مسارات R3 (`/auth/trial/`, `/app/trial/workspace/`, `/app/settings/`, `/data-handling/`) كلها 200؛ APIs غير المصادق عليها 401.

## Cloudflare

| العنصر | المرصود |
|---|---|
| `brightai.live` | `server: cloudflare`، `cf-ray`، `cf-cache-status: DYNAMIC` |
| الردود | `x-content-type-options: nosniff` فقط؛ **لا CSP، لا HSTS، لا Referrer-Policy** |
| `cache-control` | `public, max-age=0, s-maxage=300` على الصفحة العامة |
| DNS CNAME | لم يُقرأ عبر `dig` (استجابة فارغة من المُحلِّل)؛ الاعتماد على شهادة R3 المرصودة: CNAME → `brightai-4x39.onrender.com` proxied |

**بلوكر:** لا Cloudflare MCP ولا `CLOUDFLARE_API_TOKEN`. ما ورد أعلاه رصد عام فقط، وليس تحققًا من إعدادات الحساب (Worker routes، Cache rules، SSL/TLS).

## GitHub

| العنصر | النتيجة |
|---|---|
| `origin/main` | `f3aed4f472da24a24bac3c986536668020d3da33` = HEAD المحلي |
| Runs على المرشّح | `47657481190` (Accessibility) و`47657479722` (security-t19) — failure |
| سبب الفشل | annotation: «The job was not started because your account is locked due to a billing issue» |
| الخطوات المنفذة | 0 (job لم يبدأ) — لا سجلات |
| Action المطلوب من المالك | إصلاح الفوترة: https://github.com/settings/billing |

## ملاحظة على `gh` CLI

`gh auth status` يظهر حساب `YEEEAE` بصلاحيات `repo, workflow, read:org`. استُخدم للقراءة فقط (فحص التشغيلات والتعليقات). **لم** يُستخدم للدفع أو تعديل سير العمل، التزامًا بقيود الصلاحيات.
