const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const samples=require('./scenarios.json');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  for(const [width,height] of [[1440,1000],[768,1024],[390,844]]){
   const p=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   p.setDefaultTimeout(3000);
   await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
   await p.goto(pathToFileURL(__dirname+'/index.html').href);
   await p.evaluate(()=>document.fonts.ready);
   const snap=async name=>{
    await p.evaluate(()=>scrollTo(0,0));
    await p.screenshot({path:__dirname+'/'+name+'.png',fullPage:true});
    console.log(name,errors,await p.evaluate(()=>[document.documentElement.scrollWidth,document.body.scrollHeight,...[...document.querySelectorAll('body *')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+3).slice(0,7).map(e=>e.className)]));
   };
   await snap('firewall-'+width);
   const text=id=>p.locator('#'+id).textContent();
   const click=id=>p.click('#'+id);
   const shown=id=>p.isVisible('#'+id);
   const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await fit();
   assert(await p.isVisible('.app-header .synthetic-badge'));
   assert.equal(await p.locator('#diff-before mark').count(),3);
   await click('btn-view-unified');assert.equal(await p.getAttribute('#btn-view-unified','aria-pressed'),'true');
   await click('btn-view-split');
   if(width===1440){await click('railToggleBtn');await click('railToggleBtn')}
   else{await click('openMobileNavBtn');await p.keyboard.press('Escape');assert(!await shown('appSidebar'))}
   await click('btn-reset');assert.equal(await p.inputValue('#input-content'),samples.normal.text);
   for(const [key,v] of Object.entries(samples)){
     await p.click('[data-scenario="'+key+'"]');
     assert(!await shown('verdict-section'));
     assert.equal(await p.inputValue('#input-content'),v.text);
     await click('btn-inspect');
     assert(await shown('processing-bar'));
     await p.waitForSelector('#verdict-section',{state:'visible'});
     assert.equal(await text('verdict-badge'),v.check.action);
     assert.equal(await text('verdict-reason'),v.check.reason);
     assert.equal(await text('diff-before'),v.text);
     assert.equal(await p.locator('.finding-item').count(),v.findings.length);
     assert.equal(await p.isEnabled('#btn-copy-redacted'),!!v.redacted_text);
     assert.equal(await text('diff-after'),v.redacted_text??(key==='normal'?v.text:'لا يوجد نص متاح بعد المعالجة.'));
     await fit();
     if(width===1440&&['normal','policy','review'].includes(key))await snap(key);
     if(key==='pii'){
       await p.click('#policy summary');await p.locator('.finding-item summary').first().click();
       assert((await text('policy-info')).includes(v.check.rule_id));
       await click('btn-advisory');await p.waitForSelector('#advisory-content',{state:'visible'});
       if(width===1440)await snap('evidence');
       for(const mode of ['provider_unavailable','quota_exhausted']){
         await p.selectOption('#state-picker',mode);
         assert(await shown('advisory-error'));assert(!await shown('advisory-content'));
         assert.equal(await text('verdict-badge'),'REDACT');
         if(width===1440)await snap(mode);
       }
       await p.selectOption('#state-picker','ready');
     }
   }
   await p.selectOption('#history-filter','BLOCK');assert.equal(await p.locator('.history-row').count(),3);
   await p.fill('#history-search','مخالفة');assert.equal(await p.locator('.history-row').count(),1);
   await p.click('.history-summary');assert(await p.isVisible('.history-details'));
   await p.fill('#history-search','no-match');assert.equal(await p.locator('.history-row').count(),0);
   await p.fill('#input-content','نص معدل');await click('btn-inspect');assert(await shown('custom-notice'));assert(!await shown('verdict-section'));
   await p.fill('#input-content','');await click('btn-inspect');assert(await shown('custom-notice'));
   await click('btn-reset');await click('btn-inspect');await p.click('[data-scenario="pii"]');await p.waitForTimeout(550);assert(!await shown('verdict-section'));
   assert.deepEqual(errors,[]);
   console.log(width,'PASS');
  }
 }finally{await browser.close()}
})()
