"""Build the standalone Arabic SEO-09.1 report from the local acceptance artifacts."""
import csv
import json
from pathlib import Path

root = Path('Audit/SEO-MASTER/SEO-09')


def load(name):
    return json.loads((root / name).read_text())


before = load('FULL-SITE-LINK-GRAPH-BEFORE.json')
after = load('FULL-SITE-LINK-GRAPH-AFTER.json')
with (root / 'INTERNAL-PAGERANK-SIMULATION.csv').open() as source:
    metrics = list(csv.DictReader(source))
with (root / 'SEMANTIC-LINK-RELEVANCE.csv').open() as source:
    semantic = {
        (row['source'], row['target'], row['anchor']): row['relevance']
        for row in csv.DictReader(source)
    }
opportunities = load('LINK-OPPORTUNITIES-ENGINE-RESULTS.json')
acceptance = load('SEO-09-FINAL-ACCEPTANCE.json')
data = {
    'before': before['summary'],
    'after': after['summary'],
    'pages': after['pages'],
    'metrics': metrics,
    'edges': [{
        key: edge[key] for key in ('source', 'target', 'anchor', 'template', 'placement')
    } | {'relevance': semantic.get((edge['source'], edge['target'], edge['anchor']), '')}
        for edge in after['edges']],
    'opportunities': [{
        key: row[key] for key in ('source', 'target', 'anchor', 'reason', 'priority', 'decision')
    } for row in opportunities['implemented'] + opportunities['opportunities']],
    'acceptance': acceptance,
}

