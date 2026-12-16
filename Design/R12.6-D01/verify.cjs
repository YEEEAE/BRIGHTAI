const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('fs');
const {pathToFileURL}=require('node:url');
(async()=>{
const b=await chromium.launch({channel:'chrome'});
try{
for(const [width,height] of [[1440,1000],[768,1024],[390,844]]){
const p=await b.newPage({viewport:{width,height},reducedMotion:'reduce'});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.setDefaultTimeout(2500);
await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
await p.goto(pathToFileURL(__dirname+'/index.html').href);
await p.evaluate(()=>document.fonts.ready);
const snap=(name,fullPage=false)=>p.screenshot({path:__dirname+'/'+name+'.png',fullPage});
await snap('home-'+width,true);
assert(await p.evaluate(()=>[...document.images].every(i=>i.naturalWidth>0)));
assert.equal(await p.isVisible('#openMobileNavBtn'),width<=768);
const tokens=JSON.parse(fs.readFileSync(__dirname+'/../R12.6-D00/DESIGN-TOKENS.json')).css;
assert(await p.evaluate(t=>Object.keys(t).every(k=>getComputedStyle(document.documentElement).getPropertyValue(k).trim()),tokens));
console.log(width,errors,await p.evaluate(()=>[document.documentElement.scrollWidth,document.body.scrollHeight,...[...document.querySelectorAll('*')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.className).slice(0,10)]));
if(width===1440){
 await p.click('#railToggleBtn');await snap('collapsed');assert.equal(await p.getAttribute('#railToggleBtn','aria-expanded'),'false');await p.click('#railToggleBtn');
}else{
 await p.click('#openMobileNavBtn');await snap('drawer-'+width);
 assert(await p.isVisible('#closeMobileNavBtn'));
 await p.keyboard.press('Shift+Tab');assert(await p.evaluate(()=>document.activeElement.getAttribute('href')==='/app/lab/kernel/'));
 await p.keyboard.press('Tab');assert(await p.evaluate(()=>document.activeElement.id==='closeMobileNavBtn'));await p.keyboard.press('Escape');
 assert(await p.evaluate(()=>document.activeElement.id==='openMobileNavBtn'));
}
await p.click('#accountMenuBtn');assert(await p.isVisible('#accountMenu'));if(width===1440)await snap('account');
await p.keyboard.press('ArrowDown');assert(await p.evaluate(()=>document.activeElement.dataset.accountAction==='الإعدادات'));
await p.keyboard.press('Escape');assert(await p.isHidden('#accountMenu'));
for(const slug of ['firewall','risk-engine','human-gate','ledger','secure-chat']){
 const href='/app/lab/'+slug+'/';
 await p.click('.module-card[href="'+href+'"]');
 assert.equal(await p.getAttribute('.nav-link[aria-current]','href'),href);
}
for(const state of ['normal','active-shell','loading','empty','expired-trial','provider-unavailable','quota-exhausted','session-expired','permission-denied']){
 await p.selectOption('#previewStateSelect',state);
 const gated=['session-expired','permission-denied'].includes(state);
 assert.equal(await p.isVisible('#labHomeContent'),!gated);
 if(gated)assert(await p.isHidden('.workspace-id')&&await p.isHidden('#accountMenuBtn'));
 if(state==='empty')assert.equal(await p.locator('.usage-value').allTextContents().then(a=>a.join('')),'00000');
 if(state==='loading')assert(await p.isVisible('.skeleton'));
 if(state==='expired-trial')assert.equal(await p.locator('.module-card .status-expired').count(),5);
 if(state==='provider-unavailable')assert(await p.isVisible('#providersTableBody .status-unavailable'));
 if(state==='quota-exhausted')assert(await p.isVisible('#quotaStatusPill .status-blocked'));
 if(width===1440&&state!=='normal')await snap(state,true);
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),state);
}
assert.deepEqual(errors,[]);console.log('PASS',width);
}
}finally{await b.close()}
})()
