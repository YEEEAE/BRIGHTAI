// R12.6-D05 — local verification of the Ledger evidence-explorer preview.
// Requires Playwright with Chrome installed. Run from the repository root:
//   node Design/R12.6-D05/verify.cjs
// Every assertion is local; nothing is sent to the network. The sample bundle
// produced by the page is checked with the real public standalone verifier.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const dir = __dirname;
const root = path.resolve(dir, '../..');
const url = pathToFileURL(dir + '/index.html').href;
const tokens = JSON.parse(fs.readFileSync(dir + '/../R12.6-D00/DESIGN-TOKENS.json', 'utf8')).css;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    await page.route('**/*', route => route.request().url().startsWith('file:') ? route.continue() : route.abort());
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);

    // ---------- D00 tokens ----------
    const missing = await page.evaluate(list => list.filter(name => !getComputedStyle(document.documentElement).getPropertyValue(name).trim()), Object.keys(tokens));
    assert.deepEqual(missing, [], 'D00 token missing');

    // ---------- The in-page SHA-256 is real ----------
    const digestCheck = await page.evaluate(() => [
      window.__ledgerSample.sha256('abc'),
      window.__ledgerSample.sha256('قرار بشري مسجّل — ledger v2'),
      window.__ledgerSample.sha256('x'.repeat(1000))
    ]);
    const expected = ['abc', 'قرار بشري مسجّل — ledger v2', 'x'.repeat(1000)].map(v => crypto.createHash('sha256').update(v, 'utf8').digest('hex'));
    assert.deepEqual(digestCheck, expected, 'in-page sha256 differs from node:crypto');

    // ---------- AA contrast on every visible text node ----------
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
          if (node.closest('[hidden]')) continue;
          const size = parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          const value = ratio(style.color, background(node));
          if (value < (large ? 3 : 4.5)) bad.push((node.className || node.tagName) + ' ' + value.toFixed(2) + ':1');
        }
        return bad.filter((item, index, list) => list.indexOf(item) === index);
      });
      assert.deepEqual(failures, [], 'contrast below AA in ' + label);
    };
    await contrast('ready');
    const shot = async (name, full = true) => {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(80);
      await page.screenshot({ path: dir + '/' + name, fullPage: full });
    };

    // ---------- Ready (unsigned) state ----------
    await shot('ledger-1440.png');
    assert.equal(await page.locator('.tape-node').count(), 8, 'chain tape must show 8 events');
    assert.equal(await page.locator('.event-row').count(), 8, 'explorer must list 8 events');
    assert.match(await page.locator('#tapeTrack .tape-node').first().innerText(), /#01/);
    assert.match(await page.locator('#tapeState').innerText(), /UNVERIFIED/);
    assert.match(await page.locator('#verifyStateCode').innerText(), /UNVERIFIED · SIGNATURE_NOT_VERIFIED/);
    assert.match(await page.locator('#verifyFacts').innerText(), /prefix_result\s*MATCH/);
    assert.match(await page.locator('#verifyFacts').innerText(), /assurance\s*UNVERIFIED_SIGNATURE/);
    assert.match(await page.locator('#verifyFacts').innerText(), /anchoring\s*UNANCHORED/);

    // The real ledger denies export while the prefix is unverified.
    assert.equal(await page.locator('#exportFull').isDisabled(), true);
    assert.match(await page.locator('#exportStatus').innerText(), /LEDGER_INTEGRITY_INVALID/);

    // Selected event #06: origins, receipt, timeline.
    assert.match(await page.locator('#eventTitle').innerText(), /قرار بشري مسجّل/);
    const originText = await page.locator('.origin-grid').innerText();
    assert.match(originText, /القرار البشري/);
    assert.match(originText, /human-gate/);
    assert.match(originText, /decision_ref/);
    assert.match(originText, /APPROVE/);
    assert.match(originText, /correlation/);
    // Kernel run #07 carries the correlation reference and the model advisory origin.
    await page.locator('.event-row[data-id="7f6c3a1e-8b93-4c04-9f26-1a2b3c4d5e87"]').click();
    const runOrigin = await page.locator('.origin-grid').innerText();
    assert.match(runOrigin, /correlation/);
    assert.match(runOrigin, /d5e2b3c4/);
    assert.match(runOrigin, /qwen3\.5:4b/);
    assert.match(runOrigin, /استشاري/);
    await page.locator('.event-row[data-id="6e5b2f0d-7a82-4b93-8e15-2f3a4b5c6d76"]').click();
    const receipt = await page.locator('.receipt').innerText();
    assert.match(receipt, /row: MATCH/);
    assert.equal(await page.locator('.receipt-row').count(), 6);
    assert.equal(await page.locator('.tl-item').count(), 4, 'timeline must show request, decision, run and demo note');
    assert.match(await page.locator('.timeline').innerText(), /الحدث المحدد/);
    assert.match(await page.locator('.timeline').innerText(), /نفس الطلب/);

    // Selecting the firewall decision: no shared reference, honest empty state.
    await page.locator('.event-row[data-id="5d4a1e9c-6f71-4a82-9d04-3e4f5a6b7c65"]').click();
    assert.match(await page.locator('#eventTitle').innerText(), /قرار جدار الحماية/);
    assert.match(await page.locator('#eventBody').innerText(), /لا يشترك في مرجع/);
    assert.match(await page.locator('.origin-grid').innerText(), /ALLOW|DENY/);
    // Metadata is allowlisted, never free text.
    assert.match(await page.locator('.kv').innerText(), /request_fingerprint/);

    // ---------- Filters and search (server semantics) ----------
    await page.fill('#ledgerSearch', 'c4f1a2b3');
    assert.equal(await page.locator('.event-row').count(), 3, 'request_ref search must match three events');
    await page.fill('#ledgerSearch', 'd5e2b3c4');
    assert.equal(await page.locator('.event-row').count(), 1, 'decision_ref search must match one event');
    await page.fill('#ledgerSearch', 'zzz');
    assert.match(await page.locator('#eventList').innerText(), /لا نتائج مطابقة/);
    await page.fill('#ledgerSearch', '');
    await page.selectOption('#filterType', 'firewall.decision.recorded');
    assert.equal(await page.locator('.event-row').count(), 1);
    await page.selectOption('#filterType', '');
    await page.selectOption('#filterSource', 'risk-engine');
    assert.equal(await page.locator('.event-row').count(), 2);
    await page.selectOption('#filterSource', '');
    await page.selectOption('#filterClass', 'synthetic');
    assert.equal(await page.locator('.event-row').count(), 4);
    await page.selectOption('#filterClass', '');
    await page.selectOption('#filterPeriod', '1');
    assert.equal(await page.locator('.event-row').count(), 8);
    assert.equal(await page.locator('#clearFilters').isVisible(), true);
    await page.click('#clearFilters');
    assert.equal(await page.locator('.event-row').count(), 8);

    // ---------- Recompute in the browser ----------
    await page.click('#verifyRun');
    assert.match(await page.locator('#verifyStatus').innerText(), /MATCH/);

    // ---------- Advisory states ----------
    await page.click('#advisoryAsk');
    assert.match(await page.locator('#advisoryCard').innerText(), /جارٍ طلب شرح/);
    await page.waitForTimeout(700);
    const advisory = await page.locator('#advisoryCard').innerText();
    assert.match(advisory, /ADVISORY_ONLY/);
    assert.match(advisory, /شرح استشاري/);
    await page.click('[data-provider="unconfigured"]');
    await page.click('#advisoryAsk');
    await page.waitForTimeout(700);
    assert.match(await page.locator('#advisoryCard').innerText(), /NO_APPROVED_MODEL/);
    await shot('state-advisory-unavailable.png');
    await page.click('[data-provider="quota"]');
    await page.click('#advisoryAsk');
    await page.waitForTimeout(700);
    assert.match(await page.locator('#advisoryCard').innerText(), /INFERENCE_QUOTA_EXCEEDED/);
    await page.click('[data-provider="ready"]');

    // ---------- Tamper lab: isolated copy only ----------
    const ledgerBefore = await page.evaluate(() => window.__ledgerSample.events().map(e => e.integrity_hash));
    const chainBefore = await page.evaluate(() => window.__ledgerSample.chain());
    await page.click('#tamperCheck');
    assert.match(await page.locator('#tamperVerdictTitle').innerText(), /لا فرق/);
    await page.selectOption('#tamperField', 'REJECT');
    await page.click('#tamperCheck');
    assert.match(await page.locator('#tamperVerdictTitle').innerText(), /تغيّر المحتوى/);
    const diff = await page.locator('#tamperDiff').innerHTML();
    assert.match(diff, /<del>APPROVE<\/del>/);
    assert.match(diff, /<ins>REJECT<\/ins>/);
    assert.match(await page.locator('#tamperHashes').innerText(), /المحسوبة للنسخة/);
    assert.equal(await page.locator('#tamperHashes .mismatch').count() > 0, true);
    assert.match(await page.locator('#tamperImpact').innerText(), /ينكسر رابط الحدث #07/);
    assert.match(await page.locator('#tamperImpact').innerText(), /السجل الأصلي لم يتغيّر/);
    const ledgerAfter = await page.evaluate(() => window.__ledgerSample.events().map(e => e.integrity_hash));
    assert.deepEqual(ledgerAfter, ledgerBefore, 'tamper lab modified the stored ledger');
    assert.deepEqual(await page.evaluate(() => window.__ledgerSample.chain()), chainBefore, 'tamper lab modified chain state');
    await shot('state-tampered.png');
    await page.click('#tamperRestore');
    assert.match(await page.locator('#tamperVerdictTitle').innerText(), /لا فرق/);

    // ---------- Verified + anchored (server sample) ----------
    await page.click('[data-scenario="verified"]');
    assert.match(await page.locator('#verifyStateTitle').innerText(), /متحقق ضمن النطاق/);
    assert.match(await page.locator('#verifyStateCode').innerText(), /VERIFIED/);
    assert.match(await page.locator('#verifyFacts').innerText(), /assurance\s*SIGNED_EVENTS/);
    assert.match(await page.locator('#verifyFacts').innerText(), /anchoring\s*ANCHORED/);
    assert.match(await page.locator('#tapeState').innerText(), /VERIFIED/);
    assert.equal(await page.locator('#exportFull').isEnabled(), true);
    await shot('state-verified.png');

    // ---------- Export dialog + real standalone verifier ----------
    await page.click('#exportFull');
    assert.equal(await page.locator('#exportDialog').evaluate(d => d.open), true);
    const dialogText = await page.locator('#exportDialog').innerText();
    assert.match(dialogText, /غير موقّعة/);
    assert.match(dialogText, /aigas-ledger-verifier\.mjs/);
    await shot('state-export-dialog.png', false);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.click('#exportConfirm')
    ]);
    const tmp = path.join(os.tmpdir(), 'd05-' + Date.now() + '.json');
    await download.saveAs(tmp);
    const bundle = JSON.parse(fs.readFileSync(tmp, 'utf8'));
    assert.equal(bundle.format, 'aigas-ledger-bundle-v2');
    assert.equal(bundle.manifest.event_count, 8);
    assert.equal(bundle.manifest.assurance, 'INTEGRITY_ONLY_NO_SIGNATURE');
    const verified = JSON.parse(execFileSync(process.execPath, [path.join(root, 'public/downloads/aigas-ledger-verifier.mjs'), tmp], { encoding: 'utf8' }));
    assert.equal(verified.result, 'MATCH', 'public verifier rejected the sample bundle');
    assert.equal(verified.state, 'VERIFIED_WITHIN_SCOPE');
    assert.equal(verified.eventCount, 8);
    fs.unlinkSync(tmp);
    assert.equal(await page.locator('#exportDialog').evaluate(d => d.open), false);

    // ---------- Mismatch (tamper detected in the stored prefix) ----------
    await page.click('[data-scenario="mismatch"]');
    assert.match(await page.locator('#verifyStateTitle').innerText(), /محجوب/);
    assert.match(await page.locator('#verifyStateCode').innerText(), /BLOCKED/);
    assert.match(await page.locator('#verifyReasons').innerText(), /HASH_INPUTS/);
    assert.equal(await page.locator('#exportFull').isDisabled(), true);
    assert.match(await page.locator('#exportStatus').innerText(), /LEDGER_INTEGRITY_INVALID/);
    assert.match(await page.locator('.event-row[data-id="5d4a1e9c-6f71-4a82-9d04-3e4f5a6b7c65"]').innerText(), /محجوب/);
    await contrast('mismatch');
    await shot('state-mismatch.png');

    // ---------- Prefix limit ----------
    await page.click('[data-scenario="limit"]');
    assert.match(await page.locator('#verifyStateCode').innerText(), /BLOCKED · PREFIX_LIMIT/);
    assert.match(await page.locator('#verifyReasons').innerText(), /تجاوز حد بادئة الفحص/);
    await shot('state-limit.png');

    // ---------- Read-only lifecycle ----------
    await page.click('[data-scenario="readonly"]');
    assert.match(await page.locator('#banners').innerText(), /TRIAL_READ_ONLY/);
    assert.equal(await page.locator('#exportFull').isDisabled(), true);
    assert.match(await page.locator('#exportStatus').innerText(), /TRIAL_READ_ONLY/);
    assert.equal(await page.locator('#advisoryAsk').isDisabled(), true);
    await shot('state-readonly.png');

    // ---------- Member without export ----------
    await page.click('[data-scenario="denied"]');
    await contrast('denied');
    assert.match(await page.locator('#banners').innerText(), /ROLE_NOT_PERMITTED/);
    assert.match(await page.locator('#roleText').innerText(), /MEMBER/);
    assert.equal(await page.locator('#exportFull').isDisabled(), true);
    assert.match(await page.locator('#exportStatus').innerText(), /ROLE_NOT_PERMITTED/);
    await shot('state-denied.png');

    // ---------- Empty ----------
    await page.click('[data-scenario="empty"]');
    assert.match(await page.locator('#eventList').innerText(), /السجل فارغ/);
    assert.match(await page.locator('#eventBody').innerText(), /لا توجد أدلة بعد/);
    assert.match(await page.locator('#verifyStateCode').innerText(), /NO_EVIDENCE/);
    await shot('state-empty.png');

    // ---------- Loading ----------
    await page.click('[data-scenario="loading"]');
    assert.equal(await page.locator('.sk').count() > 0, true);
    assert.match(await page.locator('#listCount').innerText(), /جارٍ تحميل/);
    await shot('state-loading.png');

    // ---------- Unavailable ----------
    await page.click('[data-scenario="unavailable"]');
    assert.match(await page.locator('#eventBody').innerText(), /تعذّر تحميل السجل/);
    assert.equal(await page.locator('#retryLoad').isVisible(), true);
    assert.doesNotMatch(await page.locator('#eventList').innerText(), /لا توجد/);
    await shot('state-unavailable.png');
    await page.click('#retryLoad');
    assert.match(await page.locator('#verifyStateCode').innerText(), /UNVERIFIED/);

    // ---------- Responsive ----------
    for (const [width, height] of [[1440, 1000], [1024, 900], [768, 1024], [390, 844], [320, 800]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(120);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.equal(overflow <= 0, true, 'horizontal overflow at ' + width);
      if (width <= 899) {
        assert.equal(await page.locator('#openNavBtn').isVisible(), true);
        await page.click('#openNavBtn');
        await page.waitForTimeout(260);
        assert.equal(await page.locator('#appSidebar').isVisible(), true);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'closeNavBtn');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(260);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'openNavBtn');
      }
      if (width <= 899) await contrast('stacked ' + width);
      if (width === 768) await shot('ledger-768.png');
      if (width === 390) await shot('ledger-390.png');
    }

    assert.deepEqual(errors, [], 'runtime errors: ' + errors.join(' | '));
    console.log('PASS — D05 preview: D00 tokens, real SHA-256, chain tape, explorer filters, event receipt/timeline, verification states, tamper isolation, standalone bundle verification, advisory states, 320–1440.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error('FAIL —', error.message);
  console.error(error.stack);
  process.exit(1);
});
