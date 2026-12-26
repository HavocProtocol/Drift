// Headless native bridge fixtures only. No GitHub connection or installation.
const assert=require('node:assert/strict');
module.exports=async function checkUpdates(browser,url){
  for(const phone of [false,true]){
    const p=await browser.newPage({viewport:phone?{width:360,height:780}:{width:1360,height:820}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    try{
      await p.addInitScript(mobile=>{
        localStorage.setItem("drift.reduced","true");
        window.updates=[];
        window.answer={version:"2.1.1",size:35000000};
        let receive;
        const accept=m=>{
          if(!m.id)return;
          let value=null,error;
          if(m.op==="checkUpdate"){
            updates.push(m);
            if(answer==="offline")error="Offline";
            else value=answer;
          }
          if(m.op==="installUpdate"){updates.push(m);error="Verification failed";}
          const data={id:m.id,value,error};
          queueMicrotask(()=>mobile?window.deliver(data):receive({data}));
        };
        if(mobile)window.DriftHost={send:s=>accept(JSON.parse(s))};
        else{
          window.chrome??={};
          window.chrome.webview={postMessage:accept,addEventListener:(n,f)=>{if(n==="message")receive=f}};
        }
      },phone);
      await p.goto(url);
      await p.waitForSelector("#laterUpdate",{timeout:16000});
      assert.equal(await p.evaluate(()=>updates.length),1);
      assert.ok(await p.evaluate(()=>inner.scrollWidth<=dialog.clientWidth+1));
      await p.click("#laterUpdate");
      assert.equal(await p.evaluate(()=>updates.length),1);
      await p.click("#prefs");
      await p.click("#checkUpdate");
      await p.click("#installUpdate");
      await p.waitForSelector("#retryUpdate");
      assert.equal(await p.evaluate(()=>updates[1].name),"2.1.1");
      assert.equal(await p.evaluate(()=>locked),false);
      await p.click("#retryUpdate");
      await p.click("#laterUpdate");
      await p.evaluate(()=>{updateOffer=null;answer={};});
      await p.click("#prefs");
      await p.click("#checkUpdate");
      await p.waitForFunction(()=>$("checkUpdate").textContent.includes("up to date"));
      await p.evaluate(()=>{answer="offline"});
      await p.click("#checkUpdate");
      await p.waitForFunction(()=>$("checkUpdate").textContent==="Offline");
      await p.click("#dismiss");
      await p.evaluate(()=>checkForUpdate(false));
      assert.equal(await p.evaluate(()=>dialog.open),false);
      assert.deepEqual(errors,[]);
      console.log(phone?"Android":"Windows","startup offer, defer, manual check, consent, retry and offline handling passed");
    }finally{await p.close()}
  }
}
