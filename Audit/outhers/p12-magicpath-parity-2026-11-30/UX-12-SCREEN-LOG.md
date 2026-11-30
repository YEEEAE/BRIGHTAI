# سجل 12 شاشة — P12 (2026-11-30)

المرجع: `smartly-home-5770` / revision `476546341477171201`. الحالة: جلسة جديدة، بلا أحداث.
اللقطات: `evidence/reference/<slug>-{1440,390}.png` و`evidence/candidate/<slug>-{1440,390}.png`.
القياسات: `evidence/PARITY-MEASUREMENTS.json`. الفروق: `evidence/DIFF-SUMMARY.json` + `evidence/diff/*-side-by-side.png` (مرجع يسار / مرشح يمين).

| # | الشاشة | المتوقع (المرجع) | الفعلي (المرشح) | اللقطة | الحالة |
|---|---|---|---|---|---|
| 1 | Overview | Hero + 4 مؤشرات + بطاقات المنتجات؛ 05 منتجات / 00 أحداث / 12·25 | نفس التسلسل والمؤشرات؛ 1 أصل / 0 أحداث / 0 مخاطر / 0 إحالات مع بيانات جلسة حقيقية | `01-overview` | PARTIAL — دلالة الأرقام مختلفة عمدًا (أصل حوكمة لا منتجات)، لا يُزوَّر الرقم |
| 2 | Kernel | مثال قرار + pipeline | قرار حتمي على دور، بلا نداء `/app/api/*`، مع توضيح أن التنفيذ المؤسسي منفصل | `02-kernel` | PARTIAL — لا pipeline مؤسسي في المختبر العام |
| 3 | Firewall | خمس فيكستات ALLOW/WARN/REDACT/ESCALATE/DENY | نفس الخمس بقواعد نصية حتمية: ALLOW/WARN/REDACT/ESCALATE/BLOCK | `03-firewall` | PASS_VERIFIED (محلي) — `UNIT-TESTS.log` + `GOVERNANCE-BROWSER-E2E.log` |
| 4 | Risk Engine | مصفوفة 5×5، الدرجة 25 | مصفوفة 3×3 معلنة `draft-likelihood-impact-v1` مع إظهار المرجع 5×5 وعدم التحويل | `04-risk-engine` | DIFFERENT_INTENTIONAL — المقياس المعتمد للمشروع 3×3 والمرجع غير معتمد |
| 5 | Human Gate | اعتماد/رفض؛ عيب المرجع: شارة APPROVED بعد الرفض | `APPROVED`/`REJECTED` صريحان من قرار الجلسة، لا `stage===5`، و`REJECTED` يظهر مرفوضًا | `05-human-gate` | PASS_VERIFIED (محلي) — لا شارة معتمدة بعد رفض |
| 6 | Ledger | تحقق محلي + كشف عبث؛ لا رسالة فراغ مع أحداث | سلسلة SHA-256 محلية، فشل مغلق `BLOCKED` بلا WebCrypto، والفراغ مخفي مع وجود أحداث | `06-ledger` | PASS_VERIFIED (محلي) — `GOVERNANCE-BROWSER-E2E.log` |
| 7 | Secure Chat | إرسال محجوب في المختبر العام | محاكاة محلية صريحة + مسار مؤسسي مشروط؛ لا Groq ولا إرسال خارجي | `07-secure-chat` | DIFFERENT_INTENTIONAL — قدرة اصطناعية مفيدة مع تمييز صريح |
| 8 | سجل الأصول والوكلاء | إضافة/بحث/تصفية | إضافة أصل داخل الجلسة + جرد + حد 10 أصول؛ لا ادعاء مخزون مؤسسي | `08-registry` | PASS_VERIFIED (محلي ضمن الجلسة) — واجهة API المؤسسية في P23+ |
| 9 | مكتبة السياسات | تطبيق ISO 42001 على Kernel | حزم `privacy`/`supervision` مرتبطة بنسخة الأصل؛ لا ادعاء ISO | `09-policy-packs` | DIFFERENT_INTENTIONAL — لا اعتماد ISO في المختبر |
| 10 | واجهة المطورين | مثال عقد غير متصل، وroute موجود | route فعلي 200، 12 مسارًا من سجل `routes.mjs`، ومثال موسوم **غير قابل للتشغيل** | `10-developer-workbench` | PASS_VERIFIED — `GOVERNANCE-BROWSER-E2E.log` |
| 11 | مركز الثقة | التنقل يعرض الشاشة | `/trust/` 200 وروابط من المختبر؛ النطاق والأدلة تبقى محدودة | `11-trust-center` | PARTIAL — المحتوى ليس مطابقًا للمرجع |
| 12 | مودال الطلب المؤسسي | فتح/إغلاق بلا إرسال | فتح، Escape يغلق، التركيز يعود للزر، وفحص توافر GET فقط | `12-modal` | PASS_VERIFIED (محلي) — لا submission |

## قياسات 1440×952 / 390×796

| القياس | المرجع | المرشح | النتيجة |
|---|---|---|---|
| Sidebar x / width (1440) | 1204 / 236 | 1204 / 236 | مطابق |
| H1 px / weight | 30 / 800 | 30 / 800 | مطابق |
| H1 px / weight (390) | 24 / 800 | 24 / 800 | مطابق |
| خلفية الصفحة | `#101019` على غلاف داكن (body أبيض) | `#101019` على `body` | مطابق بصريًا، موضع التطبيق مختلف |
| Font stack | IBM Plex Sans Arabic أولًا | Plex Arabic ثم IBM ثم Noto/Tahoma/Arial | DIFFERENT — لا تحميل خط خارجي |
| Sidebar mobile | شريط علوي 78px | drawer داخل رأس 250px | DIFFERENT_INTENTIONAL — أبقينا drawer لأن الشريط الكامل أقل قابلية للاستخدام |
| Overflow | 1440/390 = 0 | 1440/390 = 0 | مطابق |
| ارتفاع iframe | 952 / 796 | viewport كامل | فرق بيئي موثق |

## مراجعة بشرية للمناطق المتحركة

- المرجع: البطاقات والمودال بحركات قصيرة. المرشح: لا حركة دخول للبطاقات؛ الانتقالات محدودة بـ`prefers-reduced-motion`.
- لا ادعاء تطابق حركة؛ `MP16` يبقى `NOT_VERIFIED` حتى تسجيل traces في P23–P25.
- كل الفروق البصرية أعلاه مذكورة في `MAGICPATH-PARITY-2026-11-30.csv` وليست استثناءات صامتة.
