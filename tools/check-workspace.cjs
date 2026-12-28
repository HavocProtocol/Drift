// Synthetic UI users and localStorage. Real server tests live in server/test.mjs.
const assert=require('node:assert/strict');
module.exports=async function workspace(browser,url){
  for(const platform of ['Android','Windows','iOS']){
    const page=await browser.newPage({viewport:platform==='Windows'?{width:1200,height:800}:{width:360,height:800}});
    page.setDefaultTimeout(18000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    try{
      await page.addInitScript(platform=>{
        localStorage.setItem('drift.reduced','true');
        const id='a'.repeat(32),file=id+'.mp3';
        const items=[{name:'QA mix',file,format:'mp3',visual:0,seconds:3,created:1,size:4000},
          {name:'Second',file:'b'.repeat(32)+'.mp3',format:'mp3',visual:0,seconds:5,created:2,size:8000}];
        let receive,deleted=[],member={plan:'free',tier:'free',expires:null,version:2,serverNow:1700000000000},shared;
        window.records=[];
        function handle(m){
          let value=null;
          if(m.op==='session')value={space:id,name:'QA',home:'https://drift.test'};
          if(m.op==='list')value=items;
          if(m.op==='writePreset'){shared=m.data;value=true}
          if(m.op==='readPreset')value=shared;
          if(m.op==='homeSync')value='Synced · 0 received · 0 sent';
          if(m.op==='workspace'){
            const cmd=JSON.parse(m.data);
            if(cmd.op==='save'){
              records=records.filter(d=>d.kind!==cmd.kind||d.id!==cmd.id);
              records.push({...cmd,rev:cmd.rev+1});
            }
            if(cmd.op==='deleteMix'&&cmd.confirm==='DELETE')deleted.push(cmd.id);
            if(cmd.op==='remove')records=records.filter(d=>d.id!==cmd.id);
            value=cmd.op==='erase'?{erased:true}:{editorVersion:window.olderServer?0:1,member,documents:structuredClone(records),deleted:[...deleted],
              devices:[{platform,label:m.file.slice(0,6),seen:Date.now()}]};
            if(cmd.op==='redeem'){
              if(cmd.code==='ABCD-EFGH-2345')member={version:2,plan:'premium',tier:'monthly',expires:1700000600000,serverNow:1700000000000};
              value={accepted:cmd.code==='ABCD-EFGH-2345',member};
            }
          }
          const reply={id:m.id,value};
          if(window.offline&&m.op==='homeSync')reply.error='Offline';
          queueMicrotask(()=>platform==='Windows'?receive({data:reply}):window.deliver(reply));
        }
        if(platform==='iOS')Object.defineProperty(window,'webkit',{configurable:true,value:{messageHandlers:{drift:{postMessage:handle}}}});
        else if(platform==='Android')window.DriftHost={send:raw=>handle(JSON.parse(raw))};
        else{window.chrome??={};window.chrome.webview={postMessage:handle,addEventListener:(name,fn)=>{if(name==='message')receive=fn}}}
      },platform);
      await page.goto(url);
      await page.waitForFunction(()=>window.driftProgress&&account?.ready);
      await page.click('#shelfTab');
      await page.waitForSelector('[data-edit]');
      assert.equal(await page.locator('[data-edit]').count(),2);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&$('tools').scrollWidth<=$('tools').clientWidth+1));
      await page.selectOption('#sort','old');
      await page.click('[data-edit="0"]');
      await page.fill('#mixTitle','Evening <mix>');
      await page.fill('#folder','Chill');
      await page.fill('#tags','Friends, Weekend');
      await page.click('#saveMixInfo');
      await page.waitForFunction(()=>records.some(x=>x.kind==='mix'));
      await page.selectOption('#collection','p:Friends');
      assert.equal(await page.locator('[data-view]').count(),1);
      await page.fill('#librarySearch','nothing');
      assert.equal(await page.locator('[data-view]').count(),0);
      await page.fill('#librarySearch','evening');
      assert.match(await page.innerText('#list'),/Evening <mix>/);
      await page.evaluate(()=>driftProgress(true,2,5));
      assert.equal(await page.locator('#transferMeter').evaluate(x=>x.value),40);
      await page.evaluate(()=>driftProgress(false,4,5));
      assert.match(await page.innerText('#syncStatus'),/Downloading.*80%/);
      await page.waitForFunction(()=>!account.busy&&!syncing);
      await page.click('#user');await page.click('#membership');
      await page.fill('#passCode','invalid');await page.click('#redeemPass');
      await page.waitForFunction(()=>$('codeMessage').textContent.includes('invalid'));
      await page.waitForFunction(()=>!account.busy&&!syncing);
      await page.fill('#passCode','abcdefgh2345');
      assert.ok(await page.inputValue('#passCode')==='ABCD-EFGH-2345');
      await page.click('#redeemPass');
      await page.waitForSelector('.plusMark');
      assert.ok(await page.evaluate(()=>{
        const real=Date.now;
        try{
          Date.now=()=>1;
          if(!hasMembership(account)||hasMembership({...account})||hasMembership(null))return false;
          Date.now=()=>9999999999999;
          if(!hasMembership(account))return false;
          const lease=membershipCache.get(account),ref=lease.checked;
          lease.checked-=600001;
          const expired=!hasMembership(account);
          lease.checked=ref;
          return expired;
        }finally{Date.now=real}
      }));
      await page.click('#backProfile');
      assert.equal(await page.innerText('.plusMark'),'Drift+');
      await page.click('#editProfile');
      assert.match(await page.innerText('#inner'),/This device/);
      await page.fill('#displayName','New name');await page.fill('#bio','<img>');
      await page.click('#updateProfile');assert.match(await page.innerText('#inner'),/New name/);
      await page.click('#dismiss');await page.click('#studioTab');
      await page.waitForFunction(()=>!loading && deck.buf);
      await page.click('#editAudio');
      assert.ok(await page.evaluate(()=>$('inner').scrollWidth<=$('inner').clientWidth+1));
      await page.fill('#clipStart','0.2');await page.fill('#clipEnd','0.4');
      await page.click('#cutRange');
      await page.fill('#clipEnd','1');await page.fill('#fadeIn','0.2');
      await page.click('#applyClip');await page.waitForFunction(()=>!loading&&audioEdit&&Math.abs(deck.length-.8)<.001);
      await page.click('#editAudio');await page.click('#equalizerTab');
      await page.evaluate(()=>{$('band3').value=4;$('band3').dispatchEvent(new Event('input'))});
      await page.click('#eqDone');
      await page.evaluate(()=>showMine());await page.click('#writePreset');
      await page.fill('#shareName','<img>');await page.click('#shareSave');
      await page.evaluate(()=>{setParams(neutral);showMine()});await page.click('#readPreset');
      assert.equal(await page.locator('#inner img').count(),0);
      await page.click('#usePreset');
      assert.ok(await page.evaluate(()=>params.eq[3]===4&&deck.p.eq[3]===4));
      await page.evaluate(()=>{window.offline=true;$('save').click()});
      await page.fill('#newName','Night');await page.click('#add');
      await page.waitForFunction(()=>account.pending.some(r=>r.kind==='preset'));
      await page.evaluate(()=>{window.offline=false;window.olderServer=true;queueHome()});
      await page.waitForFunction(()=>account.awaitingEditor&&!account.busy);
      assert.ok(await page.evaluate(()=>!records.some(r=>r.kind==='preset')&&account.pending.some(r=>r.value?.p?.eq[3]===4)));
      await page.evaluate(()=>{window.olderServer=false;queueHome()});
      await page.waitForFunction(()=>records.some(x=>x.kind==='preset')&&!account.busy);
      await page.evaluate(()=>showMine());assert.match(await page.innerText('#inner'),/Night/);
      await page.click('[data-pick="0"]');
      await page.evaluate(()=>{queue.push({name:'Test source'});index=queue.length-1;deck.buf??={};loading=false});
      await page.click('#shelfTab');await page.click('#newProject');
      await page.fill('#projectTitle','Editable');await page.click('#writeProject');
      await page.waitForFunction(()=>records.some(x=>x.kind==='project')&&!account.busy);
      assert.equal(await page.evaluate(()=>records.find(r=>r.kind==='project').value.edit.cuts.length),1);
      await page.evaluate(()=>applyEdit(null));
      await page.fill('#librarySearch','');await page.selectOption('#collection','projects');
      await page.click('[data-project]');await page.click('#reopenProject');
      await page.waitForFunction(()=>!!audioEdit&&Math.abs(deck.length-.8)<.001);
      await page.click('#shelfTab');await page.selectOption('#collection','f:Chill');
      await page.click('[data-edit]');await page.click('#removeMix');
      assert.ok(await page.isDisabled('#permanent'));
      await page.fill('#confirmWord','DELETE');await page.click('#permanent');
      await page.waitForFunction(()=>account.deleted.length===1&&!account.busy);
      await page.click('#user');await page.click('#editProfile');await page.click('#eraseAccount');
      await page.fill('#confirmWord','DELETE');await page.click('#permanent');
      await page.waitForFunction(()=>account===null);
      assert.deepEqual(errors,[]);
      console.log(platform+' edits, EQ, JSON presets, server upgrade, project restore, badges and library checks passed');
    }catch(err){console.error(platform,errors);throw err}
    finally{await page.close()}
  }
};
