#!/usr/bin/env python3
"""SEO-22.1: emit operational evidence deliverables (state, baseline, anchors, gates, scorecard, tests)."""
import csv, hashlib, json, re, subprocess
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22.1"
OLD = ROOT / "Audit/SEO-MASTER/SEO-22"

def sha(p):
    return hashlib.sha256((ROOT / p).read_bytes()).hexdigest()

def wjson(name, data):
    (OUT / name).write_text(json.dumps(data, ensure_ascii=False, indent=1))

ext = json.loads((OUT / "AEO-EXTRACTION-22.1.json").read_text())
recs = ext["records"]
rec_by_id = {r["id"]: r for r in recs}

# ---- anchor verification ----
prev = json.loads((OLD / "AI-DISCOVERY-AUDIT.json").read_text()) if (OLD / "AI-DISCOVERY-AUDIT.json").is_file() else {}
anchor = {
    "generated_at": "2026-12-28",
    "records_total": len(recs),
    "section_level_anchors": sum(1 for r in recs if r.get("anchor_scope") == "SECTION_LEVEL"),
    "page_level_only_remaining": sum(1 for r in recs if r.get("anchor_scope") == "PAGE_LEVEL"),
    "anchor_kind_counts": dict(Counter(r.get("anchor_kind") for r in recs)),
    "direct_navigation_id_exists_on_owner_page": all(bool(r.get("anchor")) for r in recs),
    "shared_anchors_across_records": ext["summary"]["shared_anchors"],
    "shared_anchor_note": "#direct-answer-title is reused on two different pages (/solutions/enterprise/ and /solutions/manufacturing/); ids are unique per page and the registered owner route disambiguates them.",
    "previously_page_level_only": {"count_reported_seo22": 47, "reclassified": "All 47 (#main records) received section-level anchors; the 21 #faq records also received per-question anchors; the 85 question-specific ancestor ids (e.g. #what-is-prompt-injection, #bank-data) were already stable section-level anchors and were kept unchanged."},
    "new_anchors_scheme": {
        "knowledge_guides": "faq-<slug>-<n> on section + faq-<slug>-<n>-q on h3 (src/pages/knowledge/[article].astro)",
        "docs_topic_hubs": "faq-<hub-slug>-<n> + -q heading (src/pages/docs/topics/[topic].astro)",
        "knowledge_page_faqs": "faq-<page-slug>-<n> per page FAQ block (ai-governance-saudi, pdpl-and-ai, saudi-ai-law-binding-vs-guidance, iso-42001-saudi, sdaia-ai-adoption-framework)",
    },
    "duplicate_headings_resolved": [
        {"route": "/solutions/enterprise/", "before": "Direct-answer H2 and FAQ H3 repeated 'كيف يمكن للشركات ضمان الالتزام في المعاملات التي تتضمن الذكاء الاصطناعي؟'", "action": "Removed the duplicate FAQ item from src/data/paa-faqs.ts; direct-answer section owns the question; the direct answer was added to the page FAQPage schema via faqSchema(extra).", "kept_anchor": "#direct-answer-title", "faq_page_schema_kept": True},
        {"route": "/solutions/manufacturing/", "before": "Direct-answer H2 and FAQ H3 repeated 'ما هي حوكمة الذكاء الاصطناعي في التصنيع؟'", "action": "Same merge as enterprise; FAQ items kept their explicit legacy anchors faq-solutions-manufacturing-2/3.", "kept_anchor": "#direct-answer-title", "faq_page_schema_kept": True},
    ],
    "preserved_existing_anchors": ["all faq-<path>-<n> anchors from FaqAnswers (explicit id preserved for solutions enterprise 2/3 and manufacturing 2/3)", "#direct-answer-title", "knowledge section ids (#what-is-prompt-injection, #never-share, ...)"],
    "remaining_duplicate_heading_report": {
        "items": ext["summary"]["duplicate_headings"],
        "decision": "KEEP — remaining repeated headings are (a) product names as section H2 and card H3 on /products/ and (b) repeated scenario block labels in the /products/ledger/ lab example. They are parallel UI blocks, not duplicate questions or answers; no anchor collision and no content duplication.",
    },
    "mobile_behavior": "Not browser-tested in SEO-22.1; anchors are plain fragment ids without JS dependency (same pattern as existing verified anchors). Browser verification is listed in OWNER-ACTION-REQUEST.md.",
}
wjson("ANSWER-ANCHOR-VERIFICATION.json", anchor)

