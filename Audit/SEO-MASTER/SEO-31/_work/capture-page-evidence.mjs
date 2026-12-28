import fs from 'node:fs';
import crypto from 'node:crypto';
const phase = process.argv[2] || 'BEFORE';
const out = process.argv[3] || `Audit/SEO-MASTER/SEO-31/raw/${phase}-EVIDENCE.json`;
const sitemap = fs.readFileSync('dist/client/sitemap-0.xml','utf8');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
const decode = s=>s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,'\'').replace(/&nbsp;/g,' ').replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCharCode(parseInt(x,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n));
const text = h=>decode(h.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim();
function cap(url){
  const p=new URL(url).pathname;
  const rel=p==='/'?'index.html':`${p.replace(/^\//,'').replace(/\/$/,'')}/index.html`;
  const f=`dist/client/${rel}`;
  const html=fs.readFileSync(f,'utf8');
  const grab=re=>{const m=html.match(re);return m?decode(m[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()):null;};
  const mainMatch=html.match(/<main[\s\S]*?<\/main>/i);
  const main=mainMatch?mainMatch[0]:html;
  const mainText=text(main);
  const headings=[...main.matchAll(/<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi)].map(m=>({level:+m[1][1],text:decode(m[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())}));
  const links=[...new Set([...main.matchAll(/<a[^>]+href=["']([^"']+)["']/gi)].map(m=>m[1]))];
  const internal=links.filter(h=>h.startsWith('/')||h.startsWith('https://brightai.live'));
  const ldTypes=[];
  for(const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{const j=JSON.parse(m[1]); const arr=Array.isArray(j)?j:[j]; for(const o of arr){ if(o['@graph']) o['@graph'].forEach(n=>ldTypes.push(n['@type'])); else if(o['@type']) ldTypes.push(o['@type']); }}catch{}
  }
  return {url,path:p,title:grab(/<title[^>]*>([\s\S]*?)<\/title>/i),description:(html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)||[])[1]||null,canonical:(html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i)||[])[1]||null,robots:(html.match(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i)||[])[1]||null,htmlBytes:Buffer.byteLength(html),htmlSha256:crypto.createHash('sha256').update(html).digest('hex'),mainWords:mainText.split(/\s+/).filter(Boolean).length,mainChars:mainText.length,mainSha256:crypto.createHash('sha256').update(mainText).digest('hex'),headings,internalLinksCount:internal.length,internalLinks:internal.slice(0,120),jsonLdTypes:[...new Set(ldTypes)],faqCount:(mainText.match(/\?/g)||[]).length};
}
const pages=urls.map(cap);
fs.writeFileSync(out,JSON.stringify({phase,capturedAt:new Date().toISOString(),source:'local production build dist/client (sitemap-0.xml)',count:pages.length,pages},null,1));
console.log(phase,out,pages.length,'pages');
