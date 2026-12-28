#!/usr/bin/env python3
"""SEO-22.1: compute technical / entity / ranking protection evidence from the fresh build."""
import csv, json, re
from collections import Counter
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22.1"
DIST = ROOT / "dist/client"

sitemap = (DIST / "sitemap-0.xml").read_text()
sitemap_urls = re.findall(r"<loc>([^<]+)</loc>", sitemap)
public_paths = sorted({re.sub(r"^https://brightai\.live", "", u) or "/" for u in sitemap_urls})
robots = (DIST / "robots.txt").read_text() if (DIST / "robots.txt").is_file() else ""
llms = (DIST / "llms.txt").read_text() if (DIST / "llms.txt").is_file() else ""

types = Counter()
jsonld_pages = 0
canonical_missing = []
noindex_public = []
org_ids = set()

def soup_for(path):
    p = DIST / path.strip("/") / "index.html" if path != "/" else DIST / "index.html"
    if not p.is_file():
        return None
    return BeautifulSoup(p.read_bytes(), "html.parser")

for path in public_paths:
    s = soup_for(path)
    if s is None:
        canonical_missing.append(path); continue
    if not s.find("link", rel="canonical"):
        canonical_missing.append(path)
    r = s.find("meta", attrs={"name": "robots"})
    if r and "noindex" in (r.get("content") or ""):
        noindex_public.append(path)
    found = 0
    for sc in s.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(sc.string or "{}")
        except Exception:
            continue
        found += 1
        def walk(node):
            if isinstance(node, list):
                for x in node: walk(x)
            elif isinstance(node, dict):
                t = node.get("@type")
                if isinstance(t, list):
                    for x in t: types[x] += 1
                elif isinstance(t, str):
                    types[t] += 1
                if node.get("@id"):
                    org_ids.add(node["@id"])
                for v in node.values(): walk(v)
        walk(data)
    if found:
        jsonld_pages += 1

# word counts of <main> visible text
def main_words(path):
    s = soup_for(path)
    if s is None: return None
    main = s.find("main")
    if not main: return None
    for el in main.find_all(["script", "style", "nav", "footer", "header"]):
        el.decompose()
    txt = " ".join(main.get_text(" ", strip=True).split())
    return len(txt.split())

products = ["/products/", "/products/firewall/", "/products/risk-engine/", "/products/human-gate/", "/products/ledger/", "/products/secure-chat/", "/kernel/", "/knowledge/protect-company-data-chatgpt/"]
word_counts = {p: main_words(p) for p in products}

# protected register
reg = list(csv.DictReader((ROOT / "Audit/SEO-MASTER/SEO-08/RANKING-PROTECTION-REGISTER.csv").open(encoding="utf-8-sig")))
after = json.loads((ROOT / "Audit/SEO-MASTER/SEO-08/AFTER-AUDIT.json").read_text())
targets = sorted({r["target_path"] for r in reg})
target_status = {}
for t in targets:
    s = soup_for(t) if t.startswith("/") and not t.startswith("/hub/") else None
    st = "in_sitemap" if t in public_paths else "NOT_IN_SITEMAP_OR_REDIRECT"
    if t.startswith("/hub/"):
        st = "HUB_ALIAS_REDIRECT_CHECK_REQUIRED"
    title = None
    h1 = None
    canon = None
    if s is not None:
        title = (s.title.get_text(strip=True) if s.title else None)
        h1_el = s.find("h1")
        h1 = " ".join(h1_el.get_text(" ", strip=True).split()) if h1_el else None
        c = s.find("link", rel="canonical")
        canon = c.get("href") if c else None
    target_status[t] = {"status": st, "title": title, "h1": h1, "canonical": canon}

gate = {
    "generated_at": "2026-12-28",
    "build": "dist/client at HEAD ab648f3cb (fresh build SEO-22.1)",
    "public_indexable_routes": len(public_paths),
    "public_route_count_matches_historical_90": len(public_paths) == 90,
    "canonical_missing": canonical_missing,
    "public_noindex_pages": noindex_public,
    "robots_txt": {
        "present": bool(robots),
        "sitemap_line": [l for l in robots.splitlines() if l.lower().startswith("sitemap")],
        "disallow_lines": [l for l in robots.splitlines() if l.lower().startswith("disallow")][:20],
        "private_paths_disallowed": all(x in robots for x in ["/app/", "/api/"]),
        "training_crawler_policy_present": "train" in robots.lower() or "gptbot" in robots.lower(),
    },
    "llms_txt": {"present": bool(llms), "listed_urls": len(re.findall(r"https://brightai\.live", llms))},
    "structured_data": {"pages_with_jsonld": jsonld_pages, "types": dict(types.most_common())},
    "entity_ids_sample": sorted([i for i in org_ids if any(k in i for k in ["organization", "brand", "website", "aigas", "product", "software", "#"])])[:40],
    "main_visible_word_counts": word_counts,
    "protected_ranking_queries": len(reg),
    "protected_register_path": "Audit/SEO-MASTER/SEO-08/RANKING-PROTECTION-REGISTER.csv",
    "protected_target_paths": targets,
    "protected_target_metadata": target_status,
    "protected_baseline_files": list(after)[:10] if isinstance(after, dict) else "list",
}
(OUT / "TECHNICAL-PROTECTION-GATE.json").write_text(json.dumps(gate, ensure_ascii=False, indent=1))
print(json.dumps({k: gate[k] for k in ["public_indexable_routes", "canonical_missing", "public_noindex_pages", "robots_txt", "llms_txt", "main_visible_word_counts", "protected_ranking_queries"]}, ensure_ascii=False, indent=1))
print("types:", dict(types.most_common()))
print("protected NOT ok:", [t for t, v in target_status.items() if not v["status"].startswith("in_sitemap")])
