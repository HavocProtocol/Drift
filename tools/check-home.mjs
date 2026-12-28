// Run after package-home.ps1. The admin UI sees a synthetic HTTPS origin only in Playwright.
import {chromium} from 'playwright-core';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const folder=path.resolve(process.argv[2]);
const {createService}=await import(pathToFileURL(path.join(folder,'server.mjs')));
const {applicationId}=JSON.parse(readFileSync(path.join(folder,'application.json'),'utf8'));
const dir=mkdtempSync(path.join(tmpdir(),'drift-admin-test-'));
const key=randomBytes(32).toString('hex');
const origin='https://drift.test';
const names=['midnight.demo','violet.demo','coast.demo'];
const svr=createService({directory:dir,adminKey:key,origin,applicationId,authorize:async index=>({
  application:{id:applicationId},scopes:['identify'],expires:new Date(Date.now()+60000).toISOString(),
  user:{id:'10000000000000000'+index,username:names[Number(index)]}
})});
let browser,page;
try{
  svr.listen(0,'127.0.0.1');await once(svr,'listening');
  const backend='http://127.0.0.1:'+svr.address().port;
  browser=await chromium.launch({headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',()=>errors.push('page error'));
  await page.route('**/*',async r=>{
    const req=r.request();
    if(!req.url().startsWith(origin+'/'))return r.abort();
    try{
      const response=await page.request.fetch(backend+req.url().slice(origin.length),{method:req.method(),headers:req.headers(),data:req.postDataBuffer()??undefined});
      await r.fulfill({response});
    }catch{
      // The browser aborts a pending notification when signing out.
      if(!req.url().startsWith(origin+'/admin/storage/'))errors.push('Local route failed');
      await r.abort().catch(()=>{});
    }
  });
  await page.clock.install();
  await page.goto(origin+'/');
  await page.evaluate(()=>document.fonts.ready);
  const shot=async name=>page.screenshot({path:path.join(process.argv[3],name+'.png'),fullPage:true});
  await shot('admin-login');
  await page.fill('#key',key);await page.click('#access button');
  await page.getByText('No linked accounts yet').waitFor();
  let client;
  for(let i=0;i<3;i++){
    const r=await fetch(backend+'/v1/session',{method:'POST',headers:{Authorization:'Bearer '+i}});
    assert.equal(r.status,200);
    client=(await r.json()).session;
  }
  await page.clock.fastForward(31000);
  await page.waitForSelector('#rows .row');
  assert.equal(await page.locator('#rows .row').count(),3);
  // No timer advancement or manual refresh between upload and the changed totals.
  const body=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(4093)]);
  for(let i=1;i<=2;i++){
    const file=String(i).repeat(32)+'.mp3';
    const meta={file,format:'mp3',name:'QA',seconds:1,created:Date.now(),visual:1,size:body.length};
    const put=await fetch(backend+'/v1/items/'+file,{method:'PUT',body,headers:{
      Authorization:'Bearer '+client,'X-Drift-Meta':Buffer.from(JSON.stringify(meta)).toString('base64'),
      'X-Drift-SHA256':createHash('sha256').update(body).digest('hex')}});
    assert.equal(put.status,201);
    await page.locator('#size').filter({hasText:(i*4)+' KB'}).waitFor({timeout:5000});
    assert.equal(await page.innerText('#mixes'),String(i));
    assert.match(await page.innerText('#capacity'),/free on server/);
  }
  console.log('Live storage notifications passed at 4 KB and 8 KB with no refresh click.');
  await page.click('#refresh');
  assert.equal(await page.locator('#managePremium').count(),1);
  await page.click('#managePremium');await page.waitForSelector('#premiumStats article');
  await page.fill('#quantity','2');await page.fill('#keyNote','Test <img>');
  await page.click('#generateKeys');await page.fill('#approveKey',key);await page.click('#approvePremium');
  await page.waitForSelector('#newKeys code');
  assert.equal(await page.locator('#newKeys code').count(),2);
  const issued=await page.locator('#newKeys code').first().textContent();
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#exportKeys')]);
  assert.ok(readFileSync(await download.path(),'utf8').includes(issued));await download.delete();
  await page.click('#hideKeys');
  assert.ok(!(await page.innerText('body')).includes(issued));
  // Drive the actual shared app against this packaged server in fresh profiles.
  // Only Discord's proof and native message transport are substituted.
  async function openStudio(){
    const studio=await browser.newPage({viewport:{width:393,height:840},hasTouch:true,reducedMotion:'reduce'});
    const login=await fetch(backend+'/v1/session',{method:'POST',headers:{Authorization:'Bearer 2'}});
    const access=(await login.json()).session;
    let online=true;
    await studio.exposeFunction('fixtureWorkspace',async data=>{
      if(!online)return null;
      const r=await fetch(backend+'/v1/workspace',{method:'POST',headers:{Authorization:'Bearer '+access,
        'X-Drift-Change':Buffer.from(data).toString('base64')}});
      return r.ok?await r.json():null;
    });
    await studio.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!=='https://studio.test'||!/^\/[\w.-]+\.(js|css|html|png|mp3|woff2|svg)$/.test(u.pathname))return r.abort();
      return r.fulfill({path:path.resolve('ui',u.pathname.slice(1))});
    });
    await studio.addInitScript(()=>{
      localStorage.setItem('drift.reduced','true');
      window.DriftHost={send:async raw=>{
        const m=JSON.parse(raw);
        let value=null;
        if(m.op==='session')value={space:'d'.repeat(32),name:'QA',home:'https://drift.test'};
        if(m.op==='list')value=[];
        if(m.op==='homeSync')value='Synced · 0 received · 0 sent';
        if(m.op==='workspace')value=await window.fixtureWorkspace(m.data);
        queueMicrotask(()=>deliver({id:m.id,value}));
      }};
    });
    await studio.goto('https://studio.test/index.html');
    await studio.waitForFunction(()=>!loading&&account?.member&&!account.busy&&!$('splash'));
    await studio.click('#user');await studio.click('#membership');
    return {studio,setOnline:state=>{online=state}};
  }
  const first=await openStudio(),studio=first.studio;
  await studio.screenshot({path:path.join(process.argv[3],'activate.png')});
  first.setOnline(false);
  await studio.fill('#passCode',issued);await studio.click('#redeemPass');
  await studio.waitForFunction(()=>$('codeMessage').textContent.includes('Reconnect'));
  first.setOnline(true);
  await studio.waitForFunction(()=>!account.busy);
  await studio.fill('#passCode',issued);await studio.click('#redeemPass');
  await studio.waitForSelector('#premiumStatus .plusMark');
  await studio.waitForFunction(()=>!account.busy);
  assert.ok(await studio.evaluate(code=>!JSON.stringify(localStorage).includes(code),issued));
  await studio.close();
  const restored=(await openStudio()).studio;
  await restored.waitForSelector('#premiumStatus .plusMark');
  assert.ok(await restored.evaluate(()=>hasMembership(account)&&!$('passCode').value));
  await page.waitForSelector('#keyTable [data-op="revoke"]',{timeout:7000});
  assert.equal(await page.locator('#keyTable img').count(),0);
  await page.selectOption('#keyState','redeemed');
  await page.waitForFunction(()=>document.querySelectorAll('#keyTable tbody tr').length===1);
  await page.click('#keyTable [data-op="revoke"]');
  await page.fill('#approveKey',key);await page.click('#approvePremium');
  await page.waitForFunction(()=>document.getElementById('premiumStats').innerText.includes('Revoked')&&!document.querySelector('#keyTable [data-op="revoke"]'));
  await restored.evaluate(()=>queueHome());
  await restored.waitForFunction(()=>!hasMembership(account)&&!$('premiumStatus').querySelector('.plusMark'));
  await restored.close();
  console.log('Packaged Premium passed issuance, CSV, network failure, app activation, fresh sign-in, auto-refresh and revocation.');
  await page.setViewportSize({width:390,height:840});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await shot('premium-phone');await page.setViewportSize({width:1280,height:800});
  await page.selectOption('#keyState','');await page.waitForSelector('#keyTable [data-op="disable"]');
  await shot('premium-desktop');await page.click('#backAccounts');
  await page.getByRole('button',{name:'Change plan for violet.demo'}).click();
  await page.click('#premiumUsers [data-op="grant"]');
  await page.fill('#approveKey',key);await page.click('#approvePremium');
  await page.waitForSelector('#premiumUsers [data-op="clear"]');
  await page.click('#backAccounts');await page.waitForSelector('#rows .premium');
  for(const [name,width,height] of [['dashboard-preview',1280,800],['dashboard-phone',393,850]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await shot(name);
  }
  await svr.backups.run();
  await page.click('#refresh');
  await page.waitForFunction(()=>document.querySelector('#backup').innerText.includes('Last verified'));
  await page.getByRole('button',{name:'Manage violet.demo'}).click();
  const quota=page.getByLabel('Storage limit in MiB');
  await quota.fill('60');
  await page.getByRole('button',{name:'Apply limit'}).click();
  await page.fill('#confirmKey',key);await page.click('#approveAction');
  await page.getByText(/Quota set to 60 MiB/).waitFor();
  assert.equal(await quota.inputValue(),'60');
  assert.ok(await page.evaluate(()=>document.querySelector('#manage').scrollWidth<=document.querySelector('#manage').clientWidth+1));
  await page.click('#doneManage');
  await page.fill('#search','midnight');assert.equal(await page.locator('#rows .row').count(),1);
  await page.fill('#search','');await page.click('[data-plan="premium"]');
  assert.equal(await page.locator('#rows .row').count(),1);
  await page.click('#logout');
  await page.waitForSelector('#key');
  assert.equal(await page.locator('#rows .row').count(),0);
  assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(errors.length,0);
  console.log('Admin dashboard passed: empty state, automatic sign-in refresh, desktop, phone, search, plan controls, sign out.');
}finally{
 if(page)await page.unrouteAll({behavior:'ignoreErrors'});
 if(browser)await browser.close();
 if(svr.listening){svr.close();svr.closeAllConnections();await once(svr,'close')}
 rmSync(dir,{recursive:true,force:true});
}
