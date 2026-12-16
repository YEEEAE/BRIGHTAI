const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const b=await chromium.launch({channel:'chrome'})
 try{
 const p=await b.newPage({reducedMotion:'reduce'})
 await p.route(/^https?:/,r=>r.abort())
 p.setDefaultTimeout(2200)
 p.on('pageerror',e=>{throw e})
 for(const width of [1440,768,390,320]){
 await p.setViewportSize({width,height:900})
 await p.goto(require('url').pathToFileURL(__dirname+'/index.html').href)
 await p.evaluate(()=>document.fonts.ready)
 console.log(width,await p.evaluate(()=>[document.documentElement.scrollWidth,...Array.from(document.querySelectorAll('*')).filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+3).map(e=>e.className).slice(0,10)]))
 await p.screenshot({path:__dirname+'/'+width+'.png',fullPage:true})
 await p.locator('[data-product=firewall]').press('ArrowDown')
 assert.equal(await p.locator('[aria-pressed=true]').getAttribute('data-product'),'risk')
 if(width>=768){
 await p.locator('#zoomInBtn').click()
 assert(await p.locator('#diagramInner').evaluate(e=>e.style.transform.includes('1.08')))
 await p.locator('#zoomOutBtn').click()
 }
 const titles=new Set()
 for(const chip of await p.locator('.node-chip').all()){
 await chip.click()
 assert.equal(await chip.getAttribute('aria-pressed'),'true')
 assert.equal(await p.locator('#path-'+await chip.getAttribute('data-product')+'.is-active').count(),1)
 titles.add(await p.locator('#inspectorTitle').innerText())
 }
 assert.equal(titles.size,5)
 for(const row of await p.locator('summary').all()){await row.press('Enter');assert(await row.evaluate(e=>e.parentElement.open))}
 if(width<=980){await p.locator('#menuToggle').click();await p.keyboard.press('Escape');assert(await p.locator('#menuToggle').evaluate(e=>e===document.activeElement))}
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 }finally{await b.close()}
})()
