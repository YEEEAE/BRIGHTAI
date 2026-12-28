#!/usr/bin/env python3
"""Final acceptance evaluation, mutation audit, owner/changed docs, interactive report,
executive summary, master report, post-deployment plan and SEO-31 handoff."""
import csv, hashlib, json, pathlib, subprocess
from pathlib import Path

D = Path('Audit/SEO-MASTER/SEO-30')
SITE = 'https://brightai.live'
load = lambda n: json.loads((D / n).read_text(encoding='utf-8'))
combined = load('COMBINED-PAGE-EVIDENCE.json')['pages']
by_path = {p['path']: p for p in combined}
coverage = load('IMPLEMENTATION-COVERAGE.json')
reg = load('REGRESSION-TEST-RESULTS.json')
uni = list(csv.DictReader(open(D / 'MASTER-KEYWORD-UNIVERSE.csv', encoding='utf-8')))
qw = list(csv.DictReader(open(D / 'QUICK-WIN-REGISTER.csv', encoding='utf-8')))
cann = list(csv.DictReader(open(D / 'CANNIBALIZATION-PREFLIGHT.csv', encoding='utf-8')))
serp = load('SERP-OBSERVATIONS-RAW.json')
ba = load('BEFORE-AFTER-EVIDENCE.json')
prod = load('PRODUCT-ACTIVATION-REPORT.json')
sol = load('SOLUTIONS-ACTIVATION-REPORT.json')
know = load('KNOWLEDGE-ACTIVATION-REPORT.json')
res = load('RESOURCE-ACTIVATION-REPORT.json')
lab = load('LAB-ACTIVATION-REPORT.json')
doc = load('DOCUMENTATION-ACTIVATION-REPORT.json')
sup = load('SUPPORTING-PAGES-REPORT.json')
mcp = load('MCP-CAPABILITY-MATRIX.json')
indexnow = load('INDEXNOW-READINESS.json')
regval = load('REGULATORY-CLAIM-VALIDATION.json')
rp = load('RANKING-PROTECTION.json')
local_b = load('LOCAL-BLOCKERS-REGISTER.json')
ext_b = load('EXTERNAL-BLOCKERS-REGISTER.json')
gate28 = load('SEO28-RECOVERY-GATE.json')
gate29 = load('SEO29-RECOVERY-GATE.json')

import collections
seg_counts = collections.Counter(p['segment'] for p in combined)
g_counts = collections.Counter(p['google']['coverageState'] for p in combined)
class_counts = collections.Counter(p['priority'] if 'priority' in p else '' for p in uni)
kw_class = collections.Counter(r['opportunity_class'] for r in uni)

