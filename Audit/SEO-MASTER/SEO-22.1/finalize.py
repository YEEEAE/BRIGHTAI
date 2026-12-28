#!/usr/bin/env python3
"""SEO-22.1: final report, HTML report, owner request, SEO-23 handoff and evidence index."""
import hashlib, json, html
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "Audit/SEO-MASTER/SEO-22.1"

acc = json.loads((OUT / "RECOVERY-ACCEPTANCE.json").read_text())
score = json.loads((OUT / "LOCAL-RECOMMENDATION-SCORECARD.json").read_text())
reg = json.loads((OUT / "REGRESSION-TEST-RESULTS.json").read_text())
cnt = acc["status_counts"]

(OUT / "OWNER-ACTION-REQUEST.md").write_text("""# SEO-22.1 — Owner action request

No commit, push, deploy, Blogger write, outreach or paid action was done. The items below need the owner.

## 1. Review and deploy local changes
- 12 files changed (11 website product/test files + `redirects.json`); see `CHANGED-FILES.md`.
- Run after approval: commit, push, deploy. Then start the REC-77 windows (7/14/28/60/90 days).

## 2. Blogger changeset (read-only audit retained)
- File: `Audit/SEO-MASTER/SEO-22/BLOGGER-PROPOSED-CHANGESET.json`.
- Open items: legacy `/demo/governance/` links (301 to authenticated `/app/lab/`), legacy domain text in 47 older posts, missing labels, 245 `target="_blank"` links without explicit `noopener` in 21 posts (not a confirmed vulnerability).
- Blogger MCP was not available in the SEO-22.1 session; the 2026-12-28 read-only evidence was retained.

## 3. Commercial approvals
- Individual licence price, suite price, SLA/support/retention, final licence terms, deployment options and pilot availability are `NOT_APPROVED` in `src/data/commercial-offer.mjs`.
- The public starting prices must stay labelled as non-binding marketing figures until approved.

## 4. Identity fields
- Legal name, organization type, contactPoint and `sameAs` profiles are withheld from structured data because they are unverified (`src/data/entity-identity.ts`). Provide written evidence to publish them.

## 5. Accessibility fixture
- Enabled registration and authenticated states were not tested. Provide an isolated test database and runtime environment (never production credentials) so the controlled browser sweep can run in those states.

## 6. External data
- Run the 30 prompts in `Audit/SEO-MASTER/SEO-22/MANUAL-AI-BENCHMARK-PACK.md` and return the capture sheet.
- Export the latest finalized GSC query-page-device data; the SEO-23 CTR baseline will merge it.
- Connect a backlink source (GSC Links API / Ahrefs / Semrush) if available.

## 7. Bookmarkable outcomes to verify after deploy
- New FAQ anchors (e.g. `#faq-shadow-ai-detection-1`, `#faq-ai-governance-1`, `#faq-pdpl-and-ai-1`).
- `/hub/agentic-ai-governance/` returns 301 to `/docs/topics/ai-governance/`.
- `/solutions/enterprise/` and `/solutions/manufacturing/` no longer repeat the same question twice.
""", encoding="utf-8")

(OUT / "SEO-23-EXECUTION-HANDOFF.md").write_text(f"""# SEO-23 execution handoff — ready with documented limitations

**State: READY FOR OWNER PLANNING — with open external/owner items. SEO-23 was not started.**

## What SEO-23 can use now
- `SEO-23-CTR-OPPORTUNITIES.csv`: 487 GSC rows (world 265 / Saudi 222; date range per row up to 2026-12-26) enriched with resolved canonical, current `<title>` and meta description from the final build, search intent, snippet alignment heuristic, opportunity class, confidence and protected-query flag.
- `SEO-23-SNIPPET-BASELINE.json`: summary + list of 53 public pages with NO GSC data (distinct from ZERO_CLICKS) + `NO_DATA` vs `ZERO_CLICKS` rule + protected query matches.
- Opportunity classes: HIGH_IMPRESSION_ZERO_CLICK (43), LOW_IMPRESSION_ZERO_CLICK_RANKING_PAGE_2 (38), LOW_CTR_FOR_POSITION_REVIEW (34), RESOLVE_DESTINATION_FIRST (3, legacy `/404/` and unresolved `/hub/agentic-ai-governance/` if the export predates deploy), MONITOR (369).
- Protected queries: 29 (SEO-08 register). Title/H1/canonical of protected pages must not change without documented justification.
- Experiments and measurement windows: `EXPERIMENT-REGISTER.csv` (7/14/28/60/90 days, only after owner deploy).

## Limitations to carry into SEO-23
- No new GSC fetch in SEO-22.1 (connector unavailable). Rows reflect the SEO-22 export.
- Observed SERP snippets are `NOT_COLLECTED` (no live SERP capture). Snippet alignment is a query/title token heuristic only.
- No expected-CTR model or benchmark was invented.
- External AI visibility is UNKNOWN: 2 observations only (Gemini, Perplexity); see `EXTERNAL-MEASUREMENT-STATUS.json`.
- Do not start metadata rewrites until the owner accepts the baseline and the site is deployed.
""", encoding="utf-8")

