const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
async function boot(t,width=390,reducedMotion='reduce'){
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});t.after(()=>browser.close());const page=await browser.newPage({viewport:{width,height:1000},reducedMotion});const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.route('**/*',r=>r.request().url()==='http://olo-polish.test/'?r.fulfill({contentType:'text/html',body:html}):r.abort());await page.addInitScript(()=>localStorage.setItem('loyly-journal-v1',JSON.stringify({profile:{name:'Christian Larsen',appearance:{dailyIntro:false}},visits:[]})));await page.goto('http://olo-polish.test/');return page;
}
for(const width of [320,390,1280])test('End Visit confirmation, remembered choice and locked sessions at '+width+'px',async t=>{
 const page=await boot(t,width);await page.evaluate(()=>{nav('journal');startInterval('sauna');draft.current.startedAt=Date.now()-65000});const before=await page.evaluate(()=>JSON.stringify(draft));
 await page.locator('.timer-panel').getByRole('button',{name:'End Visit',exact:true}).click();const dialog=page.getByRole('dialog',{name:'End your visit?',exact:true});assert.match(await dialog.innerText(),/won’t be able to add more sessions/);await dialog.getByLabel('Do not show again',{exact:true}).check();await dialog.getByRole('button',{name:'Keep going',exact:true}).click();assert.equal(await page.evaluate(()=>JSON.stringify(draft)),before);assert.equal(await page.evaluate(()=>localStorage.getItem(ownerKey('olo-hide-end-visit-confirmation-v1'))),null);
 await page.locator('.timer-panel').getByRole('button',{name:'End Visit',exact:true}).click();await dialog.getByLabel('Do not show again',{exact:true}).check();await dialog.getByRole('button',{name:'End Visit',exact:true}).click();assert.equal(await page.evaluate(()=>draft.current),null);assert.equal(await page.evaluate(()=>visitIsEnded(draft)),true);assert.equal(await page.evaluate(()=>db.visits.length),0);assert.equal(await page.evaluate(()=>localStorage.getItem(ownerKey('olo-hide-end-visit-confirmation-v1'))),'yes');
 await page.getByRole('button',{name:'Review timeline',exact:true}).click();assert.equal(await page.locator('.activity-btn:disabled').count(),3);const cycles=await page.evaluate(()=>draft.intervals.length);await page.evaluate(()=>startInterval('cold'));assert.equal(await page.evaluate(()=>draft.intervals.length),cycles);await page.locator('#reflectNotes').fill('Quiet reflection');await page.getByRole('button',{name:'Save visit',exact:true}).click();assert.equal(await page.evaluate(()=>db.visits.length),1);assert.equal(await page.evaluate(()=>visitIsEnded(db.visits[0])),true);
 await page.evaluate(()=>editVisit(db.visits[0].id));assert.equal(await page.getByRole('button',{name:'Add cycle',exact:false}).count(),0);assert.equal(await page.getByRole('button',{name:'Quick log',exact:true}).isDisabled(),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.evaluate(()=>{resetManual();sessionTab='timer';renderSessionArea();startInterval('rest');draft.current.startedAt=Date.now()-2000;finishLive()});assert.equal(await page.getByRole('dialog',{name:'End your visit?',exact:true}).count(),0);assert.equal(await page.getByRole('dialog',{name:'How do you feel?',exact:true}).count(),1);
});
for(const width of [320,471])test('compact timer and activity states at '+width+'px',async t=>{
 const page=await boot(t,width);
 await page.evaluate(()=>nav('journal'));
 const panel=page.locator('.live-timer-panel');
 const height=await panel.evaluate(e=>e.getBoundingClientRect().height);
 const variants=[
  ['sauna','rgb(227, 196, 176)','rgb(184, 109, 66)','rgb(153, 81, 40)','rgb(153, 81, 40)'],
  ['cold','rgb(185, 211, 213)','rgb(27, 53, 63)','rgb(110, 159, 171)','rgb(27, 53, 63)'],
  ['rest','rgb(205, 213, 203)','rgb(36, 53, 47)','rgb(129, 147, 136)','rgb(36, 53, 47)']
 ];
 for(const [type,border,color] of variants){
  const button=page.locator('.activity-btn[data-type="'+type+'"]');
  assert.deepEqual(await button.evaluate(e=>{const s=getComputedStyle(e);return [s.borderColor,s.color,s.borderWidth]}),[border,color,'1px']);
 }
 for(const [type,,,border,color] of variants){
  await page.evaluate(type=>startInterval(type),type);
  const button=page.locator('.activity-btn[data-type="'+type+'"]');
  assert.deepEqual(await button.evaluate(e=>{const s=getComputedStyle(e);return [s.borderColor,s.color,s.borderWidth]}),[border,color,'2px']);
  const layout=await panel.evaluate(e=>{
   const box=e.getBoundingClientRect(),eyebrow=e.querySelector('.timer-label').getBoundingClientRect();
   const [first,second]=Array.from(e.querySelectorAll('.live-timer-actions button'),b=>b.getBoundingClientRect());
   return {height:box.height,top:eyebrow.top-box.top,bottom:box.bottom-first.bottom,oneRow:first.top===second.top,fit:first.left>=box.left&&second.right<=box.right};
  });
  assert.deepEqual(layout,{height,top:22,bottom:22,oneRow:true,fit:true});
 }
});
test('failed End Visit save preserves active timer and does not remember dismissal',async t=>{
 const page=await boot(t);await page.evaluate(()=>{nav('journal');startInterval('cold');draft.current.startedAt=Date.now()-3000;persistDraft()});await page.locator('.timer-panel').getByRole('button',{name:'End Visit',exact:true}).click();await page.getByLabel('Do not show again',{exact:true}).check();await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===KEY)throw Error('quota');return original.call(this,k,v)}});await page.getByRole('dialog').getByRole('button',{name:'End Visit',exact:true}).click();assert.equal(await page.evaluate(()=>draft.current.running),true);assert.equal(await page.evaluate(()=>visitIsEnded(draft)),false);assert.equal(await page.evaluate(()=>localStorage.getItem(ownerKey('olo-hide-end-visit-confirmation-v1'))),null);assert.match(await page.locator('#endVisitError').textContent(),/couldn’t end/);
});
test('icon-only account control preserves the greeting and opens the account dialog',async t=>{
 const page=await boot(t);await page.evaluate(()=>{activeOwner='11111111-1111-4111-8111-111111111111';cloud.userId=activeOwner;sessionVerified=true;cloud.session={access_token:'fixture-only'};cloud.email='fixture@example.test';renderAccountControl()});assert.equal(await page.locator('#accountControl').textContent(),'');const control=page.locator('#accountControl');assert.equal(await control.locator('.account-avatar-small svg').count(),1);assert.deepEqual(await control.evaluate(e=>{const avatar=e.querySelector('.account-avatar-small'),style=getComputedStyle(avatar);return [e.offsetWidth,e.offsetHeight,style.borderRadius,style.backgroundColor]}),[44,44,'50%','rgb(25, 56, 50)']);await control.click();assert.equal(await page.getByRole('dialog',{name:'Your account',exact:true}).isVisible(),true);await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.evaluate(()=>{db.profile.name='<b>Christina Smith';renderAccountControl();renderHome()});assert.equal(await page.locator('#accountControl').textContent(),'');assert.equal(await control.getAttribute('aria-label'),'Hi, <b>Christina. Open account');assert.equal(await page.locator('.home-greeting').textContent(),'Welcome back, <b>Christina.');assert.equal(await page.locator('.home-greeting b').count(),0);await page.evaluate(()=>{db.profile.name='';renderAccountControl()});assert.equal(await page.locator('#accountControl').textContent(),'');
});
test('calm motion follows hover, pause/resume and reduced motion without resetting timer',async t=>{
 const page=await boot(t,390,'no-preference');
 await page.waitForFunction(()=>!initialLaunch&&!welcomeRun);
 await page.evaluate(()=>clearHomeRipple());
 const hero=page.locator('.hero'),rings=hero.locator('.hero-wave-rings');
 const before=await hero.boundingBox();
 const gradient=await hero.evaluate(e=>getComputedStyle(e).backgroundImage);
 await hero.locator('.btn').first().hover();
 assert.equal(await hero.evaluate(e=>e.classList.contains('hero-ripple-interaction')),true);
 assert.equal(await hero.locator('.hero-wave').count(),1);
 assert.equal(await hero.evaluate(e=>getComputedStyle(e,'::before').content),'none');
 const wave=await rings.evaluate(e=>{
  const animation=e.getAnimations()[0];
  animation.pause();
  animation.currentTime=animation.effect.getTiming().duration*.22;
  return {fill:getComputedStyle(e).boxShadow,opacity:Number(getComputedStyle(e).opacity)};
 });
 assert.notEqual(wave.fill,'none');
 assert.ok(wave.opacity>.5);
 await page.mouse.move(0,0);
 assert.equal(await page.evaluate(()=>!!homeRippleRun),true);
 await rings.evaluate(e=>e.getAnimations()[0].finish());
 await page.waitForFunction(()=>!homeRippleRun);
 assert.equal(await rings.evaluate(e=>getComputedStyle(e).opacity),'0');
 assert.equal(await hero.evaluate(e=>getComputedStyle(e).backgroundImage),gradient);
 const after=await hero.boundingBox();
 assert.ok(Math.abs(after.width-before.width)<1&&Math.abs(after.height-before.height)<1);
 await page.evaluate(()=>{nav('journal');startInterval('cold')});assert.match(await page.locator('.timer-panel').evaluate(e=>getComputedStyle(e).backgroundImage),/radial-gradient/);assert.equal(await page.locator('.activity-btn[data-type="cold"]').evaluate(e=>getComputedStyle(e).borderColor),'rgb(110, 159, 171)');await page.getByRole('button',{name:'Pause',exact:true}).click();await page.waitForFunction(()=>timerRippleMotion.rate<.9&&timerRippleMotion.rate>0);await page.waitForFunction(()=>timerRippleMotion.rate===0);const stopped=await page.evaluate(()=>currentElapsed());assert.equal(await page.locator('.timer-ripples').evaluate(e=>e.classList.contains('is-idle')),true);assert.equal(await page.locator('.timer-ripples circle').first().evaluate(e=>getComputedStyle(e).animationName),'none');await page.waitForTimeout(180);assert.equal(await page.evaluate(()=>currentElapsed()),stopped);
 await page.getByRole('button',{name:'Resume',exact:true}).click();await page.waitForFunction(()=>timerRippleMotion.rate>0&&timerRippleMotion.rate<.9);await page.waitForFunction(()=>timerRippleMotion.rate===1);assert.equal(await page.evaluate(()=>draft.current.running),true);await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.timer-ripples circle').first().evaluate(e=>getComputedStyle(e).animationName),'none');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
});
