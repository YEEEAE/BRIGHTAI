import fs from 'node:fs';
const batches=['A','B','C'].map(b=>JSON.parse(fs.readFileSync(`raw/SERP-RAW-BATCH-${b}.json`,'utf8')));
const results=batches.flatMap(b=>b.results);
const domainCount={}; const urlCount={}; const urlMeta={};
for(const r of results){ for(const p of (r.positions||[])){
  let host=''; try{host=new URL(p.url).hostname.replace(/^www\./,'');}catch{}
  domainCount[host]=(domainCount[host]||0)+1;
  urlCount[p.url]=(urlCount[p.url]||0)+1;
  urlMeta[p.url]={title:p.title,query:r.query,pos:p.p};
}}
const topDomains=Object.entries(domainCount).sort((a,b)=>b[1]-a[1]);
const topUrls=Object.entries(urlCount).sort((a,b)=>b[1]-a[1]);
console.log('queries',results.length,'unique urls',topUrls.length,'unique domains',topDomains.length);
console.log('TOP DOMAINS:'); console.log(topDomains.slice(0,40).map(([d,c])=>`${c} ${d}`).join('\n'));
const skip=/youtube\.com|facebook\.com|instagram\.com|play\.google\.com|x\.com|twitter\.com|apps\.apple|policies\.google/;
const candidates=topUrls.filter(([u])=>!skip.test(u)&&!u.includes('brightai.live')).map(([u,c])=>({url:u,count:c,...urlMeta[u]}));
console.log('CANDIDATES',candidates.length);
fs.writeFileSync('raw/COMPETITOR-URL-CANDIDATES.json',JSON.stringify({generated:new Date().toISOString(),queries:results.map(r=>r.query),domainCount,urlCount,candidates},null,1));
