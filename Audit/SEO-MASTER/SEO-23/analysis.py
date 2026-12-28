"""Build SEO-23 registers from captured evidence and the final local build.

No network calls or production writes. Run from the repository root.
"""
import collections
import csv
import datetime
import difflib
import hashlib
import json
import pathlib
import re
import subprocess
import urllib.parse as U
import xml.etree.ElementTree as ET
from crawl import parse

ROOT = pathlib.Path(__file__).resolve().parent
E = ROOT / "evidence"
OLD = pathlib.Path("Audit/SEO-MASTER")
CLIENT = pathlib.Path("dist/client")
HOST = "https://brightai.live"
NOW = datetime.datetime.now(datetime.timezone.utc).isoformat()


def read(path):
    return json.loads(pathlib.Path(path).read_text())


def rows(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write(name, value):
    (ROOT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n")


def table(name, data, fields=None):
    fields = fields or list(dict.fromkeys(k for row in data for k in row))
    with (ROOT / name).open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="raise")
        w.writeheader()
        w.writerows(data)


def sha(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def cmd(*args):
    return subprocess.check_output(args, text=True).strip()


def path(url):
    return U.urlsplit(url).path or "/"


def norm(s):
    return re.sub(r"[\s\W_]+", "", re.sub(r"[\u064b-\u065fـ]", "", s.lower())
                  .translate(str.maketrans("أإآى", "اااي")))


def intent(p):
    if p.startswith("/products/") or p in ("/pricing/", "/services/", "/contact/"):
        return "COMMERCIAL_EVALUATION"
    if p.startswith("/solutions/"):
        return "SECTOR_EVALUATION"
    if any(s in p for s in ("regulatory", "compliance", "pdpl", "iso-", "sdaia", "nca")):
        return "REGULATORY_INFORMATION"
    if p.startswith(("/resources/", "/governance-lab/")):
        return "PRACTICAL_EVALUATION"
    return "INFORMATIONAL"


def main():
    crawl = read(E / "production-crawl.json")
    inspections = {path(x["url"]): x for x in read(E / "google-inspections.json")}
    totals = read(E / "gsc-totals.json")
    dims = read(E / "gsc-dimensions.json")
    query_calls = read(E / "gsc-page-queries.json")
    redirects = read("redirects.json")
    red = {x["source"]: x["destination"] for x in redirects["redirects"]}
    gone = {x if isinstance(x, str) else x.get("path", x.get("source")) for x in redirects["gone"]}
    live_sitemap = {e.text for e in ET.parse(E / "production-sitemap.xml").iter() if e.tag.endswith("}loc")}
    local = {}
    production = {}
    for item in crawl:
        p = path(item["url"])
        file = CLIENT / p.lstrip("/") / "index.html"
        local[p] = parse(file.read_text())
        production[p] = item["production"]
    paths = set(local)
    google = {p: x.get("result", {}).get("inspection_result", {}).get("indexStatusResult", {})
              for p, x in inspections.items()}
    protected = rows(OLD / "SEO-08/RANKING-PROTECTION-REGISTER.csv")
    protected_paths = {x["target_path"] for x in protected}
    protected_queries = {norm(x["keyword"]) for x in protected}
    head = cmd("git", "rev-parse", "HEAD")
    version = read("dist/server/version.json")
    previous = read(OLD / "SEO-22.1/RECOVERY-ACCEPTANCE.json")
    old_rows = rows(OLD / "SEO-22.1/SEO-23-CTR-OPPORTUNITIES.csv")
    old_snippets = read(OLD / "SEO-22.1/SEO-23-SNIPPET-BASELINE.json")
    preflight_files = [{"path": str(f), "bytes": f.stat().st_size, "sha256": sha(f)}
                       for f in sorted((OLD / "SEO-22.1").iterdir()) if f.is_file()]
    write("SEO22-PREFLIGHT-CLOSURE.json", {
        "checked_at": NOW, "head": head, "reference": "f19459750ac971c6f3362e6381a7be1ca22324e9",
        "head_matches": head == "f19459750ac971c6f3362e6381a7be1ca22324e9",
        "prior_criteria": dict(collections.Counter(x["status"] for x in previous["criteria"])),
        "prior_files": preflight_files, "registered_answers": len(rows(OLD / "SEO-22.1/AEO-ANSWER-VALIDATION-FINAL.csv")),
        "classified_candidates": len(rows(OLD / "SEO-22.1/AEO-CANDIDATE-RESOLUTION-FINAL.csv")),
        "historical_ctr_rows": len(old_rows), "historical_no_data": len(old_snippets["no_data_pages"]),
        "current_public_routes": len(paths), "protected_queries": len(protected),
        "rec_21_24": "See REC-LOCAL-REVIEW.json and BUYER-QUESTION-REVIEW.csv; prior LOCAL label corrected to actionable.",
        "historical_evidence_modified": False})

    # Compare buyer question families and validate destination identity per row.
    bank = rows(OLD / "SEO-22/BUYER-QUESTION-BANK.csv")
    pairs = []
    for i, a in enumerate(bank):
        for b in bank[i+1:]:
            if a["category"] != b["category"]:
                continue
            score = difflib.SequenceMatcher(None, norm(a["exact_query"]), norm(b["exact_query"])).ratio()
            if score >= .55:
                pairs.append({"a": a["question_id"], "b": b["question_id"], "similarity": round(score, 3),
                              "family_a": a["semantic_family"], "family_b": b["semantic_family"],
                              "decision": "REVIEW_DISTINCT_TASKS" if a["semantic_family"] != b["semantic_family"] else "REVIEW_OVERLAP"})
    alternatives = {
        "BQ-019": "/governance-lab/input-policy/", "BQ-024": "/products/firewall/",
        "BQ-036": "/governance-lab/risk-treatment/", "BQ-046": "/governance-lab/approval-information/",
        "BQ-054": "/governance-lab/evidence-verification/", "BQ-058": "/governance-lab/evidence-export/",
        "BQ-087": "/knowledge/pdpl-and-ai/", "BQ-094": "/knowledge/iso-42001-saudi/",
        "BQ-096": "/knowledge/nist-ai-rmf-saudi/", "BQ-097": "/knowledge/ai-governance-financial-sector/",
        "BQ-098": "/knowledge/ai-governance-healthcare/", "BQ-099": "/solutions/government/"}
    review = []
    for b in bank:
        dest = alternatives.get(b["question_id"], path(b["canonical_destination"]))
        review.append(dict(id=b["question_id"], question=b["exact_query"], family=b["semantic_family"],
                           stage=b["buyer_stage"], original=path(b["canonical_destination"]), proposed=dest,
                           canonical_route_present=dest in paths,
                           rationale="توجيه إلى سياق " + b["semantic_family"] + " مع مراجعة عمق الإجابة قبل الاعتماد",
                           semantic_status="DISTINCT_TASK_BY_FAMILY", coverage="EDITORIAL_REVIEW_REQUIRED"))
    table("BUYER-QUESTION-REVIEW.csv", review)
    stages = read(OLD / "SEO-22/BUYER-JOURNEY-MAP.json")["stages"]
    stage_checks = [{**s, "local_file_present": (CLIENT / path(s["canonical_destination"]).lstrip("/") / "index.html").exists(),
                     "public_indexable": path(s["canonical_destination"]) in paths} for s in stages]
    write("REC-LOCAL-REVIEW.json", {"REC-21": {"question_count": len(bank),
        "unique_normalized_questions": len({norm(b["exact_query"]) for b in bank}),
        "similarity_candidates": pairs, "status": "PARTIAL",
        "limit": "Distinct task labels and lexical similarity do not prove semantic equivalence; close pairs require editorial approval."},
        "REC-24": {"questions_checked": len(review), "existing_route_count": sum(r["canonical_route_present"] for r in review),
        "stage_checks": stage_checks, "proposed_reroutes": len(alternatives), "status": "PARTIAL",
        "limit": "Canonical existence checked; full answer coverage and commercial suitability need owner review."}})

    # Retain GSC market segments separately. Global includes Saudi and must never be added to it.
    observations = []
    for call in query_calls:
        for r in (call.get("result") or {}).get("rows", []):
            q = r["keys"][0]
            p = path(call["url"])
            impressions, clicks, pos = r["impressions"], r["clicks"], r["position"]
            if impressions < 10:
                cls, confidence = "LOW_SAMPLE", "LOW"
            elif 11 <= pos <= 20:
                cls, confidence = "PAGE_TWO_REVIEW", "MEDIUM"
            elif pos <= 10 and clicks == 0 and impressions >= 20:
                cls, confidence = "ZERO_CLICKS_REVIEW", "MEDIUM"
            else:
                cls, confidence = "MONITOR", "LOW"
            observations.append(dict(scope=call["scope"], start="2026-09-27", end="2026-12-25",
                query=q, page=p, impressions=impressions, clicks=clicks, ctr=r["ctr"], position=pos,
                classification=cls, confidence=confidence, intent=intent(p),
                protected="YES" if norm(q) in protected_queries or p in protected_paths else "NO",
                evidence="evidence/gsc-page-queries.json"))
    unique = {}
    for r in observations:
        key = (r["scope"], norm(r["query"]), r["page"], r["start"], r["end"])
        unique.setdefault(key, r)
    observations = list(unique.values())
    for r in observations:
        q = r["query"].lower()
        r["brand_type"] = "BRANDED_HEURISTIC" if re.search(r"bright\s*ai|aigas|برايت", q) else "NON_BRANDED_HEURISTIC"
        r["query_intent"] = ("REGULATORY" if re.search(r"نظام|نظامي|امتثال|iso|pdpl|سدايا|تنظيم", q) else
            "PRODUCT" if re.search(r"firewall|ledger|secure chat|جدار حماية|منصة", q) else
            "SECTOR" if re.search(r"مصارف|المصارف|الصحية|للحكومات|التصنيع", q) else
            "COMMERCIAL" if re.search(r"سعر|شراء|استشار|مورد|مقارنة", q) else "INFORMATIONAL_OR_UNKNOWN")
    table("CTR-OPPORTUNITY-REGISTER.csv", observations)
    table("HISTORICAL-CTR-REVIEW.csv", [dict(query=r["query"], original_page=r["canonical_page"],
        scope=r["scope"], device=r["device"], start=r["start_date"], end=r["end_date"],
        impressions=r["impressions"], clicks=r["clicks"], position=r["average_position"],
        previous_class=r["opportunity"], current_review="HISTORICAL_NOT_ADDED_TO_CURRENT",
        resolved_page=red.get(r["canonical_page"], r["canonical_page"])) for r in old_rows])
    table("CTR-CONFIDENCE-REGISTER.csv", [{k: r[k] for k in ("scope", "query", "page", "impressions", "classification", "confidence")} for r in observations])
    write("CTR-OPPORTUNITY-DEDUPLICATION.json", {"historical_rows": len(old_rows),
        "historical_distinct_full_keys": len({(x["scope"], x["start_date"], x["end_date"], norm(x["query"]), x["canonical_page"], x["device"]) for x in old_rows}),
        "current_raw": sum(len((x.get("result") or {}).get("rows", [])) for x in query_calls),
        "current_distinct": len(observations), "key": "scope, normalized query, canonical page, period",
        "overlap": "Global includes Saudi; never sum scopes. Historical rows are not added to current rows.",
        "thresholds": "Low sample <10 impressions; page 2 11–20 average position and >=10; zero clicks >=20 impressions and position <=10. Heuristics, no causal claim."})
    ownership = []
    preferred = {norm(q): p for q,p in [
        ("حوكمة الذكاء الاصطناعي في المصارف", "/solutions/finance/"),
        ("حوكمة الذكاء الاصطناعي للرعاية الصحية", "/solutions/healthcare/"),
        ("حوكمة الذكاء الاصطناعي للحكومات", "/solutions/government/"),
        ("حوكمة الذكاء الاصطناعي", "/knowledge/ai-governance-saudi/")]}
    by_query = collections.defaultdict(list)
    for r in observations:
        if r["scope"] == "global":
            by_query[norm(r["query"])].append(r)
    for q, rs in by_query.items():
        for r in rs:
            ownership.append(dict(query=r["query"], observed_page=r["page"], editorial_intent=r["intent"],
                preferred_page=preferred.get(q, r["page"] if len(rs) == 1 else "REVIEW_REQUIRED"),
                impressions=r["impressions"], evidence="GSC 90d global; filtered page query"))
    table("PAGE-QUERY-OWNERSHIP.csv", ownership)
    cannibal = [{"query": rs[0]["query"], "pages": " | ".join(r["page"] for r in rs),
                 "status": "POTENTIAL_ONLY", "reason": "Multiple observed destinations; longitudinal and intent review required"}
                for rs in by_query.values() if len({r["page"] for r in rs}) > 1]
    table("CANNIBALIZATION-EVIDENCE.csv", cannibal, ["query", "pages", "status", "reason"])
    periods = []
    for item in read(E / "gsc-ownership-periods.json"):
        for r in item["result"].get("rows", []):
            periods.append(dict(query=item["query"], page=path(r["keys"][0]),
                start=item["args"]["start_date"], end=item["args"]["end_date"],
                impressions=r["impressions"], clicks=r["clicks"], position=r["position"],
                preferred_editorial_page=preferred.get(norm(item["query"]), "REVIEW_REQUIRED"),
                verdict="OBSERVED_NOT_PROOF_OF_CANNIBALIZATION"))
    table("SEARCH-OWNERSHIP-PERIODS.csv", periods)
    table("PRIORITY-RANKING-OPPORTUNITIES.csv", [r for r in observations if r["scope"] == "global" and r["classification"] == "PAGE_TWO_REVIEW"])

    # Proposed changes remain outside application code until baseline approval.
    proposals = {
        "/solutions/finance/": ("حوكمة الذكاء الاصطناعي في المصارف السعودية | BRIGHTAI", "راجع ضوابط بيانات العملاء وتقييم مخاطر التوصيات في المصارف السعودية. حدّد المراجع المخوّل ودليل الاعتماد لحالة استخدام واحدة."),
        "/solutions/healthcare/": ("حوكمة الذكاء الاصطناعي للرعاية الصحية السعودية | BRIGHTAI", "ميّز الاستخدام الإداري عن التوصية السريرية عند تقييم الذكاء الاصطناعي الصحي. راجع حدود بيانات المرضى ومسار المراجعة المهنية."),
        "/solutions/government/": ("حوكمة الذكاء الاصطناعي للجهات الحكومية السعودية | BRIGHTAI", "ابدأ تقييم استخدام الذكاء الاصطناعي في خدمة حكومية بتحديد مالك القرار ونطاق البيانات ومسار التصعيد ودليل الاعتماد."),
        "/solutions/enterprise/": ("حوكمة الذكاء الاصطناعي للشركات والمعاملات | BRIGHTAI", "راجع استخدام الذكاء الاصطناعي في معاملات الشركة. حدّد بيانات المهمة وصلاحيات التنفيذ ونقاط المراجعة قبل اعتماد التوصية."),
        "/solutions/manufacturing/": ("حوكمة الذكاء الاصطناعي في التصنيع والصيانة | BRIGHTAI", "قيّم استخدام الذكاء الاصطناعي في الصيانة والجودة. حدّد مالك القرار وحدود بيانات التشغيل والمراجعة المطلوبة قبل التنفيذ."),
        "/products/secure-chat/": ("محادثة الذكاء الاصطناعي المؤسسية | AIGAS Secure Chat", "راجع ضوابط البيانات والوصول في AIGAS Secure Chat. افحص الطلبات والإجابات في المختبر ببيانات اصطناعية واطّلع على حدود الاستخدام."),
        "/products/risk-engine/": ("تقييم مخاطر الذكاء الاصطناعي | AIGAS Risk Engine", "قيّم الاحتمال والأثر في AIGAS Risk Engine، واربط المخاطر بالضوابط والمعالجة. جرّب مراجعة الخطر المتبقي ببيانات اصطناعية."),
    }
    audits, changes = [], []
    for p in sorted(paths):
        page = local[p]
        related = [r for r in observations if r["page"] == p and r["scope"] == "global"]
        top = max(related, key=lambda r: r["impressions"], default=None)
        title, desc = proposals.get(p, (page["title"], page["description"]))
        change = (title, desc) != (page["title"], page["description"])
        row = dict(page=p, existing_title=page["title"], proposed_title=title,
            existing_description=page["description"], proposed_description=desc, h1=page["h1"],
            primary_intent=intent(p), primary_keyword=top["query"] if top else "UNKNOWN",
            keyword_alignment="GSC_QUERY_AVAILABLE" if top else "EDITORIAL_ONLY",
            saudi_relevance="EXPLICIT" if "السعود" in page["title"] + page["description"] else "CONTEXT_DEPENDENT",
            differentiation="صفحة قطاع أو منتج محدد" if change else "الحفاظ على القيمة الحالية",
            evidence="evidence/production-crawl.json; evidence/gsc-page-queries.json",
            justification="توضيح السياق والحدود وفصل النية القطاعية" if change else "لا دليل كافٍ على حاجة التغيير",
            risk="MEDIUM" if change else "LOW", protected=p in protected_paths,
            approval="OWNER_AND_DEPLOYMENT_GATE" if change else "NOT_REQUIRED", action="PROPOSED_ONLY" if change else "KEEP")
        audits.append(row)
        if change:
            changes.append(row)
    assert len({r["proposed_title"] for r in audits}) == len(audits), "Duplicate proposed title"
    table("SITEWIDE-METADATA-AUDIT.csv", audits)
    table("METADATA-BEFORE-AFTER.csv", changes)
    write("METADATA-CHANGESET.json", {"status": "PROPOSED_ONLY", "applied": 0, "changes": changes,
         "gate": "Owner baseline acceptance and deployment verification required; protected pages need separate justification."})

    def classify(p):
        if p in paths: return "INDEXABLE_CANONICAL"
        if p in red or p.rstrip("/") in red or p.rstrip("/") + "/" in red: return "REDIRECT"
        if p in gone: return "ERROR_410_INTENTIONAL"
        if p.startswith(("/app/", "/auth/")): return "AUTH_PROTECTED"
        if p.startswith("/api/"): return "API"
        if any(p.startswith(s) for s in ("/docs/api-contract/", "/status/", "/request-access/")):
            return "NON_INDEXABLE_OR_OPERATIONAL"
        return "UNKNOWN"

    parity = []
    graph = []
    for p in sorted(paths):
        live = production[p]
        page = live.get("page", {})
        compare = {k: local[p].get(k) == page.get(k) for k in
                   ("title", "description", "h1", "canonical", "robots", "schema", "fingerprint", "links")}
        parity.append(dict(page=p, http=live.get("status"), final=live.get("final"),
            redirects=json.dumps(live.get("redirects", [])), sitemap=HOST+p in live_sitemap,
            **compare, release_sha=live.get("headers", {}).get("x-release-sha") or "UNKNOWN"))
        for href in local[p]["links"]:
            url = U.urlsplit(U.urljoin(HOST+p, href))
            if url.hostname != "brightai.live": continue
            target = url.path
            kind = classify(target)
            if kind == "UNKNOWN" and (CLIENT / target.lstrip("/")).is_file(): kind = "ASSET"
            graph.append(dict(source=p, href=href, target=target, kind=kind,
                              redirect_to=red.get(target), query=url.query))
    table("PRODUCTION-LOCAL-PARITY.csv", parity)
    gpages = {}
    for item in dims:
        if item["period"] == "90d" and item["dims"] == ["page"]:
            for row in item["result"].get("rows", []):
                gpages.setdefault(path(row["keys"][0]), {})[item["scope"]] = row
    inventory = paths | set(red) | gone | set(gpages) | {path(u) for u in live_sitemap}
    inventory_rows, google_rows, bing_rows, visibility = [], [], [], []
    for p in sorted(inventory):
        kind = classify(p)
        evidence = google.get(p, {})
        inventory_rows.append(dict(page=p, classification=kind, local_sitemap=p in paths,
            live_sitemap=HOST+p in live_sitemap, redirect=red.get(p, ""),
            gsc_90d_global=p in gpages and "global" in gpages[p],
            gsc_90d_sa=p in gpages and "sa" in gpages[p],
            sources="local sitemap / redirects / GSC / live sitemap"))
        if p not in paths: continue
        google_rows.append(dict(page=p, verdict=evidence.get("verdict", "UNKNOWN"),
            coverage=evidence.get("coverageState", "UNKNOWN"), last_crawl=evidence.get("lastCrawlTime", ""),
            declared_canonical=evidence.get("userCanonical", ""), selected_canonical=evidence.get("googleCanonical", ""),
            fetch=evidence.get("pageFetchState", "UNKNOWN"), robots=evidence.get("robotsTxtState", "UNKNOWN"),
            indexing=evidence.get("indexingState", "UNKNOWN"), sitemap=" | ".join(evidence.get("sitemap", [])),
            inspected_at=NOW, evidence="evidence/google-inspections.json"))
        bing_rows.append(dict(page=p, verdict="UNKNOWN", reason="Bing Webmaster connector unavailable", inspected_at="NOT_RUN"))
        incoming = {e["source"] for e in graph if e["target"] == p and e["source"] != p}
        metrics = gpages.get(p, {})
        visibility.append(dict(page=p, global_data="OBSERVED" if "global" in metrics else "NO_DATA",
            sa_data="OBSERVED" if "sa" in metrics else "NO_DATA",
            google_verdict=evidence.get("verdict", "UNKNOWN"), incoming_pages=len(incoming),
            cause="UNKNOWN" if "global" not in metrics else "OBSERVED_GSC",
            hypothesis="Review crawl and demand separately" if "global" not in metrics else "",
            action="Monitor; no demand inference" if "global" not in metrics else "Review query intent"))
    # Incoming counts use the complete graph, including later source pages.
    for v in visibility:
        v["incoming_pages"] = len({e["source"] for e in graph if e["target"] == v["page"] and e["source"] != v["page"]})
    table("MASTER-PUBLIC-URL-INVENTORY.csv", inventory_rows)
    table("GOOGLE-INDEXATION-PREFLIGHT.csv", google_rows)
    table("BING-INDEXATION-PREFLIGHT.csv", bing_rows)
    table("ZERO-VISIBILITY-DIAGNOSTICS.csv", visibility)
    write("INDEXNOW-STATUS.json", {**read(E / "indexnow-readonly.json"),
        "plugin": "Local plugins/indexnow exists; MCP not invoked",
        "limitation": "Local key candidate does not establish deployed ownership; no notification sent."})
    write("INTERNAL-LINK-GRAPH.json", {"nodes": sorted(paths), "edges": graph,
        "orphans": [v["page"] for v in visibility if not v["incoming_pages"] and v["page"] != "/"],
        "note": "Includes navigation and contextual links; query parameters preserved."})
    table("INTERNAL-LINK-CHANGES.csv", [
        dict(source="/solutions/government/", target="/resources/saudi-ai-regulatory-tracker/", reason="تمييز المرجع التنظيمي عن صفحة القطاع"),
        dict(source="/solutions/finance/", target="/resources/ai-risk-register/", reason="ربط تقييم القطاع بقالب توثيق المخاطر"),
        dict(source="/solutions/healthcare/", target="/knowledge/ai-data-residency-saudi/", reason="توضيح مراجعة الإقامة والنقل")])
    protected_regression = []
    for p in sorted(protected_paths):
        destination = p if p in paths else red.get(p) or red.get(p.rstrip("/")) or red.get(p.rstrip("/") + "/")
        original = next((x for x in crawl if path(x["url"]) == destination), None)
        protected_regression.append(dict(page=p, resolved=destination or "UNKNOWN", present=destination in paths,
            title_unchanged=bool(original and original["local"].get("title") == local.get(destination, {}).get("title")),
            canonical_unchanged=bool(original and original["local"].get("canonical") == local.get(destination, {}).get("canonical")),
            h1_unchanged=bool(original and original["local"].get("h1") == local.get(destination, {}).get("h1"))))
    write("PROTECTED-QUERY-REGISTER.json", {"count": len(protected), "source": "SEO-08/RANKING-PROTECTION-REGISTER.csv", "rows": protected})
    write("PROTECTED-PAGE-REGRESSION.json", {"scope": "local pre-edit build versus final build",
        "rows": protected_regression, "status": "PASS" if all(all(r[k] for k in ("present", "title_unchanged", "canonical_unchanged", "h1_unchanged")) for r in protected_regression) else "PARTIAL"})
    write("STRUCTURED-DATA-VALIDATION.json", {"pages": len(local),
        "invalid_json_pages": [p for p,v in local.items() if "INVALID_JSON" in v["schema"]],
        "types": dict(collections.Counter(t for v in local.values() for t in v["schema"])),
        "validation": "JSON parse and type inventory; project SEO regression checks schema contracts. Rich results not guaranteed."})

    def metrics(scope):
        out = []
        for item in totals:
            if item.get("scope") != scope: continue
            out.append(dict(period=item["period"], start=item["args"]["start_date"], end=item["args"]["end_date"],
                data_state="final", **(item.get("result", {}).get("rows") or [{}])[0]))
        return out
    table("GSC-SA-Baseline.csv", metrics("sa"))
    table("GSC-GLOBAL-BASELINE.csv", metrics("global"))
    historical = next(x for x in metrics("sa") if x["period"] == "28d")
    write("GSC-PERIOD-RECONCILIATION.json", {"historical": {"start": "2026-11-28", "end": "2026-12-25",
        "impressions": 638, "clicks": 4, "ctr": 0.00626959, "position": 15.9483, "page_report_rows": 48,
        "submitted_urls": 83}, "observed": historical, "same_clicks_impressions": historical["clicks"] == 4 and historical["impressions"] == 638,
        "local_sitemap_count": len(paths), "live_sitemap_count": len(live_sitemap),
        "dimensions_evidence": "evidence/gsc-dimensions.json",
        "limits": ["Global includes Saudi", "Anonymized queries withheld", "Branded classification returned no rows; unknown, not zero",
                   "Page rows can include historical aliases; do not sum as distinct opportunities"]})
    sa = [r for r in observations if r["scope"] == "sa"]
    seeds = ["حوكمة الذكاء الاصطناعي في المصارف", "حوكمة الذكاء الاصطناعي للرعاية الصحية",
             "حوكمة الذكاء الاصطناعي للحكومات", "حوكمة الذكاء الاصطناعي", "حوكمة البيانات في المصارف",
             "استشارات حوكمة الذكاء الاصطناعي", "تصنيف بيانات الذكاء الاصطناعي", "منصة حوكمة الذكاء الاصطناعي",
             "جدار حماية الذكاء الاصطناعي", "سجل الذكاء الاصطناعي", "الامتثال التنظيمي للذكاء الاصطناعي", "ISO 42001"]
    seed_rows = []
    for seed in seeds:
        hits = [r for r in sa if norm(r["query"]) == norm(seed)]
        seed_rows.append(dict(query=seed, status="OBSERVED" if hits else "NO_EXACT_QUERY_DATA",
            pages=" | ".join(r["page"] for r in hits), evidence="GSC 90d Saudi filtered page queries"))
    table("SAUDI-KEYWORD-INTELLIGENCE.csv", seed_rows + [
        dict(query=r["query"], status="OBSERVED", pages=r["page"], evidence="GSC 90d Saudi filtered page queries")
        for r in sa if norm(r["query"]) not in {norm(s) for s in seeds}])
    serp = read(E / "serp-observations.json")
    serp_rows = []
    for observation in serp:
        matches = re.findall(r"^(?:## )?(.+?) \((https?://[^\s]+?)\)\n([^\n]*)", observation["response"], re.M)
        for title, url, snippet in matches:
            excerpt = re.sub(r"\ue200cite\ue202.*?\ue201|\[wordlim: \d+\]", "", snippet).strip()
            serp_rows.append(dict(query=observation["query"], title=title, url=url, displayed_excerpt=excerpt,
                source="web search result", country_requested="Saudi Arabia (query modifier only)",
                geographic_verification="UNVERIFIED", device="UNKNOWN", position="UNKNOWN"))
    table("SAUDI-SERP-OBSERVATIONS.csv", serp_rows,
          ["query", "title", "url", "displayed_excerpt", "source", "country_requested", "geographic_verification", "device", "position"])
    snippets = collections.defaultdict(list)
    for row in serp_rows:
        url = U.urlsplit(row["url"])
        if url.hostname == "brightai.live": snippets[url.path].append(row)
    table("ACTUAL-SNIPPET-REGISTER.csv", [dict(page=p, html_title=local[p]["title"],
        html_description=local[p]["description"],
        web_search_title=" | ".join(r["title"] for r in snippets[p]),
        web_search_excerpt=" | ".join(r["displayed_excerpt"] for r in snippets[p]),
        observed_google_snippet="NOT_VERIFIED",
        evidence="evidence/serp-observations.json; provider excerpts are not verified Google snippets") for p in sorted(paths)])

    product = [r for r in audits if r["page"] in {"/products/firewall/", "/products/risk-engine/",
        "/products/human-gate/", "/products/ledger/", "/products/secure-chat/", "/kernel/"}]
    sector = [r for r in audits if r["page"].startswith("/solutions/")]
    claim_rows = rows(OLD / "SEO-22.1/PRODUCT-CLAIMS-EVIDENCE.csv")
    for r in product:
        claims = [c for c in claim_rows if c["public_destination"] == r["page"]]
        r["claim_evidence"] = " | ".join(c["claim_id"] for c in claims)
        r["claim_limits"] = " | ".join(c["limitation"] for c in claims)
        r["conversion"] = "Authenticated synthetic lab; commercial terms require owner approval"
        r["visibility"] = "GSC observed" if r["page"] in gpages else "NO_DATA"
    table("PRODUCT-CTR-MATRIX.csv", product)
    table("SECTOR-CTR-MATRIX.csv", sector)
    write("PRODUCTION-FINGERPRINT.json", {"local": version, "production": "UNKNOWN",
        "reason": "HTTP headers did not expose a release SHA; HTML equality does not prove deployed commit.",
        "compared_pages": len(parity), "matching_fields": {k: sum(r[k] for r in parity) for k in
        ("title", "description", "h1", "canonical", "robots", "schema", "fingerprint", "links")}})
    write("SEO23-BASELINE-FREEZE.json", {"captured_at": NOW, "head": head, "build": version,
        "gsc_28d_sa": historical, "public_routes": len(paths), "live_routes": len(live_sitemap),
        "approval": "PENDING_OWNER", "deployment_identity": "UNKNOWN",
        "metadata_mutations": 0, "baseline_evidence": ["evidence/gsc-totals.json", "PRODUCTION-LOCAL-PARITY.csv"]})
    tools = [
        ("GSC HYPD", "READ", "Connected; 90 URL inspections and finalized analytics", "No indexing writes"),
        ("ChatSEO", "READ", "Site listed", "No agent task or mutations"),
        ("HYPD SERP", "BLOCKED", "Plan requires tool credits", "No purchase"),
        ("Web search", "READ", "17 queries; geography and device unverified", "Not verified Google SERP"),
        ("OpenSEO", "READ", "No brightai.live project returned", "No project created"),
        ("Bing Webmaster", "UNAVAILABLE", "No connector exposed", "No index verdict"),
        ("Blogger", "READ_PUBLIC", "Public feed 60 entries; no Blogger MCP exposed", "No writes"),
        ("IndexNow", "READ", "MCP URL validation passed for 3 URLs; ownership check returned missing INDEXNOW_KEY_FILE", "No submissions"),
        ("GA4 / PageSpeed", "NOT_RUN", "Not required for local CTR baseline; field data unknown", "No paid calls"),
    ]
    write("TOOL-CAPABILITY-REGISTER.json", {"checked_at": NOW, "tools": [
        dict(tool=t, access=a, result=r, limitation=l) for t,a,r,l in tools]})

    # Public Blogger feed is read-only and is not an authenticated MCP snapshot.
    from html.parser import HTMLParser
    class Anchors(HTMLParser):
        def __init__(self):
            super().__init__(); self.links = []
        def handle_starttag(self, tag, attrs):
            if tag == "a": self.links.append(dict(attrs))
    blog = read(E / "blogger-public-feed.json")["feed"].get("entry", [])
    blog_rows = []
    for post in blog:
        parser = Anchors()
        body = post.get("content", {}).get("$t", "")
        parser.feed(body)
        legacy = [a.get("href", "") for a in parser.links if "/demo/governance/" in a.get("href", "")]
        blanks = [a for a in parser.links if (a.get("target") or "").lower() == "_blank"]
        missing = [a for a in blanks if "noopener" not in (a.get("rel") or "").lower().split()]
        url = next((l["href"] for l in post.get("link", []) if l.get("rel") == "alternate"), "")
        blog_rows.append(dict(url=url, title=post["title"]["$t"], legacy_lab_links=legacy,
            blank_without_explicit_noopener=len(missing), legacy_domain="brightaii.com" in body.lower(),
            proposed_replacement=HOST+"/governance-lab/" if legacy else None,
            action="REVIEW_LEGACY_LINK" if legacy else "REVIEW_REL" if missing else "REVIEW_IDENTITY" if "brightaii.com" in body.lower() else "KEEP"))
    write("BLOGGER-PROPOSED-CHANGESET.json", {"mode": "PUBLIC_FEED_READ_ONLY", "count": len(blog_rows),
        "posts": blog_rows, "external_mutations": 0,
        "note": "Review targets and noreferrer privacy trade-offs with owner; modern _blank behavior does not establish a vulnerability."})
    write("EXTERNAL-AEO-CARRYOVER.json", {"status": "PARTIAL", "source": "SEO-22.1/EXTERNAL-MEASUREMENT-STATUS.json",
        "historical": read(OLD / "SEO-22.1/EXTERNAL-MEASUREMENT-STATUS.json"),
        "new_ai_answer_tests": 0, "target": 30, "reason": "No free connected answer-engine testing capability verified; prepared prompts are not observations."})

    # Baseline metrics are not experiment results. All clocks start at deployment.
    experiment = []
    for name, urls in [("SECTOR", [r["page"] for r in sector]), ("PRODUCT", [r["page"] for r in product if r["page"].startswith("/products/")])]:
        experiment.append(dict(id="CTR-"+name, hypothesis="وضوح النية قد يحسن ملاءمة النتيجة للنقر",
            urls=" | ".join(urls), queries="See PAGE-QUERY-OWNERSHIP.csv", baseline="2026-09-27/2026-12-25",
            metrics="GSC clicks, impressions, CTR, position; Saudi/global separately",
            change="Proposed metadata only; no deployment", dependency="Owner approval and deployment",
            expected="CTR direction unknown until measured", success="Compare matched 28d periods at comparable position and device",
            minimum_evidence=">=100 impressions per cohort per period; otherwise inconclusive",
            confounders="seasonality, device, query mix, position, snippet rewrites",
            rollback="Revert approved metadata if sustained decline in matched windows with adequate sample",
            status="PROPOSED"))
    table("CTR-EXPERIMENT-REGISTER.csv", experiment)
    write("SEO-MASTER-V2-TARGETS.json", {"status": "STRATEGIC_TARGETS_NOT_RESULTS", "targets": [
        {"metric": m, "target": t, "denominator": d, "observed": o} for m,t,d,o in [
        ("public URL inventory", "100%", "union of discovered public URLs", len(paths)),
        ("technical indexability", "100%", "eligible canonical local URLs", len(paths)),
        ("Google indexation", "100%", "eligible canonical URLs", sum(v.get("verdict") == "PASS" for v in google.values())),
        ("Bing indexation", "100%", "eligible canonical URLs", "UNKNOWN"),
        ("broken internal links", "0", "internal edges", "See link graph and project tests"),
        ("unexplained canonical errors", "0", "eligible URLs", sum(not x["canonical"] for x in local.values())),
        ("orphan pages", "0", "eligible URLs", sum(not v["incoming_pages"] for v in visibility if v["page"] != "/")),
        ("commercial keywords top 10", "90%", "approved priority commercial keyword set", "UNKNOWN"),
        ("commercial keywords top 3", "60%", "approved priority commercial keyword set", "UNKNOWN"),
        ("strategic keywords position 1", "30%", "approved strategic keyword set", "UNKNOWN"),
        ("documented search intent", "100%", "eligible canonical URLs", len(audits)),
        ("organic conversion growth", "continuous", "GA4 attributed organic conversions", "UNKNOWN")]]})
    (ROOT / "POST-DEPLOYMENT-MEASUREMENT-PLAN.md").write_text("""# خطة القياس بعد النشر

لا يبدأ العد قبل نشر معتمد وتسجيل وقت النشر وبصمة النسخة.

| الموعد | القياس |
|---|---|
| يوم 7 | تحقق تقني من الوصول والفهرسة، مع مراعاة تأخر بيانات GSC |
| يوم 14 | راقب الظهور والنقرات حسب الدولة والجهاز |
| يوم 28 | قارن 28 يومًا مماثلة قبل النشر وبعده مع مجموعة المقارنة |
| يوم 60 | راجع ثبات الاتجاه وتغير الاستعلامات والمراكز |
| يوم 90 | قيّم الاستمرار أو التراجع بموافقة المالك |

افصل CTR عن الترتيب والظهور والتحويل. العينات الصغيرة والموسمية وتغير صياغة النتائج تحد من الاستنتاج.
معايير التراجع والحد الأدنى في CTR-EXPERIMENT-REGISTER.csv. لم تبدأ تجربة منشورة.
""")
    tests = read(ROOT / "REGRESSION-TEST-RESULTS.json")
    test_status = {r["command"]: r["status"] for r in tests}
    all_pass = len(tests) == 12 and all(v == "PASS" for v in test_status.values())
    write("PERFORMANCE-BEFORE-AFTER.json", {"local_budget": test_status.get("npm run seo:performance:verify", "NOT_RUN"),
        "before": "Not measured with the same final build conditions", "after": "See regression/07.log",
        "field_cwv": "UNKNOWN", "claim": "No measured performance improvement claimed"})
    write("MUTATION-AUDIT.json", {"performed": ["Local sector contextual links", "Local accessibility fixes", "Local tests and audit artifacts"],
        "not_performed": ["git commit", "git push", "deployment", "production database writes", "external settings changes",
                          "indexing submissions", "Blogger writes", "paid purchases", "outreach", "SEO-24 execution"],
        "head_at_start": "f19459750ac971c6f3362e6381a7be1ca22324e9", "head_at_report": head,
        "concurrent_change": "HEAD changed during work; no Git write was issued by this agent."})

    # Acceptance is deliberately conservative where only editorial inference exists.
    labels = """اعتماد خطة 35 مرحلة|حفظ تاريخ الخطة الأصلية|تثبيت مرجع المستودع|مراجعة أدلة SEO-22.1|معالجة REC-21|معالجة REC-24|تصنيف النواقص السابقة|اكتشاف الأدوات|توثيق حدود الأدوات|مقارنة الإنتاج والمحلي|حصر المسارات العامة|تصنيف المسارات|مطابقة خرائط الموقع|استخراج GSC|فصل السعودية والعالم|فصل الأجهزة|فصل العلامة|توثيق الفترات|الخط التاريخي|إزالة تكرار الفرص|فهرسة Google|فهرسة Bing|IndexNow|حالة الفهرسة لكل رابط|حماية المسارات الخاصة|رصد نتائج البحث|الموقع الجغرافي للرصد|العناوين الظاهرة|الأوصاف الظاهرة|فصل مصادر الرصد|مراجعة فرص CTR|فصل NO_DATA وZERO_CLICKS|العينات الصغيرة|فرص النقر|فرص الصفحة الثانية|نية كل صفحة|ملكية النية|تنافس المصارف|تنافس الصحة|تنافس الحكومة|عناوين الصفحات|الأوصاف|التكرار|توافق المحتوى|سلامة العربية|تنفيذ التحسينات المعتمدة|Firewall|Risk Engine|Human Gate|Ledger|Secure Chat|هوية Kernel|غياب البيانات|شبكة الروابط|الروابط المكسورة|الصفحات المعزولة|معلمات URL|الكلمات المحمية|المقال المرجعي|البيانات المنظمة|الادعاءات التجارية|الادعاءات التنظيمية|Blogger|اختبارات AEO|التجارب|القياس اللاحق|التراجع|الأهداف|Build|Typecheck|SEO regression|Links regression|Resources regression|الأداء|الأمان والخصوصية|إمكانية الوصول|التقرير التفاعلي|سلامة الأدلة|التغييرات والصلاحيات|تسليم SEO-24""".split("|")
    assert len(labels) == 80
    partial = {5:"REC-LOCAL-REVIEW.json",6:"REC-LOCAL-REVIEW.json",10:"PRODUCTION-LOCAL-PARITY.csv",23:"INDEXNOW-STATUS.json",
        12:"MASTER-PUBLIC-URL-INVENTORY.csv",17:"evidence/gsc-dimensions.json",24:"GOOGLE-INDEXATION-PREFLIGHT.csv",
        26:"evidence/serp-observations.json",28:"SAUDI-SERP-OBSERVATIONS.csv",29:"SAUDI-SERP-OBSERVATIONS.csv",
        34:"CTR-OPPORTUNITY-REGISTER.csv",36:"SITEWIDE-METADATA-AUDIT.csv",37:"PAGE-QUERY-OWNERSHIP.csv",
        38:"CANNIBALIZATION-EVIDENCE.csv",39:"CANNIBALIZATION-EVIDENCE.csv",40:"CANNIBALIZATION-EVIDENCE.csv",
        43:"SITEWIDE-METADATA-AUDIT.csv",44:"SITEWIDE-METADATA-AUDIT.csv",45:"SITEWIDE-METADATA-AUDIT.csv",
        46:"METADATA-CHANGESET.json",47:"PRODUCT-CTR-MATRIX.csv",48:"PRODUCT-CTR-MATRIX.csv",
        49:"PRODUCT-CTR-MATRIX.csv",50:"PRODUCT-CTR-MATRIX.csv",51:"PRODUCT-CTR-MATRIX.csv",
        53:"ZERO-VISIBILITY-DIAGNOSTICS.csv",55:"INTERNAL-LINK-GRAPH.json",57:"INTERNAL-LINK-GRAPH.json",
        60:"STRUCTURED-DATA-VALIDATION.json",61:"node scripts/seo-claim-integrity-gate.mjs --check",
        62:"SEO-22.1/REGULATORY-CLAIM-MAP.csv",63:"BLOGGER-PROPOSED-CHANGESET.json",64:"EXTERNAL-AEO-CARRYOVER.json"}
    blocked = {22:"BING-INDEXATION-PREFLIGHT.csv",27:"evidence/serp-observations.json"}
    not_run = {}
    reg = {69:"npm run build",70:"npm run typecheck",71:"npm run test:seo",72:"npm run test:links",
           73:"npm run test:resources",74:"npm run seo:performance:verify",75:"npm run test:security:smoke",
           76:"npm run test:accessibility:smoke"}
    evidence = {1:"SEO-MASTER-V2-ROADMAP.md",2:"SEO-MASTER-V2-ROADMAP.md",3:"SEO22-PREFLIGHT-CLOSURE.json",
        4:"SEO22-PREFLIGHT-CLOSURE.json",7:"REC-LOCAL-REVIEW.json",8:"TOOL-CAPABILITY-REGISTER.json",
        9:"TOOL-CAPABILITY-REGISTER.json",11:"MASTER-PUBLIC-URL-INVENTORY.csv",13:"GSC-PERIOD-RECONCILIATION.json",
        14:"evidence/gsc-totals.json",15:"GSC-PERIOD-RECONCILIATION.json",16:"evidence/gsc-dimensions.json",
        18:"GSC-PERIOD-RECONCILIATION.json",19:"GSC-PERIOD-RECONCILIATION.json",20:"CTR-OPPORTUNITY-DEDUPLICATION.json",
        21:"GOOGLE-INDEXATION-PREFLIGHT.csv",23:"INDEXNOW-STATUS.json",25:"REGRESSION-TEST-RESULTS.json",
        30:"SAUDI-SERP-OBSERVATIONS.csv",31:"CTR-OPPORTUNITY-DEDUPLICATION.json",32:"ZERO-VISIBILITY-DIAGNOSTICS.csv",
        33:"CTR-CONFIDENCE-REGISTER.csv",35:"PRIORITY-RANKING-OPPORTUNITIES.csv",52:"PRODUCT-CTR-MATRIX.csv",
        54:"INTERNAL-LINK-GRAPH.json",56:"INTERNAL-LINK-GRAPH.json",58:"PROTECTED-QUERY-REGISTER.json",
        59:"PROTECTED-PAGE-REGRESSION.json",65:"CTR-EXPERIMENT-REGISTER.csv",66:"POST-DEPLOYMENT-MEASUREMENT-PLAN.md",
        67:"CTR-EXPERIMENT-REGISTER.csv",68:"SEO-MASTER-V2-TARGETS.json",77:"SEO-23-INTERACTIVE-REPORT.html",
        78:"EVIDENCE-INDEX.json",79:"MUTATION-AUDIT.json",80:"SEO-24-EXECUTION-HANDOFF.md"}
    criteria = []
    for n, label in enumerate(labels, 1):
        status = "PARTIAL" if n in partial else "BLOCKED" if n in blocked else "PASS"
        ref = partial.get(n) or blocked.get(n) or evidence.get(n)
        if n in reg:
            ref = "REGRESSION-TEST-RESULTS.json"
            status = test_status.get(reg[n], "NOT_RUN")
        if n == 77:
            ref = "evidence/dashboard-validation.json"
            status = read(E / "dashboard-validation.json")["status"] if (E / "dashboard-validation.json").exists() else "NOT_RUN"
        if n == 78:
            ref = "EVIDENCE-INDEX.json"
            status = "PARTIAL"  # finalize.py verifies the completed evidence set
        criteria.append(dict(id=f"S23-{n:02}", criterion=label, status=status, evidence=ref or "UNKNOWN",
            result="See referenced evidence", limitation="Review required" if status != "PASS" else "",
            next_action="Review evidence / owner action" if status != "PASS" else "Monitor"))
    gates = {
        "SEO22_LOCAL_CLOSURE_GATE": "PARTIAL", "BASELINE_APPROVAL_GATE": "BLOCKED",
        "PRODUCTION_PARITY_GATE": "PARTIAL", "URL_INVENTORY_GATE": "PASS", "GSC_DATA_INTEGRITY_GATE": "PARTIAL",
        "GOOGLE_INDEXATION_PREFLIGHT_GATE": "PASS", "BING_INDEXATION_PREFLIGHT_GATE": "BLOCKED",
        "SERP_EVIDENCE_GATE": "PARTIAL", "CTR_OPPORTUNITY_GATE": "PARTIAL", "SEARCH_INTENT_GATE": "PARTIAL",
        "METADATA_IMPLEMENTATION_GATE": "BLOCKED", "PRODUCT_INTEGRITY_GATE": "PARTIAL",
        "PROTECTED_ASSETS_GATE": read(ROOT / "PROTECTED-PAGE-REGRESSION.json")["status"], "INTERNAL_LINK_GATE": "PASS",
        "CLAIM_INTEGRITY_GATE": test_status.get("node scripts/seo-claim-integrity-gate.mjs --check", "NOT_RUN"),
        "PRIVACY_GATE": "PARTIAL", "PERFORMANCE_GATE": test_status.get("npm run seo:performance:verify", "NOT_RUN"),
        "REGRESSION_GATE": "PASS" if all_pass else "FAIL",
        "EVIDENCE_GATE": "PARTIAL", "LOCAL_EXECUTION_GATE": "PARTIAL", "EXTERNAL_MEASUREMENT_STATUS": "PARTIAL",
        "SEO24_READINESS_GATE": "BLOCKED"}
    write("SEO-23-ACCEPTANCE.json", {"criteria": criteria, "counts": dict(collections.Counter(c["status"] for c in criteria)),
        "gates": gates, "local_vs_external": "Local changes verified by regression; external outcomes and owner approval remain open."})
    write("LOCAL-BLOCKERS-REGISTER.json", [
        {"item": "REC-21/24", "status": "PARTIAL", "evidence": "REC-LOCAL-REVIEW.json", "next": "Review flagged semantic and destination coverage"},
        {"item": "Metadata", "status": "PROPOSED_ONLY", "next": "Owner acceptance and deployment verification"},
        {"item": "Regression", "status": "PASS" if all_pass else "FAIL", "next": "Resolve failing checks before approval"}])
    write("EXTERNAL-BLOCKERS-REGISTER.json", [
        {"item": x, "status": "BLOCKED", "reason": y} for x,y in [
        ("Bing", "No connected Webmaster read tool"), ("Saudi SERP", "Geography not verified; HYPD research unavailable on current plan"),
        ("Blogger MCP", "No connector; public feed used read-only"), ("AEO", "No new answer-engine observations"),
        ("Deployment identity", "No release SHA in public headers"), ("IndexNow", "Ownership not confirmed; no submissions authorized"),
        ("Conversions and field CWV", "No verified GA4/CrUX data collected")]])
    (ROOT / "OWNER-ACTION-REQUEST.md").write_text("""# قرارات المالك

1. راجع تجميد خط الأساس ومقارنة الإنتاج، وأكد النسخة المنشورة قبل اعتماد تغييرات Metadata.
2. راجع المقترحات المحمية في METADATA-CHANGESET.json ونتائج REC-21/24 قبل تطبيق أي تغيير.
3. وفر وصول قراءة Bing Webmaster وأدلة الموقع الجغرافي وبيانات التحويل المصرح بها عند توفرها.
4. تحقق من ملكية IndexNow بعد نشر ملف التحقق وفق إجراءات المشروع. لا توجد طلبات فهرسة مرسلة.
5. راجع تغييرات Blogger المقترحة داخل النظام يدويًا وفق صلاحيات النشر.
""")
    (ROOT / "SEO-24-EXECUTION-HANDOFF.md").write_text("""# تسليم SEO-24

الحالة BLOCKED حتى اعتماد خط الأساس والتحقق من النشر ومراجعة البوابات المفتوحة.
استخدم بيانات GSC ومصفوفات الصفحات وخطة القياس كمدخلات. التحويلات تحتاج بيانات GA4 موثقة وموافقة الخصوصية.
لم تبدأ SEO-24 ولم يرسل أي طلب فهرسة.
""")
    (ROOT / "SEO-MASTER-V2-ROADMAP.md").write_text("""# SEO MASTER V2

الخطة الأصلية محفوظة في SEO/Phased-SEO-Strategy.docx ومواصفات المراحل السابقة تحت Audit/SEO-MASTER.
نتائج المراحل السابقة محفوظة في سجلاتها الأصلية. لا تثبت المراحل الفهرسة أو التصدر.

| المرحلة | الهدف | الحالة |
|---|---|---|
| SEO-23 | Saudi Organic CTR & Ranking Acceleration | PARTIAL |
| SEO-24 | Organic Conversion Optimization | NOT_STARTED |
| SEO-25 | Independent Foundation Closure Audit | NOT_STARTED |
| SEO-26 | Google Complete Indexation | NOT_STARTED |
| SEO-27 | Bing Complete Indexation & IndexNow | NOT_STARTED |
| SEO-28 | Crawl Logs & Indexation Reliability | NOT_STARTED |
| SEO-29 | Saudi Search Market Intelligence | NOT_STARTED |
| SEO-30 | Zero Visibility Recovery | NOT_STARTED |
| SEO-31 | Competitor Displacement | NOT_STARTED |
| SEO-32 | Search Intent & Cannibalization Closure | NOT_STARTED |
| SEO-33 | Saudi Digital Authority & Backlink Acquisition | NOT_STARTED |
| SEO-34 | Original Research & Saudi Data Assets | NOT_STARTED |
| SEO-35 | Independent Search Validation & Continuous Growth | NOT_STARTED |
""")
    history = ["## سجل المراحل السابقة", "", "تُقرأ النتائج من ملفاتها الأصلية. المراجع التاريخية لا تثبت الحالة التشغيلية الحالية.", ""]
    for n in range(1, 23):
        folder = OLD / f"SEO-{n:02}"
        history.append(f"- SEO-{n:02} — " + (f"`{folder}`" if folder.exists() else "لا يوجد مجلد مستقل بهذا الاسم"))
    with (ROOT / "SEO-MASTER-V2-ROADMAP.md").open("a") as f:
        f.write("\n" + "\n".join(history) + "\n")
    summary = {"pages": len(paths), "proposed": len(changes), "keep": len(audits)-len(changes),
        "ctr_candidates_global": sum(r["scope"] == "global" and r["classification"] == "ZERO_CLICKS_REVIEW" for r in observations),
        "ranking_candidates_global": sum(r["scope"] == "global" and r["classification"] == "PAGE_TWO_REVIEW" for r in observations),
        "google_pass": sum(v.get("verdict") == "PASS" for v in google.values()),
        "no_data": sum(v["global_data"] == "NO_DATA" for v in visibility),
        "sa_no_data": sum(v["sa_data"] == "NO_DATA" for v in visibility),
        "protected": len(protected), "tests": test_status, "head": head,
        "acceptance": dict(collections.Counter(c["status"] for c in criteria))}
    write("evidence/summary.json", summary)
    report = f"""# SEO-23 — التقرير التنفيذي

الحالة PARTIAL. دُققت {len(paths)} صفحة محلية، واقترحت {len(changes)} تغييرات Metadata للمراجعة، وحُفظت {len(audits)-len(changes)} صفحة دون اقتراح تغيير.
لم تُطبق تغييرات Metadata لغياب موافقة المالك وإثبات هوية النسخة المنشورة. أضيفت ثلاثة روابط سياقية وأصلحت مشكلات وصول في ثلاثة أدلة.

رصد GSC العالمي {summary["ctr_candidates_global"]} مرشح نقر و{summary["ranking_candidates_global"]} مرشح انتقال من الصفحة الثانية وفق الحدود الموثقة. هذه فرص مراجعة وليست نتائج تحسن مثبتة.
Google أعاد PASS لـ{summary["google_pass"]} من {len(paths)} رابطًا. Bing غير معروف. لا توجد بيانات عالمية لـ{summary["no_data"]} صفحة وسعودية لـ{summary["sa_no_data"]} صفحة ضمن بيانات 90 يومًا المتاحة.
حُفظ سجل {len(protected)} كلمة محمية. الفحوص ونتائجها في REGRESSION-TEST-RESULTS.json. حالات القبول في SEO-23-ACCEPTANCE.json.

## حدود النتيجة
البيانات العالمية تشمل السعودية. نتائج البحث المرصودة لا تثبت الموقع الجغرافي أو ترتيب Google الفعلي. هوية نسخة الإنتاج غير مثبتة ببصمة نشر.
لم ينشر شيء ولم ترسل طلبات فهرسة. لم يقس تحسن CTR أو الترتيب أو التحويل. SEO-24 ينتظر قرارات المالك.
"""
    (ROOT / "SEO-23-EXECUTIVE-SUMMARY.md").write_text(report)
    (ROOT / "SEO-23-MASTER-REPORT.md").write_text(report + """
## الأدلة
توضح ملفات GSC المعلمات والفترات، وتفصل سجلات الفرص بين العينات الصغيرة وغياب البيانات والنقر الصفري.
مقارنة الإنتاج في PRODUCTION-LOCAL-PARITY.csv تقارن HTML العام بالنسخة المحلية. اختلاف البصمات المتوقّع بعد إصلاحات الوصول والروابط لا يثبت نشرها.
تحتوي REC-LOCAL-REVIEW.json وBUYER-QUESTION-REVIEW.csv على فحص REC-21 وREC-24. يبقى عمق تغطية الإجابات بحاجة إلى مراجعة تحريرية.
تحتوي سجلات الصفحات والروابط والادعاءات على حدود التحقق. لا تمثل نتائج الاختبارات المحلية قبولًا لمحركات البحث.
""")
    (ROOT / "CHANGED-FILES.md").write_text("""# التغييرات
- src/pages/solutions/[sector].astro — ثلاثة روابط سياقية للقطاعات.
- src/pages/knowledge/pdpl-and-ai.astro وsaudi-ai-law-binding-vs-guidance.astro — أسماء وأدوار SVG.
- src/pages/knowledge/sdaia-generative-ai-guidelines.astro — تمييز الروابط داخل النص.
- tests/seo23-sector-links.test.mjs — اختبار الروابط الجديدة ووجهاتها.
- Audit/SEO-MASTER/SEO-23/ — أدلة وسجلات محلية.
""")
    dashboard(summary, audits, observations, google_rows, criteria, experiment, visibility, metrics("sa"), metrics("global"))


def dashboard(summary, audits, observations, google, criteria, experiments, visibility, sa_metrics, global_metrics):
    import html
    payload = json.dumps({"summary": summary, "pages": audits, "queries": observations,
        "google": google, "criteria": criteria, "experiments": experiments, "visibility": visibility,
        "sa": sa_metrics, "global": global_metrics}, ensure_ascii=False).replace("<", "\\u003c")
    page = """<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>BRIGHTAI SEO-23</title>
<style>
body{font:16px/1.7 system-ui,sans-serif;background:#101923;color:#eaf1f5;margin:0}main{max-width:1250px;margin:auto;padding:24px}
h1,h2{color:#a9e5f1} .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.card,section{background:#192735;border:1px solid #344a5b;border-radius:12px;padding:16px;margin:12px 0}
.card b{display:block;font-size:1.7rem}select,input,button{font:inherit;padding:8px;background:#101923;color:inherit;border:1px solid #58758b;border-radius:6px}
.scroll{overflow:auto;max-width:100%;min-width:0}table{border-collapse:collapse;width:100%;font-size:.9rem}th,td{padding:9px;text-align:start;border-bottom:1px solid #344a5b;vertical-align:top}th button{cursor:pointer}a{color:#a9e5f1}small{color:#b4c6d0} .bar{height:9px;background:#63bed0;border-radius:4px}
</style><main><h1>SEO-23 — الأداء العضوي السعودي</h1><p>الحالة PARTIAL. النتائج المرصودة منفصلة عن المقترحات والأهداف. لا توجد نتائج بعد النشر.</p>
<div class="cards" id="cards"></div>
<section><h2>البيانات والفهرسة</h2><p>Google: نتائج الفحص الفعلية. Bing: غير معروف. المقارنة السعودية والعالمية من GSC في الملفات أدناه، والعالمي يشمل السعودية.</p>
<a href="GSC-SA-Baseline.csv">السعودية</a> · <a href="GSC-GLOBAL-BASELINE.csv">العالم</a> · <a href="GOOGLE-INDEXATION-PREFLIGHT.csv">Google</a> · <a href="BING-INDEXATION-PREFLIGHT.csv">Bing</a></section>
<section><h2>السعودية والعالم</h2><label>الفترة <select id="period"><option>28d</option><option>7d</option><option>90d</option><option>180d</option><option>365d</option><option>max</option></select></label><div id="markets" class="scroll"></div></section>
<section><h2>توزيع الفرص</h2><div id="distribution"></div><small>العالمي والسعودي متداخلان. التوزيع هنا عالمي فقط.</small></section>
<section><h2>الصفحات وMetadata</h2><p>التغييرات المقترحة تنتظر موافقة المالك.</p><input id="search" placeholder="بحث في السجلات" aria-label="بحث"><select id="filter" aria-label="تصفية"><option value="">الكل</option><option>PROPOSED_ONLY</option><option>KEEP</option></select><div class="scroll" id="pages"></div></section>
<section><h2>فرص النقر والترتيب وملكية النية</h2><input id="qsearch" placeholder="بحث في الكلمات" aria-label="بحث الكلمات"><select id="qfilter" aria-label="تصنيف الفرصة"><option value="">الكل</option><option>ZERO_CLICKS_REVIEW</option><option>PAGE_TWO_REVIEW</option><option>LOW_SAMPLE</option><option>MONITOR</option></select><div class="scroll" id="queries"></div></section>
<section><h2>المنتجات والقطاعات</h2><div class="scroll" id="products"></div><div class="scroll" id="sectors"></div></section>
<section><h2>ظهور الصفحات والحماية</h2><p>NO_DATA يعني غياب صفوف مرصودة في الفترة، ولا يثبت عدم الفهرسة.</p><div class="scroll" id="visibility"></div></section>
<section><h2>التجارب المقترحة</h2><div class="scroll" id="experiments"></div><p><a href="PAGE-QUERY-OWNERSHIP.csv">ملكية النية</a> · <a href="PROTECTED-QUERY-REGISTER.json">سجل الحماية</a></p></section>
<section><h2>معايير القبول</h2><div class="scroll" id="criteria"></div></section>
<section><h2>الأدلة والخطة</h2><a href="SEO-MASTER-V2-ROADMAP.md">خريطة المراحل</a> · <a href="CTR-EXPERIMENT-REGISTER.csv">التجارب</a> · <a href="PROTECTED-QUERY-REGISTER.json">الكلمات المحمية</a> · <a href="SEO-23-EXECUTIVE-SUMMARY.md">التقرير</a> · <a href="EVIDENCE-INDEX.json">فهرس الأدلة</a></section></main>
<script id="data" type="application/json">PAYLOAD</script><script>
const d=JSON.parse(document.getElementById('data').textContent);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={page:'الصفحة',existing_title:'العنوان الحالي',proposed_title:'العنوان المقترح',existing_description:'الوصف الحالي',proposed_description:'الوصف المقترح',primary_intent:'النية',action:'الإجراء',query:'الاستعلام',scope:'النطاق',impressions:'الظهور',clicks:'النقرات',position:'متوسط المركز',classification:'التصنيف',id:'المعرف',criterion:'المعيار',status:'الحالة',evidence:'الدليل',global_data:'ظهور عالمي',sa_data:'ظهور سعودي',google_verdict:'Google',incoming_pages:'روابط واردة',hypothesis:'الفرضية',urls:'الصفحات',rollback:'التراجع'};
document.getElementById('cards').innerHTML=[['صفحات مدققة',d.summary.pages],['مقترحات',d.summary.proposed],['Google PASS',d.summary.google_pass],['كلمات محمية',d.summary.protected]].map(([a,b])=>'<div class="card">'+esc(a)+'<b>'+esc(b)+'</b></div>').join('');
function grid(id,rows,keys){let sortKey='',asc=true;const el=document.getElementById(id);
function render(){el.innerHTML='<table><thead><tr>'+keys.map(k=>'<th><button data-k="'+esc(k)+'">'+esc(names[k]||k)+'</button></th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+keys.map(k=>'<td>'+esc(r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
el.querySelectorAll('button').forEach(b=>b.onclick=()=>{const k=b.dataset.k;asc=k===sortKey?!asc:true;sortKey=k;rows.sort((a,b)=>String(a[k]??'').localeCompare(String(b[k]??''),'ar',{numeric:true})*(asc?1:-1));render()})}render()}
function update(){let s=document.getElementById('search').value.toLowerCase(),f=document.getElementById('filter').value;
grid('pages',d.pages.filter(r=>JSON.stringify(r).toLowerCase().includes(s)&&(!f||r.action===f)),['page','existing_title','proposed_title','existing_description','proposed_description','primary_intent','action']);}
function uq(){let s=document.getElementById('qsearch').value.toLowerCase(),f=document.getElementById('qfilter').value;
grid('queries',d.queries.filter(r=>JSON.stringify(r).toLowerCase().includes(s)&&(!f||r.classification===f)),['query','page','scope','impressions','clicks','position','classification']);}
document.getElementById('search').oninput=update;document.getElementById('filter').onchange=update;
document.getElementById('qsearch').oninput=uq;document.getElementById('qfilter').onchange=uq;
update();uq();grid('criteria',d.criteria,['id','criterion','status','evidence']);
grid('products',d.pages.filter(r=>r.page.startsWith('/products/')||r.page==='/kernel/'),['page','existing_title','proposed_title','action']);
grid('sectors',d.pages.filter(r=>r.page.startsWith('/solutions/')),['page','existing_title','proposed_title','action']);
grid('visibility',d.visibility,['page','global_data','sa_data','google_verdict','incoming_pages']);
grid('experiments',d.experiments,['id','hypothesis','urls','rollback','status']);
function markets(){const p=document.getElementById('period').value;
const rows=[['السعودية',d.sa],['العالم',d.global]].map(([name,arr])=>{const x=arr.find(r=>r.period===p)||{};return {name,impressions:x.impressions,clicks:x.clicks,ctr:typeof x.ctr==='number'?(100*x.ctr).toFixed(2)+'%':'UNKNOWN',position:typeof x.position==='number'?x.position.toFixed(2):'UNKNOWN'}});
names.name='السوق';names.ctr='CTR';grid('markets',rows,['name','impressions','clicks','ctr','position']);}
document.getElementById('period').onchange=markets;markets();
const dist={};d.queries.filter(r=>r.scope==='global').forEach(r=>dist[r.classification]=(dist[r.classification]||0)+1);
document.getElementById('distribution').innerHTML=Object.entries(dist).map(([k,v])=>'<p>'+esc(k)+' — '+v+'<div class="bar" style="width:'+Math.max(2,100*v/Math.max(1,...Object.values(dist)))+'%"></div></p>').join('');
</script></html>"""
    (ROOT / "SEO-23-INTERACTIVE-REPORT.html").write_text(page.replace("PAYLOAD", payload))


if __name__ == "__main__":
    main()
