const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const profile={name:'Device name',gender:'Nonbinary',weight:'160',goal:4,calendar:{provider:'ics',time:'09:30',duration:60},thoughtTopic:'zen',appearance:{dailyIntro:false}};
const visit=(id,notes='')=>({id,date:'2026-10-01',source:'manual',notes,createdAt:10,updatedAt:10,intervals:[{type:'sauna',durationMs:60000}]});
async function boot(t,{width=390,guest={profile,visits:[visit('guest','private device note')]},url='http://localhost/'}={}){
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});t.after(()=>browser.close());const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await context.newPage(),errors=[],requests=[],rows=new Map();let failWrites=false;
 page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),method=req.method();
  if(u.hostname==='localhost')return route.fulfill({contentType:'text/html',body:html});
  if(!u.hostname.endsWith('.supabase.co'))return route.abort();requests.push({path:u.pathname,query:u.search,method,body:req.postData()});
  let body=null;const owner=(req.headers().authorization||'').replace('Bearer token-','');
  if(u.pathname==='/auth/v1/settings')body={external:{apple:true,google:true}};
  else if(u.pathname==='/auth/v1/authorize')return route.fulfill({contentType:'text/html',body:'<title>Mock OAuth provider</title>'});
  else if(u.pathname==='/auth/v1/token'){const data=req.postDataJSON(),id=data.email?.startsWith('b@')?'user-b':data.refresh_token?.includes('user-b')?'user-b':'user-a';body={access_token:'token-'+id,refresh_token:'refresh-'+id,expires_in:3600,user:{id,email:id+'@example.com'}}}
  else if(u.pathname==='/auth/v1/user')body={id:owner,email:owner+'@example.com'};
  else if(u.pathname==='/auth/v1/logout')body={};
  else if(['/auth/v1/signup','/auth/v1/resend','/auth/v1/recover'].includes(u.pathname))body={};
  else if(u.pathname==='/rest/v1/loyly_journals'){
   if(method==='GET')body=rows.has(owner)?[rows.get(owner)]:[];
   else{if(failWrites)return route.fulfill({status:503,json:{message:'Service temporarily unavailable'}});const value=req.postDataJSON();rows.set(owner,{...value,user_id:owner});body=[rows.get(owner)]}
  }else if(u.pathname.startsWith('/storage/v1/'))body={};else return route.abort();
  return route.fulfill({json:body});
 });
 await page.addInitScript(guest=>{if(guest&&!localStorage.getItem('loyly-journal-v1'))localStorage.setItem('loyly-journal-v1',JSON.stringify(guest))},guest);await page.goto(url);
 async function signIn(email='a@example.com'){await page.locator('#accountControl').click();await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill('test-password-only');await page.getByRole('button',{name:'Sign In',exact:true}).last().click();await page.waitForFunction(()=>signedIn()&&!syncing);}
 async function signOut(){await page.evaluate(()=>{authBusy=false;showAccount()});await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForFunction(()=>activeOwner===null)}
 async function socialSignIn(provider){
  await Promise.all([
   page.waitForURL(url=>url.pathname==='/auth/v1/authorize'),
   page.getByRole('button',{name:'Continue with '+provider}).click()
  ]);
  // Model the provider returning to the initiating tab without relying on
  // Playwright interception of a cross-origin HTTP redirect chain.
  await page.goto('http://localhost/?olo-auth=social&code=mock-code');
  await page.waitForFunction(()=>signedIn()&&!initialLaunch);
 }
 return {page,context,rows,requests,signIn,signOut,socialSignIn,failWrites:v=>failWrites=v};
}
for(const width of [320,375,390,430,1280])test('Sign In matches approved structure and fits '+width+'px',async t=>{
 const {page}=await boot(t,{width});await page.locator('#accountControl').click();const d=page.getByRole('dialog',{name:'Sign In',exact:true});assert.equal(await d.isVisible(),true);assert.equal(await d.getByRole('heading').count(),1);assert.equal(await d.getByText('Settings',{exact:true}).count(),0);
 assert.equal(await d.getByLabel('Email address').getAttribute('autocomplete'),'username');assert.equal(await d.getByLabel('Password',{exact:true}).getAttribute('autocomplete'),'current-password');await d.getByRole('button',{name:'Show',exact:true}).click();assert.equal(await d.getByLabel('Password',{exact:true}).getAttribute('type'),'text');await page.keyboard.press('Escape');assert.equal(await d.isVisible(),false);assert.equal(await page.locator('#accountControl').evaluate(e=>e===document.activeElement),true);
 assert.equal(await page.locator('#bottomNav button').count(),3);assert.equal(await page.locator('#sideNav').getByText('Settings',{exact:true}).count(),0);
 const geometry=await page.evaluate(()=>{const a=document.getElementById('pageEyebrow').getBoundingClientRect(),b=document.getElementById('accountControl').getBoundingClientRect();return {fit:document.documentElement.scrollWidth<=innerWidth,separate:a.right<=b.left,oneLine:document.getElementById('pageEyebrow').scrollWidth<=a.width+1}});assert.deepEqual(geometry,{fit:true,separate:true,oneLine:true});
});
test('guest journal is never silently uploaded and drafts return after server sign-out',async t=>{
 const draft={id:'guest-timer',status:'active',date:'2026-10-01',intervals:[],current:{type:'sauna',startedAt:Date.now(),running:true,elapsedMs:0}};
 const f=await boot(t,{guest:{profile,visits:[visit('guest')],activeVisit:draft}});const original=await f.page.evaluate(()=>localStorage.getItem(KEY));await f.signIn();assert.equal(f.rows.get('user-a').data.visits.length,0);assert.equal(await f.page.evaluate(()=>draft),null);await f.page.getByRole('button',{name:'Keep separate',exact:true}).click();
 await f.page.evaluate(()=>{db.visits.push({id:'account-only',date:'2026-10-01',intervals:[],notes:'private A'});persist()});await f.signOut();assert.equal(await f.page.evaluate(()=>draft.id),'guest-timer');assert.equal(await f.page.evaluate(()=>db.visits[0].id),'guest');assert.equal(await f.page.evaluate(()=>localStorage.getItem(KEY)),original);assert.ok(f.requests.some(r=>r.path==='/auth/v1/logout'&&r.query==='?scope=local'));
 await f.signIn('b@example.com');assert.equal(f.rows.get('user-b').data.visits.length,0);assert.equal(await f.page.evaluate(()=>JSON.stringify(db)).then(s=>s.includes('private A')),false);assert.match(await f.page.evaluate(()=>localStorage.getItem('olo-account-v2:user-a:loyly-journal-v1')),/private A/);
});
test('adding a guest copy is explicit, idempotent and keeps owner drafts separate',async t=>{
 const f=await boot(t);await f.signIn();await f.page.getByRole('button',{name:'Add a copy',exact:true}).click();await f.page.waitForFunction(()=>!syncing&&cloudMeta.pending===false);assert.equal(f.rows.get('user-a').data.visits.length,1);await f.page.evaluate(()=>attachGuestJournal());await f.page.waitForFunction(()=>!syncing);assert.equal(f.rows.get('user-a').data.visits.length,1);assert.equal(await f.page.evaluate(()=>JSON.parse(localStorage.getItem('loyly-journal-v1')).visits.length),1);
});
test('account preferences restore on a fresh device and independent edits merge by field',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3,appearance:{dailyIntro:false}},visits:[]}});f.rows.set('user-a',{revision:7,data:{profile:{...profile,name:'Remote name',calendar:{provider:'apple',time:'12:00',duration:90}},profileUpdatedAt:500,deleted:{},visits:[]}});await f.signIn();assert.equal(await f.page.evaluate(()=>db.profile.name),'Remote name');assert.equal(await f.page.evaluate(()=>db.profile.calendar.provider),'apple');
 const result=await f.page.evaluate(()=>{db.profile.appearance.dailyIntro=true;persist();return mergedData({profile:{...db.profile,calendar:{provider:'google',time:'10:00',duration:60}},profileUpdatedAt:999,preferenceClocks:{'calendar.provider':Date.now()+1000,'calendar.time':Date.now()+1000,'calendar.duration':Date.now()+1000},visits:[],deleted:{}})});assert.equal(result.profile.appearance.dailyIntro,true);assert.equal(result.profile.calendar.provider,'google');
});
test('concurrent note edits preserve both contents, tombstones and stable conflict identities',async t=>{
 const f=await boot(t);const result=await f.page.evaluate(()=>{const original={id:'same',date:'2026-10-01',notes:'base',intervals:[],updatedAt:1};cloudMeta.baseVisits={same:backupFingerprint(original)};db.visits=[{...original,notes:'local',updatedAt:3}];const remote={visits:[{...original,notes:'remote',updatedAt:2}],profile:{},deleted:{gone:5}};const first=mergedData(remote);db.visits=first.visits;return {first,second:mergedData(remote)}});assert.deepEqual(result.first.visits.map(v=>v.notes).sort(),['local','remote']);assert.equal(result.first.deleted.gone,5);assert.deepEqual(result.first.visits.map(v=>v.id).sort(),result.second.visits.map(v=>v.id).sort());
});
test('footer does not claim success after a failed database acknowledgement',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3},visits:[]}});await f.signIn();f.failWrites(true);await f.page.evaluate(async()=>{db.profile.name='unsynced';persist();await syncCloud()});assert.equal(await f.page.evaluate(()=>cloudMeta.pending),true);assert.match(await f.page.locator('#syncStatus').textContent(),/Couldn’t sync/);f.failWrites(false);await f.page.evaluate(()=>syncCloud());assert.match(await f.page.locator('#syncStatus').textContent(),/All changes saved/);assert.equal(f.rows.get('user-a').data.profile.name,'unsynced');
});
test('signup and resend use real Auth routes, rate limit repeats and retain optional name',async t=>{
 const f=await boot(t);await f.page.locator('#accountControl').click();await f.page.getByRole('button',{name:'Create account',exact:true}).click();await f.page.getByRole('button',{name:'Sign up with email',exact:true}).click();await f.page.getByLabel('Your name (optional)').fill('Test name');await f.page.getByLabel('Email address').fill('new@example.com');await f.page.getByLabel('Password',{exact:true}).fill('test-password-only');await f.page.getByRole('button',{name:'Create account',exact:true}).click();await f.page.getByRole('button',{name:'Resend confirmation',exact:true}).click();await f.page.getByRole('button',{name:'Resend confirmation',exact:true}).click();assert.equal(f.requests.filter(r=>r.path==='/auth/v1/resend').length,1);const signup=f.requests.find(r=>r.path==='/auth/v1/signup');assert.equal(JSON.parse(signup.body).data.name,'Test name');assert.match(signup.query,/redirect_to=/);assert.match(await f.page.locator('#authError').textContent(),/wait a minute/);
});
test('first launch shows the reference entry and device-only choice persists on reload',async t=>{
 const {page}=await boot(t,{width:320,guest:null});
 const entry=page.getByRole('dialog',{name:'Begin your wellness journey.'});
 await entry.waitFor();
 assert.equal(await entry.locator('.auth-wordmark').textContent(),'Ølo Notes');
 assert.equal(await entry.locator('.auth-identity img').count(),0);
 for(const name of ['Continue with Apple','Continue with Google','Sign up with email','Sign in'])assert.equal(await entry.getByRole('button',{name,exact:true}).count(),1);
 assert.equal(await entry.locator('.auth-entry-content').evaluate(el=>{const rect=el.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth}),true);
 await entry.getByRole('button',{name:'Continue without an account'}).click();
 await page.reload();
 assert.equal(await entry.isVisible(),false);
 assert.equal(await page.locator('#page-home').isVisible(),true);
});
test('social OAuth uses PKCE and opens the verified journal',async t=>{
 const f=await boot(t,{guest:null});
 await f.socialSignIn('Google');
 const redirect=f.requests.find(r=>r.path==='/auth/v1/authorize'),params=new URLSearchParams(redirect.query);
 assert.equal(params.get('provider'),'google');
 assert.equal(params.get('code_challenge_method'),'s256');
 const exchange=f.requests.find(r=>r.query==='?grant_type=pkce'),body=JSON.parse(exchange.body);
 assert.equal(body.auth_code,'mock-code');
 assert.match(body.code_verifier,/^[\w-]{43}$/);
 const challenge=require('node:crypto').createHash('sha256').update(body.code_verifier).digest('base64url');
 assert.equal(params.get('code_challenge'),challenge);
 assert.equal(new URL(f.page.url()).search,'');
 assert.equal(await f.page.evaluate(()=>activeOwner),'user-a');
 assert.equal(await f.page.locator('#accountDialog').isVisible(),false);
});
test('returning users wait for Auth before Home and never replay welcome',async t=>{
 const f=await boot(t,{guest:null});
 await f.socialSignIn('Apple');
 await f.page.waitForFunction(()=>!syncing);
 let release,started;
 const gate=new Promise(resolve=>{release=resolve}),startedRequest=new Promise(resolve=>{started=resolve});
 await f.page.route('**/auth/v1/user',async route=>{started();await gate;await route.fallback()});
 await f.page.reload({waitUntil:'domcontentloaded'});
 try{
  await startedRequest;
  assert.equal(await f.page.getByText('Opening your journal…').isVisible(),true);
  assert.equal(await f.page.locator('#page-home').isVisible(),false);
  assert.equal(await f.page.locator('.welcome-intro').count(),0);
 }finally{release()}
 await f.page.waitForFunction(()=>signedIn()&&!initialLaunch);
 assert.equal(await f.page.locator('#page-home').isVisible(),true);
 assert.equal(await f.page.locator('#accountDialog').isVisible(),false);
 assert.equal(await f.page.locator('.welcome-intro').count(),0);
});
test('an existing cloud account on a new device bypasses first-run prompts and keeps guest data separate',async t=>{
 const f=await boot(t);
 f.rows.set('user-a',{revision:7,data:{profile,visits:[visit('remote','existing account note')],deleted:{}}});
 const original=await f.page.evaluate(()=>localStorage.getItem('loyly-journal-v1'));
 await f.signIn();
 await f.page.waitForFunction(()=>!syncing&&!authBusy);
 assert.equal(await f.page.locator('#accountDialog').isVisible(),false);
 assert.equal(await f.page.locator('#page-home').isVisible(),true);
 assert.deepEqual(await f.page.evaluate(()=>db.visits.map(v=>v.id)),['remote']);
 assert.equal(await f.page.evaluate(()=>localStorage.getItem('loyly-journal-v1')),original);
 assert.equal(await f.page.locator('.welcome-intro').count(),0);
});
test('an expired launch session offers sign-in or the saved journal without losing an active timer',async t=>{
 const f=await boot(t);await f.signIn();
 await f.page.getByRole('button',{name:'Keep separate',exact:true}).click();
 await f.page.evaluate(()=>{
  draft={id:'recover-timer',status:'active',date:localDate(),intervals:[],current:{type:'sauna',startedAt:Date.now(),running:true,accumulated:12000}};
  persistDraft();cloud.session.expires_at=0;saveSession();
 });
 await f.page.route('**/auth/v1/token?grant_type=refresh_token',route=>route.fulfill({status:400,json:{code:'refresh_token_not_found',message:'Session expired'}}));
 await f.page.reload();
 const recovery=f.page.getByRole('dialog',{name:'Sign In',exact:true});await recovery.waitFor();
 assert.match(await recovery.locator('.auth-status').textContent(),/session ended/);
 await recovery.getByRole('button',{name:'Continue with this device’s journal'}).click();
 assert.equal(await f.page.locator('#page-home').isVisible(),true);
 assert.equal(await f.page.evaluate(()=>activeOwner),'user-a');
 assert.equal(await f.page.evaluate(()=>draft.id),'recover-timer');
 assert.equal(await f.page.evaluate(()=>draft.current.accumulated),12000);
 assert.equal(await f.page.locator('.welcome-intro').count(),0);
});
test('public API-key rotation restores the same account and refreshes with the active key',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3,appearance:{dailyIntro:false}},visits:[]}});await f.signIn();
 await f.page.evaluate(()=>{cloud.key='retired-public-key';cloud.session.expires_at=0;saveSession()});
 let refreshKey;
 await f.page.route('**/auth/v1/token?grant_type=refresh_token',async route=>{refreshKey=route.request().headers().apikey;await route.fallback()});
 await f.page.reload();await f.page.waitForFunction(()=>signedIn()&&!initialLaunch&&!syncing);
 assert.equal(refreshKey,await f.page.evaluate(()=>APP_CONFIG.supabasePublishableKey));
 assert.equal(await f.page.evaluate(()=>activeOwner),'user-a');
 assert.equal(await f.page.locator('#accountDialog').isVisible(),false);
});
test('recovery callback validates token, strips fragment, updates password and revokes session',async t=>{
 const f=await boot(t,{url:'http://localhost/?olo-auth=callback#type=recovery&access_token=token-user-a&refresh_token=refresh-user-a&expires_in=3600'});await f.page.getByRole('dialog',{name:'Choose a new password',exact:true}).waitFor();assert.equal(await f.page.evaluate(()=>location.hash),'');await f.page.getByLabel('Password',{exact:true}).fill('replacement-test-password');await f.page.getByRole('button',{name:'Save password',exact:true}).click();await f.page.getByRole('dialog',{name:'Sign In',exact:true}).waitFor();assert.ok(f.requests.some(r=>r.path==='/auth/v1/user'&&r.method==='PUT'));assert.ok(f.requests.some(r=>r.path==='/auth/v1/logout'));assert.equal(f.requests.some(r=>r.path==='/rest/v1/loyly_journals'),false);
});
test('expired recovery links display a recovery action',async t=>{const f=await boot(t,{url:'http://localhost/?olo-auth=callback#error=access_denied&error_code=otp_expired'});assert.equal(await f.page.getByRole('dialog',{name:'This link has expired'}).isVisible(),true);await f.page.getByRole('button',{name:'Request a new link'}).click();assert.equal(await f.page.getByRole('dialog',{name:'Reset your password'}).isVisible(),true)});
test('refresh tokens rotate once across tabs and a network failure retains the account',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3,appearance:{dailyIntro:false}},visits:[]}});await f.signIn();
 const second=await f.context.newPage();await second.goto('http://localhost/');await second.waitForFunction(()=>signedIn()&&!syncing);
 await f.page.evaluate(()=>{cloud.session.expires_at=0;saveSession()});await second.waitForFunction(()=>cloud.session.expires_at===0);
 const before=f.requests.filter(r=>r.query.includes('grant_type=refresh_token')).length;
 await Promise.all([f.page.evaluate(()=>validSession()),second.evaluate(()=>validSession())]);assert.equal(f.requests.filter(r=>r.query.includes('grant_type=refresh_token')).length,before+1);
 await f.context.setOffline(true);await f.page.evaluate(()=>syncCloud());assert.equal(await f.page.evaluate(()=>activeOwner),'user-a');assert.match(await f.page.locator('#syncStatus').textContent(),/Offline/);
 await f.context.setOffline(false);
});
test('late sync response cannot apply to another account and unsynced data remains with its owner',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3},visits:[]}});await f.signIn();let waiting,release;const started=new Promise(r=>waiting=r),gate=new Promise(r=>release=r);
 await f.page.route('**/rest/v1/loyly_journals?*',async r=>{waiting();await gate;try{await r.fulfill({json:[{revision:9,data:{profile:{name:'Wrong owner'},visits:[visit('private-a')],deleted:{}}}]})}catch{}});
 await f.page.evaluate(()=>{db.profile.name='unsynced A';persist();void syncCloud()});await started;
 await f.page.evaluate(()=>{cloud={...appCloudConfig(),userId:'user-b',email:'b@example.com',session:{access_token:'token-user-b',refresh_token:'refresh-user-b',expires_at:Date.now()+3600000}};saveSession();switchOwner('user-b')});release();await f.page.waitForFunction(()=>!syncing);
 assert.equal(await f.page.evaluate(()=>db.profile.name),'');assert.equal(await f.page.evaluate(()=>db.visits.length),0);const saved=await f.page.evaluate(()=>JSON.parse(localStorage.getItem('olo-account-v2:user-a:loyly-journal-v1')));assert.equal(saved.profile.name,'unsynced A');assert.equal(saved.syncMeta.pending,true);
});
test('manual drafts survive sign-out and reload without moving to another owner',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3,appearance:{dailyIntro:false}},visits:[]}});await f.signIn();await f.page.evaluate(()=>beginManual());await f.page.locator('#manualNotes').fill('Unfinished account note');await f.signOut();await f.page.evaluate(()=>beginManual());assert.equal(await f.page.locator('#manualNotes').inputValue(),'');await f.signIn();await f.page.evaluate(()=>nav('journal'));assert.equal(await f.page.locator('#manualNotes').inputValue(),'Unfinished account note');await f.page.reload();await f.page.waitForFunction(()=>signedIn()&&!syncing);await f.page.evaluate(()=>nav('journal'));assert.equal(await f.page.locator('#manualNotes').inputValue(),'Unfinished account note');
});
test('picture editor handles invalid images and cancel never changes the saved path',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3},visits:[]}});await f.signIn();await f.page.evaluate(()=>{db.profile.avatarPath=activeOwner+'/existing.webp';persist();nav('profile')});await f.page.getByRole('button',{name:'Change picture',exact:true}).click();await f.page.locator('#photoFile').setInputFiles({name:'fake.png',mimeType:'image/png',buffer:Buffer.from('invalid image')});await f.page.waitForFunction(()=>document.getElementById('authError').textContent.includes('could not be opened'));await f.page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(await f.page.evaluate(()=>view),'profile');assert.equal(await f.page.evaluate(()=>db.profile.avatarPath),'user-a/existing.webp');assert.equal(f.requests.some(r=>r.path.startsWith('/storage/v1/object/')&&r.method==='POST'),false);
});
test('a valid image is cropped before upload and the profile stores its owner-owned path',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3},visits:[]}});await f.signIn();await f.page.evaluate(()=>nav('profile'));await f.page.getByRole('button',{name:'Add a picture',exact:true}).click();
 await f.page.locator('#photoFile').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=','base64')});await f.page.waitForFunction(()=>!!photoDraft);await f.page.locator('#photoZoom').fill('2');await f.page.getByRole('button',{name:'Save picture',exact:true}).click();await f.page.waitForFunction(()=>view==='profile'&&!document.getElementById('accountDialog').open);
 const stored=await f.page.evaluate(()=>db.profile.avatarPath);assert.match(stored,/^user-a\/[a-f0-9-]+\.webp$/);assert.equal(stored.includes('http'),false);const upload=f.requests.find(r=>r.path.startsWith('/storage/v1/object/olo-avatars/')&&r.method==='POST');assert.ok(upload);assert.equal(upload.path.split('/').at(-2),'user-a');await f.page.getByRole('button',{name:'Change picture',exact:true}).click();await f.page.getByRole('button',{name:'Remove',exact:true}).click();assert.equal(await f.page.evaluate(()=>db.profile.avatarPath),null);assert.equal(await f.page.evaluate(()=>view),'profile');
});
test('a recovery-only session stays restricted across reload and Cancel revokes it',async t=>{
 const f=await boot(t,{url:'http://localhost/?olo-auth=callback#type=recovery&access_token=token-user-a&refresh_token=refresh-user-a&expires_in=3600'});await f.page.getByRole('dialog',{name:'Choose a new password',exact:true}).waitFor();await f.page.reload();await f.page.getByRole('dialog',{name:'Choose a new password',exact:true}).waitFor();assert.equal(f.requests.some(r=>r.path==='/rest/v1/loyly_journals'),false);await f.page.getByRole('button',{name:'Back to sign in',exact:true}).click();await f.page.getByRole('dialog',{name:'Sign In',exact:true}).waitFor();assert.equal(await f.page.evaluate(()=>activeOwner),null);assert.ok(f.requests.some(r=>r.path==='/auth/v1/logout'));
});
test('concurrent plan edits retain a resolvable copy rather than overwriting an intention',async t=>{
 const f=await boot(t);const result=await f.page.evaluate(()=>{const p={id:'plan',date:'2026-10-30',time:'11:00',timeZone:'America/Denver',startMs:Date.parse('2026-10-30T17:00:00Z'),duration:60,location:'Fort Union',intention:'base',updatedAt:1};return mergePlans([{...p,intention:'remote',updatedAt:2}],[{...p,intention:'local',updatedAt:3}],{plan:backupFingerprint(p)})});assert.deepEqual(result.map(p=>p.intention).sort(),['local','remote']);assert.equal(result.filter(p=>p.conflictOf==='plan').length,1);
});
test('missing picture storage preserves the selected crop and permits a successful retry',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3},visits:[]}});await f.signIn();await f.page.evaluate(()=>nav('profile'));await f.page.getByRole('button',{name:'Add a picture',exact:true}).click();
 await f.page.locator('#photoFile').setInputFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=','base64')});await f.page.waitForFunction(()=>!!photoDraft);
 await f.page.locator('#photoZoom').fill('2');await f.page.route('**/storage/v1/object/olo-avatars/**',r=>r.fulfill({status:400,json:{statusCode:'404',error:'not_found',message:'Bucket not found'}}));
 await f.page.getByRole('button',{name:'Save picture',exact:true}).click();await f.page.waitForFunction(()=>!authBusy&&document.getElementById('authError').textContent.includes('picture storage isn’t set up'));
 assert.equal(await f.page.evaluate(()=>db.profile.avatarPath),undefined);assert.equal(await f.page.evaluate(()=>!!photoDraft),true);assert.equal(await f.page.locator('#photoZoom').inputValue(),'2');assert.equal(await f.page.getByRole('dialog',{name:'Profile picture',exact:true}).isVisible(),true);
 await f.page.unroute('**/storage/v1/object/olo-avatars/**');await f.page.getByRole('button',{name:'Save picture',exact:true}).click();await f.page.waitForFunction(()=>!authBusy&&!document.getElementById('accountDialog').open);assert.match(await f.page.evaluate(()=>db.profile.avatarPath),/^user-a\//);
});
test('removing a picture clears the cached image in another open tab and account dialog',async t=>{
 const f=await boot(t,{guest:{profile:{goal:3,appearance:{dailyIntro:false}},visits:[]}});await f.context.route('**/storage/v1/object/authenticated/olo-avatars/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=','base64')}));await f.signIn();await f.page.evaluate(async()=>{db.profile.avatarPath=activeOwner+'/existing.webp';persist();await syncCloud();await loadAvatar();showAccount()});await f.page.waitForFunction(()=>document.querySelector('#accountControl img')?.naturalWidth>0);assert.equal(await f.page.locator('#accountDialog .account-person img').count(),1);
 const second=await f.context.newPage();await second.goto('http://localhost/');await second.waitForFunction(()=>signedIn()&&!syncing);await second.evaluate(()=>{nav('profile');showPhotoEditor()});await second.getByRole('button',{name:'Remove',exact:true}).click();await f.page.waitForFunction(()=>!document.querySelector('#accountControl img')&&!document.querySelector('#accountDialog .account-person img'));assert.equal(await f.page.evaluate(()=>db.profile.avatarPath),null);assert.equal(await f.page.evaluate(()=>avatarURL),null);
});
