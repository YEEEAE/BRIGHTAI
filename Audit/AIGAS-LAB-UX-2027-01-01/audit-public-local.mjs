import { createRequire } from 'node:module';
const require=createRequire(process.env.AUDIT_DEPS || import.meta.url);
const { chromium } = require('playwright');
const AxeBuilder=require('@axe-core/playwright').default;
import { writeFile,mkdir,readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolve, extname, sep } from 'node:path';
import { labGuides } from './src/data/lab-guides.mjs';
const out=process.env.AUDIT_OUT;
if(!out) throw Error('AUDIT_OUT required');
await mkdir(out+'/screens/local',{recursive:true});
const dist=resolve('dist/client');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.avif':'image/avif'};
const server=createServer(async (req,res)=>{try {const u=new URL(req.url,'http://127.0.0.1'); const key=resolve(dist,'.'+(u.pathname.endsWith('/')?u.pathname+'index.html':u.pathname));if(!key.startsWith(dist+sep)||!['GET','HEAD'].includes(req.method))throw Error(); const b=await readFile(key);res.writeHead(200,{'Content-Type':types[extname(key)]||'application/octet-stream'});res.end(req.method==='HEAD'?undefined:b);}catch{res.writeHead(404);res.end();}}).listen(0,'127.0.0.1');
await once(server,'listening');
const host='http://127.0.0.1:'+server.address().port; const widths=[320,390,768,1024,1440,1920];
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']});
const rows=process.env.AUDIT_RESUME==='1'?JSON.parse(await readFile(out+'/local-browser.json','utf8')):[];
try {const context=await browser.newContext({serviceWorkers:'block'});
await context.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===host && ['GET','HEAD'].includes(r.request().method()) && !/^\/(app|auth|api)(\/|$)/.test(u.pathname) && !/analytics|gtag/i.test(u.pathname)?r.continue():r.abort();});
await context.addInitScript(()=>{window.auditPerf={lcp:null,cls:0,interaction:[]};for(const [type,cb] of [['largest-contentful-paint',e=>{window.auditPerf.lcp=e.startTime}],['layout-shift',e=>{if(!e.hadRecentInput)window.auditPerf.cls+=e.value}],['event',e=>{if(e.interactionId)window.auditPerf.interaction.push(e.duration)}]])try{new PerformanceObserver(list=>list.getEntries().forEach(cb)).observe({type,buffered:true,durationThreshold:16})}catch{}});
const page=await context.newPage();
const routes=['/governance-lab/',...labGuides.map(x=>'/governance-lab/'+x.slug+'/')];
for(const path of routes){ let response; for(const width of widths){ if(rows.some(x=>x.path===path&&x.width===width&&x.axe))continue; const record={path,width};try{await page.setViewportSize({width,height:width<600?844:960}); record.navigated=!response; if(!response)response=await page.goto(host+path,{waitUntil:'domcontentloaded',timeout:14000}); record.status=response?.status();record.final=new URL(page.url()).pathname;if(record.status!==200||record.final!==path)throw Error('Unexpected public document'); await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,3000))])); const key=path.split('/').filter(Boolean).join('-');record.screenshot='screens/local/'+key+'__default__'+width+'.png';await page.screenshot({path:out+'/'+record.screenshot,fullPage:true,animations:'disabled',timeout:5000}); record.dom=await page.evaluate(()=>{const main=document.querySelector('main'), h=document.querySelector('h1'), a=main?.querySelector('a[href^="/auth/"]');const styles=x=>x?Object.fromEntries(['fontFamily','fontSize','color','backgroundColor','lineHeight'].map(p=>[p,getComputedStyle(x)[p]])):null;return {lang:document.documentElement.lang,dir:document.documentElement.dir,scroll:document.documentElement.scrollWidth,inner:innerWidth,h1:h?.innerText,cta:a?.textContent?.trim(),ctaPath:a?.getAttribute('href'),ctaBox:a?.getBoundingClientRect()?.toJSON(),h1Style:styles(h),ctaStyle:styles(a),mainStyle:styles(main),resources:performance.getEntriesByType('resource').filter(e=>e.transferSize>0).map(e=>({path:new URL(e.name).pathname,size:e.transferSize,decoded:e.decodedBodySize})),perf:window.auditPerf};});const a=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();record.axe=a.violations.map(({id,impact,nodes})=>({id,impact,nodes:nodes.map(n=>({target:n.target,summary:n.failureSummary}))})); if (path===routes[0]&&[320,1440].includes(width)){record.tab=[];for(let i=0;i<8;i++){await page.keyboard.press('Tab');record.tab.push(await page.evaluate(()=>{const el=document.activeElement,cs=getComputedStyle(el);return [el.tagName,el.textContent.trim().slice(0,60),cs.outlineStyle,cs.outlineWidth]}));}}}catch(e){record.error=String(e)}const idx=rows.findIndex(x=>x.path===path&&x.width===width);if(idx<0)rows.push(record);else rows[idx]=record;await writeFile(out+'/local-browser.json',JSON.stringify(rows,null,2));}}
}finally{await browser.close(); await new Promise(resolve=>server.close(resolve));}
