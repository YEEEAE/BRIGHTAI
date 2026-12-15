import { handleRequest } from '../../cloudflare/workers/ga4-injector/index.mjs';
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { labEntryPaths as paths, labEntryForPath } from '../../src/shared/lab-routes.mjs';
import { sitemapPaths, publicSite } from '../../src/server/seo/page-registry.mjs';
import manifest from '../../redirects.json' with {type:'json'};
const save=(name,data)=>writeFileSync(new URL(name+'.json', import.meta.url),JSON.stringify(data,null,2)+'\n');
const dir=mkdtempSync('/tmp/lab-check-');
const key=dir+'/key', cert=dir+'/cert';
execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-days','1','-keyout',key,'-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
const id='12345678-1234-4123-8123-123456789abc';
const provider=createServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
  const token=req.headers.cookie?.split('=')[1];
  res.writeHead(token==='down'?503:!token||token==='invalid'?401:200,{'Content-Type':'application/json'});
  res.end(!token||token==='invalid'?'null':JSON.stringify({user:{id,emailVerified:true,email:'fixture@example.test'},session:{userId:id,id,createdAt:new Date(),expiresAt:new Date(Date.now()+(token==='expired'?-60000:60000))}}));
});
provider.listen(0,'127.0.0.1');
await once(provider,'listening');
const base='https://127.0.0.1:'+provider.address().port+'/auth';
const children=[];
let browser;
try {
const origin='http://127.0.0.1:18741';
for(const port of [18741,18742,18743]){
  const child=spawn(process.execPath,['scripts/server.mjs'],{env:{PATH:process.env.PATH,HOST:'127.0.0.1',PORT:String(port),NODE_ENV:'production',AIGAS_APP_ENABLED:String(port!==18742),NODE_EXTRA_CA_CERTS:cert,NEON_AUTH_BASE_URL:base,NEON_AUTH_JWKS_URL:base+'/jwks',DATABASE_URL:port===18743?'':'postgresql://127.0.0.1:1/unavailable'},stdio:'ignore'});
  children.push(child);
}
await delay(900);
if(children.some(c=>c.exitCode!==null))throw Error('server failed');
const rows=[], seo=[], redirects=[], checks=[];
const read=async(path,token='',host=origin)=>{
  const r=await fetch(host+path,{redirect:'manual',headers:token?{cookie:'__Host-brightai-auth.session_token='+token}:{}});
  const h=await r.text(),headers=Object.fromEntries(r.headers);
  return {h,headers,status:r.status};
};
for(const path of paths){
  const {h,headers,status}=await read(path);
  const entry=labEntryForPath(path);
  const title=h.match(/<title>(.*?)<\/title>/)?.[1],description=h.match(/name="description" content="([^"]+)"/)?.[1],canonical=h.match(/rel="canonical" href="([^"]+)"/)?.[1];
  const h1=h.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1];
  seo.push({path,title,description,canonical,h1,pass:title===entry.title&&description===entry.metaDescription&&canonical===publicSite+path&&!!h1&&h.includes('BreadcrumbList')&&h.includes('twitter:card')&&h.includes('og:title')});
  const states={};
  for(const state of ['guest','valid','expired','invalid','down','disabled','missingDB','after']){
    const r=await read(path,['valid','expired','invalid','down'].includes(state)?state:'',state==='disabled'?origin.replace('41','42'):state==='missingDB'?origin.replace('41','43'):origin);
    const a=r.headers,priv=state==='valid';
    const edge=await handleRequest(new Request(publicSite+path),async()=>new Response(r.h,{headers:a,status:r.status}));
    states[state]=edge.status===200&&edge.headers.get('x-robots-tag')===a['x-robots-tag']&&r.status===200&&r.h.includes(priv?'data-lab-app':'data-lab-public')&&!r.h.includes(priv?'data-lab-public':'data-lab-app')&&!r.h.includes('fixture@example.test')&&a['x-robots-tag']===(priv?'noindex, nofollow':'index, follow')&&a['cdn-cache-control']==='no-store'&&a['cloudflare-cdn-cache-control']==='no-store'&&['cookie','authorization'].every(k=>a.vary.toLowerCase().includes(k))&&(!priv||a['cache-control']==='private, no-store, max-age=0')&&(!['disabled','down','missingDB'].includes(state)||r.h.includes('التجربة غير متاحة'));
  }
  rows.push({path,status,states,cache:headers['cache-control'],vary:headers.vary,pass:Object.values(states).every(Boolean)});
}
save('LAB-ROUTE-MATRIX',rows);save('SEO-INDEXABILITY-MATRIX',seo);
for(const {source,destination} of manifest.redirects.filter(r=>/^\/(demo|lab|app\/lab)(?:[/.]|$)/.test(r.source))){
  const r=await read(source),end=await read(destination);
  redirects.push({source,destination,status:r.status,location:r.headers.location,final:end.status,pass:r.status===301&&r.headers.location===destination&&end.status===200});
}
save('LEGACY-REDIRECT-MATRIX',redirects);
const llms=(await read('/llms.txt')).h.split('\n').filter(l=>l.startsWith('- ['));
const xml=(await read('/sitemap-0.xml')).h;
const urls=sitemapPaths().map(p=>publicSite+p);
for(const [name,list] of [['LLMS',llms.map(l=>l.match(/^- \[.+\]\((https:[^)]+)\): .+/)?.[1])],['SITEMAP',[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1])]]){
 save(name+'-VALIDATION',{count:list.length,pass:JSON.stringify(list.sort())===JSON.stringify(urls),lab:paths.filter(p=>list.includes(publicSite+p))});
}
browser=await chromium.launch({channel:'chrome',headless:true});
for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},javaScriptEnabled:width!==390});
  page.setDefaultTimeout(3000);
  await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  for(const path of paths){
    try{
      const slug=path.split('/')[3];
      if(slug&&slug!=='kernel'){
        await page.goto(origin+'/');
        const link=page.locator('a[href="/products/'+slug+'/"]:visible').first();
        if(await link.count())await link.click();
        else throw Error('missing home link');
        await page.locator('.lab-actions a.button').first().click();
      }else await page.goto(origin+path);
      await page.locator('[data-lab-public] h1').waitFor();
      const visible=page.url()===origin+path;
      await page.locator('.lab-public-primary').first().click();
      await page.waitForURL('**/auth/sign-up/**');
      const card=await page.locator('[data-workspace-path]').getAttribute('data-workspace-path');
      const returned=new URL(page.url()).searchParams.get('returnTo')===path&&card===path;
      if(!returned) console.log(path,page.url(),card);
      await page.goBack();await page.reload();
      checks.push({width,path,visible,returned,pass:visible&&returned&&await page.locator('[data-lab-public]').isVisible()});
    }catch(e){checks.push({width,path,pass:false,error:e.message.slice(0,100)})}
  }
  if(width===390){
    for(const path of paths){
      await page.context().addCookies([{name:'__Host-brightai-auth.session_token',value:'valid',url:'https://127.0.0.1/',secure:true,httpOnly:true}]);
      await page.goto(origin+path);
      const privateShell=await page.locator('[data-lab-app]').count()===1;
      await page.context().clearCookies();
      await page.reload();
      checks.push({width,path,privateShell,pass:privateShell&&await page.locator('[data-lab-public]').isVisible()});
    }
  }
  if(width===1440){
    await page.goto(origin+'/demo/governance/#firewall');
    await page.waitForURL('**/app/lab/firewall/').catch(()=>{});
    checks.push({hash:true,pass:page.url()===origin+'/app/lab/firewall/'});
  }
  await page.close();
}
save('browser',checks);
console.log(rows.filter(r=>!r.pass),seo.filter(r=>!r.pass).length,redirects.filter(r=>!r.pass).length,checks.filter(r=>!r.pass));
}finally{
 await browser?.close();children.forEach(c=>c.kill());provider.close();rmSync(dir,{recursive:true});
}
