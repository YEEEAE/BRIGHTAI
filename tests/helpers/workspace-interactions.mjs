import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const evidence = {};
export async function exerciseControls(page, name, capture) {
  const find = selector => page.locator(selector).first();
  const enter = selector => find(selector).press('Enter',{timeout:4000});
  const focus = selector => find(selector).evaluate(el=>document.activeElement===el);
  const wait = selector => find(selector).waitFor({timeout:5000});
  const checks = evidence[name] = [];
  const done = id => checks.push(id);
  if (name === 'home') {
    await enter('[data-lab-manage] summary');
    await wait('[data-lab-refresh]');
    const response=page.waitForResponse(r=>r.url().endsWith('/trial/workspace/summary/'));
    await enter('[data-lab-refresh]');
    assert.equal((await response).status(),200);
    await enter('[data-lab-manage] summary');
    done('management toggle and summary refresh');
    const account = '[data-workspace-account] summary';
    await enter(account);
    await wait('[data-account-panel]');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert.ok(await focus(account));
    done('account Escape restores focus');
  }
  if (name==='firewall-redact') {
    await enter('#viewUnifiedBtn');
    await wait('#comparisonGrid.unified');
    await enter('#viewSideBtn');
    await wait('#viewSideBtn[aria-pressed=true]');
    done('both redaction views');
  }
  if (name==='firewall') {
    await enter('#toggleTechMetaBtn');
    await wait('#techMetaDrawer');
    await enter('#toggleTechMetaBtn');
    await find('#historySearch').fill('D10-no-match');
    await find('#historyFilter').selectOption({index:1});
    await find('#historySearch').clear();
    await find('#historyFilter').selectOption({index:0});
    for(const chip of await page.locator('[data-scenario]').all()){
      await chip.press('Enter');
      assert.equal(await chip.getAttribute('aria-pressed'),'true');
    }
    await enter('#resetBtn');
    await wait('[data-scenario=normal][aria-pressed=true]');
    done('metadata, history controls, scenario selection and reset');
  }
  if(name==='risk-engine'){
    for(const cell of await page.locator('[data-risk-choice]').all()){
      await cell.press('Enter');
      const pair=await cell.getAttribute('data-risk-choice');
      assert.equal(pair,[await find('#assess-likelihood').inputValue(),await find('#assess-impact').inputValue()].join('-'));
      assert.equal(await cell.getAttribute('aria-pressed'),'true');
    }
    done('matrix and two selectors synchronized');
    await enter('details:has(#risk-controls) summary');
    await find('#risk-controls').fill('تقييد الصلاحيات');
    await find('#risk-effectiveness').fill('مراجعة دورية');
    await find('#risk-residual-likelihood').selectOption('1');
    await enter('[data-assess-form] button[type=submit]');
    await wait('#risk-error');
    assert.match(await find('#risk-error').innerText(),/معًا/);
    await capture(page,'risk-validation');
    await find('#risk-residual-impact').selectOption('2');
    await find('#risk-treatment').fill('مراجعة دورية');
    await capture(page,'risk-residual');
    const save=page.waitForResponse(r=>r.url().endsWith('/workspace/assessments/')&&r.request().method()==='POST');
    await enter('[data-assess-form] button[type=submit]');
    const saved=await save;
    assert.equal(saved.status(),200);
    assert.equal((await saved.json()).assessment.details.residual.score,2);
    done('residual validation, controls, save and score');
  }
  if(name==='human-approved'){
    await find('#hg-search').fill('nonexistent-D10');
    await wait('[data-hg-empty]');
    await find('#hg-status-filter').selectOption('PENDING');
    await enter('[data-hg-clear]');
    assert.equal(await find('#hg-search').inputValue(),'');
    assert.equal(await find('#hg-status-filter').inputValue(),'');
    const details=find('#hg-evidence');
    if(!await details.evaluate(el=>el.open)) await enter('#hg-evidence summary');
    await wait('#hg-evidence-body');
    done('empty queue, status filter, clear and evidence expansion');
  }
  if(name==='ledger-verified'){
    await enter('[data-ledger-clear]');
    await wait('[data-ledger-list] summary');
    await enter('[data-ledger-list] summary');
    await wait('[data-ledger-list] details[open]');
    if(await find('[data-ledger-next]').isEnabled()){
      await enter('[data-ledger-next]');
      await enter('[data-ledger-prev]');
      done('pagination');
    }
    await find('#ledger-type').selectOption({index:1});
    await enter('[data-ledger-clear]');
    await find('#tab-create').focus();
    for(const [key,tab] of [['ArrowLeft','verify'],['End','tamper'],['ArrowRight','verify'],['Home','create']]){
      await page.keyboard.press(key);
      assert.ok(await focus('#tab-'+tab));
      await wait('#tab-'+tab+'[aria-selected=true]');
    }
    done('ledger filters, details and RTL tab navigation');
    for(const chip of await page.locator('#ledger [data-preset]').all()) await chip.press('Enter');
    for(let i=0;i<3;i++) await enter('#btn-create-event');
    await enter('#btn-run-verify');
    assert.match(await find('#verify-status-label').innerText(),/سليمة/);
    await enter('#btn-go-tamper');
    await enter('[data-copy-index="1"]');
    await find('#copy-detail').fill('تغيير في نسخة محلية للاختبار');
    await enter('#btn-check-diff');
    assert.match(await find('#tamper-status-label').innerText(),/كسر/);
    await capture(page,'ledger-tampered');
    await enter('#btn-restore-copy');
    await enter('#btn-check-diff');
    assert.match(await find('#tamper-status-label').innerText(),/مطابقة/);
    await enter('#tab-create');
    await enter('#btn-reset-lab');
    await wait('#receipts-empty');
    done('local receipts, verify, isolated copy mismatch, restore, reset');
  }
  if(name==='chat-result'){
    await enter('#toggleEvidenceBtn');
    await wait('#evidenceDrawer[open]');
    await capture(page,'chat-inspector');
    await page.keyboard.press('Escape');
    await find('#evidenceDrawer').waitFor({state:'hidden'});
    assert.ok(await focus('#toggleEvidenceBtn'));
    done('chat evidence and focus return');
    await page.setViewportSize({width:390,height:900});
    await wait('#toggleNavBtn[aria-expanded=false]');
    await enter('#toggleNavBtn');
    await wait('#convSearchInput');
    assert.ok(await focus('#convSearchInput'));
    await find('#convSearchInput').fill('D10');
    await find('#convSearchInput').clear();
    await page.keyboard.press('Escape');
    assert.ok(await focus('#toggleNavBtn'));
    await enter('#toggleNavBtn');
    await enter('#newChatBtn');
    await wait('#toggleNavBtn[aria-expanded=false]');
    await page.setViewportSize({width:1440,height:900});
    done('mobile search, collapse and new chat');
  }
  if(name==='kernel'){
    const refreshed=page.waitForResponse(r=>r.url().endsWith('/app/api/kernel/health/'));
    await enter('[data-health-refresh]');
    assert.ok((await refreshed).ok());
    await wait('[data-health-refresh]:enabled');
    await find('[data-kernel-map] button').focus();
    for(let i=0;i<5;i++){
      await page.keyboard.press('ArrowLeft');
      assert.ok(await focus('[data-kernel-map] button[aria-pressed=true]'));
      assert.equal(await page.locator('.map-info a:visible').count(),1);
    }
    const destinations=await page.locator('.map-info a').evaluateAll(nodes=>nodes.map(n=>n.pathname));
    assert.deepEqual(destinations.sort(),['firewall','risk-engine','human-gate','ledger','secure-chat'].map(s=>'/app/lab/'+s+'/').sort());
    done('refresh kernel health and five destinations');
  }
  if(name==='profile'){
    await page.setViewportSize({width:390,height:900});
    await enter('[data-nav-open]');
    await wait('[data-nav-close]');
    await page.keyboard.press('Escape');
    assert.ok(await focus('[data-nav-open]'));
    await page.setViewportSize({width:1440,height:900});
    await enter('[data-nav-collapse]');
    await wait('[data-nav-collapse][aria-expanded=false]');
    await enter('[data-nav-collapse]');
    await wait('[data-nav-collapse][aria-expanded=true]');
    done('account mobile drawer and desktop collapse');
  }
  if(name==='settings'){
    for(const link of await page.locator('.settings-nav a').all()){
      await link.press('Enter');
      const hash=await link.getAttribute('href');
      await wait(hash+'-heading:focus');
    }
    done('settings navigation focus');
    await find('[name=density][value=compact]').check();
    await find('[name=motion][value=reduce]').check();
    await find('[name=scale]').selectOption('125');
    await page.goto(new URL('/app/lab/',page.url()).href);
    await wait('[data-lab-workspace]');
    await wait('html[data-density=compact][data-motion=reduce][data-text-scale="125"]');
    await capture(page,'home-large-text');
    await page.goto(new URL('/app/settings/',page.url()).href);
    await wait('[data-settings]');
    await enter('[data-reset-prefs]');
    await wait('html[data-density=comfortable][data-motion=system][data-text-scale="100"]');
    done('preferences persist across routes and reset');
  }
  await writeFile(process.env.R128_VISUAL === '1' ? 'Audit/R12.8/interaction-checks.json' : 'Audit/R12.6-D10/interaction-checks.json',JSON.stringify(evidence,null,2));
}
