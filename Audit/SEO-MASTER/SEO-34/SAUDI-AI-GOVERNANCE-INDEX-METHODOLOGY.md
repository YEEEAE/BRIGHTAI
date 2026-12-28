# Saudi AI Governance Readiness Index — Methodology (Pilot Design)

**التصنيف:** PROPOSED METHODOLOGY / PILOT INSTRUMENT — **ليس مؤشرًا وطنيًا منشورًا، ولا معتمدًا حكوميًا، ولا متطلبًا قانونيًا موحدًا.**

## 1. الهدف والنطاق
بناء أداة تقييم أصلية تقيس مدى استعداد المؤسسات السعودية لحوكمة الذكاء الاصطناعي عبر عشرة محاور، قابلة للاستشهاد بها كمنهجية بحثية، مع فصل صريح بين: (أ) الالتزام القانوني Saudi PDPL ولوائحه، (ب) الإرشادات الرسمية SDAIA، (ج) المعايير الطوعية الدولية NIST AI RMF وISO/IEC 42001.

## 2. المجتمع والعينة (Population & Sampling)
- **المجتمع المستهدف:** جهات سعودية تستخدم أو تطور أو تشتري أنظمة ذكاء اصطناعي (قطاعات: حكومة، مصارف/تمويل، رعاية صحية، صناعة، تقنية، تعليم).
- **المرحلة التجريبية (Pilot):** عينة ملائمة غير ممثلة من 30–60 جهة للتحقق من صلاحية الأسئلة فقط؛ **يُمنع إصدار أي متوسط وطني أو ترتيب قطاعي من هذه العينة.**
- **مرحلة الاستنتاج الوطني:** تتطلب إطار أخذ عينات احتمالي مسجلًا، أوزانًا تصحيحية، وتحليل عدم الاستجابة؛ لم يتوفر أي منها حتى 2026-12-29، لذا تُصنّف ORP-10 (المؤشر الوطني) REJECTED في هذه المرحلة.

## 3. المحاور العشرة وخريطة المراجع
| # | المحور | مرجع رسمي/دولي ذو صلة | حالة المرجع |
|---|---|---|---|
| 1 | AI Governance Strategy | SDAIA AI Adoption Framework (2025)؛ NSDAI | إرشاد/استراتيجية |
| 2 | Leadership and Accountability | PDPL Art.31 سجلات؛ Rules for Appointing PDO؛ NIST AI RMF GOVERN | قانون/لائحة + طوعي |
| 3 | AI Risk Management | NIST AI 100-1؛ NIST AI 600-1؛ SDAIA GenAI Government Guidelines (risk assessment) | طوعي + إرشاد |
| 4 | Data Governance | PDPL + Implementing Regulation؛ Data Classification Policy؛ Processing Records Guideline | قانون/لائحة/سياسة |
| 5 | AI Security | NCA ECC 2-2024 (ضمن نطاق الجهات الخاضعة)؛ OWASP LLM01:2025 | ضوابط/إرشاد صناعي |
| 6 | Human Oversight | SDAIA GenAI Government Guidelines (human review in critical decisions)؛ GenAI Public (alternative channel) | إرشاد |
| 7 | Transparency | SDAIA GenAI Guidelines (notification/watermarking)؛ AI Ethics Principles | إرشاد |
| 8 | Auditability | PDPL Art.31؛ Processing Records Guideline؛ NIST AI RMF MEASURE/MANAGE | قانون + طوعي |
| 9 | Regulatory Awareness | SDAIA RegulationsAndPolicieslan；PDPL + Implementing Regulation | قانون/إرشاد |
| 10 | Continuous Monitoring | NIST AI RMF MANAGE؛ NCA ECC logging/monitoring excerpts | طوعي + ضوابط |

> كل مرجع مُسجَّل برابطه وتاريخ تحققه في `OFFICIAL-REGULATORY-SOURCE-REGISTER.csv`؛ النصوص الكاملة لملفات SDAIA PDF لم تُسترجع محليًا في هذه الجولة، لذا لا تُقتبس موادها حرفيًا قبل استكمال التحقق.

