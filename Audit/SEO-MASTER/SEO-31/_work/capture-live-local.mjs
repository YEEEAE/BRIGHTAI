import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
const outDir = 'Audit/SEO-MASTER/SEO-31/raw';
const sitemap = fs.readFileSync('dist/client/sitemap-0.xml','utf8');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
const localPathFor = (u)=>{ const p=new URL(u).pathname; const rel = p==='/' ? 'index.html' : `${p.replace(/^\//,'').replace(/\/$/,'')}/index.html`; return path.join('dist/client', rel); };
function extract(html){
  const t=(re)=>{const m=html.match(re);return m?m[1].trim():null;};
  const bytes=Buffer.byteLength(html);
  const title=t(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const desc=t(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || t(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i);
  const canonical=t(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i);
  const robots=t(/<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i);
  const h1=[...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map(m=>m[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
  const h2=[...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map(m=>m[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
  const ld=[...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].length;
  return {bytes,title,description:desc,canonical,robots,h1,h1_count:h1.length,h2_count:h2.length,h2_head:h2.slice(0,10),jsonld_blocks:ld,sha256:crypto.createHash('sha256').update(html).digest('hex')};
}
const local=[];
for(const u of urls){
  const f=localPathFor(u);
  if(fs.existsSync(f)){ const html=fs.readFileSync(f,'utf8'); local.push({url:u,exists:true,...extract(html)}); }
  else local.push({url:u,exists:false});
}
async function liveOne(u){
  try{
    const res=await fetch(u,{redirect:'manual',headers:{'user-agent':'BRIGHTAI-SEO-31-Audit/1.0 (local research; contact via site)'}});
    const txt=await res.text();
    return {url:u,status:res.status,location:res.headers.get('location'),contentType:res.headers.get('content-type'),...extract(txt)};
  }catch(e){ return {url:u,error:String(e).slice(0,200)}; }
}
const live=[]; let i=0;
async function worker(){ while(i<urls.length){ const u=urls[i++]; live.push(await liveOne(u)); } }
await Promise.all(Array.from({length:6},worker));
fs.writeFileSync(`${outDir}/LOCAL-BUILD-BASELINE.json`,JSON.stringify({generated:new Date().toISOString(),source:'dist/client/sitemap-0.xml',count:local.length,pages:local},null,1));
fs.writeFileSync(`${outDir}/LIVE-PRODUCTION-BASELINE.json`,JSON.stringify({generated:new Date().toISOString(),source:'fetch live sitemap URLs',count:live.length,pages:live},null,1));
const lOk=local.filter(p=>p.exists).length;
const liveOk=live.filter(p=>p.status===200).length;
console.log('Url',urls.length,'localExist',lOk,'live200',liveOk,'liveErrors',live.filter(p=>p.status!==200).map(p=>p.url+'::'+p.error+'::'+p.status).slice(0,10));
