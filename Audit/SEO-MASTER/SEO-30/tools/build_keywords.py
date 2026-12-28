#!/usr/bin/env python3
"""Build keyword universe, provenance, ownership, coverage, scorecard, intent,
quick-wins and cannibalization preflight from local + GSC + autocomplete evidence.
No volumes/KD/CPC are invented; missing evidence lowers completeness and score."""
import collections, csv, itertools, json, re, urllib.parse
from common import *

combined = load('COMBINED-PAGE-EVIDENCE.json')['pages']
by_path = {p['path']: p for p in combined}
reg = load('REGISTRY-SNAPSHOT.json')
reg_by = {p['path']: p for p in reg['publicPages']}
win = load_gsc_windows()
qp = load('GSC-RAW-PAGES-QUERIES.json')
qp90 = next(x['r']['rows'] for x in qp if x['n'] == 'qp90SA')
dests, gone = load_redirects()
sitemap_paths = set(by_path)

WINDOWS = ['7d', '28d', '90d', '180d', '365d']

# ---- GSC query aggregates ----
gsc = {}  # norm -> record
def gq(norm):
    return gsc.setdefault(norm, {
        'keyword': None, 'raw_variants': set(),
        'sa_imp': {w: 0 for w in WINDOWS}, 'sa_clicks': {w: 0 for w in WINDOWS}, 'sa_posw': {w: 0.0 for w in WINDOWS},
        'g_imp': {w: 0 for w in WINDOWS}, 'g_clicks': {w: 0 for w in WINDOWS}, 'g_posw': {w: 0.0 for w in WINDOWS},
        'sources': set(), 'query_pages': collections.defaultdict(lambda: {'impressions': 0, 'clicks': 0, '_posw': 0.0, 'window': '90d_SA'}),
    })

for scope in ('SA', 'G'):
    for w in WINDOWS:
        for row in win[f'{w}_{scope}_queries']['rows']:
            q = row['query']; n = norm_kw(q); r = gq(n)
            if r['keyword'] is None or len(q) < len(r['keyword']):
                r['keyword'] = r['keyword'] or q
            r['raw_variants'].add(q)
            imp = row['impressions']; clk = row['clicks']; pos = row.get('position') or 0
            if scope == 'SA':
                r['sa_imp'][w] += imp; r['sa_clicks'][w] += clk; r['sa_posw'][w] += pos * imp
            else:
                r['g_imp'][w] += imp; r['g_clicks'][w] += clk; r['g_posw'][w] += pos * imp
            r['sources'].add(f'GSC_{w}_{scope}_QUERY')
            r['raw_variants'].add(q)

for row in qp90:
    q = row['query']; n = norm_kw(q)
    # query-page rows only within 90d SA; merge into same query record for ownership evidence
    r = gq(n)
    path = norm_path(urllib.parse.urlsplit(row['page']).path)
    if path in sitemap_paths:
        tgt = path
    else:
        st, dp, _ = resolve_canonical(path, dests, gone, sitemap_paths)
        if st != 'HISTORICAL_REDIRECT_301':
            continue
        tgt = dp
    cur = r['query_pages'][tgt]
    cur['impressions'] += row['impressions']; cur['clicks'] += row['clicks']; cur['_posw'] += row['position'] * row['impressions']
    r['sources'].add('GSC_90d_SA_QUERY_PAGE')

# ---- registry keywords ----
reg_kw = collections.defaultdict(list)  # norm -> [(path, role, raw)]
for p in reg['publicPages']:
    for k in [p.get('primary')] + list(p.get('keywords') or []):
        if not k:
            continue
        reg_kw[norm_kw(k)].append((p['path'], 'primary' if k == p.get('primary') else 'secondary', k))

# ---- autocomplete ----
ac = {}
for fname in ('KEYWORD-SUGGEST-RAW-A.json', 'KEYWORD-SUGGEST-RAW-B.json'):
    d = load(fname)
    for s in d['seeds']:
        for variant, kind in [(x, 'suggestion') for x in s.get('all', [])] + [(x, 'question') for x in s.get('questions', [])]:
            n = norm_kw(variant)
            r = ac.setdefault(n, {'keyword': variant, 'seeds': set(), 'kinds': set(), 'hl': set()})
            r['seeds'].add(s['seed']); r['kinds'].add(kind); r['hl'].add(s.get('hl', ''))

