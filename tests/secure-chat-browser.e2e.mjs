import assert from 'node:assert/strict';
import test from 'node:test';
import { chatApi, labPath, provisionChatAssessment, startSecureChatLab } from './helpers/secure-chat-lab-fixture.mjs';

function confidential(headers) {
  const directives = headers['content-security-policy'].split(';').map(value => value.trim());
  assert.deepEqual(directives.filter(value => value.startsWith('script-src ')), ["script-src 'self'"]);
  assert.deepEqual(directives.filter(value => value.startsWith('connect-src ')), ["connect-src 'self'"]);
  assert.match(headers['cache-control'], /\bprivate\b.*\bno-store\b/);
  assert.match(headers['x-robots-tag'], /noindex/);
}

test('LB-02: actual Chrome, real SSR session gate and governed synthetic completion', { timeout: 40000 }, async t => {
  const fixture = await startSecureChatLab(t);
  const { origin, authCalls, providerCalls } = fixture;
  const { chromium } = await import(process.env.BRIGHTAI_PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await chromium.launch({
    executablePath: process.env.BRIGHTAI_CHROME_EXECUTABLE, headless: true,
  });
  t.after(() => browser.close());
  const context = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const external = [], telemetry = [], errors = [], outputCanaryPaths = [], promptRequests = [];
  let prompt;
  page.on('pageerror', () => errors.push('uncaught page error'));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      external.push('non-loopback request');
      return route.abort();
    }
    if (/\/api\/observability\/?|measurement\.mjs|posthog|sentry/.test(url.pathname)) telemetry.push('telemetry request');
    const body = route.request().postData();
    if (body?.includes('SEO15OUTPUTCANARY')) outputCanaryPaths.push(url.pathname);
    if (prompt && (body?.includes(prompt) || decodeURI(url.href).includes(prompt))) {
      promptRequests.push({ path: url.pathname, method: route.request().method() });
    }
    return route.continue();
  });

  const legacy = await context.request.get(`${origin}/app/secure-chat/`, { maxRedirects: 0 });
  assert.equal(legacy.status(), 301);
  assert.equal(new URL(legacy.headers().location, origin).pathname, labPath);
  const anonymous = await context.request.get(`${origin}${labPath}`, { maxRedirects: 0 });
  assert.equal(anonymous.status(), 302);
  const signIn = new URL(anonymous.headers().location, origin);
  assert.equal(signIn.origin, origin);
  assert.equal(signIn.searchParams.get('returnTo'), labPath);
  confidential(anonymous.headers());
  assert.equal((await providerCalls()).length, 0);

  const { assessment } = await provisionChatAssessment(context.request, fixture);
  const response = await page.goto(`${origin}${labPath}?assessment=${assessment.id}`);
  assert.equal(response.status(), 200);
  const headers = await response.allHeaders();
  confidential(headers);
  assert.equal(headers['x-brightai-lab-session'], 'verified');
  assert.equal(authCalls.signIn, 1);
  assert.ok(authCalls.verifiedSession > 0 && authCalls.jwks > 0);
  assert.equal(await page.locator('[data-monitoring-gate], script[src="/measurement.mjs"]').count(), 0);
  assert.equal(await page.evaluate(() => typeof window.gtag), 'undefined');

  await page.locator('#chatAssessmentContext').filter({ hasText: 'التقييم المرتبط:' }).waitFor();
  await page.locator('#chatAssessment').selectOption(assessment.id);
  const catalog = JSON.parse(await page.locator('#chatComposer').getAttribute('data-chat-scenario-catalog'));
  await page.locator('#chatTopic').selectOption('governance');
  await page.locator('#chatDetail').selectOption('standard');
  prompt = catalog.messages.governance.standard;
  assert.ok(typeof prompt === 'string' && prompt.length > 0);
  await page.locator('#composerInput').fill(prompt);
  const chatResponse = phase => page.waitForResponse(result =>
    new URL(result.url()).pathname === chatApi && result.request().method() === 'POST' &&
    result.request().postDataJSON()?.phase === phase);
  const [review] = await Promise.all([chatResponse('review'), page.locator('#sendBtn').click()]);
  assert.equal(review.status(), 200);
  assert.equal((await review.json()).mode, 'PREFLIGHT');
  assert.equal((await providerCalls()).length, 0, 'Review alone must not dispatch a provider request');
  const confirm = page.getByRole('button', { name: /إرسال بعد المراجعة|متابعة بالمحتوى الآمن/ });
  const [send] = await Promise.all([chatResponse('send'), confirm.click()]);
  const result = await send.json();
  assert.equal(send.status(), 200, `Authorized browser send: ${result.code ?? 'UNEXPECTED_RESPONSE'}`);
  assert.match(send.request().headers()['content-type'], /^application\/json\b/);
  assert.match(send.headers()['cache-control'], /no-store/);
  assert.equal(result.intelligence.authority, 'ADVISORY_ONLY');
  assert.equal(result.generative_ui.contract, 'aigas-generative-ui-v1');
  const literal = page.getByText('<b>SEO15OUTPUTCANARY</b>', { exact: false }).first();
  await literal.waitFor();
  assert.equal(await page.locator('b').filter({ hasText: 'SEO15OUTPUTCANARY' }).count(), 0);
  await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'SEO15OUTPUTCANARY' })));
  // Drain browser-side work queued by error listeners without sending a request.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const storage = await page.evaluate(() => [Object.entries(localStorage), Object.entries(sessionStorage), location.href]);
  const persisted = JSON.stringify(storage);
  assert.ok(!persisted.includes('SEO15OUTPUTCANARY') && !persisted.includes(prompt), 'No conversation content in storage or URL');
  assert.deepEqual(outputCanaryPaths, []);
  assert.deepEqual(promptRequests, [
    { path: chatApi, method: 'POST' }, // review
    { path: chatApi, method: 'POST' }, // confirmed send
  ]);
  assert.deepEqual(telemetry, []);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  const dispatches = await providerCalls();
  assert.equal(dispatches.length, 1);
  assert.equal(dispatches[0].operation, 'secure-chat/trial-completion');
  t.diagnostic(JSON.stringify({
    regression: 'LB-02', browser: `Chromium ${browser.version()}`, postgresMajor: 18,
    legacy: 301, anonymous: 302, authenticated: 200, review: 200, send: 200,
    fixtureDispatches: 1, externalRequests: 0, telemetryRequests: 0, pageErrors: 0,
    confidentialHeaders: true, literalRendering: true, conversationContentStored: false, promptPostCount: 2,
  }));
});
