# P11 — أساس تجربة 48 ساعة والرحلة التجارية والمصادقة

- **التاريخ:** 2026-11-29
- **HEAD:** `4564b936bffd`
- **النطاق:** أساس P11 فقط. التحقق المتخصص والبيئة المستهدفة يبقيان في P17/P18/P19.
- **الحالة:** PARTIAL — أدلة محلية PASS، والبيئة المستهدفة NOT VERIFIED.
- **قيود:** لا نشر، لا كتابة Neon/Render، لا IdP حقيقي، لا إرسال لأي عميل. كل المزوّدات والمستلمين اصطناعيون على loopback.

## ما تغيّر

1. `tests/auth-browser.e2e.mjs` — صار التطبيق يتصل بـ`aigas_app_login` (Login محدود + `SET ROLE aigas_runtime`) بدل DSN المالك. هذا يطابق حارس `OWNER_DSN_REFUSED` في `kernel/db.mjs` ويفتح مسارات Kernel داخل الرحلة. أضيف `KERNEL_AUTH_E2E_APP_DATABASE_URL` كتجاوز اختياري لبيئة لا تستخدم trust.
2. `src/pages/demo/governance.astro` — أُبقي CTA «طلب تجربة مؤسسية» ظاهرًا عند ≤48rem. كان `.ag-sidebottom` مخفيًا بالكامل، فانكسرت رحلة CTA عند 320px.

## الأدلة المحلية

| الفحص | النتيجة | البيئة |
|---|---|---|
| `npm run build` | PASS — 67 صفحة عامة | Node 22.23.5 / Astro 7.4.13 |
| `node --test tests/identity.test.mjs tests/workspace-sso.test.mjs tests/trial.test.mjs tests/sign-up-availability.test.mjs` | PASS — 11/11 | وحدة بلا شبكة |
| `node --test tests/api-contract.test.mjs` | PASS — 200/200 | خادم محلي |
| `tests/trial-db.test.mjs` | PASS — 1/1 | PostgreSQL 18.6 معزول |
| `tests/identity-invitation-db.test.mjs` | PASS — 1/1 | PostgreSQL 18.6 معزول |
| `tests/identity-runtime-db.test.mjs` | PASS — 1/1 | PostgreSQL 18.6 معزول |
| `tests/auth-browser.e2e.mjs` | PASS | Chrome + HTTPS fixture + JWKS EdDSA |
| `tests/conversion-recovery.e2e.mjs` | PASS — 90 رحلة CTA | Chrome + inbox loopback |

### ما يثبته auth E2E

- تسجيل، توثيق بريد، منع الدخول قبل التوثيق، إعادة إرسال رمز لا تكشف الحساب.
- `twoFactorRedirect` يُرفض بوضوح ولا ينشئ جلسة (MFA غير مدعوم في هذه البوابة).
- JWT موقّع EdDSA ويُتحقق منه عبر JWKS؛ issuer وexpiry وحد 15 دقيقة.
- كوكي `__Host-` HttpOnly/Secure/SameSite=Lax، ورفض Origin خاطئ أو غيابه على الكتابة، ورفض `same-site`، و`415` لغير JSON.
- انتهاء الجلسة، sign-out، تعدد التبويبات، الدعوة وقبولها مرة واحدة، عزل مساحة العمل.
- trial: قراءة، إعادة محاولة، start مرة واحدة، نافذة 172800 ثانية، انتهاء، منع فتح المنتج، وإتاحة JSON تنعكس عند سحب صلاحية الدالة.
- البوابة المغلقة وغياب إعداد Auth يعطيان 503 صريحًا لا نجاحًا وهميًا.

### ما يثبته trial DB

- طلب/مراجعة/اعتماد/تفعيل بأدوار منفصلة، ومنع مقدّم الطلب من القرار أو التفعيل.
- تفعيل مغلق بلا إقرار/جاهزية/حصة، ونافذة 48h مطابقة بين الطلب والاستحقاق.
- حصص ذرية وidempotent، رفض التجاوز، عزل المؤسسات، وإلغاء/انتهاء/إغلاق مع أدلة.
- تجربة واحدة لكل هوية (PK على `user_id`) وتجربة مفتوحة واحدة لكل مؤسسة.
- لا دفع/فاتورة/تجديد/تحويل تلقائي في أي مسار.

## مطابقة معايير الإغلاق

- **PJ-01:** PASS محلي — المختبرات الخمسة + `/demo/governance/` و`/demo/kernel/` تعرض محتوى عامًا وCTA. البيئة المستهدفة NOT VERIFIED.
- **PJ-02:** PASS محلي — `/api/trial-availability/` JSON `{available}` ويتغير مع الجاهزية. النطاق المنشور NOT VERIFIED.
- **PJ-03:** PASS محلي — تفعيل/انتهاء عبر HTTP، وحصص/إلغاء/انتهاء/one-per-identity عبر DB. لا auto-charge. البيئة المستهدفة NOT VERIFIED.
- **PJ-04:** PARTIAL — الأسعار وSLA معلنة كغير معتمدة، PoV مسودة بشرية، والقنوات مثبتة. لا عرض تجاري معتمد. البيئة المستهدفة NOT VERIFIED.
- **PJ-05:** PASS محلي — 7 مختبرات + 5 مسارات complaint + `/request-access/` عبر HTTP، و90 رحلة CTA. البيئة المستهدفة NOT VERIFIED.
- **PJ-06:** PASS محلي — رابط `/status/` في Footer وAppLayout وLabShell يعمل. النشر NOT VERIFIED.
- **SE-02:** PARTIAL — JWT/issuer/expiry/CSRF/origin/session/RBAC/SSO منطقية ومختبرة محليًا؛ MFA غير مدعوم ويُرفض صراحة؛ IdP حقيقي والبيئة المستهدفة NOT VERIFIED.

## الفجوات المفتوحة

- MFA: البوابة ترفض `twoFactorRedirect` ولا تعرض نجاحًا. يلزم قرار سياسة وتنفيذ في P17 قبل بيع SE-02.
- SSO: التحقق وحدة فقط؛ لا IdP/Neon حي ولا إبطال جلسة فعلي في بيئة مستهدفة.
- الاستقبال الإلكتروني: يعمل فقط عند ضبط `BRIGHTAI_INQUIRY_RELAY_URL/TOKEN`؛ بدونها 503 وبديل mailto/WhatsApp. القناة المعتمدة الحقيقية NOT VERIFIED.
- لا أسعار أو SLA معتمدة؛ لا ادعاء PoV تلقائي أو حذف منفّذ.
- target environment (staging/production) وNeon/Render غير متحققين في هذه المهمة.