BRAND_RE = re.compile(r'(^|\s)(bright\s?ai|brightai|bright\s+firewall|bright-?ai|bryt\s?ai)(\s|$|[.:])', re.I)
SPAM_RE = re.compile(r'site:|bitcoin|crypto|dpl-surveillance|casino|porn', re.I)
AR_RE = re.compile(r'[\u0600-\u06FF]')

def classify_kw(q):
    ql = norm_kw(q)
    if SPAM_RE.search(q):
        return 'SPAM_IRRELEVANT'
    if BRAND_RE.search(q):
        return 'BRANDED'
    if any(t in ql for t in ['حاسبه', 'مولد', 'قائمه تحقق', 'قائمه فحص', 'تقييم جاهزيه', 'قالب', 'مصفوفه', 'سجل مخاطر', 'محاكي', 'آله حاسبه', 'calculator', 'checklist', 'template', 'generator', 'assessment', 'tracker', 'simulator', 'شرح', 'دليل pdf']):
        return 'TOOL_SEEKING'
    if any(t in ql for t in ['منصه', 'افضل', 'شراء', 'سعر', 'اسعار', 'تكلفه', 'شركه', 'استشارات', 'حلول', 'مقارنه', 'بديل', 'platform', 'software', 'vendor', 'consultant', 'price', 'best', 'compare', 'alternative', 'cost', 'tool']):
        return 'COMMERCIAL_INVESTIGATION'
    if any(t in ql for t in ['firewall', 'جدار حمايه', 'risk engine', 'محرك المخاطر', 'human gate', 'البوابه البشريه', 'ledger', 'السجل', 'secure chat', 'محادثه آمنه', 'aigas']):
        return 'PRODUCT_RELATED'
    if any(t in ql for t in ['pdpl', 'سدايا', 'sdaia', 'nca', 'ndmo', 'iso', 'nist', 'نظام حمايه البيانات', 'اللائحه', 'الاطر', 'مبادئ', 'اخلاقيات', 'سياده', 'ecc', 'sama', 'ساما', 'الذكاء الاصطناعي في السعوديه', 'رؤيه 2030', 'vision 2030', 'saudi']):
        return 'REGULATORY_OR_FRAMEWORK'
    if re.match(r'^(كيف|ما |ما هي|ما هو|هل|لماذا|متى|اين|أين|ماذا|what|how|why|when|where|is |does )', q.strip().lower()) or q.strip().endswith('?'):
        return 'LONG_TAIL_QUESTION'
    return 'INFORMATIONAL'

def saudi_relevance(q, ktype):
    ql = norm_kw(q)
    if ktype == 'SPAM_IRRELEVANT':
        return 0
    if any(t in ql for t in ['السعوديه', 'سعودي', 'سدايا', 'sdaia', 'pdpl', 'nca', 'ndmo', 'الرياض', 'riyadh', 'ksa', 'ساما', 'sama', 'vision 2030', 'رؤيه 2030', 'الامارات', 'الخليج', 'gcc']):
        return 10
    if AR_RE.search(q):
        return 8
    if ktype == 'BRANDED':
        return 6
    return 4

def completeness(sources):
    n = len(sources)
    return {5: 100, 4: 80, 3: 60, 2: 40, 1: 20}.get(n, 0)

def assign_owner(norm, query_pages):
    # 1) proven GSC query->page relation (only direct current canonical pages counted here; historical redirects not owners)
    if query_pages:
        ranked = sorted(query_pages.items(), key=lambda kv: (-kv[1]['impressions'], -kv[1]['clicks'], kv[1]['_posw'] / max(kv[1]['impressions'], 1)))
        if len(ranked) == 1:
            return ranked[0][0], 'GSC_90D_QUERY_PAGE_SINGLE', [p for p, _ in ranked]
        return ranked[0][0], 'GSC_90D_QUERY_PAGE_MULTI_CANDIDATE', [p for p, _ in ranked]
    # 2) registry primary
    rk = reg_kw.get(norm, [])
    prim = [p for p, role, _ in rk if role == 'primary']
    if len(prim) == 1:
        return prim[0], 'REGISTRY_PRIMARY', prim
    sec = [p for p, role, _ in rk if role == 'secondary']
    if len(set(sec)) == 1 and not prim:
        return sec[0], 'REGISTRY_SECONDARY', sec
    if rk:
        pages = sorted(set(p for p, _, _ in rk))
        if len(pages) == 1:
            return pages[0], 'REGISTRY_SHARED_SECONDARY', pages
        return None, 'REGISTRY_SHARED_AMBIGUOUS', pages
    return None, 'UNASSIGNED', []

