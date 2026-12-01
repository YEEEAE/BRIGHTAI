# T-07 — تشغيلان في GitHub Actions فاشلان (F-07)

- **التاريخ:** 2026-12-01
- **الأولوية:** P1 | **النتيجة:** F-07 | **المتطلبات:** R8-0007 | R8 §19 | R8 §21
- **التبعية:** نقطة التسليم الموثقة هي HEAD `f0a40c1c` في حزمة R8؛ أثناء التنفيذ التقط الالتزام الآلي للمستودع تغييرات العمل في `74f0d303` (وهو الآن على `origin/main`).
- **البيئة:** محلي macOS / Node `v22.23.5` / npm `10.9.9`؛ GitHub `YEEEAE/BRIGHTAI` (public، Actions مفعّلة، `default_workflow_permissions=read`).

## 1. السبب المثبت على النسخة الفعلية

### أ) الوظيفتان لا تبدأان: قفل حساب GitHub — BLOCKED خارجي

- على `f0a40c1c`: runs `46609194885` و`46609194972`.
- على `033a68a9`: runs `46568397713` و`46568397828`.
- على المرشح `74f0d303`: runs `46614896271` و`46614896731`.
- الجميع: `jobs[].steps = []`، والمدة ~2–3 ثوان، وتشخيص GitHub الحرفي على كل وظيفة:
  `The job was not started because your account is locked due to a billing issue.`
- `gh run view --log` يعيد `log not found` لغياب الخطوات. لا قرار داخل `accessibility-performance.yml` أو `security-t19.yml` مسؤول عن هذا الفشل؛ آخر 50 تشغيلًا كلها `failure` بالرسالة نفسها.
- الأثر: شرط القبول «تنجح فعليًا على نفس SHA» غير قابل للتحقق قبل رفع القفل من مالك الحساب (إجراء إداري خارجي، غير مصرح للوكيل).

### ب) فشل حقيقي مستقل ومتكرر: فحص الأسرار — أُصلح

- الدليل `EV-038`: `private-key tests/security-t19-egress.test.mjs:159`.
- أُعيد إنتاجه محليًا على `f0a40c1c`: `node --test tests/security-t19-secrets.test.mjs` → `pass 2 / fail 1`؛ السطر كان يحتوي حرفي `-----BEGIN RSA PRIVATE KEY-----`.
- أي أن الوظيفة كانت ستفشل في خطوة «No secret-shaped strings» حتى بعد رفع القفل.
- الإصلاح: تركيب العلامة وقت التشغيل `['-----BEGIN','RSA','PRIVATE KEY-----'].join(' ')`؛ الفحص الساكن يبقى صارمًا (بلا allowlist) والاختبار الوظيفي يبقى كما هو.

### ج) تشخيص مسبب للالتباس: خادم `astro preview` مُدار يخدم بناءً قديمًا

- الفشل المحلي الظاهر `target-size(serious)` على `/auth/sign-up/` لم يكن عيب مصدر: الصفحة كانت تُخدم من daemon سابق (`astro preview` في Astro 7 يعمل كخدمة مُدارة) يشير إلى `PageShell.A2jSQEbD.css` غير الموجود (404)، فسقطت أنماط `site.css`/Header.
- بعد `astro preview stop` + بناء نظيف: ملفات CSS المشار إليها موجودة، والفحص ينجح بصفر مخالفات.
- تحصين: الاختبار الآن يوقف المعاينة المُدارة ويعيد الانتظار، ويرفض صراحةً اختبار خادم غريب على المنفذ بدل تمرير نتيجة مضللة.

## 2. التغييرات

| الملف | التغيير |
|---|---|
| `.github/workflows/security-t19.yml` | كل اختبار وفحص قفل يمر عبر `scripts/ci-reports.mjs run --name …`، رفع `ci-reports/` كأثر (`if: always()`، `if-no-files-found: error`)، ثم بوابة إطلاق `gate --require` للستة. |
| `.github/workflows/accessibility-performance.yml` | فحص الإتاحة/الأداء يمر عبر الغلاف نفسه، رفع الأثر، ثم بوابة `gate --require accessibility-performance`. |
| `scripts/ci-reports.mjs` (جديد) | غلاف ينفّذ الأمر، ينقّح المخرجات (أسرار/مسارات آلية)، ويكتب `name.json` + `name.log`؛ بوابة fail-closed ترفض الغياب/الفشل/عدم تطابق SHA/السجل الفارغ. |
| `tests/ci-workflow-contract.test.mjs` (جديد) | أصغر اختبار انحدار: يثبت أن كل سطر اختبار في الوظيفتين مغلّف وأن البوابة تطالب بما غُلّف بالضبط، ويثبت سلوك البوابة (MISSING/SHA قديم → خروج 1؛ تقرير ناجح على نفس الالتزام → خروج 0) وأن السجل لا يطبع السر ولا المسار. |
| `tests/security-t19-egress.test.mjs` | علامة المفتاح تُبنى وقت التشغيل بدل حرفي متعقَّب. |
| `tests/accessibility-performance-smoke.mjs` | إيقاف المعاينة المُدارة قبل/بعد، ورفض خادم أجنبي، وعدم اعتبار خروج CLI (0) فشلًا. |
| `.gitignore` | `ci-reports/` (تقارير مؤقتة تُرفع كأثر ولا تُلتزم). |

