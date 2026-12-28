#!/usr/bin/env python3
"""Shared helpers for SEO-30 local evidence building. No fabricated metrics."""
import csv, json, re, html, urllib.parse
from pathlib import Path

BASE = Path('Audit/SEO-MASTER/SEO-30')
SITE = 'https://brightai.live'


def load(name):
    return json.loads((BASE / name).read_text(encoding='utf-8'))


def write_csv(name, fieldnames, rows):
    p = BASE / name
    with p.open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fieldnames, extrasaction='ignore')
        w.writeheader()
        for r in rows:
            w.writerow({k: ('' if r.get(k) is None else r.get(k)) for k in fieldnames})


def write_json(name, data):
    (BASE / name).write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')


def norm_path(p):
    """Normalize a URL path for matching: no query/fragment, single leading and trailing slash."""
    if not p:
        return '/'
    p = p.split('#', 1)[0].split('?', 1)[0]
    p = re.sub(r'/+', '/', p)
    if not p.startswith('/'):
        p = '/' + p
    if len(p) > 1 and not p.endswith('/'):
        p += '/'
    return p


def url_path(u):
    if not u:
        return None
    if u.startswith('http'):
        return norm_path(urllib.parse.urlsplit(u).path)
    return norm_path(u)


AR_DIAC = re.compile(r'[\u064B-\u0652\u0670\u0640]')


def norm_kw(k):
    k = AR_DIAC.sub('', k or '')
    k = k.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه')
    k = re.sub(r'\s+', ' ', k).strip().lower()
    return k


def is_arabic(s):
    return bool(re.search(r'[\u0600-\u06FF]', s or ''))


def load_gsc_windows():
    return load('GSC-WINDOWS-RAW.json')['windows']


def load_redirects():
    red = json.load(open('redirects.json', encoding='utf-8'))
    return {r['source']: r['destination'] for r in red['redirects']}, {g['source'] for g in red.get('gone', [])}


def resolve_canonical(path, dests, gone, sitemap_paths, max_hops=6):
    """Resolve a historical path via the published redirect manifest.

    Returns (status, canonical_path_or_None, chain)
    """
    p = norm_path(path)
    # parameter duplicates: the path itself is canonical; parameters are not part of matching
    if p in sitemap_paths:
        return ('CURRENT_CANONICAL', p, [])
    if p in gone or p.rstrip('/') in gone:
        return ('GONE_410', None, [p])
    chain = []
    cur = p
    seen = set()
    for _ in range(max_hops):
        candidates = [cur, cur.rstrip('/'), cur.rstrip('/') + '/']
        nxt = None
        for c in candidates:
            if c in dests:
                nxt = dests[c]
                chain.append({'from': c, 'to': nxt})
                break
        if not nxt:
            break
        dest_path = norm_path(nxt)
        if dest_path in sitemap_paths:
            return ('HISTORICAL_REDIRECT_301', dest_path, chain)
        if dest_path in seen:
            return ('REDIRECT_LOOP', None, chain)
        seen.add(dest_path)
        cur = dest_path
    # some destinations may be private/non-canonical
    return ('UNRESOLVED_HISTORICAL', None, chain)


def shingles(text, n=8):
    w = re.findall(r'[\u0600-\u06FFA-Za-z0-9]+', text or '')
    return set(tuple(w[i:i + n]) for i in range(max(0, len(w) - n + 1)))
