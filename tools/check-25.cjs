const assert=require('node:assert/strict');
module.exports=async(browser,url)=>{
 const errors=[];
 const p=await browser.newPage({viewport:{width:1280,height:800}});
 p.setDefaultTimeout(90000);
 p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
  await p.goto(url,{timeout:90000});
  await p.waitForFunction(()=>!!window.document.getElementById('play')&&!restoringList&&deck.buf&&!$('visuals').disabled);
  const mix=await p.evaluate(async()=>{
    const a=editedBuffer(deck.buf,{start:1,end:2,cuts:[],fadeIn:0,fadeOut:0});
    const probe=new Deck(deck);
    await probe.load(a);
    try{
      const buffered=async()=> (await probe.stretch.dropBuffers(0)).end;
      if(await buffered()!==0)throw Error('Plain track copied to the processor on load');
      probe.play();
      if(await buffered()!==0)throw Error('Plain playback sent duplicate audio');
      probe.set({...neutral,pitch:1});
      if(await buffered()!==a.duration)throw Error('Pitch change missed audio');
      probe.set(neutral);probe.set({...neutral,speed:.8});
      if(await buffered()!==a.duration)throw Error('Speed change duplicated audio');
    }finally{probe.pause();probe.stretch.port.close()}
    const l=clip25(0,a,0),r=split25(l,.4);
    const merged=await bounce25([l,r],[a]);
    const trace=analyze(merged,true).sample(.25);
    const at=Math.floor(.25*merged.sampleRate);
    const wave=merged.getChannelData(0);
    for(let i=0;i<128;i++){
      const sample=wave[at+Math.floor(i*merged.sampleRate/(60*128))];
      if(trace.trace[trace.traceAt+i]!==Math.round(127*Math.max(-1,Math.min(1,sample))))throw Error('Wrong scope sample');
    }
    if(analyze(merged).sample(0).trace)throw Error('Retained unneeded scope data');
    const untouched=await bounce25([clip25(0,a,0)],[a]);
    let max=0;
    for(let i=0;i<merged.length;i++)max=Math.max(max,Math.abs(merged.getChannelData(0)[i]-untouched.getChannelData(0)[i]));
    const fx=clip25(0,a,1,.25);
    Object.keys(layerFX).forEach(k=>fx[k]=25);
    Object.assign(fx,{db:3,endLevel:50,endPan:50,rate:.8,endRate:1.2,verbEnd:45});
    const out=await bounce25([fx],[a]),lev=level25(out);
    fx.muted=true;
    const ms=await bounce25([l,r,fx],[a]);
    await applyEdit({start:0,end:1.5,cuts:[],fadeIn:0,fadeOut:0});
    return {duration:merged.duration,max,fx:lev.rms,muted:ms.duration};
  });
  assert.ok(Math.abs(mix.duration-1)<.001&&mix.max<.002&&mix.fx>0&&mix.muted===1,JSON.stringify(mix));
  await p.click('#editAudio');await p.click('#layers');
  await p.click('#dup25');await p.click('#cross25');
  await p.locator('#c_lane').fill('2');await p.locator('#c_lane').press('Tab');
  await p.waitForFunction(()=>document.querySelectorAll('.lane')[1].children.length===1);
  await p.screenshot({path:'layers25.png'});
  await p.click('#apply25');
  await p.waitForFunction(()=>!dialog.open&&!$('layers25'));
  assert.ok(await p.evaluate(()=>Math.abs(deck.length-2.25)<.001&&arrangements.has(queue[index])));
  await p.evaluate(()=>{coverArt=$('back').lastElementChild});
  await p.click('#visuals');await p.click('#creator25');
  await p.click('#cover25');
  assert.ok(await p.evaluate(()=>v25.layers[0].image===coverArt&&v25.layers[0].pulse));
  await p.click('#removeLayer');
  await p.click('#type25');await p.fill('#word25','Temporary caption');
  await p.selectOption('#spectrum25','mirror');
  await p.evaluate(()=>{
    $('subtitles25').value='[00:00.10] First line\n[00:01.00] Second';$('useText25').click();
    $('lyricFont').value='Inter';$('lyricFont').dispatchEvent(new Event('change'));
    $('karaoke25').value='words';$('karaoke25').dispatchEvent(new Event('change'));
    $('v_shadow').click();
    if(!v25.wordHighlight||v25.lyricFont!=='Inter'||!v25.layers[0].shadow)throw Error('Typography controls failed');
    $('sceneAdd').click();$('movieHead').value=.6;$('movieHead').dispatchEvent(new Event('input'));
  });
  const checks=await p.evaluate(()=>{
    const parsed=lyrics25('1\n00:00:01,250 --> 00:00:02,500\nExample');
    const results=[];
    for(const style of Object.keys(style25)){
      $('spectrum25').value=style;$('spectrum25').onchange({target:$('spectrum25')});
      results.push($('creatorCanvas').toDataURL().length);
    }
    return [parsed[0].start,parsed[0].end,v25.lyrics[0].end,new Set(results).size];
  });
  assert.deepEqual(checks,[1.25,2.5,1,9]);
  await p.setViewportSize({width:390,height:844});
  await p.screenshot({path:'creator25.png'});
  assert.ok(await p.evaluate(()=>dialog.scrollWidth<=dialog.clientWidth+1));
  await p.click('#clearDesign');
  assert.ok(await p.evaluate(()=>v25.lyrics.length&&v25.layers.length&&v25.scenes.length));
  await p.click('#clearDesign');
  assert.ok(await p.evaluate(()=>!v25.lyrics.length&&!v25.layers.length&&!v25.scenes.length));
  await p.click('#finishCreator');await p.waitForFunction(()=>!$('composer'));await p.click('#prefs');
  await p.selectOption('#previewMode','low');await p.selectOption('#powerSave','yes');
  assert.ok(await p.evaluate(()=>compactMemory&&powerSave));await p.click('#dismiss');
  await p.click('#export');await p.click('[data-kind="mp4"]');
  await p.selectOption('#fps','24');await p.selectOption('#audioKbps','192');
  assert.ok(await p.evaluate(()=>outputOptions().fps===24&&outputOptions().audioKbps===192&&$('estimate').textContent.includes('MB')));
  await p.evaluate(()=>{addJob(null);if(!jobs().length)throw Error('Queue persistence failed.')});
  await p.click('[data-run]');
  assert.equal(await p.locator('#fps').inputValue(),'24');
  const paused=await p.evaluate(async()=>{
    popup('Pause','<button id="pauseJob"></button><p id="remaining"></p>');
    const job=jobControl();$('pauseJob').click();let done=false;
    const p=job.step(()=>{}).then(()=>done=true);
    await new Promise(r=>setTimeout(r,60));const ok=!done;
    $('pauseJob').click();await p;dialog.close();return ok&&done;
  });
  assert.ok(paused);
  assert.deepEqual(errors,[]);
  console.log('2.5 layers, timed effects, clip split, waveform mixer, caption and spectrum compositor, SRT/LRC, mobile width, quality controls, pause and queue passed');
 }finally{await p.close()}
};
