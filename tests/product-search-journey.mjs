// Serve built files in memory. No request leaves Chromium, including GA.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';


const browser = await chromium.launch({ channel: 'chrome' });
const origin = 'http://localhost:4379';
try {
  for (const product of ['firewall', 'risk-engine', 'ledger', 'secure-chat']) {
    const page = await browser.newPage({ reducedMotion: 'reduce' });
    const path = '/products/' + product + '/';
    let root = resolve('dist/client');
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/measurement-status/') return route.fulfill({json:{enabled:true,status:'enabled'}});
      const file = root + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : '');
      return existsSync(file) ? route.fulfill({path:file}) : route.abort();
    });
    await page.addInitScript(() => {
      window.events = [];
      window.gtag = (kind, name, data) => { if (kind === 'event') window.events.push({ name, data }); };
      window.addEventListener('click', event => {
        if (event.target.closest('a')) event.preventDefault();
      });
    });
    const firstScreens = new Map();
    for (const base of [process.env.BEFORE_DIST, resolve('dist/client')].filter(Boolean)) {
      root = resolve(base);
      await page.goto(origin + path);
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320,390,768,1024,1440,1920]) {
        await page.setViewportSize({width,height:850});
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 1, product + width + ' overflow ' + overflow);
        const image = await page.screenshot({animations:'disabled'});
        const pixels = await page.evaluate(async png => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]));
          const ctx = new OffscreenCanvas(320, 200).getContext('2d');
          ctx.drawImage(bitmap,0,0,320,200);
          return Array.from(ctx.getImageData(0,0,320,200).data);
        }, image.toString('base64'));
        const previous = firstScreens.get(width);
        if (previous) {
          let changed = 0;
          for (let i=0; i<pixels.length; i+=4) if ([0,1,2].some(j => Math.abs(pixels[i+j]-previous[i+j]) > 15)) changed++;
          console.log(JSON.stringify({product,width,overflow,firstScreenRGBDelta:changed/(320*200)}));
        }
        firstScreens.set(width,pixels);
      }
    }
    await page.waitForFunction(() => window.__brightaiMeasurementStatus?.enabled);
    const demoControl = product === 'firewall' ? '#inspection input[value=ALLOW]' : product === 'risk-engine' ? '#risk-sim input[value=impact]' : product === 'ledger' ? '#evidence-explorer input[name="ledger-event"]:last-of-type' : '#chat-lab input[type=radio]:last-of-type';
    await page.locator(demoControl).last().check();
    await page.locator('main a[href="/app/lab/'+product+'/"]').first().click();
    await page.locator("dialog[data-lab-unavailable]").waitFor({state:"visible"});
    await page.keyboard.press("Escape");
    await page.locator('a[href="/contact/"]:visible').last().click();
    const events = await page.evaluate(() => window.events);
    for (const name of ['product_engaged','product_demo_used','trial_cta_clicked','product_contact_clicked']) {
      const matched = events.filter(e => e.name === name);
      assert.equal(matched.length,1,name);
      assert.deepEqual(Object.keys(matched[0].data).sort(),['event_id','product','schema_version']);
      assert.equal(matched[0].data.product,product);
    }
    await page.evaluate(() => window.dispatchEvent(new Event('brightai:measurement-stop')));
    await page.locator('main a[href="/app/lab/'+product+'/"]').first().click();
    assert.equal(await page.evaluate(() => window.events.length),events.length);
    await page.goto(origin+'/contact/');
    await page.waitForFunction(() => window.__brightaiMeasurementStatus?.enabled);
    await page.locator('[data-measure-channel=email]').first().click();
    const contact = await page.evaluate(() => window.events.map(e => e.name));
    assert.ok(contact.includes('contact_channel_opened'));
    console.log(JSON.stringify({product, events:events.map(e=>e.name),stop:true,contact}));
    await page.close();
  }
} finally { await browser.close(); }
