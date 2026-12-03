const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
  const cases = [];
  try {
    for (const [width,height] of [[320,800],[390,844],[1440,900]]) {
      const page = await browser.newPage({viewport:{width,height},hasTouch:width<500});
      const errors = [];
      page.on("pageerror",error => errors.push(error.message));
      await page.goto(pathToFileURL(__dirname + "/baseline/index.html").href + "?d=2");
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path:"evidence/before-"+width+".png",fullPage:true});
      await page.locator(".pins button").last().click();
      await page.locator("#open").click();
      await page.locator("#section img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
      await page.waitForFunction(() => gsap.getTweensOf("#section img").length === 0);
      await page.screenshot({path:"evidence/before-selected-"+width+".png",fullPage:true});
      const requestPaths = [];
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Performance.enable");
      const axePath = process.env.AXE_PATH;
      page.on("request",request => requestPaths.push(request.url()));
      await page.goto(pathToFileURL(__dirname + "/index.html").href);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator("html").getAttribute("dir"),"rtl");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
      assert.equal(requestPaths.some(path => /surface.png|services.png|bedrock.png/.test(path)),false);
      assert.equal(await page.locator(".overlay").evaluate(image => image.naturalWidth),768);
      await page.screenshot({path:"evidence/after-"+width+".png",fullPage:true});
      if (axePath) await page.addScriptTag({path:axePath});
      const scans = [];
      const scan = async () => {
        if (!axePath) return;
        const violations = await page.evaluate(async () => (await axe.run()).violations.map(v => v.id));
        scans.push(violations);
        assert.deepEqual(violations,[]);
      };
      await scan();
      const timings = {};
      const pins = await page.locator(".pin").all();
      for (const pin of pins) {
        const box = await pin.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44);
        if (width<500) await pin.tap();
        else { await pin.focus(); await page.keyboard.press("Enter"); }
        assert.equal(await pin.getAttribute("aria-pressed"),"true");
        assert.equal(await page.locator(".paths path").count(),1);
        await page.locator("#study").evaluate(image => image.decode());
      }
      for (const mode of ["a","b","c"]) {
        await page.locator("#motion").selectOption(mode);
        const started = Date.now();
        await page.locator("#demo").click();
        assert.equal(await page.locator("#signal").isVisible(),true);
        if (mode==="c") assert.equal(await page.locator(".paths circle").count(),2);
        await page.locator("#section-toggle").click();
        await page.locator("#plates img").evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
        await page.waitForFunction(() => [...document.querySelectorAll("#plates figure")].every(el => !el.style.transform));
        timings[mode] = Date.now() - started;
        if(mode==="b") await scan();
        if(mode==="b") await page.screenshot({path:"evidence/after-selected-"+width+".png",fullPage:true});
        await page.locator("#section-toggle").click();
      }
      await page.emulateMedia({reducedMotion:"reduce"});
      await page.locator("#demo").click();
      assert.equal(await page.locator(".paths circle").count(),1);
      assert.equal(await page.locator(".paths path").evaluate(path => path.style.strokeDashoffset),"");
      await page.locator("#reset").click();
      assert.equal(await page.locator(".pin:focus").count(),1);
      assert.equal(await page.locator(".paths path").count(),0);
      assert.deepEqual(errors,[]);
      const metrics = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map(item => [item.name,item.value]));
      cases.push({axeScans:scans,scenarioWallMs:timings,rendererTaskMs:Math.round(metrics.TaskDuration*1000),viewport:[width,height],pins:5,motionModes:3,reducedMotion:true,lazyPlates:true,resetFocus:true,errors});
      await page.close();
    }
  } finally { await browser.close(); }
  fs.writeFileSync("evidence/verification.json",JSON.stringify(cases,null,2));
  console.log(cases);
})().catch(error => { console.error(error); process.exitCode=1; });
