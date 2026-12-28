import fs from 'node:fs';
const pathFor = (p)=>{const rel=p==='/'?'index.html':`${p.replace(/^\//,'').replace(/\/$/,'')}/index.html`; return `dist/client/${rel}`;};
function textOf(html){
  // remove scripts/styles/nav? Keep main if present
  let h=html.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&[a-z#0-9]+;/gi,' ');
  return h.replace(/\s+/g,' ').trim();
}
function parseCsv(f){const t=fs.readFileSync(f,'utf8').replace(/^\ufeff/,'').trim().split(/\r?\n/);const h=t[0].split(',');return t.slice(1).map(l=>{const r=l.split(',');const o={};h.forEach((k,i)=>{o[k]=(r[i]||'');});return o;});}
const qw=parseCsv('Audit/SEO-MASTER/SEO-30/QUICK-WIN-REGISTER.csv');
const sc=parseCsv('Audit/SEO-MASTER/SEO-30/KEYWORD-OPPORTUNITY-SCORECARD.csv').filter(r=>['P0','P1'].includes(r.opportunity_class));
const rows=[...qw.map(r=>({source:'QW',page:r.current_owner_path,query:r.query})),...sc.map(r=>({source:r.opportunity_class,page:r.owning_page_path,query:r.keyword}))];
const seen=new Set(); const uniq=[];
for(const r of rows){const k=r.page+'||'+r.query;if(seen.has(k))continue;seen.add(k);uniq.push(r);}
const cache={};
function get(p){if(!cache[p]){const f=pathFor(p);if(!fs.existsSync(f))return null;const html=fs.readFileSync(f,'utf8');cache[p]={html,txt:textOf(html),title:(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||''};}return cache[p];}
let covered=0,partial=0,missing=0;const mrows=[];
for(const r of uniq){const d=get(r.page);const q=r.query.toLowerCase().replace(/\s+/g,' ').trim();const words=q.split(' ').filter(w=>w.length>2);
 if(!d){mrows.push({...r,status:'OWNER_NOT_FOUND'});missing++;continue;}
 const t=d.txt.toLowerCase(); const inTitle=d.title.toLowerCase().includes(q);
 let kind='MISSING';
 if(t.includes(q)) kind='EXACT_TEXT'; else {
   const present=words.filter(w=>t.includes(w));
   if(words.length && present.length>=Math.ceil(words.length*0.6)) kind='PARTIAL_TERMS';
 }
 if(kind==='EXACT_TEXT'){covered++;} else if(kind==='PARTIAL_TERMS'){partial++;} else {missing++;}
 mrows.push({...r,kind,inTitle,words:words.length,title:d.title.slice(0,80)});
}
console.log('unique entries',uniq.length,'exact',covered,'partial',partial,'missing',missing);
for(const m of mrows.filter(x=>x.kind!=='EXACT_TEXT')) console.log(m.source,'|',m.page,'|',m.query,'|',m.kind,m.inTitle?'TITLE':'','|',m.title);
fs.writeFileSync('Audit/SEO-MASTER/SEO-31/raw/QUERY-COVERAGE-LOCAL.json',JSON.stringify(mrows,null,1));