# ---- Build universe ----
all_norms = set(gsc) | set(reg_kw) | set(ac)
# exclude nothing; classification records spam
rows = []
provenance = []
for n in sorted(all_norms):
    reps = []
    if n in gsc and gsc[n]['raw_variants']:
        reps.append(sorted(gsc[n]['raw_variants'], key=len)[0])
    if n in reg_kw:
        reps.append(reg_kw[n][0][2])
    if n in ac:
        reps.append(ac[n]['keyword'])
    keyword = min(reps, key=len) if reps else n
    ktype = classify_kw(keyword)
    if ktype == 'INFORMATIONAL' and 'هي' in keyword and keyword.startswith('ما'):
        ktype = 'LONG_TAIL_QUESTION'
    g = gsc.get(n)
    sa_pos = None; sa_pos_w = None; g_pos = None
    if g:
        for w in WINDOWS:
            if g['sa_imp'][w] > 0:
                sa_pos = round(g['sa_posw'][w] / g['sa_imp'][w], 2); sa_pos_w = w
                break
        for w in WINDOWS:
            if g['g_imp'][w] > 0:
                g_pos = round(g['g_posw'][w] / g['g_imp'][w], 2)
                break
    sources = set()
    if g:
        for s in g['sources']:
            if s.startswith('GSC_90d_SA_QUERY_PAGE'):
                sources.add('GSC_QUERY_PAGE_90D_SA')
            else:
                sources.add(s)
    if n in reg_kw:
        sources.add('REGISTRY_DECLARED')
    if n in ac:
        sources.add('GOOGLE_AUTOCOMPLETE_SUGGESTION')
    # ownership (only current canonical pages can own; historical redirect query pages excluded from ownership map)
    qp_direct = {}
    if g:
        for path, met in g['query_pages'].items():
            qp_direct[path] = met
    owner, basis, candidates = assign_owner(n, qp_direct)
    # if GSC query-page relation points only to historical redirect (resolved), still show in provenance; owner else registry
    evidence_types = {s.split('_')[0] + ('_QUERY' if 'QUERY' in s and 'PAGE' not in s else '') for s in sources}
    verified_demand = ('FIRST_PARTY_GSC_OBSERVED' if g and (sum(g['sa_imp'].values()) + sum(g['g_imp'].values())) > 0 else
                       'REGISTRY_DECLARED_ONLY' if n in reg_kw else
                       'AUTOCOMPLETE_SUGGESTION_ONLY' if n in ac else 'NOT_VERIFIED')
    comp = completeness(sources)
    owner_page = by_path.get(owner) if owner else None
    # score
    if ktype == 'SPAM_IRRELEVANT':
        components = (0, 0, 0, 0, 0, 0, 0)
    else:
        # business relevance
        if owner_page:
            cat = owner_page['category']
            biz = 25 if cat in ('products', 'solutions') or owner_page['type'] in ('resource', 'pricing', 'services') else 18 if cat in ('governance-lab', 'documentation', 'kernel') else 15 if cat in ('knowledge', 'pillars') else 5
        else:
            biz = 5
        # verified demand (SA first, then global signal)
        sa90 = g['sa_imp']['90d'] if g else 0
        if sa90 >= 50: dem = 20
        elif sa90 >= 10: dem = 15
        elif sa90 >= 3: dem = 10
        elif sa90 >= 1: dem = 6
        elif g and sum(g['g_imp'].values()) > 0: dem = 4
        else: dem = 0
        # ranking feasibility
        if owner_page:
            st = owner_page['google']['coverageState']
            if sa_pos is not None:
                feas = 15 if sa_pos <= 10 else 12 if sa_pos <= 20 else 9 if sa_pos <= 30 else 6 if sa_pos <= 50 else 3
            elif st == 'Submitted and indexed':
                feas = 6
            elif st == 'URL is unknown to Google':
                feas = 2
            elif st == 'Blocked by robots.txt':
                feas = 1
            else:
                feas = 0
        else:
            feas = 0
        # intent fit
        if owner_page:
            intent = owner_page['intent']
            if ktype in ('COMMERCIAL_INVESTIGATION', 'PRODUCT_RELATED', 'TOOL_SEEKING'):
                fit = 15 if intent in ('commercial', 'transactional') else 8
            elif ktype in ('REGULATORY_OR_FRAMEWORK', 'INFORMATIONAL', 'LONG_TAIL_QUESTION'):
                fit = 15 if intent in ('informational', 'commercial') else 8
            elif ktype == 'BRANDED':
                fit = 15 if intent == 'navigational' else 8
            else:
                fit = 8
        else:
            fit = 0
        readiness = round((owner_page['content_readiness_score'] / 100) * 10) if owner_page else 0
        sa = saudi_relevance(keyword, ktype)
        ev = {5: 5, 4: 4, 3: 3, 2: 2, 1: 1}.get(len(sources), 0)
        components = (biz, dem, feas, fit, readiness, sa, ev)
    score = sum(components)
    if ktype == 'SPAM_IRRELEVANT' or verified_demand != 'FIRST_PARTY_GSC_OBSERVED':
        klass = 'UNKNOWN'
    elif score >= 75: klass = 'P0'
    elif score >= 60: klass = 'P1'
    elif score >= 45: klass = 'P2'
    else: klass = 'P3'
    row = {
        'keyword_id': f"KW-{len(rows)+1:04d}",
        'keyword': keyword,
        'normalized_keyword': n,
        'keyword_type': ktype,
        'language': 'ar' if AR_RE.search(keyword) else 'en',
        'saudi_relevance_class': 'SAUDI_SPECIFIC' if saudi_relevance(keyword, ktype) >= 10 else ('ARABIC_GENERAL' if AR_RE.search(keyword) else 'GLOBAL_ENGLISH'),
        'branded': 'YES' if ktype == 'BRANDED' else 'NO',
        'source_provenance': ';'.join(sorted(sources)),
        'sa_impressions_7d': g['sa_imp']['7d'] if g else 0,
        'sa_impressions_28d': g['sa_imp']['28d'] if g else 0,
        'sa_impressions_90d': g['sa_imp']['90d'] if g else 0,
        'sa_impressions_180d': g['sa_imp']['180d'] if g else 0,
        'sa_impressions_365d': g['sa_imp']['365d'] if g else 0,
        'sa_clicks_28d': g['sa_clicks']['28d'] if g else 0,
        'sa_clicks_90d': g['sa_clicks']['90d'] if g else 0,
        'sa_clicks_365d': g['sa_clicks']['365d'] if g else 0,
        'global_impressions_28d': g['g_imp']['28d'] if g else 0,
        'global_impressions_90d': g['g_imp']['90d'] if g else 0,
        'global_impressions_365d': g['g_imp']['365d'] if g else 0,
        'best_sa_average_position': sa_pos,
        'best_sa_position_window': sa_pos_w,
        'global_average_position_any_window': g_pos,
        'verified_demand': verified_demand,
        'evidence_completeness_score': comp,
        'evidence_completeness_note': 'weighted count of independent sources (GSC query/page/registry/autocomplete); separate from opportunity score',
        'owning_page_path': owner or '',
        'ownership_basis': basis,
        'candidate_pages': ';'.join(candidates),
        'search_volume': 'NOT_VERIFIED_NO_TOOL',
        'keyword_difficulty': 'NOT_VERIFIED_NO_TOOL',
        'cpc': 'NOT_VERIFIED_NO_TOOL',
        'business_relevance_25': components[0],
        'verified_demand_20': components[1],
        'ranking_feasibility_15': components[2],
        'search_intent_fit_15': components[3],
        'existing_page_readiness_10': components[4],
        'saudi_relevance_10': components[5],
        'evidence_quality_5': components[6],
        'opportunity_score_100': score,
        'opportunity_class': klass,
        'limitations': 'No paid volume/KD/CPC tool connected; autocomplete is not demand; GSC query rows omit anonymized queries.',
    }
    rows.append(row)
    # provenance rows: one per distinct source/format with evidence values
    if g:
        for scope_label in ('SA', 'GLOBAL'):
            scope = 'SA' if scope_label == 'SA' else 'G'
            if sum(g['sa_imp'].values() if scope == 'SA' else g['g_imp'].values()) > 0:
                provenance.append({
                    'keyword': keyword, 'normalized_keyword': n, 'source': f'Google Search Console property brightai.live ({scope_label} query rows)',
                    'source_type': 'FIRST_PARTY_SEARCH_CONSOLE', 'evidence_values': ';'.join(
                        f"{w}: imp={g['sa_imp'][w] if scope=='SA' else g['g_imp'][w]}, clicks={g['sa_clicks'][w] if scope=='SA' else g['g_clicks'][w]}"
                        for w in WINDOWS),
                    'windows': '7d/28d/90d/180d/365d ending 2026-12-25', 'role': 'observed query performance',
                    'limitations': 'Returned rows only; anonymized queries omitted; row sums are not property totals.'})
        if any(True for _ in g['query_pages']):
            provenance.append({'keyword': keyword, 'normalized_keyword': n, 'source': 'GSC 90d SA query-page export (GSC-RAW-PAGES-QUERIES.json qp90SA)',
                               'source_type': 'FIRST_PARTY_SEARCH_CONSOLE', 'evidence_values': ';'.join(f"{p}: imp={v['impressions']}, clicks={v['clicks']}" for p, v in g['query_pages'].items()),
                               'windows': '90d ending 2026-12-25', 'role': 'ownership evidence / cannibalization check',
                               'limitations': 'Returned rows only; page may be historical redirect mapped to current canonical.'})
    if n in reg_kw:
        provenance.append({'keyword': keyword, 'normalized_keyword': n, 'source': 'src/server/seo/page-registry.mjs publicPages declaration',
                           'source_type': 'LOCAL_REGISTRY_DECLARATION', 'evidence_values': ';'.join(f"{p} ({role})" for p, role, _ in reg_kw[n]),
                           'windows': 'current working tree 2026-12-28', 'role': 'declared keyword ownership candidate',
                           'limitations': 'Declaration is not evidence of search demand.'})
    if n in ac:
        provenance.append({'keyword': keyword, 'normalized_keyword': n, 'source': 'Google Autocomplete via google-seo.keyword_suggest (gl=sa, hl=ar/en)',
                           'source_type': 'SEARCH_ENGINE_SUGGESTION', 'evidence_values': f"seeds={';'.join(sorted(ac[n]['seeds']))}; kinds={';'.join(sorted(ac[n]['kinds']))}",
                           'windows': 'collected 2026-12-28', 'role': 'long-tail discovery candidate',
                           'limitations': 'Suggestions are not search volume and not ranking evidence.'})

