#!/usr/bin/env python3
"""SEO-22.1: extract the 153 registered answers from the fresh build and record anchor/anchor-scope evidence."""
import csv, hashlib, json, re
from collections import defaultdict
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22.1"
INPUT = ROOT / "Audit/SEO-MASTER/SEO-21.1/SEO-21.1-ANSWER-REVIEW.csv"
BUILD = ROOT / "dist/client"

def norm(s):
    return " ".join(s.split())

def hidden(node):
    for el in [node, *node.parents]:
        attrs = getattr(el, "attrs", None)
        if attrs is None:
            continue
        if el.has_attr("hidden") or el.get("aria-hidden") == "true":
            return True
        style = el.get("style", "").replace(" ", "").lower()
        if "display:none" in style or "visibility:hidden" in style:
            return True
    return False

def nearest_ids(node):
    ids = []
    for el in [*node.parents]:
        if getattr(el, "attrs", None) is not None and el.get("id"):
            ids.append(el.get("id"))
    return ids

def main():
    with INPUT.open(encoding="utf-8-sig", newline="") as f:
        records = list(csv.DictReader(f))
    assert len(records) == 153 and len({r["id"] for r in records}) == 153
    by_question = defaultdict(list)
    for r in records:
        by_question[norm(r["question"])].append(r)

    pages = {}
    results = []
    queue_dup = defaultdict(list)
    for r in records:
        route = r["owner_url"].strip()
        path = BUILD / route.strip("/") / "index.html"
        item = {
            "id": r["id"], "question": r["question"], "registered_owner": route,
            "source_record": r["source_record"],
            "historical_context_urls": r["contextual_references_not_claim_validation"],
        }
        if not path.is_file():
            item.update(extraction="BUILD_FILE_MISSING")
            results.append(item)
            continue
        raw = path.read_bytes()
        item["build_file"] = str(path.relative_to(ROOT))
        item["build_sha256"] = hashlib.sha256(raw).hexdigest()
        if route not in pages:
            soup = BeautifulSoup(raw, "html.parser")
            canon = soup.find("link", rel="canonical")
            main_el = soup.find("main")
            pages[route] = {
                "canonical": canon.get("href") if canon else None,
                "main_text": norm(main_el.get_text(" ", strip=True)) if main_el else "",
                "headings": [(h.name, norm(h.get_text(" ", strip=True)), h.get("id")) for h in soup.find_all(re.compile("^h[1-6]$"))],
                "ids": {el.get("id") for el in soup.find_all(id=True)},
                "soup": soup,
            }
        pg = pages[route]
        soup = pg["soup"]
        item["observed_canonical"] = pg["canonical"]
        canonical_expected = "https://brightai.live" + (route if route != "/" else "/")
        item["canonical_matches"] = (pg["canonical"] or "") in (canonical_expected, canonical_expected.rstrip("/"))
        # locate visible node containing the question text and a following answer
        matches = []
        for h in soup.find_all(re.compile("^h[1-6]$")):
            if norm(h.get_text(" ", strip=True)) == norm(r["question"]):
                matches.append(h)
        item["question_count_in_main"] = max(0, pg["main_text"].count(norm(r["question"])))
        if not matches:
            item.update(extraction="QUESTION_HEADING_NOT_FOUND")
            results.append(item)
            continue
        h = matches[0]
        anc_ids = nearest_ids(h)
        node = h.find_next(["p", "div", "dd", "li"])
        item["heading_id"] = h.get("id")
        item["anchor"] = "#" + (h.get("id") or (anc_ids[0] if anc_ids else "")) if (h.get("id") or anc_ids) else None
        item["ancestor_ids"] = anc_ids
        in_main = h.find_parent("main") is not None
        item["in_main"] = in_main
        item["hidden"] = hidden(h)
        ans_text = ""
        sib = h.find_next_sibling()
        if sib is not None and sib.name in ("p", "div", "dd", "ul", "ol"):
            ans_text = norm(sib.get_text(" ", strip=True))
        if not ans_text and node is not None:
            ans_text = norm(node.get_text(" ", strip=True))
        item["answer_text"] = ans_text
        item["answer_char_len"] = len(ans_text)
        item["answer_in_main_text"] = ans_text[:80] in pg["main_text"] if ans_text else False
        item["extraction"] = "DIRECT_HEADING_AND_ANSWER_VISIBLE" if (ans_text and in_main and not item["hidden"]) else "REVIEW_REQUIRED"
        specific_ancestor = next((i for i in anc_ids if i not in ("main", "faq", "content", "top")), None)
        item["anchor_scope"] = "SECTION_LEVEL" if (h.get("id") or specific_ancestor) else ("PAGE_LEVEL" if anc_ids else "NONE")
        item["anchor_kind"] = "HEADING_ID" if h.get("id") else ("ANCESTOR_SECTION_ID" if specific_ancestor else "GENERIC_CONTAINER_ONLY")
        # duplicate heading check per page
        page_question = norm(r["question"])
        queue_dup[(route, page_question)].append(r["id"])
        results.append(item)

    dup_headings = []
    for route, pg in pages.items():
        seen = defaultdict(list)
        for name, text, hid in pg["headings"]:
            seen[text].append((name, hid))
        for text, occ in seen.items():
            if len(occ) > 1:
                dup_headings.append({"route": route, "heading": text, "count": len(occ), "occurrences": occ})

    anchors = defaultdict(list)
    for it in results:
        if it.get("anchor"):
            anchors[it["anchor"]].append(it["id"])

    summary = {
        "input": str(INPUT.relative_to(ROOT)),
        "input_sha256": hashlib.sha256(INPUT.read_bytes()).hexdigest(),
        "count": len(results),
        "with_answer_text": sum(1 for r in results if r.get("answer_text")),
        "section_level": sum(1 for r in results if r.get("anchor_scope") == "SECTION_LEVEL"),
        "page_level_only": sum(1 for r in results if r.get("anchor_scope") == "PAGE_LEVEL"),
        "no_anchor": sum(1 for r in results if r.get("anchor_scope") in (None, "NONE")),
        "canonical_mismatch": [r["id"] for r in results if r.get("canonical_matches") is False],
        "extraction_failures": [r["id"] for r in results if r.get("extraction") not in ("DIRECT_HEADING_AND_ANSWER_VISIBLE",)],
        "shared_anchors": {k: v for k, v in anchors.items() if len(v) > 1},
        "duplicate_headings": dup_headings,
        "record_missing_answer_text": [r["id"] for r in results if not r.get("answer_text")],
        "question_heading_missing": [r["id"] for r in results if r.get("extraction") == "QUESTION_HEADING_NOT_FOUND"],
    }
    (OUT / "AEO-EXTRACTION-22.1.json").write_text(json.dumps({"summary": summary, "records": results}, ensure_ascii=False, indent=1))
    print(json.dumps(summary, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
