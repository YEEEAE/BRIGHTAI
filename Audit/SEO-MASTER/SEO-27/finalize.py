"""Build the acceptance, recovery and owner-facing reports from SEO-27 evidence."""
import collections as C
import csv, datetime, hashlib, html, json, pathlib, re, subprocess

R=pathlib.Path(__file__).resolve().parent
P26=R.parent/'SEO-26'
def read(p):return json.loads(p.read_text())
def write(n,x):(R/n).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def md(n,s):(R/n).write_text(s.strip()+'\n')
def table(n):return list(csv.DictReader((R/n).open()))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
score=read(R/'DUAL-ENGINE-INDEXATION-SCORECARD.json')
matrix=table('DUAL-ENGINE-INDEXATION-MATRIX.csv')
parity=table('PRODUCTION-LOCAL-PARITY.csv')
reg=read(R/'REGRESSION-TEST-RESULTS.json')
assert all(x['exit_code']==0 for x in reg), 'Resolve local regression failures before finalizing'
spec=read(R/'ACCEPTANCE-SPEC.json')
integrity=read(R/'SPEC-INTEGRITY.json')
assert len(spec)==len({x['id'] for x in spec})==80
assert all(sha(R/n)==v for n,v in integrity['sha256'].items())
oldspec=re.findall(r'^S26-(\d{2}):\s*(.+)$',(P26/'EXECUTION-SPEC.md').read_text(),re.M)
assert len(oldspec)==60
# Each entry records what the available evidence supports today. Historical
# external observations are never promoted to a current measurement.
oldchecks=[
('PASS','V3 ordering adopted in this specification','EXECUTION-SPEC.md'),
('PASS','SEO-26 specification present','SEO-26/EXECUTION-SPEC.md'),
('PASS','Current HEAD and production identity recorded','BASELINE-FREEZE.json'),
('PARTIAL','SEO-23 carryover inventory exists; closure artifacts incomplete','SEO-26/SEO23-CARRYOVER-REGISTER.json'),
('PASS','Missing evidence explicitly identified here','SEO26-RECOVERY-GATE.json'),
('PASS','Available connectors inventoried','MCP-CAPABILITY-MATRIX.json'),
('PARTIAL','Tool quota and authentication limits recorded; Bing unavailable','MCP-CAPABILITY-MATRIX.json'),
('PASS','Source routes enumerated from current tree','SOURCE-ROUTE-REGISTER.json'),
('PASS','Built sitemap and static routes reconciled','MASTER-URL-INVENTORY.csv'),
('PASS','90 public responses recrawled','PUBLIC-CRAWL-EVIDENCE.json'),
('PASS','Local and live sitemap parsed','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PARTIAL','Historical inventory reconciled; historical noncanonical paths not all reprobed','MASTER-URL-INVENTORY.csv'),
('PASS','All discovered URLs classified','URL-ELIGIBILITY-REGISTER.csv'),
('PASS','90 registry and sitemap eligible URLs','MASTER-URL-INVENTORY.csv'),
('PASS','Private routes excluded; security regression passed','REGRESSION-TEST-RESULTS.json'),
('PASS','Public parity measured for all eligible URLs; one edge rewrite','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','Google siteOwner confirmed by HYPD','GOOGLE-PROPERTY-REGISTER.json'),
('PASS','90 current URL inspections returned','GOOGLE-URL-INSPECTION-RAW.json'),
('PASS','Current raw results retained; prior raw evidence also exists','GOOGLE-URL-INSPECTION-RAW.json'),
('PASS','90/90 successful inspection responses','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PASS','71 confirmed out of 90','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PASS','Unknown and blocked distinguished','GOOGLE-INDEXATION-MASTER.csv'),
('PARTIAL','Reported coverage reasons separated from hypotheses','ROOT-CAUSE-ANALYSIS.csv'),
('PASS','Google canonicals checked where returned','GOOGLE-INDEXATION-MASTER.csv'),
('NOT_APPLICABLE','No current confirmed canonical mismatch','CANONICAL-MISMATCH-REGISTER.json'),
('PASS','Live robots inspected','live-robots.txt'),
('PASS','Meta directives compared for all eligible pages','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','X-Robots-Tag inspected on public responses','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','Both XML files parsed','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PASS','90/90 sitemap membership','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PASS','Absent lastmod documented without invented dates','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PASS','Historical aliases and local redirect regression checked','REGRESSION-TEST-RESULTS.json'),
('PASS','Redirect and gone tests in local SEO regression','REGRESSION-TEST-RESULTS.json'),
('PASS','90 public HTTP responses checked','CRAWL-ACCESSIBILITY-REPORT.json'),
('PARTIAL','Public responses checked; genuine bot and WAF logs unavailable','CRAWL-ACCESSIBILITY-REPORT.json'),
('PASS','SSR main content present in public HTML','PUBLIC-CRAWL-EVIDENCE.json'),
('PARTIAL','Technical indexability verified; content quality is not a ranking guarantee','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','No eligible orphan in built link graph','ORPHAN-PAGE-REGISTER.csv'),
('PARTIAL','Five products checked in Google; Bing unavailable','PRODUCT-INDEXATION-MATRIX.csv'),
('PARTIAL','Sector routes checked in Google; Bing unavailable','SECTOR-INDEXATION-MATRIX.csv'),
('PARTIAL','Public documentation and resources inspected in Google','DOCUMENT-RESOURCE-INDEXATION.csv'),
('PASS','Saudi page performance collected separately','GOOGLE-SA-Baseline.csv'),
('PASS','Visibility based on observed impressions, not index verdict','MASTER-URL-INVENTORY.csv'),
('PASS','29 protected keywords and article retained','RANKING-PROTECTION.json'),
('PARTIAL','Historical source fixes now in live commit; no new page-content repair needed','DEPLOYMENT-CHANGE-MANIFEST.json'),
('PASS','Actual validation tool invoked on all 90 URLs','INDEXNOW-VALIDATION-RESULTS.json'),
('PARTIAL','Tool lacks configuration; public key independently verified','INDEXNOW-OWNERSHIP-STATUS.json'),
('PASS','One observed change queued without submission','INDEXNOW-SUBMISSION-QUEUE.csv'),
('PASS','No notification sent','INDEXNOW-SUBMISSION-RESULTS.json'),
('PASS','Manual Google review queue retained','GOOGLE-REINDEX-REQUEST-QUEUE.csv'),
('PASS','Build exit zero','REGRESSION-TEST-RESULTS.json'),
('PASS','Typecheck exit zero','REGRESSION-TEST-RESULTS.json'),
('PASS','SEO tests and verify exit zero','REGRESSION-TEST-RESULTS.json'),
('PASS','Links and resources exit zero','REGRESSION-TEST-RESULTS.json'),
('PASS','90-page performance budget passed','REGRESSION-TEST-RESULTS.json'),
('PASS','Local security smoke passed','REGRESSION-TEST-RESULTS.json'),
('PASS','SHA-256 and inspection totals checked','SPEC-INTEGRITY.json'),
('PARTIAL','Interactive SEO-26 report absent; SEO-27 dashboard replaces it','SEO-27-INTERACTIVE-REPORT.html'),
('PASS','Post-action review schedule prepared','POST-SUBMISSION-REINSPECTION-PLAN.md'),
('PASS','SEO-28 handoff prepared without starting it','SEO-28-EXECUTION-HANDOFF.md')]
assert len(oldchecks)==60
missing=[n for n in ['SEO-26-EXECUTIVE-SUMMARY.md','SEO-26-ACCEPTANCE.json','SEO-27-EXECUTION-HANDOFF.md'] if not (P26/n).exists()]
write('SEO26-RECOVERY-GATE.json',{'status':'PARTIAL','missing_evidence':missing,'historical_regression':'SEO-26/REGRESSION-TEST-RESULTS.json',
    'historical_review':'HISTORICAL-EVIDENCE-REVIEW.json',
    'current_regression':'REGRESSION-TEST-RESULTS.json','checks':[{'id':'S26-'+i,'criterion':t,'status':s,'actual':a,'evidence':e} for (i,t),(s,a,e) in zip(oldspec,oldchecks)],
    'counts':dict(C.Counter(x[0] for x in oldchecks)),'note':'No historical files modified. Original acceptance artifact missing; these are current recovery assessments.'})