universe_fields = list(rows[0].keys())
write_csv('MASTER-KEYWORD-UNIVERSE.csv', universe_fields, rows)
prov_fields = ['keyword', 'normalized_keyword', 'source', 'source_type', 'evidence_values', 'windows', 'role', 'limitations']
write_csv('KEYWORD-PROVENANCE-REGISTER.csv', prov_fields, provenance)
score_fields = ['keyword_id', 'keyword', 'normalized_keyword', 'keyword_type', 'branded', 'source_provenance', 'verified_demand',
                'evidence_completeness_score', 'owning_page_path', 'ownership_basis', 'sa_impressions_28d', 'sa_impressions_90d',
                'sa_impressions_365d', 'best_sa_average_position', 'business_relevance_25', 'verified_demand_20', 'ranking_feasibility_15',
                'search_intent_fit_15', 'existing_page_readiness_10', 'saudi_relevance_10', 'evidence_quality_5',
                'opportunity_score_100', 'opportunity_class', 'limitations']
write_csv('KEYWORD-OPPORTUNITY-SCORECARD.csv', score_fields, rows)

# ---- PAGE KEYWORD OWNERSHIP (90 pages) ----
covered_paths = {r['owning_page_path'] for r in rows if r['owning_page_path']}
own_rows = []
for p in combined:
    path = p['path']
    entry = reg_by[path]
    owned = [r for r in rows if r['owning_page_path'] == path]
    gsc_owned = [r for r in owned if r['verified_demand'] == 'FIRST_PARTY_GSC_OBSERVED']
    # find queries where this page appears in query-page rows even if not chosen owner
    appears = [r for r in rows if path in r['candidate_pages'].split(';')]
    owner_rows = {
        'path': path, 'url': p['url'], 'category': p['category'], 'page_type': p['type'], 'intent': p['intent'], 'goal': p['goal'],
        'primary_intent': p['intent'],
        'primary_keyword': p['primary'],
        'secondary_keywords': ';'.join(entry.get('keywords', [])[:6]),
        'primary_cluster': p['cluster'],
        'canonical_owner': entry['primary'],
        'unique_primary_owner': 'YES' if sum(1 for x in combined if x['primary'] == entry['primary']) == 1 else 'NO',
        'overlap_phrase_owner_note': 'Primary keyword "حوكمة الذكاء الاصطناعي" appears as substring in multiple declared terms; this page is canonical owner only for its exact selected primary term; broad head term co-existence tracked in CANNIBALIZATION-PREFLIGHT.csv.',
        'buyer_stage': 'awareness' if p['intent'] in ('informational', 'navigational') else 'consideration' if p['intent'] == 'commercial' else 'decision',
        'saudi_relevance': 'HIGH' if any(t in entry['primary'] + p['description'] for t in ['السعودية', 'سعودي', 'سدايا', 'PDPL', 'نظام', 'NCA', 'NDMO', 'الرياض']) else 'MEDIUM',
        'confidence': 'HIGH' if path in ('/', '/governance-lab/', '/products/firewall/') or p['category'] in ('resources', 'products', 'solutions') else 'MEDIUM',
        'owned_keyword_count': len(owned),
        'owned_keywords_with_gsc_evidence': len(gsc_owned),
        'queries_observed_for_page_90d_sa': len(p['queries_90d_sa']),
        'evidence': 'REGISTRY-SNAPSHOT.json; PAGE-AUDIT-RAW.json; GSC-RAW-PAGES-QUERIES.json; MASTER-KEYWORD-UNIVERSE.csv',
        'limitations': 'Ownership is declared + evidenced; no search volume or KD available.',
    }
    own_rows.append(owner_rows)