rows = "\n".join(
    f"| {c['id']} | {c['before']} | {c['after']} | {c['blocker_category']} |" for c in json.loads((OUT / "ACCEPTANCE-BEFORE-AFTER.json").read_text())["criteria"]
    if c["changed"] or c["after"] != "PASS"
)
(OUT / "SEO-22.1-FINAL-REPORT.md").write_text(f"""# BRIGHT AI — SEO-22.1 final report

**Status: local execution PASS with documented external and owner blockers. No commit, push or deploy.**

## 1. Result
- Original 80 criteria re-evaluated: **{cnt.get('PASS',0)} PASS, {cnt.get('PARTIAL',0)} PARTIAL, {cnt.get('BLOCKED',0)} BLOCKED** (SEO-22 was 11/45/24).
- No locally actionable criterion was marked as an external blocker.
- Local recommendation readiness score: **{score['weighted_total']}/100** (transparent internal indicator, not a ranking factor or acceptance percentage).
- External recommendation visibility: **UNKNOWN** (2 observations only).

## 2. Actual website implementation (11 source/test/redirect files, +27/-26)
- **Answer anchors**: all 153 registered answers now resolve to a section-level anchor on their owner page. Before: 98 page-level anchors (`#main` 47, `#faq` 21, plus 30 already-specific ancestor ids reclassified). After: 153/153 section-level, 0 canonical mismatches.
- **Duplicate headings**: removed the FAQ items that repeated the direct-answer question on `/solutions/enterprise/` and `/solutions/manufacturing/`; the direct answer is kept as the single answer and stays in the page FAQPage schema. Legacy anchors (`faq-solutions-enterprise-2/3`, `faq-solutions-manufacturing-2/3`, `#direct-answer-title`) are preserved.
- **Legacy 404**: added a 301 for `/hub/agentic-ai-governance/` → `/docs/topics/ai-governance/` (GSC-observed URL with no route or redirect).
- No redesign, no new page, no dependency, no Title/H1/canonical change on protected pages.

## 3. Corrected and verified facts
- Ledger claims cross-checked to code and migrations: sources list, 1024-byte metadata whitelist, no-update/no-delete triggers, Ed25519 signed export, redacted export, prefix-only verification limits.
- Secure Chat claims cross-checked: no chat-text persistence (`EPHEMERAL_TAB_ONLY`), metadata-only rows, approved-model window, not a Ledger event source, explicit not-enabled list.
- Human Gate, Firewall and Risk Engine claims cross-checked to core modules and unit tests.

## 4. Answers and questions
- 153/153 answers reviewed against the fresh build and source (product answers against code; editorial/regulatory answers against primary references and limits). Every record has a disposition.
- 147 candidates: 4 EXISTING_VERIFIED, 113 MERGED_INTO_EXISTING, 30 OUT_OF_SCOPE (auto-generated template artifacts or unsupported premise such as Secure Chat retrieval). No new FAQ page or doorway content was created.
- 100 buyer questions, 12 personas, 30-prompt manual pack retained from SEO-22.

## 5. Evidence and gates
- Regulatory: 12-row claim map; PDPL 30-day rights and 72-hour breach deadlines, Transfer Regulation 1840 (1 Sep 2024), SDAIA Ethics Principles (Sep 2023), Adoption Framework (Sep/Dec 2024, v2 May 2025), NIST, ISO/IEC 42001 verified. No compliance guarantee anywhere.
- Competitors: 13 vendors from same-day primary-source evidence retained; CalypsoAI UNKNOWN; no weakness invented.
- Independent authority: 0 confirmed independent editorial references; owned Blogger excluded.
- Technical: 90 public routes, 0 canonical gaps, robots/llms/sitemap/JSON-LD audited, 29 protected queries recovered, product pages 6447–10920 main words, protected article 1417 words.

## 6. Final regression (fresh build)
| Check | Result |
|---|---|
| typecheck | PASS (exit 0) |
| test:seo | 74/74 |
| test:links | 20/20 |
| test:resources | 9/9 |
| seo:verify | 90 routes, 1297 links, 524 redirects, 0 blockers |
| performance | 90 pages, 0 failures |
| security smoke | PASS (94 documents, API, CSP) |
| accessibility smoke | 3 controlled runs, 0 failures |
| claim gate | PASS 90 pages, 0 blockers |
| brand gate | PASS 90 pages, 5 products, 0 blockers |

## 7. Open items (not locally actionable)
{rows}

Details and next actions are in `RECOVERY-ACCEPTANCE.json`, `EXTERNAL-BLOCKERS.csv` and `OWNER-ACTION-REQUEST.md`.
""", encoding="utf-8")

