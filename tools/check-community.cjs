// Drive both browser bridges against one temporary service and its private dashboard.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const {once}=require('node:events');
module.exports=async(browser,url)=>{
  const {createService}=await import('../server/server.mjs');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'drift-community-')),errors=[];
  const adminKey=randomBytes(32).toString('hex'),applicationId='123456789012345678';
  let outage=true;
  const app=createService({directory:path.join(root,'data'),applicationId,origin:'https://dashboard.test',enableClientApi:true,adminKey,
    routeProbe:async name=>name!=='sync'||!outage,
    authorize:async token=>({application:{id:applicationId},user:{username:'QA',id:token==='viewer'?'123456789012345680':'123456789012345679'},scopes:['identify'],expires:new Date(Date.now()+3600000).toISOString()})});
  const address=s=>'http://127.0.0.1:'+s.address().port;
  const pages=[];
  async function page(width){
    const p=await browser.newPage({viewport:{width,height:820}});
    p.setDefaultTimeout(40000);pages.push(p);p.on('pageerror',e=>errors.push(e.message));return p;
  }
  try{
    for(const s of [app,app.clientApi]){s.listen(0,'127.0.0.1');await once(s,'listening')}
    const dashboard=await page(1240);
    // The temporary loopback server represents the HTTPS reverse proxy.
    app.prependListener('request',req=>{
      if(req.headers.origin===address(app))req.headers.origin='https://dashboard.test';
    });
    dashboard.on('response',r=>{if(r.status()>=400)errors.push('Dashboard '+new URL(r.url()).pathname+' '+r.status())});
    await dashboard.addInitScript(()=>{
      window.alertCount=0;
      window.Notification=class{
        static async requestPermission(){return 'granted'}
        constructor(){window.alertCount++}
      };
    });
    async function client(platform,identity='fixture'){
      const p=await page(platform==='Android'?360:1200);
      const base=address(app.clientApi)+'/v1/';
      const {session}=await fetch(base+'session',{method:'POST',headers:{Authorization:'Bearer '+identity}}).then(r=>r.json());
      await p.exposeFunction('workspaceCall',async(m)=>{
        const project=m.data.startsWith('#');
        const headers={Authorization:'Bearer '+session,'X-Drift-Device':platform+'/'+m.file,'X-Drift-Version':'2.8.0'};
        if(project)headers['X-Drift-Project']='1';else headers['X-Drift-Change']=Buffer.from(m.data).toString('base64');
        const r=await fetch(base+'workspace',{method:'POST',headers,body:project?m.data.slice(1):undefined});
        if(!r.ok)errors.push('Workspace request failed '+r.status);
        return r.json();
      });
      await p.addInitScript(platform=>{
        localStorage.setItem('drift.reduced','true');
        let receive;
        const handle=async m=>{
          let value=null;
          if(m.op==='session')value={space:'a'.repeat(32),name:'QA',home:'https://drift.test'};
          if(m.op==='workspace')value=await window.workspaceCall(m);
          if(m.op==='homeSync')value='Library · 0 received';
          if(m.op==='list')value=[];
          const reply={id:m.id,value};queueMicrotask(()=>platform==='Android'?window.deliver(reply):receive({data:reply}));
        };
        if(platform==='Android')window.DriftHost={send:raw=>handle(JSON.parse(raw))};
        else{window.chrome??={};window.chrome.webview={postMessage:handle,addEventListener:(name,fn)=>receive=fn}}
      },platform);
      await p.goto(url);await p.waitForFunction(()=>account?.ready&&!account.busy);
      await p.evaluate(()=>profile());await p.click('#tools26');await p.waitForSelector('#syncPrefs');
      assert(await p.evaluate(()=>inner.scrollWidth<=inner.clientWidth+2));
      if(identity==='fixture')await p.screenshot({path:path.join(__dirname,'../bin/account-'+platform+'.png')});
      return p;
    }
    const win=await client('Windows');
    await win.evaluate(()=>{hearts=[2];put('hearts',hearts)});
    await win.click('#syncPrefs');await win.waitForFunction(()=>$('syncPrefs')?.textContent.includes('Stop'));
    console.log("Connecting second device");
    const phone=await client('Android');
    await phone.click('#pullPrefs');await phone.waitForFunction(()=>hearts.includes(2)&&!account.busy);
    await phone.evaluate(()=>{hearts=[2,5];put('hearts',hearts)});
    await phone.waitForFunction(()=>get('settings26.'+account.space,{}).rev===2);
    await win.evaluate(()=>queueHome());await win.waitForFunction(()=>hearts.includes(5)&&!account.busy);
    console.log("Synced preferences");
    await win.click('#return26');await win.click('#public26');await win.click('#create26');
    const post=async name=>{
      await win.fill('#title26',name);await win.check('#rights26');await win.click('#publish26');await win.waitForSelector('#sharePreset');
    };
    await post('Lilac');await win.click('#sharePreset');await post('My preset');
    await win.click('#shareTemplate');await post('My scene');
    console.log("Opening private review");
    await app.monitor.check();
    await dashboard.goto(address(app)+'/');await dashboard.fill('#key',adminKey);await dashboard.click('#access button');
    await dashboard.waitForFunction(()=>!document.getElementById('board').hidden||document.getElementById('loginError').textContent);
    if(await dashboard.locator('#loginError').textContent())throw Error(await dashboard.locator('#loginError').textContent());
    await dashboard.waitForSelector('#uptime27');
    assert.equal(await dashboard.locator('#routes27 .route27').count(),3);
    assert.match(await dashboard.locator('#warning27').textContent(),/Account & sync is unreachable/);
    assert.equal(await dashboard.locator('#routes27 .low').count(),1);
    assert(await dashboard.locator('#routeHelp27').isVisible());
    await dashboard.setViewportSize({width:360,height:820});
    assert(await dashboard.locator('#routePanel').evaluate(el=>el.scrollWidth<=el.clientWidth+2&&el.getBoundingClientRect().right<=362));
    await dashboard.setViewportSize({width:1240,height:820});
    assert.match(await dashboard.locator('#uptime27').textContent(),/Running/);
    await dashboard.click('#ops>summary');assert.equal(await dashboard.locator('#charts article').count(),3);
    assert.equal(await dashboard.locator('#deviceRows28 td:nth-child(2)').allTextContents().then(r=>r.join(',')),'1,1');
    for(const period of ['weekly','months','daily']){
      await dashboard.selectOption('#period28',period);
      assert.match(await dashboard.locator('#charts strong').first().innerText(),/active users/);
    }
    await dashboard.click('#notify28');await dashboard.waitForSelector('#notify28[aria-pressed=true]');
    outage=false;await app.monitor.check();await dashboard.click('#refresh');
    await dashboard.waitForFunction(()=>window.alertCount===1);
    assert.match(await dashboard.locator('#outages28').textContent(),/recovered/);
    await dashboard.click('#rows .actions button:first-child');await dashboard.waitForSelector('#details .series28');
    await dashboard.click('#doneManage');
    const pending=dashboard.locator('#reviews button',{hasText:'Approve'});
    assert.equal(await pending.count(),3);
    await dashboard.locator('#ops').evaluate(el=>el.scrollIntoView({block:'start'}));
    await dashboard.screenshot({path:path.join(__dirname,'../bin/operations.png')});
    for(let i=3;i>0;i--){
      await dashboard.fill('#opsKey',adminKey);await pending.first().click();
      await dashboard.waitForFunction(n=>[...document.querySelectorAll('#reviews button')].filter(x=>x.textContent==='Approve').length===n,i-1);
    }
    console.log("Checking approved feed");
    await phone.click('#return26');await phone.click('#public26');await phone.selectOption('#filter26','preset');
    await phone.click('#like0');await phone.waitForFunction(()=>$('like0')?.textContent.includes('1'));
    await phone.screenshot({path:path.join(__dirname,'../bin/discovery.png')});
    await phone.click('#use0');await phone.waitForFunction(()=>!dialog.open);
    await win.evaluate(()=>profile());await win.click('#tools26');await win.waitForSelector('[id^=revoke]');
    await win.click('[id^=revoke]');await win.waitForFunction(()=>!document.querySelector('[id^=revoke]'));
    await phone.evaluate(()=>queueHome());await phone.waitForFunction(()=>!account);
    await phone.close();
    const viewer=await client('Android','viewer');
    await viewer.click('#return26');await viewer.click('#public26');
    await viewer.click('#browse28forYou');await viewer.click('#collect290');
    await viewer.fill('#listName29','Favorites');await viewer.click('#createList29');
    await viewer.waitForSelector('#use290');await viewer.click('#back29');
    await viewer.selectOption('#filter26','preset');
    await viewer.click('#like0');await viewer.waitForFunction(()=>$('like0')?.textContent.includes('2'));
    await viewer.click('#browse28trending');await viewer.waitForSelector('#browse28trending[aria-pressed=true]');
    assert.match(await viewer.locator('#results26').innerText(),/My preset/);
    await viewer.click('#flag0');await viewer.fill('#context28','QA report');await viewer.click('#report26');
    await viewer.waitForFunction(()=>!dialog.open);
    await dashboard.click('#refresh');await dashboard.waitForFunction(()=>document.getElementById('reports28').textContent.includes('QA report'));
    await viewer.evaluate(()=>profile());await viewer.click('#public26');await viewer.click('#browse28profile');
    await viewer.waitForSelector('#browse28profile[aria-pressed=true]');
    await viewer.click('#block280');await viewer.click('#confirmBlock28');
    await viewer.waitForSelector('#unblock280',{state:'attached'});
    assert.equal(await viewer.locator('#results26 article').count(),0);
    await viewer.click('#safety28 summary');assert(await viewer.evaluate(()=>inner.scrollWidth<=inner.clientWidth+2));
    await viewer.click('#unblock280');await viewer.waitForSelector('#creator270');
    assert.deepEqual(errors,[]);
    console.log('Isolated Drift Home, dashboard trends, simulated alerts, moderation, blocking, discovery and remote logout passed');
  }catch(e){console.log(errors);throw e}finally{
    for(const p of pages)if(!p.isClosed())await p.close();
    for(const s of [app.clientApi,app]){const closed=once(s,'close');s.close();s.closeAllConnections();await closed}
    fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  }
};
