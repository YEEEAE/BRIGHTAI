// Start a local server with NEON_AUTH_BASE_URL=https://fixture.invalid/auth and
// NEON_AUTH_JWKS_URL=https://fixture.invalid/jwks (needed to render the account menu).
// Run: PROFILE_SETTINGS_ORIGIN=http://127.0.0.1:4321 node tests/profile-settings.e2e.mjs
// Browser API fixtures exercise UI behavior only; they do not verify server authentication or persistence.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const origin = new URL(process.env.PROFILE_SETTINGS_ORIGIN ?? 'http://127.0.0.1:4321').origin;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/, 'Use a local test server only');
const widths = [320, 390, 768, 1440];
const failures = [];
const routes = [
  { path: '/app/profile/', root: '[data-profile]', login: '[data-profile-login]', details: '[data-profile-details]' },
  { path: '/app/settings/', root: '.settings', login: '[data-login]', details: '[data-settings]' },
];
const browser = await chromium.launch({ channel: 'chrome', headless: true });

try {
  for (const authenticated of [false, true]) {
    const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
    let name = 'Test User';
    let deletionRequest = null;
    const writes = [];
    const sessionToken = 'fixture-session-token-private';
    let linked = [{ providerId: 'credential', createdAt: '2026-01-01T00:00:00.000Z' }];
    const exportData = { account: { name: 'Test User', email: 'user@example.test' } };
    await context.addInitScript(() => {
      window.__accountRefreshCount = 0;
      document.addEventListener('workspace-account-refresh', () => { window.__accountRefreshCount++; });
    });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/auth/api/get-session/') {
        return route.fulfill({ json: authenticated ? {
          user: { id: '11111111-1111-4111-8111-111111111111', name, email: 'user@example.test', emailVerified: true },
          session: { id: 'test-session', userId: '11111111-1111-4111-8111-111111111111', expiresAt: '2099-01-01T00:00:00.000Z' },
        } : null });
      }
      if (authenticated && url.pathname === '/auth/api/token/') return route.fulfill({ json: { token: 'test-token' } });
      if (authenticated && url.pathname === '/auth/api/list-accounts/') return route.fulfill({ json: linked });
      if (authenticated && url.pathname === '/auth/api/list-sessions/') return route.fulfill({ json: [
        { id: 'test-session', token: sessionToken, userAgent: 'Chrome/1 Linux' },
        { id: 'other-session', token: 'fixture-other-token-private', userAgent: 'Firefox/1 Linux' },
      ] });
      if (authenticated && url.pathname === '/auth/api/update-user/') {
        const body = route.request().postDataJSON();
        writes.push({ path: url.pathname, body });
        name = body.name;
        return route.fulfill({ json: { name } });
      }
      if (authenticated && url.pathname === '/auth/api/change-password/') {
        writes.push({ path: url.pathname, body: route.request().postDataJSON() });
        return route.fulfill({ json: { success: true } });
      }
      if (authenticated && url.pathname.startsWith('/app/api/')) {
        if (url.pathname === '/app/api/account/deletion/') {
          if (route.request().method() === 'POST') {
            const body = route.request().postDataJSON();
            writes.push({ path: url.pathname, body });
            deletionRequest = body.operation === 'request' ? { id: 'fixture-request', status: 'PENDING' } : { id: 'fixture-request', status: 'CANCELLED' };
          }
          return route.fulfill({ json: { request: deletionRequest } });
        }
        const body = url.pathname === '/app/api/kernel/' ? { memberships: [] }
          : url.pathname === '/app/api/trial/' ? { status: 'NOT_STARTED' }
            : url.pathname === '/app/api/account/export/' ? exportData : {};
        return route.fulfill({ json: body });
      }
      return route.continue();
    });
    let page = await context.newPage();
    for (const route of routes) {
      const response = await page.goto(origin + route.path, { waitUntil: 'domcontentloaded' });
      assert.equal(response?.status(), 200, route.path);
      await page.locator(route.root).waitFor();
      const state = page.locator(authenticated ? route.details : route.login);
      await state.waitFor({ state: 'visible' });
      if (!authenticated) {
        assert.equal(await page.locator(route.details).isVisible(), false, route.path);
        const destination = new URL(await page.locator(route.login).getAttribute('href'), origin);
        assert.equal(destination.origin, origin);
        assert.equal(destination.pathname, '/auth/sign-in/');
        assert.equal(destination.searchParams.get('returnTo'), route.path);
        await page.locator(route.login).click();
        assert.equal(new URL(page.url()).searchParams.get('returnTo'), route.path);
        await page.close();
        page = await context.newPage();
        await page.goto(origin + route.path, { waitUntil: 'domcontentloaded' });
        await page.locator(route.login).waitFor({ state: 'visible' });
      }
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
        if (size.scroll > size.viewport) failures.push(`${route.path} ${authenticated ? 'authenticated fixture' : 'signed out'} ${width}px overflow: ${JSON.stringify(size)}`);
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
        if (results.violations.length) failures.push(`${route.path} ${authenticated ? 'authenticated fixture' : 'signed out'} ${width}px axe: ${JSON.stringify(results.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]))}`);
      }
      console.log(`Checked ${route.path} ${authenticated ? 'authenticated fixture' : 'signed out'}: widths and axe`);
    }
    if (authenticated) {
      await page.setViewportSize({ width: 1440, height: 900 });
      const check = async (label, fn) => {
        try { await fn(); console.log(`PASS fixture: ${label}`); }
        catch (error) { failures.push(`${label}: ${error.message}`); }
      };
      await check('name update and account menu refresh', async () => {
        await page.locator('[data-name-form] input').fill('Updated Name');
        await page.locator('[data-name-form] button').click();
        await page.locator('[data-status]').filter({ hasText: 'تم حفظ الاسم.' }).waitFor({ timeout: 5000 });
        assert.deepEqual(writes.find(item => item.path === '/auth/api/update-user/')?.body, { name: 'Updated Name' });
        assert.equal(await page.evaluate(() => window.__accountRefreshCount), 1);
        await page.locator('[data-workspace-account] summary').focus();
        await page.keyboard.press('Enter');
        await page.locator('[data-account-name]').filter({ hasText: 'Updated Name' }).waitFor({ timeout: 5000 });
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('[data-workspace-account]').evaluate(el => el.open), false);
        assert.equal(await page.locator('[data-workspace-account] summary').evaluate(el => el === document.activeElement), true);
      });
      await check('password mismatch blocks POST', async () => {
        const form = page.locator('[data-password-form]');
        assert.equal(await form.isVisible(), true);
        await form.locator('[name=currentPassword]').fill('current-password');
        await form.locator('[name=newPassword]').fill('new-password');
        await form.locator('[name=confirmPassword]').fill('different-password');
        await form.locator('button').click();
        await page.locator('#password-error').filter({ hasText: 'غير متطابقتين' }).waitFor({ timeout: 5000 });
        assert.equal(await form.locator('[name=confirmPassword]').getAttribute('aria-invalid'), 'true');
        assert.equal(await form.locator('[name=confirmPassword]').evaluate(el => el === document.activeElement), true);
        assert.equal(writes.filter(item => item.path === '/auth/api/change-password/').length, 0);
      });
      await check('session tokens absent from DOM', async () => {
        await page.locator('[data-sessions] li').first().waitFor({ timeout: 5000 });
        const html = await page.content();
        assert.ok(!html.includes(sessionToken));
        assert.ok(!html.includes('fixture-other-token-private'));
      });
      await check('deep-link keyboard focus', async () => {
        const link = page.locator('.settings-nav a[href="#security"]');
        await link.focus();
        await page.keyboard.press('Enter');
        assert.equal(new URL(page.url()).hash, '#security');
        await page.waitForFunction(() => document.activeElement?.id === 'security-heading', null, { timeout: 5000 });
      });
      await check('reduced-motion preference', async () => {
        assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);
        await page.locator('[data-prefs] [name=motion][value=reduce]').check();
        assert.equal(await page.locator('[data-prefs] [name=motion][value=reduce]').isChecked(), true);
        assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduce');
        assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('brightai:prefs:v1'))).motion, 'reduce');
      });
      await check('export download', async () => {
        const downloadPromise = page.waitForEvent('download', { timeout: 5000 });
        await page.locator('[data-export]').click();
        const download = await downloadPromise;
        assert.match(download.suggestedFilename(), /^brightai-account-\d{4}-\d{2}-\d{2}\.json$/);
        assert.deepEqual(JSON.parse(await readFile(await download.path(), 'utf8')), exportData);
      });
      await check('deletion enable, request and cancel', async () => {
        const form = page.locator('[data-delete-form]');
        await page.locator('[data-deletion-status]').filter({ hasText: 'لا يوجد طلب حذف' }).waitFor({ timeout: 5000 });
        await page.locator('[data-open-deletion]').click();
        const submit = form.locator('button');
        assert.equal(await submit.isDisabled(), true);
        await form.locator('[name=confirmation]').fill('حذف');
        assert.equal(await submit.isDisabled(), true);
        await form.locator('[name=acknowledge]').check();
        assert.equal(await submit.isEnabled(), true);
        await submit.click();
        await page.locator('[data-cancel-deletion]').waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await form.isVisible(), false);
        assert.deepEqual(writes.filter(item => item.path === '/app/api/account/deletion/').map(item => item.body), [{ operation: 'request', confirmation: 'DELETE' }]);
        page.once('dialog', dialog => dialog.accept());
        await page.locator('[data-cancel-deletion]').click();
        await page.locator('[data-deletion-status]').filter({ hasText: 'ملغى' }).waitFor({ timeout: 5000 });
        await page.locator('[data-open-deletion]').click();
        assert.equal(await form.isVisible(), true);
        await page.keyboard.press('Escape');
        assert.deepEqual(writes.filter(item => item.path === '/app/api/account/deletion/').map(item => item.body), [{ operation: 'request', confirmation: 'DELETE' }, { operation: 'cancel' }]);
      });
      await check('Google-only account hides the password form', async () => {
        linked = [{ providerId: 'google', createdAt: '2026-01-01T00:00:00.000Z' }];
        await page.goto(origin + '/app/settings/', { waitUntil: 'domcontentloaded' });
        await page.locator('[data-settings]').waitFor({ state: 'visible' });
        await page.locator('[data-password-managed]').waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await page.locator('[data-password-local]').isVisible(), false);
        assert.match(await page.locator('[data-providers]').textContent(), /Google/);
      });
    }
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], failures.join('\n'));
