#!/usr/bin/env python3
"""Extract the registered answers from the existing local build, without modifying it."""
import collections
import csv
import hashlib
import json
from pathlib import Path

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22"
INPUT = ROOT / "Audit/SEO-MASTER/SEO-21.1/SEO-21.1-ANSWER-REVIEW.csv"
BUILD = ROOT / "dist/client"
FIELDS = (
    "id", "question", "registered_owner", "observed_canonical", "canonical_matches",
    "build_file", "build_sha256", "question_count_in_main", "anchor", "anchor_scope",
    "answer_text", "extraction", "historical_source_record", "historical_context_urls",
    "evidence_assessment", "claim_accuracy", "product_capability", "regulatory_applicability",
    "limitations", "duplicate_review", "status", "next_action",
)


def text(node):
    return " ".join(node.get_text(" ", strip=True).split())


def hidden(node):
    for el in [node, *node.parents]:
        if getattr(el, "attrs", None) is not None:
            if el.has_attr("hidden") or el.get("aria-hidden") == "true":
                return True
            style = el.get("style", "").replace(" ", "").lower()
            if "display:none" in style or "visibility:hidden" in style:
                return True
    return False


def run():
    with INPUT.open(encoding="utf-8-sig", newline="") as f:
        original = list(csv.DictReader(f))
    assert len(original) == 153 and len({r["id"] for r in original}) == 153
    questions = collections.defaultdict(list)
    for r in original:
        questions[r["question"]].append(r["id"])
    results = []
    for r in original:
        route = r["owner_url"]
        path = BUILD / route.strip("/") / "index.html"
        result = dict.fromkeys(FIELDS, "")
        result.update(id=r["id"], question=r["question"], registered_owner=route,
                      build_file=str(path.relative_to(ROOT)),
                      historical_source_record=r["source_record"],
                      historical_context_urls=r["contextual_references_not_claim_validation"])
        if not path.is_file():
            result.update(extraction="BUILD_FILE_MISSING", status="INCOMPLETE",
                          next_action="Build and inspect the registered route.")
            results.append(result)
            continue
        raw = path.read_bytes()
        soup = BeautifulSoup(raw, "html.parser")
        canonical = soup.select_one('link[rel~="canonical"]')
        canonical_url = canonical.get("href", "") if canonical else ""
        main = soup.find("main")
        matches = [] if not main else [
            e for e in main.select("h1,h2,h3,h4,h5,summary,dt,button")
            if text(e) == r["question"] and not hidden(e)
        ]
        result.update(build_sha256=hashlib.sha256(raw).hexdigest(),
                      observed_canonical=canonical_url,
                      canonical_matches=str(canonical_url == "https://brightai.live" + route).upper(),
                      question_count_in_main=str(len(matches)))
        if not matches:
            result.update(extraction="EXACT_VISIBLE_HEADING_NOT_FOUND", status="INCOMPLETE",
                          next_action="Inspect question variants and intended answer manually.")
            results.append(result)
            continue
        heading = matches[0]
        container = heading.parent
        paragraphs = [p for p in container.find_all("p", recursive=False)
                      if not hidden(p) and "faq-source" not in p.get("class", [])]
        answer = " ".join(text(p) for p in paragraphs)
        anchor_node = heading if heading.get("id") else container
        while anchor_node and not anchor_node.get("id"):
            anchor_node = anchor_node.parent
        anchor = anchor_node.get("id", "") if anchor_node else ""
        scope = "QUESTION" if anchor_node is heading else ("ANSWER_CONTAINER" if anchor_node is container else ("PAGE_MAIN_ONLY" if anchor_node and anchor_node.name == "main" else ("ANCESTOR_SECTION" if anchor else "NONE")))
        duplicates = [x for x in questions[r["question"]] if x != r["id"]]
        duplicate_note = ("EXACT_QUESTION_DUPLICATES: " + "|".join(duplicates)) if duplicates else "Exact-question duplicate not found; semantic comparison NOT_RUN."
        if r["id"] in ("AEO-096", "AEO-138"):
            duplicate_note = "SEMANTIC_OVERLAP: AEO-096 / AEO-138, same NIST-binding intent on same route; editorial decision pending."
        if len(matches) > 1:
            duplicate_note += f" EXACT_HEADING_ON_OWNER_ROUTE: {len(matches)} occurrences; first extracted."
        limitation = "Static HTML examined; CSS computed visibility, browser rendering, and deployment freshness NOT verified."
        claim = "NOT_VERIFIED: extracted text is not independent evidence of truth."
        next_action = "Review answer against claim-specific primary evidence; verify legal/product scope and semantic ownership."
        if r["id"] == "AEO-050":
            if "تضمن الشركة الالتزام بأن تحدد" in answer:
                claim = "REVIEW_NEEDED: answer risks implying a compliance guarantee."
                next_action = "Replace or qualify the apparent compliance guarantee after appropriate legal review."
            else:
                claim = "PARTIALLY_REMEDIATED: apparent guarantee wording removed; legal applicability and full factual review remain unverified."
                next_action = "Verify legal applicability and remaining claims against primary sources and qualified review."
        result.update(anchor=("#" + anchor) if anchor else "", anchor_scope=scope,
                      answer_text=answer, extraction="EXACT_HEADING_AND_DIRECT_PARAGRAPH_IN_MAIN" if answer else "HEADING_FOUND_NO_DIRECT_PARAGRAPH",
                      evidence_assessment="Historical URLs contextual only; source content and individual claim entailment NOT independently validated.",
                      claim_accuracy=claim,
                      product_capability="NOT_VERIFIED against implementation and tests",
                      regulatory_applicability="NOT_VERIFIED against current authoritative law and actual entity context",
                      limitations=limitation, duplicate_review=duplicate_note,
                      status="PARTIALLY_VERIFIED" if answer else "INCOMPLETE",
                      next_action=next_action)
        if canonical_url != "https://brightai.live" + route:
            result["next_action"] += " Resolve canonical mismatch."
        results.append(result)
    with (OUT / "AEO-ANSWER-VALIDATION.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(results)
    owner_fields = ("id", "question", "registered_owner", "observed_canonical", "canonical_matches",
                    "build_file", "build_sha256", "question_count_in_main", "anchor", "anchor_scope",
                    "extraction", "duplicate_review", "next_action")
    with (OUT / "ANSWER-OWNERSHIP-MAP.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=owner_fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(results)
    summary = {
        "input": str(INPUT.relative_to(ROOT)),
        "input_sha256": hashlib.sha256(INPUT.read_bytes()).hexdigest(),
        "count": len(results),
        "statuses": dict(collections.Counter(r["status"] for r in results)),
        "extraction": dict(collections.Counter(r["extraction"] for r in results)),
        "canonical_matches": dict(collections.Counter(r["canonical_matches"] for r in results)),
        "anchor_scope": dict(collections.Counter(r["anchor_scope"] for r in results)),
        "multiple_visible_headings": [r["id"] for r in results if int(r["question_count_in_main"] or 0) > 1],
        "limits": [
            "Mechanical HTML extraction is not 153 independent factual or legal verifications.",
            "No browser computed-style validation or external primary-source verification.",
            "Build file SHA-256 is recorded per row; build-to-current-source parity is not established.",
            "Semantic duplicates and authoritative ownership require human review.",
        ],
    }
    (OUT / "AEO-ANSWER-VALIDATION-SUMMARY.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    run()
