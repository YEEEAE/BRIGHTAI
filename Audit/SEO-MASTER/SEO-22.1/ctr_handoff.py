#!/usr/bin/env python3
"""SEO-22.1: complete the SEO-23 CTR handoff rows using the fresh local build and GSC rows."""
import csv, json, re
from collections import defaultdict
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22.1"
DIST = ROOT / "dist/client"
ROWS = list(csv.DictReader((ROOT / "Audit/SEO-MASTER/SEO-22/SEO-23-GSC-PARTIAL-ROWS.csv").open(encoding="utf-8-sig")))
REDIRECTS = json.loads((ROOT / "redirects.json").read_text())
redir = {}
for item in (REDIRECTS if isinstance(REDIRECTS, list) else REDIRECTS.get("redirects", [])):
    src = item.get("source"); dst = item.get("destination") or item.get("target")
    if src and dst:
        redir[src.rstrip("/") + "/"] = dst

# protected query register
prot = list(csv.DictReader((ROOT / "Audit/SEO-MASTER/SEO-08/RANKING-PROTECTION-REGISTER.csv").open(encoding="utf-8-sig")))
protected_keywords = {r["keyword"].strip().lower() for r in prot}

meta_cache = {}
def page_meta(url):
    path = url.replace("https://brightai.live", "").split("?")[0]
    if path.startswith("/404"):
        return path, None
    seen = 0
    while seen < 5:
        nxt = redir.get(path.rstrip("/") + "/") or redir.get(path)
        if not nxt: break
        path = nxt; seen += 1
    if path in meta_cache:
        return path, meta_cache[path]
    p = DIST / path.strip("/") / "index.html" if path != "/" else DIST / "index.html"
    if not p.is_file():
        meta_cache[path] = None
        return path, None
    s = BeautifulSoup(p.read_bytes(), "html.parser")
    t = s.title.get_text(strip=True) if s.title else ""
    d = s.find("meta", attrs={"name": "description"})
    c = s.find("link", rel="canonical")
    meta_cache[path] = {"title": t, "description": d.get("content") if d else "", "canonical": c.get("href") if c else ""}
    return path, meta_cache[path]

def intent(q):
    ql = q.lower()
    if any(w in ql for w in ["سعر", "تكلفة", "شراء", "أسعار", "price", "cost"]): return "COMMERCIAL_INVESTIGATION"
    if any(w in ql for w in ["مقارنة", "الفرق", "بديل", "أفضل", "vs", "compare"]): return "COMPARISON"
    if any(w in ql for w in ["brightai", "bright ai", "aigas", "agias"]): return "BRAND_NAVIGATIONAL"
    if any(w in ql for w in ["كيف", "ما ", "هل", "لماذا", "what", "how", "why"]): return "INFORMATIONAL"
    return "UNCLASSIFIED"

def tokens(s):
    return {w for w in re.split(r"[\s،؟?,.:()]+", s.lower()) if len(w) > 1}

out_rows = []
for r in ROWS:
    page = r["page"]; resolved, m = page_meta(page)
    q = r["query"]
    clicks = int(r["clicks"] or 0); impr = int(r["impressions"] or 0)
    pos = float(r["average_position"] or 0)
    it = intent(q)
    is_prot = q.strip().lower() in protected_keywords
    title = m["title"] if m else "PAGE_NOT_IN_BUILD"
    desc = m["description"] if m else ""
    mismatch = "UNKNOWN_PAGE" if not m else ("POSSIBLE_MISMATCH" if (impr >= 5 and not (tokens(q) & tokens(title))) else "NO_INDICATOR")
    if r["source_id"].startswith("7d"):
        opp = "OBSERVE_ONLY_7D"
    elif not m:
        opp = "RESOLVE_DESTINATION_FIRST"
    elif impr >= 20 and clicks == 0:
        opp = "HIGH_IMPRESSION_ZERO_CLICK"
    elif impr >= 5 and pos <= 20 and clicks == 0:
        opp = "LOW_IMPRESSION_ZERO_CLICK_RANKING_PAGE_2"
    elif r["ctr_fraction"] != "" and impr >= 10 and float(r["ctr_fraction"]) < 0.02:
        opp = "LOW_CTR_FOR_POSITION_REVIEW"
    elif impr == 0:
        opp = "ZERO_IMPRESSIONS_ROW"
    else:
        opp = "MONITOR"
    conf = "LOW" if impr < 10 else ("MEDIUM" if impr < 50 else "HIGH")
    out_rows.append({
        "scope": r["scope"], "start_date": r["start_date"], "end_date": r["end_date"],
        "query": q, "canonical_page": resolved, "gsc_page": page, "country_scope": r["scope"].split("-")[0],
        "device": r["device"], "impressions": impr, "clicks": clicks,
        "ctr": r["ctr_fraction"], "average_position": pos, "search_intent": it,
        "current_title": title, "current_meta_description": desc,
        "observed_snippet": r.get("observed_snippet", "NOT_COLLECTED"),
        "snippet_alignment": mismatch, "opportunity": opp, "confidence": conf,
        "protected_query": "YES" if is_prot else "NO", "source_id": r["source_id"],
    })

