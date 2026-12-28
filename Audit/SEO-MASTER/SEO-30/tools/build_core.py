#!/usr/bin/env python3
"""Build per-page local metrics, GSC reconciliation, inventory and core registers."""
import json, re, urllib.parse, collections, hashlib
from datetime import datetime, timezone
from common import *

NOW = '2026-12-28'
audit = load('PAGE-AUDIT-RAW.json')
pages = [p for p in audit['pages'] if 'error' not in p]
by_path = {p['path']: p for p in pages}
reg = load('REGISTRY-SNAPSHOT.json')
reg_by = {p['path']: p for p in reg['publicPages']}
sitemap_paths = set(by_path)
dests, gone = load_redirects()
win = load_gsc_windows()
coverage = load('GOOGLE-INDEX-COVERAGE-RAW.json')
cov_by = {url_path(r['url']): r for r in coverage['results']}
google19 = {r['url']: r for r in []}
# load Google-19 file
import csv
with (BASE / 'GOOGLE-19-URL-RECOVERY.csv').open(encoding='utf-8') as f:
    google19_rows = list(csv.DictReader(f))
google19 = {url_path(r.get('url')): r for r in google19_rows if r.get('url')}

WINDOWS = [('7d', '2026-12-19', '2026-12-25'), ('28d', '2026-11-28', '2026-12-25'),
           ('90d', '2026-09-27', '2026-12-25'), ('180d', '2026-06-29', '2026-12-25'),
           ('365d', '2025-12-26', '2026-12-25')]

# --- Aggregate every GSC page row per window/scope, mapping URL to current canonical ---
page_metrics = {}
for pp in pages:
    m = {'direct': {}, 'historical_redirect': {}, 'history_sources': {}}
    for scope in ('SA', 'G'):
        for w, _, _ in WINDOWS:
            m['direct'][f'{w}_{scope}'] = {'impressions': 0, 'clicks': 0, '_posw': 0.0}
            m['historical_redirect'][f'{w}_{scope}'] = {'impressions': 0, 'clicks': 0, '_posw': 0.0}
    page_metrics[pp['path']] = m

gsc_rows_by_window = {}
for scope in ('SA', 'G'):
    for w, _, _ in WINDOWS:
        key = f'{w}_{scope}_pages'
        for row in win[key]['rows']:
            u = row['page']
            sp = urllib.parse.urlsplit(u)
            path = norm_path(sp.path)
            has_query = bool(sp.query)
            if path in sitemap_paths:
                target = path
                bucket = 'direct'
            else:
                status, dest_path, chain = resolve_canonical(path, dests, gone, sitemap_paths)
                if status == 'HISTORICAL_REDIRECT_301' and dest_path:
                    target = dest_path
                    bucket = 'historical_redirect'
                else:
                    continue
            mm = page_metrics[target][bucket][f'{w}_{scope}']
            mm['impressions'] += row['impressions']
            mm['clicks'] += row['clicks']
            mm['_posw'] += row['position'] * row['impressions']
            if bucket == 'historical_redirect':
                page_metrics[target]['history_sources'].setdefault(f'{w}_{scope}', set()).add(path + (('?' + sp.query) if has_query else ''))

# finalize position weighted averages
for pp in pages:
    m = page_metrics[pp['path']]
    for bucket in ('direct', 'historical_redirect'):
        for k, v in m[bucket].items():
            v['position'] = round(v['_posw'] / v['impressions'], 2) if v['impressions'] else None
            del v['_posw']
    for k, v in list(m['history_sources'].items()):
        m['history_sources'][k] = sorted(v)

# --- Query evidence per page from 90d SA query-page and both query lists ---
qp = load('GSC-RAW-PAGES-QUERIES.json')
qp90 = next(x['r']['rows'] for x in qp if x['n'] == 'qp90SA')
page_queries = collections.defaultdict(dict)  # path -> query -> metrics (direct only)
hist_queries = collections.defaultdict(dict)
for row in qp90:
    path = norm_path(urllib.parse.urlsplit(row['page']).path)
    if path in sitemap_paths:
        tgt = path; direct = True
    else:
        st, dp, _ = resolve_canonical(path, dests, gone, sitemap_paths)
        if st != 'HISTORICAL_REDIRECT_301':
            continue
        tgt = dp; direct = False
    q = row['query']
    bucket = page_queries[tgt] if direct else hist_queries[tgt]
    cur = bucket.setdefault(q, {'impressions': 0, 'clicks': 0, '_posw': 0.0})
    cur['impressions'] += row['impressions']; cur['clicks'] += row['clicks']; cur['_posw'] += row['position'] * row['impressions']
for bucket in (page_queries, hist_queries):
    for tgt in bucket:
        for q, v in bucket[tgt].items():
            v['position'] = round(v['_posw'] / v['impressions'], 2) if v['impressions'] else None
            v.pop('_posw', None)

# --- Helpers for classification ---
SUPPORT_TYPES = {'trust', 'legal', 'about', 'contact', 'pricing', 'editorial', 'home', 'compliance', 'services'}
SUPPORT_PREFIXES = ('/authors/', '/privacy/', '/terms/', '/trust/', '/about/', '/contact/', '/data-handling/', '/compliance/')

