# J3 — ربط هوية النشر (commit كامل + رفض مبكر)

**التاريخ:** 2026-12-01 · **الحالة:** PARTIAL (مصدرًا PASS، حيًا BLOCKED)
**رأس main عند القياس:** `ad8890ed8c47d68825f88c17805b252d285228c9`

## 1. الحقائق المقيسة (تخالف نص الطلب في موضعين)

| العنصر | القيمة الفعلية | الدليل |
|---|---|---|
| رأس main | `ad8890ed8c47d68825f88c17805b252d285228c9` | `git rev-parse HEAD` |
| `a91d4d0…` | موجود، سلف لـ main (7 التزامات قبله) | `git cat-file -t a91d4d02121ffef5567a3f61094226ec7828c2b6` |
| `f0a40c1…` | موجود، سلف لـ main | `git merge-base --is-ancestor` |
| الخدمة الحية `/readyz/` | 200، `commit=a9f19598c3e99087525bb84f3ce463decf250ede`، `consistent=true`، artifact `builtAt=2026-11-30T14:15:10.838Z`، `service.name=brightai-r51-audit` | `live-readyz-20261201T1938Z.json` |
| `a9f1959…` | **غير موجود في المستودع** | `git cat-file -t` → `could not get object info` |

لذلك: «الحي `f0a40c1`» لم يعد صحيحًا (الحي `a9f19598`)، و«الرأس `a91d4d0`» ليس رأسًا (main تقدّم إلى `ad8890ed`). الشرط الجوهري باقٍ: **هوية الحي غير مربوطة** — الـSHA الحقيقي `a9f19598…` لا يوجد ككائن في المستودع، فلا يمكن إنتاج أي مصدر يطابقه ولا ربط أي دليل نشر به.

## 2. أين تُقرأ الهوية

- `scripts/build-version.mjs`: يقرأ `AIGAS_RELEASE_SHA` و`RENDER_GIT_COMMIT` أثناء البناء، ويكتب `dist/server/version.json` (commit، sourceClean، node، packageLock، outputDigest، origin).
- `src/server/kernel/version.mjs`: يقرأ الملف نفسه وقت التشغيل + المتغيرين، ويحسب `consistent` (كل ادعاء يجب أن يساوي commit الـartifact).
- `src/server/kernel/readiness.mjs`: `consistent === false` أو `requiresIdentity && consistent !== true` ⇒ `state=blocked`.
- `src/pages/readyz.ts`: يفوّض إلى `readyResponse` (سطر واحد) — لا قراءة هوية فيه.
- `scripts/server.mjs`: يمنع الإقلاع عندما `requiresPinnedRelease()` و`verifyReleaseArtifact()` يفشل.

## 3. التغيير

1. **`scripts/build-version.mjs`** — رفض صريح مسمّى للادعاء المشغّل:
   - `releaseClaimReason(commit)` تُصدَّر وتعيد `release_sha_mismatch(built=…,claimed=…)`، أو `release_sha_invalid(claimed=…)`، أو `release_sha_missing_value`، أو `release_sha_unbound(claimed=…)`.
   - الرفض **قاتل في كل بناء** عند وجود `AIGAS_RELEASE_SHA` (`strict || namedRelease`)، لا على Render فقط؛ قيمة `AIGAS_RELEASE_SHA` القديمة في shell/CI تُفشل البناء بدل أن تنتج artifact بهوية لا تُحل.
   - `verifyReleaseArtifact` تسبق الفحص العام برمز السبب نفسه، فيظهر `RELEASE_ARTIFACT_UNVERIFIED:release_sha_mismatch(built=…,claimed=…)` بدل ثابت مبهم.
2. **`scripts/release-manifest.mjs`** — كل استجابة نشر تحمل الـSHA: يُضاف `commit` (40 حرفًا) و`sourceClean`، ويُرفض الإنتاج عند تعذّر Git (`git_unavailable`) أو تعارض الادعاء (`release_sha_mismatch`/`release_sha_invalid`) مع رمز `RELEASE_MANIFEST_UNVERIFIED:*` وexit 2، بلا طباعة إلى stdout.
3. **`scripts/server.mjs`** — يطبع رمز سبب الرفض (مُقيَّد بنمط `[a-z0-9_(),=.-]`) بدل الثابت `RELEASE_ARTIFACT_UNVERIFIED` وحده، فيصبح رفض الإقلاع قابلًا للتشخيص ومربوطًا بالـSHA.
4. **الاختبارات** — `tests/build-version.test.mjs` (تحديث توقّع الرمز الجديد + اختبار جديد بدون أي علم pinned) و`tests/release-manifest.test.mjs` (جديد: SHA كامل + الرفض).

## 4. الأدلة

### 4.1 Red/Green — الرفض الجديد
مقياس على نسختين من الوحدة في فيكسترا Git مؤقتة (القديمة من `git show HEAD:scripts/build-version.mjs`)، بنفس المدخل `RENDER_GIT_COMMIT=<built>` و`AIGAS_RELEASE_SHA=cccc…` ودون `RENDER`/`AIGAS_REQUIRE_PINNED_RELEASE`:

```
old → BUILD_ACCEPTED
new → BUILD_REFUSED RELEASE_SOURCE_UNVERIFIED:release_sha_mismatch(built=91516b68…,claimed=cccc…)
```

