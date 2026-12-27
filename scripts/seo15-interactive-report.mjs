import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = process.argv[2];
if (!output) throw new Error('Usage: node scripts/seo15-interactive-report.mjs OUTPUT_DIR');
const json = name => JSON.parse(readFileSync(join(output, name), 'utf8'));
const escape = value => String(value ?? '').replace(/[&<>"']/gu, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const map = json('MASTER-TOPICAL-AUTHORITY-MAP.json');
const baseline = json('BASELINE-FREEZE.json');
const { products: productMap } = json('ALL-PRODUCT-AUTHORITY-IMPACT.json');
const before = Object.fromEntries(Object.entries(productMap).map(([path, row]) => [path, {
  editorialSources: Array(row.editorialSources.before).fill({}), uniqueAnchors: Array(row.uniqueAnchors.before).fill({}),
}]));
const after = Object.entries(productMap).map(([path, row]) => ({
  path, editorialSources: Array(row.editorialSources.after).fill({}), uniqueAnchors: Array(row.uniqueAnchors.after).fill({}),
  contextual: row.contextualPct.after / 100,
}));
const content = json('CONTENT-QUALITY-BEFORE-AFTER.json');
const topical = json('TOPICAL-QUALITY-GATE-RESULTS.json');
const status = json('SEO-15-ACCEPTANCE.json');
const route = (owner, section) => `${owner}${section ? '#' + section.replace(/^#/u, '') : ''}`;
const pageLink = (path, name = path) => /^\/(?!\/)/u.test(path ?? '')
  ? `<a href="${escape('https://brightai.live' + path)}">${escape(name)}</a>`
  : escape(name);
const products = after.map(product => {
  const old = before[product.path];
  return `<tr><th scope="row">${pageLink(product.path)}</th><td>${old.editorialSources.length} ← ${product.editorialSources.length}</td>
    <td>${old.uniqueAnchors.length} ← ${product.uniqueAnchors.length}</td>
    <td dir="ltr">${(old.contextual * 100).toFixed(4)}% → ${(product.contextual * 100).toFixed(4)}%</td></tr>`;
}).join('');
const pillars = map.pillars.map(pillar => `<article class="pillar" data-item>
  <h3>${escape(pillar.topic)}</h3><p>${pageLink(route(pillar.owner, pillar.section))}</p>
  <details><summary>عرض مجالات التغطية (${pillar.clusters?.length ?? 0})</summary>
  <ul>${(pillar.clusters ?? []).map(cluster => `<li><strong>${escape(cluster.topic)}</strong> —
    ${pageLink(route(cluster.owner, cluster.section))} <small>${escape(cluster.intent)}</small></li>`).join('')}</ul>
  </details></article>`).join('');
const changes = content.pages.map(row => `<tr data-item><th scope="row">${pageLink(row.path)}</th>
  <td>${escape(row.priority)}</td><td>${escape(row.gap)}</td><td>${escape(row.gain)}</td></tr>`).join('');
const checks = status.criteria.map(row => `<tr data-item><th scope="row">${escape(row.id)}</th><td>${escape(row.status)}</td>
  <td>${escape(row.label)}</td><td>${escape(row.note)}</td></tr>`).join('');
const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>SEO‑15 | شبكة المعرفة العربية — BRIGHT AI</title>
<style>
  :root{color-scheme:light dark;--bg:#f5f6f3;--panel:#fff;--text:#172823;--muted:#425852;--line:#c8d5cc;--accent:#00634e}
  @media(prefers-color-scheme:dark){:root{--bg:#101815;--panel:#19231e;--text:#edf8ef;--muted:#b6c9bd;--line:#42584b;--accent:#8fe0bd}}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:1rem/1.7 system-ui,sans-serif}
  main{max-inline-size:74rem;padding:clamp(1rem,4vw,3rem);margin-inline:auto}header{border-block-end:1px solid var(--line);padding-block-end:1.5rem}
  h1{font-size:clamp(2rem,5vw,4rem);line-height:1.15;margin-block:.3em}h2{margin-block:2.4rem .8rem}h3{margin-block:0 .4rem}
  nav,.stats,.grid{display:flex;gap:1rem;flex-wrap:wrap}nav{padding-block:1rem}
  .stat,.pillar{min-inline-size:0;border:1px solid var(--line);background:var(--panel);padding:1rem;border-radius:.6rem}
  .stat{flex:1 1 10rem}.stat strong{display:block;font-size:1.5rem}.pillar{flex:1 1 20rem}
  a{color:var(--accent);text-underline-offset:.15em}a,td,th{overflow-wrap:anywhere}
  label,summary{font-weight:650}summary{cursor:pointer}input{display:block;width:min(100%,32rem);margin-block:.3rem .8rem;
  padding:.65rem;font:inherit;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:.4rem}
  .table{overflow:auto;border:1px solid var(--line);border-radius:.6rem}table{width:100%;border-collapse:collapse;background:var(--panel)}
  th,td{text-align:start;padding:.6rem;border-block-end:1px solid var(--line);vertical-align:top}thead{background:var(--bg)}
  :focus-visible{outline:2px solid var(--accent);outline-offset:.2rem}small,.muted{color:var(--muted)}[hidden]{display:none!important}
</style></head>
<body><main><header><bdi>BRIGHT AI / SEO‑15</bdi><h1>شبكة المعرفة العربية</h1>
<p>تقرير عمل محلي. الروابط تشير إلى العناوين العامة المستهدفة؛ قد يختلف المنشور عن نسخة التحقق.</p>
<nav aria-label="أقسام التقرير"><a href="#topics">المحاور</a><a href="#gaps">الفجوات</a><a href="#products">المنتجات</a><a href="#acceptance">القبول</a></nav>
<div class="stats"><div class="stat"><strong>${escape(baseline.seoVerify.routes)}</strong>صفحة في خط الأساس</div>
<div class="stat"><strong>${escape(topical.pages)}</strong>صفحة في البناء النهائي</div>
<div class="stat"><strong>${map.pillars.length}</strong>محاور بملكية معلنة</div>
<div class="stat"><strong>${escape(status.gates.LOCAL_VERIFICATION_STATUS)}</strong>التحقق المحلي</div></div></header>
<section id="topics"><h2>المحاور ومجموعات المحتوى</h2>
<p class="muted">افتح المحور لرؤية محتواه المالك. البحث يرشّح عناصر المحاور والفجوات ومعايير القبول.</p>
<label for="filter">ابحث باسم الموضوع أو المسار أو المعيار</label><input id="filter" type="search" autocomplete="off">
<p id="count" role="status"></p><div class="grid">${pillars}</div></section>
<section id="gaps"><h2>فجوات عولجت في الصفحات الحالية</h2>
<div class="table" role="region" aria-label="جدول الفجوات"><table><thead><tr><th scope="col">الصفحة</th><th scope="col">الأولوية التحريرية</th><th scope="col">الفجوة</th><th scope="col">المعلومة المضافة</th></tr></thead><tbody>${changes}</tbody></table></div></section>
<section id="products"><h2>أثر الربط على المنتجات الخمسة</h2><p class="muted">من قبل إلى بعد؛ الحصة محاكاة للربط الداخلي وليست قياسًا للترتيب أو للروابط الخارجية.</p>
<div class="table" role="region" aria-label="جدول المنتجات"><table><thead><tr><th scope="col">المنتج</th><th scope="col">المصادر التحريرية</th><th scope="col">المراسي</th><th scope="col">الحصة السياقية</th></tr></thead><tbody>${products}</tbody></table></div></section>
<section id="acceptance"><h2>حالة معايير القبول</h2><p><a href="SEO-15-ACCEPTANCE.json">سجل القبول والأدلة</a> · <a href="SITEWIDE-CONTENT-INVENTORY.csv">جرد الصفحات</a> · <a href="MASTER-TOPICAL-AUTHORITY-MAP.json">الخريطة بصيغة JSON</a></p>
<div class="table" role="region" aria-label="جدول القبول"><table><thead><tr><th scope="col">المعرف</th><th scope="col">الحالة</th><th scope="col">المعيار</th><th scope="col">التفسير</th></tr></thead><tbody>${checks}</tbody></table></div></section>
</main><script>
 const input = document.querySelector('#filter');
 const count = document.querySelector('#count');
 const items = Array.from(document.querySelectorAll('[data-item]'));
 const normalize = value => value.normalize('NFKC').toLowerCase().trim();
 input.addEventListener('input', () => {
   const query = normalize(input.value);
   for (const item of items) item.hidden = !normalize(item.textContent).includes(query);
   const visible = items.filter(item => !item.hidden).length;
   count.textContent = query ? (visible ? \`العناصر المطابقة: \${visible}\` : 'لا توجد عناصر مطابقة.') : '';
 });
</script></body></html>`;
writeFileSync(join(output, 'SEO-15-INTERACTIVE-REPORT.html'), html + '\n');