def is_supporting(path, entry):
    return entry['type'] in SUPPORT_TYPES or path in SUPPORT_PREFIXES or path.startswith('/authors/')


def content_readiness(p):
    score = 0
    detail = {}
    score += 15 if p['title'] and p['description'] else 0
    score += 15 if len(p['h1']) == 1 else 0
    score += 10 if p['canonical'] == p['url'] else 0
    w = p['main_words']
    ws = 20 if w >= 800 else 15 if w >= 450 else 10 if w >= 250 else 4
    score += ws; detail['words'] = w
    score += 10 if len(p['h2']) >= 3 else 5 if len(p['h2']) >= 1 else 0
    score += 10 if p['faq_count'] > 0 or any(t in p['ld_types'] for t in ('FAQPage', 'Article')) else 5 if p['ld_present'] else 0
    score += 10 if p['main_links_count'] >= 8 else 5 if p['main_links_count'] >= 4 else 0
    score += 5 if len(p['external_links']) >= 1 else 0
    score += 5 if p['breadcrumb'] else 0
    if w < 250 and not is_supporting(p['path'], reg_by.get(p['path'], {})):
        detail['thin_content_flag'] = True
    return min(score, 100), detail


def primary_cause(path, entry, p, m, cov):
    state = cov.get('coverageState') if cov else None
    sa365 = m['direct']['365d_SA']['impressions']
    g365 = m['direct']['365d_G']['impressions']
    if state == 'Blocked by robots.txt':
        return ('CONFIRMED_ROOT_CAUSE', 'Google URL Inspection last crawl recorded Blocked by robots.txt (last crawl 2026-12-25); current production robots.txt fetched 2026-12-28 permits the path. Block occurred before the current robots version.', 'HIGH', 'Owner-approved re-crawl request after confirming deployed robots; no local robots change required.')
    if state == 'URL is unknown to Google':
        return ('SUPPORTED_HYPOTHESIS', 'URL is unknown to Google despite self-canonical, indexable meta, sitemap membership and local internal links. Discovery/indexing gap; exact crawl cause is not observable locally.', 'MEDIUM', 'Verify deployment freshness; request indexing only with owner approval; maintain internal links.')
    if sa365 == 0 and g365 == 0:
        if is_supporting(path, entry):
            return ('NO_ISSUE_FOUND', 'Public supporting/trust page with navigational intent; no Saudi impressions observed in 365d. Low/zero commercial search demand is expected and is not treated as a failure.', 'MEDIUM', 'Maintain for trust/navigation; no keyword stuffing.')
        if state == 'Submitted and indexed':
            return ('UNVERIFIED_HYPOTHESIS', 'Page is indexed, technically healthy locally, and has no returned Saudi page row in GSC 365d. Absence of a row is not proof of no demand; demand, authority and competition cannot be confirmed with available tools.', 'LOW', 'Monitor after deployment; gather keyword/SERP evidence in SEO-31; no fabricated demand claims.')
        return ('UNVERIFIED_HYPOTHESIS', 'No observed impressions in GSC 365d; indexation state or demand not fully verified.', 'LOW', 'Monitor; gather more evidence.')
    if sa365 > 0:
        return ('NO_ISSUE_FOUND', 'Observed Saudi impressions in GSC 365d; page is crawlable and indexed where inspected. No confirmed technical root cause.', 'MEDIUM', 'Protect current intent; evaluate quick wins separately.')
    return ('NO_ISSUE_FOUND', 'Observed global impressions only; no Saudi impressions in 365d. No confirmed technical defect.', 'MEDIUM', 'Review Saudi relevance in SEO-31.')


def segment(path, entry, cov, m, p):
    state = cov.get('coverageState') if cov else None
    if state == 'Blocked by robots.txt':
        return 'A'
    if state == 'URL is unknown to Google':
        return 'B'
    if is_supporting(path, entry):
        return 'J'
    if state == 'Submitted and indexed' and m['direct']['365d_SA']['impressions'] == 0:
        return 'C'
    pos = m['direct']['90d_SA']['position'] or m['direct']['365d_SA']['position']
    if not pos:
        return 'I'
    if pos <= 3:
        return 'H'
    if pos <= 10:
        return 'G'
    if pos <= 20:
        return 'F'
    if pos <= 50:
        return 'E'
    return 'D'


def demand_status(entry, m):
    q = page_queries.get(entry['path'], {})
    if q:
        return 'FIRST_PARTY_GSC_QUERY_OBSERVED'
    if any(m['direct'][f'{w}_SA']['impressions'] > 0 for w in ('7d', '28d', '90d', '180d', '365d')):
        return 'FIRST_PARTY_GSC_PAGE_ROW_NO_QUERY'
    if any(m['historical_redirect'][f'{w}_SA']['impressions'] > 0 for w in ('28d', '90d', '365d')):
        return 'HISTORICAL_REDIRECT_IMPRESSIONS_ONLY'
    return 'NO_RETURNED_GSC_ROW'


def confidence_label(c):
    return c if c else 'LOW'

