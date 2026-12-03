const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { pathToFileURL } = require("node:url");

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"});
  try {
    const context = await browser.newContext({viewport:{width:1100,height:860},recordVideo:{dir:"evidence",size:{width:1100,height:860}}});
    const page = await context.newPage();
    await page.goto(pathToFileURL(__dirname+"/index.html").href);
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#district").evaluate(element => element.scrollIntoView());
    for (const mode of ["a","b","c"]) {
      await page.locator("#motion").selectOption(mode);
      await page.locator(".pin").last().click();
      await page.waitForTimeout(1350);
      await page.locator("#demo").click();
      await page.waitForTimeout(1400);
    }
    await page.locator("#section-toggle").click();
    await page.locator("#plates").evaluate(element => element.scrollIntoView({block:"center"}));
    await page.waitForTimeout(1700);
    const video = page.video();
    await context.close();
    const file = await video.path();
    require("node:fs").renameSync(file,"evidence/motion-comparison.webm");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
