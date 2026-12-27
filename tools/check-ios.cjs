// Isolated phone bridge. The macOS workflow separately runs the real Swift host.
const assert = require('node:assert/strict');
module.exports = async function checkIOS(browser,url) {
  const p=await browser.newPage({viewport:{width:390,height:762},hasTouch:true});
  const errors=[];
  p.on('pageerror',err=>errors.push(err.message));
  try{
    await p.addInitScript(()=>{
      localStorage.setItem("drift.reduced","true");
      window.sent=[];
      const host={postMessage(m){
        const {op,id}=m;
        sent.push(op);
        let value=null;
        if(op==="open") value=[{key:0,name:"Test iPhone import",format:"MP3"}];
        if(op==="decode")value="demo.mp3";
        if(op==="rememberTrack")value=true;
        if(op==="checkUpdate"&&window.future)value={version:"9.1.3",size:8057000};
        if(op==="installUpdate")value=true;
        if(op==="frame")window.codec=m.codec;
        if(id)queueMicrotask(()=>deliver({id,value}));
      }};
      Object.defineProperty(window,'webkit',{configurable:true,value:{messageHandlers:{drift:host}}});
    });
    await p.goto(url);
    assert.equal(await p.evaluate(()=>typeof AudioContext),"function","This browser build lacks Web Audio. Use Chromium or the iOS Simulator.");
    await p.waitForFunction(()=>window.driftTransport&&!loading&&deck.stretch&&deck.buf&&art.length===7,null,{timeout:25000});
    assert.ok(await p.evaluate(()=>ios && mobile && !window.DriftHost && isSecureContext && !!deck.ctx.audioWorklet));
    assert.ok(await p.locator('#mini').isHidden());
    await p.click('#prefs');
    assert.equal(await p.locator('#inner kbd,#tray').count(),0);
    assert.match(await p.locator('#inner').innerText(),/Control Center/);
    await p.click('#cat');
    assert.ok(await p.evaluate(()=>sent.includes("preference")));
    await p.click('#dismiss');
    await p.click('#open');
    await p.waitForFunction(()=>!loading&&index===1&&sent.includes("rememberTrack"));
    await p.click('#play');
    await p.waitForFunction(()=>deck.playing&&sent.includes("mediaState"));
    await p.evaluate(()=>driftTransport("pause"));
    await p.evaluate(async()=>{
      const small=deck.ctx.createBuffer(2,11025,44100);
      for(let i=0;i<2;i++)small.copyToChannel(deck.buf.getChannelData(i).subarray(0,11025),i);
      await deck.load(small);
      setParams({...neutral,speed:1.05,pitch:1});
      const rendered=await renderMix(small,active(),()=>{});
      await sendPCM(rendered,bytes=>sendMedia("pcm",bytes),()=>{});
      await renderVideo(analyze(rendered),rendered.duration,720,()=>{},()=>{});
    });
    assert.equal(await p.evaluate(()=>window.codec),"mjpeg");
    assert.ok(await p.evaluate(()=>sent.includes("pcm")&&sent.includes("frame")&&!sent.includes("tray")));
    await p.evaluate(()=>window.future=true);
    await p.click('#prefs');
    await p.click('#checkUpdate');
    await p.waitForSelector('#installUpdate');
    assert.match(await p.locator('#installUpdate').innerText(),/iOS release/);
    await p.click('#installUpdate');
    await p.waitForFunction(()=>sent.includes("installUpdate")&&!dialog.open);
    assert.deepEqual(errors,[]);
    console.log("iOS bridge passed for preferences, import, playback, effects, PCM, video, and release link");
  }finally{await p.close()}
}