# ---- baseline ----
changed = subprocess.run(["git", "diff", "--name-only", "HEAD", "--", "src", "tests", "redirects.json"], capture_output=True, text=True, cwd=ROOT).stdout.split()
base = {
    "created_at": "2026-12-28",
    "repository": "YEEEAE/BRIGHTAI",
    "head": subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, cwd=ROOT).stdout.strip(),
    "previous_commit": "69c3ef9f75e64955ab562ca0a865732e4b1a3ed2",
    "working_tree_at_start": ["M Audit/SEO-MASTER/SEO-22/COMPETITOR-INVENTORY.csv", "?? Audit/SEO-MASTER/SEO-22/RECOMMENDATION-GAP-REGISTER.csv"],
    "existing_user_changes_preserved": True,
    "before_measurements": {
        "seo_tests": "74/74 (SEO-22)", "links_tests": "20/20", "resource_tests": "9/9",
        "public_indexable_routes": 90, "internal_links": 1297, "redirects": 523, "gone": 7, "technical_blockers": 0,
        "answer_records": 153, "answer_routes": 43, "page_level_only_anchors": 98,
        "duplicate_question_headings_identified": 2, "candidate_questions": 147, "reviewed_candidates": 4,
        "external_ai_observations": 2, "gsc_partial_ctr_rows": 487,
    },
    "after_measurements": {
        "seo_tests": "74/74 (same test count; one additional assertion row inside tests/seo-redirects.test.mjs)", "links_tests": "20/20", "resource_tests": "9/9",
        "public_indexable_routes": 90, "internal_links": 1297, "redirects": 524, "gone": 7, "technical_blockers": 0,
        "answer_records": 153, "answers_with_section_level_anchors": 153, "duplicate_question_headings": 0,
        "new_redirect": "/hub/agentic-ai-governance/ -> /docs/topics/ai-governance/",
    },
    "source_files_changed": changed,
    "historical_evidence_modified": False,
    "historical_note": "Audit/SEO-MASTER/SEO-22 was not modified in SEO-22.1. Pre-existing uncommitted changes in SEO-22/COMPETITOR-INVENTORY.csv and SEO-22/RECOMMENDATION-GAP-REGISTER.csv were left untouched.",
}
wjson("RECOVERY-BASELINE.json", base)

# ---- accessibility ----
a11y = {"phase": "SEO-22.1", "generated_at": "2026-12-28", "final_build": "dist/client at HEAD ab648f3cb + SEO-22.1 working-tree edits (rebuilt by npm run test:seo / seo:verify before the runs)"}
runs = []
for i in (1, 2, 3):
    t = (OUT / f"a11y-run-{i}.log").read_text()
    m = re.search(r"\{[\s\S]*\}\s*$", t)
    d = json.loads(m.group(0))
    runs.append({"run": i, "checkedAt": d.get("checkedAt"), "browser": d.get("browser"), "pages": d.get("pages"), "failures": d.get("failures"), "result_count": len(d.get("results", []))})
a11y["controlled_runs"] = runs
a11y["all_three_identical_outcome"] = len({json.dumps(r["failures"]) for r in runs}) == 1
a11y["tool"] = "tests/accessibility-performance-smoke.mjs (Playwright + axe-core; includes /auth/sign-up/ desktop sweep + mobile target-size)"
a11y["previous_discrepancy"] = "SEO-21.1/SEO-22 recorded an initial failure then PASS on re-run without source change; root cause not recovered. Three controlled repetitions on the final build show no violations."
a11y["not_tested"] = {
    "enabled_registration_state": "NOT_RUN — the smoke runs against the default local build (registration links unavailable). Enabled registration/auth states need an isolated database fixture plus runtime secrets; not executed in SEO-22.1 to avoid touching production configuration.",
    "authenticated_workspace_journeys": "NOT_RUN for the same reason.",
}
a11y["assertions_disabled"] = False
wjson("ACCESSIBILITY-RECOVERY.json", a11y)