write('BASELINE-FREEZE.json',{'captured_at':score['captured_at'],'head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
    'production':read(R/'PRODUCTION-BUILD-FINGERPRINT.json'),'local_build':read(R/'DEPLOYMENT-CHANGE-MANIFEST.json')['local_build'],
    'prior_baseline':'SEO-26/BASELINE-FREEZE.json','inventory':score['discovered'],'eligible':score['eligible']})
write('GSC-INDEXER-CAPABILITY-REPORT.json',{'tool':'gsc-indexer-mcp','authentication':'NOT_CONFIGURED',
    'property_discovery':'gsc_list_sites returned not_configured','inspection':'gsc_check_status returned not_configured',
    'quota':'gsc_quota returned empty local store; no account quota established','reporting':'gsc_performance declared, unavailable with current auth',
    'sitemap_discovery':'gsc_list_sites does not fetch sitemaps; HYPD list_sitemaps used',
    'sitemap_submission':'gsc_submit_sitemaps declared; not invoked','live_url_test':'Not provided by gsc_check_status; inspection reads indexed version',
    'indexing_request':'gsc_request_indexing and gsc_start_indexing_job declared; not invoked or approved',
    'google_indexing_api':'No eligible JobPosting or livestream identified in audited pages; UNSUPPORTED_FOR_STANDARD_PAGES',
    'batch':'gsc_check_status accepts URL array; concurrency optional','fallback':'HYPD read-only Google inspection',
    'policy':'https://developers.google.com/search/apis/indexing-api/v3/quickstart/'})
schemas=read(R/'TOOL-SCHEMAS.json')
groups=[
('gsc-indexer-mcp','mcp__gsc_indexer__','NOT_CONFIGURED','Read list/status/quota attempted; no OAuth client','No submissions or setup invoked'),
('IndexNow','mcp__indexnow__','PARTIAL','validate 90; ownership tool requires INDEXNOW_KEY_FILE','Public file independently verified; submit requires owner approval'),
('Google Search Console HYPD','hypd_ai_for_search_console_gsc_','CONNECTED','Site owner, 90 inspections, sitemaps and performance read','Google quota not reported; recent performance provisional'),
('Bing Webmaster Tools','NO_TOOL','NOT_VERIFIED','Browser redirected to public about page','No authenticated property or inspection API available'),
('ChatSEO','chatseo_list_sites','CONNECTED','brightai.live listed, GSC linked','Site metadata only; no write'),
('OpenSEO','openseo_list_projects','CONNECTED','No brightai.live project returned','No project created; research credits not spent'),
('VibeSEO','seo_keywords_by_vibeseo_list_projects','CONNECTED','brightai.live project returned','Project listing only'),
('Ahrefs','ahrefs_public_domain_rating_free','NOT_VERIFIED','Free endpoint advertised; not invoked','No index inspection; quota and subscription unverified'),
('Semrush','semrush_projects_list','CONNECTED','Project returned; API units left 0','No paid research invoked'),
('Firecrawl','firecrawl_firecrawl_credit_usage','CONNECTED','Current credit balance 1746','No paid crawl invoked'),
('Playwright','mcp__playwright__browser_navigate','CONNECTED','Bing public page opened; local Chrome smoke passed','No authenticated Bing session'),
('Browser MCP','mcp__playwright__','CONNECTED','Playwright used for Bing public UI','Read only'),
('Cloudflare','cloudflare_execute','CONNECTED','Active zone read via GET /zones','No settings or WAF logs changed'),
('Render','render_list_deploys','CONNECTED','Live deploy c8ef8a89 and service read','Read only'),
('Blogger','NO_TOOL','NOT_DISCOVERED','No Blogger tool in available inventory','No changes'),
('Keyword and SERP','seo_keywords_by_vibeseo_','CONNECTED','VibeSEO project listing only','No paid keyword or SERP requests')]
matrix_tools=[]
for name,pattern,auth,result,limit in groups:
    matching=[x['name'] for x in schemas if pattern in x['name']]
    matrix_tools.append({'tool':name,'actual_tools':matching,'authentication':auth,
      'input_schema':'TOOL-SCHEMAS.json: exec tool declarations' if matching else 'UNAVAILABLE',
      'output_schema':'TOOL-SCHEMAS.json: declared result or CallToolResult; unspecified fields remain provider-defined' if matching else 'UNAVAILABLE',
      'properties':'See DISCOVERY-TOOL-RESULTS.json and ADDITIONAL-DISCOVERY-RESULTS.json',
      'read_capabilities':result,'write_capabilities':'Some providers expose write tools; not authorized here' if matching else 'UNKNOWN',
      'quota':'UNKNOWN unless reported in discovery results','cost':'No purchase or paid operation authorized',
      'restrictions':limit,'actual_result':result,'evidence':'DISCOVERY-TOOL-RESULTS.json; ADDITIONAL-DISCOVERY-RESULTS.json'})
