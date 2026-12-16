const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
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
   await snap('risk-'+width);
   const {evaluateRisk}=await import('../../src/engines/governance/index.mjs');
   const click=id=>p.locator('#'+id).click();
   const get=id=>p.locator('#'+id).textContent();
   const choose=(id,value)=>p.locator('#'+id).selectOption(String(value));
   const state=value=>choose('state-picker',value);
   const save=()=>click(width===1440?'btn-save':'save-bottom');
   const reset=()=>click(width===1440?'btn-reset':'reset-bottom');
   const visible=id=>p.locator('#'+id).isVisible();
   const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const centered=async(type,l,i)=>{
    const m=await p.locator('#marker-'+type).boundingBox(),c=await p.locator('#cell-'+l+'-'+i).boundingBox();
    assert(m&&c&&Math.abs((m.x+m.width/2)-(c.x+c.width/2))<2&&Math.abs((m.y+m.height/2)-(c.y+c.height/2))<2,type+' '+l+' '+i);
   };
   await fit();
   assert.equal(await p.locator('.matrix-cell').count(),9);
   assert((await p.locator('#cell-1-3').boundingBox()).x>(await p.locator('#cell-3-3').boundingBox()).x);
   assert((await p.locator('#cell-1-3').boundingBox()).y<(await p.locator('#cell-1-1').boundingBox()).y);
   for(const likelihood of [1,2,3])for(const impact of [1,2,3]){
    const risk=evaluateRisk({likelihood,impact});
    const id='cell-'+likelihood+'-'+impact;
    await click(id);
    assert.equal(await get('calc-inherent-score'),String(risk.score));
    assert.equal(await get('calc-inherent-badge'),risk.risk_label);
    assert.equal(await p.locator('#'+id+' .cell-score').textContent(),String(risk.score));
    assert.equal(await p.locator('#'+id+' .cell-label').textContent(),risk.risk_label);
    assert.equal(await visible('human-review-alert'),risk.requires_human_review);
    await centered('inherent',likelihood,impact);
   }
   await click('scenario-pill-3');assert.equal(await get('calc-inherent-score'),'2');
   await click('enable-residual');await choose('residual-likelihood',3);await save();
   assert.match(await get('state-banner-text'),/معًا/);
   await choose('residual-impact',3);await save();assert.match(await get('state-banner-text'),/مبرر/);
   await p.locator('#control-effectiveness').fill('ما زالت المراجعة مطلوبة');
   for(const likelihood of [1,2,3])for(const impact of [1,2,3]){
    await choose('residual-likelihood',likelihood);await choose('residual-impact',impact);
    const risk=evaluateRisk({likelihood,impact});
    assert.equal(await get('calc-residual-score'),String(risk.score));
    assert.equal(await get('calc-residual-badge'),risk.risk_label);
    assert.equal(await visible('human-review-alert'),risk.requires_human_review);
    assert.equal(await get('calc-inherent-score'),'2');
    await centered('residual',likelihood,impact);
   }
   await save();assert(await p.locator('#btn-save').isDisabled());
   await p.locator('.history-item').first().waitFor();
   await click('tab-btn-evidence');assert(await visible('review'));await click('review');
   assert.match(await get('review-note'),/LOCAL/);
   await reset();assert.equal(await get('calc-residual-score'),'—');
   await click('enable-residual');await choose('residual-likelihood',1);await choose('residual-impact',2);
   await p.locator('#control-effectiveness').fill('تراجع جهة مستقلة الطلب قبل التنفيذ.');
   await p.locator('#existing-controls').fill('موافقة بشرية قبل إلغاء الشحنة');
   await p.locator('#treatment-plan').fill('توثيق نتائج المراجعة واختبار الاستثناءات.');
   await save();await p.locator('#comparison-summary').waitFor();
   assert.match(await get('saved-vs-prior-delta'),/\+4/);
   await snap('residual-'+width);await fit();
   await click('tab-btn-advisory');await click('ask');await p.locator('#advisory-content').waitFor();
   assert.equal(await get('calc-inherent-score'),'6');
   await choose('asset-select','crm');assert.equal(await p.locator('#history-list .history-item').count(),0);
   await choose('asset-select','shipping');assert.equal(await p.locator('#history-list .history-item').count(),2);
   for(const option of await p.locator('#state-picker option').evaluateAll(nodes=>nodes.map(n=>n.value))){
    await state(option);await fit();
    if(['loading','forbidden','load-error','no-assets'].includes(option))assert(!await visible('workbench-grid'));
    if(['read-only','saving'].includes(option))assert(await p.locator('#btn-save').isDisabled());
    if(option==='comparison')assert(await visible('comparison-summary'));
    if(['save-failure','blocked'].includes(option)){
     await save();await p.waitForTimeout(600);
     assert.equal(await p.locator('#history-list .history-item').count(),2);
    }
    if(width===1440&&option!=='ready')await snap(option);
   }
   await state('ready');await reset();
   const motion=()=>p.locator('#marker-inherent').evaluate(e=>getComputedStyle(e).transitionDuration);
   assert.equal(await motion(),'0s');
   await p.emulateMedia({reducedMotion:'no-preference'});
   assert.equal((await motion()).split(',')[0],'0.22s');
   await p.locator('#cell-1-1').evaluate(e=>{
    const m=e.getRootNode().getElementById('marker-inherent');
    const old=m.getBoundingClientRect().top;
    e.click();
    if(!m.getAnimations().length)throw Error('missing movement');
    return Promise.all(m.getAnimations().map(a=>a.finished)).then(()=>{
     if(m.getBoundingClientRect().top<=old)throw Error('marker did not move');
    });
   });
   await centered('inherent',1,1);
   assert.deepEqual(errors,[]);
   console.log(width,'PASS');
  }
 }finally{await browser.close()}
})()
