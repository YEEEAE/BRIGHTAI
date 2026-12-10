import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const reference = process.argv[2];
assert.ok(reference, 'Supply the path to Profile.html');
const origin = new URL(process.env.PROFILE_SETTINGS_ORIGIN ?? 'http://127.0.0.1:45886');
assert.equal(origin.hostname, '127.0.0.1');
const evidence = fileURLToPath(new URL('.', import.meta.url));
const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const subject = '11111111-1111-4111-8111-111111111111';
const workspace = '22222222-2222-4222-8222-222222222222';
const second = '33333333-3333-4333-8333-333333333333';
const user = { id: subject, name: 'حساب التحقق المحلي', email: 'profile@example.test', emailVerified: true, createdAt: '2026-12-08T08:00:00Z' };
const session = { id: 'test-session', userId: subject, createdAt: '2026-12-09T08:00:00Z', expiresAt: '2099-01-01T00:00:00Z' };
const members = [
  { tenant_id: workspace, name: 'مساحة التحقق', role: 'OWNER' },
  { tenant_id: second, name: 'المساحة الثانية', role: 'MEMBER' },
];
const lifecycle = { started_at: '2026-12-08T08:00:00Z', expires_at: '2026-12-10T08:00:00Z', read_only_until: '2026-12-11T08:00:00Z', remaining_ms: 72000000, can_write: true, can_read: true, can_export: true };
const browser = await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block' });
const page = await context.newPage();
const ref = await context.newPage();
const devtools = await context.newCDPSession(page);
await devtools.send('Performance.enable');
const errors = [];
page.on('pageerror', error => errors.push(error.message));
let fixture = {};
let countRequests = 0;
const active = { tenant_id: workspace, state: 'active', purge_confirmed: false, lifecycle };

await ref.route(origin.origin + '/r86-reference', route => route.fulfill({
  contentType: 'text/html',
  body: fixtureReference,
}));
const fixtureReference = await readFile(reference, 'utf8');
await page.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.origin !== origin.origin) return route.abort();
  switch (url.pathname) {
    case '/auth/api/get-session/':
      if (fixture.delay) await fixture.delay;
      if (fixture.failed) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: fixture.anon ? null : { user: { ...user, emailVerified: !fixture.unverified }, session } });
    case '/auth/api/token/': return route.fulfill({ json: { token: 'fixture-bearer' } });
    case '/auth/api/list-sessions/':
      if (!url.searchParams.has('view')) return route.fulfill({ json: [] });
      assert.equal(url.searchParams.get('view'), 'count');
      countRequests++;
      return route.fulfill({ json: { count: 2 } });
    case '/app/api/kernel/':
      if (fixture.membershipFailure) return route.fulfill({ status: 503, json: {} });
      const selected = url.searchParams.get('workspace') === second ? members[1] : members[0];
      const owner = selected.role === 'OWNER';
      return route.fulfill({ json: { memberships: fixture.empty ? [] : members, tenant: fixture.empty ? null : selected, canManageMembers: owner, canManageProducts: owner } });
    case '/app/api/trial/workspace/summary/':
      if (fixture.trialFailure) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({ json: fixture.summary ?? active });
    default: return route.continue();
  }
});

const goto = () => page.goto(origin.origin + '/app/profile/', { waitUntil: 'domcontentloaded' });
const profile = page.locator('[data-profile]');
const trial = profile.locator('[data-profile-trial]');
const capture = (target, name) => target.screenshot({ path: evidence + name + '.png', fullPage: true, animations: 'disabled', timeout: 10000 });
const textVisible = async (locator, pattern) => locator.filter({ hasText: pattern }).waitFor({ state: 'visible' });
async function anchors(target, isReference) {
  return target.evaluate(isReference => {
    const selectors = isReference
      ? ['.topbar', '.right-column .card', '.card-secondary', '.card-panel', '.management-section .card']
      : ['.profile-top', '.account-grid .card-white', '.card-secondary', '.card-panel', '.management-section'];
    return selectors.map(selector => {
      const element = document.querySelector(selector);
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const strip = element.querySelector('.card-strip');
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, radius: style.borderTopLeftRadius, color: style.backgroundColor, strip: strip && getComputedStyle(strip).backgroundColor };
    });
  }, isReference);
}

