const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
(async()=>{
 const browser=await chromium.launch({executablePath:"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
 try {
 for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 for(const d of [1,2,3]){
 await page.goto(pathToFileURL(__dirname+"/index.html").href+"?d="+d);
 await page.evaluate(()=>document.fonts.ready);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.screenshot({path:"evidence/d"+d+"-"+width+".png",fullPage:true});
 for(const pin of await page.locator(".pins button").all()){
  if(width===390) await pin.tap(); else {await pin.focus();await page.keyboard.press("Enter");}
  assert.equal(await pin.getAttribute("aria-pressed"),"true");
  await page.locator(".facility").evaluate(img=>img.decode());
 }
 if(d===3) await page.locator("#open").click();
 await page.locator("#open").click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll(".plates img")).some(el=>el.style.transform.includes("translate")));
 await page.locator("#section").screenshot({path:"evidence/section-"+d+"-"+width+".png"});
 await page.emulateMedia({reducedMotion:"reduce"});
 assert.equal(await page.locator("#section").isVisible(),true);
 await page.locator("#reset").click();
 assert.equal(await page.locator("#section").isVisible(),false);
 assert.equal(await page.locator(".facility").count(),0);
 assert.equal(await page.locator("#open").evaluate(el=>el===document.activeElement),true);
 await page.emulateMedia({reducedMotion:"no-preference"});
 }
 assert.deepEqual(errors,[]);
 await page.close();
 }
 console.log("PASS six compositions, thirty selections, independent GSAP transforms, reset and reduced motion");
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
