# T-08 — اعتماد دائري واحد في Kernel ضمن رسم الاستيرادات (F-08)

- **التاريخ:** 2026-12-01
- **الأولوية:** P2 | **النتيجة:** F-08 | **المتطلبات:** R8 §07 | R8 §20
- **الاعتماد:** Handoff السابق `Audit/t07-ci-gates-2026-12-01/REPORT.md`؛ نقطة التسليم الموثقة `f0a40c1c`، وآخر مرشح عليه `74f0d303`. التنفيذ على HEAD `c92437b5a042` + شجرة العمل.
- **البيئة:** محلي macOS / Node `v22.23.5` / npm `10.9.9` (نفس عقد تشغيل المشروع)؛ لا اتصال قاعدة بيانات ولا مزوّد ولا تغيير بيئة خارجية.
- **الأدلة المرجعية:** EV-015 (الرسم البنيوي، الدورة `administration.mjs → service.mjs`) وEV-041 (روابط المصدر: `service.mjs:125` استيراد ديناميكي، `administration.mjs:6` استيراد ثابت).

## 1. السبب المثبت على النسخة الفعلية

- `src/server/kernel/service.mjs:125` (قبل التعديل) داخل `tenantMembers`: `const { invitationState } = await import('./administration.mjs');`
- `src/server/kernel/administration.mjs:6`: `import { tenantGuard, memberships, audit, enforceWorkspaceSso } from './service.mjs';`
- النتيجة: كل قراءة لقائمة الأعضاء كانت تُحمّل وحدة الإدارة بالكامل وقت الطلب، والإدارة تعتمد على حرّاس `service` — دورة واحدة مغلقة بين وحدتين في Kernel.
- ما تغيّر في الفرع قبل التنفيذ: `git show <sha>:src/server/kernel/{service,administration}.mjs` على `f0a40c1c` و`74f0d303` و`c92437b5` يعيد السطرين أعلاه حرفيًا في الالتزامات الثلاثة — أي أن العلاقة لم تتغيّر بين نقطة التسليم والـHEAD، والملفان كانا مطابقين لما وصفته EV-041.

## 2. التغيير

فُصل منطق قراءة الدعوات في وحدة ورقية بلا أي استيراد داخلي، فلم يبقَ لأي من الوحدتين حاجة للأخرى:

| الملف | التغيير |
|---|---|
| `src/server/kernel/invitations.mjs` (جديد) | `invitationState(db, identity, tenant)` منقولة حرفيًا من `administration.mjs`؛ صفر استيرادات، تتلقى مقبض المعاملة من المستدعي ولا تفتح اتصالًا ولا تكتب. |
| `src/server/kernel/service.mjs` | استيراد ثابت `invitationState` من `./invitations.mjs`، وحذف `await import('./administration.mjs')` من `tenantMembers`. |
| `src/server/kernel/administration.mjs` | حذف تعريف الدالة، وإعادة تصديرها `export { invitationState } from './invitations.mjs'` لحماية سطح المستهلكين. |
| `tests/kernel-import-graph.test.mjs` | أصغر اختبار انحدار: يبني رسم استيراد كل `src/server/**.mjs` (ثابت + إعادة تصدير + `import()` حرفي بعد تجريد التعليقات)، يثبت غياب أي دورة، ويؤكد أن `service.mjs` لا يصل `administration.mjs` بأي شكل، وأن `invitations.mjs` ورقة بلا حواف، وأن الاسم العام `invitationState` ما زال نفسه على الوحدتين مع بقاء تصديرات `service` (tenantMembers/memberships/tenantGuard/enforceWorkspaceSso/audit/dashboard). |

- لا تغيير API: شكل استجابة `tenantMembers` (`invitation`) كما هو حرفيًا، ولا مسار/عملية جديدة (المقام 71 مسارًا / 118 سلوكًا / 90 عملية كما هو).
- لا تغيير DB أو ترحيل أو تكامل. لا ملفات محذوفة من المستودع. لا بيانات إنتاج؛ الاختبارات بلا قاعدة بيانات.

## 3. التحقق

| الأمر | النتيجة |
|---|---|
| خط الأساس قبل التعديل (شجرة نظيفة على `c92437b5`) | PASS — 235/235 (identity 6، workspace-sso 1، api-contract 228) |
| `npm run build` | PASS — 67 صفحة، SEO coverage PASS، `version.json: c92437b5a042` |
| `node --test tests/identity.test.mjs tests/workspace-sso.test.mjs tests/api-contract*.test.mjs tests/kernel-import-graph.test.mjs` | PASS — 236/236، 0 فشل، 0 تخطٍّ (identity 6، workspace-sso 1، api-contract 228، import-graph 1) |
| `node --test tests/kernel-import-graph.test.mjs` | PASS — 0 دورات في 117 وحدة `src/server`، ولا حافة `service → administration`، و`invitations.mjs` صفر حواف |
| اختبار العودة (RED) — إعادة `await import('./administration.mjs')` مؤقتًا | FAIL كما هو متوقع (`not ok 1`، 0 pass) ثم أُعيد الملف بـSHA-256 مطابق |
| `node --test tests/kernel{,-guidance,-demo}.test.mjs tests/identity-invitation-db.test.mjs tests/identity-runtime-db.test.mjs tests/entitlement-db.test.mjs` | PASS — 13، SKIP 3 (قاعدة غير مهيأة)، 0 فشل |
| `node --test tests/governance-registry-t10.test.mjs tests/access-journey.test.mjs tests/entitlements.test.mjs tests/governance-registry-db.test.mjs` | PASS — 8، SKIP 2 (قاعدة غير مهيأة)، 0 فشل |
| `node --test tests/identity-invitation-db.test.mjs tests/identity-runtime-db.test.mjs` | SKIP 2/2 — لا قاعدة اختبار محلية مهيأة (`KERNEL_INVITATION_TEST_DATABASE_URL` / `KERNEL_IDENTITY_TEST_DATABASE_URL`) |
| `git diff --check` | PASS — exit 0 |

