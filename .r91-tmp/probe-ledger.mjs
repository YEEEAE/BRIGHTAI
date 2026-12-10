import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const width of [1280,1440]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
    document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
    for (const p of document.querySelectorAll('[data-lab-panel]')) p.hidden = p.id !== 'ledger';
  });
  await page.waitForTimeout(200);
  console.log(width, await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth, iw: innerWidth,
    wide: [...document.querySelectorAll('*')].filter(el => { const r=el.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth+1; })
      .map(el => [el.tagName, (el.id||'')+'.'+(el.className||'').toString().slice(0,40), Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right), Math.round(el.getBoundingClientRect().width)]).slice(0,8),
  })));
  await page.close();
}
await browser.close();
