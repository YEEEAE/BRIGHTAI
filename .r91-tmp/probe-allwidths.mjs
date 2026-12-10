import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const width of [320,375,390,430,768,1024,1280,1440,1920]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
    document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
  });
  const out = {};
  for (const slug of ['firewall','risk-engine','human-gate','ledger','secure-chat']) {
    await page.evaluate(slug => { for (const p of document.querySelectorAll('[data-lab-panel]')) p.hidden = p.id !== slug; }, slug);
    await page.waitForTimeout(120);
    out[slug] = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  }
  console.log(width, JSON.stringify(out));
  await page.close();
}
await browser.close();
