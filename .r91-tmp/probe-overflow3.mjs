import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const variants = [
  ['none', ''],
  ['shell-clip', '.lab-shell{overflow-x:clip}'],
  ['window-clip', '.trial-workspace .lab-window{overflow-x:clip}'],
  ['shell-width', '.lab-shell{inline-size:100%;max-inline-size:100%;overflow-x:clip}'],
  ['minw', '.lab-shell{min-inline-size:0}.trial-workspace .lab-window{min-inline-size:0}.shell{min-inline-size:0}'],
];
for (const [name, css] of variants) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto('http://127.0.0.1:55999/app/trial/workspace/', { waitUntil: 'domcontentloaded' });
  await page.evaluate((css) => {
    document.querySelector('[data-trial-content]')?.removeAttribute('hidden');
    for (const panel of document.querySelectorAll('[data-lab-panel]')) panel.hidden = panel.id !== 'firewall';
    document.querySelector('#firewall')?.removeAttribute('hidden');
    document.querySelector('[data-consent-card]')?.setAttribute('hidden','');
    if (css) { const s=document.createElement('style'); s.textContent=css; document.head.append(s); }
  }, css);
  await page.waitForTimeout(250);
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  console.log(name, m);
  await page.close();
}
await browser.close();
