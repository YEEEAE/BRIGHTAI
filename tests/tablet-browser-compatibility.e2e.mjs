import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { bootDesignHarness, seedDesignWorkspace } from './helpers/design-harness.mjs';
import { openAuthenticatedPage } from './helpers/design-browser.mjs';
import { collectInternalOverflow } from './helpers/desktop-workspace.mjs';
import { TABLET_PRODUCTS, expectedMode, measureTablet, setTheme, settle, tabletPath, waitWorkspace } from './helpers/tablet-workspace.mjs';

const playwright = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
const fixture = await bootDesignHarness({ databaseVar: 'GD20_COMPATIBILITY_TEST_DATABASE_URL' });
assert.ok(fixture, 'Set GD20_COMPATIBILITY_TEST_DATABASE_URL to a dedicated local test database.');
const results = [];
const failures = [];
const output = process.env.GD20_COMPATIBILITY_RESULTS;
const screenshots = process.env.GD20_COMPATIBILITY_SCREENSHOTS;
try {
  if (screenshots) await mkdir(screenshots, { recursive: true });
  await seedDesignWorkspace(fixture);
  for (const engine of ['webkit', 'firefox']) {
    let browser;
    try {
      browser = await playwright[engine].launch();
      for (const product of TABLET_PRODUCTS) {
        const { context, page, response, pageErrors } = await openAuthenticatedPage(browser, fixture, tabletPath(product), {
          width: 820, height: 1180, reducedMotion: 'reduce', hasTouch: engine === 'webkit', isMobile: engine === 'webkit',
        });
        try {
          page.setDefaultTimeout(8000);
          assert.equal(response.status(), 200);
          await waitWorkspace(page, product);
          for (const theme of ['light', 'dark']) {
            await page.setViewportSize({ width: 820, height: 1180 });
            await settle(page);
            await setTheme(page, theme, { touch: engine === 'webkit' });
            for (const [width, height] of [[820, 1180], [1180, 820], [1366, 1024]]) {
              await page.setViewportSize({ width, height });
              await settle(page);
              const layout = await measureTablet(page);
              const overflow = await collectInternalOverflow(page);
              const entry = { engine, product, theme, width, height, layout, internalOverflow: overflow.offenders };
              results.push(entry);
              if (layout.overflow > 1 || layout.textDirection !== 'rtl' || overflow.offenders.length ||
                  product !== 'settings' && layout.mode !== expectedMode(width)) failures.push(entry);
            }
          }
          if (product !== 'settings') {
            await page.setViewportSize({ width: 820, height: 1180 });
            await settle(page);
            const toggle = page.locator('.lab-toggle');
            const drawer = page.locator('#lab-drawer');
            if (engine === 'webkit') await toggle.tap();
            else { await toggle.focus(); await page.keyboard.press('Enter'); }
            await drawer.waitFor({ timeout: 5000 });
            await page.setViewportSize({ width: 1180, height: 820 });
            await settle(page);
            assert.equal(await drawer.evaluate(el => el.open && el.contains(document.activeElement)), true);
            await page.keyboard.press('Escape');
            await drawer.waitFor({ state: 'hidden', timeout: 5000 });
            await page.waitForFunction(() => document.activeElement === document.querySelector('.lab-toggle'), null, { timeout: 5000 });
          } else {
            await page.setViewportSize({ width: 820, height: 1180 });
            await settle(page);
            const opener = page.locator('.lab-nav-mobile [data-nav-open]');
            assert.equal(await opener.evaluate(el => getComputedStyle(el).color), 'rgb(23, 23, 23)');
            await opener.focus();
            if (engine === 'webkit') await opener.tap();
            else await page.keyboard.press('Enter');
            const active = page.locator('#lab-navigation [data-nav-settings][aria-current="page"]');
            await active.waitFor();
            await page.keyboard.press('Escape');
            await active.waitFor({ state: 'hidden' });
            await page.waitForFunction(() => document.activeElement === document.querySelector('.lab-nav-mobile [data-nav-open]'), null, { timeout: 5000 });
            if (screenshots) await page.screenshot({ path: join(screenshots, `${engine}-settings-dark-after-navigation.png`) });
          }
          assert.deepEqual(pageErrors, []);
        } catch (error) {
          failures.push({ engine, product, error: error.message });
        } finally {
          await context.close();
          if (output) await writeFile(output, JSON.stringify({ results, failures }, null, 2) + '\n');
        }
      }
    } catch (error) {
      failures.push({ engine, error: error.message });
    } finally { await browser?.close(); }
  }
} finally {
  await fixture.close();
  if (output) await writeFile(output, JSON.stringify({ results, failures }, null, 2) + '\n');
}
console.log(JSON.stringify({ layouts: results.length, failures: failures.length }));
assert.equal(failures.length, 0, 'See GD20_COMPATIBILITY_RESULTS for engine-specific findings.');
