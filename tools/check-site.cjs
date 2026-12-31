const {chromium}=require('playwright-core'),{spawn}=require('node:child_process');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
(async()=>{
 const srv=spawn(process.execPath,['server.mjs'],{cwd:process.argv[2],env:{...process.env,PORT:0},stdio:['ignore','pipe','inherit']});
 let browser;
 try{
  const [line]=await once(srv.stdout,'data');
  const base='http://127.0.0.1:'+String(line).match(/on (\d+)/)[1]+'/';
  const landing=await fetch(base);
  assert.equal(landing.headers.get('x-drift-service'),'website');
  const html=await landing.text();
  const readme=require('node:fs').readFileSync(path.join(__dirname,'../README.md'),'utf8');
  const version=readme.match(/latest stable release\]\([^)]+\) is (\d+\.\d+\.\d+)/)?.[1];
  assert.ok(version&&html.includes('Drift '+version+' is here'),'Website must promote the current app version');
  const configured=/<meta name="discord-invite" content="https:\/\/discord\.gg\/[A-Za-z0-9-]{2,64}"/.test(html);
  const appHtml=require('node:fs').readFileSync(path.join(__dirname,'../ui/index.html'),'utf8');
  const inviteTag=/<meta name="discord-invite" content="([^"]*)"/;
  const appInvite=appHtml.match(inviteTag)[1];
  assert.equal(html.match(inviteTag)[1],appInvite);
  assert.equal(configured,Boolean(appInvite));
  for(const file of ['admin/accounts','admin.js','server.mjs','v1/items','.env','index.html/../private'])assert.equal((await fetch(base+file)).status,404);
  assert.equal((await fetch(base+'demo.mp3',{headers:{range:'bytes=12-18'}})).status,206);
  browser=await chromium.launch({args:['--mute-audio']});
  for(const width of [1440,390,320]){
   const page=await browser.newPage({viewport:{width,height:width===1440?860:844},reducedMotion:width===320?'reduce':'no-preference'});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   await page.goto(base);
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.foot')).opacity)===1);
   assert.equal(await page.locator('.soon button').isDisabled(),!configured);
   assert.equal(await page.locator('a[href*="discord"]').count(),0);
   if(configured){
     await page.evaluate(()=>{window.open=(...args)=>{window.qaInvite=args}});
     await page.getByRole('button',{name:'Join Discord',exact:true}).click();
     assert.deepEqual(await page.evaluate(()=>window.qaInvite),[appInvite,'_blank','noopener,noreferrer']);
   }
   const downloads=await page.locator('.platforms a').evaluateAll(links=>links.map(link=>link.href));
   assert.deepEqual(downloads,['exe','apk'].map(ext=>'https://github.com/HavocProtocol/Drift/releases/latest/download/Drift.'+ext));
   const shot=(name)=>page.screenshot({path:path.resolve(__dirname,'../bin/site-'+width+name+'.png')});
   await shot('');
   await page.locator('.intro [data-play]').click();
   await page.waitForFunction(()=>document.querySelector('audio').currentTime>.2);
   await page.locator('#mixes button').nth(1).click();
   assert.equal(await page.locator('audio').evaluate(el=>el.playbackRate),.78);
   await page.locator('.deck [data-play]').click();
   assert.ok(await page.locator('audio').evaluate(el=>el.paused));
   await page.locator('#prev').click();
   assert.equal(await page.locator('#name').textContent(),'Aurora');
   await page.locator('#next').click();
   assert.equal(await page.locator('#name').textContent(),'Sunset Drive');
   await page.route('**/v1/community',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{posts:[
     {kind:'preset',id:'a'.repeat(32),name:'<test>',author:'Lilac',likes:3},{kind:'mix',id:'b'.repeat(32),name:'Private'}]}}));
   await page.locator('#browsePresets').click();
   await page.waitForSelector('#catalog a');
   assert.equal(await page.locator('#catalog a').count(),1);
   assert.equal(await page.locator('#catalog b').textContent(),'<test>');
   await page.fill('#presetSearch','Unknown');
   assert.equal(await page.locator('#catalog a').count(),0);
   await page.locator('summary').first().click();
   await page.waitForFunction(()=>!document.querySelector('.wait'));
   if(width===390)await page.screenshot({path:path.resolve(__dirname,'../bin/site-scroll.png'),fullPage:true});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert.deepEqual(errors,[]);
   await page.close();console.log('Site passed at',width);
  }
  for(const [invite,enabled] of [['',false],['https://discord.gg/fixture-27',true],['https://discord.gg/fixture?to=elsewhere',false],['https://discord.gg.invalid/example',false]]){
    const page=await browser.newPage();
    await page.route(base,r=>r.fulfill({contentType:'text/html',body:html.replace(/<meta name="discord-invite" content="[^"]*" \/>/,'<meta name="discord-invite" content="'+invite+'" />')}));
    await page.goto(base);
    assert.equal(await page.locator('.soon button').isEnabled(),enabled);
    await page.close();
  }
 }finally{srv.kill();await browser?.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