own_fields = list(own_rows[0].keys())
write_csv('PAGE-KEYWORD-OWNERSHIP.csv', own_fields, own_rows)

# ---- PAGE KEYWORD COVERAGE ----
import html as htmlmod, pathlib
def page_text(path):
    f = pathlib.Path('dist/client') / (path.strip('/') + '/index.html' if path != '/' else 'index.html')
    h = f.read_text(encoding='utf-8')
    m = re.search(r'<main\b[^>]*>(.*?)</main>', h, re.S)
    s = m.group(1) if m else h
    s = re.sub(r'<script\b.*?</script>|<style\b.*?</style>', ' ', s, flags=re.S)
    return re.sub(r'\s+', ' ', htmlmod.unescape(re.sub(r'<[^>]+>', ' ', s)))

cov = {'generated': '2026-12-28', 'source': 'dist/client built HTML + src/server/seo/page-registry.mjs', 'pages': []}
summary_cov = []
for p in combined:
    path = p['path']; entry = reg_by[path]
    text = page_text(path); tn = norm_kw(text)
    title_n = norm_kw(p['title']); desc_n = norm_kw(p['description']); h1_n = norm_kw(' '.join(p['h1']))
    primary = entry['primary']; pn = norm_kw(primary)
    checks = {
        'primary_in_title': pn in title_n,
        'primary_in_description': pn in desc_n,
        'primary_in_h1': pn in h1_n,
        'primary_in_opening_copy': pn in norm_kw(text[:600]),
        'primary_in_body': pn in tn,
    }
    occ = tn.count(pn) if pn else 0
    kws = []
    for k in [primary] + list(entry.get('keywords') or []):
        kn = norm_kw(k)
        kws.append({'keyword': k, 'in_title': kn in title_n, 'in_description': kn in desc_n, 'in_h1': kn in h1_n,
                    'in_body': kn in tn, 'body_occurrences': tn.count(kn) if kn else 0})
    covered = sum(1 for v in checks.values() if v)
    cov['pages'].append({
        'path': path, 'url': p['url'], 'primary_keyword': primary,
        'checks': checks,
        'coverage_ratio': f'{covered}/5',
        'coverage_percent': round(covered / 5 * 100),
        'primary_body_occurrences': occ,
        'keyword_rows': kws,
        'keyword_stuffing_flag': 'YES_REVIEW' if occ > max(25, p['main_words'] / 30) else 'NO',
        'substring_policy': 'Normalized Arabic matching collapses hamza/ya/ta variants and whitespace; substring match reported honestly.',
        'content_readiness_score': p['content_readiness_score'],
    })
    summary_cov.append((covered, p['primary'], occ))