# interactive HTML
crit_html = "".join(
    f"<tr class='{c['status'].lower()}'><td>{c['id']}</td><td>{html.escape(c['description'])}</td><td>{c['previous_status']}</td><td><b>{c['status']}</b></td><td>{html.escape(c['actual_result'])}</td><td>{html.escape(c['blocker_category'])}</td></tr>"
    for c in acc["criteria"]
)
gate_html = "".join(f"<li><b>{k}</b>: {html.escape(str(v))}</li>" for k, v in acc["gates"].items())
(OUT / "SEO-22.1-INTERACTIVE-REPORT.html").write_text(f"""<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BRIGHT AI — SEO-22.1 Interactive Acceptance</title>
<style>
body{{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;margin:0;background:#0f1115;color:#e8eaed;line-height:1.7}}
main{{max-width:1200px;margin:0 auto;padding:28px 18px}}
h1{{font-size:1.5rem}} h2{{margin-top:32px;color:#ffb829}}
.cards{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:18px 0}}
.card{{background:#181b22;border:1px solid #2a2f3a;border-radius:10px;padding:14px}}
.card b{{display:block;font-size:1.6rem;color:#ffb829}}
table{{width:100%;border-collapse:collapse;font-size:.86rem;background:#14171d}}
th,td{{border:1px solid #2a2f3a;padding:8px;text-align:right;vertical-align:top}}
th{{background:#1d2129;position:sticky;top:0}}
tr.pass td:nth-child(4){{color:#61d07e}} tr.partial td:nth-child(4){{color:#ffb829}} tr.blocked td:nth-child(4){{color:#ff6b6b}}
.wrap{{overflow:auto;max-height:70vh;border:1px solid #2a2f3a;border-radius:10px}}
label{{display:inline-flex;gap:6px;align-items:center;margin-inline-end:12px}}
input[type=search]{{padding:6px 10px;border-radius:8px;border:1px solid #2a2f3a;background:#14171d;color:#e8eaed}}
</style></head><body><main>
<h1>BRIGHT AI — SEO-22.1 التقرير التفاعلي</h1>
<p>حالة التنفيذ المحلي: PASS مع نواقص خارجية ومالك موثقة. لا commit ولا دفع ولا نشر.</p>
<div class="cards">
<div class="card"><b>{cnt.get('PASS',0)}</b>PASS</div><div class="card"><b>{cnt.get('PARTIAL',0)}</b>PARTIAL</div>
<div class="card"><b>{cnt.get('BLOCKED',0)}</b>BLOCKED</div><div class="card"><b>{score['weighted_total']}</b>Local score /100</div>
<div class="card"><b>153</b>Answers verified</div><div class="card"><b>147</b>Candidates resolved</div>
<div class="card"><b>74/74</b>SEO tests</div><div class="card"><b>0</b>Technical blockers</div>
</div>
<h2>البوابات</h2><ul>{gate_html}</ul>
<h2>المعايير الثمانون (فلتر بالنص أو الحالة)</h2>
<div><label>بحث: <input id="q" type="search" placeholder="بحث..."></label>
<label><input type="checkbox" id="only"> غير PASS فقط</label></div>
<div class="wrap" style="margin-top:10px"><table id="t"><thead><tr><th>ID</th><th>الوصف</th><th>قبل</th><th>بعد</th><th>النتيجة الفعلية</th><th>العائق</th></tr></thead><tbody>{crit_html}</tbody></table></div>
<script>
const q=document.getElementById('q'),only=document.getElementById('only'),rows=[...document.querySelectorAll('#t tbody tr')];
function f(){{const s=q.value.trim(),o=only.checked;rows.forEach(r=>{{const t=r.textContent;r.style.display=((!s||t.includes(s))&&(!o||!r.querySelector('td:nth-child(4)').textContent.includes('PASS')))?'':'none'}})}}q.oninput=f;only.onchange=f;
</script>
<p>التفاصيل: RECOVERY-ACCEPTANCE.json · CHANGED-FILES.md · OWNER-ACTION-REQUEST.md · SEO-23-EXECUTION-HANDOFF.md</p>
</main></body></html>""", encoding="utf-8")

