import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const width of [1280, 1440, 1024]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
    for (const panel of document.querySelectorAll('[data-lab-panel]')) panel.hidden = panel.id !== 'firewall';
    document.querySelector('#firewall')?.removeAttribute('hidden');
    document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
    const s=document.createElement('style');
    s.textContent='.trial-workspace #firewall{--firewall-width:min(1200px,100%);inline-size:var(--firewall-width);margin-inline:auto}';
    document.head.append(s);
  });
  await page.waitForTimeout(250);
  console.log(width, await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, fw: Math.round(document.querySelector('#firewall').getBoundingClientRect().width) })));
  await page.close();
}
await browser.close();