write_json('PAGE-KEYWORD-COVERAGE.json', cov)

# ---- SEARCH INTENT MATRIX ----
si_fields = ['url', 'page_category', 'page_type', 'primary_keyword', 'primary_intent', 'secondary_intents', 'buyer_stage',
             'intent_evidence_gsc_queries_90d_sa', 'intent_alignment_check', 'saudi_relevance', 'confidence', 'content_goal', 'limitations']
INTENT_MAP = {'informational': 'INFORMATIONAL_LEARN', 'commercial': 'COMMERCIAL_EVALUATE', 'transactional': 'TRANSACTIONAL_ACT', 'navigational': 'NAVIGATIONAL_TRUST'}
si_rows = []
for p in combined:
    q = p['queries_90d_sa']
    top = sorted(q.items(), key=lambda kv: -kv[1]['impressions'])[:5]
    intent_from_queries = 'UNVERIFIED' if not top else ('COMMERCIAL' if any(classify_kw(k) in ('COMMERCIAL_INVESTIGATION', 'PRODUCT_RELATED') for k, _ in top) else 'INFORMATIONAL_OR_TOOL')
    align = 'ALIGNED' if p['intent'] in ('informational', 'commercial', 'transactional', 'navigational') else 'REVIEW'
    si_rows.append({
        'url': p['url'], 'page_category': p['category'], 'page_type': p['type'], 'primary_keyword': p['primary'],
        'primary_intent': INTENT_MAP.get(p['intent'], p['intent']),
        'secondary_intents': 'TOOL_INTERACTION' if p['category'] == 'resources' and p['path'] not in ('/resources/',) else 'SUPPORTING_READ',
        'buyer_stage': 'awareness' if p['intent'] in ('informational', 'navigational') else 'consideration' if p['intent'] == 'commercial' else 'decision',
        'intent_evidence_gsc_queries_90d_sa': '; '.join(f"{k} ({v['impressions']} imp, pos {v['position']})" for k, v in top) or 'NO_RETURNED_QUERY_ROW_90D_SA',
        'intent_alignment_check': align + '; registry intent=' + p['intent'] + '; observed query class=' + intent_from_queries,
        'saudi_relevance': 'HIGH' if any(t in (p['primary'] + p['description']) for t in ['السعودية', 'سعودي', 'سدايا', 'PDPL', 'نظام', 'NCA', 'NDMO', 'الرياض']) else 'MEDIUM',
        'confidence': 'HIGH' if top else 'LOW',
        'content_goal': p['goal'] or 'none (supporting/trust evidence)',
        'limitations': 'Intent is assigned from registry + observed queries; no SERP intent annotation besides available evidence.',
    })
