import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=process.env.R128_VISUAL === '1' ? 'Audit/R12.8/' : 'Audit/R12.6-D10/';
const results={};
export async function capture(page,name) {
  await mkdir(output+'screenshots',{recursive:true});
  const original=page.viewportSize();
  await page.evaluate(()=>document.fonts.ready);
  const record=results[name]={widths:{},axe:{}};
  const shot=id=>page.screenshot({path:output+'screenshots/'+id+'.png',fullPage:true,animations:'disabled'});
  for(const width of [320,375,390,430,768,1024,1280,1440,1920]){
    await page.emulateMedia({ reducedMotion: width===320 ? 'reduce' : 'no-preference' });
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
    record.widths[width]=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
    if(width===320) record.reducedMotionAnimations=await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length);
    if([390,1440].includes(width)){
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await shot(name+'-'+width);
      record.axe[width]=await page.evaluate(async()=> (await window.axe.run()).violations.map(v=>[v.id,v.impact,v.nodes.map(n=>n.target)]));
      if(name==='settings'){
        for(const [selector,id] of [['[data-open-deletion]','deletion'],['.settings [data-request-sign-out]','signout']]){
          await page.locator(selector).click({timeout:4000});
          await page.locator('dialog[open]').waitFor({timeout:3000});
          if(id==='deletion'){
            const form=page.locator('[data-delete-form]');
            assert.ok(await form.locator('button').isDisabled());
            await form.locator('[name=confirmation]').fill('حذف');
            assert.ok(await form.locator('button').isDisabled());
            await form.locator('[name=acknowledge]').check();
            assert.ok(await form.locator('button').isEnabled());
          }
          await page.screenshot({path:output+'screenshots/'+id+'-'+width+'.png',animations:'disabled'});
          await page.keyboard.press('Escape');
          await page.locator('dialog[open]').waitFor({state:'hidden'});
        }
      }
      if(name==='home'){
        const toggle=page.locator('.lab-toggle');
        await toggle.press('Enter');
        if(width===390){
          await page.locator('#lab-drawer[open]').waitFor();
          await shot('drawer');
          await page.keyboard.press('Escape');
          await page.locator('#lab-drawer').waitFor({state:'hidden'});
          assert.ok(await toggle.evaluate(el=>document.activeElement===el));
        }else{
          assert.ok(await page.locator('#lab-navigation').isHidden());
          await shot('collapsed');
          await toggle.click();
          await page.locator('[data-workspace-account] summary').click();
          await shot('account-menu');
          await page.keyboard.press('Escape');
        }
      }
    }
  }
  await page.setViewportSize(original);
  await page.emulateMedia({reducedMotion:null});
  Object.assign(record,await page.evaluate(()=>({
    navigationMs:performance.getEntriesByType('navigation')[0].duration,
    controls:[...document.querySelectorAll('a,button,summary,input,select,textarea,[role=tab]')].map(el=>[el.localName,el.id||el.getAttribute('name')||el.className,el.getAttributeNames().filter(a=>a.startsWith('data-')),el.getAttribute('type'),!!el.getClientRects().length,!!el.disabled])
  })));
  await writeFile(output+'browser.json',JSON.stringify(results,null,2));
  assert.equal(Math.max(...Object.values(record.widths)),0,name+' page overflow');
  assert.deepEqual(Object.values(record.axe).flat(),[],name+' axe violations');
  assert.equal(record.reducedMotionAnimations,0,name+' reduced motion');
}