## 4. الأسئلة (40 بندًا مقترحًا = 4 بنود لكل محور)
تُصاغ البنود كأدلة قابلة للتحقق (سياسة/سجل/دور/حدث) لا كآراء، وتُصنّف لكل بند: `EVIDENCE_ARTIFACT`، `SCOPE` (داخلي/مورد خارجي)، `SOURCE_TIER` (قانون/لائحة/إرشاد/طوعي)، و`VERIFIABILITY` (مستند/مقابلة/ملاحظة). مثال محور الإشراف البشري: (1) وجود سياسة تحدد القرارات الحرجة؛ (2) توثيق هوية المراجع وصلاحيته؛ (3) مسار تصعيد عند الرفض؛ (4) سجل مراجعة قابل للفحص. لا تُقدَّم إجابات أو درجات تجريبية في هذه الوثيقة.

## 5. التسجيل والأوزان (Scoring & Weighting)
- **مقياس النضج من 5 مستويات:** 0 = لا يوجد دليل؛ 1 = نية غير موثقة؛ 2 = وثيقة محلية غير مطبقة؛ 3 = ممارسة مطبقة مع دليل جزئي؛ 4 = ممارسة مطبقة ومُراجَعة مع سجل قابل للتتبع.
- **الأوزان المقترحة (قابلة للتحقق التجريبي، ليست معتمدة):** Regulatory Awareness 12%، Data Governance 12%، AI Risk Management 12%، AI Security 11%، Human Oversight 11%، Auditability 11%، Leadership 10%، Strategy 10%، Transparency 6%، Continuous Monitoring 5%. المجموع 100%.
- **قاعدة الفصل القانوني:** تُسجل درجة "الالتزام القانوني" منفصلة عن "التوافق الطوعي" ولا يُجمَعان في رقم واحد يوحي بالامتثال القانوني.
- **قاعدة عدم التيقن:** إذا غاب دليل، تُسجل `0 / NO_EVIDENCE` ولا تُستبدل بتقدير؛ وتُنشر نسبة الاستكمال لكل محور بجانب أي نتيجة.

## 6. التحقق والصلاحية (Validation)
1. **Content Validity:** لوحة خبراء (≥6: حوكمة، أمن، قانون، قطاع) تحسب CVI لكل بند والمقياس الكلي.
2. **Cognitive Pilot:** 8–12 مشاركين يراجعون فهم البنود والالتباس اللغوي العربي/الإنجليزي.
3. **Reliability:** اختبار إعادة التطبيق (test-retest) واتساق داخلي (Cronbach α / ω) واتفاق بين المقيمين (Cohen κ).
4. **Construct Validity:** تحليل عاملي استكشافي (EFA) على عينة تجريبية كافية، ثم تأكيدي (CFA) عند توفر عينة مستقلة.
5. **Bias & Sensitivity:** فحص تحيز الحجم القطاعي، تحيز self-report، وحساسية الأوزان (تبديل ±2 نقطة لكل محور).

## 7. القيود والحدود الأخلاقية
لا بيانات شخصية تُجمع دون أساس مشروع وموافقة؛ لا تُصنَّف جهات باسمها دون إذن؛ لا يُعتبر المؤشر شهادة امتثال أو اعتمادًا حكوميًا؛ لا يُنشر رقم وطني قبل تحقق شروط العينة الممثلة؛ لا تُستخدم نتيجة الأداة كاستشارة قانونية.

## 8. منهجية النشر المقترحة
نشر **المنهجية والأداة فقط** بعد المراجعة الداخلية والقانونية، مع بيان التصنيف «نموذج تجريبي غير ممثل»، ورقم إصدار، وتاريخ نشر/تحديث، وملف استشهاد (citation metadata) ومصدر لكل بند. يُؤجل نشر أي نتائج إجمالية حتى استكمال ORP-01 وORP-09 ببيانات حقيقية.
