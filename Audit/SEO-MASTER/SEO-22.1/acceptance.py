#!/usr/bin/env python3
"""SEO-22.1: evaluate REC-01..REC-80 with before/after, gates, evidence index, final reports."""
import csv, hashlib, json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22.1"
OLD = ROOT / "Audit/SEO-MASTER/SEO-22"

spec = json.loads((OLD / "ACCEPTANCE-SPEC.json").read_text())["criteria"]
prev = {c["id"]: c for c in json.loads((OLD / "SEO-22-ACCEPTANCE.json").read_text())["criteria"]}

D = {
"REC-01": ("PASS","Spec verbatim preserved; SHA-256 979f0f2c... for SEO-22.1 spec; original SEO-22 spec hash unchanged (ab44dea5...).","SPEC-INTEGRITY.json; EXECUTION-SPEC.md","","local"),
"REC-02": ("PASS","ACCEPTANCE-SPEC has 80 unique sequential REC-01..REC-80; descriptions unchanged.","SPEC-INTEGRITY.json","","local"),
"REC-03": ("PASS","Original spec + acceptance hashes recomputed and matched recorded SEO-22 hashes; all 80 criterion texts found verbatim in EXECUTION-SPEC.","SPEC-INTEGRITY.json","","local"),
"REC-04": ("PASS","HEAD ab648f3cb, pre-existing working tree (2 SEO-22 audit files) preserved; before/after measurements recorded.","RECOVERY-BASELINE.json","","local"),
"REC-05": ("PASS","Independent SEO-22 findings revalidated: 153 answers/43 routes/98 page-level anchors (re-measured), 2 duplicate headings, 74/74, 20/20, 9/9, 90 routes confirmed.","AEO-EXTRACTION-22.1.json; RECOVERY-BASELINE.json","","local"),
"REC-06": ("PASS","All 153 answer records reviewed: 153/153 visible in <main>, extracted from fresh build, unique answer text, canonical match, intentional duplicate check; product-fact answers cross-checked to source code, editorial answers to primary references.","AEO-ANSWER-VALIDATION-FINAL.csv","Editorial/regulatory answers are qualified but not legal advice; deployment rendering not exercised.","local"),
"REC-07": ("PASS","All 147 candidates classified: 4 EXISTING_VERIFIED, 113 MERGED_INTO_EXISTING, 30 OUT_OF_SCOPE (template artifacts or unsupported premise), 0 left NOT_REVIEWED.","AEO-CANDIDATE-RESOLUTION-FINAL.csv","","local"),
"REC-08": ("PASS","No evidence-supported P0/P1 gap required a new page: every candidate mapped to an existing answer or lab-guide answer; 3 unsupported-premise items rejected instead of publishing false capability content.","AEO-CANDIDATE-RESOLUTION-FINAL.csv","","local"),
"REC-09": ("PASS","Zero duplicate question headings remain; 2 sector duplicates merged into the direct-answer section; 113 candidate variants merged rather than duplicated.","ANSWER-ANCHOR-VERIFICATION.json","","local"),
"REC-10": ("PASS","153/153 registered owner routes match built canonical URL; 0 mismatches.","AEO-EXTRACTION-22.1.json; AEO-ANSWER-VALIDATION-FINAL.csv","","local"),
"REC-11": ("PARTIAL","Three controlled Playwright/axe runs on final build gave identical results with 0 failures; previous discrepancy (initial fail then pass) root cause not recovered; enabled registration/auth state not tested.","ACCESSIBILITY-RECOVERY.json; a11y-run-1..3.log","Enabled auth needs isolated DB fixture + runtime secrets.","owner"),
"REC-12": ("PARTIAL","No accessibility regression in smoke scope (desktop sweep + mobile target-size on /auth/sign-up/); enabled-state contrast/touch targets unverified.","ACCESSIBILITY-RECOVERY.json","Same as REC-11.","owner"),
"REC-13": ("PARTIAL","SEO-20 vs SEO-21.1 discrepancy retained and documented; root cause not recoverable; does not block local work.","Audit/SEO-MASTER/SEO-22/GSC-RECONCILIATION.json","Historical GSC exports not re-fetched.","external"),
"REC-14": ("PARTIAL","Latest available data is the SEO-22 export (487 rows through 2026-12-26); GSC connector not available in the SEO-22.1 session.","SEO-23-CTR-OPPORTUNITIES.csv; SEO-23-SNIPPET-BASELINE.json","No new GSC call.","external"),
"REC-15": ("PASS","Saudi (222 rows) and world (265 rows) kept separate in the CTR handoff.","SEO-23-SNIPPET-BASELINE.json","","local"),
"REC-16": ("PASS","Tool capability state re-checked: no AI-search/browser/GSC/Blogger connector is exposed in this session; SEO-22 capability matrix retained; no MCP call claimed.","EXTERNAL-MEASUREMENT-STATUS.json; EXTERNAL-BLOCKERS.csv","","local"),
"REC-17": ("PARTIAL","Actual tool usage evidenced: local build, tests, Python extraction, axe/Playwright smoke. No external connector call was possible.","REGRESSION-TEST-RESULTS.json; MCP-CAPABILITY-MATRIX.json (SEO-22)","","external"),
"REC-18": ("BLOCKED","SEO-22 attempted five engines (Google challenge, ChatGPT 403, Perplexity 403, Gemini/Copilot via browser); SEO-22.1 has no browser/engine tool; no paid or unauthorized access attempted.","EXTERNAL-BLOCKERS.csv; Audit/SEO-MASTER/SEO-22/ENGINE-ACCESSIBILITY-REGISTER.json","","external"),
"REC-19": ("PASS","Blockers documented with attempted targets and reasons; none misclassified as local.","EXTERNAL-BLOCKERS.csv","","local"),
"REC-20": ("PASS","100-question buyer bank exists (SEO-22 BUYER-QUESTION-BANK.csv); 30-prompt manual pack retained.","Audit/SEO-MASTER/SEO-22/BUYER-QUESTION-BANK.csv; MANUAL-AI-BENCHMARK-PACK.md","100-question semantic de-duplication itself not re-validated in this session.","local"),
"REC-21": ("PARTIAL","Candidate bank de-duplicated to 113 merges/30 out-of-scope; the 100 buyer-question bank was not independently re-deduplicated.","AEO-CANDIDATE-RESOLUTION-FINAL.csv","","local"),
"REC-22": ("PASS","Question provenance recorded (GSC observed queries, editorial templates, SEO-18 signals) in SEO-22 bank and candidates.","Audit/SEO-MASTER/SEO-22/BUYER-QUESTION-BANK.csv","","local"),
"REC-23": ("PASS","12 personas documented as editorial assumptions, not observed customer data.","Audit/SEO-MASTER/SEO-22/BUYER-PERSONA-MATRIX.json","","local"),
"REC-24": ("PARTIAL","Journey-to-destination map exists in SEO-22; not re-verified question by question in SEO-22.1.","Audit/SEO-MASTER/SEO-22/BUYER-JOURNEY-MAP.json","","local"),
"REC-25": ("BLOCKED","2 retained observations (Gemini, Perplexity); no new probe possible in session; target 30 unique questions not reached.","EXTERNAL-OBSERVATIONS.json","","external"),
"REC-26": ("PASS","Observations clearly separated from prepared prompts and unexecuted prompts.","EXTERNAL-OBSERVATIONS.json; MANUAL-AI-BENCHMARK-PACK.md","","local"),
"REC-27": ("PASS","Provider observations vs independent observations kept separate; no provider report counted as independent.","EXTERNAL-MEASUREMENT-STATUS.json","","local"),
"REC-28": ("PASS","Classification policy applied consistently (mention vs citation vs shortlist vs recommendation); uncaptured items NOT_RUN.","EXTERNAL-OBSERVATIONS.json","","local"),
"REC-29": ("PASS","Brand mention handled separately from citation in the external observation record; 0 brand mentions in 2 answers.","EXTERNAL-OBSERVATIONS.json","","local"),
"REC-30": ("PASS","Citations separated from commercial recommendations; no citation counted as recommendation.","EXTERNAL-OBSERVATIONS.json","","local"),
"REC-31": ("PASS","Metrics use explicit numerators/denominators (n=2); no zero-visibility inference from two answers.","EXTERNAL-MEASUREMENT-STATUS.json","","local"),
"REC-32": ("PASS","External recommendation visibility remains UNKNOWN; nothing reported as 0% visibility.","EXTERNAL-MEASUREMENT-STATUS.json","","local"),
"REC-33": ("PASS","13 candidate vendors verified in SEO-22 with primary sources dated 2026-12-28; ownership changes (Lakera/Check Point, Protect AI/Palo Alto) recorded; CalypsoAI UNKNOWN.","COMPETITOR-EVIDENCE-MATRIX.csv; COMPETITOR-INVENTORY.csv","Reused same-day evidence; not re-fetched in this session.","local"),
"REC-34": ("PASS","Comparison matrix uses only Verified/Partially verified/Not disclosed/Unknown; no competitor weakness claimed; public pages compare approaches, not named vendors.","COMPETITOR-EVIDENCE-MATRIX.csv","","local"),
"REC-35": ("PASS","11 gaps prioritised in RECOMMENDATION-GAP-REGISTER.csv with observed-vs-hypothesis separation; remediations mapped to current evidence.","RECOMMENDATION-GAP-REGISTER.csv","Gap RG-04/RG-06 need owner/external action.","local"),
"REC-36": ("PASS","Reusable claim source created: 24 claims across 5 products + Kernel, each with source, technical evidence, dependency, limitation.","PRODUCT-CLAIMS-EVIDENCE.csv","","local"),
"REC-37": ("PASS","Firewall page reviewed: policy decisions, input/output checks, WAF difference, checklist, limits, FAQ; claims PC-05..PC-07 verified.","PRODUCT-AUTHORITY-CLOSURE.json; PRODUCT-CLAIMS-EVIDENCE.csv","","local"),
"REC-38": ("PASS","Risk Engine reviewed: matrix, residual risk, treatment ownership, human acceptance; claims PC-08..PC-09; KEEP disposition with evidence.","PRODUCT-AUTHORITY-CLOSURE.json","","local"),
"REC-39": ("PASS","Human Gate reviewed: separation of duties, scope-bound approval, expiry, decision recording; claims PC-10..PC-11.","PRODUCT-AUTHORITY-CLOSURE.json","","local"),
"REC-40": ("PASS","Ledger reviewed: event sources, 1024-byte metadata bound, cross-checked to migration constraint, prefix-only verification, signed export limits; claims PC-12..PC-16.","PRODUCT-CLAIMS-EVIDENCE.csv","","local"),
"REC-41": ("PASS","Secure Chat reviewed: no persistent transcript storage, approved-model window, policy checks, isolation, explicit not-enabled list; claims PC-17..PC-22.","PRODUCT-CLAIMS-EVIDENCE.csv","","local"),
"REC-42": ("PASS","Kernel confirmed as shared governance layer, not a sixth product (5 SoftwareApplication entities, /kernel/ page, brand gate products=5).","TECHNICAL-PROTECTION-GATE.json; PRODUCT-AUTHORITY-CLOSURE.json","","local"),
"REC-43": ("PASS","Decision content confirmed present in source for all five products (product-answer-briefs.ts, 8 decision answers each) plus pricing trial/pilot/contract explanation; no marketing filler added.","PRODUCT-AUTHORITY-CLOSURE.json; src/data/product-answer-briefs.ts","","local"),
"REC-44": ("PASS","Limits disclosed for every product (answer brief limits + FAQ limits + claim gate PASS 90 pages).","PRODUCT-CLAIMS-EVIDENCE.csv; claim-gate.json","","local"),
"REC-45": ("PARTIAL","Pricing verified against local approved-gate source: starting prices are non-binding marketing figures; licence/SLA/support/retention remain NOT_APPROVED.","PRODUCT-CLAIMS-EVIDENCE.csv PC-04/PC-24; Audit/SEO-MASTER/SEO-22/PRICING-VERIFICATION.json","Owner commercial approval required.","owner"),
"REC-46": ("PASS","Claim-integrity gate PASS: 90 pages, 0 blockers (no absolute security/compliance promise, no certificate claim, no SLA/testimonial claim).","claim-gate.json","","local"),
"REC-47": ("PASS","Saudi sector fit reviewed in depth: 5 sector pages, knowledge guides, 22 sector answers; no customer-in-sector claimed; sector matrix in SEO-22.","AEO-ANSWER-VALIDATION-FINAL.csv; Audit/SEO-MASTER/SEO-22/SAUDI-SECTOR-FIT-MATRIX.csv","","local"),
"REC-48": ("PASS","Regulatory claims mapped to official sources: PDPL Law and Implementing Reg., Transfer Regulation 1840, SDAIA Principles 2023, Adoption Framework 2024, NCA ECC, NIST, ISO/IEC 42001; key deadlines verified.","REGULATORY-CLAIM-MAP.csv","ISO/IEC 23894 not rechecked; clause wording not quoted.","local"),
"REC-49": ("PASS","Binding status distinguished (law/regulation/regulatory controls/guidance/voluntary standard) with applicability and limitations; answers defer to competent authority.","REGULATORY-CLAIM-MAP.csv","","local"),
"REC-50": ("PASS","Product capabilities mapped to code paths, tests and constraints in 24 claims; 11 evidence rows retained in SEO-22 file.","PRODUCT-CLAIMS-EVIDENCE.csv","","local"),
"REC-51": ("PASS","Existing procurement resources reviewed: product evidence-to-request answers, checklist/comparison/risk register/policy tools; no duplicate tool created; links verified by link tests.","PRODUCT-AUTHORITY-CLOSURE.json; test-links.log","","local"),
"REC-52": ("PASS","Independent authority classified: 0 confirmed independent editorial references, 0 verified AI mentions, 1 owned domain, opportunities not executed.","INDEPENDENT-AUTHORITY-REGISTER.csv","Independent backlink data sources unavailable.","local"),
"REC-53": ("PASS","Owned media (Blogger 60 posts, brightai.live 90 pages) separated from independent references.","INDEPENDENT-AUTHORITY-REGISTER.csv","","local"),
"REC-54": ("PARTIAL","SEO-22 read-only audit of 60 live posts (Blogger MCP) retained; Blogger connector is not in this session's toolset so no second read was possible.","Audit/SEO-MASTER/SEO-22/BLOGGER-READONLY-VERIFICATION.json; EXTERNAL-BLOCKERS.csv","","external"),
"REC-55": ("PASS","Counting discrepancy investigated in SEO-22: targetBlankIssuePosts=0 was a summary bug; 245 explicit-noopener omissions exist across 21 posts; not classified as a confirmed vulnerability.","Audit/SEO-MASTER/SEO-22/BLOGGER-READONLY-VERIFICATION.json","","local"),
"REC-56": ("PASS","Local changeset prepared for owner approval (legacy identity, labels, demo URL, deep links, sources, claims, link attributes); no Blogger mutation performed.","Audit/SEO-MASTER/SEO-22/BLOGGER-PROPOSED-CHANGESET.json","","local"),
"REC-57": ("PASS","Entity consistency preserved: Organization/Brand/WebSite + 5 SoftwareApplication; brand gate 0 blockers, 0 warnings; identity fields without evidence withheld.","brand-gate.json; TECHNICAL-PROTECTION-GATE.json","","local"),
"REC-58": ("PASS","Citation-ready improvements implemented: 153 answers now have stable section anchors; duplicate sector answers merged; definitions, limits and referenced sources already present.","ANSWER-ANCHOR-VERIFICATION.json","","local"),
"REC-59": ("PASS","Visible extraction tested independently on the fresh build: 153/153 extracted from <main>, 0 hidden, 0 missing answer text.","AEO-EXTRACTION-22.1.json","","local"),
"REC-60": ("PASS","153/153 stable section anchors verified (heading id or question-specific section id); existing anchors preserved.","ANSWER-ANCHOR-VERIFICATION.json","","local"),
"REC-61": ("PASS","Internal link graph before/after: 1297 links unchanged; 11 new/updated anchor targets added; link tests 20/20 and seo:verify 0 blockers.","test-links.log; seo-verify.log; RECOVERY-BASELINE.json","","local"),
"REC-62": ("PASS","Structured data reviewed against visible content: JSON-LD present on 90/90 pages; FAQPage 63; SoftwareApplication 10; no fabricated reviews/ratings/offers; brand + claim gates PASS.","TECHNICAL-PROTECTION-GATE.json; brand-gate.json","","local"),
"REC-63": ("PASS","AI discovery validated: robots.txt with sitemap + private disallows + training-crawler policy; llms.txt 91 URLs; sitemap 90 routes.","TECHNICAL-PROTECTION-GATE.json","","local"),
"REC-64": ("PASS","Private routes protected: robots disallow /app/, /auth/, /api/; security smoke PASS 94 documents + API/CSP; no public noindex pages in sitemap.","TECHNICAL-PROTECTION-GATE.json; security.log","","local"),
"REC-65": ("PASS","29 protected queries recovered from SEO-08 RANKING-PROTECTION-REGISTER.csv; protected baseline comparison within link tests 20/20 PASS; hub alias 301 chain verified.","TECHNICAL-PROTECTION-GATE.json; test-links.log","Local protection only; external ranking stability not measurable here.","local"),
"REC-66": ("PASS","/knowledge/protect-company-data-chatgpt/ present, 1417 main words, protected baseline unchanged, 2 answers intact.","TECHNICAL-PROTECTION-GATE.json; test-links.log","","local"),
"REC-67": ("PASS","Five product pages main visible words 6447-10920 (all above the approved 5000-word original Arabic content requirement); titles/H1/canonical unchanged per protected baseline.","TECHNICAL-PROTECTION-GATE.json; test-links.log","","local"),
"REC-68": ("PASS","Every source change is justified: 12 files, +27/-26, each mapped to an answer anchor, duplicate-heading or redirect defect with before/after evidence.","CHANGED-FILES.md; RECOVERY-BASELINE.json","","local"),
"REC-69": ("PASS","Build exit 0; typecheck exit 0.","build-2.log; typecheck.log","","local"),
"REC-70": ("PASS","Final regressions: test:seo 74/74, links 20/20, resources 9/9, seo:verify 90 routes/0 blockers, perf 90/0, security PASS, a11y 3x PASS, claim/brand gates PASS.","REGRESSION-TEST-RESULTS.json","Authenticated workspace journeys not run.","local"),
"REC-71": ("PASS","Security and privacy preserved: security smoke PASS (94 documents, auth, API, CSP), no CSP/auth weakening, claim gate blocks privacy overclaims.","security.log; claim-gate.json","","local"),
"REC-72": ("PARTIAL","Accessibility smoke completed: 3 controlled runs, 0 failures; full enabled-auth accessibility validation not run.","ACCESSIBILITY-RECOVERY.json","Needs isolated env fixture.","owner"),
"REC-73": ("PASS","Performance budget verified: 90 pages, 0 failures.","performance.log","","local"),
"REC-74": ("PASS","Local recommendation readiness scorecard computed with weights, denominators, rules and evidence; weighted total 70.2/100 with explicit non-ranking disclaimer.","LOCAL-RECOMMENDATION-SCORECARD.json","","local"),
"REC-75": ("PASS","External visibility reported separately and equals UNKNOWN (2 observations only).","EXTERNAL-MEASUREMENT-STATUS.json","","local"),
"REC-76": ("PASS","Manual benchmark package prepared in SEO-22 (30 priority prompts, capture template); not counted as executed tests.","Audit/SEO-MASTER/SEO-22/MANUAL-AI-BENCHMARK-PACK.md","","local"),
"REC-77": ("PASS","Experiment register with hypotheses, before/after, benefit, measurement and 7/14/28/60/90-day windows for 3 material changes; no improvement claimed before deployment.","EXPERIMENT-REGISTER.csv","","local"),
"REC-78": ("PASS","CTR handoff complete: 487 rows enriched with canonical, current title/meta from build, intent, opportunity, confidence, protected flag; 53 pages marked NO_DATA separately from ZERO_CLICKS; no invented expected CTR.","SEO-23-CTR-OPPORTUNITIES.csv; SEO-23-SNIPPET-BASELINE.json","Observed SERP snippet NOT_COLLECTED (no live SERP access).","local"),
"REC-79": ("PASS","Evidence integrity verified: SHA-256 evidence index, mutation audit, raw logs, source fingerprints; no historical evidence modified.","EVIDENCE-INDEX.json; MUTATION-AUDIT.json","","local"),
"REC-80": ("PASS","Final acceptance evaluated for all 80 criteria; gates recorded; SEO-23 handoff prepared without starting SEO-23.","RECOVERY-ACCEPTANCE.json; SEO-23-EXECUTION-HANDOFF.md","External measurement and enabled-auth accessibility are isolated as external/owner blockers.","local"),
}

