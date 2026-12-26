const { chromium } = require('playwright');
const fs = require('node:fs');
const base=process.env.BASE||'http://127.0.0.1:4329';
const priority=process.env.SEO_PATHS ? JSON.parse(process.env.SEO_PATHS) : ['/','/products/','/pricing/','/contact/','/docs/','/governance-lab/','/products/firewall/','/products/risk-engine/','/products/human-gate/','/products/ledger/','/products/secure-chat/'];
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {}),headless:true});
 const xml=await (await fetch(base+'/sitemap-0.xml')).text();
 const paths=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
 const http=[];
 for(const path of paths){const t=performance.now();try{const r=await fetch(base+path,{redirect:'manual'});const ttfbMs=Math.round(performance.now()-t);const body=await r.text();http.push({path,status:r.status,ttfbMs,responseCompleteMs:Math.round(performance.now()-t),htmlBytes:Buffer.byteLength(body),canonical:body.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)/)?.[1]||null,cache:r.headers.get('cache-control'),encoding:r.headers.get('content-encoding'),main:body.includes('<main'),h1:(body.match(/<h1[ >]/g)||[]).length});}catch(e){http.push({path,error:String(e)});}}
 const samples=[];
 for(const device of ['desktop','mobile']){
  for(const path of priority){
   for(let run=0;run<3;run++){
    const context=await browser.newContext({viewport:device==='mobile'?{width:390,height:844}:{width:1440,height:900},isMobile:device==='mobile',deviceScaleFactor:1});
    await context.addInitScript(()=>{window.__perf={lcp:null,cls:0,long:[]};for(const type of ['largest-contentful-paint','layout-shift','longtask']){try{new PerformanceObserver(list=>{for(const e of list.getEntries()){if(type==='largest-contentful-paint'){window.__perf.lcp=e.startTime;window.__perf.element=e.element?.tagName+'.'+(e.element?.className||'').toString().slice(0,100);}if(type==='layout-shift'&&!e.hadRecentInput)window.__perf.cls+=e.value;if(type==='longtask')window.__perf.long.push(e.duration);}}).observe({type,buffered:true});}catch{}}});
    const page=await context.newPage();let errors=[];page.on('pageerror',e=>errors.push(e.message));
    if (process.env.SEO_THROTTLE && device === 'mobile') {
      const session = await context.newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.emulateNetworkConditions', {
        offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 75000,
      });
      await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    try{const response=await page.goto(base+path,{waitUntil:'load',timeout:30000});await page.waitForTimeout(500);
     const metrics=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0],p=performance.getEntriesByType('paint'),r=performance.getEntriesByType('resource');const sizes={};for(const e of r){let k=/\.m?js(?:\?|$)/.test(e.name)?'js':/\.css(?:\?|$)/.test(e.name)?'css':/\.(woff2?|ttf)(?:\?|$)/.test(e.name)?'font':/\.(mp4|webm)(?:\?|$)/.test(e.name)?'video':/\.(png|jpe?g|webp|avif|svg)(?:\?|$)/.test(e.name)?'image':'other';sizes[k]=(sizes[k]||0)+e.transferSize;}return {ttfb:n.responseStart,fcp:p.find(x=>x.name==='first-contentful-paint')?.startTime??null,...window.__perf,approximateBlockingMs:window.__perf.long.reduce((a,b)=>a+Math.max(0,b-50),0),requests:r.length,transfer:sizes};});
     samples.push({path,device,run,status:response.status(),...metrics,errors});
    }catch(e){samples.push({path,device,run,error:String(e)});}await context.close();
   }
  }
 }
 await browser.close();fs.writeFileSync(process.argv[2],JSON.stringify({date:new Date().toISOString(),source:'local Chromium synthetic; '+(process.env.SEO_THROTTLE?'mobile 150ms / 200kBps / 4x CPU, desktop unthrottled':'unthrottled')+'; cold browser contexts; blocking approximation through 500ms after load',http,samples},null,2));
})().catch(e=>{console.error(e);process.exit(1)});
