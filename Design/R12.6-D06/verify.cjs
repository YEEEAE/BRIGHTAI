const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
 const p=await browser.newPage()
 p.setDefaultTimeout(2500)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(require('url').pathToFileURL(__dirname+'/index.html').href)
 await p.evaluate(()=>document.fonts.ready)
 const shot=name=>p.screenshot({path:__dirname+'/'+name+'.png'})
 for(const width of [1440,768,390,320]){
 await p.setViewportSize({width,height:width===1440?960:850})
 await p.reload()
 await p.evaluate(()=>document.fonts.ready)
 assert.deepEqual(errors,[])
 if(width!==320)await shot('chat-'+width)
 await p.click('#inspect')
 if(width===1440)await shot('inspector')
 await p.keyboard.press('Escape')
 if(width<1000)await p.click('#past')
 await p.click('#fresh')
 await p.fill('#draft','نص اختباري')
 await p.click('#send')
 await p.getByText('متابعة المحاكاة',{exact:true}).click()
 await p.getByText('إيقاف الانتظار',{exact:true}).click()
 await p.waitForSelector('.answer')
 for(const key of await p.locator('option').evaluateAll(a=>a.map(x=>x.value))){
 await p.selectOption('#scenario',key)
 assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth&&room.scrollWidth<=room.clientWidth&&log.scrollWidth<=log.clientWidth),width+' '+key)
 if(width===768)await shot('state-'+key)
 if(key==="review"){await p.getByText("تحقق من القرار",{exact:true}).click();await p.getByText("ما زالت المراجعة معلّقة").waitFor()}
 if(key==="offline"){await p.getByText("إعادة المحاولة",{exact:true}).click();assert.equal(await p.inputValue("#scenario"),"check")}
 if(key==="input"){await p.getByText("تعديل النص",{exact:true}).click();assert(await p.inputValue("#draft"))}
 if(["expired","limit","provider"].includes(key))assert(await p.isDisabled("#send"))
 }
 assert.deepEqual(errors,[])
 console.log(width,'PASS')
 }
 }finally{await browser.close()}
})()
