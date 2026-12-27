// Exercise all three JavaScript bridge adapters without launching a browser sign-in.
// The simulated hosts use a fresh Chromium context and never write an account to disk.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
module.exports = async function checkDiscord(browser,url) {
  const configured=fs.readFileSync(path.join(__dirname,'../ui/home-origin.txt'),'utf8').trim();
  const home=configured==="disabled"?null:configured;
  if(home)assert.match(home,/^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/);
  for (const platform of ["Windows","Android","iOS"]) {
    const page = await browser.newPage({viewport:platform==="Windows" ? {width:1360,height:820} : {width:393,height:850}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    try {
      await page.addInitScript(({platform,origin})=>{
        localStorage.setItem("drift.reduced","true");
        localStorage.setItem("drift.client",JSON.stringify("999999999999999999"));
        window.qaRequests=[];window.qaOrigin=origin;
        let receive;
        function handle(message){
          if(["discord","homeLink","homeSync"].includes(message.op))window.qaRequests.push(message);
          const value=message.op==="discord"?{name:"QA",home:window.qaOrigin}:
            message.op==="homeLink"?"Account linked to Drift Home.":
            message.op==="list"?[]:
            message.op==="homeSync"?"Synced · 0 received · 0 sent":null;
          const reply={id:message.id,value};
          if(message.op==="discord"&&window.qaCancel)reply.error="Sign-in canceled";
          if(message.op==="homeLink"&&window.qaOffline)reply.error="Service unavailable";
          const send=()=>platform==="Windows"?receive({data:reply}):window.deliver(reply);
          if(message.op==="homeLink"&&window.qaHold)window.qaFinish=send;
          else queueMicrotask(send);
        }
        if(platform==="iOS")Object.defineProperty(window,"webkit",{configurable:true,value:{messageHandlers:{drift:{postMessage:handle}}}});
        else if(platform==="Android")window.DriftHost={send:raw=>handle(JSON.parse(raw))};
        else{
          window.chrome??={};
          window.chrome.webview={postMessage:handle,addEventListener:(name,fn)=>{if(name==="message")receive=fn}};
        }
      },{platform,origin:home});
      await page.goto(url);
      const expected=await page.locator('meta[name="discord-application-id"]').getAttribute('content');
      assert.match(expected,/^[1-9]\d{14,20}$/, "Missing or invalid bundled Discord Application ID");
      await page.click('#user');
      await page.getByRole('button',{name:"Continue with Discord"}).waitFor();
      assert.equal(await page.locator('#client,#conf').count(),0);
      await page.waitForTimeout(320);
      await page.screenshot({path:'discord-'+({Windows:'desktop',Android:'phone',iOS:'ios'})[platform]+'.png'});
      if(home)assert.match(await page.innerText('#inner'),/Discord ID.*username/);
      const ops=()=>page.evaluate(()=>qaRequests.map(m=>m.op));
      await page.evaluate(()=>window.qaCancel=true);
      await page.click('#discord');
      await page.getByText("Sign-in canceled",{exact:true}).waitFor();
      assert.deepEqual(await ops(),["discord"]);
      await page.evaluate(()=>{window.qaCancel=false;qaRequests.length=0});
      await page.click('#discord');
      await page.waitForSelector('#user.on');
      const calls=await page.evaluate(()=>window.qaRequests);
      assert.deepEqual(await ops(),home?["discord","homeLink"]:["discord"]);
      assert.equal(calls[0].client,expected);
      assert.deepEqual(Object.keys(calls[0]).sort(),["client","id","op"]);
      console.log(platform,"Discord bridge passed (bundled ID, mocked host)");
      await page.click('#user');
      await page.waitForSelector('#signOut');
      assert.equal(await page.locator('#home').count(),home?1:0);
      if(home){
        await page.click('#home');
        assert.deepEqual(Object.keys(calls[1]).sort(),['id','op']);
        await page.getByText("Account connected.",{exact:true}).waitFor();
        assert.ok(await page.locator('#homeLink').isHidden());
        assert.ok(await page.getByText(home,{exact:true}).isVisible());
        assert.deepEqual(await ops(),["discord","homeLink"]);
        await page.click('#homeSync');
        await page.locator('#homeStatus').filter({hasText:'Synced'}).waitFor();
        assert.deepEqual(await ops(),["discord","homeLink","homeSync"]);
        await page.click('#homeBack');await page.click('#signOut');
        await page.evaluate(()=>{window.qaOffline=true;qaRequests.length=0});
        await page.click('#shelfTab');
        assert.match(await page.innerText('.welcome'),/Discord ID.*username/);
        await page.click('#libraryLogin');
        await page.waitForSelector('#newMix');
        await page.click('#user');await page.click('#home');
        await page.waitForSelector('#homeLink');
        assert.deepEqual(await ops(),["discord","homeLink"]);
        await page.evaluate(()=>{window.qaOffline=false;window.dispatchEvent(new Event('online'))});
        await page.getByText("Account connected.",{exact:true}).waitFor();
        assert.deepEqual(await ops(),["discord","homeLink","homeLink"]);
        await page.click('#homeBack');await page.click('#signOut');
        await page.evaluate(()=>{window.qaOffline=true;qaRequests.length=0});
        await page.click('#libraryLogin');await page.click('#user');await page.click('#home');
        await page.waitForSelector('#homeLink');
        await page.evaluate(()=>window.qaOffline=false);
        await page.click('#homeLink');
        await page.getByText("Account connected.",{exact:true}).waitFor();
        assert.deepEqual(await ops(),["discord","homeLink","homeLink"]);
        await page.click('#homeBack');await page.click('#signOut');
        await page.evaluate(()=>{window.qaHold=true;qaRequests.length=0});
        await page.click('#libraryLogin');
        await page.click('#user');await page.click('#home');
        assert.ok(await page.isDisabled('#homeSync'));
        await page.click('#homeBack');await page.click('#signOut');
        await page.waitForSelector('#libraryLogin');
        await page.evaluate(()=>{qaFinish();window.dispatchEvent(new Event('online'));window.qaOrigin=null});
        await page.click('#libraryLogin');await page.waitForSelector('#newMix');
        await page.click('#user');await page.waitForSelector('#signOut');
        assert.equal(await page.locator('#home').count(),0);
        assert.deepEqual(await ops(),["discord","homeLink","discord"]);
        console.log(platform,"automatic Home registration, manual-only sync, offline recovery, sign-out and disabled Home passed");
      }
      assert.deepEqual(errors,[]);
    } finally {await page.close()}
  }
};