### 4.2 الوحدات والتكامل
| الأمر | النتيجة |
|---|---|
| `node --test tests/build-version.test.mjs tests/release-manifest.test.mjs tests/healthz.test.mjs tests/healthz-integration.test.mjs tests/node-readiness.test.mjs` | 20 PASS / 1 SKIP / 0 FAIL |
| `HEALTHZ_READY_DATABASE_URL=… node --test tests/healthz-integration.test.mjs` | 4/4 PASS (يشمل مسار 200) |
| `node --test tests/api-contract*.test.mjs` | 228/228 PASS |
| `npm run build` | 67 صفحة، artifact `commit=ad8890ed…` (أُعيد البناء على الشجرة النهائية) |

### 4.3 الخطوة 3 — manifest مؤرشف مع SHA
`Audit/j3-identity-bind-2026-12-01/release-manifest-ad8890ed8c47d68825f88c17805b252d285228c9.json`
- `commit=ad8890ed8c47d68825f88c17805b252d285228c9`، `files=527`، `scope=local-candidate-unsigned`
- `sourceClean=false` لأن التغييرات غير مُلتزمة (التزام مسبق شرطٌ للحصول على `true`)
- بصمة الملف نفسه: `3a5a61c24e38681e26e621ef519af692cc782a32efc9c00d433613b36ee3e4e8` (`.sha256`)، مولّد من الشجرة النهائية بعد آخر تعديل مصدري وإعادة البناء.

### 4.4 الخطوة 4 — smoke
| التشغيل | النتيجة |
|---|---|
| `npm run smoke:healthz -- "http://127.0.0.1:4410" --require-ready --expect-commit=ad8890ed…` (خادم محلي مبني من الشجرة، ادعاء مطابق) | PASS 8/8، exit 0 |
| نفسه مع `AIGAS_RELEASE_SHA=cccc…` | `/readyz/` 503، smoke 4 FAIL، exit 1 |
| `AIGAS_REQUIRE_PINNED_RELEASE=true` + ادعاء خاطئ | `RELEASE_ARTIFACT_UNVERIFIED:release_sha_mismatch(built=ad8890ed…,claimed=cccc…)`، exit 1، **لا مستمع منصوب** |
| `… --expect-commit=a91d4d0` (نص الطلب حرفيًا) | exit 2: `--expect-commit must be a 40-character git SHA` |
| `… https://brightai-r51-audit.onrender.com --require-ready --expect-commit=a91d4d02121ffef5567a3f61094226ec7828c2b6` | 4 FAIL «unexpected commit SHA»، exit 1 |
| نفسه مع `--expect-commit=a9f19598c3e99087525bb84f3ce463decf250ede` (ضبط) | PASS 8/8، exit 0 |

القراءة: البوابة تعمل في الاتجاهين (ترفض غير المتوقع، وتقبل المطابق)، والخدمة الحية تعيد SHA كاملًا ثابتًا على الأسطح الأربعة — لكنه SHA لا يوجد في المستودع.

## 5. ما لم يُنجز وسببه
- **شرط القبول الأول غير محقق على الحي:** `/readyz/` يعيد `a9f19598…` لا رأس main `ad8890ed…`؛ ولا يمكن إعادة النشر من هذا الجهاز (لا تفويض نشر، ولا اعتماد Render، ولا دفع إلى GitHub وفق الحدود).
- **«الرجوع: أعد الالتزام السابق وأعد النشر منه»** لم يُنفَّذ: يحتاج تفويض نشر. المتاح للرجوع فعلًا هو `f0a40c1…` أو `a91d4d0…` (كلاهما موجود في المستودع)؛ `a9f1959…` غير قابل للاستنساخ.
- **جسم 503 لـ`/readyz/`** يعيد مظروف الخطأ المشترك (`code/dependencyStatus/message/requestId`) لا المخطط الثابت، وفق `docs/HEALTHZ-READINESS.md:36` — أي أن الرفض لا يحمل SHA في جسمه، وإنما تُفرض القابلية للربط بـ`--require-ready` وعبر رمز رفض الإقلاع. تغيير هذا العقد يمسّ 405/400 أيضًا ويحتاج قرارًا مستقلًا.
- **manifest مؤرشف من شجرة غير نظيفة** (`sourceClean=false`)؛ يُعاد توليده بعد الالتزام.
- أُبقي أثر جانبي محلي واحد: قاعدة `aigas_j3_identity` (PostgreSQL محلي، جدول `aigas_tenants` فارغ) استُخدمت لإثبات مسار 200. لم تُحذف.

## 6. الخطوات المتبقية للمالك
1. التزام محلي (بتفويض) للتغييرات، ثم `npm run release:manifest` لإنتاج manifest بـ`sourceClean=true`.
2. ضبط `AIGAS_RELEASE_SHA` في لوحة Render على SHA **كامل** للالتزام المنوي نشره، ثم النشر.
3. `npm run smoke:healthz -- "https://<origin>" --require-ready --expect-commit=<40-char-sha>`؛ بلا `--expect-commit` كامل لا قيمة للفحص (يُرفض بـexit 2).
4. إن لزم الرجوع: انشر من `f0a40c1c43e48995c33372c0724b7cb164d545aa` أو `a91d4d02121ffef5567a3f61094226ec7828c2b6` وسجّل الـSHA الكامل؛ لا يمكن مطابقة `a9f19598…` لأن كائنه غير موجود.
