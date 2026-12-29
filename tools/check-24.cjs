// Synthetic player actions against real audio buffers in a disposable browser profile.
const assert=require('node:assert/strict');
module.exports=async function check24(browser,url,phase){
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    if(phase==='resume'){
      await page.addInitScript(()=>{
        window.DriftHost={send:raw=>{
          const {op,id,data}=JSON.parse(raw);
          let value=null;
          if(op==='saveQueue'){sessionStorage.order=data;value=true}
          if(op==='readQueue')value=JSON.parse(sessionStorage.order||'[]').map(k=>k>=0?{key:0,name:'Resume me',url:'demo.mp3',format:'MP3'}:null);
          queueMicrotask(()=>deliver({id,value}));
        }};
      });
    }
    await page.goto(url);
    if(phase==='resume'){
      await page.waitForFunction(()=>!restoringList&&deck.buf);
      await page.evaluate(async()=>{
        queue.push({key:1,name:'Resume me',url:'demo.mp3',format:'MP3'});
        await loadTrack(1);setParams({...neutral,speed:.95,pitch:-1,chorus:25});
        deck.seek(2.5);transport();
      });
      await page.reload();
      await page.waitForFunction(()=>!restoringList&&deck.buf);
      assert.ok(await page.evaluate(()=>index===1&&!deck.playing&&deck.time===2.5&&params.chorus===25&&queue[index].key===0));
      await page.evaluate(async()=>{
        await applyEdit({start:1,end:2,cuts:[],fadeIn:0,fadeOut:0});
        layers25();
        await $('dup25').onclick();
        await $('apply25').onclick();
        if(!get('listening',null)?.mix)throw Error('No applied mix saved');
      });
      await page.reload();
      await page.waitForFunction(()=>!restoringList&&deck.buf);
      assert.ok(await page.evaluate(()=>index===1&&!deck.playing&&Math.abs(deck.length-2)<.001&&arrangements.get(queue[index])?.clips.length===2));
      await page.evaluate(()=>layers25());
      await page.click('#dup25');
      await page.click('#dismiss');
      await page.reload();
      await page.waitForFunction(()=>!restoringList&&deck.buf);
      await page.evaluate(()=>layers25());
      await page.waitForFunction(()=>!arrangementBusy);
      assert.equal(await page.locator('.region').count(),3);
      assert.equal(await page.evaluate(()=>deck.length),2);
      await page.evaluate(()=>window.driftTransport('previous'));
      await page.waitForFunction(()=>!loading);
      assert.equal(await page.evaluate(()=>index),1,'Media buttons must not swap out the active editor source');
      await page.click('#dismiss');
      await page.evaluate(()=>{
        const saved=get('listening',null);
        saved.mix.names[0]='Unavailable fixture';
        put('listening',saved);restoringList=true;
      });
      await page.reload();
      await page.waitForFunction(()=>!restoringList&&deck.buf);
      assert.ok(await page.evaluate(()=>!arrangements.has(queue[index])&&!get('listening',null).mix&&deck.length>40));
      await page.evaluate(()=>{put('reopen',false);forgetListening()});
      await page.reload();
      await page.waitForFunction(()=>!restoringList&&deck.buf);
      assert.ok(await page.evaluate(()=>index===0&&queue.length===1&&!get('listening',null)));
      assert.deepEqual(errors,[]);console.log('Queue bookmark remapping, paused resume, effects, mix recovery, missing sources and opt-out passed');return;
    }
    await page.waitForFunction(()=>!loading&&deck.buf&&art.length===7&&!$('splash'));
    const result=await page.evaluate(async phase=>{
      function check(value,name){if(!value)throw Error(name)}
      const sleep=ms=>new Promise(r=>setTimeout(r,ms));
      const tone=(seconds,freq=440)=>{
        const b=deck.ctx.createBuffer(2,Math.round(44100*seconds),44100);
        for(let c=0;c<2;c++){
          const x=b.getChannelData(c);
          for(let i=4410;i<x.length-4410;i++)x[i]=.18*Math.sin(i*2*Math.PI*freq/44100);
        }
        return b;
      };
      if(phase==='player'){
        check($('prevTrack')&&$('nextTrack'),'Missing track navigation');
        queue.push({name:'One',url:'demo.mp3',format:'MP3'},{name:'Two',url:'demo.mp3',format:'MP3'});
        await loadTrack(1,false);
        const one=queue[index];
        reorderTrack(1,2);check(queue[index]===one&&index===2,'Reordering changes active track');
        setRepeat('all');check(nextIndex(1)===0,'Repeat all must wrap');
        setRepeat('one');check(deck.loop,'Repeat one');setRepeat('off');
        check(!deck.loop&&nextIndex(1)===-1,'End of queue');
        showQueue();$('shuffleTracks').click();check(nextIndex(1)!==index,'Shuffle repeated current item');
        $('shuffleTracks').click();dialog.close();
        setLoopPoints(.2,.5);deck.seek(.6);deck.play();advance();
        check(deck.time<.5,'A–B loop');deck.pause();clearLoopPoints();
        setSleep(.001);deck.play();await sleep(250);check(!deck.playing,'Sleep timer');
        await loadTrack(1,false);setParams(neutral);volume(0);
        await deck.load(tone(.45));deck.play();
        await scheduleNext(queue[2],tone(.7),.1);
        await sleep(500);advance();check(index===2&&deck.playing&&deck.time>.05,'Crossfade transition');
        deck.pause();await loadTrack(1,false);await deck.load(tone(.4));deck.play();
        await scheduleNext(queue[2],tone(.7),0);
        await sleep(500);advance();check(index===2&&deck.playing&&deck.time>.03,'Gapless transition');
        deck.pause();
        const tag=Uint8Array.from([73,68,51,3,0,0,0,0,0,14,84,73,84,50,0,0,0,4,0,0,0,65,66,67]);
        check(readTags(tag).title==='ABC','Track title');
        check(get('listening',null)?.order?.length===3,'Queue snapshot');
        return 'Reorder, shuffle, repeat, sleep, A–B, crossfade, gapless, tags and history';
      }
      if(phase==='audio'){
        check(typeof bpmOf==='function','Missing tempo detection');
        check(bpmOf([0,30,60,90,120,150])===120,'120 BPM');
        const b=tone(1),edges=audibleRange(b);
        check(Math.abs(edges[0]-.1)<.01&&Math.abs(edges[1]-.9)<.01,'Silence edges');
        const edit={start:.1,end:.9,cuts:[],fadeIn:0,fadeOut:0,reverse:true,normalize:true};
        const out=editedBuffer(b,edit).getChannelData(0);
        check(out.length===35280&&Math.abs(out[0])>.01&&Math.max(...out)>.94,'Reverse and normalization');
        editAudio();$('zoomIn').click();check(+$('clipZoom').value>1,'Zoom');
        $('clipEnd').value='.5';$('clipEnd').dispatchEvent(new Event('input'));
        $('cutRange').click();check($('cuts').childElementCount===1,'Cut');
        $('clipUndo').click();check(!$('cuts').childElementCount,'Undo cut');
        $('clipRedo').click();check($('cuts').childElementCount===1,'Redo cut');
        $('listenClip').click();await sleep(90);check($('listenClip').getAttribute('aria-pressed')==='true','Preview');
        dialog.close();await sleep(100);
        const base=await renderMix(b,neutral,()=>{});
        for(const k of ['compressor','limiter','distortion','chorus']){
          const mix=await renderMix(b,{...neutral,[k]:85},()=>{});
          check(mix.getChannelData(0).some((v,i)=>Math.abs(v-base.getChannelData(0)[i])>.001),'No DSP '+k);
        }
        return 'Tempo, silence, reverse, normalize, zoom, undo/redo, preview and additional DSP';
      }
      if(phase==='visual'){
        showVisuals();check($('customizeScene'),'Visual designer missing');
        $('customizeScene').click();
        const draw=()=>{
          const c=document.createElement('canvas');c.width=300;c.height=300;
          scenery(c.getContext('2d'),300,300,.5,beatMap.sample(.5),visual,$('back').lastElementChild,motionOptions(),true);
          return c.toDataURL();
        };
        const base=draw();
        $('overlayText').value='Test <img>'; $('overlayText').dispatchEvent(new Event('input'));
        check(draw()!==base,'Overlay missing from export');
        $('lookName').value='Test';$('storeLook').click();check(get('looks',[]).length===1,'Visual presets');
        format='mp4';exportDialog();
        $('template').value='square';$('template').onchange();
        check(exportSize().join('x')==='720x720','Square export');
        $('template').value='custom';$('template').onchange();$('frameW').value=864;$('frameH').value=480;
        check(exportSize().join('x')==='864x480','Custom export');
        $('frameW').value=99999;
        let invalid=false;try{exportSize()}catch{invalid=true}check(invalid,'Unsafe frame size');
        return 'Visual designer, overlay, presets, square and custom sizes';
      }
    },phase);
    assert.deepEqual(errors,[]);console.log(result);
  }finally{await page.close()}
};