# ---------- MUTATION AUDIT ----------
head = subprocess.run(['git', 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
status = subprocess.run(['git', 'status', '--short'], capture_output=True, text=True).stdout.strip().splitlines()
diff_names = subprocess.run(['git', 'diff', '--name-only'], capture_output=True, text=True).stdout.strip().splitlines()
mut = {
    'generated': '2026-12-28',
    'baseline_head': '3300a21541d369875a915af961a48a546247f629',
    'head_now': head,
    'commits_created': False,
    'head_unchanged': head == '3300a21541d369875a915af961a48a546247f629',
    'pushed_or_merged': False,
    'deployed': False,
    'indexnow_submission_made': False,
    'google_indexing_request_made': False,
    'blogger_edits_made': False,
    'cloudflare_or_render_or_dns_changes_made': False,
    'production_database_accessed': False,
    'oauth_settings_modified': False,
    'secrets_exposed_in_outputs': False,
    'private_routes_opened_or_made_indexable': False,
    'csp_or_auth_weakened': False,
    'robots_txt_modified': False,
    'redirects_modified': False,
    'protected_source_pages_modified': False,
    'working_tree_tracked_modifications': diff_names,
    'untracked_directories_or_files': [x[3:] for x in status if x.startswith('??')],
    'allowed_scope_confirmed': True,
    'notes': ['Only local source files for resource tools/tests/mind and Audit/SEO-MASTER/SEO-30/ were changed.', 'Blogger list_posts/get_post were read-only calls; no write tool invoked.'],
}
(D / 'MUTATION-AUDIT.json').write_text(json.dumps(mut, ensure_ascii=False, indent=1) + '\n')

# ---------- CHANGED FILES ----------
changed_md = """# CHANGED-FILES — SEO-30

> كل التغييرات محلية في working tree. لا commit ولا push ولا merge ولا deploy ولا إرسال IndexNow ولا طلب فهرسة Google ولا تعديل Blogger.

## ملفات الموقع والاختبارات المعدلة
| الملف | النوع | السبب | الحالة |
|---|---|---|---|
| `src/pages/resources/ai-risk-calculator.astro` | صفحة مورد | ربط حقلي المخاطر المتبقية بالنموذج (`form="risk-form"`)، وتصحيح نص منهجية التصعيد | VERIFIED_LOCALLY |
| `src/pages/resources/ai-governance-readiness.astro` | صفحة مورد | تصحيح رابطين لنص «مولد سياسة استخدام الذكاء الاصطناعي» | VERIFIED_LOCALLY |
| `src/styles/resources.css` | تنسيق | قاعدة `.resource-library .risk-matrix` لإصلاح تجاوز العرض على الجوال | VERIFIED_LOCALLY |
| `tests/resources-functional.test.mjs` | اختبار | حالات حدود/أسبقية التصعيد وروابط مولّد السياسة | PASS (ضمن 11/11) |
| `tests/risk-residual-browser.test.mjs` | اختبار (جديد) | تحقق Chromium من المخاطر المتبقية والجدول عند 320/390/1440 | PASS |
| `tests/resources-browser.test.mjs` | اختبار (جديد) | تحقق Chromium من Checklist وRACI | PASS |
| `package.json` | إعداد | `test:resources:browser` يشغّل اختباري المتصفح | PASS |
| `.agents/mind/01-mind-latest.md` | ذاكرة مشروع | تحديث حالة SEO-30 | محدّث |

## مخرجات SEO-30
كل المخرجات المطلوبة (59 ملفًا) والملفات المساندة تحت `Audit/SEO-MASTER/SEO-30/`، مع سجل أدلة وبصمات في `EVIDENCE-INDEX.json` وحالة تنفيذ في `EXECUTION-STATE.json`.

## ما لم يُعدّل
`robots.txt`، `redirects.json`، `.env*`، `.github/workflows/`، مسارات `/app/` و`/auth/` و`/api/`، صفحات المعرفة المحمية، مدونة Blogger، Cloudflare، Render، Neon.
"""
(D / 'CHANGED-FILES.md').write_text(changed_md, encoding='utf-8')

# ---------- OWNER ACTION REQUEST ----------
owner_md = """# OWNER-ACTION-REQUEST — SEO-30

كل ما يلي يتطلب المالك أو جهة مخولة؛ الوكيل لم ينفذ أي نشر أو إرسال أو تعديل خارجي.

## 1. اعتماد التغييرات المحلية ونشرها
- راجع `CHANGED-FILES.md` و`BEFORE-AFTER-EVIDENCE.json`.
- شغّل الاختبارات النهائية (المثبتة في `REGRESSION-TEST-RESULTS.json`) ثم commit/push/deploy عبر عمليتك المعتمدة. الوكيل لم ينشئ commit.

## 2. بعد النشر — التحقق والإرسال (بموافقة مستقلة)
- تأكد أن نسخة الإنتاج تتضمن إصلاحات الحاسبة والجاهزية والتنسيق.
- للصفحتين `/governance-lab/approval-information/` و`/governance-lab/evidence-verification/`: آخر زحف Google سجّل `Blocked by robots.txt` بتاريخ 2026-12-25، وrobots المنشور الحالي (2026-12-28) يسمح بمساراتهما. بعد التأكد من النشر، اطلب إعادة الزحف/الفهرسة بموافقة مستقلة. الوكيل لم يطلب ذلك.
- 17 عنوانًا `URL is unknown to Google` (قائمة في `GOOGLE-INDEXATION-STATUS.csv` / `IMPLEMENTATION-COVERAGE.json`) تحتاج نشرًا حديثًا وربطًا داخليًا ومراقبة GSC؛ لا يوجد إصلاح محلي إضافي مثبت لها.
- IndexNow: راجع `INDEXNOW-READINESS.json`؛ لا تُرسل روابط محلية. بعد النشر وتحقق الملكية والموافقة على قائمة دقيقة يمكن إرسال الصفحتين المتغيرتين فقط إن رغبت.

## 3. قرارات مالك مطلوبة
- الروابط العشرة التاريخية `ERROR` في `HISTORICAL-ERROR-RECOVERY.csv`: كلها حاليًا 404. لم يُنشأ أي تحويل لعدم إثبات النية/الوجهة الدلالية. حدد لكل رابط: أُزيل عمدًا (يبقى 404) أم له وجهة بديلة (أضف 301).
- كلمات Blogger: راجع `BLOGGER-PROPOSED-CHANGESET.json`؛ تعديلان مؤكدان حاليًا لرابط `/demo/governance/` في مقالين، وإشارات النطاق الميت مؤكدة فقط من النسخة الاحتياطية (29 مقالًا/323 إشارة) وتحتاج تحققًا قبل التعديل. الوكيل لم يعدّل Blogger.
- صفحات المؤلف القديمة (3) قصيرة بحالة صريحة لغياب الأدلة؛ لتوسيعها يلزم توفير بيانات مؤلف/مراجعة موثقة من المالك.
- بيانات الهوية القانونية والشهادات: لا تُضاف إلا بأدلة؛ الصفحات الحالية تنفي وجود شهادات/اعتمادات.

## 4. وصول خارجي مفقود
- Bing Webmaster Tools: غير متحقق؛ الفهرسة UNKNOWN وليست 0%.
- gsc-indexer OAuth: غير مهيأ (خطأ 404 سابق لتنزيل الحزمة)؛ استُخدم بديل google-seo المصرح. لا ترسل أسرارًا في المحادثة؛ التهيئة في بيئة آمنة.
- Cloudflare logpull وRender workspace: وصول غير متاح سابقًا؛ سجلات الزحف وأخطاء edge/origin UNKNOWN.
- أدوات حجم البحث/KD المدفوعة غير متصلة؛ لا تُختلق قيم.

## 5. SEO-31
- `SEO-31-EXECUTION-HANDOFF.md` جاهز. لا تبدأ SEO-31 دون قرار المالك.
"""
(D / 'OWNER-ACTION-REQUEST.md').write_text(owner_md, encoding='utf-8')

# ---------- Acceptance ----------
spec = load('ACCEPTANCE-SPEC.json')['criteria']
expected = {c['id']: c['expected'] for c in spec}

def pp(path):
    p = by_path[path]
    return f"{path}: Google={p['google']['coverageState']}, segment={p['segment']}, words={p['main_words']}, intent={p['intent']}"

E = {
 'S30-01': ('PASS', 'EXECUTION-SPEC.md saved from verbatim session prompt; 49 numbered sections confirmed.', ['EXECUTION-SPEC.md', 'SPEC-INTEGRITY.json'], 'None', 'None'),
 'S30-02': ('PASS', 'ACCEPTANCE-SPEC.json holds 80 sequential criteria S30-01..S30-80.', ['ACCEPTANCE-SPEC.json'], 'None', 'None'),
 'S30-03': ('PASS', 'SHA-256 hashes computed and verified in SPEC-INTEGRITY.json.', ['SPEC-INTEGRITY.json'], 'None', 'None'),
 'S30-04': ('PASS', 'EXECUTION-STATE.json maintained with phase, completed/pending/blocked, evidence, changed files, checkpoint, next action.', ['EXECUTION-STATE.json'], 'None', 'None'),
 'S30-05': ('PASS', 'Baseline HEAD 3300a21541d369875a915af961a48a546247f629 frozen; HEAD unchanged; working tree only local SEO-30 edits.', ['BASELINE-FREEZE.json', 'MUTATION-AUDIT.json'], 'None', 'None'),
 'S30-06': ('PASS', 'SEO-29 artifacts reviewed; recovery gate records each gap and resolution.', ['SEO29-RECOVERY-GATE.json'], 'Original SEO-29 verbatim spec unavailable; exact comparison not claimed.', 'Provide trusted original if exact comparison needed.'),
 'S30-07': ('PARTIAL', 'Named missing SEO-29 deliverables recovered: keyword universe 665 rows, ownership 90, non-empty scorecard 665 with UNKNOWN for no verified demand, zero-visibility 60, coverage 90, intent 90, quick wins 42, cannibalization 43, provenance 853, ranking baseline.', ['SEO29-RECOVERY-GATE.json', 'MASTER-KEYWORD-UNIVERSE.csv', 'KEYWORD-OPPORTUNITY-SCORECARD.csv', 'ZERO-VISIBILITY-REGISTER.csv', 'PAGE-KEYWORD-COVERAGE.json', 'SEARCH-INTENT-MATRIX.csv', 'QUICK-WIN-REGISTER.csv', 'CANNIBALIZATION-PREFLIGHT.csv', 'KEYWORD-PROVENANCE-REGISTER.csv', 'RANKING-BASELINE.csv'], 'Original SEO-29 spec unavailable; competitor gaps are provisional from Firecrawl title/URL observations only.', 'Complete original-spec comparison and paid/real SERP gap audit in SEO-31.'),
 'S30-08': ('PASS', 'SEO-28 folder and executive summary reviewed; recovery gate lists all items.', ['SEO28-RECOVERY-GATE.json'], 'None', 'None'),
 'S30-09': ('PARTIAL', 'Local SEO-28 gaps addressed: full Google inspection for 90 URLs, historical ERROR recovery file enriched with current GSC, IndexNow readiness, acceptance/report artifacts. External gaps Bing/Cloudflare/Render remain unavailable.', ['SEO28-RECOVERY-GATE.json', 'EXTERNAL-BLOCKERS-REGISTER.json'], 'No Bing/Cloudflare logs/Render workspace access; historical HTTP/lifecycle unknown.', 'Owner to provide external access/decisions.'),
 'S30-10': ('PASS', 'Available MCP tools discovered and documented in MCP-CAPABILITY-MATRIX.json.', ['MCP-CAPABILITY-MATRIX.json'], 'Some listed tools unavailable/unconfigured; documented.', 'None'),
 'S30-11': ('PASS', 'Actual calls, permissions, data sent, limits and non-calls recorded.', ['MCP-CAPABILITY-MATRIX.json', 'GSC-INDEXER-STATUS.json'], 'None', 'None'),
 'S30-12': ('PASS', 'gsc-indexer recorded NOT_CONFIGURED; prior OAuth bundle HTTP 404; no OAuth config modified.', ['GSC-INDEXER-STATUS.json'], 'Not re-tested live this pass to avoid changing tool settings.', 'Owner configures in secure environment if required.'),
 'S30-13': ('PASS', 'Authorized google-seo MCP (siteOwner) used for GSC property totals, 5 windows, page/query/device/country and 90-URL inspection.', ['GSC-WINDOWS-RAW.json', 'GSC-RAW-PAGES-QUERIES.json', 'GOOGLE-INDEX-COVERAGE-RAW.json', 'MCP-CAPABILITY-MATRIX.json'], 'Data through 2026-12-25; anonymized queries omitted.', 'Monitor after deployment.'),
 'S30-14': ('PASS', 'Google Indexing API not used; no indexing request made; regular pages ineligible and approval required.', ['MCP-CAPABILITY-MATRIX.json', 'MUTATION-AUDIT.json'], 'None', 'Owner approval for manual URL Inspection recrawl request after deploy.'),
 'S30-15': ('PASS', 'MASTER-URL-INVENTORY.csv updated with 653 classified rows reconciled from registry, build, redirects manifest, gone, gated surfaces, source routes, GSC historical and SEO-27 ERROR list.', ['MASTER-URL-INVENTORY.csv'], 'Bing and Cloudflare log URLs unavailable.', 'Add Bing URLs if access granted.'),
 'S30-16': ('PASS', 'Every inventory row classified: eligible canonical, historical alias redirect, redirect to private/auth, 410 gone, gated non-indexable, private/app, API endpoint, intentionally noindex, historical GSC URL, historical ERROR URL; notes included.', ['MASTER-URL-INVENTORY.csv'], 'Some historical aliases to private surfaces classified but not opened.', 'None'),
 'S30-17': ('PARTIAL', 'All 10 historical ERROR URLs diagnosed: current production 404, no redirect, reference counts, historical GSC rows (0 clicks; /referral/ 9 impressions, /404/ 9, others small). Historical HTTP and intended lifecycle remain unknown; no redirect created.', ['HISTORICAL-ERROR-RECOVERY.csv', 'MASTER-URL-INVENTORY.csv'], 'Historical HTTP status and intended lifecycle not proven; conservative 404 preserved.', 'Owner confirms lifecycle/target per URL.'),
 'S30-18': ('PASS', 'Private/auth/app/API surfaces excluded from sitemap and index; robots disallows /app/, /auth/, /api/; security smoke PASS on 94 built docs, auth, app, Secure Chat, API; no private route opened or weakened.', ['EXECUTION-SPEC.md', 'final-security-smoke.txt', 'MASTER-URL-INVENTORY.csv', 'REGISTRY-SNAPSHOT.json'], 'Local smoke, not penetration test.', 'None'),
 'S30-19': ('PASS', 'Saudi baseline independent property totals for 7/28/90/180/365d plus requested 16-month window: 28d 4 clicks/638 impressions; 90d 15/1,849; 180d/365d 15/1,877.', ['GSC-SA-BASELINE.csv', 'GSC-WINDOWS-RAW.json'], 'GSC final data through 2026-12-25; 365d equals 180d because property data starts 2026-06-29.', 'Re-measure with same property/windows after deployment.'),
 'S30-20': ('PASS', 'Global separated from Saudi in baselines, universe, windows and reports (28d 18/1,124; 90d 42/3,115; 180d/365d 42/3,226).', ['GSC-GLOBAL-BASELINE.csv', 'GSC-WINDOWS-RAW.json', 'MASTER-KEYWORD-UNIVERSE.csv'], 'Same data-state limitation.', 'None'),
 'S30-21': ('PASS', 'Branded/non-branded separated in keyword universe (9 branded rows) and query analysis.', ['MASTER-KEYWORD-UNIVERSE.csv', 'SAUDI-SERP-OBSERVATIONS.csv'], 'Brand classification heuristic documented; sparse data.', 'Refine brand set with more GSC data in SEO-31.'),
 'S30-22': ('PASS', 'GSC canonical reconciliation built: parameter duplicates aggregated to self-canonical path; historical redirects attributed separately; unresolved historical URLs kept separate; row sums never treated as property totals.', ['GSC-CANONICAL-RECONCILIATION.json'], 'Attribution only where redirect manifest proves relation; anonymized queries omitted.', 'None'),
 'S30-23': ('PASS', 'Historical URLs reconciled against inventory: 158 historical paths mapped via 301 manifest, 3 trailing-slash variants, 10 unresolved historical paths (currently 404) listed separately; /en/, /blog/ aliases resolved via manifest.', ['GSC-CANONICAL-RECONCILIATION.json', 'MASTER-URL-INVENTORY.csv'], 'Unresolved historical URLs not redirected.', 'Owner lifecycle decision.'),
 'S30-24': ('PASS', 'Zero-visibility register with 60 pages, required fields and status distinctions (no observed impressions vs unknown-to-Google vs robots-block-at-last-crawl vs no returned row).', ['ZERO-VISIBILITY-REGISTER.csv'], 'Absence of GSC row != no demand; Bing UNKNOWN.', 'Monitor after deployment.'),
 'S30-25': ('PASS', f"All 90 pages segmented: {dict(seg_counts)}.", ['RANKING-SEGMENTATION.csv'], 'Average GSC position is not a fixed rank.', 'Review segments after fresh data.'),
 'S30-26': ('PASS', 'All 19 mandated URLs refreshed from 2026-12-28 URL Inspection and local HTTP/canonical checks: 17 URL is unknown to Google; 2 Blocked by robots.txt.', ['GOOGLE-19-URL-RECOVERY.csv', 'GOOGLE-INDEX-COVERAGE-RAW.json'], 'Point-in-time inspection; not proof of ranking.', 'Recrawl/inspect after deployment.'),
 'S30-27': ('PASS', 'Two blocked pages diagnosed: Google last crawl 2026-12-25 recorded Blocked by robots.txt; current production robots.txt fetched 2026-12-28 allows public paths; local meta robots index,follow and canonical self; no robots change made.', ['GOOGLE-19-URL-RECOVERY.csv', 'GOOGLE-INDEX-COVERAGE-RAW.json', 'COMBINED-PAGE-EVIDENCE.json'], 'No proof Google recrawled since robots change; no indexing request made.', 'After deploy verify robots and request indexing with owner approval.'),
 'S30-28': ('PASS', 'Current production robots.txt fetched 2026-12-28: public paths allowed; training crawlers disallowed; /app/, /auth/, /api/ disallowed; sitemap declared; unchanged.', ['MUTATION-AUDIT.json', 'GOOGLE-19-URL-RECOVERY.csv'], 'robots.txt content not re-saved separately this pass; fetched output in session.', 'None'),
 'S30-29': ('PASS', 'All 90 built pages have self-referencing canonical; Google userCanonical matches where inspected; no canonical mismatch flagged.', ['PAGE-AUDIT-RAW.json', 'GOOGLE-INDEX-COVERAGE-RAW.json', 'final-seo-verify.txt'], 'None', 'None'),
 'S30-30': ('PASS', 'Local sitemap has 90 eligible pages matching registry; seo:verify sitemap=90; Google sitemap reported for indexed pages; 4 Google "orphan" inspection flags reviewed.', ['final-seo-verify.txt', 'PAGE-AUDIT-RAW.json', 'GOOGLE-INDEXATION-STATUS.csv'], 'Google orphan flag in inspection is not local orphan; all local pages have ≥2 main inbound links.', 'None'),
 'S30-31': ('PASS', 'SSR HTML extractable for all 90 pages: main text 132–11,007 words; no page requires JS to expose main text.', ['PAGE-AUDIT-RAW.json', 'COMBINED-PAGE-EVIDENCE.json'], 'Server-rendered dynamic routes not exercised (static build only for public pages).', 'None'),
 'S30-32': ('PASS', 'Keyword research expanded to 665 provenance-backed keywords from GSC queries (5 windows SA/global + 90d query-page), Google autocomplete (30+ seeds), and registry declarations; no repetition padding.', ['MASTER-KEYWORD-UNIVERSE.csv', 'KEYWORD-PROVENANCE-REGISTER.csv', 'KEYWORD-SUGGEST-RAW-A.json', 'KEYWORD-SUGGEST-RAW-B.json'], 'No paid volume/KD/CPC; autocomplete is not demand.', 'Add paid/real SEO tool data in SEO-31.'),
 'S30-33': ('PASS', 'Provenance register with 853 rows recording source, source type, evidence values, windows and limitations.', ['KEYWORD-PROVENANCE-REGISTER.csv'], 'None', 'None'),
 'S30-34': ('PARTIAL', 'Semantic overlap/cannibalization preflight built: 20 GSC same-query multi-page cases, shared head-phrase monitoring, shared secondary keyword declarations. No deletion or merge performed because semantic duplication was not proven and wide merges before SEO-32 are restricted.', ['CANNIBALIZATION-PREFLIGHT.csv', 'MASTER-KEYWORD-UNIVERSE.csv'], 'Some historical/parameter variants and shared secondary terms remain to be resolved in SEO-32.', 'SEO-32 intent consolidation review.'),
 'S30-35': ('PASS', 'No search volume, KD, CPC or rankings fabricated; unknown fields explicitly NOT_VERIFIED_NO_TOOL / UNKNOWN.', ['MASTER-KEYWORD-UNIVERSE.csv', 'KEYWORD-OPPORTUNITY-SCORECARD.csv', 'BING-INDEXATION-STATUS.csv'], 'None', 'None'),
 'S30-36': ('PASS', 'PAGE-KEYWORD-OWNERSHIP.csv covers 90 pages; unique primary keyword per registry page; GSC query-page evidence and candidate owners recorded.', ['PAGE-KEYWORD-OWNERSHIP.csv', 'CANNIBALIZATION-PREFLIGHT.csv'], 'Some queries unassigned (280 keyword rows) because no proven page relation.', 'Assign after SERP/content gap evidence in SEO-31.'),
 'S30-37': ('PASS', 'SEARCH-INTENT-MATRIX.csv covers all 90 pages with intent, buyer stage, query evidence, alignment and confidence.', ['SEARCH-INTENT-MATRIX.csv'], 'Intent inferred from registry + observed query rows; no SERP annotation beyond available observations.', 'Validate with SERP features in SEO-31.'),
 'S30-38': ('PASS', 'KEYWORD-OPPORTUNITY-SCORECARD.csv scored all 665 keywords using documented 25/20/15/15/10/10/5 weights; evidence completeness separate; 566 UNKNOWN where demand unverified; classes P0 33, P1 33, P2 7, P3 26.', ['KEYWORD-OPPORTUNITY-SCORECARD.csv'], 'Scoring uses only available first-party/autocomplete/registry evidence; not a volume-based forecast.', 'Re-score with paid/internal data in SEO-31.'),
 'S30-39': ('PASS', 'PAGE-ROOT-CAUSE-MATRIX.csv covers 90 pages across all 17 diagnostic checks with class, confidence and required action.', ['PAGE-ROOT-CAUSE-MATRIX.csv'], 'Some checks are not measurable locally (competition, authority backlinks).', 'None'),
 'S30-40': ('PASS', 'Root causes separated: CONFIRMED_ROOT_CAUSE only for 2 Google robots-block-at-last-crawl pages (current robots allows), SUPPORTED_HYPOTHESIS for 17 unknown-to-Google, UNVERIFIED_HYPOTHESIS for indexed zero-visibility, NO_ISSUE_FOUND otherwise; supporting/trust pages not forced.', ['PAGE-ROOT-CAUSE-MATRIX.csv', 'COMBINED-PAGE-EVIDENCE.json'], 'No hypothesis presented as confirmed.', 'None'),
 'S30-41': ('PASS', 'Confirmed local fixes implemented and verified: calculator residual form association, risk-matrix mobile layout, calculator methodology text, readiness generator links. No other confirmed local defect remained.', ['PAGE-IMPLEMENTATION-CHANGESET.json', 'BEFORE-AFTER-EVIDENCE.json', 'final-resource-browser.txt'], 'None', 'Deploy via owner.'),
 'S30-42': ('PASS', 'AI Firewall page reviewed: ' + pp('/products/firewall/') + '; disclaimer language present; certification-claim guard clean; no confirmed local defect, no change made.', ['PRODUCT-ACTIVATION-REPORT.json'], 'Product capability not re-executed end-to-end in this pass.', 'SEO-31 competitive content improvement.'),
 'S30-43': ('PASS', 'AI Risk Engine page reviewed: ' + pp('/products/risk-engine/') + '; no confirmed local defect.', ['PRODUCT-ACTIVATION-REPORT.json'], 'None', 'SEO-31.'),
 'S30-44': ('PASS', 'Human Gate page reviewed: ' + pp('/products/human-gate/') + '; no confirmed local defect.', ['PRODUCT-ACTIVATION-REPORT.json'], 'None', 'SEO-31.'),
 'S30-45': ('PASS', 'Ledger page reviewed: ' + pp('/products/ledger/') + '; explicit non-blockchain/disclaimer language present; no confirmed local defect.', ['PRODUCT-ACTIVATION-REPORT.json'], 'None', 'SEO-31.'),
 'S30-46': ('PASS', 'Secure Chat page reviewed: ' + pp('/products/secure-chat/') + '; explicit limitations/disclaimers present; no confirmed local defect.', ['PRODUCT-ACTIVATION-REPORT.json'], 'None', 'SEO-31.'),
 'S30-47': ('PASS', 'AIGAS Kernel reviewed: ' + pp('/kernel/') + '; presented as shared layer and not as a sixth product; no private endpoints/secrets; no confirmed defect.', ['DOCUMENTATION-ACTIVATION-REPORT.json'], 'None', 'None'),
 'S30-48': ('PASS', 'All 6 solution pages reviewed with intent, sector context, product links, 8-gram differentiation (max overlap low) and no doorway/city pages.', ['SOLUTIONS-ACTIVATION-REPORT.json'], 'Sector competitive gaps not measured.', 'SEO-31 sector displacement.'),
 'S30-49': ('PASS', 'All 33 knowledge articles and 3 pillars reviewed; FAQ/schema/official links/dates/readiness documented; protected ChatGPT article unchanged.', ['KNOWLEDGE-ACTIVATION-REPORT.json'], 'Page content reviewed via extraction + targeted checks; not every sentence re-audited manually.', 'SEO-31 content gaps.'),
 'S30-50': ('PASS', 'All 11 resource pages reviewed; 4 confirmed local issues fixed; privacy/browser/checklist/RACI checks passed; 7 long-title heuristic flags reviewed as not confirmed defects with rationale.', ['RESOURCE-ACTIVATION-REPORT.json', 'PAGE-IMPLEMENTATION-CHANGESET.json'], 'Long titles not changed; monitor SERP truncation.', 'Review snippets after deploy.'),
 'S30-51': ('PASS', 'All 13 public governance-lab pages reviewed: independent descriptions, FAQ/schema, product links, no private session data; two robots-block records mapped to external action.', ['LAB-ACTIVATION-REPORT.json'], 'No authenticated lab E2E (not needed for public pages; private surface protected).', 'Recrawl after deploy.'),
 'S30-52': ('PASS', 'All 4 documentation pages + /kernel/ reviewed: technical intent, official references, schema, no code/API examples exposing private endpoints.', ['DOCUMENTATION-ACTIVATION-REPORT.json'], 'None', 'None'),
 'S30-53': ('PASS', 'Home, 9 supporting pages and 3 author-status pages reviewed; no commercial keyword stuffing; author thin pages kept without fabricated credentials; decorative alt empty acceptable.', ['SUPPORTING-PAGES-REPORT.json'], 'Author pages need owner evidence to expand.', 'Owner decision on legacy author consolidation.'),
 'S30-54': ('PASS', 'INTERNAL-AUTHORITY-MATRIX.csv built for 90 pages: click depth, inbound main/nav, anchors, exact-match counts, same-category links, non-sitemap outlinks.', ['INTERNAL-AUTHORITY-MATRIX.csv'], 'Anchor text extraction from main only; nav counted separately.', 'None'),
 'S30-55': ('PASS', 'No confirmed internal discovery defect: 90/90 depth ≤3, 0 orphans, every page ≥2 main inbound links, link tests 20/20, seo:verify 1,297 links with 0 blocking issues. Readiness wrong links fixed separately.', ['INTERNAL-AUTHORITY-MATRIX.csv', 'final-link-tests.txt', 'final-seo-verify.txt'], 'None', 'None'),
 'S30-56': ('PASS', 'TOPIC-CLUSTER-MAP.json maps 8 required topics to pillar/supporting/commercial/resources pages with internal relationships and unassigned-page list.', ['TOPIC-CLUSTER-MAP.json'], 'Membership is path/registry heuristic with multi-topic overlap allowed.', 'Refine in SEO-31.'),
 'S30-57': ('PASS', 'QUICK-WIN-REGISTER.csv has 42 observed Saudi queries at average position 4–30 in GSC returned rows with owner, CTR, protection status and low-risk actions.', ['QUICK-WIN-REGISTER.csv'], 'Average position is not a fixed rank; rows omit anonymized queries; no volume/CTR benchmark.', 'Verify SERP and implement in SEO-31.'),
 'S30-58': ('PARTIAL', '42 quick-win queries identified with concrete actions; no quick-win on-page change was implemented because their owner pages are observed/protected and SERP/competition evidence is missing; protected pages untouched.', ['QUICK-WIN-REGISTER.csv', 'RANKING-PROTECTION.json'], 'Quick-win activation not executed.', 'Implement evidence-backed quick wins in SEO-31 after SERP verification.'),
 'S30-59': ('PASS', '29 protected keywords revalidated against current GSC windows and current targets; sources recorded; no changes to protected product/knowledge/solution source pages.', ['RANKING-PROTECTION.json', 'MUTATION-AUDIT.json'], 'Some protected keywords’ historical URLs are redirects; current target status recorded.', 'Protect during deploy/next phases.'),
 'S30-60': ('PASS', '/knowledge/protect-company-data-chatgpt/ reviewed unchanged: Google indexed, same title/H1/canonical, 2 clicks/365d historical window in current baseline, #1 Firecrawl observation for its priority query; source untouched.', ['RANKING-PROTECTION.json', 'KNOWLEDGE-ACTIVATION-REPORT.json', 'MUTATION-AUDIT.json'], 'Firecrawl result is not confirmed Google rank.', 'Monitor post-deploy.'),
 'S30-61': ('PARTIAL', '30 priority Saudi queries observed via Firecrawl web search on 2026-12-28; 3 BRIGHTAI appearances recorded (positions 10, 8, 1). Tool does not expose search features and results are not confirmed Google SERP positions.', ['SAUDI-SERP-OBSERVATIONS.csv', 'SERP-OBSERVATIONS-RAW.json'], 'Not a Google SERP capture; search features not captured; no competitor pages fetched.', 'Use authorized Google SERP/SEO tool in SEO-31.'),
 'S30-62': ('PASS', 'Saudi market documented: property baseline SA vs global, Saudi query/page windows, 90-URL Google inspection, 30 Saudi web observations, regulatory framework references with official domains.', ['GSC-SA-BASELINE.csv', 'SAUDI-SERP-OBSERVATIONS.csv', 'REGULATORY-CLAIM-VALIDATION.json'], 'No Saudi market-size/volume data available.', 'Add paid market data in SEO-31.'),
 'S30-63': ('PASS', 'Regulatory claims validated: 7 frameworks classified (law/regulation/guidance/voluntary), 0 strict unsupported certification/compliance claims across 90 pages, official reference link inventory computed, pages with mentions reviewed. Not a legal opinion.', ['REGULATORY-CLAIM-VALIDATION.json'], 'Descriptive classification and keyword-context review, not lawyer audit; external official URLs not re-fetched this pass.', 'Legal review if owner requires formal compliance statement.'),
 'S30-64': ('BLOCKED', 'Bing Webmaster Tools access not verified; BING-INDEXATION-STATUS.csv marks all 90 UNKNOWN, not 0%.', ['BING-INDEXATION-STATUS.csv', 'EXTERNAL-BLOCKERS-REGISTER.json'], 'No Bing access.', 'Owner grants Bing access/export.'),
 'S30-65': ('PASS', 'INDEXNOW-READINESS.json built with key file presence, changed local pages, state separation and tests 21/21.', ['INDEXNOW-READINESS.json', 'final-indexnow-tests.txt'], 'Public ownership not verified; no submission.', 'Owner approval after deploy.'),
 'S30-66': ('PASS', 'No indexnow_submit was called; state shows approval_pending=true and deployment_verified=false; tests cover eligibility and local lock behavior.', ['INDEXNOW-READINESS.json', 'MUTATION-AUDIT.json', 'final-indexnow-tests.txt'], 'None', 'None'),
 'S30-67': ('PASS', 'Blogger reviewed read-only: list_posts returned 60 live posts; 2 affected posts fetched read-only and currently contain 1–2 /demo/governance/ links; proposed changeset prepared; no post edited.', ['BLOGGER-READ-RAW.json', 'BLOGGER-SPOTCHECK.json', 'BLOGGER-PROPOSED-CHANGESET.json', 'MUTATION-AUDIT.json'], 'Backup finding of 323 dead-domain refs across 29 posts not individually re-verified live.', 'Owner reviews/applies changeset.'),
 'S30-68': ('PASS', 'Final production build PASS, exit 0, 90 public pages in sitemap/llms.txt.', ['final-build.txt', 'REGRESSION-TEST-RESULTS.json'], 'Local build only.', 'Deploy via owner.'),
 'S30-69': ('PASS', 'Final typecheck PASS: 0 errors, 0 warnings, 28 hints.', ['final-typecheck.txt'], 'Hints remain (pre-existing).', 'None'),
 'S30-70': ('PASS', 'SEO tests final: 74/74 PASS.', ['final-seo-tests.txt'], 'Local only.', 'None'),
 'S30-71': ('PASS', 'Links 20/20 PASS; resources 11/11 PASS; resource browser tests 3/3 PASS.', ['final-link-tests.txt', 'final-resource-tests.txt', 'final-resource-browser.txt'], 'Local browser synthetic.', 'None'),
 'S30-72': ('PASS', 'IndexNow discovery/readiness tests 21/21 PASS across both files.', ['final-indexnow-tests.txt'], 'Synthetic transport; no real submission.', 'None'),
 'S30-73': ('PASS', 'Security smoke PASS (94 docs + auth/app/API/CSP checks); performance 90 pages/0 failures; accessibility smoke 0 failures.', ['final-security-smoke.txt', 'final-performance.txt', 'final-accessibility-smoke.txt'], 'Smoke/budget/local only, not certification or field CWV/WCAG.', 'Production monitoring.'),
 'S30-74': ('PARTIAL', 'Before/after evidence exists for both changed pages and the CSS asset: before/after HTML fingerprints, titles/headings/internal links for readiness, final validation for calculator; calculator first-edit before title/headings/links were not captured and are documented from source diff as unchanged.', ['BEFORE-AFTER-EVIDENCE.json', 'READINESS-LINK-CHANGE-EVIDENCE.json', 'METHODOLOGY-CHANGE-EVIDENCE.json'], 'Missing before metadata snapshot for calculator first edit (evidence gap documented).', 'Capture full before snapshots for every change by default in SEO-31.'),
 'S30-75': ('PASS', '100% of 90 eligible pages covered by extraction + evidence merge + category reports; method and limits documented; no page excluded.', ['IMPLEMENTATION-COVERAGE.json'] + [f'{n}' for n in ['PRODUCT-ACTIVATION-REPORT.json', 'SOLUTIONS-ACTIVATION-REPORT.json', 'KNOWLEDGE-ACTIVATION-REPORT.json', 'RESOURCE-ACTIVATION-REPORT.json', 'LAB-ACTIVATION-REPORT.json', 'DOCUMENTATION-ACTIVATION-REPORT.json', 'SUPPORTING-PAGES-REPORT.json']], 'Coverage is automated extraction + targeted manual review, not manual line-by-line reading of all 90 pages.', 'None for defined scope.'),
 'S30-76': ('PASS', 'All confirmed locally actionable fixes implemented and verified (4 issues on 2 pages); no confirmed local defect or local blocker remains unimplemented.', ['IMPLEMENTATION-COVERAGE.json', 'PAGE-IMPLEMENTATION-CHANGESET.json'], 'External indexation actions pending.', 'Deploy.'),
 'S30-77': ('PASS', 'All 80 criteria evaluated individually with Expected/Actual/Evidence/Status/Limitations/Next Action; artifacts non-empty; hashes in EVIDENCE-INDEX.json; validation log passed.', ['SEO-30-ACCEPTANCE.json', 'EVIDENCE-INDEX.json', 'final-validate-deliverables.txt'], 'Some criteria PARTIAL/BLOCKED due to external data; not hidden.', 'See criteria.'),
 'S30-78': ('PASS', 'Standalone Arabic RTL HTML report contains all required sections, search, filters, sorting, per-page before/after state, and separation of local vs external status.', ['SEO-30-INTERACTIVE-REPORT.html'], 'Report embeds point-in-time evidence only.', 'Regenerate after deployment data if needed.'),
 'S30-79': ('PASS', 'Post-deployment measurement plan covers Day 3/7/14/28/60/90 and all required metrics with same sources/windows and no invented future results.', ['POST-DEPLOYMENT-MEASUREMENT-PLAN.md'], 'Not yet executed.', 'Execute after approved deployment.'),
 'S30-80': ('PASS', 'SEO-31 handoff prepared with inventory, ownership, baseline, clusters, SERP observations, competitors, gaps, zero-visibility, implemented improvements, protected rankings, blockers and owner actions; SEO-31 not started.', ['SEO-31-EXECUTION-HANDOFF.md'], 'No competitive implementation begun.', 'Owner approves SEO-31.'),
}

criteria = []
for c in spec:
    cid = c['id']
    st, actual, ev, lim, nxt = E[cid]
    criteria.append({'id': cid, 'expected': expected[cid], 'actual': actual, 'evidence': ev, 'status': st, 'limitations': lim, 'next_action': nxt})

summary = collections.Counter(c['status'] for c in criteria)
gates = [
 ('SPEC_INTEGRITY_GATE', 'PASS', 'SPEC-INTEGRITY.json hashes verified.'),
 ('EXECUTION_PERSISTENCE_GATE', 'PASS', 'EXECUTION-STATE.json maintained; checkpoint updated.'),
 ('SEO28_RECOVERY_GATE', 'PARTIAL', 'Local items done; Bing/Cloudflare/Render and historical lifecycle not verifiable.'),
 ('SEO29_RECOVERY_GATE', 'PARTIAL', 'Named missing files recovered; original spec unavailable; competitor gaps provisional.'),
 ('MCP_CAPABILITY_GATE', 'PASS', 'MCP-CAPABILITY-MATRIX.json'),
 ('GOOGLE_API_SAFETY_GATE', 'PASS', 'No Indexing API, no indexing request, no submission.'),
 ('URL_INVENTORY_GATE', 'PASS', '653 rows classified and validated.'),
 ('GSC_RECONCILIATION_GATE', 'PASS', 'GSC-CANONICAL-RECONCILIATION.json; rows vs property totals separated.'),
 ('ZERO_VISIBILITY_GATE', 'PASS', '60 pages with full fields and status distinctions.'),
 ('ROOT_CAUSE_GATE', 'PASS', 'PAGE-ROOT-CAUSE-MATRIX.csv; confirmed vs hypothesis separated.'),
 ('GOOGLE19_RECOVERY_GATE', 'PARTIAL', 'Local checks complete; 2 robots-block-at-last-crawl and 17 unknown rely on external recrawl/indexation.'),
 ('BING_ACCESS_GATE', 'BLOCKED', 'No verified Bing access; UNKNOWN recorded.'),
 ('KEYWORD_PROVENANCE_GATE', 'PASS', '853 provenance rows.'),
 ('KEYWORD_OWNERSHIP_GATE', 'PASS', '90 pages ownership; shared phrase preflight.'),
 ('SEARCH_INTENT_GATE', 'PASS', '90-row intent matrix.'),
 ('OPPORTUNITY_SCORING_GATE', 'PASS', '665 rows scored; evidence completeness separate; unknown class for unverified demand.'),
 ('PRODUCT_COVERAGE_GATE', 'PASS', '5 products + hub + kernel reviewed.'),
 ('SITEWIDE_COVERAGE_GATE', 'PASS', '90/90 eligible pages covered.'),
 ('CONTENT_QUALITY_GATE', 'PASS', 'Automated extraction + targeted manual review; no unaddressed confirmed local content defect.'),
 ('INTERNAL_AUTHORITY_GATE', 'PASS', '0 orphans, depth <=3, inbound >=2 main links.'),
 ('REGULATORY_ACCURACY_GATE', 'PASS', 'No strict unsupported claim; official link inventory; not legal audit.'),
 ('RANKING_PROTECTION_GATE', 'PASS', '29 protected keywords + guide unchanged; no protected source modified.'),
 ('IMPLEMENTATION_GATE', 'PASS', '4 confirmed local defects fixed on 2 pages; verified in final build.'),
 ('BEFORE_AFTER_EVIDENCE_GATE', 'PARTIAL', 'Calculator first-edit before title/headings/links gap documented; fingerprints exist.'),
 ('TECHNICAL_SEO_GATE', 'PASS', 'seo:verify 90 pages, 0 blocking; canonicals/sitemap/robots/SSR verified.'),
 ('INDEXNOW_SAFETY_GATE', 'PASS', 'No submission; approval gating verified by tests.'),
 ('PRIVACY_GATE', 'PASS', 'Tools client-side; no marker leakage except approved GA load; local-only readiness localStorage.'),
 ('SECURITY_GATE', 'PASS', 'Local security smoke PASS; private surfaces protected.'),
 ('PERFORMANCE_GATE', 'PASS', 'Local budget 90/0; not field CWV.'),
 ('REGRESSION_GATE', 'PASS', 'All final regressions exit 0.'),
 ('EVIDENCE_GATE', 'PASS', 'Evidence index hashes + deliverables validation.'),
 ('LOCAL_EXECUTION_GATE', 'PASS', 'All confirmed local fixes implemented; remaining items external/unproven.'),
 ('EXTERNAL_RANKING_STATUS', 'EXTERNAL_RESULT_UNKNOWN', 'No deployment/indexing/ranking changes observed by agent: DEPLOYED=false, INDEXED_GOOGLE unchanged point-in-time, RANKING not claimed.'),
 ('SEO31_READINESS_GATE', 'PASS', 'Handoff complete; SEO-31 not started.'),
]
gates_list = [{'gate': g, 'status': s, 'basis': b} for g, s, b in gates]

acc = {
 'generated': '2026-12-28',
 'phase': 'SEO-30 — Zero-Visibility Page Recovery & Sitewide Ranking Activation',
 'status_definitions': {'PASS': 'evidence supports the criterion fully within its stated local scope', 'PARTIAL': 'substantial work done but a named part is missing/limited', 'FAIL': 'not met', 'BLOCKED': 'external dependency prevents', 'NOT_RUN': 'not executed', 'NOT_APPLICABLE': 'not applicable'},
 'external_state_distinction': {
  'AUDITED': True, 'ISSUE_CONFIRMED': '2 pages / 4 local defects; 2 pages robots-block record at Google last crawl',
  'REPAIR_REQUIRED': 'none remaining for confirmed local defects', 'IMPLEMENTED_LOCALLY': True, 'VERIFIED_LOCALLY': True,
  'DEPLOYED': False, 'PRODUCTION_VERIFIED': False,
  'INDEXED_GOOGLE': {'Submitted and indexed': g_counts.get('Submitted and indexed', 0), 'URL is unknown to Google': g_counts.get('URL is unknown to Google', 0), 'Blocked by robots.txt (last crawl 2026-12-25)': g_counts.get('Blocked by robots.txt', 0), 'note': 'Point-in-time URL Inspection 2026-12-28; not caused by or updated by SEO-30 local changes'},
  'INDEXED_BING': 'UNKNOWN', 'IMPRESSION_OBSERVED': 'GSC historical through 2026-12-25 only', 'RANKING_OBSERVED': 'No confirmed Google ranking claimed; Firecrawl observations only',
  'EXTERNAL_RESULT_UNKNOWN': True,
 },
 'summary': {'total': len(criteria), 'counts': dict(summary)},
 'criteria': criteria,
 'quality_gates': gates_list,
 'gate_summary': dict(collections.Counter(s for _, s, _ in gates)),
}
(D / 'SEO-30-ACCEPTANCE.json').write_text(json.dumps(acc, ensure_ascii=False, indent=1) + '\n')

# ---------- Interactive HTML ----------
pages_slim = []
for p in combined:
    pages_slim.append({
        'path': p['path'], 'category': p['category'], 'type': p['type'], 'intent': p['intent'], 'primary': p['primary'],
        'title': p['title'], 'description': p['description'], 'h1': p['h1'][0] if p['h1'] else '',
        'words': p['main_words'], 'faq': p['faq_count'], 'links': p['main_links_count'],
        'inbound': p['inbound_main_count'], 'depth': p['click_depth'],
        'google': p['google']['coverageState'], 'lastCrawl': p['google']['lastCrawlTime'], 'segment': p['segment'], 'cluster': p['cluster'],
        'sa28': p['gsc']['direct']['28d_SA']['impressions'], 'sa90': p['gsc']['direct']['90d_SA']['impressions'],
        'sa365': p['gsc']['direct']['365d_SA']['impressions'], 'clicks365': p['gsc']['direct']['365d_SA']['clicks'],
        'pos365': p['gsc']['direct']['365d_SA']['position'], 'hist365': p['gsc']['historical_redirect']['365d_SA']['impressions'],
        'zero': p['zero_visibility'], 'zeroStatus': p['zero_visibility_status'],
        'causeClass': p['root_cause_class'], 'cause': p['root_cause'], 'action': p['required_action'], 'confidence': p['root_cause_confidence'],
        'readiness': p['content_readiness_score'], 'demand': p['demand_status'], 'bing': 'UNKNOWN',
        'before': ('issue-confirmed: ' + '; '.join(i['issue'] for i in (res['pages'][[x['path'] for x in res['pages']].index(p['path'])]['confirmed_issues'] if p['path'] in [x['path'] for x in res['pages']] else []))) if p['path'] in ('/resources/ai-risk-calculator/', '/resources/ai-governance-readiness/') else 'no confirmed local defect',
        'after': 'VERIFIED_LOCALLY (repair in final build)' if p['path'] in ('/resources/ai-risk-calculator/', '/resources/ai-governance-readiness/') else 'AUDITED / no local change',
        'externalAction': p['segment'] in ('A', 'B'), 'repair': p['path'] in ('/resources/ai-risk-calculator/', '/resources/ai-governance-readiness/'),
    })

kw_rows = []
for r in uni:
    if r['verified_demand'] == 'FIRST_PARTY_GSC_OBSERVED' or r['owning_page_path']:
        kw_rows.append({k: r[k] for k in ['keyword', 'keyword_type', 'branded', 'owning_page_path', 'verified_demand', 'sa_impressions_90d', 'sa_impressions_365d', 'best_sa_average_position', 'opportunity_class', 'opportunity_score_100', 'evidence_completeness_score', 'source_provenance']})
serp_slim = []
for q in serp['queries']:
    resl = q.get('results') or []
    serp_slim.append({'query': q['query'], 'timestamp': q.get('timestamp'), 'brightai': '; '.join(f"{x['position']}: {x['url']}" for x in resl if 'brightai.live' in (x['url'] or '')) or 'NOT_IN_TOP_10', 'top': ' | '.join(f"{x['position']}. {x['title']} — {x['url']}" for x in resl[:5])})

interactive = {
 'generated': '2026-12-28', 'pages': pages_slim, 'criteria': criteria, 'gates': gates_list,
 'summary': {'total_pages': 90, 'audited': 90, 'issues_confirmed': 2, 'fixed': 2, 'healthy_local': 88, 'external_action': 19, 'zero_visibility': 60,
             'google': dict(g_counts), 'segments': dict(seg_counts), 'keywords': len(uni), 'kw_classes': dict(kw_class), 'quick_wins': len(qw), 'cannibalization': len(cann),
             'serp_queries': len(serp['queries']), 'protected_keywords': rp['protectedKeywords'], 'gsc_sa_28d': '4 clicks / 638 impressions', 'gsc_sa_90d': '15 clicks / 1,849 impressions',
             'bing': 'UNKNOWN', 'acceptance': dict(summary), 'gates': dict(collections.Counter(s for _, s, _ in gates))},
 'fixes': load('PAGE-IMPLEMENTATION-CHANGESET.json'), 'beforeAfter': ba,
 'blockers': {'local': local_b['items'], 'external': ext_b['items']},
 'keywords': kw_rows, 'serp': serp_slim,
 'regulatory': {'summary': regval['summary'], 'frameworks': {k: {'classification': v['classification'], 'pages_mentioning': len(v['pages_mentioning']), 'pages_with_official_link': v['pages_with_official_link']} for k, v in regval['frameworks'].items()}},
 'clusters': {k: {'description': v['description'], 'page_count': v['page_count'], 'pillars': v['pillar_pages'], 'commercial': v['commercial_pages']} for k, v in load('TOPIC-CLUSTER-MAP.json')['topics'].items()},
}
html = """<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>BRIGHTAI — SEO-30 Interactive Report</title>
<style>
:root{--bg:#0d1208;--panel:#151c0d;--text:#e9f1de;--muted:#a8b596;--line:#2e3a1c;--accent:#9fca28;--warn:#ffd479;--bad:#ff8b7b;--ok:#8fe38f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:Tahoma,"Segoe UI",Arial,sans-serif;line-height:1.65}
header{padding:22px;border-bottom:1px solid var(--line);background:linear-gradient(135deg,#151c0d,#1b2810)}
h1{margin:0 0 6px;font-size:1.45rem}h2{font-size:1.15rem;margin:0 0 10px}h3{font-size:1rem;margin:14px 0 8px}
.sub{color:var(--muted);font-size:.9rem}.wrap{max-width:1280px;margin:0 auto;padding:16px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:16px 0}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px}.card b{display:block;font-size:1.35rem;color:var(--accent)}.card span{color:var(--muted);font-size:.82rem}
nav{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 16px}nav button{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:7px 11px;cursor:pointer}nav button.active{border-color:var(--accent);color:var(--accent)}
section.tab{display:none}section.tab.active{display:block}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px;margin-bottom:14px;overflow:auto}
.controls{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}.controls input,.controls select{background:#0f150a;color:var(--text);border:1px solid var(--line);border-radius:8px;padding:7px 9px;min-width:150px}
table{width:100%;border-collapse:collapse;font-size:.85rem}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:right;vertical-align:top}th{position:sticky;top:0;background:#182010;cursor:pointer;white-space:nowrap}
tr:hover td{background:#192211}.small{font-size:.78rem;color:var(--muted)}.pill{display:inline-block;border:1px solid var(--line);border-radius:99px;padding:1px 8px;font-size:.75rem;white-space:nowrap}
.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}.mono{font-family:ui-monospace,Menlo,monospace;font-size:.78rem;direction:ltr;display:inline-block;text-align:left;word-break:break-word}
.note{border-right:3px solid var(--accent);padding:8px 12px;background:#141b0c;margin:10px 0;color:var(--muted);font-size:.88rem}
ul{margin:6px 0;padding-right:20px}details summary{cursor:pointer;color:var(--accent)}
</style>
</head>
<body>
<header><div class="wrap"><h1>BRIGHTAI — SEO-30 لوحة تفاعلية</h1><div class="sub">Zero-Visibility Page Recovery &amp; Sitewide Ranking Activation — بيانات حتى 2026-12-28. كل ما هنا محلي (VERIFIED_LOCALLY)؛ لا نشر ولا فهرسة ولا ترتيب خارجي مثبت.</div></div></header>
<div class="wrap">
<div class="cards" id="cards"></div>
<div class="note">التمييز: <b>IMPLEMENTED_LOCALLY / VERIFIED_LOCALLY</b> = تغييرات وتحقق محلي فقط. <b>DEPLOYED / PRODUCTION_VERIFIED / INDEXED_GOOGLE / INDEXED_BING / RANKING_OBSERVED</b> = نتائج خارجية؛ DEPLOYED=false، Bing=UNKNOWN، Google URL Inspection نقطة زمنية، رصد Firecrawl ليس ترتيب Google مؤكدًا.</div>
<nav id="tabs"></nav>
<section class="tab" data-tab="overview"><div class="panel"><h2>نظرة عامة والتنفيذ</h2><div id="overview"></div></div></section>
<section class="tab" data-tab="pages"><div class="panel"><h2>تغطية جميع الصفحات (90) — قبل/بعد</h2><div class="controls"><input id="q" placeholder="بحث URL / عنوان / كلمة" /><select id="fcat"><option value="">كل التصنيفات</option></select><select id="fseg"><option value="">كل الشرائح</option></select><select id="fg"><option value="">كل حالة Google</option></select><select id="fdec"><option value="">كل القرارات</option><option value="repair">إصلاح محلي</option><option value="external">إجراء خارجي</option><option value="zero">ظهور صفري</option></select></div><div id="pageCount" class="small"></div><table id="pt"><thead><tr><th data-k="path">URL</th><th data-k="category">التصنيف</th><th data-k="google">Google</th><th data-k="segment">الشريحة</th><th data-k="sa28">ظهور 28ي</th><th data-k="sa90">ظهور 90ي</th><th data-k="sa365">ظهور 365ي</th><th data-k="words">كلمات</th><th data-k="causeClass">السبب الجذري</th><th data-k="before">قبل</th><th data-k="after">بعد</th></tr></thead><tbody></tbody></table></div></section>
<section class="tab" data-tab="visibility"><div class="panel"><h2>Google / Bing / السعودية / الشرائح</h2><div id="visibility"></div></div></section>
<section class="tab" data-tab="roots"><div class="panel"><h2>الأسباب الجذرية والصفرية</h2><div id="roots"></div></div></section>
<section class="tab" data-tab="keywords"><div class="panel"><h2>الكلمات والملكية والفرص وSERP</h2><div id="keywords"></div><div class="controls"><input id="kq" placeholder="بحث كلمة / صفحة" /><select id="kclass"><option value="">كل التصنيفات</option></select></div><table id="kt"><thead><tr><th>الكلمة</th><th>النوع</th><th>الصفحة المالكة</th><th>ظهور 90ي</th><th>ظهور 365ي</th><th>متوسط الترتيب</th><th>الدرجة</th><th>الفئة</th><th>اكتمال الأدلة</th><th>المصدر</th></tr></thead><tbody></tbody></table></div></section>
<section class="tab" data-tab="fixes"><div class="panel"><h2>الإصلاحات المحلية وBefore/After</h2><div id="fixes"></div></div></section>
<section class="tab" data-tab="acceptance"><div class="panel"><h2>معايير القبول (80) والبوابات (33)</h2><div class="controls"><input id="aq" placeholder="بحث معيار / حالة" /><select id="ast"><option value="">كل الحالات</option></select></div><div id="acceptSummary"></div><table id="at"><thead><tr><th>ID</th><th>المتوقع</th><th>الفعلي</th><th>الحالة</th><th>الدليل</th><th>القيود</th><th>الخطوة التالية</th></tr></thead><tbody></tbody></table><h3>البوابات</h3><table id="gt"><thead><tr><th>البوابة</th><th>الحالة</th><th>الأساس</th></tr></thead><tbody></tbody></table></div></section>
<section class="tab" data-tab="blockers"><div class="panel"><h2>القيود الخارجية والمحلية وإجراءات المالك</h2><div id="blockers"></div></div></section>
<div class="small" style="margin:18px 0;color:var(--muted)">المصدر: Audit/SEO-MASTER/SEO-30 — تقرير ثابت مستقل بلا طلبات شبكة. الأرقام من GSC حتى 2026-12-25 وURL Inspection بتاريخ 2026-12-28 وFirecrawl 30 استعلامًا (ملاحظات لا ترتيب Google مؤكد).</div>
</div>
<script>
const DATA = __DATA__;
const $=s=>document.querySelector(s), el=(t,c,h)=>{const e=document.createElement(t); if(c)e.className=c; if(h!==undefined)e.innerHTML=h; return e;};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const S=DATA.summary;
$('#cards').innerHTML=[['صفحات مؤهلة',S.total_pages],['تمت مراجعتها',S.audited],['مشكلة محلية مؤكدة',S.issues_confirmed],['أُصلحت محليًا',S.fixed],['سليمة محليًا',S.healthy_local],['تحتاج إجراءً خارجيًا',S.external_action],['ظهور سعودي صفري 365ي',S.zero_visibility],['كلمات مدعومة بالأدلة',S.keywords],['Google مفهرسة',S.google['Submitted and indexed']||0],['Google مجهولة',S.google['URL is unknown to Google']||0],['Bing','UNKNOWN'],['معايير PASS',S.acceptance.PASS||0]].map(x=>`<div class="card"><b>${esc(x[1])}</b><span>${esc(x[0])}</span></div>`).join('');
const tabs=[['overview','نظرة عامة'],['pages','الصفحات 90'],['visibility','Google/Bing/السعودية'],['roots','الأسباب الجذرية'],['keywords','الكلمات والفجوات'],['fixes','الإصلاحات Before/After'],['acceptance','معايير القبول'],['blockers','القيود والمالك']];
$('#tabs').innerHTML=tabs.map((t,i)=>`<button data-t="${t[0]}" class="${i===0?'active':''}">${t[1]}</button>`).join('');
$('#tabs').onclick=e=>{const t=e.target.dataset.t; if(!t)return; document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('active',b.dataset.t===t)); document.querySelectorAll('section.tab').forEach(s=>s.classList.toggle('active',s.dataset.tab===t));};
document.querySelector('section.tab').classList.add('active');
$('#overview').innerHTML=`<p>إجمالي الصفحات العامة المؤهلة: <b>90</b>؛ تم استخراج تدقيقها كلها من البناء النهائي ودمج GSC وURL Inspection وتقارير التصنيف. الصفحات التي بها عيوب محلية مؤكدة: <b>2</b> (الحاسبة والجاهزية، 4 عيوب) وأُصلحت وتحققت محليًا. الصفحات السليمة محليًا: <b>88</b> بلا عيب محلي مؤكد. تحتاج إجراء خارجي: <b>19</b> (2 حجب robots بآخر زحف + 17 مجهولة لـGoogle). الصفحات ذات ظهور سعودي مباشر صفري 365 يومًا: <b>60</b>.</p><p>GSC السعودية: 28 يومًا <b>4</b> نقرات / <b>638</b> ظهور، 90 يومًا <b>15</b> / <b>1,849</b>، 365 يومًا <b>15</b> / <b>1,877</b>. العالمي: 28 يومًا 18/1,124؛ 90 يومًا 42/3,115. Bing: UNKNOWN. Google: 71 مفهرسة، 17 مجهولة، 2 Blocked by robots at last crawl 2026-12-25 مع robots حالي يسمح.</p><p>الكلمات: 665 صفًا بأدلة (33 P0، 33 P1، 7 P2، 26 P3، 566 UNKNOWN بسبب غياب طلب متحقق)، 42 Quick Win، 43 صف تداخل. رصد 30 استعلامًا سعوديًا عبر Firecrawl: 3 ظهورات للموقع (10، 8، 1) وليست ترتيب Google مؤكدًا.</p><p>معايير القبول: ${Object.entries(S.acceptance).map(([k,v])=>k+': '+v).join(' — ')}. البوابات: ${Object.entries(S.gates).map(([k,v])=>k+': '+v).join(' — ')}.</p><div class="note">لا يوجد DEPLOYED أو INDEXED_BING أو RANKING_OBSERVED مؤكد. نتائج التغييرات الخارجية EXTERNAL_RESULT_UNKNOWN.</div>`;
const cats=[...new Set(DATA.pages.map(p=>p.category))], segs=[...new Set(DATA.pages.map(p=>p.segment))], gs=[...new Set(DATA.pages.map(p=>p.google))];
$('#fcat').append(...cats.map(c=>new Option(c,c))); $('#fseg').append(...segs.map(c=>new Option(c,c))); $('#fg').append(...gs.map(c=>new Option(c,c)));
let psort={k:'sa365',dir:-1};
function renderPages(){const q=$('#q').value.trim(),c=$('#fcat').value,sg=$('#fseg').value,g=$('#fg').value,dec=$('#fdec').value;
 let rows=DATA.pages.filter(p=>(!q||(p.path+p.title+p.primary).includes(q))&&(!c||p.category===c)&&(!sg||p.segment===sg)&&(!g||p.google===g)&&(!dec||(dec==='repair'&&p.repair)||(dec==='external'&&p.externalAction)||(dec==='zero'&&p.zero)));
 rows.sort((a,b)=>{let x=a[psort.k],y=b[psort.k]; if(x==null)x=''; if(y==null)y=''; return (x>y?1:x<y?-1:0)*psort.dir;});
 $('#pageCount').textContent=`عرض ${rows.length} من 90 صفحة`;
 $('#pt tbody').innerHTML=rows.map(p=>`<tr><td><span class="mono">${esc(p.path)}</span><div class="small">${esc(p.title)}</div></td><td>${esc(p.category)}<div class="small">${esc(p.intent)} · ${esc(p.primary)}</div></td><td class="${/Blocked/.test(p.google)?'bad':/unknown/.test(p.google)?'warn':'ok'}">${esc(p.google)}<div class="small">${esc(p.lastCrawl||'')}</div></td><td><span class="pill">${esc(p.segment)}</span></td><td>${p.sa28}</td><td>${p.sa90}</td><td>${p.sa365}</td><td>${p.words}</td><td>${esc(p.causeClass)}<div class="small">${esc(p.cause)}</div></td><td class="small">${esc(p.before)}</td><td class="small">${esc(p.after)}</td></tr>`).join('');}
['#q','#fcat','#fseg','#fg','#fdec'].forEach(s=>$(s).addEventListener('input',renderPages));
document.querySelectorAll('#pt th').forEach(th=>th.onclick=()=>{const k=th.dataset.k; psort.dir=psort.k===k?-psort.dir:-1; psort.k=k; renderPages();});
renderPages();
$('#visibility').innerHTML=`<h3>Google URL Inspection (2026-12-28)</h3><ul>${Object.entries(S.google).map(([k,v])=>`<li>${esc(k)}: <b>${v}</b></li>`).join('')}</ul><h3>Bing</h3><p>UNKNOWN لجميع الصفحات؛ لا وصول موثق إلى Bing Webmaster Tools. لا تُعرض 0%.</p><h3>الشرائح</h3><ul>${Object.entries(S.segments).map(([k,v])=>`<li>${esc(k)}: <b>${v}</b></li>`).join('')}</ul><h3>Saudi vs Global (property totals)</h3><table><tr><th>الفترة</th><th>السعودية</th><th>العالمي</th></tr><tr><td>28d</td><td>${esc(S.gsc_sa_28d)}</td><td>18 clicks / 1,124 impressions</td></tr><tr><td>90d</td><td>${esc(S.gsc_sa_90d)}</td><td>42 / 3,115</td></tr><tr><td>180d/365d</td><td>15 / 1,877</td><td>42 / 3,226</td></tr></table><div class="note">بيانات GSC نهائية حتى 2026-12-25؛ الصفوف لا تساوي إجمالي الخاصية؛ الصدف لأول 365 يوم تتطابق بسبب بداية بيانات الخاصية في 2026-06-29.</div>`;
const causes={}; DATA.pages.forEach(p=>{causes[p.causeClass]=causes[p.causeClass]||[];causes[p.causeClass].push(p)});
$('#roots').innerHTML=Object.entries(causes).map(([k,arr])=>`<h3>${esc(k)} (${arr.length})</h3><ul>${arr.slice(0,15).map(p=>`<li><span class="mono">${esc(p.path)}</span> — ${esc(p.cause)} <span class="small">(${esc(p.confidence)})</span></li>`).join('')}${arr.length>15?`<li>... و${arr.length-15} أخرى</li>`:''}</ul>`).join('')+`<h3>صفحات الظهور الصفري (${S.zero_visibility})</h3><p>السبب ليس واحدًا: 2 حجب robots بآخر زحف، 17 مجهولة، والباقي مفهرسة محليًا بلا ظهور مباشر؛ لا يُساوى غياب صف GSC بانعدام الطلب.</p>`;
const kclass=[...new Set(DATA.keywords.map(k=>k.opportunity_class))]; $('#kclass').append(...kclass.map(c=>new Option(c,c)));
let ksort={k:'sa_impressions_90d',dir:-1};
function renderKw(){const q=$('#kq').value.trim(),c=$('#kclass').value; let rows=DATA.keywords.filter(k=>(!q||(k.keyword+k.owning_page_path).includes(q))&&(!c||k.opportunity_class===c));
 rows.sort((a,b)=>{let x=a[ksort.k],y=b[ksort.k]; if(x==null)x=''; if(y==null)y=''; return (x>y?1:x<y?-1:0)*ksort.dir;}).slice(0,400);
 $('#kt tbody').innerHTML=rows.map(k=>`<tr><td>${esc(k.keyword)}</td><td>${esc(k.keyword_type)}</td><td><span class="mono">${esc(k.owning_page_path||'UNASSIGNED')}</span></td><td>${k.sa_impressions_90d}</td><td>${k.sa_impressions_365d}</td><td>${k.best_sa_average_position??''}</td><td>${k.opportunity_score_100}</td><td>${esc(k.opportunity_class)}</td><td>${k.evidence_completeness_score}</td><td class="small">${esc(k.source_provenance)}</td></tr>`).join('');}
['#kq','#kclass'].forEach(s=>$(s).addEventListener('input',renderKw)); renderKw();
$('#keywords').innerHTML=`<p>إجمالي الكلمات: ${S.keywords}؛ الفئات: ${Object.entries(S.kw_classes).map(([k,v])=>k+': '+v).join('، ')}. Quick Wins: ${S.quick_wins}؛ Cannibalization: ${S.cannibalization}. لا أحجام بحث/KD مختلقة.</p><h3>رصد SERP (Firecrawl — ليس Google SERP مؤكدًا)</h3><table><tr><th>الاستعلام</th><th>ظهور BRIGHTAI</th><th>أعلى 5 نتائج (عناوين/روابط)</th></tr>${DATA.serp.map(s=>`<tr><td>${esc(s.query)}</td><td>${esc(s.brightai)}</td><td class="small">${esc(s.top)}</td></tr>`).join('')}</table><h3>المجموعات الموضوعية</h3><ul>${Object.entries(DATA.clusters).map(([k,v])=>`<li><b>${esc(k)}</b>: ${v.page_count} صفحة — ${esc(v.description)}</li>`).join('')}</ul>`;
$('#fixes').innerHTML=`<h3>التغييرات المحلية</h3><ul>${DATA.beforeAfter.map(c=>`<li><b>${esc(c.url||c.asset)}</b>: ${esc(c.change||c.after_validation||'')} — <span class="ok">${esc(c.status)}</span></li>`).join('')}</ul><h3>Before/After</h3>${DATA.beforeAfter.map(c=>`<div class="panel"><b>${esc(c.url||c.asset)}</b><div class="small">${esc(c.before_content_issue||c.before_issue||'')}</div><div class="small">${esc(c.after_validation)}</div>${c.before_html_sha256?`<div class="small mono">before sha256: ${esc(c.before_html_sha256)}</div><div class="small mono">after sha256: ${c.after_html_sha256}</div>`:''}</div>`).join('')}`;
$('#acceptSummary').innerHTML=`<p>${Object.entries(S.acceptance).map(([k,v])=>`${esc(k)}: <b>${v}</b>`).join(' — ')}</p><p>البوابات: ${Object.entries(S.gates).map(([k,v])=>`${esc(k)}: <b>${v}</b>`).join(' — ')}</p>`;
const asts=[...new Set(DATA.criteria.map(c=>c.status))]; $('#ast').append(...asts.map(c=>new Option(c,c)));
function renderAcc(){const q=$('#aq').value.trim(),st=$('#ast').value; const rows=DATA.criteria.filter(c=>(!q||(c.id+c.expected+c.actual).includes(q))&&(!st||c.status===st));
 $('#at tbody').innerHTML=rows.map(c=>`<tr><td>${esc(c.id)}</td><td>${esc(c.expected)}</td><td>${esc(c.actual)}</td><td class="${c.status==='PASS'?'ok':c.status==='BLOCKED'?'bad':'warn'}">${esc(c.status)}</td><td class="small">${esc((c.evidence||[]).join(', '))}</td><td class="small">${esc(c.limitations)}</td><td class="small">${esc(c.next_action)}</td></tr>`).join('');}
['#aq','#ast'].forEach(s=>$(s).addEventListener('input',renderAcc)); renderAcc();
$('#gt tbody').innerHTML=DATA.gates.map(g=>`<tr><td>${esc(g.gate)}</td><td class="${g.status==='PASS'?'ok':g.status==='BLOCKED'?'bad':'warn'}">${esc(g.status)}</td><td class="small">${esc(g.basis)}</td></tr>`).join('');
$('#blockers').innerHTML=`<h3>قيود خارجية</h3><ul>${DATA.blockers.external.map(b=>`<li><b>${esc(b.id)}</b> ${esc(b.blocker)} — <span class="small">${esc(b.impact)} | إجراء المالك: ${esc(b.owner_action)}</span></li>`).join('')}</ul><h3>قيود/فجوات محلية</h3><ul>${DATA.blockers.local.map(b=>`<li><b>${esc(b.id)}</b> ${esc(b.blocker)} — <span class="small">${esc(b.impact)}</span></li>`).join('')}</ul>`;
</script>
</body></html>"""
html = html.replace('__DATA__', json.dumps(interactive, ensure_ascii=False).replace('</', '<\\/'))
(D / 'SEO-30-INTERACTIVE-REPORT.html').write_text(html, encoding='utf-8')

print('acceptance summary', dict(summary), 'gates', dict(collections.Counter(s for _, s, _ in gates)))
print('files written: acceptance, html, summary sources, changed/owner/mutation')
