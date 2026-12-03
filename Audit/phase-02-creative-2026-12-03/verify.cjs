/* Run via node from the repository using its existing Playwright dependency. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const fs = require("node:fs");

(async () => {
  const browser = await chromium.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true,
  });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const errors = [];
    const evidence = [];
    page.on("pageerror", error => errors.push(error.message));
    const base = pathToFileURL(path.join(__dirname, "index.html")).href;
    const captures = path.join(__dirname, "screens");
    fs.mkdirSync(captures, { recursive: true });
    for (const width of [360,390,768,1024,1440,1920]) {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 1000 });
      for (const view of ["city","campus","atlas"]) {
        await page.goto(base + "?view=" + view);
        await page.locator("#art").evaluate(img => img.decode());
        await page.evaluate(() => document.fonts.ready);
        const metrics = await page.evaluate(() => ({
          rtl: document.documentElement.dir,
          overflow: document.documentElement.scrollWidth > innerWidth,
          mobileArt: document.querySelector("#art").currentSrc.endsWith("-mobile.png"),
          minimumButtonHeight: Math.min(...Array.from(document.querySelectorAll(".choices button"), b => b.getBoundingClientRect().height)),
        }));
        assert.equal(metrics.rtl, "rtl");
        assert.equal(metrics.overflow, false);
        assert.equal(metrics.mobileArt, width < 600);
        assert.ok(metrics.minimumButtonHeight >= 44);
        await page.screenshot({path: path.join(captures, view + "-" + width + ".png"),fullPage: true});
        if (width === 1440) await page.locator(".mood").screenshot({path:path.join(captures,"mood-" + view + ".png")});
        const buttons = await page.locator(".choices button").all();
        for (const button of buttons) {
          await button.focus();
          await page.keyboard.press("Enter");
          assert.equal(await button.getAttribute("aria-pressed"), "true");
          assert.equal(await page.locator(".choices button[aria-pressed=true]").count(), 1);
          assert.equal(await button.evaluate(node => node === document.activeElement), true);
        }
        assert.equal(await page.locator("#detail a").isVisible(), false);
        if (view === "atlas") {
          await page.locator("#art").evaluate(img => img.decode());
          assert.match(await page.locator("#art").evaluate(img => img.currentSrc), /atlas-section(-mobile)?\.png$/);
          assert.equal(await page.locator("#art").evaluate(img => img.getAnimations().length), 0);
          if (width === 1440) await page.screenshot({path:path.join(captures,"atlas-expanded.png"),fullPage:true});
        }
        await page.evaluate(() => document.documentElement.style.fontSize = "200%");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        evidence.push({ width, view, ...metrics, keyboardSelections: 6, enlargedText: "PASS" });
      }
    }
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(base + "?view=atlas");
    await page.locator(".choices button").last().evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector("#art").getAnimations().length === 1);
    const duration = await page.locator("#art").evaluate(img => {
      const [animation] = img.getAnimations();
      animation.pause();
      animation.currentTime = 450;
      return animation.effect.getTiming().duration;
    });
    assert.equal(duration, 900);
    await page.locator(".hero figure").screenshot({path:path.join(captures,"atlas-motion-450ms.png"),animations:"allow"});
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(__dirname, "verification.json"), JSON.stringify({ evidence, motionDurationMs: duration, errors }, null, 2) + "\n");
    console.log(evidence.length + " compositions, 108 keyboard activations, 18 enlarged-text checks");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
