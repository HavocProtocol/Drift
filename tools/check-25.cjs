const assert=require('node:assert/strict');
module.exports=async(browser,url)=>{
 const errors=[];
 const p=await browser.newPage({viewport:{width:1280,height:800}});
 p.setDefaultTimeout(90000);
 p.on('pageerror',e=>errors.push(e.message));
 try{
  await p.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
  // Exercise the complete editor, including the advanced controls.
  await p.addInitScript(()=>localStorage.setItem('drift.fullControls','true'));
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
      results.push($('creatorCanvas').toDataURL());
    }
    return [parsed[0].start,parsed[0].end,v25.lyrics[0].end,new Set(results).size];
  });
  assert.deepEqual(checks,[1.25,2.5,1,15]);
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
  await checkRecovery(p);
  await checkCreator(p);
  await checkGifClip(p);
  assert.deepEqual(errors,[]);
  console.log('2.5 layers, undo/redo, moved sources, clip split, effects, compositor, large drafts, SRT/LRC, mobile width, quality controls, paused queue and GIF clip timing passed');
 }finally{await p.close()}
};

async function checkRecovery(p){
  p.setDefaultTimeout(15000);
  const open=async()=>{
    await p.evaluate(async()=>{
      // A previous panel's close event may arrive after another panel has opened.
      popup('Temporary','');dialog.close();layers25();
      await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
      if(!$('layers25'))throw Error('A stale close event dismissed the new mixer');
    });
    await p.waitForFunction(()=>!!$('layers25')&&!arrangementBusy);
  };
  const close=async()=>{
    await p.click('#dismiss');
    await p.waitForFunction(()=>!$('layers25'));
  };
  await open();
  await p.click('#dup25');
  await close();
  // A same-name neighbour must never become the target of the saved job.
  const moved=await p.evaluate(()=>{
    queue.push({key:23,name:queue[index].name,url:'demo.mp3',format:'MP3'});
    reorderTrack(0,1);
    return [jobs()[0].sources[0].index,get('layerDraft',null).ids[0]];
  });
  await open();
  const reopened=await p.locator('.region').count();
  assert.deepEqual({moved,reopened},{moved:[1,1],reopened:3});
  await p.click('#remove25');
  await p.waitForFunction(()=>document.querySelectorAll('.region').length===2);
  await p.click('#undo25');
  await p.waitForFunction(()=>document.querySelectorAll('.region').length===3);
  await p.click('#redo25');
  await p.waitForFunction(()=>document.querySelectorAll('.region').length===2);
  await p.evaluate(async()=>{
    $('source25').value='0';
    await $('add25').onclick();
    if($('issue25').textContent)throw Error($('issue25').textContent);
    await $('remove25').onclick();
  });
  const remaining=await p.evaluate(()=>get('layerDraft',null).ids.length);
  await p.click('#undo25');
  await p.waitForFunction(()=>!arrangementBusy&&get('layerDraft',{}).ids?.length===2);
  await p.click('#redo25');
  await p.waitForFunction(()=>!arrangementBusy&&get('layerDraft',{}).ids?.length===1);
  await close();
  assert.equal(remaining,1);
  await p.evaluate(()=>renderQueue());
  await p.click('[data-run]');
  assert.ok(await p.evaluate(()=>index===1&&queue[index].demo&&Math.abs(deck.length-2.25)<.001&&$('fps').value==='24'));
  await p.click('#dismiss');
}

async function checkCreator(p){
  await p.setViewportSize({width:1280,height:720});
  await p.evaluate(async()=>{
    popup('Temporary','');dialog.close();videoCreator25();
    await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
    if(!$('composer'))throw Error('A stale close event dismissed the new creator');
  });
  const result=await p.evaluate(async()=>{
    const bounds=$('creatorCanvas').getBoundingClientRect();
    if(Math.abs(bounds.width-bounds.height*16/9)>1)throw Error('Drag coordinates include letterbox bars');
    const input=$('subtitles25');
    input.value='[00:00.00]<00:00.00>First <00:00.25>second<00:01.80>';
    $('useText25').click();
    const cue=v25.lyrics[0];
    const activeWord=highlight25(cue,.26,.26/1.8).text;
    input.value=Array.from({length:1600},(_,i)=>'['+Math.floor(i/60)+':'+String(i%60).padStart(2,'0')+'.00] '+('test caption '.repeat(6))).join('\n');
    $('useText25').click();
    v25.lyrics=[];restore25();
    $('movieHead').value=2.17;
    $('movieHead').dispatchEvent(new Event('input'));
    $('playCreator').click();
    return {text:cue.text,end:cue.end,activeWord,saved:v25.lyrics.length};
  });
  await p.waitForFunction(()=>!deck.playing);
  assert.equal(await p.evaluate(()=>deck.time),2.25);
  assert.deepEqual(result,{text:'First second',end:1.8,activeWord:'second',saved:1600});
  await p.click('#finishCreator');
  await p.reload();
  await p.waitForFunction(()=>!restoringList&&deck.buf);
  assert.equal(await p.evaluate(()=>v25.lyrics[1599]?.start),1599);
}

async function checkGifClip(p){
  // Capture the real JPEG fallback at the native bridge. A late clip should
  // skip whole animation loops and start at the same frame as the early clip.
  const fixture=require('node:child_process').execFileSync('ffmpeg',[
    '-v','error','-f','lavfi','-i','testsrc=size=64x48:rate=4:duration=1','-f','gif','pipe:1'
  ]).toString('base64');
  const result=await p.evaluate(async b64=>{
    const image=new Image();
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'image/gif'}));
    image.src=url;await image.decode();
    const send=request,decode=ImageDecoder.prototype.decode;
    let count=0,indices=[],frames=[];
    try{
      ImageDecoder.prototype.decode=function(options){
        count++;indices.push(options.frameIndex);return decode.call(this,options);
      };
      request=async(op,{data})=>{if(op!=='frame'||!data)throw Error('Missing video frame');frames.push(indices.at(-1))};
      $('back').append(image);visual=7;format='webm';v25.scenes=[];v25.lyrics=[];
      await renderVideo(beatMap,.125,48,()=>{},()=>{},false,[64,48],null,{start:120.74*active().speed,fps:24});
      return {count,frames};
    }finally{
      request=send;ImageDecoder.prototype.decode=decode;
      image.remove();URL.revokeObjectURL(url);visual=0;
    }
  },fixture);
  console.log('2.5 late GIF clip',result);
  assert.deepEqual(result.frames,[2,3,3]);
  assert.ok(result.count<=8,'Decode at most two GIF loops for this late clip');
}
