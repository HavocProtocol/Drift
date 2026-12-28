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
      const response=await page.request.fetch(backend+req.url().slice(origin.length),{method:req.method(),headers:req.headers()});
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
  await page.getByRole('button',{name:'Change plan for violet.demo'}).click();
  await page.fill('#planKey',key);
  await page.locator('#confirm .primary').click();
  await page.click('#codes');
  await page.fill('#planKey',key);await page.click('#applyPlan');
  await page.waitForSelector('#issued code');
  await page.waitForSelector('#activeCodes button');await page.click('#activeCodes button');
  await page.fill('#planKey',key);await page.click('#applyPlan');
  await page.getByText('Code revoked.').waitFor();await page.click('#closePlan');
  assert.equal(await page.locator('#issued code').count(),0);
  await page.waitForSelector('#rows .premium');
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
