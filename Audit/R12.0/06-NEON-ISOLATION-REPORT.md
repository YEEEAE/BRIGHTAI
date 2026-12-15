# عزل Neon

| المشروع | الاسم | الدور | هذه الجولة |
|---|---|---|---|
| `young-frog-60183055` | AIGAS Kernel | production (not touched) | لم يُلمس |
| `rapid-smoke-85386515` | BRIGHTAI Auth Staging | auth staging / `br-cold-fog-be0qasyy` | لم يُلمس |
| `raspy-surf-09603889` | aigas-r51-synthetic-audit | candidate (this round) / `br-noisy-frog-bdwi4d6d` | قراءة + تهيئة حساب اختبار |
| `lucky-salad-43566291` | aigas-staging | unclassified, untouched | لم يُلمس |

## الفرع المستخدم للاختبار

- `raspy-surf-09603889` / `br-noisy-frog-bdwi4d6d` (audit): **76 جدول `aigas_*`**، و`aigas_trial_workspaces` عليها RLS.
- Neon Auth عليه: origin موثوق = المرشح، `require_email_verification=false`، `allow_localhost=true`، Google = `shared` بلا `client_id`.

## ما كُتب على قاعدة البيانات

صف واحد: `neon_auth."user".emailVerified = true` لحساب الاختبار الاصطناعي `r12.probe.…@example.com` على فرع التدقيق فقط — لأن التطبيق يشترط `emailVerified===true` بينما المزوّد لا يشترطه، ولا توجد صندوق بريد لاستلام OTP. **لم يُلمس الإنتاج ولا Staging.**

## ملاحظة معمارية

`require_email_verification=false` عند المزوّد **و**`emailVerified===true` عند التطبيق = تعارض عقد. أي مستخدم جديد يسجّل ولا يستطيع الوصول لمساحة العمل حتى يُرسل OTP يدويًا من صفحة التسجيل. هذا مقصود أمنيًا لكنه يجب أن يُوثَّق ويُتاح بوضوح في الواجهة.
