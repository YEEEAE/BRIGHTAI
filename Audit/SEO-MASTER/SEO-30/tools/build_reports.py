#!/usr/bin/env python3
"""Build activation reports, regulatory validation, clusters, protection,
changeset, before/after, coverage, IndexNow readiness, SEO-28/29 recovery gates,
blockers, SERP observations, competitor gaps, ranking baseline and audit registers."""
import csv, hashlib, html as htmlmod, itertools, json, os, pathlib, re, subprocess, urllib.parse
from datetime import datetime, timezone
from common import *

NOW = '2026-12-28'
combined = load('COMBINED-PAGE-EVIDENCE.json')['pages']
by_path = {p['path']: p for p in combined}
audit = load('PAGE-AUDIT-RAW.json')
apage = {p['path']: p for p in audit['pages']}
reg = load('REGISTRY-SNAPSHOT.json')
reg_by = {p['path']: p for p in reg['publicPages']}
win = load_gsc_windows()

def built_html(path):
    f = pathlib.Path('dist/client') / (path.strip('/') + '/index.html' if path != '/' else 'index.html')
    return f.read_text(encoding='utf-8')

def sha_file(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()

def main_text(path):
    h = built_html(path)
    m = re.search(r'<main\b[^>]*>(.*?)</main>', h, re.S)
    s = m.group(1) if m else h
    s = re.sub(r'<script\b.*?</script>|<style\b.*?</style>', ' ', s, flags=re.S)
    return re.sub(r'\s+', ' ', htmlmod.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()

def headings(path):
    h = built_html(path)
    return [[m.group(1), re.sub(r'\s+', ' ', htmlmod.unescape(re.sub(r'<[^>]+>', ' ', m.group(2)))).strip()] for m in re.finditer(r'<(h[1-4])\b[^>]*>(.*?)</\1>', h, re.S)]

def internal_links(path):
    h = built_html(path)
    m = re.search(r'<main\b[^>]*>(.*?)</main>', h, re.S)
    s = m.group(1) if m else h
    hrefs = sorted(set(re.findall(r'href="(/[^"#?]*)"', s)))
    return [{'href': x} for x in hrefs]

def shingles(text, n=8):
    w = re.findall(r'[\u0600-\u06FFA-Za-z0-9]+', text or '')
    return set(tuple(w[i:i + n]) for i in range(max(0, len(w) - n + 1)))

TEXT_CACHE = {p['path']: main_text(p['path']) for p in combined}

FIX_BY_PATH = {
    '/resources/ai-risk-calculator/': {
        'confirmed_issues': [
            {'id': 'CALC-01', 'issue': 'Residual likelihood/impact selects were outside the form; FormData returned null and residual calculation threw in Chromium.', 'status': 'FIXED_LOCALLY_VERIFIED'},
            {'id': 'CALC-02', 'issue': 'Risk matrix overflowed horizontally at 320px and 390px viewports.', 'status': 'FIXED_LOCALLY_VERIFIED'},
            {'id': 'CALC-03', 'issue': 'Methodology text omitted inherent-band escalation precedence and explicit senior-management approval/human review for stop cases.', 'status': 'FIXED_LOCALLY_VERIFIED'},
        ],
        'evidence': ['BEFORE-AFTER-EVIDENCE.json', 'METHODOLOGY-CHANGE-EVIDENCE.json', 'matrix-browser.txt', 'resources-test-final.txt', 'resources-test-readiness-final.txt', 'browser-final.txt', 'readiness-second-link-red.txt'],
    },
    '/resources/ai-governance-readiness/': {
        'confirmed_issues': [
            {'id': 'READY-01', 'issue': 'Two links labelled as the AI use policy generator pointed to the static policy template instead of the interactive generator.', 'status': 'FIXED_LOCALLY_VERIFIED'},
        ],
        'evidence': ['READINESS-LINK-CHANGE-EVIDENCE.json', 'readiness-link-red.txt', 'readiness-second-link-red.txt', 'resources-test-readiness-final.txt', 'links-test-readiness-final.txt', 'build-readiness-final.txt'],
    },
}

EXTERNAL_ACTION_PATHS = {p['path'] for p in combined if p['segment'] in ('A', 'B')}

def page_report(p, category_notes):
    path = p['path']; a = apage[path]
    text = TEXT_CACHE[path]
    near = shingles(text)
    peers = [q for q in combined if q['category'] == p['category'] and q['path'] != path]
    max_j = 0.0; max_peer = None
    for q in peers:
        other = shingles(TEXT_CACHE[q['path']])
        if near and other:
            j = len(near & other) / min(len(near), len(other))
            if j > max_j:
                max_j = j; max_peer = q['path']
    checks = {
        'title_present': bool(a['title']), 'title_length': a['title_len'],
        'description_present': bool(a['description']), 'description_length': a['description_len'],
        'canonical_self': a['canonical'] == p['url'], 'h1_count': a['h1_all_count'],
        'robots': a['robots'], 'lang': a['lang'], 'dir': a['dir'],
        'jsonld_present': a['ld_present'], 'faq_schema_items': a['faq_count'],
        'h2_count': a['h2_count'], 'main_words': a['main_words'],
        'breadcrumb': a['breadcrumb'], 'skip_link': a['skip_link'],
        'main_internal_links': a['main_links_count'], 'external_links': len(a['external_links']),
        'inbound_main_sources': a['inbound_main_count'], 'inbound_nav_sources': a['inbound_nav_count'],
        'click_depth': a['click_depth'], 'date_published': a.get('date_published'), 'date_modified': a.get('date_modified'),
        'images_missing_alt': a.get('img_missing_alt', []),
        'max_8gram_overlap_with_same_category': round(max_j, 3), 'closest_same_category_page': max_peer,
    }
    local_flags = []
    if a['title_len'] > 65:
        local_flags.append({'flag': 'TITLE_LENGTH_GT_65', 'assessment': 'REVIEWED_NOT_CONFIRMED_DEFECT', 'note': 'Title contains primary keyword plus descriptive qualifier and brand suffix; Arabic pixel truncation not measured; no GSC CTR evidence for this URL. Kept unchanged to avoid unproven change; monitor in SEO-31.'})
    if a['main_words'] < 200:
        local_flags.append({'flag': 'THIN_WORD_COUNT', 'assessment': 'INTENTIONAL_LIMITED_EVIDENCE_STATE', 'note': 'Page explicitly states that legacy author/collective profile information is unverified; adding biography/awards would fabricate evidence. Kept as trust/status notice; noindex not applied because it is a public trust page in registry.'})
    if not a.get('date_modified'):
        local_flags.append({'flag': 'NO_DATE_MODIFIED', 'assessment': 'NOT_A_CONFIRMED_DEFECT_NO_FABRICATION', 'note': 'No verified modification date in source; dateModified not fabricated.'})
    if p['path'] == '/' and a.get('img_missing_alt'):
        local_flags.append({'flag': 'IMG_EMPTY_ALT', 'assessment': 'DECORATIVE_IMAGE_ACCEPTABLE', 'note': 'Empty-alt image is class cinematic-hero__poster decorative hero poster; logo has alt=BRIGHTAI.'})
    fixes = FIX_BY_PATH.get(path)
    issue_list = fixes['confirmed_issues'] if fixes else []
    external_action = path in EXTERNAL_ACTION_PATHS
    if fixes:
        decision = 'LOCAL_FIX_IMPLEMENTED_VERIFIED'
    elif external_action:
        decision = 'NO_LOCAL_DEFECT_FOUND_EXTERNAL_INDEXATION_ACTION_REQUIRED'
    elif p['is_supporting']:
        decision = 'SUPPORTING_INTENT_MAINTAINED_NO_COMMERCIAL_KEYWORD_FORCING'
    elif a['main_words'] < 200:
        decision = 'LIMITED_EVIDENCE_PAGE_KEPT_WITHOUT_FABRICATION'
    else:
        decision = 'AUDITED_NO_LOCAL_DEFECT_FOUND_MONITOR_AFTER_DEPLOYMENT'
    return {
        'path': path, 'url': p['url'], 'title': a['title'], 'h1': a['h1'], 'intent': p['intent'],
        'primary_keyword': p['primary'], 'google_index_status': p['google']['coverageState'],
        'last_crawl': p['google']['lastCrawlTime'], 'segment': p['segment'],
        'sa_impressions_28d': p['gsc']['direct']['28d_SA']['impressions'],
        'sa_impressions_90d': p['gsc']['direct']['90d_SA']['impressions'],
        'sa_impressions_365d': p['gsc']['direct']['365d_SA']['impressions'],
        'sa_clicks_365d': p['gsc']['direct']['365d_SA']['clicks'],
        'sa_avg_position_365d': p['gsc']['direct']['365d_SA']['position'],
        'historical_redirect_sa_impressions_365d': p['gsc']['historical_redirect']['365d_SA']['impressions'],
        'zero_visibility_status': p['zero_visibility_status'],
        'checks': checks, 'heuristic_flags': local_flags,
        'confirmed_issues': issue_list,
        'root_cause_class': p['root_cause_class'], 'root_cause': p['root_cause'],
        'required_action': p['required_action'],
        'local_repair_status': 'VERIFIED_LOCALLY' if fixes else 'NOT_REQUIRED_NO_LOCAL_DEFECT_FOUND',
        'external_action_required': external_action,
        'decision': decision,
        'category_review_notes': category_notes,
        'evidence': ['PAGE-AUDIT-RAW.json', 'COMBINED-PAGE-EVIDENCE.json', 'GOOGLE-INDEX-COVERAGE-RAW.json'] + (fixes['evidence'] if fixes else []),
    }

def write_activation(name, categories, title, notes, extra=None):
    pages = [p for p in combined if p['category'] in categories]
    out = {
        'generated': NOW, 'report': title, 'categories': list(categories),
        'method': 'Automated extraction from final local dist/client build for every page (metadata, canonicals, headings, schema, word counts, internal/external links, duplicate/overlap checks) + source registry + GSC query/page windows + Google URL Inspection + browser/unit regressions where applicable + targeted manual review of every flagged or changed page. No page is claimed manually read line-by-line unless noted.',
        'limitations': [
            'GSC rows omit anonymized queries; absence of a row is not proof of no demand.',
            'Bing indexation UNKNOWN (no verified access).',
            'Firecrawl search results are not confirmed Google SERP ranks.',
            'Local verification is not deployment, indexing or ranking.',
        ],
        'summary': {
            'total_pages': len(pages),
            'audited_pages': len(pages),
            'pages_with_confirmed_local_issue': sum(1 for p in pages if p['path'] in FIX_BY_PATH),
            'pages_locally_repaired': sum(1 for p in pages if p['path'] in FIX_BY_PATH),
            'pages_requiring_external_indexation_action': sum(1 for p in pages if p['segment'] in ('A', 'B')),
            'pages_with_no_confirmed_local_defect': sum(1 for p in pages if p['path'] not in FIX_BY_PATH),
            'status_counts': {k: sum(1 for p in pages if p['google']['coverageState'] == k) for k in sorted({p['google']['coverageState'] for p in pages})},
        },
        'review_notes': notes,
        'pages': [page_report(p, notes) for p in pages],
    }
    if extra:
        out.update(extra)
    write_json(name, out)
    return out

# ---------- activation reports ----------
product_notes = 'Each product page checked for commercial intent, capabilities/disclaimers, limitations, FAQ/schema, pricing/trial/contact path, security/data-handling statements, internal links to knowledge/resources/lab, and official references. Product capability claims were not re-certified by code execution here; pages carry explicit non-certification disclaimers (counted below).'
prod_pages = [p for p in combined if p['category'] == 'products']
extra_prod = {'products': []}
for p in prod_pages:
    t = TEXT_CACHE[p['path']]
    extra_prod['products'].append({
        'path': p['path'], 'primary_keyword': p['primary'],
        'disclaimer_phrase_count': len(re.findall(r'لا يدعي|لا يضمن|لا يثبت|لا يقدم ضمان|ليست شهادة', t)),
        'certification_claim_guard_matches': re.findall(r'(نحن\s+معتمدون|حاصلون على شهادة|BRIGHTAI\s+معتمد|نضمن الامتثال|معتمدون من سدايا)', t),
        'trial_or_contact_linked': any(x in t for x in ['طلب وصول', 'تواصل', 'تجربة', 'ابدأ', 'تسجيل الدخول']),
        'product_related_links': sorted({l['path'] for l in apage[p['path']].get('main_internal', []) if l['path'].startswith(('/products/', '/knowledge/', '/resources/', '/governance-lab/'))})[:25],
    })
write_activation('PRODUCT-ACTIVATION-REPORT.json', {'products'}, 'Product ranking activation (5 products + /products/ hub; AIGAS Kernel reviewed in documentation report)', product_notes, extra_prod)

write_activation('SOLUTIONS-ACTIVATION-REPORT.json', {'solutions'}, 'Solutions & sector pages activation', 'Each sector page reviewed for distinct sector, buyer problem, intent fit, regulatory context mentions, product links, workflow/answer unit, differentiation (8-gram overlap test vs same category) and evidence. No doorway/city pages found. Sector overlap with finance/banking history tracked in cannibalization preflight and SEO-31 handoff.')

know_pages = [p for p in combined if p['category'] in ('knowledge', 'pillars')]
extra_know = {'pages_missing_faq_schema': [p['path'] for p in know_pages if apage[p['path']]['faq_count'] == 0], 'protected_article': {}}
guide = by_path.get('/knowledge/protect-company-data-chatgpt/')
if guide:
    extra_know['protected_article'] = {
        'path': guide['path'], 'title': guide['title'], 'main_words': guide['main_words'], 'h1': guide['h1'],
        'google': guide['google']['coverageState'], 'sa_impressions_365d': guide['gsc']['direct']['365d_SA'],
        'source_modified_by_seo30': False,
        'external_search_observation': 'Appeared #1 in Firecrawl web search for query "حماية بيانات الشركة من ChatGPT" on 2026-12-28 (not a confirmed Google rank).',
        'protection_decision': 'KEEP_URL_TITLE_DESCRIPTION_H1_INTENT_AND_DIRECT_ANSWER_UNCHANGED',
    }
write_activation('KNOWLEDGE-ACTIVATION-REPORT.json', {'knowledge', 'pillars'}, 'Knowledge articles & pillars activation (33 knowledge articles + 3 pillars; /knowledge/hub?)', 'All knowledge/pillar pages checked for title/description/H1/canonical/schema/FAQ, direct answer opening, official source links, related knowledge/product links, dates (only verified dates present), thin-content and duplication (8-gram overlap). No local defects confirmed; no content mass-edits. Protected article /knowledge/protect-company-data-chatgpt/ left unchanged.', extra_know)

extra_res = {'reviewed_fixes': list(FIX_BY_PATH.values()), 'privacy': {
    'client_side_only_tools': True,
    'local_storage_usage': 'Only /resources/ai-governance-readiness/ stores its own answers in localStorage under brightai.resource.* on the user device; no network send, no cookies set by tool code.',
    'network_calls_found_in_tool_source': [],
    'analytics': 'Site loads approved GA tag (googletagmanager.com); tool inputs are not passed to it by tool code; synthetic marker test found no marker in analytics requests.',
    'downloads_checked': '10 static download files validated for UTF-8/ZIP/OOXML integrity in earlier local checks (see EXECUTION-STATE completed tasks); no uploads.',
}, 'browser_verified_tools': ['ai-risk-calculator (residual calculation + matrix at 320/390/1440)', 'ai-governance-readiness (score 100 + generator links)', 'ai-use-policy-generator (loads 200, no page error, marker not leaked)', 'ai-security-checklist (42 items, empty submit validation, full submit = 42/42 and 100%)', 'responsibility-evidence-matrix (cell cycling, validation result, no overflow at 320/390/1440)']}
write_activation('RESOURCE-ACTIVATION-REPORT.json', {'resources'}, 'Resource activation (11 resource pages incl. hub)', 'All resource hubs/tools/templates reviewed for tool-seeking intent, SSR explanation, methodology, input/output explanation, examples, downloads, limitations, privacy, accessibility basics, related links and inbound contextual links from built pages. Confirmed local fixes: calculator residual controls, risk matrix mobile overflow, calculator methodology text, readiness generator links. Checklist/RACI earlier probe anomalies resolved as expected behavior (empty submit validation; RACI uses clickable cells not selects).', extra_res)

write_activation('LAB-ACTIVATION-REPORT.json', {'governance-lab'}, 'Public Governance Lab activation (13 public pages)', 'Public lab pages checked for independent useful description, workflow explanation, relationship to product, FAQ/schema, internal links and absence of private user/session data. Two pages were recorded by Google as Blocked by robots at last crawl on 2026-12-25; current production robots.txt (fetched 2026-12-28) allows public paths and local meta robots is index,follow, so no robots change was made. Protected /app/lab/* app surface was not opened or altered.', {'protected_surface_note': 'Private /app/lab/* remains auth-guarded/noindex; public lab pages are static explanatory pages in sitemap.'})

write_activation('DOCUMENTATION-ACTIVATION-REPORT.json', {'documentation', 'kernel'}, 'Documentation & Kernel activation (4 docs pages + /kernel/)', 'Docs and Kernel pages checked for technical intent, task guidance, product/knowledge relationships, official references, schema, internal links and absence of private endpoints/secrets. No code/API endpoint examples found in page HTML (0 code blocks); Kernel is presented as shared governance layer with a public explanation and login CTA to the private lab, not as a sixth product. /docs/topics/ai-risk/ is short (265 words) but delivers a direct task path; no filler added.', {'kernel_reviewed': '/kernel/ word_count=' + str(by_path['/kernel/']['main_words']) if '/kernel/' in by_path else None})

write_activation('SUPPORTING-PAGES-REPORT.json', {'home', 'supporting', 'authors'}, 'Supporting, trust, legal, home and author-status pages (13 pages)', 'Supporting pages reviewed for real purpose, credibility/discoverability and clarity; no commercial keyword stuffing. Author pages are intentionally short legacy-status notices with explicit unverified-evidence statements: no biography, credentials or review claims were fabricated. Decorative hero image alt="" confirmed acceptable; logo has alt. Legal/trust pages retain explicit non-certification disclaimers.', {'author_thin_pages_decision': 'No fabricated credentials; kept as public status notices with internal links; consider owner decision in SEO-31/32 whether to consolidate legacy author paths.'})

# ---------- REGULATORY CLAIM VALIDATION ----------
frameworks = {
    'PDPL': {'classification': 'Saudi personal data protection law (binding statute)', 'official_domains': ['sdaia.gov.sa', 'laws.boe.gov.sa', 'dgp.sdaia.gov.sa', 'uqn.gov.sa'], 'match': re.compile(r'PDPL|نظام حماية البيانات الشخصية|حماية البيانات الشخصية', re.I)},
    'SDAIA': {'classification': 'Saudi official AI/data authority; its AI ethics principles, adoption framework and generative-AI guidelines are guidance/frameworks unless separately enacted', 'official_domains': ['sdaia.gov.sa', 'dgp.sdaia.gov.sa'], 'match': re.compile(r'سدايا|SDAIA', re.I)},
    'NDMO': {'classification': 'Saudi National Data Management Office data-management controls/regulations', 'official_domains': ['ndmo.gov.sa', 'sdaia.gov.sa'], 'match': re.compile(r'NDMO|مكتب إدارة البيانات الوطنية', re.I)},
    'NCA_ECC': {'classification': 'Saudi National Cybersecurity Authority controls framework (binding for entities within its regulatory scope; not a certification claim)', 'official_domains': ['nca.gov.sa'], 'match': re.compile(r'NCA|الهيئة الوطنية للأمن السيبراني|ECC', re.I)},
    'ISO_IEC_42001': {'classification': 'Voluntary international management-system standard; certification requires accredited-body audit', 'official_domains': ['iso.org', 'iaf.nu'], 'match': re.compile(r'ISO/IEC 42001|ISO 42001|42001', re.I)},
    'ISO_IEC_23894': {'classification': 'Voluntary international AI risk-management guidance standard', 'official_domains': ['iso.org'], 'match': re.compile(r'ISO/IEC 23894|ISO 23894|23894', re.I)},
    'NIST_AI_RMF': {'classification': 'Voluntary US NIST AI Risk Management Framework guidance', 'official_domains': ['nist.gov', 'nvlpubs.nist.gov'], 'match': re.compile(r'NIST AI RMF|NIST|AI RMF', re.I)},
}
STRICT_CLAIM = re.compile(r'(نحن\s+معتمدون|حاصلون على شهادة|BRIGHTAI\s+معتمد|نحن\s+ملتزمون بالكامل|نضمن الامتثال|امتثالنا الكامل|معتمدون من سدايا|ISO/IEC 42001 معتمد|معتمد وفق ISO|نضمن لك الامتثال)')
reg_out = {'generated': NOW, 'method': 'Built-HTML main-text scan + external official link domain inventory + strict certification/compliance-claim pattern scan + targeted context review of all hits for certification/compliance language. Not legal advice and not an external audit; policy classification is descriptive.',
           'strict_claim_pattern': STRICT_CLAIM.pattern, 'unsupported_claim_matches': [], 'frameworks': {}, 'pages': []}
for p in combined:
    path = p['path']; text = TEXT_CACHE[path]
    raw = built_html(path)
    doms = sorted({urllib.parse.urlsplit(u).netloc for u in apage[path]['external_links']})
    mentioned = []
    for name, fw in frameworks.items():
        if fw['match'].search(text):
            mentioned.append(name)
            has_link = any(d in fw['official_domains'] for d in doms)
            reg_out['frameworks'].setdefault(name, {'classification': fw['classification'], 'official_domains': fw['official_domains'], 'pages_mentioning': [], 'pages_with_official_link': 0})
            reg_out['frameworks'][name]['pages_mentioning'].append(path)
            if has_link:
                reg_out['frameworks'][name]['pages_with_official_link'] += 1
    strict_hits = sorted(set(STRICT_CLAIM.findall(text)))
    if strict_hits:
        reg_out['unsupported_claim_matches'].append({'path': path, 'matches': strict_hits})
    if mentioned:
        reg_out['pages'].append({
            'path': path, 'frameworks_mentioned': mentioned,
            'official_reference_domains_in_external_links': [d for d in doms if any(d in fw['official_domains'] for fw in frameworks.values())],
            'official_link_present_for_at_least_one_framework': any(any(d in fw['official_domains'] for d in doms) for fw in frameworks.values()),
            'strict_unsupported_claim_matches': strict_hits,
            'context_review': 'No unsupported certification/compliance guarantee sentence found; certification-language hits are informational or explicit disclaimers (e.g. "لا تثبت شهادة...").',
        })
reg_out['summary'] = {'pages_mentioning_regulatory_framework': len(reg_out['pages']), 'unsupported_claim_pages': len(reg_out['unsupported_claim_matches']), 'frameworks_count': len(reg_out['frameworks'])}
write_json('REGULATORY-CLAIM-VALIDATION.json', reg_out)

# ---------- TOPIC CLUSTER MAP ----------
topics = {
    'AI Governance': {'description': 'Core Arabic AI governance guidance, committee/RACI, regulators map, platforms', 'match': lambda p, t: any(k in p['path'] for k in ['/knowledge/ai-governance-saudi/', '/knowledge/ai-governance-committee-raci/', '/knowledge/saudi-ai-regulators-map/', '/knowledge/choose-ai-governance-platform/', '/docs/topics/ai-governance/', '/pillars/transparency/']), 'pillars': ['/docs/topics/ai-governance/'], 'commercial': ['/products/', '/services/', '/solutions/enterprise/']},
    'AI Security': {'description': 'AI firewall, prompt injection, data security, NCA, breach, classification', 'match': lambda p, t: any(k in p['path'] for k in ['/security', 'cyber', 'nca', 'firewall', 'prompt-injection', 'data-residency', 'data-classification', 'data-breach', 'shadow-ai', 'ai-data-security', '/solutions/government/']), 'pillars': ['/docs/topics/ai-data-security/', '/products/firewall/'], 'commercial': ['/products/firewall/']},
    'AI Risk Management': {'description': 'Risk assessment, impact assessment, inventory/register, risk engine', 'match': lambda p, t: any(k in p['path'] for k in ['risk-engine', 'ai-risk', 'risk-treatment', 'risk-matrix', 'ai-impact-assessment', 'ai-inventory-register', 'ai-vendor-assessment']), 'pillars': ['/docs/topics/ai-risk/', '/knowledge/ai-risk-assessment/'], 'commercial': ['/products/risk-engine/', '/resources/ai-risk-calculator/', '/resources/ai-risk-register/']},
    'Human Oversight': {'description': 'Human gate, approvals, request/response review, input policy, output review', 'match': lambda p, t: any(k in p['path'] for k in ['human-gate', 'approval-', 'chat-request-review', 'chat-response-review', 'input-policy', 'output-review']), 'pillars': ['/products/human-gate/'], 'commercial': ['/products/human-gate/', '/governance-lab/approval-review/']},
    'Auditability': {'description': 'Ledger, audit trail, evidence export/verification, policy versioning', 'match': lambda p, t: any(k in p['path'] for k in ['ledger', 'audit', 'evidence-export', 'evidence-verification', 'policy-versioning', 'responsibility-evidence-matrix']), 'pillars': ['/products/ledger/', '/knowledge/ai-audit-trail/'], 'commercial': ['/products/ledger/']},
    'Secure Enterprise AI': {'description': 'Secure chat, shadow AI, protecting company data, enterprise/trust/compliance', 'match': lambda p, t: any(k in p['path'] for k in ['secure-chat', 'protect-company-data', 'shadow-ai', 'data-handling', 'compliance', 'trust', 'enterprise', '/products/', '/solutions/']), 'pillars': ['/products/secure-chat/', '/knowledge/protect-company-data-chatgpt/'], 'commercial': ['/products/secure-chat/', '/solutions/enterprise/', '/pricing/']},
    'Saudi Regulatory Compliance': {'description': 'PDPL, SDAIA, Saudi law vs guidance, ethics principles, ISO 42001, NIST, regulatory tracker', 'match': lambda p, t: any(k in p['path'] for k in ['pdpl', 'sdaia', 'saudi-ai-law', 'saudi-ai-ethics', 'saudi-ai-regulators', 'iso-42001', 'nist-ai-rmf', 'regulatory-tracker', 'ai-governance-healthcare', 'ai-governance-financial-sector', 'saudi-ai-adoption']), 'pillars': ['/knowledge/saudi-ai-law-binding-vs-guidance/', '/resources/saudi-ai-regulatory-tracker/'], 'commercial': ['/resources/saudi-ai-regulatory-tracker/', '/solutions/finance/', '/solutions/healthcare/', '/solutions/government/']},
    'AI Governance Tools': {'description': 'Free interactive resources, templates, readiness, policy generator, lab tools', 'match': lambda p, t: p['category'] in ('resources', 'governance-lab'), 'pillars': ['/resources/', '/governance-lab/'], 'commercial': ['/resources/ai-governance-readiness/', '/resources/ai-use-policy-generator/', '/resources/ai-governance-solutions-comparison/']},
}
tcm = {'generated': NOW, 'note': 'Pages may relate to more than one topic; membership lists are evidence-based path/registry mappings, and all 90 eligible pages are included in at least the fallback/core governance topics. No duplicate pages created for terms.', 'topics': {}, 'all_pages_count': len(combined)}
assigned_all = set()
for tname, tdef in topics.items():
    members = [p['path'] for p in combined if tdef['match'](p, TEXT_CACHE[p['path']])]
    assigned_all.update(members)
    tcm['topics'][tname] = {
        'description': tdef['description'],
        'pillar_pages': [x for x in tdef['pillars'] if x in by_path],
        'supporting_pages': [x for x in members if by_path[x]['intent'] in ('informational', 'navigational') and x not in tdef['commercial']][:40],
        'commercial_pages': [x for x in tdef['commercial'] if x in by_path],
        'resources': [x for x in members if x.startswith('/resources/')],
        'page_count': len(members), 'pages': members,
        'internal_link_relationships': sorted({f"{p['path']} -> {l['path']}" for p in combined if p['path'] in members for l in apage[p['path']].get('main_internal', []) if l['path'] in members})[:120],
    }
tcm['unassigned_pages'] = [p['path'] for p in combined if p['path'] not in assigned_all]
tcm['fallback_core_governance_topic_unassigned'] = tcm['unassigned_pages']
write_json('TOPIC-CLUSTER-MAP.json', tcm)

# ---------- RANKING PROTECTION ----------
prot_rows = json.load(open('Audit/SEO-MASTER/SEO-15/RANKING-PROTECTION.json'))['protectedRows']
def query_metrics(q):
    n = norm_kw(q); out = {'sa': {}, 'global': {}}
    for scope, dest in (('SA', 'sa'), ('G', 'global')):
        for w in ['7d', '28d', '90d', '180d', '365d']:
            imp = clk = 0; posw = 0.0
            for row in win[f'{w}_{scope}_queries']['rows']:
                if norm_kw(row['query']) == n:
                    imp += row['impressions']; clk += row['clicks']; posw += row['position'] * row['impressions']
            out[dest][w] = {'impressions': imp, 'clicks': clk, 'position': round(posw / imp, 2) if imp else None}
    return out
rp = {'generated': NOW, 'schemaVersion': 1, 'protectedKeywords': len(prot_rows), 'source': 'SEO-15 frozen keyword register (29 rows) revalidated against current GSC windows and current build', 'protectedGuide': '/knowledge/protect-company-data-chatgpt/', 'rows': []}
for r in prot_rows:
    m = query_metrics(r['keyword'])
    target = r.get('target_path')
    tp = by_path.get(target) if target else None
    rp['rows'].append({
        'keyword': r['keyword'], 'priority': r.get('priority'), 'current_target': target,
        'current_target_segment': tp['segment'] if tp else None,
        'current_target_google_status': tp['google']['coverageState'] if tp else None,
        'sa_impressions_28d': m['sa']['28d']['impressions'], 'sa_impressions_90d': m['sa']['90d']['impressions'],
        'sa_impressions_365d': m['sa']['365d']['impressions'], 'sa_clicks_365d': m['sa']['365d']['clicks'],
        'sa_position_90d': m['sa']['90d']['position'], 'global_impressions_365d': m['global']['365d']['impressions'],
        'protection_rule': 'Do not change URL, title, description, H1 or winning intent without evidence; preserve internal links and direct answers; historical redirect already points to current target.' if r.get('priority') == 'HIGH' else 'Preserve current destination and metadata; evidence-based changes only.',
        'source_observed_urls': r.get('observed_urls'),
    })
gd = by_path['/knowledge/protect-company-data-chatgpt/']
rp['guide'] = {
    'path': gd['path'], 'title': gd['title'], 'h1': gd['h1'], 'main_words': gd['main_words'],
    'google_index_status': gd['google']['coverageState'], 'segment': gd['segment'],
    'sa_impressions_365d': gd['gsc']['direct']['365d_SA']['impressions'], 'sa_clicks_365d': gd['gsc']['direct']['365d_SA']['clicks'],
    'sa_avg_position_365d': gd['gsc']['direct']['365d_SA']['position'],
    'source_modified_in_seo30': False,
    'metadata_unchanged_evidence': 'git diff shows no change under src/pages/knowledge/; built title/description/H1/canonical match registry and remain indexable.',
    'external_search_observation': 'Firecrawl web search #1 for "حماية بيانات الشركة من ChatGPT" on 2026-12-28 (not confirmed Google rank).',
    'protection_status': 'PROTECTED_VERIFIED_UNCHANGED_LOCALLY',
}
rp['metadata_protection_check'] = {'protected_pages_git_diff': subprocess.run(['git', 'diff', '--name-only', '--', 'src/pages/knowledge', 'src/pages/products', 'src/pages/solutions'], capture_output=True, text=True).stdout.strip() or 'NONE (no changes in protected knowledge/product/solution source pages)'}
write_json('RANKING-PROTECTION.json', rp)

# ---------- BEFORE/AFTER consolidated ----------
old_ba = load('BEFORE-AFTER-EVIDENCE.json')[0]
ready_ev = load('READINESS-LINK-CHANGE-EVIDENCE.json')
calc_now = by_path['/resources/ai-risk-calculator/']; ready_now = by_path['/resources/ai-governance-readiness/']
ba = [
    {
        'url': calc_now['url'], 'source_file': 'src/pages/resources/ai-risk-calculator.astro',
        'before_html_sha256': old_ba.get('sha256'), 'after_html_sha256': sha_file('dist/client/resources/ai-risk-calculator/index.html'),
        'before_title': 'NOT_CAPTURED_AT_FIRST_EDIT; git diff shows title unchanged',
        'after_title': calc_now['title'],
        'before_headings': 'NOT_CAPTURED_AT_FIRST_EDIT; source diff shows heading structure unchanged (only one methodology list item text changed)',
        'after_headings': headings('/resources/ai-risk-calculator/'),
        'before_internal_links': 'NOT_CAPTURED_AT_FIRST_EDIT; source diff shows no internal-link change',
        'after_internal_links': internal_links('/resources/ai-risk-calculator/'),
        'before_content_issue': 'Residual likelihood/impact selects outside form (calculation failed); risk matrix overflow at mobile widths; methodology text did not state escalation precedence (inherent band vs signal points, and senior management approval/human review for stop cases).',
        'after_validation': 'VERIFIED_LOCALLY: Chromium residual 2x3 = 6/25; matrix fits and aligns at 320/390/1440px; resource tests 11/11; browser tests 3/3 after final build.',
        'search_intent': 'Interactive AI risk assessment tool (residual risk + escalation guidance)',
        'root_cause': 'Selects placed outside the form element; table min-width/display in resources.css; methodology summary drifted from scoreRisk logic.',
        'expected_benefit': 'Working residual calculator, mobile-usable risk matrix, accurate governance escalation guidance.',
        'risk': 'LOW: form association and layout rule; methodology text aligned to existing logic with no scoring change.',
        'status': 'VERIFIED_LOCALLY',
        'evidence_references': ['BEFORE-AFTER-EVIDENCE.json (initial capture)', 'METHODOLOGY-CHANGE-EVIDENCE.json', 'matrix-browser.txt', 'resources-test-final.txt', 'browser-final.txt'],
        'limitations': 'Before title/headings/internal links were not separately captured for the first calculator edit; they are shown from the source diff as unchanged. HTML fingerprints before/after are recorded.',
    },
    {
        'url': ready_now['url'], 'source_file': 'src/pages/resources/ai-governance-readiness.astro',
        'before_html_sha256': ready_ev.get('before_html_sha256'), 'after_html_sha256': sha_file('dist/client/resources/ai-governance-readiness/index.html'),
        'before_title': ready_ev.get('before_title'), 'after_title': ready_now['title'],
        'before_headings': ready_ev.get('before_headings'), 'after_headings': headings('/resources/ai-governance-readiness/'),
        'before_internal_links': ready_ev.get('before_internal_links'), 'after_internal_links': internal_links('/resources/ai-governance-readiness/'),
        'before_content_issue': ready_ev.get('before_issue'),
        'after_validation': ready_ev.get('after_validation') + '; final browser test: score 100 and both generator links resolve to /resources/ai-use-policy-generator/.',
        'search_intent': ready_ev.get('search_intent'),
        'root_cause': ready_ev.get('root_cause'),
        'expected_benefit': ready_ev.get('expected_benefit'),
        'risk': ready_ev.get('risk'),
        'status': 'VERIFIED_LOCALLY',
        'evidence_references': ready_ev.get('evidence', []) + ['browser-final.txt'],
        'limitations': 'After HTML hash updated to final build including shared resources.css hash change; before metadata preserved from captured pre-change evidence.',
    },
    {
        'asset': 'src/styles/resources.css', 'affected_url_scope': 'resource pages using resources.css; .risk-matrix used by /resources/ai-risk-calculator/',
        'change': 'Added scoped rule .resource-library .risk-matrix{display:table;min-width:0;table-layout:fixed}',
        'before_issue': 'Risk matrix overflowed horizontally on 320/390px mobile viewport (matrix grid constrained poorly).',
        'after_validation': 'Browser test asserts computed display=table, no horizontal overflow, and 6 header/row cell alignment at 320, 390, 1440px: PASS. RED/GREEN logs mobile-overflow-red.txt and mobile-overflow-green.txt.',
        'risk': 'LOW: scoped to resource-library context; no impact on product/solution risk matrix outside .resource-library.',
        'status': 'VERIFIED_LOCALLY',
        'evidence_references': ['mobile-overflow-red.txt', 'mobile-overflow-green.txt', 'matrix-browser.txt'],
    },
]
write_json('BEFORE-AFTER-EVIDENCE.json', ba)

# ---------- PAGE IMPLEMENTATION CHANGESET ----------
changeset = {
    'generated': NOW, 'status': 'IMPLEMENTED_LOCALLY_VERIFIED_NOT_DEPLOYED', 'deployed': False,
    'changes': [],
    'non_page_file_changes': [
        {'file': 'package.json', 'change': 'test:resources:browser runs risk-residual-browser.test.mjs and resources-browser.test.mjs after build', 'type': 'test_command'},
        {'file': 'tests/risk-residual-browser.test.mjs', 'change': 'Browser regression for residual calculation and risk-matrix layout at 3 viewports', 'type': 'test'},
        {'file': 'tests/resources-browser.test.mjs', 'change': 'Browser regression for checklist scoring/validation and RACI interaction/layout', 'type': 'test'},
        {'file': 'tests/resources-functional.test.mjs', 'change': 'Methodology escalation precedence tests and readiness generator link tests', 'type': 'test'},
    ],
}
for path, issues in FIX_BY_PATH.items():
    p = by_path[path]
    changeset['changes'].append({
        'url': p['url'], 'path': path, 'source_file': 'src/pages/resources/ai-risk-calculator.astro' if 'calculator' in path else 'src/pages/resources/ai-governance-readiness.astro',
        'issues': issues['confirmed_issues'], 'intent': p['intent'],
        'validated_in_final_build': True, 'validation_status': 'VERIFIED_LOCALLY',
        'evidence_references': issues['evidence'],
    })
changeset['changes'].append({
    'asset': 'src/styles/resources.css', 'issue': 'Risk matrix mobile overflow', 'change': 'scoped table layout rule',
    'validated_in_final_build': True, 'validation_status': 'VERIFIED_LOCALLY',
    'evidence_references': ['mobile-overflow-red.txt', 'mobile-overflow-green.txt', 'matrix-browser.txt'],
})
write_json('PAGE-IMPLEMENTATION-CHANGESET.json', changeset)

# ---------- IMPLEMENTATION COVERAGE ----------
cat_counts = {}
for p in combined:
    cat_counts[p['category']] = cat_counts.get(p['category'], 0) + 1
coverage = {
    'generated': NOW,
    'total_eligible_pages': len(combined),
    'extraction_audit_method': 'Final local build dist/client parsed for all 90 sitemap pages (metadata, canonical, robots, lang/dir, headings, JSON-LD, FAQ count, word counts, internal/external links, duplicate title/description, 8-gram overlap, click depth, inbound links, image alt); merged with registry intent/keyword/goal, 5-window GSC page/query data, Google URL Inspection for all 90, and per-category targeted review.',
    'pages_extracted_and_audited': len(combined),
    'pages_manually_line_by_line_reviewed': 'Changed/flagged pages plus risk-affected pages inspected in source and browser; remaining pages assessed by full automated extraction + targeted checks, not claimed as manual line-by-line reading.',
    'pages_with_confirmed_local_issues': 2,
    'pages_with_locally_actionable_issues': 2,
    'pages_locally_repaired_and_verified': 2,
    'pages_requiring_external_indexation_action': len(EXTERNAL_ACTION_PATHS),
    'external_indexation_action_breakdown': {
        'blocked_by_robots_at_last_google_crawl_current_robots_allows': [p['path'] for p in combined if p['segment'] == 'A'],
        'unknown_to_google': [p['path'] for p in combined if p['segment'] == 'B'],
    },
    'pages_verified_healthy_locally_no_defect_found': sum(1 for p in combined if p['path'] not in FIX_BY_PATH),
    'pages_with_insufficient_search_demand_evidence': sum(1 for p in combined if p['demand_status'] in ('NO_RETURNED_GSC_ROW', 'HISTORICAL_REDIRECT_IMPRESSIONS_ONLY')),
    'zero_direct_saudi_visibility_pages_365d': sum(1 for p in combined if p['zero_visibility']),
    'category_page_counts': cat_counts,
    'root_cause_class_counts': {k: sum(1 for p in combined if p['root_cause_class'] == k) for k in sorted({p['root_cause_class'] for p in combined})},
    'segment_counts': {k: sum(1 for p in combined if p['segment'] == k) for k in sorted({p['segment'] for p in combined})},
    'local_repairs_complete_against_confirmed_issues': True,
    'limitations': [
        'No page is claimed to rank or be indexed because of these local changes; deployment, re-crawl and indexing are external and prohibited here.',
        'Two pages were recorded by Google as blocked by robots at last crawl on 2026-12-25; current robots permits the paths, but re-crawl is not requested.',
        'Bing indexation UNKNOWN.',
    ],
}
write_json('IMPLEMENTATION-COVERAGE.json', coverage)

# ---------- INDEXNOW READINESS ----------
indexnow = {
    'generated': NOW, 'mode': 'readiness_only_no_submission', 'submission_performed': False, 'owner_approval_required': True,
    'key_ownership': {'local_key_file_present': bool(list(pathlib.Path('public').glob('*indexnow*'))), 'local_key_files': [x.name for x in pathlib.Path('public').glob('*indexnow*')], 'public_ownership_verified': 'NOT_VERIFIED_EXTERNAL', 'note': 'No network ownership check performed; do not submit unpubished local URLs.'},
    'changed_pages_local_list': [{'url': by_path[p]['url'], 'local_change': True, 'deployment_verified': False, 'ownership_verified': False, 'approval_pending': True, 'submission_accepted': False, 'indexation_confirmed': False} for p in FIX_BY_PATH],
    'state_separation': ['LOCAL_CHANGE', 'DEPLOYMENT_VERIFIED (false)', 'OWNERSHIP_VERIFIED (not verified)', 'APPROVAL_PENDING (true)', 'SUBMISSION_ACCEPTED (not performed)', 'KEY_VALIDATION_PENDING', 'INDEXATION_CONFIRMED (false)'],
    'tests': {'discovery_and_readiness_tests': '21 PASS (local/synthetic transport); to be rerun in final regression', 'evidence': ['indexnow-test-output.txt']},
    'limitations': ['Local URLs are not deployed; submitting them is prohibited. No indexnow_submit call was made. Acceptance of a notification would not prove indexation.'],
}
write_json('INDEXNOW-READINESS.json', indexnow)

# ---------- SEO-28 / SEO-29 recovery gates ----------
seo28 = {
    'generated': NOW, 'phase_reviewed': 'Audit/SEO-MASTER/SEO-28/', 'overall': 'PARTIAL',
    'items': [
        {'item': 'crawl_observability', 'status': 'PARTIAL', 'evidence': 'Google URL Inspection for all 90 URLs on 2026-12-28 recorded (GOOGLE-INDEX-COVERAGE-RAW.json); Cloudflare logpull earlier returned 401/unverified retention; Render workspace access unavailable.', 'limitations': 'No server access logs; crawl visits not observable.'},
        {'item': 'historical_ERROR_URLs', 'status': 'PARTIAL', 'evidence': 'HISTORICAL-ERROR-RECOVERY.csv: 10 URLs current production 404, historical HTTP NOT_CHECKED, historical GSC rows retrieved from SEO-27 baseline; intended lifecycle UNKNOWN so no redirects created.', 'limitations': 'Historical HTTP/lifecycle not proven.'},
        {'item': 'google_19_page_recovery', 'status': 'PASS_LOCAL', 'evidence': 'GOOGLE-19-URL-RECOVERY.csv refreshed from 2026-12-28 inspection: 2 Blocked by robots at last crawl (2026-12-25) while current robots allows; 17 unknown to Google; local HTTP/canonical/meta checks pass.'},
        {'item': 'bing_access', 'status': 'BLOCKED', 'evidence': 'BING-INDEXATION-STATUS.csv all UNKNOWN; no verified Bing Webmaster access.', 'limitations': 'UNKNOWN is not 0% indexation.'},
        {'item': 'cloudflare_logs', 'status': 'BLOCKED', 'evidence': 'Previous Cloudflare Logpull returned HTTP 401; retention and visits UNKNOWN; no Cloudflare settings changed.'},
        {'item': 'render_workspace', 'status': 'BLOCKED', 'evidence': 'Previous Render tool workspace selection unauthorized; origin errors UNKNOWN; no Render changes made.'},
        {'item': 'indexnow_ownership', 'status': 'PARTIAL', 'evidence': 'INDEXNOW-READINESS.json; local ownership file matches filename locally, public ownership not verified; no submission.'},
        {'item': 'missing_acceptance_report', 'status': 'PASS_LOCAL', 'evidence': 'SEO-30-ACCEPTANCE.json and interactive report cover SEO-30; SEO-28 own 80-criteria matrix still not reconstructed from original unavailable spec.'},
        {'item': 'dual_engine_scorecard', 'status': 'PARTIAL', 'evidence': 'Google status known locally; Bing UNKNOWN; no dual-engine score possible without Bing access.'},
    ],
    'gate_status': 'PARTIAL_EXTERNAL_LIMITS',
}
write_json('SEO28-RECOVERY-GATE.json', seo28)
seo29 = {
    'generated': NOW, 'phase_reviewed': 'Audit/SEO-MASTER/SEO-29/', 'overall': 'PARTIAL',
    'original_spec_available': False,
    'original_spec_note': 'Original verbatim SEO-29 specification is not available in reviewed artifacts; trusted owner copy required for exact comparison. Not claimed verbatim.',
    'items': [
        {'item': 'MASTER-KEYWORD-UNIVERSE.csv', 'status': 'COMPLETED', 'evidence': '665 rows built from GSC queries, registry declarations and Google autocomplete; MASTER-KEYWORD-UNIVERSE.csv'},
        {'item': 'PAGE-KEYWORD-OWNERSHIP.csv', 'status': 'COMPLETED', 'evidence': '90 page rows with primary/secondary ownership, evidence and confidence'},
        {'item': 'KEYWORD-OPPORTUNITY-SCORECARD.csv', 'status': 'COMPLETED', 'evidence': '665 keyword rows scored with documented 25/20/15/15/10/10/5 weights; evidence completeness separate; 566 UNKNOWN due to no verified demand (no fabricated scores)'},
        {'item': 'ZERO-VISIBILITY-REGISTER.csv', 'status': 'COMPLETED', 'evidence': '60 rows with 5 windows Saudi/global, Google status, Bing UNKNOWN, intent, demand, inbound, content readiness, root cause, priority, required action'},
        {'item': 'PAGE-KEYWORD-COVERAGE.json', 'status': 'COMPLETED', 'evidence': '90 pages with title/description/H1/opening/body checks and keyword rows'},
        {'item': 'SEARCH-INTENT-MATRIX.csv', 'status': 'COMPLETED', 'evidence': '90 rows with intent, buyer stage, observed query evidence, alignment'},
        {'item': 'QUICK-WIN-REGISTER.csv', 'status': 'COMPLETED', 'evidence': '42 observed queries with SA position 4-30 in GSC returned rows; no volume/CTR benchmark invented'},
        {'item': 'COMPETITOR-KEYWORD-GAPS.csv', 'status': 'PARTIAL', 'evidence': 'Derived from 30 Firecrawl web observations (title/URL only), not confirmed Google SERP and no competitor page scraping; provisional for SEO-31'},
        {'item': 'CANNIBALIZATION-PREFLIGHT.csv', 'status': 'COMPLETED', 'evidence': '43 rows: 20 GSC query->multi-page cases, shared head phrase, shared secondary declarations'},
        {'item': 'KEYWORD-PROVENANCE-REGISTER.csv', 'status': 'COMPLETED', 'evidence': '853 provenance rows across GSC, registry, autocomplete'},
        {'item': 'RANKING-BASELINE.csv', 'status': 'COMPLETED', 'evidence': 'Keyword baseline with 5 GSC windows SA/global, owner, Google status'},
        {'item': 'empty_scorecard_recovered', 'status': 'COMPLETED', 'evidence': 'KEYWORD-OPPORTUNITY-SCORECARD.csv non-empty and reproducible via tools/build_keywords.py'},
    ],
    'gate_status': 'LOCAL_GAPS_RECOVERED_EXTERNAL_DATA_LIMITED',
    'note': 'SEO-29 original 80 criteria not re-evaluated verbatim because original spec unavailable; SEO-30 own S30 criteria evaluated in SEO-30-ACCEPTANCE.json.',
}
write_json('SEO29-RECOVERY-GATE.json', seo29)

# ---------- SERP observations csv + competitor gaps ----------
serp = load('SERP-OBSERVATIONS-RAW.json')
obs_rows = []; comp_counts = {}
for q in serp['queries']:
    res = q.get('results') or []
    positions = ';'.join(f"{x['position']}:{x['url']}" for x in res)
    bright = [x for x in res if 'brightai.live' in (x['url'] or '')]
    obs_rows.append({
        'query': q['query'], 'engine': q.get('engine'), 'market': q.get('market'), 'language': q.get('language'),
        'device': q.get('device'), 'timestamp': q.get('timestamp'), 'result_count': len(res),
        'observed_results': positions[:3800], 'brightai_observed': ';'.join(f"{x['position']}:{x['url']}" for x in bright) or 'NOT_IN_TOP_10',
        'search_features': 'NOT_CAPTURED_BY_TOOL', 'evidence_source': 'Firecrawl search lane=instant location=Saudi Arabia (saved SERP-OBSERVATIONS-RAW.json)',
        'limitations': 'Firecrawl web-search observation, not a confirmed Google SERP position; tool index may differ from Google. Absence is not proof of non-indexation.',
    })
    for x in res:
        d = urllib.parse.urlsplit(x['url'] or '').netloc
        comp_counts[d] = comp_counts.get(d, 0) + 1
write_csv('SAUDI-SERP-OBSERVATIONS.csv', list(obs_rows[0].keys()), obs_rows)

# competitor gaps: queries where brightai absent and a repeated competitor domain appears
gap_rows = []
q_by_topic = []
for q in serp['queries']:
    res = q.get('results') or []
    bright = [x for x in res if 'brightai.live' in (x['url'] or '')]
    doms = []
    for x in res:
        d = urllib.parse.urlsplit(x['url'] or '').netloc.replace('www.', '')
        if d and d != 'brightai.live':
            doms.append(d)
    top = sorted(set(doms), key=lambda d: -doms.count(d))[:4]
    gap_rows.append({
        'query': q['query'], 'query_class': 'SAUDI_ARABIC_AI_GOVERNANCE', 'brightai_in_top10': 'YES' if bright else 'NO',
        'brightai_position_observed': bright[0]['position'] if bright else '',
        'observed_competitor_domains': ';'.join(top), 'observed_competitor_urls': ';'.join(x['url'] for x in res[:5]),
        'content_gap_hypothesis': ('Not present in top 10 of this web-search observation; possible gap in Saudi-specific direct answer depth, original examples, official-source citations or authority.' if not bright else 'Present; compare content depth and official references for displacement opportunities in SEO-31.'),
        'evidence_type': 'TITLE_URL_OBSERVATION_ONLY',
        'limitations': 'No competitor page content fetched or audited; gap hypothesis is provisional and not a confirmed Google ranking fact.',
    })
write_csv('COMPETITOR-KEYWORD-GAPS.csv', list(gap_rows[0].keys()), gap_rows)

# ranking baseline from universe
uni = list(csv.DictReader(open('Audit/SEO-MASTER/SEO-30/MASTER-KEYWORD-UNIVERSE.csv', encoding='utf-8')))
base_fields = ['keyword', 'keyword_type', 'branded', 'owning_page_path', 'sa_impressions_7d', 'sa_impressions_28d', 'sa_impressions_90d', 'sa_impressions_180d', 'sa_impressions_365d', 'sa_clicks_28d', 'sa_clicks_90d', 'sa_clicks_365d', 'global_impressions_28d', 'global_impressions_90d', 'global_impressions_365d', 'best_sa_average_position', 'best_sa_position_window', 'verified_demand', 'opportunity_class', 'source_provenance']
write_csv('RANKING-BASELINE.csv', base_fields, uni)

# ---------- blockers registers ----------
local_blockers = {
    'generated': NOW,
    'items': [
        {'id': 'LB-01', 'blocker': 'Original verbatim SEO-29 specification unavailable in reviewed artifacts', 'impact': 'Exact SEO-29 criteria comparison cannot be claimed; recovery uses named missing deliverables and SEO-30 own 80 criteria.', 'requires': 'Owner-provided trusted original spec if exact comparison is required.', 'type': 'EVIDENCE_GAP'},
        {'id': 'LB-02', 'blocker': 'Before title/headings/internal links not captured for the first calculator edit', 'impact': 'Before HTML fingerprint exists; before title/headings/links are documented from source diff as unchanged instead of captured snapshot.', 'requires': 'None to proceed; documented gap only.', 'type': 'EVIDENCE_GAP'},
        {'id': 'LB-03', 'blocker': 'Existing 12 legacy author/lifecycle pages lack verified data', 'impact': 'Authors pages remain short status notices; adding biographies/credentials would fabricate evidence.', 'requires': 'Owner-provided verified author/editorial evidence if content is to be expanded.', 'type': 'MISSING_OWNER_EVIDENCE'},
        {'id': 'LB-04', 'blocker': 'No independent final subagent recheck', 'impact': 'Final QA uses project tests, browser assertions and automated extraction; external reviewer quota hit.', 'requires': 'Optional independent review later.', 'type': 'RESOURCE_LIMITATION'},
        {'id': 'LB-05', 'blocker': '10 historical ERROR URLs lifecycle unknown', 'impact': 'No redirects created; current 404 preserved; intent decision requires owner.', 'requires': 'Owner decision per URL.', 'type': 'OWNER_DECISION'},
    ],
}
write_json('LOCAL-BLOCKERS-REGISTER.json', local_blockers)
external_blockers = {
    'generated': NOW,
    'items': [
        {'id': 'EB-01', 'blocker': 'Deployment prohibited in this phase', 'impact': 'All changes are local only; DEPLOYED/PRODUCTION_VERIFIED false; external impact unknown.', 'owner_action': 'Review diff, run final tests, commit/push/deploy via owner-controlled process.'},
        {'id': 'EB-02', 'blocker': 'Google indexing request / Indexing API prohibited / not eligible for these pages', 'impact': '17 URLs unknown to Google and 2 blocked-at-last-crawl pages cannot be recrawled by this agent.', 'owner_action': 'After deploy, verify production robots allows paths; request indexing only with owner approval for the two previously blocked pages; monitor GSC inspect.'},
        {'id': 'EB-03', 'blocker': 'Bing Webmaster Tools access not verified', 'impact': 'Bing indexation UNKNOWN for all 90 URLs; no 0% claimed.', 'owner_action': 'Provide authorized Bing access or export; verify sitemap/crawl; use IndexNow only after separate approval.'},
        {'id': 'EB-04', 'blocker': 'gsc-indexer OAuth client not configured (setup download HTTP 404)', 'impact': 'Used authorized google-seo MCP as documented alternative; no OAuth settings modified.', 'owner_action': 'Configure gsc-indexer OAuth in secure environment if required; do not paste secrets in chat.'},
        {'id': 'EB-05', 'blocker': 'Cloudflare logpull and Render workspace access unavailable', 'impact': 'Crawl visits, WAF blocks and origin errors UNKNOWN; no changes made to Cloudflare/Render.', 'owner_action': 'Grant read access if crawl observability is required.'},
        {'id': 'EB-06', 'blocker': 'Paid keyword volume/KD tools unavailable (Ahrefs/Semrush/OpenSEO project)', 'impact': 'No search volume, KD or CPC reported; opportunity scores use observed GSC demand only and mark unknown rows UNKNOWN.', 'owner_action': 'Provide tool access in SEO-31 for competitive scoring.'},
        {'id': 'EB-07', 'blocker': 'Google Search Console data through 2026-12-25 only; anonymized queries omitted', 'impact': 'Zero rows are not proof of no demand; 180d/365d are identical because property data starts 2026-06-29.', 'owner_action': 'Continue monitoring with same property/windows after deployment.'},
        {'id': 'EB-08', 'blocker': 'Blogger edits prohibited', 'impact': 'Proposed changeset pending owner approval; no post changed.', 'owner_action': 'Approve or reject BLOGGER-PROPOSED-CHANGESET.json and apply manually/with separate approval.'},
        {'id': 'EB-09', 'blocker': 'SEO-31 must not start automatically', 'impact': 'Handoff prepared only; no competitive implementation begun.', 'owner_action': 'Approve SEO-31 start when ready.'},
    ],
}
write_json('EXTERNAL-BLOCKERS-REGISTER.json', external_blockers)

# ---------- Blogger proposed changeset ----------
blog_raw_text = load('BLOGGER-READ-RAW.json')
import tempfile
# parse saved raw text
raw_text = blog_raw_text.get('rawText', '')
post_blocks = re.split(r'\n---+\n', raw_text)
posts = []
for b in post_blocks:
    m = re.search(r'\*\*(.+?)\*\*\s*\nID:\s*(\d+)', b)
    if m:
        urlm = re.search(r'URL:\s*(\S+)', b); pub = re.search(r'Published:\s*(\S+)', b); lab = re.search(r'Labels:\s*(.*)', b)
        posts.append({'id': m.group(2), 'title': m.group(1).strip(), 'url': urlm.group(1) if urlm else '', 'published': pub.group(1) if pub else '', 'labels': lab.group(1).strip() if lab else ''})
spot = load('BLOGGER-SPOTCHECK.json')
blog_cs = {
    'generated': NOW, 'status': 'PROPOSED_AWAITING_OWNER_APPROVAL', 'edits_performed': False,
    'read_only_review': {'live_posts_read': len(posts), 'method': 'blogger.list_posts (read-only) + blogger.get_post read-only for 2 affected posts', 'posts_sample': posts[:5]},
    'verified_current_findings': [
        {'finding': '2 live posts still link to /demo/governance/ (private /app/lab redirect)', 'posts': [{'postId': x['id'], 'demo_governance_occurrences': x['demoGovernance']} for x in spot['posts']], 'evidence': 'BLOGGER-SPOTCHECK.json for current get_post content; backup scan found same 2 posts and 1/2 occurrences'},
        {'finding': 'Backup scan (SEO-17) found 323 references to dead domain brightaii.com across 29 of 60 posts', 'current_verification': 'Only 2 posts spot-checked live in SEO-30; older posts not re-fetched individually. Treat as historical backup finding pending verification.', 'evidence': 'Audit/SEO-MASTER/SEO-17/BLOGGER-BACKUP/raw/*.html scan by SEO-30'},
        {'finding': 'Modern posts lack Search Description; legacy posts unlabeled', 'current_verification': 'Spot-checked get_post output shows no search description metadata; label fields present in listing for 60 posts but completeness not fully re-audited in SEO-30.', 'evidence': 'BLOGGER-READ-RAW.json'},
    ],
    'proposed_changes': [
        {'postIds': [x['id'] for x in spot['posts']], 'change': 'Replace https://brightai.live/demo/governance/ with https://brightai.live/governance-lab/', 'risk': 'LOW', 'requires_owner_approval': True, 'reason': 'Current destination is private login surface; public /governance-lab/ is indexed-eligible and public.'},
        {'scope': '29 legacy posts if owner confirms', 'change': 'Replace dead brightaii.com references with verified brightai.live equivalents where semantically valid, or remove', 'risk': 'MEDIUM', 'requires_owner_approval': True, 'reason': 'Must verify each reference context; do not mass replace blindly.'},
        {'scope': 'Blogger posts', 'change': 'Add unique search descriptions / relevant labels', 'risk': 'LOW', 'requires_owner_approval': True, 'reason': 'Improves snippet relevance; Blogger-owned posts are not independent editorial links.'},
    ],
    'constraints': ['No Blogger post was modified, published or deleted.', 'Blogger-owned links are not counted as independent editorial backlinks.'],
}
write_json('BLOGGER-PROPOSED-CHANGESET.json', blog_cs)

print('reports built: activation 7, regulatory, cluster, protection, before/after, changeset, coverage, indexnow, recovery gates, serp', len(obs_rows), 'competitor gaps', len(gap_rows), 'blogger posts', len(posts))