لا حذف ملفات. لا تغيير API أو DB أو تكامل. لا بيانات إنتاج؛ تقارير الاختبار في `ci-reports/` معزولة ومهمَلة من Git.

## 3. التحقق (على `74f0d303` + شجرة العمل)

| الأمر | النتيجة |
|---|---|
| `node scripts/ci-reports.mjs run --name security-lockfile -- node scripts/sbom.mjs --check` | PASS — `{"check":"lockfile","result":"PASS","packages":417}` |
| `security-auth` (10) / `security-boundary` (10) / `security-egress` (13) / `security-supply-chain` (5) / `security-secrets` (3) | PASS — 41/41 عبر الغلاف |
| `gate --require security-lockfile,security-auth,security-boundary,security-egress,security-supply-chain,security-secrets` | PASS — كلها `sha=74f0d303e23fe0880c9668e55ae86362c19bc5ac` |
| `run --name accessibility-performance -- npm run test:accessibility:smoke` بعد بناء نظيف | PASS — 11 مسارًا، `failures: []`، تشغيلان متتاليان بلا بقايا |
| `gate --require accessibility-performance` | PASS |
| `node --test tests/ci-workflow-contract.test.mjs` | PASS 3/3 |
| تحقق أن المنفذ المحجوز يُرفض | PASS — رسالة صريحة «refusing to test a foreign build» |
| `yaml.parse` للملفين | صالح — 10 و12 خطوة |

## 4. شرط القبول والنتيجة

- المطلوب: وظائف CI المطلوبة تنجح فعليًا على نفس SHA، وتُنشر التقارير المنقحة، وتتوقف الإطلاق إن غابت.
- المنجز: التقارير المنقحة تُكتب وتُرفع كأثر، والبوابة تُغلق عند الغياب/الفشل/اختلاف SHA (مُثبت باختبار). الفحوص المحلية على المرشح كاملة PASS.
- غير المتحقق: **إعادة تشغيل GitHub Actions على SHA المرشح** — BLOCKED بقفل فوترة الحساب (يمنع بدء أي خطوة على أي SHA، بما فيه المرشح)، ولا تفويض دفع/تشغيل خارجي للوكيل. `artifacts` الفعلية على GitHub وrequired-check إداريًا NOT VERIFIED.

## 5. الحقول

- **Modified Files:** `.github/workflows/accessibility-performance.yml`, `.github/workflows/security-t19.yml`, `tests/security-t19-egress.test.mjs`, `tests/accessibility-performance-smoke.mjs`, `.gitignore`.
- **Created Files:** `scripts/ci-reports.mjs`, `tests/ci-workflow-contract.test.mjs`, `Audit/t07-ci-gates-2026-12-01/REPORT.md`.
- **Implemented Changes:** غلاف تقارير منقحة + بوابة إطلاق fail-closed في الوظيفتين؛ إزالة السر الحرفي من الاختبار؛ إيقاف/رفض خادم المعاينة القديم لضمان قياس البناء الحالي.
- **Tests Executed:** 41 اختبار أمني عبر الغلاف + 3 عقد CI + فحص إتاحة/أداء 11 مسارًا + `sbom --check` + تحقق YAML.
- **Acceptance Results:** محليًا PASS على `74f0d303` (+ شجرة العمل)؛ GitHub фактически BLOCKED — `account is locked due to a billing issue`، 0 خطوات، بلا سجلات، للمرشح نفسه.
- **Closed Requirements:** لا معيار R8 مغلق؛ R8-0007 يبقى PARTIAL.
- **Remaining Requirements:** رفع قفل الفوترة (مالك الحساب) ثم إعادة تشغيل الوظيفتين على SHA ثابت، والتأكد من رفع الأثرين، وتفعيل required checks إداريًا.
- **Score Changes:** لا إعادة قياس للمقام؛ F-07 يبقى `FAIL` على GitHub حتى تنجح الوظائف فعليًا. الدليل المحلي الجديد مقيّد بالـSHA والبيئة أعلاه ولا يُحوّل إلى PASS للبوابة.
- **Next Task Dependencies:** T-08 وما بعده يعتمد على F-01/F-02/F-04؛ T-07 يغلق شرط الإطلاق فقط بعد نجاح CI على GitHub.