write('MCP-CAPABILITY-MATRIX.json',matrix_tools)
write('PERFORMANCE-BEFORE-AFTER.json',{'scope':'Local budget, no page code changed in SEO-27',
 'before':'SEO-26/REGRESSION-TEST-RESULTS.json: historical budget PASS',
 'after':'evidence/regression/07.log: 90 pages, 0 failures',
 'limitation':'No controlled timing comparison or field CWV measured; budget pass is not a performance improvement claim.'})
write('MUTATION-AUDIT.json',{'local_code':['src/server/seo/indexnow-discovery.mjs','scripts/seo-indexnow-plan.mjs','scripts/lib/indexnow-journal.mjs','tests/indexnow-discovery.test.mjs'],
 'local_evidence':'Audit/SEO-MASTER/SEO-27/','external_writes':0,'commits':0,'pushes':0,'deployments':0,'indexnow_submissions':0,
 'google_requests':0,'notes':'Only read-only connector and public HTTP calls. Existing production deployment was observed.'})
write('GOOGLE-REINDEX-REQUEST-STATUS.json',{'status':'NOT_RUN','count':0,'queue':'GOOGLE-REINDEX-REQUEST-QUEUE.csv',
 'policy':'Owner reviews changed production pages and current exclusion reasons in official Search Console. No Google Indexing API for ordinary pages.',
 'documentation':'https://developers.google.com/search/apis/indexing-api/v3/quickstart/'})
write('LOCAL-BLOCKERS-REGISTER.json',{'resolved':['IndexNow deployment-aware dry-run planning, private URL exclusion, deduplication and retry tests'],
 'observations':['Contact page differs due to Cloudflare email link rewriting; no security settings changed'],
 'unknown_dispositions':score['dispositions'].get('UNKNOWN',0)})
write('EXTERNAL-BLOCKERS-REGISTER.json',{'blockers':[
 {'area':'Bing','status':'BLOCKED','action':'Verify property in Bing Webmaster Tools and export URL inspection and search performance'},
 {'area':'IndexNow tool','status':'BLOCKED','action':'Configure INDEXNOW_KEY_FILE for the tool; public file independently matched'},
 {'area':'IndexNow approval','status':'AWAITING_OWNER_APPROVAL','action':'Confirm prior submission history and approve exact queue digest separately'},
 {'area':'gsc-indexer-mcp','status':'NOT_CONFIGURED','action':'Configure OAuth locally if this specific connector is desired; HYPD inspection succeeded'},
 {'area':'Crawl identity','status':'NOT_VERIFIED','action':'Provide read-only Cloudflare and Render logs for SEO-28'}]})
