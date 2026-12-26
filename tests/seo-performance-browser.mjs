import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.env.SEO_TEST_BASE ?? 'http://127.0.0.1:4329';
const out = process.env.SEO_TEST_OUTPUT ?? '/private/tmp/brightai-seo05-browser';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  headless: true,
});
const products = [
  ['firewall', 'redact', 'firewall-scenario', 'REDACT'],
  ['risk-engine', 'risk-critical', 'risk-cell', '5-5'],
  ['human-gate', 'request-information', 'human-decision', '1'],
  ['ledger', 'approve', 'ledger-event', 'DEMO-9015'],
  ['secure-chat', 'restricted', 'chat-scenario', 'restricted'],
];
const results = [];
try {
  for (const [slug, scenario, name, value] of products) {
    console.log('Checking scenario', slug);
    const path = `/products/${slug}/`;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => requests.push(request.url()));
    await page.goto(`${base}${path}?scenario=${scenario}&from=%2Fdocs%2F`);
    const selected = page.locator(`input[name="${name}"]:checked`);
    assert.equal(await selected.inputValue(), value, slug);
    await page.goto(base + path);
    const defaultValue = await selected.count() ? await selected.inputValue() : null;
    await page.goto(`${base}${path}?scenario=${scenario}&from=%2Fdocs%2F`);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), `https://brightai.live${path}`);
    await page.reload();
    assert.equal(await selected.inputValue(), value, `${slug} reload`);
    await page.goto(`${base}${path}?scenario=unknown-value-xyz`);
    const fallback = await selected.count() ? await selected.inputValue() : null;
    assert.equal(fallback, defaultValue, `${slug} unknown fallback`);
    await page.goto(`${base}${path}?scenario=`);
    await page.locator('main h1').waitFor();
    await page.goto(`${base}${path}?scenario=legacy-scenario`);
    await page.locator('main h1').waitFor();
    if (slug === 'firewall') {
      await page.goto(`${base}${path}?scenario=demo-v1-summary-redact`);
      assert.equal(await selected.inputValue(), 'REDACT');
    }
    await page.goto(`${base}${path}?scenario=${scenario}`);
    await selected.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(({ name, value }) => {
      const input = [...document.querySelectorAll('input[type="radio"]')]
        .find(item => item.name === name && item.checked);
      return input && input.value !== value;
    }, { name, value }, { timeout: 5000 });
    assert.notEqual(await selected.inputValue(), value, `${slug} keyboard`);
    assert.equal(errors.length, 0, errors.join('\n'));
    assert.ok(!requests.some(url => /\/app\/api\/|\/api\/ai\//.test(url)), 'marketing must not call private APIs');
    results.push({ slug, scenario, status: 'PASS', errors });
    await context.close();
  }
  for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
    for (const slug of ['home', ...products.map(p => p[0])]) {
      const path = slug === 'home' ? '/' : `/products/${slug}/`;
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.goto(base + path);
      const geometry = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth, viewport: innerWidth,
        heading: Boolean(document.querySelector('main h1')),
        rtl: document.documentElement.dir,
      }));
      assert.ok(geometry.width <= width + 1, `${slug} overflow at ${width}: ${geometry.width}`);
      assert.ok(geometry.heading);
      assert.equal(geometry.rtl, 'rtl');
      if ([390, 1440].includes(width)) await page.screenshot({ path: join(out, `${slug}-${width}-reduced.png`) });
      results.push({ slug, width, reducedMotion: true, status: 'PASS' });
      await context.close();
    }
  }
  for (const [slug] of products) {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${base}/products/${slug}/`);
    assert.ok(await page.locator('main h1').count());
    assert.ok((await page.locator('main').innerText()).length > 1000);
    await context.close();
  }
  for (const path of ['/app/lab/firewall/', '/auth/sign-in/']) {
    const response = await fetch(base + path, { redirect: 'manual' });
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
    results.push({ path, cache: response.headers.get('cache-control'), status: 'PASS' });
  }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Tracing.start', { categories: 'devtools.timeline,blink.user_timing', transferMode: 'ReturnAsStream' });
  await page.goto(base + '/products/firewall/?scenario=redact');
  await page.locator('[name="firewall-scenario"][value="ALLOW"]').check();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 2));
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(out, 'firewall-interaction.png') });
  const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end');
  const { stream } = await complete;
  let trace = '';
  for (;;) {
    const chunk = await cdp.send('IO.read', { handle: stream });
    trace += chunk.base64Encoded ? Buffer.from(chunk.data, 'base64').toString() : chunk.data;
    if (chunk.eof) break;
  }
  await cdp.send('IO.close', { handle: stream });
  await writeFile(join(out, 'firewall-performance-trace.json'), trace);
  await context.close();
  await writeFile(join(out, 'results.json'), JSON.stringify(results, null, 2));
  console.log(`Browser checks passed: ${results.length}`);
} finally {
  await browser.close();
}