template = '''<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>شبكة سلطة الروابط الداخلية | BRIGHT AI</title>
<style>
:root{font-family:system-ui,sans-serif;color:#142625;background:#f1f5f2;line-height:1.65}
body{margin:0}main{max-width:1320px;margin:auto;padding:clamp(16px,4vw,48px)}
header,.panel{background:#fff;border:1px solid #c9d8d0;border-radius:12px;padding:clamp(14px,2vw,26px);margin-bottom:16px}
h1,h2,p{margin-block:0 10px}h1{line-height:1.25}
.stats,.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:12px;margin-block:14px}
.stat{background:#e7f2ec;border-radius:8px;padding:12px}.stat strong{display:block;font-size:1.35rem}
label{display:grid;gap:4px}input,select,button{font:inherit;padding:6px;border:1px solid #6a8177;border-radius:6px;background:#fff;color:#142625;min-width:0}
a{color:#125845}button{cursor:pointer}a:focus-visible,:is(button,input,select):focus-visible{outline:3px solid #125845;outline-offset:3px}
svg{display:block;width:100%;max-height:420px;background:#edf5ef;border-radius:8px}.key{fill:#0b6750}.default{fill:#64766e}.line{stroke:#81988a;stroke-opacity:.32}
.scroll{overflow:auto;max-height:440px}table{width:100%;border-collapse:collapse}th,td{padding:8px;text-align:start;border-bottom:1px solid #d7e3dc;overflow-wrap:anywhere}
th{background:#e7f2ec;position:sticky;top:0}bdi{unicode-bidi:isolate}li{margin-block:6px}small{color:#40564d}
</style></head><body><main>
<header><h1>شبكة الروابط الداخلية</h1><p>مقارنة بناء محلي قبل SEO‑09 وبعد SEO‑09.1. درجات السلطة محاكاة داخلية.</p><div id="stats" class="stats"></div></header>
<section class="panel"><h2>استكشف الشبكة والفرص</h2><div class="filters">
<label>بحث بالمسار أو النص<input id="search" type="search"></label>
<label>المنتج<select id="product"><option value="">كل المنتجات</option></select></label>
<label>المجموعة الموضوعية<select id="topic"><option value="">كل المجموعات</option></select></label>
<label>نوع الرابط<select id="view"><option value="all">كل الروابط</option><option value="contextual">تحريري سياقي</option><option value="template">التنقل والقوالب</option></select></label>
<label>عرض<select id="scope"><option value="links">الروابط</option><option value="options">الفرص</option></select></label>
<label>أولوية الفرصة<select id="priority"><option value="">كل الأولويات</option><option>HIGH</option><option>MEDIUM</option><option>LOW</option></select></label></div>
<svg id="graph" viewBox="0 0 920 410" role="img" aria-label="العلاقات بين الصفحات المطابقة. العقد الخضراء للمنتجات الخمسة. الجدول التالي يعرض المسارات"></svg>
<p><small>اختر مسارًا من الجدول للتركيز عليه. الأخضر يشير إلى صفحات المنتجات.</small></p>
<p id="count" role="status"></p><div class="scroll" tabindex="0" role="region" aria-label="نتائج التصفية"><table><thead><tr><th scope="col">المصدر</th><th scope="col">الوجهة</th><th scope="col">المرساة</th><th scope="col">التقييم</th></tr></thead><tbody id="rows"></tbody></table></div></section>
<section class="panel"><h2>السلطة والعمق وتنوع المراسي</h2><div class="scroll" tabindex="0" role="region" aria-label="مقارنة المقاييس"><table><thead><tr><th scope="col">الصفحة</th><th scope="col">السلطة السياقية قبل ← بعد (%)</th><th scope="col">عمق النقر قبل ← بعد</th><th scope="col">المراسي الفريدة</th></tr></thead><tbody id="metrics"></tbody></table></div></section>
<section class="panel"><h2>القبول ومصادر الأدلة</h2><p id="status"></p><ul id="checks"></ul>
<p><a href="EVIDENCE-INDEX.json">فهرس الأدلة والبصمات</a> · <a href="SEO-09.1-REQUIREMENTS-TRACEABILITY.csv">مصفوفة المتطلبات</a> · <a href="VISUAL-REGRESSION-RESULTS.json">نتائج المتصفح</a></p></section>
</main><script id="evidence" type="application/json">__DATA__</script>
<script>
const d=JSON.parse(document.querySelector('#evidence').textContent);
const all=id=>document.getElementById(id);
const products=['firewall','risk-engine','human-gate','ledger','secure-chat'];
const productName=path=>d.pages[path]?.product;
for(const product of products) all('product').add(new Option(product,product));
for(const topic of [...new Set(Object.values(d.pages).map(page=>page.topic))].sort()) all('topic').add(new Option(topic,topic));
function make(tag,value,parent){const e=document.createElement(tag);e.textContent=value;parent.append(e);return e}
function cell(row,value,path){const td=make('td','',row);if(!path){make('bdi',value,td);return}const button=make('button',value,td);button.dir='ltr';button.onclick=()=>{all('search').value=path;render();all('search').focus()}}
for(const [key,label] of [['pages','الصفحات'],['edges','روابط الشبكة الكاملة'],['contextual','روابط سياقية']]){
 const card=make('div',label,all('stats'));card.className='stat';make('strong',d.before[key]+' ← '+d.after[key],card);
}
function svg(tag,attrs,parent){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attrs))e.setAttribute(key,value);parent.append(e);return e}
function draw(rows){
 const graph=all('graph');graph.replaceChildren();
 const nodes=[...new Set(rows.flatMap(row=>[row.source,row.target]))];
 const locations=new Map(nodes.map((path,i)=>{
  const angle=i*2*Math.PI/Math.max(1,nodes.length);return [path,[460+Math.cos(angle)*398,205+Math.sin(angle)*170]];
 }));
 for(const row of rows){const [x1,y1]=locations.get(row.source),[x2,y2]=locations.get(row.target);svg('line',{x1,y1,x2,y2,class:'line'},graph)}
 for(const [path,[cx,cy]] of locations){const key=products.some(p=>path==='/products/'+p+'/');const circle=svg('circle',{cx,cy,r:key?8:4,class:key?'key':'default'},graph);svg('title',{},circle).textContent=path}
}
function render(){
 const query=all('search').value.trim().toLowerCase(), product=all('product').value, topic=all('topic').value;
 const view=all('view').value, options=all('scope').value==='options', priority=all('priority').value;
 const match=path=>(!topic||d.pages[path]?.topic===topic)&&(!product||productName(path)===product||path==='/products/'+product+'/');
 const rows=(options?d.opportunities:d.edges).filter(row=>(match(row.source)||match(row.target))&&
   (!query||[row.source,row.target,row.anchor].some(value=>String(value).toLowerCase().includes(query)))&&
   (options?(!priority||row.priority===priority):view==='all'||row.template===(view==='template')));
 const limited=rows.slice(0,220);
 all('count').textContent=rows.length+' نتيجة'+(rows.length>limited.length?' · يظهر أول '+limited.length:'');
 all('rows').replaceChildren();
 for(const row of limited){const tr=make('tr','',all('rows'));cell(tr,row.source,row.source);cell(tr,row.target,row.target);cell(tr,row.anchor||'—');cell(tr,options?[row.priority,row.decision,row.reason].join(' · '):(row.relevance||row.placement))}
 draw(limited);
 all('metrics').replaceChildren();
 for(const row of d.metrics.filter(row=>match(row.path)&&(!query||row.path.includes(query)))){
  const tr=make('tr','',all('metrics'));cell(tr,row.path,row.path);
  cell(tr,(Number(row.contextualBefore)*100).toFixed(3)+' ← '+(Number(row.contextualAfter)*100).toFixed(3));
  cell(tr,(row.depthBefore||'—')+' ← '+(row.depthAfter||'—'));cell(tr,row.distinctAnchors);
 }
}
for(const id of ['search','product','topic','view','scope','priority'])all(id).addEventListener('input',render);
all('status').textContent=d.acceptance.status;
for(const row of d.acceptance.criteria)make('li',row.id+' · '+row.status+' · '+row.requirement,all('checks'));
render();
</script></body></html>'''
payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
(root / 'SEO-09-INTERACTIVE-REPORT.html').write_text(template.replace('__DATA__', payload))