md('INDEXNOW-AUTOMATION-DESIGN.md','''
# تصميم الإشعارات
تقرأ أداة `scripts/seo-indexnow-plan.mjs` حزمة أدلة نشر وتنتج خطة جافة. تُحسب بصمة دلالية من العنوان والوصف والمرجعية ومحتوى main. تقارن النسخة السابقة والحالية وتتحقق من استجابة الإنتاج ومرجعيته وبصمته ونطاق الملكية.

تُستبعد المسارات الخاصة والروابط الأجنبية والمعلمات. الحذف والتحويل الدائم يحتاجان إثبات أن الرابط كان عامًا وإثبات الاستجابة الفعلية. يتطلب الإرسال سجلًا موثقًا لمنع التكرار وموافقة مرتبطة ببصمة القائمة. الإرسال معطل افتراضيًا، ولا تحتوي أداة CLI على ناقل شبكي. يستطيع مستهلك مصرح به حقن ناقل بعد الموافقة وحفظ إيصالات المفاتيح.

تُحد الدفعات إلى 10000 رابط كحد أعلى مع فاصل لا يقل عن ثانية. توقف الاستجابة الفاشلة الدفعات التالية. تأخيرات 429 و5xx المؤقتة تصاعدية مع احترام Retry-After وبحد أربع إعادات. يتيح `scripts/lib/indexnow-journal.mjs` سجلًا محليًا دائمًا عبر appendJournal وreadJournal. يمرر المستهلك دالة record تحفظ الحدث قبل النقل وبعده. يمنع الطلب المعلق تكراره حتى مراجعته.

التشغيل المحلي
`node scripts/seo-indexnow-plan.mjs Audit/SEO-MASTER/SEO-27/INDEXNOW-DEPLOYMENT-EVIDENCE.json /tmp/indexnow-plan.json`

خطة الإرسال الحالية تنتظر مراجعة سجل الإرسال وموافقة المالك. قبول الإشعار لا يثبت الفهرسة.
''')
md('OWNER-ACTION-REQUEST.md','''
# قرارات المالك
1. الدخول إلى Bing Webmaster Tools والتحقق من خاصية HTTPS، ثم تصدير حالة URL Inspection وتقارير الخرائط والزحف والأداء السعودي.
2. مراجعة سجل إشعارات IndexNow السابق. القائمة المحددة في INDEXNOW-SUBMISSION-QUEUE.csv تضم رابط PDPL واحدًا تغير بين الزحفين. لم يرسل أي إشعار. بصمة القائمة في INDEXNOW-APPROVAL-REGISTER.json. تُطلب موافقة مستقلة بعد تأكيد سجل التكرار.
3. مراجعة 19 نتيجة Google في GOOGLE-REINDEX-REQUEST-QUEUE.csv، والبدء بحالات robots بعد التحقق من أن آخر زحف سبق السياسة الحالية. تُستخدم واجهة Search Console الرسمية عند استحقاق الطلب، بعد موافقة مستقلة.
4. منح وصول قراءة لسجلات Cloudflare وRender للتحقق من هوية الزواحف في SEO-28. تهيئة gsc-indexer OAuth وINDEXNOW_KEY_FILE اختيارية لتحسين وصول الأدوات المحلية.
''')
md('POST-SUBMISSION-REINSPECTION-PLAN.md','''
# إعادة الفحص
تبدأ المواعيد بعد نشر أو إشعار معتمد فعليًا. لا يوجد إرسال معتمد في هذه المرحلة.

| الموعد | العمل |
|---|---|
| Day 1 | تثبيت هوية النشر والاستجابة والمرجعية وتسجيل وقت الإشعار إن وجد |
| Day 3 | مراجعة آخر زحف وحالات الحجب دون إعادة إرسال تلقائية |
| Day 7 | مقارنة فحص Google وBing وتحديد أسباب الاستبعاد |
| Day 14 | مراجعة الصفحات التجارية والخرائط والروابط السياقية |
| Day 28 | تحديث أداء السعودية ومقارنة فترات متماثلة |
| Day 60 | مراجعة الاستبعادات المستمرة وسجلات الزحف الموثقة |
| Day 90 | تقييم الفهرسة المؤكدة وتغطية الفحص والظهور لكل محرك |

تُحفظ النتائج لكل URL مع وقت الفحص والمرجعية وآخر زحف. تُراعى الحصص وتغير المحتوى. لا يوجد موعد مضمون للفهرسة.
''')
md('SEO-28-EXECUTION-HANDOFF.md','''
# SEO-28 — Crawl Logs & Indexation Reliability
الحالة جاهز للتحضير فقط. لم تبدأ المرحلة.

ابدأ من MASTER-URL-INVENTORY.csv وDUAL-ENGINE-INDEXATION-MATRIX.csv وCRAWL-ACCESSIBILITY-REPORT.json. تقدم أعمدة آخر زحف نتائج Google، وتظل بيانات Bing مجهولة. يقيد PUBLIC-CRAWL-EVIDENCE.json حالة HTTP والاختلافات المرصودة. لا توجد إشعارات IndexNow أو طلبات Google مسجلة في هذه المرحلة.

المطلوب من المالك وصول قراءة محدود لسجلات Render وCloudflare والفترة الزمنية وسياسة الاحتفاظ المعتمدة. تحقق من عنوان IP عبر قوائم Google وBing الرسمية أو reverse DNS ثم forward DNS مطابق وفق توثيق كل محرك. لا تعتمد على User-Agent وحده. افصل طلبات الحافة والمنشأ، وسجل 403 و429 و5xx والتحديات دون بيانات مستخدمين.

النشر المحلي للشفرة الجديدة ينتظر تفويضًا مستقلًا. تحقق من الإنتاج بعد النشر المصرح به، ثم قارن الفهرسة وإشعارات معتمدة إن وجدت. استعمل جدول إعادة الفحص المرفق.
''')
roadmap=['SEO-'+str(i).zfill(2) for i in range(1,24)]+['SEO-26','SEO-27','SEO-28','SEO-29','SEO-30','SEO-31','SEO-32','SEO-33','SEO-34','SEO-24','SEO-25','SEO-35']
write('SEO-MASTER-V3-STATUS.json',{'roadmap':roadmap,'current':'SEO-27','status':'PARTIAL','prior':'Historical stages require their own evidence',
 'next':'SEO-28 NOT_STARTED','external_indexation':'PARTIAL_GOOGLE_BING_BLOCKED'})