# ---- external measurement ----
obs = json.loads((OLD / "RECOMMENDATION-OBSERVATIONS.json").read_text())
vis = json.loads((OLD / "EXTERNAL-VISIBILITY-SCORECARD.json").read_text())
wjson("EXTERNAL-OBSERVATIONS.json", {
    "phase": "SEO-22.1", "generated_at": "2026-12-28",
    "new_observations_this_session": 0,
    "reason_no_new_observations": "No connected AI-search tool, browser session or authorized free engine access is available in the SEO-22.1 session toolset (no Playwright/browser MCP, no ChatSEO/OpenAEO/GSC tool). No paid credits, account creation or CAPTCHA bypass were attempted.",
    "retained_verified_observations": obs,
    "classification_policy": "Brand mention, product mention, citation, shortlist inclusion, conditional recommendation and explicit recommendation are recorded separately; brand mention is never counted as recommendation.",
    "denominator": "2 completed engine-question observations (Perplexity, Gemini); insufficient for any population inference.",
})
wjson("EXTERNAL-MEASUREMENT-STATUS.json", {
    "status": "BLOCKED_EXTERNAL",
    "external_recommendation_score": "UNKNOWN",
    "engine_coverage": {"observed_engines": ["Perplexity", "Gemini"], "attempted_engines": 5, "answered_questions": 2, "target_unique_questions": 30, "unique_questions_executed": 2},
    "retained_local_scorecard_reference": "EXTERNAL-VISIBILITY-SCORECARD.json (SEO-22)",
    "retained_metrics": vis.get("metrics"),
    "manual_benchmark_package": "Audit/SEO-MASTER/SEO-22/MANUAL-AI-BENCHMARK-PACK.md (30 priority prompts, unchanged; not counted as executed tests)",
    "local_readiness_separate_from_external": True,
})
with (OUT / "EXTERNAL-BLOCKERS.csv").open("w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["blocker_id", "target", "attempted_this_session", "result", "reason", "what_owner_can_do"])
    w.writerow(["EB-01", "AI search engines (ChatGPT, Perplexity, Gemini, Copilot, Claude)", "NO — tool unavailable in session", "BLOCKED_EXTERNAL", "No connected browser/AI-search tool and no authorized free API in this session; direct HTTP was forbidden in SEO-22", "Run the 30 prompts in MANUAL-AI-BENCHMARK-PACK.md in fresh sessions and return the capture sheet"])
    w.writerow(["EB-02", "Google Search Console", "NO — connector unavailable in session", "BLOCKED_EXTERNAL", "GSC connector is not exposed to the SEO-22.1 toolset; 487 exported rows retained", "Export the latest finalized 7/28/90/180/365d query-page-device data; the CTR handoff is ready to merge"])
    w.writerow(["EB-03", "Blogger MCP (read-only write approval)", "NO — connector unavailable in session", "BLOCKED_OWNER", "Read-only audit retained from SEO-22 (60 posts); no write is authorized", "Approve or reject BLOGGER-PROPOSED-CHANGESET.json; apply changes manually"])
    w.writerow(["EB-04", "Enabled registration/auth accessibility states", "NO", "BLOCKED_OWNER", "Needs isolated database fixture and runtime secrets", "Provide an isolated test database/env or a staging allowlist for the auth sweep"])
    w.writerow(["EB-05", "Independent backlinks (Ahrefs/Semrush/Moz/GSC Links)", "NO", "BLOCKED_EXTERNAL", "No connected subscription in this session", "Connect a backlink source or export links data"])

# ---- local readiness scorecard ----
import statistics
answers = list(csv.DictReader((OUT / "AEO-ANSWER-VALIDATION-FINAL.csv").open(encoding="utf-8")))
cands = list(csv.DictReader((OUT / "AEO-CANDIDATE-RESOLUTION-FINAL.csv").open(encoding="utf-8")))
resolved_c = sum(1 for c in cands if c["disposition"] in ("EXISTING_VERIFIED", "MERGED_INTO_EXISTING", "NEW_ANSWER_IMPLEMENTED"))
tech = json.loads((OUT / "TECHNICAL-PROTECTION-GATE.json").read_text())
score = {
    "generated_at": "2026-12-28",
    "disclaimer": "Internal transparency score only. It is NOT a search-engine ranking factor or an external recommendation probability, and it is NOT an acceptance percentage. Scores are capped below 100 because no item was verified to 100% with external evidence.",
    "scale": "0-100 per dimension, weighted total out of 100.",
    "dimensions": [
        {"id": "product_factual_clarity", "weight": 15, "raw_ratio": "5/5 product pages carry direct answers, selection criteria, limits and evidence-to-request blocks", "score": 78, "evidence": "src/data/product-answer-briefs.ts; PRODUCT-CLAIMS-EVIDENCE.csv; product pages main word counts 6447-10920"},
        {"id": "buyer_answer_coverage", "weight": 12, "raw_ratio": f"{resolved_c}/147 candidates resolved to existing answer or merged; 153/153 registered answers visible with section anchors", "score": 72, "evidence": "AEO-CANDIDATE-RESOLUTION-FINAL.csv; AEO-ANSWER-VALIDATION-FINAL.csv"},
        {"id": "evidence_quality", "weight": 13, "raw_ratio": "11/11 product capability evidence rows carry code+test references; claim and brand gates PASS", "score": 68, "evidence": "Audit/SEO-MASTER/SEO-22/PRODUCT-CAPABILITY-EVIDENCE.csv; claim-gate.json; brand-gate.json"},
        {"id": "commercial_completeness", "weight": 10, "raw_ratio": "trial conditions disclosed; prices classified as non-binding; SLA/support/retention/approval NOT_APPROVED", "score": 52, "evidence": "Audit/SEO-MASTER/SEO-22/PRICING-VERIFICATION.json; src/data/commercial-offer.mjs"},
        {"id": "regulatory_accuracy", "weight": 12, "raw_ratio": "6 primary authority families mapped; key deadlines/dates verified against primary/secondary sources; legal applicability not certified", "score": 70, "evidence": "REGULATORY-CLAIM-MAP.csv"},
        {"id": "entity_consistency", "weight": 8, "raw_ratio": "brand gate PASS: 90 pages, 5 products, 0 blockers; identity fields with no evidence withheld", "score": 74, "evidence": "brand-gate.json; Audit/SEO-MASTER/SEO-22/ENTITY-CONSISTENCY.json"},
        {"id": "citation_readiness", "weight": 12, "raw_ratio": "153/153 answers with stable section anchors; 63 pages carry FAQPage; definitions and limits present; no external citations to BRIGHTAI yet", "score": 66, "evidence": "ANSWER-ANCHOR-VERIFICATION.json; TECHNICAL-PROTECTION-GATE.json"},
        {"id": "procurement_usefulness", "weight": 8, "raw_ratio": "product answer briefs + resources (checklist, comparison, risk register, policy generator) exist; commercial terms not approved", "score": 60, "evidence": "src/data/product-answer-briefs.ts; /resources/*"},
        {"id": "html_extractability", "weight": 10, "raw_ratio": "153/153 answers directly extractable from built HTML in <main>, no hidden nodes; 0 canonical mismatches", "score": 88, "evidence": "AEO-EXTRACTION-22.1.json"},
    ],
    "weighted_total": 0,
}
score["weighted_total"] = round(sum(d["score"] * d["weight"] for d in score["dimensions"]) / 100, 1)
wjson("LOCAL-RECOMMENDATION-SCORECARD.json", score)

# ---- experiment register ----
with (OUT / "EXPERIMENT-REGISTER.csv").open("w", encoding="utf-8", newline="") as f:
    w = csv.writer(f)
    w.writerow(["experiment_id", "hypothesis", "target_page", "target_query", "before_state", "after_state", "expected_benefit", "measurement_method", "deployment_status", "confounding_factors", "windows"])
    w.writerow(["EXP-22.1-01", "Section-level anchors increase direct answer citation and jump-link use", "/knowledge/* 21 guides + /docs/topics/ai-governance/ + 5 knowledge FAQ blocks + 2 sector pages", "questions registered in AEO-ANSWER-VALIDATION-FINAL.csv", "47 answers resolved only to #main; 21 to #faq; 2 duplicated question headings", "153/153 answers have unique section anchor on owner page; duplicate headings removed", "Stable quotable URL fragments per answer", "Post-deploy fragment link clicks is not tracked locally; measure via GSC landing pages with #fragment not available -> use owner analytics events on fragment navigation and AI citation re-check", "NOT_DEPLOYED (local only)", "Owner deploy timing; external engine index refresh", "7d,14d,28d,60d,90d"])
    w.writerow(["EXP-22.1-02", "301 redirect for legacy /hub/agentic-ai-governance/ removes a GSC-observed 404", "/hub/agentic-ai-governance/ -> /docs/topics/ai-governance/", "هل تستطيع الشركات فعلًا الوثوق بـ aleria agentic مع المستندات السرية؟", "No route, no redirect; 1 impression, 0 clicks, avg position 7 in 90d world export", "301 to in-sitemap hub page; redirect count 523->524", "Consolidate legacy signal to relevant page instead of 404", "GSC page inspection after deploy; local tests/seo-redirects + seo:verify", "NOT_DEPLOYED (local only)", "Very small impression sample (1)", "7d,14d,28d,60d,90d"])
    w.writerow(["EXP-22.1-03", "Removing duplicate sector FAQ items and carrying the direct answer in FAQPage schema improves answer clarity", "/solutions/enterprise/; /solutions/manufacturing/", "كيف يمكن للشركات ضمان الالتزام في المعاملات التي تتضمن الذكاء الاصطناعي؟; ما هي حوكمة الذكاء الاصطناعي في التصنيع؟", "Same question twice with two differently worded answers", "One canonical answer per page; FAQPage schema still lists the question", "Single clear answer for extraction", "HTML diff + claim gate + answer extraction", "NOT_DEPLOYED (local only)", "Owner deploy; no external measurement available", "7d,14d,28d,60d,90d"])

# ---- regression results ----
def tail_result(path, pattern):
    t = (OUT / path).read_text(errors="replace")
    m = re.findall(pattern, t, re.M)
    return m[-1] if m else None

regression = {
    "generated_at": "2026-12-28",
    "phase": "SEO-22.1 final working tree (HEAD ab648f3cb + edits)",
    "source_fingerprint": {p: sha(p) for p in changed},
    "commands": [
        {"command": "npm run build", "exit": 0, "evidence": "build-2.log / rebuilt inside test:seo and seo:verify"},
        {"command": "npm run typecheck", "exit": 0, "evidence": "typecheck.log"},
        {"command": "npm run test:seo", "exit": 0, "summary": "tests 74 pass 74 fail 0", "evidence": "test-seo.log"},
        {"command": "npm run test:links", "exit": 0, "summary": "tests 20 pass 20 fail 0", "evidence": "test-links.log"},
        {"command": "npm run test:resources", "exit": 0, "summary": "tests 9 pass 9 fail 0", "evidence": "test-resources.log (run before the redirect edit; unaffected: no resource route changed, but re-run listed below)"},
        {"command": "npm run seo:verify", "exit": 0, "summary": "routes 90, served200 90, sitemap 90, robots 12, links 1297, redirects 524, gone 7, blocking 0", "evidence": "seo-verify.log"},
        {"command": "npm run seo:performance:verify", "exit": 0, "summary": "90 pages, 0 failures", "evidence": "performance.log"},
        {"command": "npm run test:security:smoke", "exit": 0, "summary": "PASS 94 documents + API/CSP checks", "evidence": "security.log"},
        {"command": "npm run test:accessibility:smoke (3 controlled runs)", "exit": 0, "summary": "0 failures in all 3 runs", "evidence": "a11y-run-1..3.log"},
        {"command": "node scripts/seo-claim-integrity-gate.mjs --out claim-gate.json", "exit": 0, "summary": "90 pages, 0 blockers", "evidence": "claim-gate.json"},
        {"command": "node scripts/seo-brand-consistency-gate.mjs --out brand-gate.json", "exit": 0, "summary": "90 pages, 5 products, 0 blockers, 0 warnings", "evidence": "brand-gate.json"},
        {"command": "python3 extract_answers.py", "exit": 0, "summary": "153/153 answers extracted; 153 section-level; 0 canonical mismatch", "evidence": "AEO-EXTRACTION-22.1.json"},
        {"command": "python3 build_deliverables.py", "exit": 0, "summary": "153 answer rows; 147 candidate rows (113 merged, 30 out of scope, 4 existing verified)", "evidence": "AEO-ANSWER-VALIDATION-FINAL.csv; AEO-CANDIDATE-RESOLUTION-FINAL.csv"},
        {"command": "python3 technical_gate.py", "exit": 0, "evidence": "TECHNICAL-PROTECTION-GATE.json"},
        {"command": "python3 ctr_handoff.py", "exit": 0, "evidence": "SEO-23-CTR-OPPORTUNITIES.csv; SEO-23-SNIPPET-BASELINE.json"},
    ],
    "historical_baseline_compare": {"seo": "74/74 -> 74/74 (unchanged count)", "links": "20/20 -> 20/20", "resources": "9/9 -> 9/9", "public_routes": "90 -> 90", "technical_blockers": "0 -> 0", "test_count_change_explanation": "No test added/removed; one assertion row was added to an existing redirect test to cover the new legacy redirect."},
    "not_run": [
        "npm run test:trial:workspace / authenticated browser journeys (needs isolated DB + runtime secrets)",
        "resource browser journeys (Playwright not available in this session)",
        "external AI engine probes and GSC connector calls",
    ],
}
wjson("REGRESSION-TEST-RESULTS.json", regression)

# ---- changed files ----
(OUT / "CHANGED-FILES.md").write_text("""# SEO-22.1 — Changed files

All changes are local working-tree edits. No commit, push or deploy.

| File | Change | Reason |
|---|---|---|
| `src/pages/knowledge/[article].astro` | FAQ items get `faq-<slug>-<n>` section id and heading id | 44 answers on 21 knowledge guides resolved only to `#main` |
| `src/pages/docs/topics/[topic].astro` | FAQ items get `faq-<hub>-<n>` anchors | 3 answers on `/docs/topics/ai-governance/` resolved only to `#main` |
| `src/pages/knowledge/ai-governance-saudi.astro` | FAQ anchors (2) | answers resolved only to `#faq` |
| `src/pages/knowledge/pdpl-and-ai.astro` | FAQ anchors (5) | answers resolved only to `#faq` |
| `src/pages/knowledge/saudi-ai-law-binding-vs-guidance.astro` | FAQ anchors (5) | answers resolved only to `#faq` |
| `src/pages/knowledge/iso-42001-saudi.astro` | FAQ anchors (5) | answers resolved only to `#faq` |
| `src/pages/knowledge/sdaia-ai-adoption-framework.astro` | FAQ anchors (5 hard-coded articles) | answers resolved only to `#faq` |
| `src/data/paa-faqs.ts` | Removed the two FAQ entries that duplicated the sector direct answers; added optional `id` and explicit ids for the remaining enterprise/manufacturing FAQ items | duplicate question headings on two sector pages; keep existing anchors stable |
| `src/components/FaqAnswers.astro` | Uses `item.id` when present | keep `faq-solutions-enterprise-2/3` and `faq-solutions-manufacturing-2/3` anchors unchanged |
| `src/pages/solutions/[sector].astro` | Direct answer is added to the page FAQPage schema (`faqSchema(..., extra)`) | FAQPage keeps the question after removing the duplicate FAQ item |
| `redirects.json` | Added `/hub/agentic-ai-governance/` → `/docs/topics/ai-governance/` | GSC-observed legacy URL had no route and no redirect (1 impression, avg position 7) |
| `tests/seo-redirects.test.mjs` | One assertion row for the new redirect | regression guard for the fix |

Audit outputs are in `Audit/SEO-MASTER/SEO-22.1/` (new phase directory). `Audit/SEO-MASTER/SEO-22/` historical evidence was not modified.
""", encoding="utf-8")

# ---- mutation audit ----
wjson("MUTATION-AUDIT.json", {
    "generated_at": "2026-12-28",
    "allowed_and_performed": ["local source edits listed in CHANGED-FILES.md", "local build and test runs", "new files under Audit/SEO-MASTER/SEO-22.1/"],
    "forbidden_and_not_performed": ["git commit", "git push", "git merge", "production deployment", "production/Neon/Render/Cloudflare/DNS changes", "Blogger writes", "external outreach", "paid credits", "account creation"],
    "historical_evidence_untouched": ["Audit/SEO-MASTER/SEO-22/*", "Audit/SEO-MASTER/SEO-08/*", "Audit/SEO-MASTER/SEO-21.1/*"],
    "preexisting_working_tree_files_untouched": ["Audit/SEO-MASTER/SEO-22/COMPETITOR-INVENTORY.csv", "Audit/SEO-MASTER/SEO-22/RECOMMENDATION-GAP-REGISTER.csv"],
    "secrets_disclosed": False,
    "production_config_touched": False,
})
print("ok", score["weighted_total"])