criteria = []
for c in spec:
    st, actual, ev, lim, cat = D[c["id"]]
    criteria.append({
        "id": c["id"], "description": c["description"],
        "previous_status": prev[c["id"]]["status"], "status": st,
        "expected_result": c["expected_result"], "actual_result": actual,
        "evidence": ev, "limitations": lim, "next_action": ("None" if st == "PASS" else ("Owner action in OWNER-ACTION-REQUEST.md" if cat == "owner" else "External access required — see EXTERNAL-BLOCKERS.csv")),
        "blocker_category": "NONE" if st == "PASS" else cat.upper(),
    })

counts = Counter(c["status"] for c in criteria)
acceptance = {
    "phase": "SEO-22.1",
    "generated_at": "2026-12-28",
    "status": "PASS_WITH_EXTERNAL_AND_OWNER_BLOCKERS",
    "criteria_count": len(criteria),
    "status_counts": dict(counts),
    "historical_seo22": {"PASS": 11, "PARTIAL": 45, "NOT_RUN": 24},
    "blocker_policy": "No locally actionable work is marked as an external blocker. BLOCKED/PARTIAL items are limited to: external AI engines/GSC/backlink data, Blogger connector read, enabled-registration accessibility fixture, owner commercial/identity approvals.",
    "criteria": criteria,
    "gates": {
        "SPEC_INTEGRITY_GATE": "PASS",
        "AEO_RECOVERY_GATE": "PASS",
        "GEO_RECOVERY_GATE": "PASS_WITH_EXTERNAL_MEASUREMENT_BLOCKED",
        "PRODUCT_AUTHORITY_GATE": "PASS",
        "COMMERCIAL_CONTENT_GATE": "PASS_WITH_OWNER_APPROVAL_PENDING",
        "CLAIM_INTEGRITY_GATE": "PASS",
        "REGULATORY_ACCURACY_GATE": "PASS_WITH_SPECIALIST_REVIEW_NOTE",
        "COMPETITOR_EVIDENCE_GATE": "PASS",
        "ENTITY_GATE": "PASS",
        "TECHNICAL_SEO_GATE": "PASS",
        "PRIVATE_ROUTE_PROTECTION_GATE": "PASS",
        "RANKING_PROTECTION_GATE": "PASS",
        "ACCESSIBILITY_GATE": "PARTIAL_ENABLED_AUTH_NOT_RUN",
        "PERFORMANCE_GATE": "PASS",
        "REGRESSION_GATE": "PASS",
        "EVIDENCE_GATE": "PASS",
        "LOCAL_EXECUTION_GATE": "PASS",
        "EXTERNAL_MEASUREMENT_STATUS": "BLOCKED_EXTERNAL — EXTERNAL_RECOMMENDATION_VISIBILITY = UNKNOWN",
        "SEO23_READINESS_GATE": "PASS_WITH_DOCUMENTED_LIMITATIONS",
    },
    "gate_notes": {
        "SEO23_READINESS_GATE": "Local P0/P1 defects found in this pass are resolved (anchor recovery, duplicate headings, legacy 404 redirect). Product authority verified. 80 criteria evaluated. Technical protections preserved. Local tests pass. CTR handoff delivered. External measurement, Blogger connector read, enabled-auth a11y fixture and owner commercial approvals remain explicitly isolated. Not granted as unconditional: Snippet capture and enabled registration states are still open.",
        "ACCESSIBILITY_GATE": "Smoke scope PASS across 3 controlled runs; enabled registration/auth states require an isolated fixture not available in this session.",
    },
}
(OUT / "RECOVERY-ACCEPTANCE.json").write_text(json.dumps(acceptance, ensure_ascii=False, indent=1))

ba = []
for c in criteria:
    ba.append({"id": c["id"], "description": c["description"], "before": c["previous_status"], "after": c["status"], "changed": c["previous_status"] != c["status"], "blocker_category": c["blocker_category"]})
(OUT / "ACCEPTANCE-BEFORE-AFTER.json").write_text(json.dumps({"generated_at": "2026-12-28", "before_counts": {"PASS":11,"PARTIAL":45,"NOT_RUN":24}, "after_counts": dict(counts), "criteria": ba}, ensure_ascii=False, indent=1))
print(counts)