write_csv('SEARCH-INTENT-MATRIX.csv', si_fields, si_rows)

# ---- QUICK WIN REGISTER ----
# queries with observed SA position 4-30 in 28d or 90d and impressions, non-branded
qw_fields = ['url', 'query', 'query_type', 'sa_impressions_28d', 'sa_impressions_90d', 'sa_clicks_90d', 'sa_position_90d',
             'global_impressions_90d', 'current_owner_path', 'owner_intent', 'google_index_status', 'ctr_90d', 'opportunity_note',
             'recommended_low_risk_action', 'protection_status', 'evidence', 'limitations']
qw = []
seen = set()
for r in rows:
    if r['keyword_type'] in ('SPAM_IRRELEVANT', 'BRANDED'):
        continue
    sa90 = r['sa_impressions_90d']; sa28 = r['sa_impressions_28d']
    if sa90 == 0 and sa28 == 0:
        continue
    pos = r['best_sa_average_position']
    if pos is None:
        continue
    # need SA 28d/90d position; best_sa might come from 7d; recompute from 90d window if available
    g = gsc.get(r['normalized_keyword'])
    p90 = round(g['sa_posw']['90d'] / g['sa_imp']['90d'], 2) if g and g['sa_imp']['90d'] else None
    p28 = round(g['sa_posw']['28d'] / g['sa_imp']['28d'], 2) if g and g['sa_imp']['28d'] else None
    use_pos = p90 if p90 is not None else p28
    if use_pos is None or not (4 <= use_pos <= 30):
        continue
    if r['normalized_keyword'] in seen:
        continue
    seen.add(r['normalized_keyword'])
    owner = r['owning_page_path']
    op = by_path.get(owner) if owner else None
    ctr = round(r['sa_clicks_90d'] / sa90, 4) if sa90 else None
    action = 'No title change without CTR evidence; keep/intent protect; strengthen page section that directly answers this query with a verifiable example/source; add contextual internal link if relevant.'
    if sa90 >= 20 and (ctr or 0) == 0:
        action = 'High-impression low-CTR: review SERP title/snippet relevance and add a direct answer block for the exact query; keep URL and primary intent unchanged; measure after recrawl.'
    qw.append({
        'url': op['url'] if op else (f"{SITE}{owner}" if owner else ''),
        'query': r['keyword'], 'query_type': r['keyword_type'],
        'sa_impressions_28d': sa28, 'sa_impressions_90d': sa90, 'sa_clicks_90d': r['sa_clicks_90d'],
        'sa_position_90d': p90, 'global_impressions_90d': r['global_impressions_90d'],
        'current_owner_path': owner or 'UNASSIGNED', 'owner_intent': op['intent'] if op else 'UNASSIGNED',
        'google_index_status': op['google']['coverageState'] if op else 'NOT_ASSIGNED',
        'ctr_90d': ctr, 'opportunity_note': 'Observed average position 4-30 in Saudi 90d/d28 GSC returned rows; average position is not a fixed rank and rows omit anonymized queries.',
        'recommended_low_risk_action': action,
        'protection_status': 'PROTECT_CURRENT_INTENT_AND_URL' if op and op['segment'] in ('G', 'H') else 'NO_PROTECTED_TOP3_EVIDENCE',
        'evidence': 'GSC-WINDOWS-RAW.json (28d/90d SA/G queries); MASTER-KEYWORD-UNIVERSE.csv',
        'limitations': 'No CTR benchmark or volume; low CTR may be normal for low volume.',
    })