try {
  const pairs = [];
  const violations = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await ref.setViewportSize({ width, height: 900 });
    await Promise.all([goto(), ref.goto(origin.origin + '/r86-reference', { waitUntil: 'domcontentloaded' })]);
    await textVisible(trial, 'نشطة');
    await textVisible(profile.locator('[data-profile-sessions]'), '2');
    await profile.locator('[data-member-name]').first().waitFor();
    await Promise.all([page.evaluate(() => document.fonts.ready), ref.evaluate(() => document.fonts.ready)]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, String(width));
    assert.equal(await profile.locator('.product-item').count(), 5);
    if ([320, 390, 768, 1440].includes(width)) {
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      violations.push({ width, issues: result.violations.map(issue => ({ id: issue.id, nodes: issue.nodes.map(node => node.target) })) });
    }
    const referenceAnchors = await anchors(ref, true);
    const applicationAnchors = await anchors(page, false);
    for (const [i, element] of applicationAnchors.entries()) {
      const expected = referenceAnchors[i];
      for (const property of ['x', 'width']) assert.ok(Math.abs(element[property] - expected[property]) <= 1, `${width}px anchor ${i} ${property}`);
      for (const property of ['radius', 'color', 'strip']) assert.equal(element[property], expected[property]);
    }
    assert.ok(Math.abs(applicationAnchors[1].y - referenceAnchors[1].y) <= 1, `${width}px identity top`);
    pairs.push({ width, reference: referenceAnchors, application: applicationAnchors });
    await capture(ref, 'reference-' + width);
    await capture(page, 'profile-' + width);
  }
  const details = profile.getByRole('button', { name: 'تفاصيل العضوية' }).first();
  await details.focus();
  await details.press('Enter');
  assert.equal(await details.getAttribute('aria-expanded'), 'true');
  await textVisible(profile.locator('[data-member-permissions]').first(), 'إدارة إتاحة المنتجات');
  await capture(page, 'membership-expanded');
  await details.press('Space');
  assert.equal(await details.getAttribute('aria-expanded'), 'false');
  await profile.getByRole('button', { name: 'تفاصيل العضوية' }).last().press('Enter');
  await textVisible(profile.locator('[data-member-member-admin]').last(), 'غير متاحة لهذا الحساب');
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: origin.origin });
  await profile.locator('[data-profile-copy]').click();
  await textVisible(profile.locator('[data-profile-copy-status]'), 'تم نسخ معرّف الحساب');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), subject);
  await context.clearPermissions();
  assert.match(await profile.getByRole('link', { name: 'تعديل الحساب' }).getAttribute('href'), /settings/);
  assert.match(await profile.getByRole('link', { name: 'متابعة التجربة' }).getAttribute('href'), /workspace/);
  await page.setViewportSize({ width: 390, height: 850 });

  let finishLoading;
  fixture = { delay: new Promise(resolve => { finishLoading = resolve; }) };
  await goto();
  await profile.locator('[data-profile-loading]').waitFor();
  await capture(page, 'account-loading');
  finishLoading();
  await textVisible(trial, 'نشطة');
  const states = [
    { label: 'unverified-empty', settings: { unverified: true, empty: true }, target: '[data-profile-email-status]', text: 'بانتظار التوثيق' },
    { label: 'pre-activation', settings: { summary: { tenant_id: null, state: 'pending_consent' } }, target: '[data-profile-trial]', text: 'بانتظار الموافقة' },
    { label: 'read-only', settings: { summary: { ...active, state: 'read_only_export', lifecycle: { ...lifecycle, can_write: false, remaining_ms: 0 } } }, target: '[data-profile-trial]', text: 'للقراءة والتصدير فقط' },
    { label: 'expired-unconfirmed', settings: { summary: { ...active, state: 'purged', lifecycle: { ...lifecycle, can_write: false, can_read: false, can_export: false, remaining_ms: 0 } } }, target: '[data-profile-trial]', text: 'انتهت فترة الإتاحة' },
    { label: 'purge-confirmed', settings: { summary: { ...active, state: 'purged', purge_confirmed: true, lifecycle: { ...lifecycle, can_write: false, can_read: false, can_export: false, remaining_ms: 0 } } }, target: '[data-profile-trial]', text: 'حُذفت محتويات المساحة' },
    { label: 'membership-error', settings: { membershipFailure: true }, target: '[data-profile-memberships-status]', text: 'تعذر تحميل العضويات' },
    { label: 'trial-error', settings: { trialFailure: true }, target: '[data-profile-trial]', text: 'تعذر تحميل حالة التجربة' },
    { label: 'account-error', settings: { failed: true }, target: '[data-profile-state-message]', text: 'تعذر التحقق من الحساب' },
    { label: 'signed-out', settings: { anon: true }, target: '[data-profile-state-message]', text: 'سجّل الدخول' },
  ];
  for (const item of states) {
    fixture = item.settings;
    await goto();
    await textVisible(profile.locator(item.target), item.text);
    if (fixture.empty) await profile.locator('[data-profile-empty]').waitFor();
    await capture(page, item.label);
  }
  fixture = { failed: true };
  await goto();
  await profile.locator('[data-profile-retry]').waitFor();
  fixture = {};
  await profile.locator('[data-profile-retry]').click();
  await textVisible(trial, 'نشطة');
  page.on('dialog', dialog => dialog.dismiss());
  await profile.locator('[data-request-sign-out]').click();
  const dialog = page.locator('[data-sign-out-dialog]');
  await dialog.waitFor();
  await capture(page, 'sign-out-dialog');
  await page.keyboard.press('Escape');
  assert.equal(await dialog.isVisible(), false);
  await page.locator('[data-profile] a[href="/app/settings/#account"]').filter({ hasText: 'تعديل الحساب' }).click();
  await page.waitForURL('**/app/settings/#account');
  await goto();
  await textVisible(trial, 'نشطة');
  await profile.getByRole('link', { name: 'متابعة التجربة' }).click();
  await page.waitForURL('**/app/trial/workspace/');
  assert.ok(countRequests >= widths.length);
  assert.deepEqual(errors, []);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await goto();
  await profile.locator('[data-profile-details]').waitFor();
  const frameTimes = await profile.locator('.card-strip').first().evaluate(strip => new Promise(resolve => {
    const durations = [];
    let previous;
    function sample(now) {
      if (previous !== undefined) durations.push(now - previous);
      previous = now;
      if (durations.length < 40) requestAnimationFrame(sample);
      else resolve({ animation: getComputedStyle(strip).animationName, durations });
    }
    requestAnimationFrame(sample);
  }));
  assert.notEqual(frameTimes.animation, 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await profile.locator('.card-strip').first().evaluate(strip => getComputedStyle(strip).animationName), 'none');
  const metrics = Object.fromEntries((await devtools.send('Performance.getMetrics')).metrics
    .filter(metric => ['LayoutCount', 'RecalcStyleCount', 'TaskDuration', 'ScriptDuration'].includes(metric.name))
    .map(metric => [metric.name, metric.value]));
  await writeFile(evidence + 'browser-results.json', JSON.stringify({
    pairs, violations, states: states.map(item => item.label), countRequests, frameTimes, metrics,
  }, null, 2) + '\n');
  assert.deepEqual(violations.flatMap(item => item.issues), [], 'Accessibility violations');
  console.log('PASS nine-width comparison, profile states, keyboard disclosure, retry, modal and navigation');
} finally {
  await browser.close();
}
