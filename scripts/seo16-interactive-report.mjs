// SEO-16 — Interactive RTL report generator (static HTML, no external library).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'Audit/SEO-MASTER/SEO-16/SEO-16-INTERACTIVE-REPORT.html');
const read = file => JSON.parse(readFileSync(join(ROOT, 'Audit/SEO-MASTER/SEO-16', file), 'utf8'));

const acceptance = read('SEO-16-ACCEPTANCE.json');
const graph = read('MASTER-ENTITY-GRAPH.json');
const score = read('EEAT-EVIDENCE-SCORECARD.json');
const disambig = readFileSync(join(ROOT, 'Audit/SEO-MASTER/SEO-16/BRAND-DISAMBIGUATION-MATRIX.csv'), 'utf8').trim().split('\n').slice(1).map(line => line.split('","').map(c => c.replace(/^"|"$/g, '')));
const claims = readFileSync(join(ROOT, 'Audit/SEO-MASTER/SEO-16/MASTER-CLAIM-EVIDENCE-REGISTER.csv'), 'utf8').trim().split('\n').slice(1).map(line => line.split('","').map(c => c.replace(/^"|"$/g, '')));

const esc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const statusColor = { PASS: '#1f7a4d', PARTIAL: '#a56a00', 'NOT RUN': '#6b7280', FAIL: '#b42318' };
const criterionRows = acceptance.criteria.map(c => `<tr><td>${esc(c.id)}</td><td>${esc(c.label)}</td>
<td><span class="pill" style="background:${statusColor[c.status] ?? '#6b7280'}">${esc(c.status)}</span></td>
<td>${esc(c.note)}</td></tr>`).join('');
const entityRows = graph.entities.map(e => `<tr><td>${esc(e.id)}</td><td>${esc([].concat(e.type).join(','))}</td><td>${esc(e.name)}</td><td><code>${esc(e.schemaId ?? e.canonicalUrl ?? '—')}</code></td><td>${esc(e.confidence ?? e.status ?? e.boundary ?? '—')}</td></tr>`).join('');
const relRows = graph.relationships.map(r => `<tr><td>${esc(r.subject ?? [].concat(r.subjects).join(', '))}</td><td>${esc(r.predicate)}</td><td>${esc(r.object ?? [].concat(r.objects).join(', '))}</td><td>${esc(r.kind)}</td></tr>`).join('');
const claimRows = claims.map(c => `<tr>${c.map((v, i) => `<td${i === 4 ? ' class="ltr"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('');
const dimRows = score.dimensions.map(d => `<tr><td>${esc(d.dimension)}</td><td>${d.max}</td><td>${d.verified}</td><td>${d.ownerDeclared}</td><td>${d.missing}</td><td>${d.localScore}</td><td><div class="bar"><span style="width:${d.coveragePct}%"></span></div>${d.coveragePct}%</td></tr>`).join('');
const disambigRows = disambig.map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('');

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BRIGHT AI — SEO-16 Interactive Report</title>
<style>
  :root { color-scheme: light dark; --bg:#f6f7f9; --fg:#111; --card:#fff; --line:#e5e7eb; --muted:#6b7280; --accent:#0b57d0; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0b0d10; --fg:#e8eaed; --card:#14171c; --line:#262b33; --muted:#9aa3af; --accent:#7aa7ff; } }
  * { box-sizing: border-box; }
  body { margin:0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif; background:var(--bg); color:var(--fg); line-height:1.7; }
  header { padding: 28px 20px; border-bottom:1px solid var(--line); background:var(--card); }
  h1 { margin:0 0 6px; font-size: clamp(1.4rem, 3vw, 2rem); }
  main { max-width: 1180px; margin: 0 auto; padding: 20px; }
  section { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:18px 20px; margin: 16px 0; }
  h2 { margin-top:0; font-size:1.15rem; }
  table { width:100%; border-collapse: collapse; font-size: .92rem; }
  th, td { text-align:right; padding:8px 10px; border-bottom:1px solid var(--line); vertical-align:top; }
  th { color:var(--muted); font-weight:600; }
  code, .ltr { direction:ltr; text-align:left; font-family: ui-monospace, monospace; font-size:.82rem; word-break:break-all; }
  .pill { color:#fff; padding:2px 8px; border-radius:999px; font-size:.78rem; white-space:nowrap; }
  .grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap:12px; }
  .stat { border:1px solid var(--line); border-radius:12px; padding:12px 14px; }
  .stat b { display:block; font-size:1.35rem; }
  .stat span { color:var(--muted); font-size:.85rem; }
  .bar { height:8px; background:var(--line); border-radius:999px; overflow:hidden; margin-bottom:4px; }
  .bar span { display:block; height:100%; background:var(--accent); }
  .filters { display:flex; flex-wrap:wrap; gap:8px; margin:8px 0 14px; }
  .filters button { border:1px solid var(--line); background:transparent; color:var(--fg); border-radius:999px; padding:6px 12px; cursor:pointer; }
  .filters button[aria-pressed="true"] { background:var(--accent); color:#fff; border-color:var(--accent); }
  .tabs { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:12px; }
  .tabs button { border:1px solid var(--line); background:transparent; color:var(--fg); border-radius:8px; padding:6px 12px; cursor:pointer; }
  .tabs button[aria-selected="true"] { background:var(--accent); color:#fff; border-color:var(--accent); }
  [hidden] { display:none !important; }
  @media (max-width: 640px) { table { font-size: .82rem; } th, td { padding:6px; } }
</style>
</head>
<body>
<header>
  <h1>BRIGHT AI — SEO-16 Interactive Report</h1>
  <p style="margin:0;color:var(--muted)">Entity SEO · E-E-A-T · Brand Trust · Verifiable Authority — <span class="ltr">HEAD 2b6c5aadbf0c</span></p>
</header>
<main>
  <section>
    <h2>البوابات والحالة</h2>
    <div class="grid">
      <div class="stat"><b>${esc(acceptance.gates.LOCAL_EXECUTION_GATE)}</b><span>LOCAL_EXECUTION_GATE</span></div>
      <div class="stat"><b>${esc(acceptance.gates.LOCAL_VERIFICATION_STATUS)}</b><span>LOCAL_VERIFICATION_STATUS</span></div>
      <div class="stat"><b>${esc(acceptance.gates.ENTITY_INTEGRITY_STATUS)}</b><span>ENTITY_INTEGRITY_STATUS</span></div>
      <div class="stat"><b>${esc(acceptance.gates.CLAIM_INTEGRITY_STATUS)}</b><span>CLAIM_INTEGRITY_STATUS</span></div>
      <div class="stat"><b>${esc(acceptance.gates.EVIDENCE_INTEGRITY_STATUS)}</b><span>EVIDENCE_INTEGRITY_STATUS</span></div>
      <div class="stat"><b>${esc(acceptance.gates.EXTERNAL_MEASUREMENT_STATUS)}</b><span>EXTERNAL_MEASUREMENT_STATUS</span></div>
      <div class="stat"><b>${esc(acceptance.gates.OWNER_EVIDENCE_STATUS)}</b><span>OWNER_EVIDENCE_STATUS</span></div>
      <div class="stat"><b>${acceptance.criteriaSummary.PASS} / ${acceptance.criteriaSummary.PARTIAL} / ${acceptance.criteriaSummary.NOT_RUN}</b><span>PASS / PARTIAL / NOT RUN</span></div>
    </div>
  </section>

  <section>
    <h2>شبكة الكيانات (Master Entity Graph)</h2>
    <table><thead><tr><th>id</th><th>type</th><th>name</th><th>schemaId / URL</th><th>confidence</th></tr></thead><tbody>${entityRows}</tbody></table>
    <h3 style="margin-top:16px">العلاقات</h3>
    <table><thead><tr><th>subject</th><th>predicate</th><th>object</th><th>kind</th></tr></thead><tbody>${relRows}</tbody></table>
  </section>

  <section>
    <h2>سجل الادعاءات والأدلة</h2>
    <div class="filters" role="group" aria-label="تصفية الادعاءات">
      <button type="button" data-filter="ALL" aria-pressed="true">الكل</button>
      <button type="button" data-filter="PUBLISH" aria-pressed="false">PUBLISH</button>
      <button type="button" data-filter="WITHHOLD" aria-pressed="false">WITHHOLD</button>
      <button type="button" data-filter="NOT_VERIFIED" aria-pressed="false">NOT VERIFIED</button>
    </div>
    <table id="claims"><thead><tr><th>claim_id</th><th>entity</th><th>claim</th><th>evidence_type</th><th>evidence_location</th><th>issuer</th><th>scope</th><th>publication</th></tr></thead><tbody>${claimRows}</tbody></table>
  </section>

  <section>
    <h2>مصفوفة تمييز العلامة</h2>
    <table><thead><tr><th>entity</th><th>type</th><th>domain</th><th>field</th><th>relationship</th><th>evidence</th></tr></thead><tbody>${disambigRows}</tbody></table>
  </section>

  <section>
    <h2>مؤشر الأدلة (E-E-A-T Evidence Scorecard — داخلي)</h2>
    <p style="color:var(--muted)">ليس Google E-E-A-T Score. البيانات المفقودة ليست سلبية تلقائيًا. النتيجة ${score.totals.localScore}/${score.totals.max} · تغطية ${score.totals.coveragePct}%.</p>
    <table><thead><tr><th>البعد</th><th>الحد</th><th>verified</th><th>owner-declared</th><th>missing</th><th>النتيجة</th><th>التغطية</th></tr></thead><tbody>${dimRows}</tbody></table>
  </section>

  <section>
    <h2>سجل القبول (S16-01..50)</h2>
    <div class="tabs" role="tablist" aria-label="تصفية المعايير">
      <button type="button" role="tab" aria-selected="true" data-status="ALL">الكل</button>
      <button type="button" role="tab" aria-selected="false" data-status="PASS">PASS</button>
      <button type="button" role="tab" aria-selected="false" data-status="PARTIAL">PARTIAL</button>
      <button type="button" role="tab" aria-selected="false" data-status="NOT RUN">NOT RUN</button>
    </div>
    <table id="criteria"><thead><tr><th>id</th><th>label</th><th>status</th><th>note</th></tr></thead><tbody>${criterionRows}</tbody></table>
  </section>
</main>
<script>
  const claimsBody = document.querySelector('#claims tbody');
  document.querySelectorAll('[data-filter]').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
    const f = btn.dataset.filter;
    [...claimsBody.rows].forEach(row => {
      const pub = row.cells[7]?.textContent ?? '';
      const ev = row.cells[3]?.textContent ?? '';
      row.hidden = !(f === 'ALL' || pub.includes(f) || ev.includes(f));
    });
  }));
  const critBody = document.querySelector('#criteria tbody');
  document.querySelectorAll('[data-status]').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('[data-status]').forEach(b => b.setAttribute('aria-selected', b === btn ? 'true' : 'false'));
    const s = btn.dataset.status;
    [...critBody.rows].forEach(row => { row.hidden = !(s === 'ALL' || row.cells[2].textContent.trim() === s); });
  }));
</script>
</body>
</html>
`;
writeFileSync(OUT, html);
console.log(JSON.stringify({ ok: true, out: OUT }));