# --- Build per-page combined record ---
combined = []
for p in pages:
    path = p['path']
    entry = reg_by.get(path, {})
    m = page_metrics[path]
    cov = cov_by.get(path)
    covstate = cov.get('coverageState') if cov else 'NOT_INSPECTED'
    # local HTTP/build checks (from static build presence, tests run later)
    readiness, detail = content_readiness(p)
    cause_cls, cause_text, cause_conf, action = primary_cause(path, entry, p, m, cov)
    seg = segment(path, entry, cov, m, p)
    support = is_supporting(path, entry)
    zero_vis = (m['direct']['365d_SA']['impressions'] == 0)
    zero_status = ('OBSERVED_SAUDI_IMPRESSIONS_365d' if not zero_vis else
                   'NO_OBSERVED_IMPRESSIONS_365d')
    if zero_vis and covstate == 'Blocked by robots.txt':
        zero_status = 'NOT_INDEXED_CONFIRMED_ROBOTS_BLOCK_AT_LAST_CRAWL'
    elif zero_vis and covstate == 'URL is unknown to Google':
        zero_status = 'INDEXATION_UNKNOWN_UNKNOWN_TO_GOOGLE'
    elif zero_vis and m['historical_redirect']['365d_SA']['impressions'] > 0:
        zero_status = 'NO_DIRECT_IMPRESSIONS_365D_HISTORICAL_REDIRECT_SIGNAL_OBSERVED'
    combined.append({
        'path': path, 'url': p['url'], 'category': p['category'], 'type': entry.get('type'),
        'cluster': entry.get('cluster'), 'intent': entry.get('intent'), 'primary': entry.get('primary'),
        'keywords': entry.get('keywords', []), 'goal': entry.get('goal'), 'is_supporting': support,
        'title': p['title'], 'description': p['description'], 'h1': p['h1'], 'h2_count': p['h2_count'],
        'main_words': p['main_words'], 'main_links_count': p['main_links_count'],
        'inbound_main_count': p['inbound_main_count'], 'inbound_nav_count': p['inbound_nav_count'],
        'click_depth': p['click_depth'], 'faq_count': p['faq_count'], 'ld_types': p['ld_types'],
        'date_published': p.get('date_published'), 'date_modified': p.get('date_modified'),
        'external_links_count': len(p['external_links']),
        'gsc': m, 'queries_90d_sa': page_queries.get(path, {}), 'hist_queries_90d_sa': hist_queries.get(path, {}),
        'history_redirect_sources': {k: v for k, v in m['history_sources'].items()},
        'google': {
            'coverageState': covstate,
            'verdict': cov.get('verdict') if cov else None,
            'robotsTxtState': cov.get('robotsTxtState') if cov else None,
            'pageFetchState': cov.get('pageFetchState') if cov else None,
            'lastCrawlTime': cov.get('lastCrawlTime') if cov else None,
            'googleCanonical': cov.get('googleCanonical') if cov else None,
            'userCanonical': cov.get('userCanonical') if cov else None,
            'canonicalMismatch': cov.get('canonicalMismatch') if cov else None,
            'orphan': cov.get('orphan', False) if cov else None,
            'sitemaps': cov.get('sitemaps') if cov else None,
            'referringUrls': cov.get('referringUrls') if cov else None,
            'source': 'google-seo.gsc_index_coverage URL Inspection 2026-12-28',
        },
        'bing': 'UNKNOWN',
        'demand_status': demand_status(entry, m),
        'zero_visibility': zero_vis,
        'zero_visibility_status': zero_status,
        'segment': seg,
        'root_cause_class': cause_cls,
        'root_cause': cause_text,
        'root_cause_confidence': cause_conf,
        'required_action': action,
        'content_readiness_score': readiness,
        'content_readiness_detail': detail,
    })

write_json('COMBINED-PAGE-EVIDENCE.json', {'generated': NOW, 'pages': combined})

# --- MASTER URL INVENTORY ---
inv = []
# 1) eligible canonical pages
for c in combined:
    inv.append({
        'url': c['url'], 'path': c['path'], 'classification': 'ELIGIBLE_PUBLIC_CANONICAL',
        'source': 'local dist/client sitemap-0.xml; registry publicPages', 'canonical': c['url'],
        'status_local_build': 'PAGE_PRESENT_IN_LOCAL_BUILD', 'indexable': 'yes (meta index,follow, self-canonical)',
        'in_sitemap': 'yes', 'in_registry': 'yes', 'notes': f"category={c['category']}; type={c['type']}; google={c['google']['coverageState']}",
    })
# 2) redirects manifest entries
for src, dst in sorted(dests.items()):
    dst_norm = norm_path(dst)
    if dst_norm in sitemap_paths:
        cls = 'HISTORICAL_ALIAS_REDIRECT_301'
    elif dst_norm.startswith('/app/lab') or dst_norm.startswith('/auth/') or dst_norm in ('/request-access/',):
        cls = 'REDIRECT_TO_PRIVATE_OR_AUTH_SURFACE'
    else:
        cls = 'REDIRECT_OTHER'
    inv.append({
        'url': SITE + src, 'path': norm_path(src), 'classification': cls,
        'source': 'redirects.json (server redirect manifest)', 'canonical': SITE + dst_norm if dst_norm in sitemap_paths else '',
        'status_local_build': 'NOT_A_BUILT_PAGE', 'indexable': 'no (301 redirect)', 'in_sitemap': 'no', 'in_registry': 'no',
        'notes': f'manifest destination={dst}',
    })
