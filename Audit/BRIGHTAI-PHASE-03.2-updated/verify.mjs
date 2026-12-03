import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';

const {chromium} = createRequire(process.env.PLAYWRIGHT_PACKAGE)('playwright');
const browser = await chromium.launch({channel:'chrome', headless:true});
const context = await browser.newContext({recordVideo:{dir:'evidence', size:{width:1280,height:800}}});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {if (message.type() === 'error') errors.push(message.text());});
page.on('requestfailed', request => errors.push(request.url() + ' ' + request.failure()?.errorText));
const evidence = [];
const state = value => page.waitForFunction(value => document.querySelector('#stage').dataset.state === value, value);
const signal = () => page.evaluate(() => getComputedStyle(document.querySelector('#signal')).strokeDashoffset);
try {
  await page.goto(new URL('./index.html', import.meta.url).href);
  const sceneButtons = page.locator('#scenes button');
  assert.equal(await sceneButtons.count(), 7);
  for (const width of [320,390,768,1024,1440,1920]) {
    await page.setViewportSize({width,height:960});
    const scenes = [];
    const paths = new Set();
    for (const button of await sceneButtons.all()) {
      const id = await button.getAttribute('data-id');
      await button.click();
      const visual = await page.evaluate(async () => {
        const img = document.querySelector('#art img');
        await img.decode();
        // A srcset-managed image exposes density-corrected CSS dimensions.
        // Decode its selected URL standalone to measure the underlying raster.
        const selected = new Image();
        selected.src = img.currentSrc;
        await selected.decode();
        const stage = document.querySelector('#stage');
        const path = document.querySelector('#track');
        const circle = document.querySelector('#endpoint');
        const end = path.getPointAtLength(path.getTotalLength());
        const origin = new DOMPoint(end.x, end.y).matrixTransform(path.getScreenCTM());
        const anchor = new DOMPoint(+circle.getAttribute('cx'), +circle.getAttribute('cy')).matrixTransform(circle.getScreenCTM());
        for (const layer of document.querySelectorAll('#architecture:not([hidden]) img')) await layer.decode();
        return {src: img.currentSrc.split('/').at(-1), width: selected.naturalWidth, height: selected.naturalHeight,
          layout:stage.getBoundingClientRect().toJSON(), overflow:document.documentElement.scrollWidth>innerWidth,
          path:path.getAttribute('d'), anchorError:Math.hypot(origin.x-anchor.x, origin.y-anchor.y)};
      });
      assert.ok(!visual.overflow && visual.width > 500 && visual.anchorError < 0.02);
      assert.match(visual.src, new RegExp('^' + id + (width <= 600 ? '-mobile(-640)?' : '(-960)?') + '[.]webp$'));
      paths.add(visual.path);
      scenes.push({id,...visual});
      if ([390,1440].includes(width)) await page.screenshot({path:'evidence/'+id+'-'+width+'.png',fullPage:true,animations:'disabled'});
    }
    assert.equal(paths.size, 7);
    await sceneButtons.first().click();
    await page.screenshot({path:'evidence/viewport-'+width+'.png',fullPage:true});
    evidence.push({width, scenes});
  }
  await page.setViewportSize({width:1440,height:960});
  await page.locator('[data-id=firewall]').click();
  await page.locator('#layers-toggle').click();
  await page.locator('#foreground').evaluate(image => image.decode());
  const motion = await page.locator('#stage').boundingBox();
  const baseline = await cdp.send('Performance.getMetrics');
  await page.locator('#allow').click();
  await state('received');
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#packet')).opacity) > .9);
  const packetSamples = await page.evaluate(async () => {
    const node = document.querySelector('#packet');
    const path = document.querySelector('#track');
    const sample = () => {
      const center = new DOMPoint(0, 0).matrixTransform(node.getScreenCTM());
      const length = path.getTotalLength();
      const distances = Array.from({length:401}, (_, index) => {
        const point = path.getPointAtLength(length * index / 400).matrixTransform(path.getScreenCTM());
        return Math.hypot(center.x - point.x, center.y - point.y);
      });
      return {x:center.x,y:center.y,alignmentError:Math.min(...distances)};
    };
    const first = sample();
    await new Promise(resolve => setTimeout(resolve, 230));
    return [first,sample()];
  });
  assert.ok(Math.hypot(packetSamples[0].x-packetSamples[1].x,packetSamples[0].y-packetSamples[1].y) > 5);
  assert.ok(packetSamples.every(sample => sample.alignmentError < 3));
  await page.mouse.move(motion.x+motion.width*.89,motion.y+motion.height*.7);
  await page.waitForFunction(() => Math.abs(gsap.getProperty('#depth','x')) > 2 && Math.abs(gsap.getProperty('#foreground','x')) > .9);
  await state('inspect');
  await page.screenshot({path:'evidence/firewall-inspection.png'});
  await state('allow');
  assert.ok(await page.evaluate(() => gsap.getProperty('#left-gate','xPercent') < -1));
  assert.ok(await page.evaluate(() => gsap.getProperty('#right-gate','xPercent') > 1));
  await page.screenshot({path:'evidence/firewall-open.png'});
  const after = await cdp.send('Performance.getMetrics');
  await page.locator('#reset').click();
  await state('idle');
  assert.equal(await signal(), '1px');
  assert.equal(await page.evaluate(() => gsap.getProperty('#left-gate','xPercent')), 0);
  await page.locator('#allow').click();
  await page.locator('#block').click();
  await state('block');
  assert.equal(await page.evaluate(() => gsap.getProperty('#right-gate','xPercent')), 0);
  await page.locator('#allow').click();
  await page.locator('[data-id=ledger]').click();
  await page.waitForTimeout(1500);
  await state('idle');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('[data-id=firewall]').click();
  await page.locator('#allow').click();
  await state('allow');
  assert.equal(await page.evaluate(() => gsap.getProperty('#left-gate','xPercent')), 0);
  assert.ok(await page.locator('#motion').isDisabled());
  await page.screenshot({path:'evidence/firewall-reduced.png'});
  assert.deepEqual(errors, []);
  const before = new Map(baseline.metrics.map(item=>[item.name,item.value]));
  const metrics = Object.fromEntries(after.metrics.filter(item=>/^(TaskDuration|ScriptDuration|LayoutDuration|RecalcStyleDuration|LayoutCount)$/.test(item.name)).map(item=>[item.name,item.value-before.get(item.name)]));
  await writeFile('evidence/browser.json',JSON.stringify({chrome:browser.version(),packetSamples,sceneChecks:evidence,concurrentDesktopCdpDeltas:metrics,errors},null,2));
  console.log('PASS', browser.version(), evidence.map(row=>row.width),metrics);
} finally {
  await context.close();
  await browser.close();
}
