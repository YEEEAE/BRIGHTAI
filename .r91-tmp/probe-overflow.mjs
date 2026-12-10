import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
  for (const panel of document.querySelectorAll('[data-lab-panel]')) panel.hidden = panel.id !== 'firewall';
  const fw = document.querySelector('#firewall'); if (fw) fw.hidden = false;
  document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
});
await page.waitForTimeout(500);
const layout = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth, innerWidth,
  body: document.body.scrollWidth,
  wide: [...document.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1)
    .map(el => [el.tagName, (el.className||'').toString().slice(0,60), Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right), Math.round(el.getBoundingClientRect().width)]).slice(0,20),
}));
console.log(JSON.stringify(layout, null, 2));
await browser.close();