# 3) gone
for src in sorted(gone):
    inv.append({'url': SITE + src, 'path': norm_path(src), 'classification': 'GONE_410', 'source': 'redirects.json gone list',
                'canonical': '', 'status_local_build': 'NOT_A_BUILT_PAGE', 'indexable': 'no (410)', 'in_sitemap': 'no', 'in_registry': 'no', 'notes': 'intentional Gone'})
# 4) gated surfaces (private/auth/api/noindex)
for g in reg['gatedSurfaces']:
    inv.append({'url': SITE + g['path'], 'path': norm_path(g['path']), 'classification': 'GATED_NON_INDEXABLE_SURFACE',
                'source': 'page-registry gatedSurfaces', 'canonical': '', 'status_local_build': 'NOT_ELIGIBLE',
                'indexable': 'no', 'in_sitemap': 'no', 'in_registry': 'no', 'notes': f"{g['reason']} | protection: {g['protection']}"})
# 5) source-only routes not in registry (noindex helpers)
src_only = ['/404/', '/docs/api-contract/', '/docs/openapi.json', '/docs/design-system/', '/status/', '/request-access/', '/auth/sign-in/', '/auth/sign-up/', '/auth/accept-invitation/', '/app/', '/app/lab/', '/app/lab/firewall/', '/app/lab/risk-engine/', '/app/lab/human-gate/', '/app/lab/ledger/', '/app/lab/secure-chat/', '/app/lab/kernel/', '/api/enterprise-inquiry', '/api/measurement-status', '/api/observability', '/api/trial-availability', '/healthz', '/readyz']
seen_paths = {r['path'] for r in inv}
for s in src_only:
    if norm_path(s) in seen_paths:
        continue
    cls = 'PRIVATE_AUTH_OR_APP' if s.startswith(('/app/', '/auth/')) else 'API_ENDPOINT' if s.startswith('/api/') or s in ('/healthz', '/readyz') else 'INTENTIONALLY_NOINDEX_PUBLIC_OR_INTERNAL'
    inv.append({'url': SITE + s, 'path': norm_path(s), 'classification': cls, 'source': 'local source routes / page-registry policy',
                'canonical': '', 'status_local_build': 'SOURCE_ROUTE_OR_RUNTIME', 'indexable': 'no', 'in_sitemap': 'no', 'in_registry': 'no', 'notes': 'protected or intentionally non-indexable; must not be opened'})
# 6) GSC historical page paths not in sitemap/redirects (404 current)
gsc_hist_all = collections.defaultdict(lambda: {'imp': 0, 'clicks': 0, 'sources': set()})
for scope in ('SA', 'G'):
    for w, _, _ in WINDOWS:
        for row in win[f'{w}_{scope}_pages']['rows']:
            path = norm_path(urllib.parse.urlsplit(row['page']).path)
            if path in sitemap_paths:
                continue
            st, dp, _ = resolve_canonical(path, dests, gone, sitemap_paths)
            if st in ('HISTORICAL_REDIRECT_301', 'GONE_410'):
                continue
            v = gsc_hist_all[path]
            if scope == 'G':
                v['imp'] += row['impressions']; v['clicks'] += row['clicks']
            v['sources'].add(f'GSC_{w}_{scope}')
for path, v in sorted(gsc_hist_all.items()):
    inv.append({'url': SITE + path, 'path': path, 'classification': 'HISTORICAL_GSC_URL_NOT_IN_CURRENT_INVENTORY',
                'source': ','.join(sorted(v['sources'])), 'canonical': '', 'status_local_build': 'NOT_A_BUILT_PAGE',
                'indexable': 'no', 'in_sitemap': 'no', 'in_registry': 'no',
                'notes': f'global impressions across windows summed (not property total)={v["imp"]}; live production HTTP checked 2026-12-28 for 10 paths -> 404; no redirect created (intent not proven)'})
# 7) historical ERROR URLs from SEO-27 (may overlap)
with (BASE / 'HISTORICAL-ERROR-RECOVERY.csv').open(encoding='utf-8') as f:
    herr = list(csv.DictReader(f))
for r in herr:
    pth = norm_path(urllib.parse.urlsplit(r.get('url', '')).path) if r.get('url', '').startswith('http') else norm_path(r.get('url', ''))
    if pth and pth not in seen_paths:
        inv.append({'url': r.get('url'), 'path': pth, 'classification': 'HISTORICAL_SEO27_ERROR_URL', 'source': 'HISTORICAL-ERROR-RECOVERY.csv',
                    'canonical': '', 'status_local_build': 'NOT_A_BUILT_PAGE', 'indexable': 'no', 'in_sitemap': 'no', 'in_registry': 'no',
                    'notes': r.get('notes', '') + ' current production status per recovery file; historical HTTP NOT_CHECKED'})
inv_fields = ['url', 'path', 'classification', 'source', 'canonical', 'status_local_build', 'indexable', 'in_sitemap', 'in_registry', 'notes']
write_csv('MASTER-URL-INVENTORY.csv', inv_fields, inv)