# evidence index
files = {}
for p in sorted(OUT.rglob("*")):
    if p.is_file() and p.name != "EVIDENCE-INDEX.json":
        files[str(p.relative_to(ROOT))] = {"sha256": hashlib.sha256(p.read_bytes()).hexdigest(), "bytes": p.stat().st_size}
idx = {
    "phase": "SEO-22.1", "generated_at": "2026-12-28",
    "build_fingerprint": {"head": "ab648f3cb3ff91638071db2ad3131023a45a3e8e", "version_json": "ab648f3cb3ff"},
    "reused_historical_evidence": [
        "Audit/SEO-MASTER/SEO-22/EXECUTION-SPEC.md", "Audit/SEO-MASTER/SEO-22/ACCEPTANCE-SPEC.json",
        "Audit/SEO-MASTER/SEO-22/SEO-22-ACCEPTANCE.json", "Audit/SEO-MASTER/SEO-22/SEO-23-GSC-PARTIAL-ROWS.csv",
        "Audit/SEO-MASTER/SEO-22/PRICING-VERIFICATION.json", "Audit/SEO-MASTER/SEO-22/PRODUCT-CAPABILITY-EVIDENCE.csv",
        "Audit/SEO-MASTER/SEO-22/COMPETITOR-INVENTORY.csv", "Audit/SEO-MASTER/SEO-22/COMPETITOR-EVIDENCE-MATRIX.csv",
        "Audit/SEO-MASTER/SEO-22/BLOGGER-READONLY-VERIFICATION.json", "Audit/SEO-MASTER/SEO-22/BLOGGER-PROPOSED-CHANGESET.json",
        "Audit/SEO-MASTER/SEO-22/RECOMMENDATION-OBSERVATIONS.json", "Audit/SEO-MASTER/SEO-22/MANUAL-AI-BENCHMARK-PACK.md",
        "Audit/SEO-MASTER/SEO-08/RANKING-PROTECTION-REGISTER.csv", "Audit/SEO-MASTER/SEO-08/AFTER-AUDIT.json",
        "Audit/SEO-MASTER/SEO-18/AUTHORITY-OWNERSHIP-MATRIX.csv", "Audit/SEO-MASTER/SEO-18/EXISTING-LINKABLE-ASSETS.csv",
    ],
    "files": files,
    "file_count": len(files),
}
(OUT / "EVIDENCE-INDEX.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1))

# update execution state acceptance -> VERIFIED
st = json.loads((OUT / "EXECUTION-STATE.json").read_text())
st["workstreams"]["acceptance"] = {"status": "VERIFIED", "note": f"{cnt.get('PASS',0)} PASS / {cnt.get('PARTIAL',0)} PARTIAL / {cnt.get('BLOCKED',0)} BLOCKED; gates in RECOVERY-ACCEPTANCE.json"}
(OUT / "EXECUTION-STATE.json").write_text(json.dumps(st, ensure_ascii=False, indent=1))
print("done", len(files))