write_csv('QUICK-WIN-REGISTER.csv', qw_fields, qw)

# ---- CANNIBALIZATION PREFLIGHT ----
cann_fields = ['issue_type', 'shared_query_or_phrase', 'pages', 'evidence', 'severity', 'preflight_recommendation', 'allow_deletion_or_merge_now', 'limitations']
cann = []
# 1) GSC query-page multi-page
for r in rows:
    if r['ownership_basis'] == 'GSC_90D_QUERY_PAGE_MULTI_CANDIDATE':
        g = gsc.get(r['normalized_keyword'])
        detail = '; '.join(f"{p} ({v['impressions']} imp, pos {round(v['_posw']/max(v['impressions'],1),2)})" for p, v in g['query_pages'].items())
        cann.append({'issue_type': 'GSC_SAME_QUERY_MULTIPLE_PAGES_90D_SA', 'shared_query_or_phrase': r['keyword'],
                     'pages': ';'.join(r['candidate_pages'].split(';')), 'evidence': detail,
                     'severity': 'REVIEW' if len(r['candidate_pages'].split(';')) <= 2 else 'HIGH_REVIEW',
                     'preflight_recommendation': 'Keep canonical owner; do not delete/merge before SEO-32 unless duplicate intent is proven; review internal anchors and H1 focus.',
                     'allow_deletion_or_merge_now': 'NO', 'limitations': 'GSC query-page rows may include parameterized/redirect history; check per page.'})
# 2) shared head phrase in primary keywords
phrase = 'حوكمة الذكاء الاصطناعي'
owners = [p for p in combined if phrase in p['primary'] or phrase in p['description']]
if owners:
    cann.append({'issue_type': 'SHARED_HEAD_PHRASE_DECLARED', 'shared_query_or_phrase': phrase,
                 'pages': ';'.join(p['path'] for p in owners),
                 'evidence': 'Primary/description declarations in registry and built pages; phrase appears in ' + str(len(owners)) + ' pages by design (topic coverage), not exact duplicate primary keyword.',
                 'severity': 'MONITOR', 'preflight_recommendation': 'Assign exact-match ownership to the best-fit page per intent (already one primary per page in registry); keep supporting pages differentiated; no mass merge.',
                 'allow_deletion_or_merge_now': 'NO', 'limitations': 'Broad head-term co-occurrence is not automatically cannibalization.'})
# 3) declared keyword collision beyond primary
collide = {n: v for n, v in reg_kw.items() if len(set(x[0] for x in v)) > 1}
for n, v in sorted(collide.items())[:60]:
    cann.append({'issue_type': 'SHARED_SECONDARY_KEYWORD_DECLARED', 'shared_query_or_phrase': min(x[2] for x in v),
                 'pages': ';'.join(sorted(set(f'{p} ({role})' for p, role, _ in v))),
                 'evidence': 'src/server/seo/page-registry.mjs shared keyword declaration',
                 'severity': 'LOW_MONITOR',
                 'preflight_recommendation': 'Secondary terms can legitimately appear on several pages; ensure each page has a distinct primary intent; no deletion now.',
                 'allow_deletion_or_merge_now': 'NO', 'limitations': 'Declaration overlap is not measured query cannibalization.'})
write_csv('CANNIBALIZATION-PREFLIGHT.csv', cann_fields, cann)

print('keywords', len(rows), 'rows; provenance', len(provenance), '; quick wins', len(qw), '; cannibalization', len(cann))
print('types', collections.Counter(r['keyword_type'] for r in rows))
print('classes', collections.Counter(r['opportunity_class'] for r in rows))
print('ownership', collections.Counter(r['ownership_basis'] for r in rows))
print('most common classes among P0/P1:')
for r in sorted([r for r in rows if r['opportunity_class'] in ('P0', 'P1')], key=lambda x: -x['opportunity_score_100'])[:20]:
    print(r['opportunity_class'], r['opportunity_score_100'], r['keyword'], '->', r['owning_page_path'])