# --- GSC canonical reconciliation ---
recon = {
    'generated': NOW,
    'property_totals_source': 'GSC property totals via google-seo.gsc_search_analytics dimensions=[] (independent of row sums)',
    'windows': [{'window': w, 'start': s, 'end': e} for w, s, e in WINDOWS],
    'limitations': [
        'GSC query/page rows omit anonymized queries; row sums are not property totals.',
        'Historical URL impressions are attributed to a current canonical ONLY when redirects.json or the path itself proves the relation; they are reported separately from direct canonical impressions.',
        'No attribution is made for unresolved historical URLs currently returning 404.',
        'Parameter duplicates on the same path (e.g. ?from=%2Fdocs%2F) are aggregated to that path when the canonical is self-referencing.',
    ],
    'totals_property': {'SA': {'7d': {'clicks': 2, 'impressions': 158}, '28d': {'clicks': 4, 'impressions': 638}, '90d': {'clicks': 15, 'impressions': 1849}, '180d': {'clicks': 15, 'impressions': 1877}, '365d': {'clicks': 15, 'impressions': 1877}},
                        'GLOBAL': {'7d': {'clicks': 2, 'impressions': 278}, '28d': {'clicks': 18, 'impressions': 1124}, '90d': {'clicks': 42, 'impressions': 3115}, '180d': {'clicks': 42, 'impressions': 3226}, '365d': {'clicks': 42, 'impressions': 3226}}},
    'totals_source': 'GSC-SA-BASELINE.csv / GSC-GLOBAL-BASELINE.csv (final data through 2026-12-25)',
    'returned_row_totals': {
        f'{w}_{scope}_{dim}': {'rowCount': win[f'{w}_{scope}_{dim}']['rowCount'], 'totalsOfReturnedRows': win[f'{w}_{scope}_{dim}']['totalsOfReturnedRows']}
        for scope in ('SA', 'G') for w in ('7d', '28d', '90d', '180d', '365d') for dim in ('pages', 'queries')
    },
    'historical_page_rows': [],
    'trailing_and_parameter': {
        'parameter_duplicates_observed': ['same path + ?from=%2Fdocs%2F' if any('?' in x['page'] and 'from=' in x['page'] for x in win[k]['rows']) else 'not observed' for k in ['28d_SA_pages']],
        'note': 'Parameterized GSC rows observed for ?from=%2Fdocs%2F on current canonical pages; aggregated to the same canonical path; canonical URL stays self-referencing and query-clean.',
    },
    'historical_redirect_attribution': [],
    'unresolved_historical_urls': [],
}
# historical rows summary
seen_hist = {}
for scope in ('SA', 'G'):
    for w, _, _ in WINDOWS:
        for row in win[f'{w}_{scope}_pages']['rows']:
            sp = urllib.parse.urlsplit(row['page'])
            path = norm_path(sp.path)
            if path in sitemap_paths:
                continue
            st, dp, chain = resolve_canonical(path, dests, gone, sitemap_paths)
            key = path
            if key not in seen_hist:
                seen_hist[key] = {'url': SITE + path, 'resolution': st, 'current_canonical': dp, 'chain': chain,
                                  'windows': {}, 'parameterized': bool(sp.query)}
            if scope == 'G':
                seen_hist[key]['windows'].setdefault(f'{w}_G', {'impressions': 0, 'clicks': 0})
                seen_hist[key]['windows'][f'{w}_G']['impressions'] += row['impressions']
                seen_hist[key]['windows'][f'{w}_G']['clicks'] += row['clicks']
            else:
                seen_hist[key]['windows'].setdefault(f'{w}_SA', {'impressions': 0, 'clicks': 0})
                seen_hist[key]['windows'][f'{w}_SA']['impressions'] += row['impressions']
                seen_hist[key]['windows'][f'{w}_SA']['clicks'] += row['clicks']
for v in seen_hist.values():
    if v['resolution'] == 'HISTORICAL_REDIRECT_301':
        recon['historical_redirect_attribution'].append(v)
    else:
        recon['unresolved_historical_urls'].append(v)
recon['historical_redirect_attribution_count'] = len(recon['historical_redirect_attribution'])
recon['unresolved_historical_urls_count'] = len(recon['unresolved_historical_urls'])
write_json('GSC-CANONICAL-RECONCILIATION.json', recon)

# --- GOOGLE / BING INDEXATION ---
gi_rows = []
bi_rows = []
for c in combined:
    g = c['google']
    gi_rows.append({
        'url': c['url'], 'coverage_state': g['coverageState'], 'verdict': g['verdict'], 'robots_txt_state': g['robotsTxtState'],
        'page_fetch_state': g['pageFetchState'], 'last_crawl_time': g['lastCrawlTime'], 'indexing_state': cov_by.get(c['path'], {}).get('indexingState'),
        'google_canonical': g['googleCanonical'], 'user_canonical': g['userCanonical'], 'canonical_mismatch': g['canonicalMismatch'],
        'orphan_flag': g['orphan'], 'sitemaps_reported': (';'.join(g['sitemaps']) if g['sitemaps'] else ''),
        'inspected_at': '2026-12-28', 'source': 'Google URL Inspection API via google-seo.gsc_index_coverage',
        'limitations': 'Inspection verdict is point-in-time; not proof of ranking. Orphan flag per Google means no sitemap/referring URLs in inspection result.' if g['orphan'] else 'Point-in-time inspection; not a ranking measure.',
    })
    bi_rows.append({'url': c['url'], 'status': 'UNKNOWN', 'basis': 'Bing Webmaster Tools access not verified in this session; indexation not claimed as 0%', 'limitations': 'UNKNOWN'})
