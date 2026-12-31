'use strict';
// Called by the shared loopback UI harness. Use the bundled demo and font only.
const assert=require('node:assert/strict');
const path=require('node:path');
function loadEncoder(){
  const vm=require('node:vm'),fs=require('node:fs');
  const source=fs.readFileSync(path.join(__dirname,'../ui/motion.js'),'utf8');
  return vm.runInNewContext(source+'\nencoderLimit29',{Path2D:class{}});
}
function checkEncoder(encoderLimit29){
  for(const fps of [24,30,60]){
    const limit=encoderLimit29(3,fps),efficient=encoderLimit29(1,fps);
    assert.equal(limit(180),3,'Single slow frame');
    for(let i=0;i<fps;i++)assert.equal(limit(5),3);
    assert.equal(limit(180),3);
    assert.equal(limit(180),3);
    assert.equal(limit(180),2,'Sustained pressure');
    for(let i=0;i<12;i++)limit(180);
    for(let i=1;i<2*fps;i++)assert.equal(limit(0),1,'Minimum and cooldown');
    assert.equal(limit(0),2,'Recover gradually');
    for(let i=0;i<6*fps;i++){limit(1);assert.equal(efficient(0),1)}
    assert.equal(limit(0),3,'Profile cap');
  }
}
module.exports=async(browser,url)=>{
  const page=await browser.newPage({viewport:{width:360,height:800},hasTouch:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(10000);
  try{
    await page.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    // Exercise the complete editor, including the advanced controls.
    await page.addInitScript(()=>localStorage.setItem('drift.fullControls','true'));
    await page.goto(url);
    await page.waitForFunction(()=>deck.buf&&!restoringList&&!$('splash'));
    checkEncoder(loadEncoder());
    await page.evaluate(()=>videoCreator25());
    await page.tap('#spectrumLayer29');await page.selectOption('#style29','skyline');
    await page.selectOption('#blend29','screen');
    await page.fill('#gain29','170');await page.press('#gain29','Tab');
    await page.tap('#catLayer29');await page.selectOption('#dance29','wave');
    assert.deepEqual(await page.evaluate(()=>v25.layers.map(l=>[l.kind,l.gain||l.dance])),[['spectrum',170],['cat','wave']]);
    const drag=async(selector,delta)=>{
      await page.locator(selector).scrollIntoViewIfNeeded();
      const r=await page.locator(selector).boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
      await page.mouse.move(x,y);await page.mouse.down();
      await page.mouse.move(x+delta[0],y+delta[1],{steps:6});await page.mouse.up();
    };
    const distance=await page.evaluate(()=>{
      const lanes=document.querySelectorAll('#film26 [data-layer]');
      return lanes[0].offsetTop-lanes[1].offsetTop;
    });
    await drag('#film26 [data-layer="1"] button',[0,distance]);
    assert.equal(await page.evaluate(()=>v25.layers[0].kind),'cat');
    await page.click('#undoMovie26');await page.click('#redoMovie26');
    assert.equal(await page.evaluate(()=>v25.layers[0].kind),'cat');
    await page.click('#editMotion29');
    await page.evaluate(()=>{
      $('movieHead').value=+$('movieHead').max*.3;
      $('movieHead').dispatchEvent(new Event('input'));
    });
    await page.fill('#keyValue26','72');await page.click('#place26');
    await page.uncheck('#grid26');
    await drag('#film26 .point29',[45,0]);
    const shifted=await page.evaluate(()=>v25.layers[0].keys.x[0].t);
    assert(shifted>.35&&shifted<.7,'Keyframe drag');
    await page.press('#film26 .point29','ArrowRight');
    assert(await page.evaluate(t=>v25.layers[0].keys.x[0].t>t,shifted),'Keyframe nudge');
    await page.click('#type25');
    const chooser=page.waitForEvent('filechooser');
    await page.click('#font25');await (await chooser).setFiles(path.join(__dirname,'../ui/inter.woff2'));
    await page.waitForFunction(()=>v25.layers.at(-1).font==='DriftCustom');
    await page.selectOption('#textWeight29','400');await page.selectOption('#textSlant29','yes');
    await page.evaluate(async()=>{
      const check=(value,msg)=>{if(!value)throw Error(msg||'Invalid design')};
      for(const data of [new Blob(['abcdefghijklmno']),new Blob([new Uint8Array(2097153)])]){
        let failed=false;
        try{await video29.font(data)}catch{failed=true}
        check(failed,'Invalid font accepted');
      }
      const text=v25.layers.at(-1);
      check(text.weight===400&&text.italic&&projects26.exportFont?.size,'Custom face missing');
      const old={layers:[],lyrics:[],cuts:[]};
      video29.validate(old,check);check(old.transition==='fade'&&old.weight===800,'Legacy defaults');
      const change=(id,x)=>{$(id).value=x;$(id).dispatchEvent(new Event('change'))};
      change('transition29','wipe');change('scene25',0);$('sceneAdd').click();
      change('scene25',1);$('sceneAdd').click();
      await Promise.all([...sceneImages.values()].map(image=>image.decode()));
      $('subtitles25').value='[00:00.00] Test line';$('useText25').click();
      change('action26','echo');
      video29.validate(v25,check);
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;
      const c=canvas.getContext('2d'),b=beatMap.sample(.4);
      const distinct=(list,draw,name)=>{
        const images=new Set();
        for(const key of list){
          c.clearRect(0,0,320,180);draw(key);images.add(canvas.toDataURL());
        }
        check(images.size===list.length,'Indistinguishable '+name+' '+images.size+'/'+list.length);
      };
      distinct(Object.keys(video29.transitions),key=>{
        v25.transition=key;overlayScene25(c,320,180,v25.period+.44);
      },'scene transitions');
      distinct(Object.keys(video29.dances),key=>dance(c,320,180,.55,b,true,{...look,dance29:key}),'cat poses');
      distinct(['echo','underline','focus','plate','bounce','fade'],key=>{
        v25.lyrics[0].animation=key;drawLayers25(c,320,180,.125,b);
      },'lyrics');
      const layer=v25.layers.find(l=>l.kind==='spectrum');
      layer.opacity=0;layer.style='helix';v25.layers[0].hide=text.hide=true;
      const cue=v25.lyrics.pop();drawLayers25(c,320,180,.6,b);
      c.clearRect(0,0,320,180);drawLayers25(c,320,180,.6,b);
      check(!c.getImageData(0,0,320,180).data.some(Boolean),'Layer opacity ignored');
      layer.opacity=80;v25.layers[0].hide=text.hide=false;v25.lyrics.push(cue);
      change('transition29','iris');$('cutScene26').click();change('cutTransition29','slide');
      check(v25.cuts[0].transition==='slide','Independent clip entrance');
      const send=sendMedia,prior=format,frames=[];
      try{
        sendMedia=async(op,bytes,codec)=>{check(op==='frame'&&codec==='mjpeg'&&bytes[0]===255,'Missing frame');frames.push(bytes.length)};
        format='webm';
        await renderVideo(beatMap,.1,180,()=>{},()=>{},false,[320,180],null,{fps:30});
        check(frames.length===3,'Offline frame count');
      }finally{sendMedia=send;format=prior}
      $('composer').querySelectorAll('details').forEach(d=>d.open=true);
    });
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:800});
      assert(await page.evaluate(()=>inner.scrollWidth<=inner.clientWidth+2&&$('composer').scrollWidth<=$('composer').clientWidth+2),'Creator overflow at '+width);
    }
    assert.deepEqual(errors,[]);
    console.log('Video layers, drag, keyboard, transitions, typography, animation and three offline frames passed');
  }finally{await page.close()}
};
if(require.main===module){checkEncoder(loadEncoder());console.log('Adaptive encoder limits passed at 24, 30 and 60 fps')}
