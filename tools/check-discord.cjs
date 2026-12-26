// Exercise both real JavaScript bridge adapters without launching a browser sign-in.
// The simulated hosts use a fresh Chromium context and never write an account to disk.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
module.exports = async function checkDiscord(browser,url) {
  const configured=fs.readFileSync(path.join(__dirname,'../ui/home-origin.txt'),'utf8').trim();
  const home=configured==="disabled"?null:configured;
  if(home)assert.match(home,/^https:\/\/[a-z0-9.-]+(:[0-9]{1,5})?$/);
  for (const android of [false,true]) {
    const platform = android ? "Android" : "Windows";
    const page = await browser.newPage({viewport:android ? {width:393,height:850} : {width:1360,height:820}});
    try {
      await page.addInitScript(({isAndroid,origin})=>{
        localStorage.setItem("drift.reduced","true");
        localStorage.setItem("drift.client",JSON.stringify("999999999999999999"));
        window.qaRequests=[];
        let receive;
        function handle(message){
          if(["discord","homeLink","homeSync"].includes(message.op))window.qaRequests.push(message);
          const value=message.op==="discord"?{name:"QA",home:origin}:
            message.op==="homeLink"?"Account linked to Drift Home.":
            message.op==="homeSync"?"Synced · 0 received · 0 sent":null;
          const reply={id:message.id,value};
          queueMicrotask(()=>isAndroid?window.deliver(reply):receive({data:reply}));
        }
        if(isAndroid)window.DriftHost={send:raw=>handle(JSON.parse(raw))};
        else{
          window.chrome??={};
          window.chrome.webview={postMessage:handle,addEventListener:(name,fn)=>{if(name==="message")receive=fn}};
        }
      },{isAndroid:android,origin:home});
      await page.goto(url);
      const expected=await page.locator('meta[name="discord-application-id"]').getAttribute('content');
      assert.match(expected,/^[1-9]\d{14,20}$/, "Missing or invalid bundled Discord Application ID");
      await page.click('#user');
      await page.getByRole('button',{name:"Continue with Discord"}).waitFor();
      assert.equal(await page.locator('#client,#conf').count(),0);
      await page.waitForTimeout(320);
      await page.screenshot({path:android?'discord-phone.png':'discord-desktop.png'});
      await page.click('#discord');
      await page.waitForSelector('#user.on');
      const calls=await page.evaluate(()=>window.qaRequests);
      assert.equal(calls.length,1);
      assert.equal(calls[0].client,expected);
      assert.deepEqual(Object.keys(calls[0]).sort(),["client","id","op"]);
      console.log(platform,"Discord bridge passed (bundled ID, mocked host)");
      await page.click('#user');
      await page.waitForSelector('#signOut');
      assert.equal(await page.locator('#home').count(),home?1:0);
      if(home){
        await page.click('#home');
        await page.waitForSelector('#homeLink');
        assert.ok(await page.getByText(home,{exact:true}).isVisible());
        assert.equal(await page.evaluate(()=>window.qaRequests.length),1);
        for(const [op,result] of [['homeLink','Account linked'],['homeSync','Synced']]){
          await page.click('#'+op);
          await page.locator('#homeStatus').filter({hasText:result}).waitFor({state:'visible'});
          const action=await page.evaluate(()=>window.qaRequests.at(-1));
          assert.equal(action.op,op);
          assert.deepEqual(Object.keys(action).sort(),['id','op']);
        }
        assert.equal(await page.evaluate(()=>window.qaRequests.length),3);
        console.log(platform,"Drift Home origin, explicit linking and sync passed (mocked host)");
      }
    } finally {await page.close()}
  }
};
