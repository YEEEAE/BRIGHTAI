// R12.6-D04 — local verification of the Human Gate preview.
// Requires Playwright with Chrome installed. Run from the repository root:
//   node Design/R12.6-D04/verify.cjs
// Every assertion is local; nothing is sent to the network and no claim is made
// about a live session, a server decision, or production behaviour.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const dir = __dirname;
const url = pathToFileURL(dir + '/index.html').href;
const tokens = JSON.parse(fs.readFileSync(dir + '/../R12.6-D00/DESIGN-TOKENS.json', 'utf8')).css;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  try {
    // ---------- Desktop: tokens, structure, decision flow ----------
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    await page.route('**/*', route => route.request().url().startsWith('file:') ? route.continue() : route.abort());
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);

    // D00 token values exist untouched on the document root.
    const missing = await page.evaluate(list => list.filter(name => !getComputedStyle(document.documentElement).getPropertyValue(name).trim()), Object.keys(tokens));
    assert.deepEqual(missing, [], 'D00 token missing');

    // Every visible text node keeps AA contrast on the surface it actually sits on.
    const contrast = async label => {
      const failures = await page.evaluate(() => {
        const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
        const lum = channels => {
          const a = channels.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
          return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
        };
        const ratio = (fg, bg) => {
          const a = lum(rgb(fg)), b = lum(rgb(bg));
          const [hi, lo] = a > b ? [a, b] : [b, a];
          return (hi + 0.05) / (lo + 0.05);
        };
        const background = node => {
          let current = node;
          while (current) {
            const value = getComputedStyle(current).backgroundColor;
            if (value && !value.includes('rgba(0, 0, 0, 0)')) return value;
            current = current.parentElement;
          }
          return 'rgb(255, 255, 255)';
        };
        const bad = [];
        for (const node of document.querySelectorAll('body *')) {
          const style = getComputedStyle(node);
          if (!node.textContent.trim() || style.visibility === 'hidden' || style.display === 'none') continue;
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          const value = ratio(style.color, background(node));
          if (value < (large ? 3 : 4.5)) bad.push(node.className + ' ' + value.toFixed(2) + ':1');
        }
        return bad.filter((item, index, list) => list.indexOf(item) === index);
      });
      assert.deepEqual(failures, [], 'contrast below AA in ' + label);
    };
    await contrast('pending');

    // Pending: the four layers are separate, execution is never implied.
    await page.screenshot({ path: dir + '/human-gate-1440.png', fullPage: true });
    assert.equal(await page.locator('#inboxList .inbox-row').count(), 6);
    assert(await page.getByText('استشارية فقط · ADVISORY_ONLY').isVisible());
    assert(await page.getByText('لا يوجد إذن تنفيذ.').isVisible());
    assert(await page.getByText('لم يُنفَّذ').first().isVisible());
    assert.equal(await page.locator('#recordBtn').isDisabled(), true);
    assert.equal(await page.locator('#rationale').isEnabled(), true);
    assert.equal(await page.locator('[data-action="advisory"]').isEnabled(), true);

    // Approve / reject are identical in geometry.
    const boxes = await page.locator('.option-card').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect();
      return { w: Math.round(box.width), h: Math.round(box.height) };
    }));
    assert.equal(boxes.length, 2);
    assert.deepEqual(boxes[0], boxes[1], 'approve and reject options differ in size');

    // Rationale contract: 2–500 characters after trim, decision required.
    await page.click('.option-card[data-option="APPROVE"]');
    assert.equal(await page.locator('#recordBtn').isDisabled(), true, 'record enabled without rationale');
    await page.fill('#rationale', ' ');
    assert.equal(await page.locator('#recordBtn').isDisabled(), true);
    await page.fill('#rationale', 'ط');
    assert.equal(await page.locator('#recordBtn').isDisabled(), true);
    await page.fill('#rationale', 'اعتماد تجريبي بعد مراجعة الأدلة.');
    assert.equal(await page.locator('#recordBtn').isEnabled(), true);

    // Confirmation dialog: focus, Escape, and the honest execution statement.
    await page.click('#recordBtn');
    assert(await page.locator('#confirmDialog').evaluate(dialog => dialog.open));
    const summary = await page.locator('#confirmSummary').innerText();
    assert.match(summary, /اعتماد/);
    assert.match(summary, /NOT_EXECUTED/);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#confirmDialog').evaluate(dialog => dialog.open), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'recordBtn');

    // Confirm records locally, moves to read-only, and never claims execution.
    await page.click('#recordBtn');
    await page.click('#confirmSubmit');
    await page.waitForTimeout(120);
    assert.equal(await page.locator('#confirmSubmit').isDisabled(), true, 'double submit possible');
    await page.waitForTimeout(700);
    assert.equal(await page.locator('#confirmDialog').evaluate(dialog => dialog.open), false);
    assert(await page.locator('.pill[data-status="APPROVED"]').first().isVisible());
    assert.equal(await page.locator('#decTitle').innerText(), 'القرار المسجّل');
    assert(await page.getByText('NOT_EXECUTED').first().isVisible());
    assert.equal(await page.locator('#recordBtn').count(), 0, 'closed request still offers a decision');
    assert.equal(await page.locator('#rationale').count(), 0);
    const approvedTimeline = await page.locator('.timeline').innerText();
    assert.match(approvedTimeline, /approval\.decided/);
    assert.match(approvedTimeline, /scenario\.policy_preflight/);
    await page.screenshot({ path: dir + '/state-approved.png', fullPage: true });

    // Reject path, same weight and same lock.
    await page.click('[data-mode="pending"]');
    await page.click('.option-card[data-option="REJECT"]');
    await page.fill('#rationale', 'رفض تجريبي لعدم اكتمال الأدلة.');
    await page.click('#recordBtn');
    await page.click('#confirmSubmit');
    await page.waitForTimeout(800);
    assert(await page.locator('.pill[data-status="REJECTED"]').first().isVisible());
    assert.equal(await page.locator('#decTitle').innerText(), 'القرار المسجّل');
    await page.screenshot({ path: dir + '/state-rejected.png', fullPage: true });

    // Rejecting does not add a Secure Chat preflight event.
    assert.doesNotMatch(await page.locator('.timeline').innerText(), /scenario\.policy_preflight/);

    // ---------- States ----------
    await page.click('[data-mode="expired"]');
    assert.match(await page.locator('.block-banner').first().innerText(), /REQUEST_EXPIRED/);
    assert.equal(await page.locator('[data-action="advisory"]').isDisabled(), true);
    await page.screenshot({ path: dir + '/state-expired.png', fullPage: true });

    await page.click('[data-mode="unauthorized"]');
    await contrast('unauthorized');
    const cases = {
      role: 'ROLE_NOT_PERMITTED',
      self: 'SELF_REVIEW',
      readonly: 'TRIAL_READ_ONLY',
      binding: 'BINDING_INVALID'
    };
    for (const [key, code] of Object.entries(cases)) {
      await page.click('[data-block="' + key + '"]');
      const banner = await page.locator('.block-banner').first().innerText();
      assert.match(banner, new RegExp(code), 'missing block code ' + code);
      assert.equal(await page.locator('[data-action="advisory"]').isDisabled(), key === 'readonly');
      assert.equal(await page.locator('#recordBtn').isDisabled(), true, 'blocked reviewer can record: ' + key);
      assert.equal(await page.locator('#rationale').isDisabled(), true, 'blocked reviewer can type: ' + key);
      if (key === 'role') await page.screenshot({ path: dir + '/state-unauthorized.png', fullPage: true });
      if (key === 'self') await page.screenshot({ path: dir + '/state-self-review.png', fullPage: true });
    }
    // A blocked reviewer sees why, and every control that could record is inert.
    assert.equal(await page.locator('#recordBtn').isDisabled(), true);
    assert.equal(await page.locator('#rationale').isDisabled(), true);
    assert.equal(await page.locator('.option-card input').first().isDisabled(), true);

    await page.click('[data-mode="unavailable"]');
    assert(await page.getByText('تعذّر تحميل مساحة العمل').isVisible());
    assert(await page.locator('[data-action="retry"]').isVisible());
    assert.doesNotMatch(await page.locator('#inboxList').innerText(), /لا توجد طلبات داخل مساحة العمل/);
    await page.screenshot({ path: dir + '/state-unavailable.png', fullPage: true });

    await page.click('[data-mode="empty"]');
    assert.match(await page.locator('#inboxList').innerText(), /لا توجد طلبات داخل مساحة العمل/);
    assert.match(await page.locator('#centerColumn').innerText(), /اختر طلبًا للمراجعة/);
    await page.screenshot({ path: dir + '/state-empty.png', fullPage: true });

    await page.click('[data-mode="loading"]');
    assert.equal(await page.locator('.skeleton').count() > 0, true);
    await page.screenshot({ path: dir + '/state-loading.png', fullPage: true });

    // ---------- Advisory provider states ----------
    await page.click('[data-mode="pending"]');
    await page.click('[data-provider="unconfigured"]');
    assert.match(await page.locator('.advisory-error').innerText(), /NO_APPROVED_MODEL/);
    await page.screenshot({ path: dir + '/state-advisory-unavailable.png', fullPage: true });
    await page.click('[data-provider="quota"]');
    assert.match(await page.locator('.advisory-error').innerText(), /INFERENCE_QUOTA_EXCEEDED/);
    await page.click('[data-provider="ready"]');
    await page.click('[data-action="advisory"]');
    assert.match(await page.locator('.advisory').innerText(), /جارٍ طلب التوصية/);
    await page.waitForTimeout(700);
    const advisory = await page.locator('.advisory').innerText();
    assert.match(advisory, /ADVISORY_ONLY/);
    assert.match(advisory, /التوصية:/);
    assert.match(await page.locator('.timeline').innerText(), /approval\.advisory\.completed/);
    await page.screenshot({ path: dir + '/state-advisory-ready.png', fullPage: true });

    // ---------- Inbox search and filter ----------
    await page.fill('#inboxSearch', 'REQ-2C7E334');
    assert.equal(await page.locator('#inboxList .inbox-row').count(), 1);
    await page.fill('#inboxSearch', '');
    await page.selectOption('#inboxFilter', 'APPROVED');
    assert.equal(await page.locator('#inboxList .inbox-row').count(), 1);
    assert.equal(await page.locator('#clearFiltersBtn').isVisible(), true);
    await page.click('#clearFiltersBtn');
    assert.equal(await page.locator('#inboxList .inbox-row').count(), 6);

    // ---------- Responsive ----------
    for (const [width, height] of [[1440, 1000], [1024, 900], [768, 1024], [390, 844], [320, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.equal(overflow <= 0, true, 'horizontal overflow at ' + width);
      if (width <= 860) {
        assert.equal(await page.locator('#openNavBtn').isVisible(), true);
        await page.click('#openNavBtn');
        await page.waitForTimeout(260);
        assert.equal(await page.locator('#appSidebar').isVisible(), true);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'closeNavBtn');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(260);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'openNavBtn');
      }
      if (width <= 860) await contrast('stacked ' + width);
      if (width === 768) await page.screenshot({ path: dir + '/human-gate-768.png', fullPage: true });
      if (width === 390) await page.screenshot({ path: dir + '/human-gate-390.png', fullPage: true });
    }

    // ---------- Desktop confirmation screenshot ----------
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.click('[data-mode="pending"]');
    await page.click('.option-card[data-option="APPROVE"]');
    await page.fill('#rationale', 'اعتماد بعد مراجعة الأدلة وتوصية النموذج الاستشارية.');
    await page.click('#recordBtn');
    await page.screenshot({ path: dir + '/state-confirmation.png' });
    await page.keyboard.press('Escape');

    assert.deepEqual(errors, [], 'runtime errors: ' + errors.join(' | '));
    console.log('PASS — D04 preview: D00 tokens, AA text contrast, decision flow, six states, advisory, filters, 320–1440, drawer and dialog focus.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error('FAIL —', error.message);
  console.error(error.stack);
  process.exit(1);
});
