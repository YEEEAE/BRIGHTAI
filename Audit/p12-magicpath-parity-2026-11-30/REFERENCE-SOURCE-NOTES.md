# P12 — قراءة مصدر المرجع المثبت (MagicPath)

> التاريخ: 2026-11-30 · المرجع: `smartly-home-5770` / revision `476546341477171201`
> لم يُعدَّل أي شيء في MagicPath. القراءة تمت من أثر النشر المثبّت نفسه.

## الهوية والأثر

| العنصر | القيمة |
|---|---|
| Preview | `https://designs.magicpath.ai/v1/smartly-home-5770?embed=true` |
| `meta[name=magicpath-published-revision]` | `476546341477171201` |
| Project / Component | `476546341477171200` / `476546341477171202` |
| HTML | `evidence/reference-source.html` · 440,535 bytes · SHA-256 `0dab259ad1f366d49dc26f3c78dfdb58ac21003af65e8aad1123fcc24ae0afbc` |
| HTML (embed) | `evidence/reference-embed.html` · 22,296 bytes · SHA-256 `4d2478154afba5d0a0ba9ca010c010b9e7661294832b635fc8c9b31aa688cc66` |
| JS bundle | `evidence/reference.bundle.js` · 285,193 bytes · SHA-256 `a464e5afe2e489cc946eb703d45a4099451f2ca8bf6514ab852bccc054602ec7` |
| CSS bundle | `evidence/reference.bundle.css` · 23,850 bytes · SHA-256 `cdd5369560d63109966b3fd35f5add281f8f10cc7f30df8a2210e19935f2f763` |

MagicPath MCP `get_component_code_context` رفض الطلب `EXTERNAL_AGENT_API_QUOTA_EXCEEDED` (50/50). لذلك لم يُستخدم MCP في هذه الجلسة؛ القراءة أعلاه من أثر النشر المثبّت (نفس revision في الميتا) وليست من مصدر قابل للتعديل. UX-01 يبقى `PASS_VERIFIED` للأثر المثبّت، ولا يدّعي قراءة ملفات المشروع عبر MCP.

## Tokens الفعلية (من CSS)

- `#101019` خلفية الصفحة، `#12121b`/`#1d1d2a` أسطح، `#20202c` حدود، `#b49afc`/`#a78bfa` لون الإجراء، `#f1eff9` نص.
- الخط: `IBM Plex Sans Arabic, Noto Sans Arabic, Tahoma, Arial, sans-serif` مع `@import` من Google Fonts. **لا يُنسخ هذا الاستيراد**: سياسة `font-src 'self'` في المشروع تمنع الخط الخارجي.
- `h1` = 30px / weight 800 على 1440، و24px على 390.
- `aside.ag-sidebar` = x `1204`، width `236`، height `952` على viewport 1440×952.

## الأقسام والفيكسات

- 11 زر تنقّل داخل `aside.ag-sidebar`: `نظرة عامة`, `Kernel`, `Firewall`, `Risk Engine`, `Human Gate`, `Ledger`, `Secure Chat`, `سجل الأصول والوكلاء`, `مكتبة السياسات`, `واجهة المطورين`, `مركز الثقة` — ثم زر `طلب تجربة مؤسسية` (المودال).
- فيكستات Firewall الفعلية في المصدر: `["ALLOW",…],["WARN",…],["REDACT",…],["ESCALATE",…],["DENY",…]`. المنتج يستخدم `BLOCK` بدل `DENY` في عقده؛ لا تحويل صامت.
- المصفوفة في المرجع 5×5 (`input type=range min=1 max=5` و`/5`). التطبيق يعلن `draft-likelihood-impact-v1` 3×3 ولا يحوّل صامتًا.
- عيب المرجع: شارة المراجعة `value: qt ? "ESCALATE" : pa === 5 ? "APPROVED" : "في الانتظار"` — أي أن `stage=5` يعرض `APPROVED` حتى بعد الرفض. لم يُنسخ؛ التطبيق يعرض `REJECTED` صريحًا من قرار الجلسة.
- إعادة الضبط في المرجع: `cc=()=>{L([]),ga(-1),_a(""),$a(""),S(""),Ra(!1),A(...)}` تمسح الأحداث وبعض الحقول، لكن قيم المصفوفة (`na`) لا تُصفَّر — يطابق رصد P12 (16/25). التطبيق يصفّر كل المؤشرات والحالة المشتقة.

## ما لم يُثبت

- لقطات بكسل متطابقة: التطبيق ليس نسخة من المرجع؛ المقارنة side-by-side في `evidence/diff/**` وليست overlay.
- الخط الخارجي: غير محمّل عمدًا (`font-src 'self'`).
- حركة/تبديل حالات المرجع الكاملة: خارج نطاق الأساس؛ تُستكمل في P23–P25.