# Evidence-based acceptance assessment, in specification order.
checks=[
('PASS','Original attachment preserved byte-for-byte','EXECUTION-SPEC.md'),
('PASS','80 unique IDs extracted','ACCEPTANCE-SPEC.json'),
('PASS','Both specification hashes verified','SPEC-INTEGRITY.json'),
('PASS','V3 sequence recorded','SEO-MASTER-V3-STATUS.json'),
('PASS','SEO-26 evidence reviewed across 60 checks','SEO26-RECOVERY-GATE.json'),
('PARTIAL','Missing local SEO-26 closure artifacts reconstructed as recovery evidence','SEO26-RECOVERY-GATE.json'),
('PASS','Prior external limitations retained','EXTERNAL-BLOCKERS-REGISTER.json'),
('PASS','Actual available tool declarations and read results recorded','MCP-CAPABILITY-MATRIX.json'),
('PASS','Indexer functions inspected and read probes attempted','GSC-INDEXER-CAPABILITY-REPORT.json'),
('PASS','Standard pages excluded from Google Indexing API','GSC-INDEXER-CAPABILITY-REPORT.json'),
('PASS','HYPD returned sc-domain property with siteOwner','GOOGLE-PROPERTY-REGISTER.json'),
('BLOCKED','Bing public page available; authenticated property unverified','BING-PROPERTY-REGISTER.json'),
('PARTIAL','Indexer quota unavailable; provider quota not exposed','MCP-CAPABILITY-MATRIX.json'),
('PASS','Source files and dynamic templates enumerated','SOURCE-ROUTE-REGISTER.json'),
('PASS','Built HTML and registry reconciled with sitemap','MASTER-URL-INVENTORY.csv'),
('PASS','90 public pages crawled over HTTPS','PUBLIC-CRAWL-EVIDENCE.json'),
('PASS','Index and child sitemap parsed','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PARTIAL','Historical redirect inventory merged; not every historical alias recrawled','MASTER-URL-INVENTORY.csv'),
('PASS','All discovered URLs classified','URL-ELIGIBILITY-REGISTER.csv'),
('PASS','90 eligible canonical pages','MASTER-URL-INVENTORY.csv'),
('PASS','Private paths excluded and security smoke passed','REGRESSION-TEST-RESULTS.json'),
('PARTIAL','90 compared; contact has edge-transformed links and content fingerprint','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','90 Google inspections returned','GOOGLE-URL-INSPECTION-RAW.json'),
('BLOCKED','No authenticated Bing property or inspection access','BING-PROPERTY-REGISTER.json'),
('PASS','Raw Google inspection results retained','GOOGLE-URL-INSPECTION-RAW.json'),
('BLOCKED','No Bing inspection results available','BING-URL-INSPECTION-RAW.json'),
('PASS','Google inspection coverage 90/90','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PASS','Bing inspection coverage 0/90 recorded as unavailable','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PASS','71/90 confirmed indexed by Google','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PARTIAL','Bing confirmed count is an evidence lower bound only','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PARTIAL','No dual confirmations without Bing evidence','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PASS','Unknown separate from reported exclusions','GOOGLE-INDEXATION-MASTER.csv'),
('BLOCKED','Engine differences cannot be established without Bing','DUAL-ENGINE-INDEXATION-MATRIX.csv'),
('PARTIAL','Google reported reasons recorded; Bing causes unknown','ROOT-CAUSE-ANALYSIS.csv'),
('NOT_APPLICABLE','No confirmed current Google canonical mismatch','CANONICAL-MISMATCH-REGISTER.json'),
('PASS','90/90 live sitemap coverage','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PASS','No fabricated lastmod dates added','SITEMAP-SYNCHRONIZATION-REPORT.json'),
('PASS','Live robots and public path rules reviewed','CRAWL-ACCESSIBILITY-REPORT.json'),
('PASS','Meta robots compared across eligible pages','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','X-Robots-Tag recorded for live responses','PRODUCTION-LOCAL-PARITY.csv'),
('PASS','Public HTTP status recorded for 90 pages','CRAWL-ACCESSIBILITY-REPORT.json'),
('PARTIAL','No challenges observed in audit crawl; verified crawler logs unavailable','CRAWL-ACCESSIBILITY-REPORT.json'),
('PASS','SSR content fingerprints collected','PUBLIC-CRAWL-EVIDENCE.json'),
('PASS','Existing ownership file and readiness script reviewed','INDEXNOW-ARCHITECTURE-AUDIT.json'),
('PASS','Actual indexnow_validate invoked for 90 URLs','INDEXNOW-VALIDATION-RESULTS.json'),
('PARTIAL','Ownership tool blocked by missing local configuration; public file verified independently','INDEXNOW-OWNERSHIP-STATUS.json'),
('PASS','Public root key scope covers candidate','INDEXNOW-OWNERSHIP-STATUS.json'),
('PASS','One changed public URL in dry-run queue','INDEXNOW-SUBMISSION-QUEUE.csv'),
('PASS','Candidate compared against prior public crawl and current deployment','DEPLOYMENT-CHANGE-MANIFEST.json'),
('PASS','Unpublished URLs blocked in tests','REGRESSION-TEST-RESULTS.json'),
('PASS','Private URL exclusions tested','REGRESSION-TEST-RESULTS.json'),
('PASS','Deduplication tested; unverified history blocks submission','INDEXNOW-DRY-RUN-RESULTS.json'),
('PASS','Approval digest gate tested; submission disabled','REGRESSION-TEST-RESULTS.json'),
('NOT_RUN','No independent owner approval received','INDEXNOW-APPROVAL-REGISTER.json'),
('NOT_RUN','No external submission response exists','INDEXNOW-SUBMISSION-RESULTS.json'),
('PASS','Notification and indexation states kept separate','DUAL-ENGINE-INDEXATION-SCORECARD.json'),
('PASS','19 Google results queued for manual review','GOOGLE-REINDEX-REQUEST-QUEUE.csv'),
('PASS','No unsupported Google Indexing API submission','GSC-INDEXER-CAPABILITY-REPORT.json'),
('PASS','Semantic fingerprint manifest generated','CONTENT-FINGERPRINT-MANIFEST.json'),
('PASS','New, updated and removed URL detection tested','REGRESSION-TEST-RESULTS.json'),
('PASS','Receipt deduplication and idempotency tested','REGRESSION-TEST-RESULTS.json'),
('PASS','Dry-run does not call transport','REGRESSION-TEST-RESULTS.json'),
('PASS','Bounded retry and rate limit tested','REGRESSION-TEST-RESULTS.json'),
('PASS','Live canonical, status and content hash required','INDEXNOW-DRY-RUN-RESULTS.json'),
('PARTIAL','Five product pages checked in Google; Bing unknown','PRODUCT-INDEXATION-MATRIX.csv'),
('PARTIAL','Sector pages checked in Google; Bing unknown','SECTOR-INDEXATION-MATRIX.csv'),
('PARTIAL','Documentation and resources checked in Google; Bing unknown','DOCUMENT-RESOURCE-INDEXATION.csv'),
('PASS','No eligible orphan in local link graph','ORPHAN-PAGE-REGISTER.csv'),
('PASS','29 protected keywords retained; protected article unchanged','RANKING-PROTECTION.json'),
('PASS','Saudi performance separately retrieved for six windows','GOOGLE-SA-Baseline.csv'),
('BLOCKED','Bing Saudi performance requires authenticated access','BING-SA-Baseline.csv'),
('PASS','Local IndexNow planning and safety checks implemented','INDEXNOW-AUTOMATION-DESIGN.md'),
('PASS','Build and typecheck exit zero','REGRESSION-TEST-RESULTS.json'),
('PASS','SEO, link and resource regressions exit zero','REGRESSION-TEST-RESULTS.json'),
('PASS','IndexNow readiness and planning tests pass','REGRESSION-TEST-RESULTS.json'),
('PASS','Local performance budget, security and accessibility smoke pass','REGRESSION-TEST-RESULTS.json'),
('PASS','Standalone interactive Arabic dashboard generated and browser tested','SEO-27-INTERACTIVE-REPORT.html'),
('PASS','Evidence hashes, counts and mutation record generated','EVIDENCE-INDEX.json'),
('PASS','Day 1–90 reinspection schedule prepared','POST-SUBMISSION-REINSPECTION-PLAN.md'),
('PASS','SEO-28 handoff prepared without starting next stage','SEO-28-EXECUTION-HANDOFF.md')]
assert len(checks)==80
accept=[]
for item,(status,actual,evidence) in zip(spec,checks):
    accept.append({'id':item['id'],'expected':item['criterion'],'actual':actual,'status':status,'evidence':evidence,
        'limitations':actual if status!='PASS' else 'Scope limited to recorded evidence',
        'next_action':'Resolve stated limitation with owner where required' if status not in ('PASS','NOT_APPLICABLE') else 'Monitor on change'})