## 4. شرط القبول

- **المطلوب:** رسم الاستيراد ينهي الدورة، وعقود العضوية والدعوات وSSO على السلوك السابق.
- **المنجز:** الدورة مغلقة مُثبتة آليًا على الشجرة النهائية؛ عقود الهوية/SSO/API 236 اختبارًا PASS، ومسار الدعوات عبر `tenantMembers` يقرأ من الوحدة الجديدة بنفس الشكل.
- **غير المتحقق:** سلوك الدعوات على قاعدة حقيقية (DB SKIP)، وعلى بيئة منشورة (staging/live) — بلا تفويض بيئي.

## 5. الحقول

- **Modified Files:** `src/server/kernel/service.mjs`, `src/server/kernel/administration.mjs`, `docs/IDENTITY-AND-INVITATION-RUNBOOK.md` (إضافة `invitations.mjs` إلى قائمة الملفات المنطبق عليها).
- **Created Files:** `src/server/kernel/invitations.mjs`, `tests/kernel-import-graph.test.mjs`, `Audit/t08-kernel-cycle-2026-12-01/REPORT.md`.
- **Implemented Changes:** استخراج قراءة الدعوات إلى وحدة ورقية بلا استيرادات؛ إزالة الاستيراد الديناميكي العكسي؛ إعادة تصدير لحماية السطح العام؛ اختبار رسم استيراد يمنع عودة أي دورة.
- **Tests Executed:** build + 236 اختبارًا (identity 6، workspace-sso 1، api-contract 228 [200+8+10+10]، import-graph 1)، وخط أساس قبل التعديل 235/235؛ 3 اختبارات DB متخطّاة لغياب القاعدة المحلية (invitation/runtime/entitlement)، واختبار عودة RED أُجري ثم أُعيد الملف بـSHA-256 مطابق.
- **Acceptance Results:** PASS محليًا على `c92437b5a042` + شجرة العمل؛ DB/staging/live NOT VERIFIED.
- **Closed Requirements:** F-08 مغلق على مستوى المصدر (لا دورة في رسم استيراد `src/server`)؛ لا معيار R8 مرقّم يُغلق بهذا التغيير.
- **Remaining Requirements:** إعادة تشغيل مجموعة الاختبارات نفسها على SHA ملتزم بدل شجرة العمل؛ اختبار الدعوات على قاعدة معتمدة؛ لا يفتح F-08 أي متطلب جديد.
- **Score Changes:** لا تغيير في مقام R8 (18 نقطة قياس لا تتضمن F-08)؛ F-08 ينتقل من FAIL بنيوي إلى CLOSED/SOURCE مع بقاء إثبات البيئة المنشورة NOT VERIFIED.
- **Next Task Dependencies:** مستقل عن T-07 (لا يعتمد على CI)؛ أي مهمة تلمس `service`/`administration` يجب أن تحافظ على `invitations.mjs` بلا استيرادات وإلا يسقط اختبار الرسم.
- **الرجوع:** التغيير كله وحدة واحدة قابلة للاسترجاع مستقلة: حذف `invitations.mjs` وإعادة الدالة إلى `administration.mjs` وإرجاع `import()` في `service.mjs` — دون مساس بأي عقد خارجي.

## 6. ملاحظة تشغيلية

- أُجريت المهمة بينما كانت جلسة أخرى تعمل على F-08 نفسها: ظهر `Audit/t08-kernel-cycle-2026-12-01/REPORT.md` وتحديث `.agents/mind/01-mind-latest.md` على الشجرة خلال التنفيذ، بينما كان الكود والاختبار من تنفيذي. أُبقيت الملفات المتزامنة لأنها تخص المهمة نفسها، وصُحّحت فيها الأرقام غير المطابقة للقياس الفعلي (إصدار Node/npm، توزيع أعداد الاختبارات، أسماء متغيرات قاعدة الاختبار، وصف التزامن).
- أُعيد تشغيل البناء والمجموعة كاملة على الشجرة الموحّدة بعد آخر تعديل: 236/236 PASS و`git diff --check` نظيف، فلا يوجد عمل مزدوج متبقٍّ (لم يظهر أي ملف اختبار مكرّر في الشجرة النهائية: `git status` يعرض `tests/kernel-import-graph.test.mjs` فقط).