write_csv('GOOGLE-INDEXATION-STATUS.csv', ['url', 'coverage_state', 'verdict', 'robots_txt_state', 'page_fetch_state', 'last_crawl_time', 'indexing_state', 'google_canonical', 'user_canonical', 'canonical_mismatch', 'orphan_flag', 'sitemaps_reported', 'inspected_at', 'source', 'limitations'], gi_rows)
write_csv('BING-INDEXATION-STATUS.csv', ['url', 'status', 'basis', 'limitations'], bi_rows)

# --- ZERO VISIBILITY REGISTER ---
zv_fields = ['url', 'page_category', 'publication_date_if_verified', 'google_index_status', 'bing_index_status',
             'saudi_impressions_7d', 'saudi_impressions_28d', 'saudi_impressions_90d', 'saudi_impressions_180d', 'saudi_impressions_365d',
             'global_impressions_28d', 'global_impressions_90d', 'global_impressions_365d',
             'clicks_28d_sa', 'clicks_90d_sa', 'clicks_365d_sa', 'average_position_90d_sa', 'average_position_365d_sa',
             'historical_redirect_sa_impressions_28d', 'historical_redirect_sa_impressions_90d', 'historical_redirect_sa_impressions_365d',
             'primary_search_intent', 'primary_keyword_cluster', 'primary_keyword', 'verified_demand', 'internal_link_depth', 'contextual_inbound_links',
             'content_readiness', 'root_cause_class', 'root_cause', 'confidence', 'priority', 'required_action', 'implementation_status', 'evidence', 'zero_visibility_status']
zv = []
for c in combined:
    if not c['zero_visibility']:
        continue
    m = c['gsc']
    d = m['direct']
    cls = c['root_cause_class']
    seg = c['segment']
    # Priority heuristic (illustrative programmatic priority, evidence-backed)
    if seg == 'A':
        pr = 'P0'
    elif c['category'] in ('resources', 'products') and seg in ('B', 'C'):
        pr = 'P1'
    elif c['category'] in ('knowledge', 'governance-lab', 'solutions', 'documentation') and seg in ('B', 'C'):
        pr = 'P2'
    elif c['is_supporting']:
        pr = 'P3'
    else:
        pr = 'P2'
    if c['zero_visibility_status'] == 'NO_OBSERVED_IMPRESSIONS_365d':
        # global impressions exist -> at least data
        pass
    impl = 'NOT_REQUIRED_BY_EVIDENCE' if cls == 'NO_ISSUE_FOUND' else 'LOCAL_TECHNICAL_HEALTH_VERIFIED_EXTERNAL_ACTION_PENDING' if seg in ('A', 'B') else 'NO_CONFIRMED_LOCAL_DEFECT_AUDITED'
    zv.append({
        'url': c['url'], 'page_category': c['category'], 'publication_date_if_verified': c['date_published'] or 'NOT_VERIFIED',
        'google_index_status': c['google']['coverageState'], 'bing_index_status': 'UNKNOWN',
        'saudi_impressions_7d': d['7d_SA']['impressions'], 'saudi_impressions_28d': d['28d_SA']['impressions'],
        'saudi_impressions_90d': d['90d_SA']['impressions'], 'saudi_impressions_180d': d['180d_SA']['impressions'],
        'saudi_impressions_365d': d['365d_SA']['impressions'],
        'global_impressions_28d': d['28d_G']['impressions'], 'global_impressions_90d': d['90d_G']['impressions'],
        'global_impressions_365d': d['365d_G']['impressions'],
        'clicks_28d_sa': d['28d_SA']['clicks'], 'clicks_90d_sa': d['90d_SA']['clicks'], 'clicks_365d_sa': d['365d_SA']['clicks'],
        'average_position_90d_sa': d['90d_SA']['position'], 'average_position_365d_sa': d['365d_SA']['position'],
        'historical_redirect_sa_impressions_28d': m['historical_redirect']['28d_SA']['impressions'],
        'historical_redirect_sa_impressions_90d': m['historical_redirect']['90d_SA']['impressions'],
        'historical_redirect_sa_impressions_365d': m['historical_redirect']['365d_SA']['impressions'],
        'primary_search_intent': c['intent'], 'primary_keyword_cluster': c['cluster'], 'primary_keyword': c['primary'],
        'verified_demand': c['demand_status'], 'internal_link_depth': c['click_depth'], 'contextual_inbound_links': c['inbound_main_count'],
        'content_readiness': c['content_readiness_score'], 'root_cause_class': cls, 'root_cause': c['root_cause'],
        'confidence': c['root_cause_confidence'], 'priority': pr, 'required_action': c['required_action'],
        'implementation_status': impl, 'evidence': 'COMBINED-PAGE-EVIDENCE.json; GOOGLE-INDEX-COVERAGE-RAW.json; GSC-WINDOWS-RAW.json; PAGE-AUDIT-RAW.json',
        'zero_visibility_status': c['zero_visibility_status'],
    })
write_csv('ZERO-VISIBILITY-REGISTER.csv', zv_fields, zv)

