# تقرير جودة أدلة مختبر الحوكمة

قياس المحتوى من `main` في HTML المبني (`seo-verify` بعد تغييرات SEO-03) ومقارنته بأعداد SEO-02 المرجعية.

| الصفحة | كلمات main قبل | كلمات main بعد | المنتج المرتبط | أسئلة FAQ | مخطط FAQPage |
|---|---:|---:|---|---:|---|
| `/governance-lab/` | 243 | 397 | فهرس المختبر | 0 | — |
| `/governance-lab/approval-information/` | 141 | 369 | human-gate | 3 | FAQPage |
| `/governance-lab/approval-review/` | 131 | 344 | human-gate | 3 | FAQPage |
| `/governance-lab/chat-request-review/` | 138 | 357 | secure-chat | 3 | FAQPage |
| `/governance-lab/chat-response-review/` | 135 | 338 | secure-chat | 3 | FAQPage |
| `/governance-lab/evidence-export/` | 130 | 336 | ledger | 3 | FAQPage |
| `/governance-lab/evidence-verification/` | 121 | 338 | ledger | 3 | FAQPage |
| `/governance-lab/input-policy/` | 149 | 448 | firewall | 3 | FAQPage |
| `/governance-lab/output-review/` | 138 | 373 | firewall | 3 | FAQPage |
| `/governance-lab/policy-versioning/` | 128 | 334 | kernel | 3 | FAQPage |
| `/governance-lab/risk-matrix/` | 129 | 342 | risk-engine | 3 | FAQPage |
| `/governance-lab/risk-treatment/` | 136 | 357 | risk-engine | 3 | FAQPage |
| `/governance-lab/workspace-access/` | 131 | 340 | kernel | 3 | FAQPage |

## ملخص

- جميع الأدلة الاثني عشر حُوّلت من Definition/Steps قصيرة إلى دليل كامل: تعريف، مشكلة مؤسسية، كيفية العمل، متطلبات، خطوات، سيناريو اصطناعي، نتائج متوقعة وتفسيرها، دليل قبول، أخطاء شائعة، حدود، أسئلة متكررة.
- لم يُفرض حد كلمات موحد؛ المعيار اكتمال الإجابة وقيمة مستقلة.
- كل دليل يرتبط بصفحة المنتج الرسمية وبمسار تسجيل الدخول إلى مساحة المنتج وبمرجع واحد على الأقل وبدليل شقيق.
- أُضيف FAQPage JSON-LD لكل دليل ويُتحقق منه ضمن `seo:verify` (schema validation).
- الصفحة الأم `/governance-lab/` أُضيفت فيها أقسام: دليل عام أم مختبر تشغيلي، ما يمكن تعلمه، حدود المعاينات العامة.
- المحتوى التسويقي للمنتجات الخمسة لم يُقلّص (انظر PRODUCT-INDEXATION-PROTECTION.json).
