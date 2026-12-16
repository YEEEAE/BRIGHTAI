# خيارات التوريد في 16 ديسمبر 2026

التقييم لا يحجز سعة. الأسعار أدناه بالريال للحوسبة قبل الإضافات والضريبة. المنطقة المنشورة دليل على الموقع المعلن فقط. يجب الحصول على تأكيد كتابي للمنشأة الفعلية وموقع الدعم والنسخ والمعالجات الفرعية.

| المرشح | الموقع والمواصفات | الدليل وحد القرار |
|---|---|---|
| A · Skyline Riyadh 3 | الرياض، 4 vCPU و16 GB و160 GB و6 TB نقل، دون GPU مضمون | [379 شهريًا](https://cloud.alskyline.com/vps-saudi-arabia). مرشح لتجربة CPU. استبعده إذا عجز عن المهلة تحت حمل مختلط. |
| B · OCI VM.GPU.A10.1 | الرياض `me-riyadh-1` أو جدة `me-jeddah-1` بشرط تأكيد السعة. A10 بذاكرة 24 GB و15 OCPU و240 GB RAM وشبكة حتى 24 Gbps | [المناطق](https://www.oracle.com/cloud/public-cloud-regions/) و[المواصفات](https://docs.oracle.com/en-us/iaas/Content/Compute/References/computeshapes.htm) و[التسعير](https://www.oracle.com/sa-ar/cloud/price-list/). 7.5008 لكل GPU في الساعة. الأفضل لطلب عرض مشروط بتجربة فعلية. |
| C · OCI VM.GPU.A10.2 | نفس شرط المنطقة، بطاقتان 24 GB لكل بطاقة و30 OCPU و480 GB RAM وشبكة حتى 48 Gbps | نفس تعرفة البطاقة. لا دليل على مضاعفة الأداء. لا تعتمد قبل قياس توزيع الحمل. يظل الخادم نقطة فشل واحدة. |
| Google Cloud | الدمام me-central2-a يظهر G4 في [جدول GPU](https://docs.cloud.google.com/compute/docs/regions-zones/gpu-regions-zones) | يلزم عرض محلي وحصة GPU وتأكيد الجدولة والأسعار. |
| Alibaba / SCCC | [الرياض منطقة شريك](https://www.alibabacloud.com/help/en/cdt/product-overview/regions-in-which-cdt-supports-billing-for-different-types-of-data-transfers) | لم أتحقق من تعرفة SCCC ولا مخزون بطاقات مناسب أو عقد التشغيل مباشرة. |
| stc cloud | [Oracle Alloy](https://www.stc.com.sa/en/business/integrate/cloud/stc-Alloy.html) | لا أنقل سعر OCI العام إلى خدمة stc. موقع البطاقة وسعرها يحتاجان عرضًا. |
| center3 | [استضافة مشتركة](https://center3.com/media-center/news/center3-and-sahara-net-form-strategic-colocation-partnership-to-advance-saudi-arabias-digital-ecosystem) | لم يثبت تأجير GPU جاهز. يلزم تسعير عتاد وتشغيل واتصال. |
| DCP | [RTX 3090 محلية مجتمعية](https://dcp.sa/agents) 24 GB بسعر 2.50 في الساعة، 1825 شهريًا عند 730 ساعة | استبعاد حتى توثيق العزل والموقع والوصول الإداري والحجز المستمر. أسعار البطاقات العالمية لا تثبت إقامة سعودية. |
| Exa | [خوادم مخصصة داخل السعودية](https://exahost.com.sa/en/hosting/dedicated-servers/dedicated-servers-ksa/) | يلزم تأكيد المدينة وتكوين GPU وعقد الشبكة. |

تحقق في 16 ديسمبر 2026 من اسمي منطقتي OCI فقط داخل [وثيقة المناطق](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/regions.htm): `me-riyadh-1` و`me-jeddah-1`. تعذر البحث الآلي (HTTP 402) ولم تُعد قراءة صفحات الأسعار أو السعة أو جدول GPU هذه الجولة؛ لذلك لا يُعد أي سعر أو توفر GPU مؤكدًا جديدًا، ويبقى كل رقم أعلاه قراءة سابقة أو تقدير تخطيط.

لكل مزود، كل حقل غير مذكور أعلاه غير متحقق منه. اطلب في العرض عنوان المنشأة، المعالج وVRAM والذاكرة والقرص وIOPS وسرعة الشبكة وحصة الخروج ورسوم تجاوزها، الربط الخاص وتكلفة IP ثابت وDDoS وSLA وتعويض الانقطاع، نسخًا مشفرة داخل المملكة واختبار استعادتها، الدعم الفني والوصول عن بعد، DPA وقائمة المعالجين الفرعيين والإلغاء والحد الأدنى للالتزام والضريبة والفاتورة النهائية. تحتاج بنية TCP الحالية نقطة وصول 443 معتمدة. لا تتطلب عنوانًا عامًا لـOllama.