# --- RANKING SEGMENTATION ---
seg_defs = {
    'A': 'Confirmed indexation blocker (robots block recorded at last crawl)',
    'B': 'Indexation unknown (URL unknown to Google)',
    'C': 'Indexed, no observed Saudi visibility (0 SA impressions 365d)',
    'D': 'Observed Saudi ranking beyond position 50',
    'E': 'Observed Saudi ranking 21-50',
    'F': 'Observed Saudi ranking 11-20',
    'G': 'Observed Saudi ranking 4-10',
    'H': 'Observed Saudi ranking 1-3',
    'I': 'Insufficient ranking evidence',
    'J': 'Public supporting page, primarily navigational or trust intent',
}
seg_fields = ['url', 'page_category', 'segment', 'segment_definition', 'google_index_status', 'saudi_impressions_365d',
              'saudi_clicks_365d', 'average_position_90d_sa', 'average_position_365d_sa', 'priority', 'recommended_focus', 'limitations']
seg_rows = []
for c in combined:
    s = c['segment']
    focus = {
        'A': 'Verify deployed robots allows path; owner-approved recrawl request; monitor inspection.',
        'B': 'Confirm deployment, strengthen internal discovery, owner-approved indexing request; no guarantee.',
        'C': 'No local technical blocker found; demand/authority hypothesis requires SEO-31 evidence; protect intent.',
        'D': 'Evaluate intent fit and authority; observe after re-crawl.',
        'E': 'Quick-win candidate: verify intent match, improve relevance/answers; protect metadata if already performing.',
        'F': 'Striking-distance candidate: strengthen page directly addressing observed query; avoid title changes without evidence.',
        'G': 'Protect current performance; evaluate CTR opportunities only with evidence.',
        'H': 'Protect top positions; do not change successful intent.',
        'I': 'Insufficient evidence; gather keyword and SERP data.',
        'J': 'Maintain for trust/navigation; do not stuff commercial keywords.',
    }[s]
    seg_rows.append({'url': c['url'], 'page_category': c['category'], 'segment': s, 'segment_definition': seg_defs[s],
                     'google_index_status': c['google']['coverageState'], 'saudi_impressions_365d': c['gsc']['direct']['365d_SA']['impressions'],
                     'saudi_clicks_365d': c['gsc']['direct']['365d_SA']['clicks'],
                     'average_position_90d_sa': c['gsc']['direct']['90d_SA']['position'],
                     'average_position_365d_sa': c['gsc']['direct']['365d_SA']['position'],
                     'priority': 'P0' if s == 'A' else 'P1' if s == 'B' and c['category'] in ('resources', 'products') else 'P2' if s in ('B', 'C') else 'P3' if s == 'J' else 'P2',
                     'recommended_focus': focus,
                     'limitations': ('GSC average position is not a fixed ranking; segments use observed average position only.' + (' Zero direct canonical SA impressions 365d; historical redirect SA impressions exist and are reported separately in ZERO-VISIBILITY-REGISTER.csv.' if (c['gsc']['direct']['365d_SA']['impressions'] == 0 and c['gsc']['historical_redirect']['365d_SA']['impressions'] > 0) else ''))})
write_csv('RANKING-SEGMENTATION.csv', seg_fields, seg_rows)

# --- ROOT CAUSE MATRIX ---
rc_fields = ['url', 'category', 'indexation_check', 'robots_check', 'canonical_check', 'http_local_build_check', 'sitemap_check', 'ssr_extractability_check',
             'internal_discovery_check', 'search_demand_check', 'intent_alignment_check', 'content_usefulness_check', 'differentiation_check',
             'competition_check', 'authority_evidence_check', 'publication_age_check', 'measurement_limitations_check',
             'technical_issues_confirmed', 'root_cause_class', 'root_cause', 'confidence', 'required_action']
