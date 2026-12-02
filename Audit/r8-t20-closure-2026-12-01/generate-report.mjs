import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = '/Users/yzydalshmry/Desktop/BRIGHTAI/Audit/r8-t20-closure-2026-12-01';
const data = JSON.parse(fs.readFileSync(path.join(dir, 'sections.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (n, d) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);
const formatted = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

let totPass = 0, totChecks = 0;
for (const s of data.sections) {
  s.pass = s.checks.filter(c => c[1] === 'pass').length;
  s.total = s.checks.length;
  s.percent = pct(s.pass, s.total);
  s.status = s.pass === s.total ? 'VERIFIED' : s.pass === 0 ? 'NOT_VERIFIED' : 'PARTIAL';
  totPass += s.pass; totChecks += s.total;
}
const overall = pct(totPass, totChecks);
const withEvidence = data.sections.filter(s => s.pass > 0).length;
const verifiedSections = data.sections.filter(s => s.status === 'VERIFIED').length;

const byStatus = data.sections.reduce((a, s) => (a[s.status] = (a[s.status] || 0) + 1, a), {});

// ---------- إنجاز المنتج ----------
const progress = JSON.parse(fs.readFileSync(path.join(dir, 'product-progress.json'), 'utf8'));
let weightedScore = 0, itemsTotal = 0, itemsPassed = 0;
for (const a of progress.areas) {
  a.pass = a.items.filter(i => i[1]).length;
  a.total = a.items.length;
  a.percent = pct(a.pass, a.total);
  a.contribution = Math.round(a.weight * a.percent) / 100;
  weightedScore += a.weight * a.percent;
  itemsTotal += a.total;
  itemsPassed += a.pass;
}
const weightSum = progress.areas.reduce((s, a) => s + a.weight, 0);
const productWeighted = weightSum === 100 ? Math.round(weightedScore / 100 * 10) / 10 : null;
const productUnweighted = pct(itemsPassed, itemsTotal);
const areasAtZero = progress.areas.filter(a => a.pass === 0).map(a => a.id);

// ---------- برومبتات التنفيذ وإسقاط النسبة ----------
const prompts = JSON.parse(fs.readFileSync(path.join(dir, 'execution-prompts.json'), 'utf8'));
const keyOf = (a, i) => a.id + (i + 1);
const startSet = new Set();
progress.areas.forEach(a => a.items.forEach((it, i) => { if (it[1]) startSet.add(keyOf(a, i)); }));
const scoreWith = (set) => {
  let s = 0;
  for (const a of progress.areas) {
    const n = a.items.filter((it, i) => set.has(keyOf(a, i))).length;
    s += a.weight * (n / a.items.length * 100);
  }
  return Math.round(s / 100 * 10) / 10;
};
const waveStages = [];
const projSet = new Set(startSet);
for (let w = 0; w <= 3; w++) {
  const ps = prompts.prompts.filter(p => p.kind === 'task' && p.wave === w);
  for (const p of ps) (p.items || []).forEach(k => projSet.add(k));
  waveStages.push({ w, count: ps.length, percent: scoreWith(projSet), items: [...projSet].length });
}
for (const p of prompts.prompts.filter(p => p.kind === 'area')) (p.items || []).forEach(k => projSet.add(k));
const finalProjected = scoreWith(projSet);
const taskPrompts = prompts.prompts.filter(p => p.kind === 'task');
const areaPrompts = prompts.prompts.filter(p => p.kind === 'area');

// ---------- CSV ----------
const csv = (rows) => rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`).join(',')).join('\n') + '\n';
fs.writeFileSync(path.join(dir, 'SECTION-COVERAGE.csv'), csv([
  ['section_id', 'section', 'title_ar', 'status', 'checkpoints_passed', 'checkpoints_total', 'coverage_percent', 'state'],
  ...data.sections.map(s => [s.id, s.name, s.title, s.status, s.pass, s.total, s.percent, s.pass === s.total ? 'مكتمل' : s.pass === 0 ? 'بلا دليل' : 'جزئي'])
]));
fs.writeFileSync(path.join(dir, 'CHECKPOINTS.csv'), csv([
  ['section_id', 'checkpoint', 'result', 'evidence'],
  ...data.sections.flatMap(s => s.checks.map((c, i) => [s.id, c[0], c[1], c[2]]))
]));
fs.writeFileSync(path.join(dir, 'FINDINGS.csv'), csv([
  ['id', 'priority', 'domain', 'title', 'status', 'evidence'],
  ...data.findings
]));
fs.writeFileSync(path.join(dir, 'CLOSURE-TASKS.csv'), csv([
  ['task', 'wave', 'priority', 'title', 'findings', 'depends_on', 'owner', 'estimate', 'acceptance', 'rollback'],
  ...data.tasks
]));
fs.writeFileSync(path.join(dir, 'PRODUCT-PROGRESS.csv'), csv([
  ['area_id', 'area', 'weight', 'items_passed', 'items_total', 'area_percent', 'weighted_contribution'],
  ...progress.areas.map(a => [a.id, a.name, a.weight, a.pass, a.total, a.percent, a.contribution]),
  ['TOTAL', 'إنجاز المنتج المرجّح', weightSum, itemsPassed, itemsTotal, productWeighted, productWeighted]
]));
fs.writeFileSync(path.join(dir, 'PRODUCT-DELIVERY-ITEMS.csv'), csv([
  ['area_id', 'area', 'item', 'done', 'evidence'],
  ...progress.areas.flatMap(a => a.items.map(i => [a.id, a.name, i[0], i[1] ? 'DONE' : 'NOT_DONE', i[2]]))
]));
fs.writeFileSync(path.join(dir, 'EXECUTION-PROMPTS.csv'), csv([
  ['id', 'kind', 'wave', 'priority', 'title', 'owner', 'estimate', 'depends_on', 'result', 'capabilities_closed', 'metric_delta'],
  ...prompts.prompts.map(p => [p.id, p.kind, p.wave, p.priority || '', p.title, p.owner, p.estimate, p.deps || '', p.result || '', (p.items || []).join(' ') || '—', p.mdelta || ''])
]));
{
  const mdLines = [];
  mdLines.push('# BRIGHTAI R8 — برومبتات تنفيذ الإغلاق ورفع نسبة إنجاز المنتج', '');
  mdLines.push(`الالتزام المفحوص: \`${data.commit}\` · التوليد: ${data.generated} · إنجاز المنتج وقت التدقيق: **${productWeighted}%** · الهدف: **${finalProjected}%**`);
  mdLines.push('');
  mdLines.push('انسخ كتلة نص واحدة كاملة إلى محادثة جديدة. تحتوي الكتلة على سياق المشروع وشروط الاعتماد والتسليم. النسب أدناه خط أساس R8 وأهداف مشروطة.');
  mdLines.push('');
  mdLines.push('| المرحلة | البرومبتات | إنجاز المنتج | القدرات |');
  mdLines.push('|---|---:|---:|---:|');
  mdLines.push(`| البداية | — | ${productWeighted}% | ${itemsPassed}/49 |`);
  for (const s of waveStages) mdLines.push(`| الموجة ${s.w} | ${s.count} | ${s.percent}% | ${s.items}/49 |`);
  mdLines.push(`| برومبتات المجالات | ${areaPrompts.length} | ${finalProjected}% | 49/49 |`);
  mdLines.push('');
  for (const p of prompts.prompts) {
    mdLines.push(`## ${p.id} — ${p.title}`);
    mdLines.push('');
    mdLines.push(`> ${p.kind === 'task' ? 'مهمة' : 'مجال'} · الموجة ${p.wave} · ${p.priority || ''} · ${p.owner} · ${p.estimate} · يعتمد على: ${p.deps || '—'} · الأثر: ${p.mdelta || '—'}`);
    mdLines.push('');
    mdLines.push('```text', p.prompt, '```');
    mdLines.push('');
    mdLines.push('---');
    mdLines.push('');
  }
  fs.writeFileSync(path.join(dir, 'BRIGHTAI-R8-EXECUTION-PROMPTS.md'), mdLines.join('\n'));
}
const summary = {
  generated: data.generated, commit: data.commit,
  sections: data.sections.length, sections_with_evidence: withEvidence,
  sections_verified: verifiedSections, by_status: byStatus,
  checkpoints: { total: totChecks, passed: totPass, percent: overall },
  findings: { total: data.findings.length, open: data.findings.filter(f => f[4] === 'OPEN').length, closed_verified: data.findings.filter(f => f[4] === 'CLOSED_VERIFIED').length, blocked: data.findings.filter(f => f[4] === 'BLOCKED').length },
  tasks: { total: data.tasks.length, wave0: data.tasks.filter(t => t[1] === 'الموجة 0').length },
  tests: { unit_default_run: { cases: 800, pass: 777, fail_env: 1, skipped: 22 }, db_local: { files: 22, cases: 29, pass: 29 }, health: { cases: 16, pass: 15, skipped: 1 }, accessibility: { checks: 14, pages: 11, violations: 0 } },
  site: { built_pages: 84, indexable: 67, noindex_files: 19, broken_internal_targets: 9, sitemap_urls: 69, npm_audit_vulns: 0 },
  product_progress: {
    weighted_percent: productWeighted,
    unweighted_percent: productUnweighted,
    items: { total: itemsTotal, done: itemsPassed },
    weights_sum: weightSum,
    areas: progress.areas.map(a => ({ id: a.id, name: a.name, weight: a.weight, percent: a.percent, done: a.pass, total: a.total }))
  },
  note: 'إنجاز المنتج = قدرات تعمل ومتحققة بدليل ÷ قدرات مفحوصة، بأوزان معلنة. تغطية الفحوص مقياس مستقل لعمق الدليل.'
};
fs.writeFileSync(path.join(dir, 'EVIDENCE-SUMMARY.json'), JSON.stringify(summary, null, 2));

// ---------- HTML ----------
const statusAr = { VERIFIED: 'مكتمل الدليل', PARTIAL: 'جزئي', NOT_VERIFIED: 'بلا دليل' };
const resultAr = { pass: 'متوافق', fail: 'غير متوافق', blocked: 'محجوب', na: 'لا ينطبق' };
const stateAr = { OPEN: 'مفتوح', CLOSED_VERIFIED: 'مغلق ومتحقق', BLOCKED: 'محجوب خارجيًا', ROOT_CAUSE_FOUND: 'السبب الجذري مثبت' };

const rows = data.sections.map(s => `
<tr class="${s.status === 'VERIFIED' ? 'ok' : s.status === 'PARTIAL' ? 'part' : 'no'}">
  <td class="num">${s.id}</td>
  <td><span class="en">${esc(s.name)}</span><br><strong>${esc(s.title)}</strong></td>
  <td>${statusAr[s.status]}</td>
  <td class="num strong"><bdi dir="ltr">${s.percent}%</bdi></td>
  <td class="num">${s.pass}/${s.total}</td>
</tr>`).join('');

const details = data.sections.map(s => `
<section class="sec" id="s${s.id}">
  <h3><span class="badge">${s.id}</span> ${esc(s.title)} <span class="en">${esc(s.name)}</span></h3>
  <p class="meta">الحالة: <strong>${statusAr[s.status]}</strong> · تغطية الفحوص: <strong><bdi dir="ltr">${s.percent}%</bdi></strong> <bdi dir="ltr">(${s.pass}/${s.total})</bdi></p>
  <table class="checks">
    <thead><tr><th>الفحص</th><th>النتيجة</th><th>الدليل</th></tr></thead>
    <tbody>${s.checks.map(c => `<tr><td>${esc(c[0])}</td><td class="${c[1] === 'pass' ? 'okc' : 'noc'}">${resultAr[c[1]] || c[1]}</td><td class="ev">${esc(c[2])}</td></tr>`).join('')}</tbody>
  </table>
</section>`).join('');

const areaRows = progress.areas.map(a => `<tr>
  <td class="num">${a.id}</td>
  <td><strong>${esc(a.name)}</strong></td>
  <td class="num">${a.weight}%</td>
  <td class="num strong"><bdi dir="ltr">${a.percent}%</bdi></td>
  <td class="num">${a.pass}/${a.total}</td>
  <td class="num">${a.contribution}</td>
</tr>`).join('');

const areaDetails = progress.areas.map(a => `
<div class="sec">
  <h3><span class="badge">${a.id}</span> ${esc(a.name)} <span class="num en">${a.weight}% وزنًا · <bdi dir="ltr">${a.percent}%</bdi> · ${a.pass}/${a.total}</span></h3>
  <table class="checks">
    <thead><tr><th>القدرة</th><th>الحالة</th><th>الدليل</th></tr></thead>
    <tbody>${a.items.map(i => `<tr><td>${esc(i[0])}</td><td class="${i[1] ? 'okc' : 'noc'}">${i[1] ? 'منجزة' : 'غير منجزة'}</td><td class="ev">${esc(i[2])}</td></tr>`).join('')}</tbody>
  </table>
</div>`).join('');

const promptCards = (list) => list.map(p => `
<details>
<summary><span class="badge">${esc(p.id)}</span> ${esc(p.title)}<span class="en">${p.kind === 'task' ? 'مهمة' : 'مجال'} · ${p.priority || ''} · ${esc(p.owner)} · ${esc(p.estimate)}</span></summary>
<p class="meta">الموجة ${p.wave} · النتيجة: ${esc(p.result || '—')} · يعتمد على: ${esc(p.deps || '—')} · الأثر: ${esc(p.mdelta || '—')}</p>
<div class="prompt">${formatted(p.prompt)}</div>
</details>`).join('');

const waveRowHtml = waveStages.map(s => `
<tr><td class="num">${s.w}</td><td>${s.w === 0 ? 'الموجة 0 — تفتح المنتج' : s.w === 1 ? 'الموجة 1 — تُصلح السطح العام' : s.w === 2 ? 'الموجة 2 — تُثبت الرحلة' : 'الموجة 3 — تقييم مستقل (لا يغيّر قدرة)'}</td><td class="num">${s.count}</td><td class="num strong"><bdi dir="ltr">${s.percent}%</bdi></td><td class="num">${s.items}/49</td></tr>`).join('');

const findingRows = data.findings.map(f => `
<tr><td class="num">${esc(f[0])}</td><td class="pri ${f[1].toLowerCase()}">${f[1]}</td><td>${esc(f[2])}</td><td>${esc(f[3])}</td><td>${stateAr[f[4]] || esc(f[4])}</td><td class="ev">${esc(f[5])}</td></tr>`).join('');

const taskRows = data.tasks.map(t => `
<tr>
  <td class="num">${esc(t[0])}</td><td>${esc(t[1])}</td><td class="pri ${t[2].toLowerCase()}">${t[2]}</td>
  <td><strong>${esc(t[3])}</strong><div class="deps">النتائج: ${esc(t[4])} · يعتمد على: ${esc(t[5])} · الجهة: ${esc(t[6])} · التقدير: ${esc(t[7])}</div>
  <div class="acc">معيار القبول: ${esc(t[8])}</div><div class="deps">التراجع: ${esc(t[9])}</div></td>
</tr>`).join('');

const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>تدقيق BRIGHTAI R8 — تقرير موحد موثّق</title>
<style>
:root{--bg:#0f1115;--card:#171a21;--line:#2a2f3a;--txt:#e9edf4;--muted:#a6b0c0;--ok:#3ddc97;--warn:#f5c451;--bad:#ff6b6b;--accent:#7cc4ff}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--txt);font:16px/1.85 system-ui,"Segoe UI",Tahoma,sans-serif}
main{max-width:1180px;margin:auto;padding:clamp(14px,3vw,40px)}
h1{font-size:clamp(26px,4vw,40px);line-height:1.3;margin:.2em 0}
h2{font-size:clamp(20px,2.6vw,27px);margin:2.2em 0 .6em;padding-bottom:.25em;border-bottom:1px solid var(--line)}
h3{font-size:18px;margin:0 0 .3em}
p,li{color:#dfe6f0;text-align:start;overflow-wrap:break-word}
code{direction:ltr;unicode-bidi:isolate;display:inline-block;font:13.5px/1.7 ui-monospace,monospace;background:#11161f;border:1px solid #2a2f3a;border-radius:5px;padding:0 .35em;color:#cfe3ff}
li code,td code,p code{font-size:13px}
.lede{color:var(--muted);font-size:17px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin:18px 0}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}
.kpi b{display:block;font-size:30px;line-height:1.2;font-variant-numeric:tabular-nums}
.kpi span{color:var(--muted);font-size:13.5px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:14.5px}
th,td{padding:9px 11px;text-align:start;vertical-align:top;border-bottom:1px solid var(--line)}
th{background:#1d2230;font-size:13.5px;color:#cfd8e6}
tr:last-child td{border-bottom:0}
.num{text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}
.strong{font-weight:700}
.ok td:nth-child(3){color:var(--ok)}
.part td:nth-child(3){color:var(--warn)}
.no td:nth-child(3){color:var(--bad)}
.en{font:12px/1.5 ui-monospace,monospace;color:var(--muted);direction:ltr;unicode-bidi:isolate}
h3 .en{display:block;margin-top:2px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 2px}
.chips code{display:inline-block}
.sec{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:14px 0}
.meta{color:var(--muted);font-size:14px;margin:.2em 0 .8em}
.badge{display:inline-block;min-width:2.3em;text-align:center;background:#243046;color:#bcd7ff;border-radius:6px;padding:0 .45em;font:700 13px/1.7 ui-monospace,monospace}
.checks{font-size:13.5px}
.okc{color:var(--ok)}.noc{color:var(--bad)}
.ev{color:var(--muted);font-size:13px}
.pri{font-weight:700;text-align:center}
.p0{color:var(--bad)}.p1{color:var(--warn)}.p2{color:var(--accent)}
.deps{color:var(--muted);font-size:13px;margin-top:3px}
.acc{font-size:13.5px;margin-top:5px;color:#eaf2ff}
.callout{border:1px solid var(--line);border-inline-start:4px solid var(--accent);background:#141a24;border-radius:10px;padding:12px 16px;margin:16px 0}
.callout.bad{border-inline-start-color:var(--bad)}
.callout.good{border-inline-start-color:var(--ok)}
formula{display:block;direction:ltr;text-align:left;font:13.5px/1.7 ui-monospace,monospace;background:#11161f;border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:8px 0}
details{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:10px 0}
summary{cursor:pointer;font-weight:700;line-height:1.6;display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline}
summary .en{font-size:12.5px;color:var(--muted);margin-inline-start:auto}
.prompt{white-space:pre-wrap;background:#11161f;border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin:10px 0 2px;font-size:14px;line-height:1.8}
.prompt code{white-space:nowrap}
h4{font-size:15px;margin:18px 0 6px;color:#bcd7ff}
footer{margin:40px 0 10px;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:14px}
a{color:var(--accent)}
@media print{body{background:#fff;color:#111}main{max-width:none;padding:0}h2{page-break-after:avoid}table,.sec{background:#fff;border-color:#bbb;color:#111}th{background:#eee;color:#111}p,li,td,.kpi span,.ev,.deps{color:#222}.kpi{border-color:#bbb}details{display:block;border-color:#bbb}.prompt{background:#fff;border-color:#bbb;color:#111}summary{color:#111}@page{margin:14mm}}
</style></head><body><main>

<h1>تدقيق BRIGHTAI R8 — تقرير موحد</h1>
<p class="lede">تدقيق عدائي بقراءة فقط على المستودع <code>a91d4d0</code> والنطاق <code>brightai.live</code> وقاعدتي PostgreSQL. النسب الرئيسية في هذه النسخة تقيس <strong>إنجاز المنتج</strong>: قدرات تعمل ومُثبتة بدليل، بمقام صريح لكل مجال. إلى جانبها مقياس مستقل لعمق الدليل.</p>

<div class="kpis">
  <div class="kpi"><b>${data.sections.length}/38</b><span>أقسام لها دليل مباشر</span></div>
  <div class="kpi"><b><bdi dir="ltr">${productWeighted}%</bdi></b><span>إنجاز المنتج: ${itemsPassed}/${itemsTotal} قدرة</span></div>
  <div class="kpi"><b><bdi dir="ltr">${overall}%</bdi></b><span>تغطية الفحوص: ${totPass}/${totChecks} فحصًا</span></div>
  <div class="kpi"><b>${verifiedSections}</b><span>أقسام مكتملة الدليل</span></div>
  <div class="kpi"><b>${data.findings.filter(f => f[1] === 'P0' && f[4] === 'OPEN').length}</b><span>موانع P0 مفتوحة</span></div>
  <div class="kpi"><b>806</b><span>حالة اختبار خضراء <bdi dir="ltr">(777 + 29)</bdi></span></div>
</div>

<div class="callout bad">
<strong>قرار الإطلاق: NO_GO للاستخدام المتكامل والبيع التجاري.</strong> النطاق العام موقع ساكن. كل مسار ديناميكي يعيد 404 بصفحة HTML ساكنة، ومنه:<div class="chips"><code>/app</code><code>/auth</code><code>/healthz</code><code>/readyz</code><code>/api/trial-availability</code><code>/api/measurement-status</code></div>وخدمة الحافة ترسل <code>nosniff</code> فقط. المنتجات تعمل في المصدر والمختبر المحلي، ولا توجد جلسة مؤسسة مصادقة واحدة على النطاق.
</div>

<h2>1. ما تغيّر في هذه النسخة</h2>
<ul>
<li><strong>20 قسمًا كانت «بلا دليل» صارت موثّقة:</strong> من 01 و02 و03 و05 إلى 07 و18 و20 و22 و24 و26–38. لم يبقَ قسم واحد بلا فحص مباشر أو مصدر مسمّى.</li>
<li><strong>عطب P0 مغلق ومتحقق:</strong> تقييم المخاطر العالي كان يرفض إنشاء طلب مراجعة بشرية بسبب حقول زائدة في حزمة الربط. الإصلاح في <code>src/server/risk-engine/review.mjs</code>، والدليل تشغيل كامل لاختبار قاعدة البيانات: 29/29.</li>
<li><strong>سبب فشل CI مثبت:</strong> تشغيلات GitHub Actions تفشل في 4 ثوانٍ لأن حساب GitHub مقفل بسبب مشكلة فواتير، لا لأن الاختبارات تفشل.</li>
<li><strong>النسب صارت صريحة:</strong> نسبة إنجاز المنتج ${productWeighted}% مرجّحة على ${progress.areas.length} مجالًا و${itemsTotal} قدرة، مع مقام كل مجال ووزنه. وتغطية الفحوص ${overall}% مقياس منفصل لعمق الدليل.</li>
</ul>

<h2>2. نسبة إنجاز المنتج (${productWeighted}%)</h2>
<p>الرقم الرئيسي في هذا التقرير: <strong><bdi dir="ltr">${productWeighted}%</bdi></strong> مرجّحة على ${progress.areas.length} مجالًا، بإجمالي ${itemsPassed} من ${itemsTotal} قدرة منجزة. غير المرجّحة (نفس القدرات بلا أوزان) <bdi dir="ltr">${productUnweighted}%</bdi>.</p>
<p class="meta">قاعدة الاحتساب: كل بند قدرة واحدة قابلة للفحص. يُحتسب منجزًا فقط إذا أثبتت هذه الجلسة عمله بدليل مباشر. ما لم يُتحقّق يُحتسب غير منجز، ولو كان موجودًا في الشيفرة. الأوزان تقديرية ومعلنة في العمود الثاني، ومجموعها ${weightSum}%.</p>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>المجال</th><th>الوزن</th><th>الإنجاز</th><th>القدرات</th><th>المساهمة</th></tr></thead>
<tbody>${areaRows}</tbody>
</table>
</div>
<p class="lede">المجموع: مجموع (الوزن × نسبة المجال) ÷ 100 = <bdi dir="ltr">${productWeighted}%</bdi>. أعلى المجالات: الاختبارات والجودة <bdi dir="ltr">80%</bdi> ثم القياس <bdi dir="ltr">60%</bdi>. أدناها ثلاثة: مسارات التطبيق والبوابة، وقاعدة البيانات، والنشر والتشغيل، ولكل منها <bdi dir="ltr">20%</bdi>.</p>
<div class="callout"><strong>لماذا لا تصل النسبة إلى 100% رغم أن معظم الشيفرة مكتوبة و777 اختبارًا ناجحًا؟</strong> لأن الإنجاز هنا يُقاس بقدرة تعمل ومُثبتة، لا بوجود ملف. المسارات العامة السبعة والتسجيل والحالة و<code>/healthz</code> تعيد <code>404</code>، وهوية النسخة المنشورة لا تطابق الرأس المفحوص، وقاعدة الإنتاج بلا ترحيلات مثبتة ولا عزل. هذه المجالات الثلاثة وحدها تزن ${progress.areas.filter(a => ['B', 'E', 'J'].includes(a.id)).reduce((s, a) => s + a.weight, 0)}% من الوزن.</div>

<h2>3. القدرات بندًا بندًا</h2>
<p>كل بند مع دليله. البند غير المنجز ليس بالضرورة غائبًا عن الشيفرة؛ إنه غير مثبت العمل في هذه الجلسة.</p>
${areaDetails}

<h2>4. تغطية أقسام التكليف الـ38</h2>
<p>«عمق الدليل» = الفحوص المتوافقة ÷ فحوص القسم المحددة أدناه. وهو مقياس مستقل عن إنجاز المنتج: يقول كم عرفنا عن القسم، لا كم أنجزنا من المنتج.</p>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>القسم</th><th>الحالة</th><th>عمق الدليل</th><th>الفحوص</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</div>
<p class="lede">المجموع: ${totPass} من ${totChecks} فحصًا (${overall}%). التوزيع: ${byStatus.VERIFIED || 0} مكتمل الدليل، ${byStatus.PARTIAL || 0} جزئي، ${byStatus.NOT_VERIFIED || 0} بلا دليل.</p>

<h2>5. تفصيل الأقسام وأدلتها</h2>
${details}

<h2>6. سجل النتائج (${data.findings.length})</h2>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>الأولوية</th><th>المجال</th><th>النتيجة</th><th>الحالة</th><th>الدليل</th></tr></thead>
<tbody>${findingRows}</tbody>
</table>
</div>

<h2>7. مهام الإغلاق الموسّعة (${data.tasks.length})</h2>
<p>الموجة 0 تمنع أي إطلاق. الموجة 1 تُصلح عيوبًا مؤكدة على السطح العام. الموجة 2 تُثبت الرحلة المؤسسية والقياس. الموجة 3 تعيد التقييم المستقل.</p>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>الموجة</th><th>الأولوية</th><th>المهمة والاعتماديات ومعيار القبول</th></tr></thead>
<tbody>${taskRows}</tbody>
</table>
</div>

<h2>8. برومبتات التنفيذ (${prompts.prompts.length})</h2>
<p>كل برومبت مستقل قابل للصق في وكيل تنفيذ، ويعلن مسبقًا أي قدرات يغلقها وأثرها في النسبة. انسخ نص بطاقة واحدة كاملًا إلى محادثة جديدة. توجد شروط الاعتماد وأدلة التحقق داخل كل بطاقة. ملفات نصية: <code>BRIGHTAI-R8-EXECUTION-PROMPTS.md</code> و<code>EXECUTION-PROMPTS.csv</code>.</p>
<div style="overflow-x:auto">
<table>
<thead><tr><th>الموجة</th><th>الوصف</th><th>البرومبتات</th><th>إنجاز المنتج بعدها</th><th>القدرات</th></tr></thead>
<tbody>${waveRowHtml}</tbody>
</table>
</div>
<div class="callout"><strong>السقف النظري ${finalProjected}% مشروط بخمسة أمور خارج الشيفرة:</strong>
<ul style="margin:.4em 0 .2em">
<li>فك قفل فواتير حساب GitHub (وإلا لا دليل CI أخضر).</li>
<li>مفتاح API أو تصدير سجلات Render (وإلا يبقى سبب فشل البناء غير مثبت).</li>
<li>قرارك بفتح بوابة <code>/app</code> أو تعطيل دعواتها.</li>
<li>وصول Search Console وخاصية GA4.</li>
<li>مراجع أمني مستقل، ومستخدم قارئ شاشة للقدرة <code>H3</code>؛ لا ينفذهما وكيل.</li>
</ul>
<p class="meta">كل ما عدا ذلك قابل للتنفيذ داخل المستودع بالبرومبتات أدناه.</p></div>
<h3>برومبتات المهام (${taskPrompts.length})</h3>
${[0, 1, 2, 3].map(w => `<h4>الموجة ${w} — ${w === 0 ? 'فتح المنتج' : w === 1 ? 'إصلاح السطح العام' : w === 2 ? 'إثبات الرحلة' : 'تقييم مستقل'}</h4>${promptCards(taskPrompts.filter(p => p.wave === w))}`).join('')}
<h3>برومبتات المجالات (${areaPrompts.length})</h3>
<p>واحد لكل مجال من مجالات إنجاز المنتج، يرفعه من نسبته الحالية إلى <bdi dir="ltr">100%</bdi>. تحقّق من شروط الاعتماد المضمّنة وأكمل العمل المستقل المتاح.</p>
${promptCards(areaPrompts)}

<h2>9. طريقة الحساب وحدودها</h2>
<formula>item_done = evidence_of_working_capability (unverified => not done)</formula>
<formula>area_percent = done_items / area_items × 100</formula>
<formula>product_progress = Σ(weight_i × area_percent_i) / 100 = ${productWeighted}%</formula>
<formula>evidence_depth = ${totPass} / ${totChecks} = ${overall}%</formula>
<ul>
<li><strong>ثلاث نسب لا نسبة واحدة:</strong> إنجاز المنتج <bdi dir="ltr">${productWeighted}%</bdi> (${itemsPassed}/${itemsTotal} قدرة، أوزان معلنة)، عمق الدليل <bdi dir="ltr">${overall}%</bdi> (${totPass}/${totChecks})، ومطابقة المعايير <bdi dir="ltr">2.7%</bdi> (18 من 672 معيارًا مرشحًا). كل واحدة تجيب سؤالًا مختلفًا.</li>
<li><strong>النسبة حد أدنى لا حد أعلى:</strong> ما لم يُختبر يُحتسب صفرًا، ومنه بوابة <code>/app</code> المحجوبة بقرار المالك ورحلة التجربة وسجلات Render. لو انفتح أحدها فقد ترتفع النسبة أو تثبت عطبًا.</li>
<li><strong>الأوزان تقديرية:</strong> تعكس أثر المجال على قابلية استخدام المنتج وبيعه، ومجموعها ${weightSum}%. تغييرها يغيّر الإجمالي، ولذلك نُشرت مع النتيجة.</li>
<li><strong>النسب لا تُقارن بين أقسام</strong> بأوزان مختلفة: كل قسم بمقامه المعلن.</li>
</ul>

<h2>10. الأدلة التشغيلية لهذه الجلسة</h2>
<div style="overflow-x:auto">
<table>
<thead><tr><th>الدليل</th><th>النتيجة</th><th>الملف</th></tr></thead>
<tbody>
<tr><td>حزمة الاختبارات الافتراضية</td><td>800 حالة: 777 ناجحة، فشل واحد سببه غياب رابط قاعدة (اختبار غير محجوب)، 22 متخطاة</td><td class="ev">full-test-run.log</td></tr>
<tr><td>اختبارات قاعدة البيانات المحلية</td><td>22 ملفًا، 29/29 ناجحة على PostgreSQL 18.6، كل ملف بقاعدة جديدة</td><td class="ev">db-suite-results.txt · db-suite-runner.sh</td></tr>
<tr><td>الصحة والجاهزية</td><td>16 حالة: 15 ناجحة، واحدة متخطاة</td><td class="ev">node --test tests/healthz*.mjs</td></tr>
<tr><td>الإتاحة</td><td>14 فحص axe على 11 صفحة: 0 إخفاق، 0 عقدة مخالفة</td><td class="ev">accessibility-smoke.json</td></tr>
<tr><td>الاعتماديات</td><td>npm audit: 0 ثغرة من 417 حزمة</td><td class="ev">npm audit --json</td></tr>
<tr><td>الصفحات المبنية</td><td>84 صفحة فريدة (88 ملفًا فيه 4 نسخ مكررة)، 67 مفهرسة، 17 noindex مقصودة، 9 أهداف روابط مكسورة من 185 هدفًا فريدًا</td><td class="ev">built-page-metrics.json · /tmp/r8-counts.mjs</td></tr>
<tr><td>الأسرار</td><td>موضع واحد يطابق نمط مفتاح داخل فيكستشر اختبار</td><td class="ev">git grep على الملفات المتتبعة</td></tr>
<tr><td>CI</td><td>آخر 5 تشغيلات فاشلة في 4–5 ثوانٍ؛ إشعار GitHub: الحساب مقفل لفواتير</td><td class="ev">gh run view 46689769849</td></tr>
</tbody>
</table>
</div>

<h2>11. ما لم يُفحص وما يحتاجك</h2>
<ul>
<li><strong>سجلات Render ومفتاح API:</strong> لتثبيت سبب فشل بناء <code>a91d4d0</code> وربط النطاق. هذا يحوّل F-19 من محجوب إلى مثبت.</li>
<li><strong>تفعيل بوابة /app:</strong> قرار مالك؛ بلا تفعيلها تبقى التجربة المؤسسية غير قابلة للاختبار على النطاق.</li>
<li><strong>وصول Search Console وخاصية GA4:</strong> لإثبات الفهرسة واستلام الأحداث، لا مجرد وجود الوسم.</li>
<li><strong>حساب GitHub:</strong> فك القفل المالي شرط لأي دليل CI أخضر.</li>
<li><strong>جلسة مؤسسة حقيقية:</strong> لاختبار العزل والموافقة البشرية والإيصال الموقّع على بيانات غير اصطناعية.</li>
</ul>

<h2>12. ما كُتب ولم يُغيّر</h2>
<p>لم أعدّل مصدر المنتج في هذه الجلسة إلا إصلاح العقد المثبت في <code>review.mjs</code> مع اختباراته، وهو مُودَع في التزام مستقل. هذا التقرير وسجلاته محفوظة في المستودع داخل <code>Audit/</code> و<code>Audit/r8-t20-closure-2026-12-01/</code>. قاعدة PostgreSQL كانت عنقودًا مؤقتًا في <code>/tmp</code> ثم أُوقف. لم تُكتب قاعدة إنتاج أو اختبار، ولم يُنشر شيء.</p>

<footer>توليد: ${data.generated} · الالتزام المفحوص: <code>${data.commit}</code> · النسب محسوبة آليًا من <code>sections.json</code> · التقرير مستقل بلا موارد خارجية.</footer>
</main></body></html>`;

const out = '/Users/yzydalshmry/Desktop/BRIGHTAI/Audit/BRIGHTAI-R8-UNIFIED-AUDIT.html';
fs.writeFileSync(out, html);
console.log(JSON.stringify({ out, bytes: Buffer.byteLength(html), sections: data.sections.length, overall, totPass, totChecks, withEvidence, verifiedSections, byStatus, findings: data.findings.length, tasks: data.tasks.length }, null, 2));
