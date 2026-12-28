#!/usr/bin/env python3
"""Deterministic local extraction of eligible public pages from dist/client."""
import json, re, html, urllib.parse, xml.etree.ElementTree as ET
from pathlib import Path
from collections import defaultdict, Counter

ROOT = Path('dist/client')
OUT = Path('Audit/SEO-MASTER/SEO-30')

def text_of(fragment: str) -> str:
    s = re.sub(r'<script\b.*?</script>', ' ', fragment, flags=re.S|re.I)
    s = re.sub(r'<style\b.*?</style>', ' ', s, flags=re.S|re.I)
    s = re.sub(r'<[^>]+>', ' ', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()

def attrs(tag: str):
    return {m.group(1).lower(): html.unescape(m.group(2) or '') for m in re.finditer(r'([a-zA-Z:_-]+)\s*=\s*"([^"]*)"', tag)}

def strip_tags(s): return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',s))).strip()

def parse_page(path: Path, url: str):
    raw = path.read_text(encoding='utf-8')
    head = raw.split('</head>',1)[0]
    body = raw.split('</head>',1)[1] if '</head>' in raw else raw
    main_m = re.search(r'<main\b[^>]*>(.*?)</main>', body, flags=re.S|re.I)
    main = main_m.group(1) if main_m else ''
    def meta(name):
        m = re.search(r'<meta\s+[^>]*(?:name|property)="%s"[^>]*content="([^"]*)"' % re.escape(name), head) \
            or re.search(r'<meta\s+[^>]*content="([^"]*)"[^>]*(?:name|property)="%s"' % re.escape(name), head)
        return html.unescape(m.group(1)) if m else None
    title_m = re.search(r'<title>(.*?)</title>', head, flags=re.S)
    title = html.unescape(title_m.group(1)).strip() if title_m else None
    can_m = re.search(r'<link\s+[^>]*rel="canonical"[^>]*href="([^"]*)"', head) or re.search(r'<link\s+[^>]*href="([^"]*)"[^>]*rel="canonical"', head)
    canonical = html.unescape(can_m.group(1)) if can_m else None
    robots = meta('robots')
    desc = meta('description')
    og_title = meta('og:title'); og_desc = meta('og:description'); og_image = meta('og:image')
    html_tag = re.search(r'<html\b[^>]*>', raw)
    lang = attrs(html_tag.group(0)).get('lang') if html_tag else None
    dirn = attrs(html_tag.group(0)).get('dir') if html_tag else None

    def headings(level):
        # exclude script templates
        s = re.sub(r'<script\b.*?</script>', ' ', body, flags=re.S|re.I)
        return [strip_tags(m.group(1)) for m in re.finditer(r'<h%d\b[^>]*>(.*?)</h%d>' % (level, level), s, flags=re.S|re.I)]
    h1_all = headings(1)
    s_main = re.sub(r'<script\b.*?</script>', ' ', main, flags=re.S|re.I)
    h1 = [strip_tags(m.group(1)) for m in re.finditer(r'<h1\b[^>]*>(.*?)</h1>', s_main, flags=re.S|re.I)] or [t for t in h1_all]
    h2 = [strip_tags(m.group(1)) for m in re.finditer(r'<h2\b[^>]*>(.*?)</h2>', s_main, flags=re.S|re.I)]
    h3 = [strip_tags(m.group(1)) for m in re.finditer(r'<h3\b[^>]*>(.*?)</h3>', s_main, flags=re.S|re.I)]
    main_text = text_of(main)
    words = len(re.findall(r'[\u0600-\u06FFA-Za-z0-9]+', main_text))

    # links
    def links_of(fragment):
        out = []
        for m in re.finditer(r'<a\b([^>]*)>(.*?)</a>', fragment, flags=re.S|re.I):
            a = attrs(m.group(1)); href = a.get('href','')
            anchor = strip_tags(m.group(2))
            out.append({'href': href, 'anchor': anchor, 'rel': a.get('rel')})
        return out
    main_links = links_of(s_main)
    all_links = links_of(re.sub(r'<script\b.*?</script>', ' ', body, flags=re.S|re.I))
    internal = []
    for l in main_links:
        h = l['href']
        u = urllib.parse.urlsplit(urllib.parse.urljoin(url, h))
        if u.netloc == 'brightai.live':
            internal.append({'path': u.path, 'anchor': l['anchor'], 'href': h})
    external = []
    for l in main_links:
        h = l['href']
        if h.startswith('http'):
            u = urllib.parse.urlsplit(h)
            if u.netloc != 'brightai.live': external.append(h)
    # nav/footer links from full body
    nav_paths = []
    for l in all_links:
        u = urllib.parse.urlsplit(urllib.parse.urljoin(url, l['href']))
        if u.netloc == 'brightai.live' and l not in main_links:
            nav_paths.append(u.path)

    # json-ld
    ld_types = []; ld_dates = {}; faq_count = 0; ld_present = False
    for m in re.finditer(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', raw, flags=re.S|re.I):
        ld_present = True
        txt = m.group(1).strip()
        try:
            data = json.loads(txt)
        except Exception:
            ld_types.append('INVALID_JSON'); continue
        def walk(x):
            nonlocal faq_count
            if isinstance(x, dict):
                t = x.get('@type')
                if isinstance(t, list): ld_types.extend(t)
                elif isinstance(t, str): ld_types.append(t)
                if t == 'FAQPage':
                    me = x.get('mainEntity')
                    if isinstance(me, list): faq_count += len(me)
                for k in ('datePublished','dateModified'):
                    if k in x and isinstance(x[k], str): ld_dates.setdefault(k, x[k])
                for v in x.values(): walk(v)
            elif isinstance(x, list):
                for v in x: walk(v)
        walk(data)
    imgs = re.findall(r'<img\b([^>]*)>', s_main, flags=re.I)
    imgs_missing_alt = sum(1 for i in imgs if 'alt=' not in i.lower() or attrs(i).get('alt','').strip()=='')
    breadcrumb = bool(re.search(r'class="breadcrumb"|aria-label="مسار التنقل"|BreadcrumbList', body))
    skip = bool(re.search(r'href="#main"', body))
    date_m = re.search(r'datePublished["\']?\s*[:=]\s*["\'](\d{4}-\d{2}-\d{2})', raw)
    mod_m = re.search(r'dateModified["\']?\s*[:=]\s*["\'](\d{4}-\d{2}-\d{2})', raw)
    return {
        'url': url, 'path': urllib.parse.urlsplit(url).path,
        'html_bytes': len(raw.encode()),
        'title': title, 'title_len': len(title or ''),
        'description': desc, 'description_len': len(desc or ''),
        'canonical': canonical, 'robots': robots,
        'lang': lang, 'dir': dirn,
        'og_title_present': bool(og_title), 'og_desc_present': bool(og_desc), 'og_image': og_image,
        'h1': h1, 'h1_all_count': len(h1_all), 'h2': h2, 'h2_count': len(h2), 'h3_count': len(h3),
        'main_words': words, 'main_chars': len(main_text),
        'main_text_head': main_text[:400],
        'main_links_count': len(internal), 'main_internal_paths': [x['path'] for x in internal],
        'main_internal': internal, 'external_links': sorted(set(external)),
        'breadcrumb': breadcrumb, 'skip_link': skip,
        'ld_present': ld_present, 'ld_types': sorted(set(ld_types)), 'faq_count': faq_count,
        'date_published': ld_dates.get('datePublished') or (date_m.group(1) if date_m else None),
        'date_modified': ld_dates.get('dateModified') or (mod_m.group(1) if mod_m else None),
        'img_count': len(imgs), 'img_missing_alt': imgs_missing_alt,
        'tables': len(re.findall(r'<table\b', s_main, flags=re.I)),
        'lists': len(re.findall(r'<li\b', s_main, flags=re.I)),
        'scripts_count': len(re.findall(r'<script\b', body, flags=re.I)),
        '_nav_paths': sorted(set(nav_paths)),
    }

def category(path):
    seg = [s for s in path.strip('/').split('/') if s]
    if not seg: return 'home'
    if seg[0] == 'products': return 'products'
    if seg[0] == 'solutions': return 'solutions'
    if seg[0] == 'knowledge': return 'knowledge'
    if seg[0] == 'resources': return 'resources'
    if seg[0] == 'governance-lab': return 'governance-lab'
    if seg[0] == 'docs': return 'documentation'
    if seg[0] == 'authors': return 'authors'
    if seg[0] == 'pillars': return 'pillars'
    if seg[0] == 'kernel': return 'kernel'
    return 'supporting'

def main():
    urls = [x.text for x in ET.parse(ROOT/'sitemap-0.xml').getroot().iter() if x.tag.endswith('loc')]
    pages = []
    for url in urls:
        p = urllib.parse.urlsplit(url).path
        f = ROOT / p.strip('/') / 'index.html' if p != '/' else ROOT / 'index.html'
        if not f.exists():
            pages.append({'url': url, 'path': p, 'error': 'MISSING_BUILD_FILE'}); continue
        d = parse_page(f, url)
        d['category'] = category(p)
        pages.append(d)
    paths = {p['path']: p for p in pages}
    # inbound from main links and from nav
    in_main = defaultdict(set); in_nav = defaultdict(set)
    for p in pages:
        if 'error' in p: continue
        src = p['path']
        for dest in set(p.get('main_internal_paths', [])):
            if dest != src: in_main[dest].add(src)
        for dest in set(p.get('_nav_paths', [])):
            if dest != src: in_nav[dest].add(src)
    # BFS click depth using all links (main+nav+header+footer) from home
    graph = defaultdict(set)
    for p in pages:
        if 'error' in p: continue
        for dest in set(p.get('main_internal_paths', [])) | set(p.get('_nav_paths', [])):
            if dest in paths: graph[p['path']].add(dest)
    depth = {'/': 0}; frontier = ['/']
    while frontier:
        nxt = []
        for cur in frontier:
            for d in graph.get(cur, ()):
                if d not in depth:
                    depth[d] = depth[cur] + 1; nxt.append(d)
        frontier = nxt
    for p in pages:
        if 'error' in p: continue
        p['inbound_main_count'] = len(in_main.get(p['path'], set()))
        p['inbound_main_sources'] = sorted(in_main.get(p['path'], set()))
        p['inbound_nav_count'] = len(in_nav.get(p['path'], set()))
        p['click_depth'] = depth.get(p['path'])
        p['linked_from_sitemap_page'] = p['inbound_main_count'] + p['inbound_nav_count'] > 0
        p.pop('_nav_paths', None)
    # duplicate title/description detection
    tmap = defaultdict(list); dmap = defaultdict(list)
    for p in pages:
        if 'error' in p: continue
        tmap[p['title']].append(p['path']); dmap[p['description']].append(p['path'])
    dup_titles = {k: v for k, v in tmap.items() if len(v) > 1}
    dup_descs = {k: v for k, v in dmap.items() if len(v) > 1}
    # ensure no main_internal links to non-sitemap internal paths (for reporting)
    anomalies = []
    for p in pages:
        if 'error' in p: continue
        for l in p.get('main_internal', []):
            if l['path'] not in paths and not l['path'].startswith('/downloads/'):
                anomalies.append({'source': p['path'], 'target': l['href']})
    summary = {
        'generated_from': 'dist/client local production build',
        'sitemap': '/sitemap-0.xml',
        'eligible_pages': len(urls),
        'parsed_pages': sum(1 for p in pages if 'error' not in p),
        'categories': dict(Counter(p.get('category') for p in pages)),
        'missing_description': [p['path'] for p in pages if not p.get('description')],
        'short_description_le_70': [p['path'] for p in pages if p.get('description') and len(p['description']) <= 70],
        'long_description_gt_170': [p['path'] for p in pages if p.get('description') and len(p['description']) > 170],
        'missing_title': [p['path'] for p in pages if not p.get('title')],
        'long_title_gt_65': [p['path'] for p in pages if p.get('title') and len(p['title']) > 65],
        'h1_missing_or_not_one': [p['path'] for p in pages if len(p.get('h1', [])) != 1],
        'h1_missing_somewhere_html': [p['path'] for p in pages if p.get('h1_all_count') != 1],
        'missing_canonical': [p['path'] for p in pages if not p.get('canonical')],
        'canonical_not_self': [p['path'] for p in pages if p.get('canonical') and p['canonical'] != p['url']],
        'robots_not_index': [p['path'] for p in pages if p.get('robots') and ('noindex' in p['robots'] or 'nofollow' in p['robots'])],
        'missing_ld': [p['path'] for p in pages if not p.get('ld_present')],
        'no_main_links': [p['path'] for p in pages if p.get('main_links_count', 0) == 0],
        'zero_inbound_main': [p['path'] for p in pages if p.get('inbound_main_count', 0) == 0 and p.get('path') != '/'],
        'click_depth_ge4': [p['path'] for p in pages if (p.get('click_depth') or 99) >= 4],
        'click_depth_missing': [p['path'] for p in pages if p.get('click_depth') is None],
        'thin_words_lt_150': [p['path'] for p in pages if p.get('main_words', 0) < 150],
        'word_quantiles': {},
        'word_counts_sorted': sorted([p.get('main_words',0) for p in pages if 'error' not in p]),
        'dup_titles': {k: v for k, v in dup_titles.items() if k},
        'dup_descriptions': {k: v for k, v in dup_descs.items() if k},
        'img_missing_alt_pages': [p['path'] for p in pages if p.get('img_missing_alt')],
        'main_links_non_sitemap': anomalies,
        'lang_not_ar_sa': [p['path'] for p in pages if p.get('lang') != 'ar-SA'],
        'dir_not_rtl': [p['path'] for p in pages if p.get('dir') != 'rtl'],
        'no_date_modified': [p['path'] for p in pages if not p.get('date_modified')],
        'ext_links_total': sum(len(p.get('external_links', [])) for p in pages),
    }
    wc = summary['word_counts_sorted']
    if wc:
        summary['word_quantiles'] = {'min': wc[0], 'p25': wc[len(wc)//4], 'median': wc[len(wc)//2], 'p75': wc[3*len(wc)//4], 'max': wc[-1]}
    (OUT/'PAGE-AUDIT-RAW.json').write_text(json.dumps({'summary': summary, 'pages': pages}, ensure_ascii=False, indent=2)+'\n')
    for k in ['eligible_pages','parsed_pages','categories','missing_description','short_description_le_70','long_description_gt_170','missing_title','long_title_gt_65','h1_missing_or_not_one','h1_missing_somewhere_html','missing_canonical','canonical_not_self','robots_not_index','missing_ld','no_main_links','zero_inbound_main','click_depth_ge4','click_depth_missing','thin_words_lt_150','word_quantiles','img_missing_alt_pages','lang_not_ar_sa','dir_not_rtl','no_date_modified','ext_links_total']:
        print(k, '=', summary[k])
    print('dup_titles =', len(summary['dup_titles']), summary['dup_titles'])
    print('dup_descriptions =', len(summary['dup_descriptions']))
    print('main_links_non_sitemap count =', len(anomalies), anomalies[:10])

if __name__ == '__main__':
    main()
