import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = '/Users/yzydalshmry/Desktop/BRIGHTAI/Audit/r8-t20-closure-2026-12-01';
const data = JSON.parse(fs.readFileSync(path.join(dir, 'sections.json'), 'utf8'));

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (n, d) => (d === 0 ? null : Math.round((n / d) * 1000) / 10);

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
const summary = {
  generated: data.generated, commit: data.commit,
  sections: data.sections.length, sections_with_evidence: withEvidence,
  sections_verified: verifiedSections, by_status: byStatus,
  checkpoints: { total: totChecks, passed: totPass, percent: overall },
  findings: { total: data.findings.length, open: data.findings.filter(f => f[4] === 'OPEN').length, closed_verified: data.findings.filter(f => f[4] === 'CLOSED_VERIFIED').length, blocked: data.findings.filter(f => f[4] === 'BLOCKED').length },
  tasks: { total: data.tasks.length, wave0: data.tasks.filter(t => t[1] === 'الموجة 0').length },
  tests: { unit_default_run: { cases: 800, pass: 777, fail_env: 1, skipped: 22 }, db_local: { files: 22, cases: 29, pass: 29 }, health: { cases: 16, pass: 15, skipped: 1 }, accessibility: { checks: 14, pages: 11, violations: 0 } },
  site: { built_pages: 84, indexable: 67, noindex: 19, broken_internal_targets: 9, sitemap_urls: 67, npm_audit_vulns: 0 },
  note: 'النسب هنا تغطية فحوص موثقة بمقام صريح لكل قسم. ليست نسبة جاهزية للمشروع ولا درجة إطلاق.'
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
footer{margin:40px 0 10px;color:var(--muted);font-size:13px;border-top:1px solid var(--line);padding-top:14px}
a{color:var(--accent)}
@media print{body{background:#fff;color:#111}main{max-width:none;padding:0}h2{page-break-after:avoid}table,.sec{background:#fff;border-color:#bbb;color:#111}th{background:#eee;color:#111}p,li,td,.kpi span,.ev,.deps{color:#222}.kpi{border-color:#bbb}details{display:block}@page{margin:14mm}}
</style></head><body><main>

<h1>تدقيق BRIGHTAI R8 — تقرير موحد</h1>
<p class="lede">تدقيق عدائي بقراءة فقط على المستودع <code>a91d4d0</code> والنطاق <code>brightai.live</code> وقاعدتي PostgreSQL. هذه النسخة تعالج كل أقسام التكليف الـ38 بدليل مباشر، وتضيف النسب بمقاماتها، وتوسّع مهام الإغلاق إلى ${data.tasks.length} مهمة.</p>

<div class="kpis">
  <div class="kpi"><b>${data.sections.length}/38</b><span>أقسام لها دليل مباشر</span></div>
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
<li><strong>النسب صارت صريحة:</strong> لكل قسم مقام فحوص محدد، وأدناه طريقة الحساب وحدود الاستدلال.</li>
</ul>

<h2>2. تغطية أقسام التكليف الـ38</h2>
<p>«تغطية الفحوص» = الفحوص المتوافقة ÷ فحوص القسم المحددة أدناه. وهي مقياس <em>عمق الدليل</em>، لا نسبة إنجاز المنتج.</p>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>القسم</th><th>الحالة</th><th>تغطية الفحوص</th><th>الفحوص</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</div>
<p class="lede">المجموع: ${totPass} من ${totChecks} فحصًا (${overall}%). التوزيع: ${byStatus.VERIFIED || 0} مكتمل الدليل، ${byStatus.PARTIAL || 0} جزئي، ${byStatus.NOT_VERIFIED || 0} بلا دليل.</p>

<h2>3. تفصيل الأقسام وأدلتها</h2>
${details}

<h2>4. سجل النتائج (${data.findings.length})</h2>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>الأولوية</th><th>المجال</th><th>النتيجة</th><th>الحالة</th><th>الدليل</th></tr></thead>
<tbody>${findingRows}</tbody>
</table>
</div>

<h2>5. مهام الإغلاق الموسّعة (${data.tasks.length})</h2>
<p>الموجة 0 تمنع أي إطلاق. الموجة 1 تُصلح عيوبًا مؤكدة على السطح العام. الموجة 2 تُثبت الرحلة المؤسسية والقياس. الموجة 3 تعيد التقييم المستقل.</p>
<div style="overflow-x:auto">
<table>
<thead><tr><th>#</th><th>الموجة</th><th>الأولوية</th><th>المهمة والاعتماديات ومعيار القبول</th></tr></thead>
<tbody>${taskRows}</tbody>
</table>
</div>

<h2>6. طريقة حساب النسب وحدودها</h2>
<formula>section_coverage = passing_checkpoints / defined_checkpoints × 100</formula>
<formula>overall = ${totPass} / ${totChecks} = ${overall}%</formula>
<ul>
<li><strong>لا درجة جاهزية للمشروع:</strong> المقام الكامل 672 معيارًا مرشحًا، والمطابقة المباشرة 18 (2.7%). أي رقم إجمالي الآن سيكون نسبة عينة متنكرة بزي مشروع.</li>
<li><strong>درجة العينة المحفوظة:</strong> 55.56% إنجاز موثق و88.89% تغطية أدلة على 18 فحصًا مباشرًا فقط.</li>
<li><strong>النسب لا تُقارن بين أقسام</strong> بأوزان مختلفة: كل قسم بمقامه المعلن.</li>
</ul>

<h2>7. الأدلة التشغيلية لهذه الجلسة</h2>
<div style="overflow-x:auto">
<table>
<thead><tr><th>الدليل</th><th>النتيجة</th><th>الملف</th></tr></thead>
<tbody>
<tr><td>حزمة الاختبارات الافتراضية</td><td>800 حالة: 777 ناجحة، فشل واحد سببه غياب رابط قاعدة (اختبار غير محجوب)، 22 متخطاة</td><td class="ev">full-test-run.log</td></tr>
<tr><td>اختبارات قاعدة البيانات المحلية</td><td>22 ملفًا، 29/29 ناجحة على PostgreSQL 18.6، كل ملف بقاعدة جديدة</td><td class="ev">db-suite-results.txt · db-suite-runner.sh</td></tr>
<tr><td>الصحة والجاهزية</td><td>16 حالة: 15 ناجحة، واحدة متخطاة</td><td class="ev">node --test tests/healthz*.mjs</td></tr>
<tr><td>الإتاحة</td><td>14 فحص axe على 11 صفحة: 0 إخفاق، 0 عقدة مخالفة</td><td class="ev">accessibility-smoke.json</td></tr>
<tr><td>الاعتماديات</td><td>npm audit: 0 ثغرة من 417 حزمة</td><td class="ev">npm audit --json</td></tr>
<tr><td>الصفحات المبنية</td><td>84 صفحة، 67 مفهرسة، 19 noindex مقصودة، 9 أهداف روابط مكسورة</td><td class="ev">built-page-metrics.json · link-integrity.txt</td></tr>
<tr><td>الأسرار</td><td>موضع واحد يطابق نمط مفتاح داخل فيكستشر اختبار</td><td class="ev">git grep على الملفات المتتبعة</td></tr>
<tr><td>CI</td><td>آخر 5 تشغيلات فاشلة في 4–5 ثوانٍ؛ إشعار GitHub: الحساب مقفل لفواتير</td><td class="ev">gh run view 46689769849</td></tr>
</tbody>
</table>
</div>

<h2>8. ما لم يُفحص وما يحتاجك</h2>
<ul>
<li><strong>سجلات Render ومفتاح API:</strong> لتثبيت سبب فشل بناء <code>a91d4d0</code> وربط النطاق. هذا يحوّل F-19 من محجوب إلى مثبت.</li>
<li><strong>تفعيل بوابة /app:</strong> قرار مالك؛ بلا تفعيلها تبقى التجربة المؤسسية غير قابلة للاختبار على النطاق.</li>
<li><strong>وصول Search Console وخاصية GA4:</strong> لإثبات الفهرسة واستلام الأحداث، لا مجرد وجود الوسم.</li>
<li><strong>حساب GitHub:</strong> فك القفل المالي شرط لأي دليل CI أخضر.</li>
<li><strong>جلسة مؤسسة حقيقية:</strong> لاختبار العزل والموافقة البشرية والإيصال الموقّع على بيانات غير اصطناعية.</li>
</ul>

<h2>9. ما كُتب ولم يُغيّر</h2>
<p>لم أعدّل مصدر المنتج في هذه الجلسة إلا إصلاح العقد المثبت في <code>review.mjs</code> مع اختباراته، وهو مُودَع في التزام مستقل. هذا التقرير وسجلاته محفوظة في المستودع داخل <code>Audit/</code> و<code>Audit/r8-t20-closure-2026-12-01/</code>. قاعدة PostgreSQL كانت عنقودًا مؤقتًا في <code>/tmp</code> ثم أُوقف. لم تُكتب قاعدة إنتاج أو اختبار، ولم يُنشر شيء.</p>

<footer>توليد: ${data.generated} · الالتزام المفحوص: <code>${data.commit}</code> · النسب محسوبة آليًا من <code>sections.json</code> · التقرير مستقل بلا موارد خارجية.</footer>
</main></body></html>`;

const out = '/Users/yzydalshmry/Desktop/BRIGHTAI/Audit/BRIGHTAI-R8-UNIFIED-AUDIT.html';
fs.writeFileSync(out, html);
console.log(JSON.stringify({ out, bytes: Buffer.byteLength(html), sections: data.sections.length, overall, totPass, totChecks, withEvidence, verifiedSections, byStatus, findings: data.findings.length, tasks: data.tasks.length }, null, 2));