counts=dict(C.Counter(x['status'] for x in accept))
write('SEO-27-ACCEPTANCE.json',{'status':'PARTIAL','counts':counts,'criteria':accept})
gates={
'SPEC_INTEGRITY_GATE':'PASS','SEO26_RECOVERY_GATE':'PARTIAL','MCP_CAPABILITY_GATE':'PASS',
'GSC_INDEXER_POLICY_GATE':'PASS','GOOGLE_PROPERTY_GATE':'PASS','BING_PROPERTY_GATE':'BLOCKED',
'URL_INVENTORY_GATE':'PASS','PUBLIC_ELIGIBILITY_GATE':'PASS','PRODUCTION_PARITY_GATE':'PARTIAL',
'GOOGLE_INSPECTION_GATE':'PASS','BING_INSPECTION_GATE':'BLOCKED','DUAL_ENGINE_EVIDENCE_GATE':'PARTIAL',
'ROOT_CAUSE_GATE':'PARTIAL','SITEMAP_GATE':'PASS','CANONICAL_GATE':'PASS','CRAWL_ACCESS_GATE':'PARTIAL',
'INDEXNOW_VALIDATION_GATE':'PASS','INDEXNOW_OWNERSHIP_GATE':'PARTIAL','INDEXNOW_QUEUE_GATE':'PASS',
'INDEXNOW_APPROVAL_GATE':'BLOCKED','INDEXNOW_AUTOMATION_GATE':'PASS','GOOGLE_REINDEX_POLICY_GATE':'PASS',
'PRODUCT_INDEXATION_GATE':'PARTIAL','INTERNAL_DISCOVERY_GATE':'PASS','RANKING_PROTECTION_GATE':'PASS',
'PRIVACY_GATE':'PASS','SECURITY_GATE':'PASS','PERFORMANCE_GATE':'PASS','REGRESSION_GATE':'PASS',
'EVIDENCE_GATE':'PASS','LOCAL_EXECUTION_GATE':'PASS','EXTERNAL_INDEXATION_STATUS':'PARTIAL','SEO28_READINESS_GATE':'PASS'}
write('QUALITY-GATES.json',gates)
summary=f"""# SEO-27 — ملخص تنفيذي

الحالة PARTIAL. اكتمل التنفيذ المحلي والتحقق، وتبقى فهرسة Bing وموافقة الإرسال غير مثبتتين.

- اكتُشف {score['discovered']} رابطًا، منها {score['eligible']} صفحة عامة مؤهلة.
- Google فحص {score['google_inspected']}/90، وأكد فهرسة 71 صفحة (78.89% من المؤهلة). 15 مجهولة، واثنتان محجوبتان بحسب آخر زحف، واثنتان مكتشفتان دون فهرسة.
- Bing فحص 0/90 بسبب غياب وصول موثق. لا توجد فهرسة مشتركة مؤكدة بالأدلة المتاحة.
- الزحف العام أعاد 200 لجميع الصفحات. ظهر اختلاف واحد في التواصل مع روابط البريد التي أعادت Cloudflare كتابتها.
- تحقق indexnow_validate من 90 رابطًا. ملف الملكية العام مطابق، وأداة الملكية غير مهيأة. مرشح واحد تغير فعليًا، ولم يرسل أي إشعار.
- نجحت جميع فحوص البناء وSEO والروابط والموارد والأداء والأمان والوصول واختبارات IndexNow المحلية.
- القبول {counts}. التفاصيل في SEO-27-ACCEPTANCE.json.
- قرار المالك مطلوب للوصول إلى Bing والتحقق من سجل الإرسال واعتماد القائمة المحددة. SEO-28 لم يبدأ.
"""
md('SEO-27-EXECUTIVE-SUMMARY.md',summary)
md('SEO-27-MASTER-REPORT.md',summary+"""
## الأدلة
تحتوي MASTER-URL-INVENTORY.csv على الجرد الكامل، وتحتوي DUAL-ENGINE-INDEXATION-MATRIX.csv على الصفحات المؤهلة. تعرض تقارير Google الخام حالة الفهرس وآخر زحف. لا تعني نتيجة HTTP أو قبول IndexNow فهرسة الصفحة.

## تحليل الاستبعاد
حالتا robots تعكسان ما أبلغ عنه Google وقت آخر زحف. تسمح السياسة الحالية بمسارات الدليل العامة، لذا يلزم إعادة فحصها بعد زحف جديد. حالتا الاكتشاف دون فهرسة تحتاجان مراجعة سجلات الزحف وجودة الصفحة. لا تتوفر أسباب Bing.

## حدود التنفيذ
الصفحة الوحيدة التي تغير محتواها بين زحفي SEO-26 وSEO-27 هي صفحة PDPL. أثبت Render وhealthz هوية النشر الحالية. لا يوجد SHA لكل استجابة HTML. تطابق المحتوى لا يثبت هوية كل طلب منفرد. لم نغيّر إعدادات الخدمات أو ننشر أو نرسل إشعارات.

## السياسات
- [Google Indexing API](https://developers.google.com/search/apis/indexing-api/v3/quickstart/) مخصص لصفحات JobPosting والبث المباشر المؤهلة.
- [Google URL Inspection](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) يعرض حالة النسخة المفهرسة.
- [Bing URL Inspection](https://www.bing.com/webmasters/help/url-inspection-55a30305) يتطلب خاصية موثقة.
- [IndexNow](https://www.indexnow.org/documentation) إشعار تغيير، وقبول الإشعار لا يضمن الفهرسة.

## الفحص التالي
راجع OWNER-ACTION-REQUEST.md وPOST-SUBMISSION-REINSPECTION-PLAN.md. تبقى حالة SEO-28 غير مبدوءة.
""")
md('CHANGED-FILES.md','''
# التغييرات المحلية
- `src/server/seo/indexnow-discovery.mjs` يحسب التغييرات ويقيد الإرسال بالموافقة وإثبات النشر والملكية والسجل.
- `scripts/seo-indexnow-plan.mjs` يشغل التخطيط الجاف من حزمة أدلة.
- `scripts/lib/indexnow-journal.mjs` يحفظ سجل المحاولات ويستعيد حالة التكرار.
- `tests/indexnow-discovery.test.mjs` يغطي الخصوصية والتكرار والتأخير والموافقة.
- `Audit/SEO-MASTER/SEO-27/` المواصفات والأدلة والتقارير وأدوات إعادة الإنتاج.
لم تتغير صفحات الموقع أو إعدادات الخدمات في هذه المرحلة.
''')
# Render a self-contained dashboard using textContent for untrusted values.
data=json.dumps({'pages':matrix,'criteria':accept,'roadmap':roadmap,'score':score},ensure_ascii=False).replace('<','\\u003c')
template="""<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SEO-27 | BRIGHT AI</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f6f9;color:#142638;font:16px/1.65 system-ui,sans-serif}main{max-width:1500px;margin:auto;padding:clamp(14px,3vw,44px)}header{background:#102f42;color:white;padding:24px;border-radius:16px}h1,h2{line-height:1.35}h1{margin:0}section{margin:24px 0;background:white;border:1px solid #d9e2e9;border-radius:14px;padding:20px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px;margin:18px 0}.card{background:white;border:1px solid #d9e2e9;padding:14px;border-radius:12px}.card b{display:block;font-size:1.7rem;color:#14645d}.controls{display:flex;gap:8px;flex-wrap:wrap}input,select,button{font:inherit;padding:8px;border:1px solid #b8c9d5;border-radius:8px;background:white;color:#142638}input{flex:1;min-width:160px}.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px;margin-top:12px}td,th{text-align:start;padding:9px;border-bottom:1px solid #dce4ea;vertical-align:top}th button{border:0;background:#edf3f6;white-space:nowrap;font-weight:bold}td.url{direction:ltr;text-align:left;overflow-wrap:anywhere;min-width:240px}a{color:#075c83}small{color:#44596b}.tag{display:inline-block;background:#e6f3ed;padding:2px 8px;border-radius:8px}.road{display:flex;gap:8px;flex-wrap:wrap}.road span{padding:4px 10px;border:1px solid #c6d6df;border-radius:8px}summary{cursor:pointer;font-weight:bold}#causes,#segments{overflow-wrap:anywhere} @media(max-width:600px){section{padding:12px}header{padding:16px}}
</style><main><header><h1>SEO-27 — فهرسة Google وBing</h1><p>BRIGHT AI · حالة المرحلة PARTIAL · أدلة محلية وقراءات خارجية</p></header>
<div class="cards" id="cards"></div>
<section><h2>حدود القياس</h2><p>تغطية Google 90/90. لم يتوفر وصول موثق إلى Bing. الأصفار في الفهرسة المشتركة تعني غياب التأكيد، ولا تثبت عدم الفهرسة. إشعار IndexNow لا يثبت الفهرسة.</p>
<p>مرشح IndexNow واحد بانتظار مراجعة سجل الإرسال وموافقة المالك. طلبات Google الفعلية صفر.</p>
<p>التنفيذ المحلي لتخطيط الإشعارات وسجل المحاولات ينتظر نشرًا مصرحًا به. صفحة PDPL المرصودة منشورة بالفعل. لم يبدأ تشغيل الإرسال الآلي.</p>
<p><a href="INDEXNOW-SUBMISSION-QUEUE.csv">قائمة الإرسال</a> · <a href="GOOGLE-REINDEX-REQUEST-QUEUE.csv">مراجعة Google</a> · <a href="CRAWL-ACCESSIBILITY-REPORT.json">إمكانية الزحف</a> · <a href="GOOGLE-SA-Baseline.csv">أداء السعودية</a></p></section>
<section><h2>جميع الصفحات المؤهلة</h2><div class="controls"><input id="search" placeholder="ابحث عن رابط أو سبب" aria-label="بحث"><select id="type" aria-label="نوع الصفحة"></select><select id="google" aria-label="حالة Google"></select><select id="bing" aria-label="حالة Bing"></select><select id="priority" aria-label="الأولوية"></select></div><small id="count"></small><div class="scroll"><table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table></div></section>
<section><h2>المنتجات والقطاعات</h2><p id="segments"></p><p><a href="PRODUCT-INDEXATION-MATRIX.csv">المنتجات الخمسة</a> · <a href="SECTOR-INDEXATION-MATRIX.csv">القطاعات</a> · <a href="DOCUMENT-RESOURCE-INDEXATION.csv">الوثائق والموارد</a></p></section>
<section><h2>أسباب الاستبعاد والظهور السعودي</h2><p id="causes"></p><p id="visibility"></p><p>ملكية IndexNow العامة مطابقة لنطاق الجذر. سجل الإرسال يحتاج مراجعة المالك. اختلاف صفحة التواصل مرتبط بإعادة كتابة روابط البريد عند الحافة.</p></section>
<section><h2>معايير القبول</h2><details><summary>عرض المعايير الثمانين</summary><div class="scroll"><table><thead><tr><th>المعيار</th><th>الحالة</th><th>الدليل</th></tr></thead><tbody id="criteria"></tbody></table></div></details></section>
<section><h2>الأدلة والقرارات</h2><p><a href="SEO-27-ACCEPTANCE.json">القبول</a> · <a href="DUAL-ENGINE-INDEXATION-SCORECARD.json">المؤشرات</a> · <a href="SEO26-RECOVERY-GATE.json">مراجعة SEO-26</a> · <a href="OWNER-ACTION-REQUEST.md">قرارات المالك</a> · <a href="SEO-28-EXECUTION-HANDOFF.md">تسليم SEO-28</a></p></section>
<section><h2>SEO MASTER V3</h2><div class="road" id="road"></div></section>
<script id="data" type="application/json">__DATA__</script><script>
const d=JSON.parse(document.getElementById('data').textContent), $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text??'';return n};
for(const [label,value] of [['الروابط المكتشفة',d.score.discovered],['الصفحات المؤهلة',d.score.eligible],['Google مؤكدة',d.score.google_confirmed_indexed+' / '+d.score.eligible+' · '+(100*d.score.google_confirmed_rate).toFixed(2)+'%'],['تغطية فحص Google',(100*d.score.google_coverage).toFixed(0)+'%'],['Bing فحص','0 / 90 · 0%'],['مشتركة مؤكدة','0 / 90 · 0%'],['Google مجهولة',d.score.google_states.UNKNOWN],['Bing مجهولة',d.score.bing_unknown],['مرشحو IndexNow',d.score.notification_candidates]]){let c=el('div');c.className='card';c.append(el('b',value),el('span',label));$('cards').append(c)}
const columns=[['url','الرابط'],['eligibility','الأهلية'],['page_type','النوع'],['google','Google'],['bing','Bing'],['indexnow','IndexNow'],['root_cause','السبب'],['local_fix','الإصلاح المحلي'],['priority','الأولوية'],['deployment','النشر'],['recovery_action','الإجراء'],['reinspection','إعادة الفحص'],['evidence','الدليل']];
const groups=field=>Object.entries(d.pages.reduce((a,r)=>(a[r[field]]=(a[r[field]]??0)+1,a),{})).map(([k,v])=>k+': '+v).join(' · ');
$('segments').textContent=['PRODUCT','SECTOR'].map(k=>k+': '+d.pages.filter(r=>r.page_type===k).map(r=>r.google+' / '+r.bing).join('، ')).join(' | ');
$('causes').textContent=groups('root_cause');
$('visibility').textContent='صفحات مؤهلة بظهور سعودي خلال 90 يومًا: '+d.score.sa_visible_eligible+' / '+d.score.eligible+'. لا يعني غياب الظهور غياب الفهرسة.';
for(const key of ['type','google','bing','priority']){let field=key==='type'?'page_type':key;$(key).append(new Option('الكل — '+key,''));for(const v of [...new Set(d.pages.map(r=>r[field]))].sort())$(key).append(new Option(v,v))}
let sort='url',dir=1;
for(const [k,label] of columns){const th=el('th'),b=el('button',label);b.onclick=()=>{dir=sort===k?-dir:1;sort=k;render()};th.append(b);$('head').append(th)}
function render(){const term=$('search').value.toLowerCase();const rows=d.pages.filter(r=>Object.values(r).join(' ').toLowerCase().includes(term)&&[['type','page_type'],['google','google'],['bing','bing'],['priority','priority']].every(([id,k])=>!$(id).value||r[k]===$(id).value)).sort((a,b)=>String(a[sort]).localeCompare(String(b[sort]))*dir);$('body').replaceChildren();for(const r of rows){const tr=el('tr');for(const [k] of columns){const td=el('td');if(k==='url'){td.className='url';const a=el('a',r.url);a.href=r.url;td.append(a)}else td.textContent=r[k];tr.append(td)}$('body').append(tr)}$('count').textContent=rows.length+' / '+d.pages.length+' صفحة'}
for(const id of ['search','type','google','bing','priority'])$(id).addEventListener('input',render);
for(const c of d.criteria){const tr=el('tr');for(const v of [c.id+' '+c.expected,c.status,c.evidence])tr.append(el('td',v));$('criteria').append(tr)}
for(const r of d.roadmap)$('road').append(el('span',r));render();
</script></main></html>"""
(R/'SEO-27-INTERACTIVE-REPORT.html').write_text(template.replace('__DATA__',data))
dashboard_test=read(R/'DASHBOARD-TEST-RESULTS.json')
assert dashboard_test['status']=='PASS' and dashboard_test['dashboardSha256']==sha(R/'SEO-27-INTERACTIVE-REPORT.html'), 'Run dashboard-test.mjs on the generated dashboard'
# Index is generated last and excludes itself to avoid a circular digest.
files=[p for p in R.rglob('*') if p.is_file() and p.name!='EVIDENCE-INDEX.json' and '__pycache__' not in p.parts]
code=[pathlib.Path(p) for p in ['src/server/seo/indexnow-discovery.mjs','scripts/seo-indexnow-plan.mjs','scripts/lib/indexnow-journal.mjs','tests/indexnow-discovery.test.mjs']]
write('EVIDENCE-INDEX.json',{'algorithm':'SHA-256','files':[{'path':str(p.relative_to(R)),'sha256':sha(p)} for p in sorted(files)],
 'code':[{'path':str(p),'sha256':sha(p)} for p in code],'exclusions':['EVIDENCE-INDEX.json','__pycache__']})
print('Acceptance',counts,'evidence files',len(files))