fields = list(out_rows[0].keys())
with (OUT / "SEO-23-CTR-OPPORTUNITIES.csv").open("w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, fieldnames=fields); w.writeheader(); [w.writerow(r) for r in out_rows]

# sitewide pages with no GSC rows
sitemap = (DIST / "sitemap-0.xml").read_text()
public = sorted({re.sub(r"^https://brightai\.live", "", u) for u in re.findall(r"<loc>([^<]+)</loc>", sitemap)})
covered = set()
for r in out_rows:
    covered.add(r["canonical_page"])
    covered.add(re.sub(r"^https://brightai\.live", "", r["gsc_page"]))
no_data_pages = [p for p in public if p not in covered]
zero_click_pages = sorted({r["canonical_page"] for r in out_rows if r["clicks"] == 0 and r["impressions"] > 0 and not r["source_id"].startswith("7d")})
zero_impression_rows = sum(1 for r in out_rows if r["impressions"] == 0)

from collections import Counter
summary = {
    "generated_at": "2026-12-28",
    "row_count": len(out_rows),
    "scope_counts": dict(Counter(r["scope"] for r in out_rows)),
    "source_rows_preserved": "Audit/SEO-MASTER/SEO-22/SEO-23-GSC-PARTIAL-ROWS.csv (unchanged)",
    "latest_data_window": "GSC finalized data up to end_date in rows; see GSC-RECONCILIATION.json (SEO-22) for six windows; no newer GSC connector call in SEO-22.1",
    "data_state_note": "Rows are historical SEO-22 exports; not re-fetched in this session (connector not invoked). Treat impressions/CTR as of export date.",
    "search_snippet_collection": "NOT_COLLECTED — no live SERP capture in SEO-22.1 (no authorized access change); snippet alignment uses query/title token comparison only",
    "protected_query_matches": int(sum(1 for r in out_rows if r["protected_query"] == "YES")),
    "public_pages_total": len(public),
    "public_pages_with_gsc_rows": len([p for p in public if p in covered]),
    "public_pages_NO_DATA": len(no_data_pages),
    "no_data_pages": no_data_pages,
    "zero_impression_rows": zero_impression_rows,
    "pages_with_impressions_and_zero_clicks": zero_click_pages,
    "opportunity_counts": dict(Counter(r["opportunity"] for r in out_rows)),
    "snippet_alignment_counts": dict(Counter(r["snippet_alignment"] for r in out_rows)),
    "ambiguities": "NO_DATA (page has no GSC row) is distinct from ZERO_CLICKS (rows with impressions>0 and clicks=0). Zero-impression rows are preserved as exported, not treated as confirmed zero demand.",
    "ctr_benchmarks": "NONE invented; no expected-CTR model applied.",
    "recommended_for_seo23": [r["query"] for r in out_rows if r["opportunity"] in ("HIGH_IMPRESSION_ZERO_CLICK", "LOW_CTR_FOR_POSITION_REVIEW") and r["confidence"] != "LOW"][:40],
}
(OUT / "SEO-23-SNIPPET-BASELINE.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1))
print(json.dumps({k: v for k, v in summary.items() if k not in ("no_data_pages", "recommended_for_seo23")}, ensure_ascii=False, indent=1))
