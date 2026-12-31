// Synthetic bridge responses and camera frames only. Never sign in to Discord in QA.
const assert=require("node:assert/strict");
const fs=require('node:fs'),path=require('node:path');
module.exports=async function checkDiscord(browser,url){
  const configured=fs.readFileSync(path.join(__dirname,'../ui/home-origin.txt'),'utf8').trim();
  const home=configured==='disabled'?null:configured;
  for(const platform of ['Windows','Android']){
    const phone=platform!=='Windows';
    const page=await browser.newPage({viewport:phone?{width:393,height:850}:{width:1360,height:820}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12000);
    try{
      await page.addInitScript(({platform,home})=>{
        localStorage.setItem('drift.reduced','true');
        localStorage.setItem('drift.client',JSON.stringify('999999999999999999'));
        window.qaRequests=[];
        let receive;
        function handle(m){
          if(m.op==='discordInvite')window.qaInvite=m.data;
          if(['discord','homeLink','homeSync','sync','logout'].includes(m.op))qaRequests.push(m);
          const account={name:'QA',home};
          const reply={id:m.id,value:m.op==='discord'||(m.op==='session'&&sessionStorage.getItem('restore'))?account:
            m.op==='list'?[]:m.op==='homeSync'?'Synced · 0 received · 0 sent':m.op==='sync'?'Paired':null};
          if(m.op==='discord'&&window.qaCancel)reply.error='Sign-in canceled';
          if(m.op==='homeSync'&&window.qaOffline)reply.error='Service unavailable';
          const send=()=>platform==='Windows'?receive({data:reply}):window.deliver(reply);
          if(m.op==='homeSync'&&window.qaHold)window.qaFinish=send;
          else queueMicrotask(send);
        }
        if(platform==='Android')window.DriftHost={send:raw=>handle(JSON.parse(raw))};
        else{
          window.chrome??={};
          window.chrome.webview={postMessage:handle,addEventListener:(name,fn)=>{if(name==='message')receive=fn}};
        }
      },{platform,home});
      const ops=()=>page.evaluate(()=>qaRequests.map(m=>m.op));
      await page.goto(url);
      const client=await page.locator('meta[name="discord-application-id"]').getAttribute('content');
      assert.match(client,/^[1-9]\d{14,20}$/);
      const invite=await page.locator('meta[name="discord-invite"]').getAttribute('content');
      await page.click('#prefs');
      const join=page.locator('#joinDriftDiscord');
      if(invite){
        assert.match(invite,/^https:\/\/discord\.gg\/[a-zA-Z0-9-]{2,64}$/);
        await join.click();
        assert.equal(await page.evaluate(()=>window.qaInvite),invite);
        assert.deepEqual(await ops(),[]);
      }else assert.equal(await join.count(),0);
      await page.evaluate(()=>dialog.close());
      await page.click('#user');
      assert.ok(await page.isDisabled('#discord'));
      assert.equal(await page.locator('#client,#conf').count(),0);
      await page.click('#inner .termsLink');
      assert.match(await page.innerText('.termsCopy'),/access token/);
      assert.ok(await page.evaluate(()=>inner.scrollWidth<=inner.clientWidth+1));
      await page.click('#termsBack');
      assert.ok(await page.isDisabled('#discord'));
      await page.check('#agreeLogin');
      await page.screenshot({path:'discord-'+({Windows:'desktop',Android:'phone'})[platform]+'.png'});
      await page.evaluate(()=>window.qaCancel=true);
      await page.click('#discord');
      await page.getByText('Sign-in canceled',{exact:true}).waitFor();
      assert.deepEqual(await ops(),['discord']);
      await page.evaluate(()=>{window.qaCancel=false;qaRequests.length=0});
      await page.click('#discord');
      await page.waitForSelector('#user.on');
      const calls=await page.evaluate(()=>qaRequests);
      assert.equal(calls[0].client,client);
      assert.deepEqual(Object.keys(calls[0]).sort(),['client','id','op']);
      assert.deepEqual(await ops(),home?['discord','homeSync']:['discord']);
      await page.click('#user');
      assert.equal(await page.locator('#homeSync,#homeLink,#sync').count(),0);
      await page.click('#signOut');
      await page.click('#shelfTab');
      assert.ok(await page.isDisabled('#libraryLogin'));
      await page.click('.welcome .termsLink');await page.click('#termsBack');
      await page.check('#agreeShelf');
      await page.evaluate(()=>{window.qaOffline=true;qaRequests.length=0});
      await page.click('#libraryLogin');await page.waitForSelector('#newMix');
      if(home){
        await page.locator('#syncStatus').filter({hasText:'Retrying'}).waitFor();
        await page.evaluate(()=>{window.qaOffline=false;window.dispatchEvent(new Event('online'))});
        await page.locator('#syncStatus').filter({hasText:'up to date'}).waitFor();
        assert.deepEqual(await ops(),['discord','homeSync','homeSync']);
        await page.evaluate(()=>{qaRequests.length=0;window.qaHold=true;librarySaved();librarySaved()});
        assert.deepEqual(await ops(),['homeSync']);
        await page.evaluate(()=>{window.qaHold=false;qaFinish()});
        assert.deepEqual(await ops(),['homeSync','homeSync']);
        await page.evaluate(()=>sessionStorage.setItem('restore','1'));
        await page.reload();await page.waitForSelector('#user.on');
        assert.deepEqual(await ops(),['homeSync']);
      }
      await page.click('#user');await page.click('#pair');
      if(phone){
        await page.evaluate(async()=>{
          const qr=qrcode(0,'M');qr.addData('DRIFT2 192.168.1.20 '+'a'.repeat(40));qr.make();
          const box=document.createElement('div');box.innerHTML=qr.createImgTag(8,32);
          const img=box.firstChild;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=canvas.height=420;
          const ctx=canvas.getContext('2d');
          navigator.mediaDevices.getUserMedia=async options=>{
            if(options.audio)throw Error('Unexpected microphone access');
            window.qaStream=canvas.captureStream(12);
            const draw=()=>{ctx.drawImage(img,0,0,420,420);if(qaStream.active)requestAnimationFrame(draw)};
            draw();return qaStream;
          };
        });
        await page.click('#scan');
        await page.waitForFunction(()=>qaRequests.some(m=>m.op==='sync')&&!dialog.open);
        assert.ok(await page.evaluate(()=>{const calls=qaRequests.filter(m=>m.op==='sync');return !qaStream.active&&calls.length===1&&calls[0].host==='192.168.1.20'&&calls[0].pin==='a'.repeat(40)}));
      }else await page.waitForSelector('#startSync');
      assert.deepEqual(errors,[]);
      console.log(platform,'consent, both login paths, automatic sync, recovery, consecutive saves, restore and pairing passed');
    }finally{await page.close()}
  }
};