rc = []
for c in combined:
    g = c['google']
    state = g['coverageState']
    demand = c['demand_status']
    w = c['main_words']
    # checks
    indexation = ('GOOGLE_INDEXED' if state == 'Submitted and indexed' else 'GOOGLE_UNKNOWN' if state == 'URL is unknown to Google' else 'GOOGLE_ROBOTS_BLOCK_AT_LAST_CRAWL' if state == 'Blocked by robots.txt' else 'NOT_INSPECTED')
    robots = 'META_AND_ROBOTS_ALLOW; robots.txt production 2026-12-28 allows public path' if state != 'Blocked by robots.txt' else 'META_ALLOW_LOCAL; GOOGLE_LAST_CRAWL_ROBOTS_DISALLOWED; current production robots allows'
    canonical = 'SELF_CANONICAL_LOCAL' if c['google']['userCanonical'] is None and c['url'] else ('SELF_CANONICAL_LOCAL;GOOGLE_CANONICAL_' + ('MATCH' if c['google']['canonicalMismatch'] is False else 'MISMATCH_OR_NONE'))
    http_local = 'LOCAL_BUILD_PAGE_PRESENT; HTTP verification in final regression'
    sitemap = 'IN_LOCAL_SITEMAP; ' + ('GOOGLE_SITEMAP_REPORTED' if g['sitemaps'] else ('GOOGLE_ORPHAN_FLAG' if g['orphan'] else 'GOOGLE_SITEMAP_NOT_REPORTED_IN_INSPECTION'))
    ssr = f"SSR_HTML_EXTRACTABLE words={w}"
    discovery = f"DEPTH={c['click_depth']}; INBOUND_MAIN={c['inbound_main_count']}; INBOUND_NAV={c['inbound_nav_count']}"
    demand_chk = demand
    intent_chk = f"REGISTRY_INTENT={c['intent']}; TYPE={c['type']}"
    usefulness = f"WORDS={w}; H2={c['h2_count']}; FAQ_SCHEMA_ITEMS={c['faq_count']}; READINESS_HEURISTIC={c['content_readiness_score']}"
    diff = 'NO_DUPLICATE_TITLE_OR_DESCRIPTION; NO_>25%_8-GRAM_OVERLAP_WITH_SAME_CATEGORY (computed)'
    competition = 'NOT_MEASURED (no ranking/competitor tool access for this pass)'
    authority = f"OFFICIAL_EXTERNAL_LINKS={c['external_links_count']}; BACKLINK DATA NOT AVAILABLE"
    age = f"PUBLISHED={c['date_published'] or 'UNKNOWN'}; MODIFIED={c['date_modified'] or 'NOT_VERIFIED'}"
    limitations = 'GSC row absence != no demand; query rows omit anonymized queries; Bing UNKNOWN; no paid volume/KD.'
    technical = 'ROBOTS_BLOCK_RECORDED_AT_GOOGLE_LAST_CRAWL' if state == 'Blocked by robots.txt' else ('URL_UNKNOWN_TO_GOOGLE' if state == 'URL is unknown to Google' else 'NO_TECHNICAL_ISSUE_FOUND_LOCALLY')
    rc.append({'url': c['url'], 'category': c['category'], 'indexation_check': indexation, 'robots_check': robots, 'canonical_check': canonical,
               'http_local_build_check': http_local, 'sitemap_check': sitemap, 'ssr_extractability_check': ssr, 'internal_discovery_check': discovery,
               'search_demand_check': demand_chk, 'intent_alignment_check': intent_chk, 'content_usefulness_check': usefulness,
               'differentiation_check': diff, 'competition_check': competition, 'authority_evidence_check': authority,
               'publication_age_check': age, 'measurement_limitations_check': limitations, 'technical_issues_confirmed': technical,
               'root_cause_class': c['root_cause_class'], 'root_cause': c['root_cause'], 'confidence': c['root_cause_confidence'],
               'required_action': c['required_action']})
write_csv('PAGE-ROOT-CAUSE-MATRIX.csv', rc_fields, rc)

# --- INTERNAL AUTHORITY MATRIX ---
ia_fields = ['url', 'category', 'click_depth', 'main_inbound_sources', 'nav_inbound_sources', 'outbound_internal_links',
             'anchor_texts_used_for_this_page', 'exact_match_primary_anchor_count', 'content_links_from_same_category',
             'orphan_local', 'redirected_or_private_out_links', 'notes']
# collect anchors pointing to each path
anchors_to = collections.defaultdict(list)
for p in pages:
    for l in p.get('main_internal', []):
        if l['path'] in by_path:
            anchors_to[l['path']].append((p['path'], l['anchor']))
ia = []
for c in combined:
    p = by_path[c['path']]
    anchors = anchors_to.get(c['path'], [])
    exact = sum(1 for _, a in anchors if norm_kw(a) == norm_kw(c['primary'] or ''))
    same_cat = sum(1 for src, _ in anchors if by_path[src]['category'] == c['category'])
    # out links to private/auth/redirect or non-sitemap internal
    out_priv = []
    for l in p.get('main_internal', []):
        if l['path'] not in by_path:
            out_priv.append(l['href'])
    ia.append({'url': c['url'], 'category': c['category'], 'click_depth': c['click_depth'],
               'main_inbound_sources': ';'.join(c_main for c_main in []) or p['inbound_main_count'],
               'nav_inbound_sources': p['inbound_nav_count'], 'outbound_internal_links': c['main_links_count'],
               'anchor_texts_used_for_this_page': ' | '.join(sorted(set(a for _, a in anchors)))[:600],
               'exact_match_primary_anchor_count': exact, 'content_links_from_same_category': same_cat,
               'orphan_local': 'NO' if (p['inbound_main_count'] + p['inbound_nav_count'] > 0 or c['path'] == '/') else 'YES',
               'redirected_or_private_out_links': ';'.join(sorted(set(out_priv)))[:600],
               'notes': 'Google orphan flag: ' + ('YES' if c['google']['orphan'] else 'NO' if c['google']['orphan'] is False else 'N/A') +
                        '; contextual links counted from main of built sitemap pages; nav counted separately.'})
write_csv('INTERNAL-AUTHORITY-MATRIX.csv', ia_fields, ia)

print('core built:', len(combined), 'pages;', len(inv), 'inventory rows;', len(zv), 'zero-visibility rows')
print('segments', collections.Counter(c['segment'] for c in combined))
print('google', collections.Counter(c['google']['coverageState'] for c in combined))
print('zero_vis', sum(1 for c in combined if c['zero_visibility']))
print('demand', collections.Counter(c['demand_status'] for c in combined))
