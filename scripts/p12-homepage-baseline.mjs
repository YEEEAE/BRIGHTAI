// Capture the protected homepage baseline (hero/header/constellation/order).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const [origin, prefix] = process.argv.slice(2);
const out = 'Audit/p12-magicpath-parity-2026-11-30/evidence/homepage';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const result = {};
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' })).newPage();
    await page.goto(origin + '/', { waitUntil: 'networkidle' });
    await page.evaluate(() => document.getAnimations().forEach(animation => animation.pause()));
    await page.waitForTimeout(300);
    const path = `${out}/${prefix}-${width}.png`;
    await page.screenshot({ path });
    result[width] = await page.evaluate(() => {
      const hero = document.querySelector('.hero');
      const h1 = document.querySelector('h1');
      return {
        header: Boolean(document.querySelector('header')),
        constellation: Boolean(document.querySelector('.hero-art svg, .hero-art canvas, [class*="constellation"]')),
        heroText: hero?.textContent?.trim().slice(0, 160),
        h1: h1?.textContent?.trim(),
        sections: [...document.querySelectorAll('main > section')].slice(0, 8).map(node => node.id || node.className).join('|'),
        scrollWidth: document.documentElement.scrollWidth,
      };
    });
    result[width].sha256 = createHash('sha256').update(await readFile(path)).digest('hex');
    await page.context().close();
  }
  console.log(prefix, JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
