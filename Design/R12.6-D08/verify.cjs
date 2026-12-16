const {chromium}=require('playwright'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url')
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{
 for(const width of [1440,768,390,320]){
 const p=await b.newPage({viewport:{width,height:width===1440?1000:844}})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(3000)
 await p.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort())
 await p.goto(pathToFileURL(__dirname+'/index.html').href)
 await p.evaluate(()=>document.fonts.ready)
 async function shot(name){
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 if(width!==320)await p.screenshot({path:__dirname+'/'+name+'-'+width+'.png',fullPage:!await p.isVisible('dialog')})
 }
 const click=id=>p.click('[data-action="'+id+'"]'), confirm=()=>p.click('#submitAction'), state=value=>p.selectOption('#scenario',value)
 await shot('profile')
 await state('expired');assert(await p.getByText('انتهت التجربة').isVisible())
 await state('enterprise');assert.equal(await p.locator('.meter').count(),0)
 await state('quota');assert.match(await p.innerText('.note'),/٠ محاولة/)
 await state('active')
 await p.click('nav a[href="#settings"]')
 await p.waitForSelector('[data-action="edit"]')
 await shot('settings')
 await click('exit');await shot('signout');await p.keyboard.press('Escape')
 assert.equal(await p.evaluate(()=>document.activeElement.id),'exit')
 await state('failed');await click('edit');await p.fill('input','اسم تجريبي');await confirm()
 await p.waitForSelector('dialog p:not(:empty)');await shot('error');await confirm()
 assert.equal(await p.innerText('.name'),'اسم تجريبي')
 await click('device0');await confirm();assert.equal(await p.locator('[data-action^=device]').count(),1)
 await click('others');await confirm();assert.equal(await p.locator('[data-action^=device]').count(),0)
 await click('download');const [d]=await Promise.all([p.waitForEvent('download'),confirm()]);assert(JSON.parse(require('fs').readFileSync(await d.path())).preview)
 await click('remove');await shot('deletion')
 await p.fill('input:not([type])','خطأ');await p.check('input[type=checkbox]');await confirm();assert(await p.isVisible('dialog'))
 await p.fill('input:not([type])','حذف');await confirm();await click('undo');await confirm()
 await state('error');await click('retry');await click('exit');await confirm()
 assert.equal(await p.locator('.name').count(),0);assert(await p.isVisible('a[href*="sign-in"]'))
 assert.deepEqual(errors,[]);await p.close();console.log(width,'PASS')
 }
 }finally{await b.close()}
})()
