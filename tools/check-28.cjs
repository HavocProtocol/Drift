const assert=require('node:assert/strict');
module.exports=async(browser,url)=>{
  const page=await browser.newPage({viewport:{width:1270,height:840}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try{
    await page.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    // Exercise the complete editor, including the advanced controls.
    await page.addInitScript(()=>localStorage.setItem('drift.fullControls','true'));
    await page.goto(url);
    await page.waitForFunction(()=>deck.buf&&!restoringList);
    assert.equal(await page.evaluate(()=>typeof audio28),'object','Missing 2.8 audio rack');
    await page.evaluate(async()=>{
      const ok=(v,msg)=>{if(!v)throw Error(msg)};
      const buf=new AudioBuffer({length:SR,numberOfChannels:2,sampleRate:SR});
      const l=buf.getChannelData(0),r=buf.getChannelData(1);
      for(let i=0;i<SR;i++){l[i]=.5*Math.sin(2*Math.PI*1000*i/SR);r[i]=l[i]*.3}
      const a=clip25(0,buf,0),m=mixer26();
      const bounce=()=>bounce25([a],[buf],m);
      const plain=await bounce();
      ok(Math.abs(plain.getChannelData(0)[55]-l[55])<.0001,'Default chain changed');
      a.reverse28=true;
      const rev=await bounce();
      ok(Math.abs(rev.getChannelData(0)[55]-l[SR-56])<.0001&&buf.getChannelData(0)[0]===0,'Reverse mutated the source');
      a.reverse28=false;a.stutter28=4;m.bpm=120;
      const rep=await bounce();
      ok(Math.abs(rep.getChannelData(0)[5700]-l[5700-5513])<.0001,'Beat stutter');
      a.stutter28=0;
      a.isolate28=1;const center=await bounce();a.isolate28=2;const sides=await bounce();
      for(let ch=0;ch<2;ch++)for(let i=1;i<SR;i+=97)ok(Math.abs(center.getChannelData(ch)[i]+sides.getChannelData(ch)[i]-buf.getChannelData(ch)[i])<.00001,'Mid/side failed reconstruction');
      a.isolate28=0;
      const fx=m.lanes[0].chain;
      fx.eq=true;fx.bands[2].db=-12;
      ok(level25(await bounce()).rms<level25(plain).rms*.39,'EQ not applied');
      fx.eq=false;fx.comp=true;fx.threshold=-32;fx.ratio=10;
      ok(level25(await bounce()).rms<level25(plain).rms*.6,'Compressor not applied');
      fx.comp=false;fx.limit=true;fx.ceiling=-9;
      ok(level25(await bounce()).peak<.356,'Limiter exceeded ceiling');
      fx.limit=false;
      const second={...a,lane:1,start:.2};
      const one=await bounce25([a,second],[buf],m,0),two=await bounce25([a,second],[buf],m,1);
      const mixed=await bounce25([a,second],[buf],m);
      ok(one.length===two.length&&one.length===mixed.length&&two.getChannelData(0)[102]===0,'Stem alignment');
      for(let i=1;i<mixed.length;i+=73)ok(Math.abs(one.getChannelData(0)[i]+two.getChannelData(0)[i]-mixed.getChannelData(0)[i])<.00001,'Stem summing mismatch');
      const bad=mixer26({lanes:[{chain:{order:['eq','eq','other'],threshold:999,bands:[{hz:-100}]}}]});
      ok(new Set(bad.lanes[0].chain.order).size===3&&bad.lanes[0].chain.bands[0].hz>=25&&bad.lanes[0].chain.threshold<=0,'Imported rack limits');
      ok(ease26(.25,'sine')<.2&&ease26(.5,'step')===0,'Easing');
      const roomy={available:2400,space:6400,scale:1,fps:60};
      const enough={large:false,mb:15};
      ok(media27.recommend(roomy,enough,false).includes('1080p'),'Roomy recommendation');
      ok(media27.recommend(roomy,enough,true).includes('720p'),'Small device recommendation');
      const tips=media27.recommend({available:460,space:800,scale:.7,fps:17},{large:true,mb:140},false);
      for(const text of ['storage','dropping frames','shorter section','720p'])ok(tips.includes(text),'Missing advice '+text);
      const source=media27.section({key:4,name:'Long'},1250,60000,true);
      const next=stream28.next(source,60);
      ok(next.fromMs===61250&&next.spanMs===60000&&next.key===4&&!stream28.next(source,59.75),'Source window');
      const [restored]=media27.restore([{key:5,name:'Long'}],media27.ranges([next]));
      ok(restored.continue28&&restored.fromMs===61250&&!stream28.next({...next,fromMs:86400000},60),'Window restore');
    });
    console.log('2.8 audio chain, separation, timeline, stems and bounded streaming passed');
    await page.evaluate(()=>layers25());
    await page.click('#bus28 summary');
    await page.locator('#response28').click({position:{x:90,y:40}});
    assert(await page.isChecked('#eqOn28'));
    await page.click('#edit28 summary');
    await page.selectOption('#pan28','round');
    assert.equal(await page.inputValue('#c_pan'),'-100');
    await page.evaluate(()=>dialog.close());
    await page.waitForFunction(()=>!document.getElementById('layers25'));
    await page.evaluate(()=>designScene());
    assert.equal(await page.locator('#fur28').count(),1,'Missing cat palette');
    await page.evaluate(()=>{const e=$('fur28');e.value='#613c91';e.dispatchEvent(new Event('input'));dialog.close()});
    assert.equal(await page.evaluate(()=>look.fur28),'#613c91');
    await page.evaluate(()=>videoCreator25());
    await page.click('#studio28 summary');
    await page.selectOption('#spectrum25','helix');
    await page.fill('#saveName28','Soft motion');
    await page.click('#save28');
    await page.selectOption('#spectrum25','ribbon');
    await page.selectOption('#load28','0');
    assert.equal(await page.inputValue('#spectrum25'),'helix');
    await page.selectOption('#layout28','vertical');
    assert.equal(await page.inputValue('#aspect'),'portrait');
    await page.click('#cover28 summary');
    await page.fill('#title28','Dusk');
    assert(await page.evaluate(()=>$('artboard28').height>$('artboard28').width));
    for(const width of [1280,360]){
      await page.setViewportSize({width,height:830});
      assert(await page.evaluate(()=>inner.scrollWidth<=inner.clientWidth+3),'Creator overflow at '+width);
      await page.screenshot({path:require('node:path').join(__dirname,'../bin/creator28-'+width+'.png')});
    }
    await page.evaluate(()=>{
      for(const animation of ['type','slide','pulse','float']){
        v25.lyrics=[{start:0,end:3,animation,text:'Test line'}];
        const canvas=$('creatorCanvas');
        for(const style of ['helix','ribbon','halo']){
          v25.style=style;
          scenery(canvas.getContext('2d'),canvas.width,canvas.height,.7,beatMap.sample(.7),visual,$('back').lastElementChild,motionOptions(),true);
        }
      }
      dialog.close();
    });
    await page.evaluate(async()=>{
      deck.pause();
      const first=media27.section({key:28,name:'Window test',format:'WAV'},0,15000,true);
      index=queue.push(first)-1;
      const block=n=>new AudioBuffer({numberOfChannels:2,sampleRate:SR,length:n*SR});
      const full=block(15);
      decodeTrack=async t=>{
        if(t.fromMs!==15000)throw Error('Wrong window requested');
        return block(1);
      };
      deck.set({...neutral});await deck.load(full);beatMap=analyze(full);
      setRepeat('off');deck.seek(14.5);deck.play();automaticAdvance();
    });
    await page.waitForFunction(()=>queue[index]?.fromMs===15000,null,{timeout:6500});
    assert(await page.evaluate(()=>{deck.pause();return deck.length===1&&queue[index].key===28&&!prepared&&!priming}));
    console.log('Scheduled primary playback advanced across two windows');
    assert.deepEqual(errors,[]);
    console.log('Layer UI, custom cat, motion, lyric modes, template recall and thumbnail layouts passed');
  }finally{await page.close()}
};
