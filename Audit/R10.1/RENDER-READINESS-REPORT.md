# جاهزية Render — R10.1

**الحالة: staging جاهز ومثبت؛ الإنتاج Static؛ المرشح محجوب بإعداد قديم. لم تُجرَ أي تغييرات Render.**

## الخدمة العامة (الإنتاج)

`BRIGHTAI` (`srv-d7m5bcjbc2fs73826v20`) — Render **Static Site** تنشر `dist/client` على `https://brightai-4x39.onrender.com`. لا SSR ولا API. الرؤوس الأمنية: `nosniff` فقط، وبقية الرؤوس غائبة. هذا هو مصدر 404.

## staging (Node) — الدليل الحالي

`brightai-auth-staging` (`srv-dc95jn8m7kps73fek4ng`)، commit `69e872cc5b635a21af817e6a5ef4e2050c53c7d4`، Health Check `/readyz/`.

`GET /readyz/` = **200**، والحمولة (مختصر):

```json
{
  "status": "ready",
  "state": "ready",
  "commit": "69e872cc5b635a21af817e6a5ef4e2050c53c7d4",
  "dependencies": { "database": "READY", "auth": "READY", "authProbe": "ACTIVE", "portal": "ENABLED" },
  "release": {
    "commit": "69e872cc5b635a21af817e6a5ef4e2050c53c7d4",
    "consistent": true,
    "artifact": {
      "present": true,
      "commit": "69e872cc5b635a21af817e6a5ef4e2050c53c7d4",
      "version": "2.0.0",
      "builtAt": "2026-12-10T21:34:34.433Z",
      "node": "v22.23.5",
      "packageLock": "sha256:d6fa1dbc…",
      "digest": "sha256:58063a3b…"
    },
    "deploy": { "claimedCommit": "69e872cc5b635a21af817e6a5ef4e2050c53c7d4" }
  },
  "service": { "id": "srv-dc95jn8m7kps73fek4ng", "name": "brightai-auth-staging", "type": "web" }
}
```

هذا يثبت: الإصدار متطابق، الأثر موجود، قاعدة البيانات والمصادقة جاهزتان، والبوابة مفتوحة. لا تُستخدم staging كإنتاج لأن العملية تفرض host التطوير وترفض أي Host آخر.

## خدمة Node المرشحة

`brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`)، Auto Deploy **Off**، تبني `npm ci && npm run build` وتشغّل `npm start`. تعمل ببناء `72050901…` (built 2026-12-02T21:31Z) مع `portal=DISABLED`.

المشكلة الدقيقة: متغير اللوحة `AIGAS_RELEASE_SHA` ما زال `72050901…`. أي بناء للحالي `69e872cc…`/`b4f4363a…` يفشل قبل كتابة الأثر:

```text
RELEASE_SOURCE_UNVERIFIED:release_sha_mismatch(built=69e872cc…,claimed=72050901…)
```

هذا سلوك صحيح للبوابة (fail-closed)، والعيب في القيمة القديمة. الإصلاح: **حذف المتغير** ليبقى `RENDER_GIT_COMMIT` هو الادعاء الملزم؛ لا تعطيل ولا تعديل للكود.

كما أن Health Check الحي كان فارغًا خلاف `render.yaml` (`/readyz/`)، وقاعدة المرشح `raspy-surf-09603889` عند `0047` (54 جدولًا)، أي غير مطابقة للمخطط.

## التحقق المحلي

- `npm run build`: PASS، 68 صفحة، و`dist/server/version.json` يحمل commit `b4f4363a9eea…` و`sourceClean=false` بسبب تغييرات working tree (اختبارات/سكربتات/`0066`).
- `npm run test:security:smoke`: PASS على 73 مستندًا.
- الـrehearsal: PASS (76 جدولًا، 0 بلا RLS).

## شروط قبول المرشح

1. حذف `AIGAS_RELEASE_SHA` (موافقة A).
2. Health Check `/readyz/`.
3. قاعدة قبول عند `0066` (موافقة B).
4. Deploy لـSHA معتمد معلن.
5. `/readyz/` = 200 و`consistent=true` وcommit مطابق، ثم مصفوفة المسارات كاملة.
6. لا DNS أو custom domains في هذه الخطوة.

الأدلة: `evidence/staging-readiness-2026-12-11.json`، `Audit/R10.1/RELEASE-PROVENANCE-EVIDENCE.json`.
