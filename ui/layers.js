'use strict';
// Each clip reads a source interval at a tape rate that can change linearly.
// The offline bounce is the single source for playback, beat detection and export.
const layerFX={orbit:'8D rotation',tremolo:'Tremolo',vibrato:'Vibrato',flanger:'Flanger',phaser:'Phaser',
  vinyl:'Vinyl flutter',tape:'Tape saturation',crush:'Bitcrusher',phone:'Telephone',reverb:'Reverb'};
const field25=(id,label,value,min,max,step=.01)=>'<label class="field">'+label+'<input type="number" id="'+id+'" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const select25=(id,label,items,val)=>'<label class="field">'+label+'<select id="'+id+'">'+Object.entries(items).map(([key,text])=>'<option value="'+h(key)+'" '+(key===String(val)?'selected':'')+'>'+h(text)+'</option>').join('')+'</select></label>';
const buttons25=items=>'<div class="tools">'+Object.entries(items).map(([key,label])=>'<button class="secondary" id="'+key+'">'+h(label)+'</button>').join('')+'</div>';
const num25=n=>Math.round(n*1000)/1000;
function level25(buf){
  if(buf.disk)return buf.level;
  let sum=0,peak=0;
  for(let ch=0;ch<buf.numberOfChannels;ch++){
    const x=buf.getChannelData(ch);
    for(let i=0;i<x.length;i++){sum+=x[i]*x[i];peak=Math.max(peak,Math.abs(x[i]))}
  }
  return {rms:Math.sqrt(sum/(buf.numberOfChannels*buf.length)),peak};
}
function clip25(source,buf,lane,start=0){
  return {source,lane,start,from:0,to:buf.duration,rate:1,endRate:1,level:100,endLevel:100,pan:0,endPan:0,
    fadeIn:0,fadeOut:0,hz:1200,q:1,db:0,orbit:0,hz8:.14,verbEnd:0,muted:false,solo:false,speed:1,pitch:0,cutoff:20000};
}
const span25=a=>(a.to-a.from)/travel26(a);
const end25=a=>a.start+span25(a);
function renderClip25(ctx,a,buf,destination,active,buffers,bpm){
  const at=a.start,d=span25(a),end=at+d;
  const src=new AudioBufferSourceNode(ctx,{buffer:buf});
  const sweep=(param,x,y)=>{param.setValueAtTime(x,at);param.linearRampToValueAtTime(y,end)};
  function mod(target,freq,amount){
    const osc=new OscillatorNode(ctx,{frequency:freq});
    osc.connect(gain(ctx,amount)).connect(target);osc.start(at);osc.stop(end);
  }
  let node=dynamics26(ctx,a,src,buf,active,buffers);
  function filter(type,frequency,Q,db=0){
    const f=new BiquadFilterNode(ctx,{type,frequency,Q,gain:db});node=node.connect(f);return f;
  }
  function shape(fn){
    const curve=Float32Array.from({length:4097},(_,i)=>fn(i/2048-1));
    node=node.connect(new WaveShaperNode(ctx,{curve}));
  }
  sweep(src.playbackRate,a.rate,a.endRate);
  if(a.trem29>0){
    const depth=clamp(a.trem29,0,100)/200,bus=gain(ctx,1-depth);
    mod(bus.gain,clamp(a.pulse29||2,1,8)*(bpm>=30?bpm:120)/60,depth);
    node=node.connect(bus);
  }
  if(a.bits29>=4&&a.bits29<16){
    const bins=2**(Math.round(a.bits29)-1);
    const curve=Float32Array.from({length:65537},(_,i)=>Math.round((i/32768-1)*bins)/bins);
    node=node.connect(new WaveShaperNode(ctx,{curve}));
  }
  if(a.vinyl){mod(src.detune,.57,a.vinyl*.17);mod(src.detune,6.3,a.vinyl*.053);filter('lowpass',19000-a.vinyl*112,.6)}
  if(a.vibrato)mod(src.detune,5.7,a.vibrato*1.1);
  if(a.db||a.keys?.db)automate26(filter('peaking',a.hz,a.q).gain,a,'db');
  if(a.bass||a.keys?.bass)automate26(filter('lowshelf',190,1).gain,a,'bass');
  if(a.cutoff&&a.cutoff<20000||a.keys?.cutoff)automate26(filter('lowpass',20000,.7).frequency,a,'cutoff');
  if(a.balance){
    const split=node.connect(new ChannelSplitterNode(ctx,{numberOfOutputs:2})),out=new ChannelMergerNode(ctx,{numberOfInputs:2});
    for(let ch=0;ch<2;ch++)split.connect(gain(ctx,clamp(1+(ch?1:-1)*a.balance/100,0,1)),ch).connect(out,0,ch);
    node=out;
  }
  if(a.repeat){
    const dt=30/(bpm>=30?bpm:120);
    const gate=gain(ctx);gate.gain.setValueAtTime(1,at);node.connect(gate);
    for(let i=0;i<Math.min(2048,Math.floor(d/(dt*2)));i++){
      const x=at+(i*2+1)*dt;
      gate.gain.setValueAtTime(1,x-.004);gate.gain.linearRampToValueAtTime(1-a.repeat/100,x);
      gate.gain.setValueAtTime(1-a.repeat/100,x+dt-.004);gate.gain.linearRampToValueAtTime(1,x+dt);
    }
    const wet=gain(ctx),mix=gain(ctx);
    wet.gain.setValueAtTime(0,at);
    for(let i=0;i<Math.min(2048,Math.floor(d/(dt*2)));i++){
      const x=at+(i*2+1)*dt;
      wet.gain.setValueAtTime(0,x-.004);wet.gain.linearRampToValueAtTime(a.repeat/100,x);
      wet.gain.setValueAtTime(a.repeat/100,x+dt-.004);wet.gain.linearRampToValueAtTime(0,x+dt);
    }
    node.connect(new DelayNode(ctx,{maxDelayTime:2,delayTime:dt})).connect(wet).connect(mix);
    gate.connect(mix);node=mix;
  }
  if(a.stop){
    const tail=Math.min(d,a.stop*.02);
    src.playbackRate.cancelScheduledValues(end-tail);src.playbackRate.setValueAtTime(a.rate+(a.endRate-a.rate)*(1-tail/d),end-tail);
    src.playbackRate.linearRampToValueAtTime(.01,end);
  }
  if(a.phone){filter('highpass',100+a.phone*4,.5);filter('lowpass',14000-a.phone*109,.5)}
  if(a.tape){const drive=1+a.tape*.06;shape(x=>Math.tanh(x*drive)/Math.tanh(drive))}
  if(a.crush){const n=2**(13-Math.round(a.crush*.11));shape(x=>Math.round(x*n)/n)}
  if(a.flanger){
    const mix=gain(ctx,1/(1+a.flanger/120)),delay=new DelayNode(ctx,{maxDelayTime:.03,delayTime:.005});
    mod(delay.delayTime,.35,.004);
    node.connect(delay).connect(gain(ctx,a.flanger/120)).connect(mix);node=node.connect(mix);
  }
  if(a.phaser){
    const blend=gain(ctx,1/(1+a.phaser/100));node.connect(blend);
    for(const hz of [360,700,1400,2100])mod(filter('allpass',hz,.7).frequency,.31,hz*.72);
    node.connect(gain(ctx,a.phaser/100)).connect(blend);node=blend;
  }
  if(a.tremolo){
    const vol=gain(ctx,1-a.tremolo/200);
    mod(vol.gain,4.2,a.tremolo/200);node=node.connect(vol);
  }
  const pan=new StereoPannerNode(ctx);
  automate26(pan.pan,a,'pan',.01);
  if(a.orbit)mod(pan.pan,a.hz8,a.orbit/100);
  const level=gain(ctx),fade=gain(ctx);
  automate26(level.gain,a,'level',.01);
  fade.gain.setValueAtTime(a.fadeIn?0:1,at);
  if(a.fadeIn)fade.gain.linearRampToValueAtTime(1,at+a.fadeIn);
  if(a.fadeOut){fade.gain.setValueAtTime(1,end-a.fadeOut);fade.gain.linearRampToValueAtTime(0,end)}
  node.connect(pan).connect(level).connect(fade).connect(destination);
  if(a.echo||a.keys?.echo){
    const delay=new DelayNode(ctx,{delayTime:.32}),send=gain(ctx);
    automate26(send.gain,a,'echo',.007);
    fade.connect(send).connect(delay);delay.connect(gain(ctx,.34)).connect(delay);delay.connect(destination);
  }
  if(a.reverb||a.verbEnd||a.keys?.reverb){
    const send=gain(ctx);automate26(send.gain,a,'reverb',.01);
    fade.connect(send).connect(new ConvolverNode(ctx,{buffer:impulse(ctx)})).connect(destination);
  }
  if(a.reverseVerb){
    const ir=impulse(ctx);
    const reversed=new AudioBuffer({numberOfChannels:ir.numberOfChannels,length:ir.length,sampleRate:SR});
    for(let ch=0;ch<ir.numberOfChannels;ch++)reversed.copyToChannel(ir.getChannelData(ch).slice().reverse(),ch);
    fade.connect(gain(ctx,a.reverseVerb/100)).connect(new ConvolverNode(ctx,{buffer:reversed})).connect(destination);
  }
  src.start(at,(a.from*SR-media27.offset(buf))/SR);src.stop(end);
}
function available25(clips){
  const solo=clips.some(a=>a.solo&&!a.muted);
  return clips.filter(a=>!a.muted&&(!solo||a.solo));
}
async function bounce25(clips,buffers,mixer=mixer26(),stem=null){
  let active=available25(clips);
  if(buffers.some(b=>b?.disk))[active,buffers]=await media27.windows(active,buffers);
  if(!active.length)throw Error('Unmute a clip first.');
  const length=Math.max(...active.map(a=>end25(a)+(a.reverb||a.verbEnd||a.keys?.reverb||a.reverseVerb||a.echo||a.keys?.echo?3:0)));
  const maxSeconds=compactMemory?300:limit;
  if(!Number.isFinite(length)||length<.05||length>maxSeconds)throw Error('Keep this arrangement within '+maxSeconds/60+' minutes.');
  const samples=Math.ceil(length*SR),groups=new Map();
  for(const a of active){
    if(stem!==null&&a.lane!==stem)continue;
    const fx=mixer.lanes[a.lane].chain;
    const group=fx&&fx.order.some(k=>fx[k])?a.lane:-1;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(a);
  }
  let out=null;
  for(const [id,items] of groups){
    const ctx=new OfflineAudioContext(2,samples,SR);
    const master=id<0?gain(ctx,mixer.master/100):gain(ctx,1);
    master.connect(ctx.destination);
    const buses=mixer.lanes.map(l=>{const bus=gain(ctx,l.volume/100);bus.connect(master);return bus});
    let stretched=0;
    for(const a of items){
      if(!buffers[a.source]||a.from<0||a.to>buffers[a.source].duration+media27.offset(buffers[a.source])/SR+.001||a.to-a.from<.04||a.start<0||
         a.fadeIn+a.fadeOut>span25(a)+.0001)throw Error('Check the source range and fade lengths.');
      const raw=audio28.clip(a,buffers[a.source],mixer.bpm);
      if(a.isolate28===3||a.isolate28===4)await audio29.separate(raw.buf,a.isolate28===4);
      const prepared=await stretch26(raw.clip,raw.buf);
      if((prepared.clip!==a||prepared.buf!==buffers[a.source])&&(stretched+=span25(a))>(compactMemory?360:1200))throw Error('Use fewer processed clips.');
      renderClip25(ctx,prepared.clip,prepared.buf,buses[a.lane],active,buffers,mixer.bpm);
    }
    const buf=await ctx.startRendering();
    if(id>=0)audio28.process(buf,mixer.lanes[id].chain);
    const scale=id<0?1:mixer.master/100;
    if(!out&&scale===1){out=buf;continue}
    for(let ch=0;ch<2;ch++){
      const data=buf.getChannelData(ch),dst=out?.getChannelData(ch);
      if(dst)for(let i=0;i<data.length;i++)dst[i]+=data[i]*scale;
      else for(let i=0;i<data.length;i++)data[i]*=scale;
    }
    out??=buf;
  }
  if(!out)throw Error('Choose an audible layer.');
  return out;
}
function split25(a,pos){
  const d=span25(a),t=pos-a.start,f=t/d;
  if(t<.06||d-t<.06)throw Error('Place the playhead inside the selected clip.');
  const mid=a.from+d*travel26(a,f);
  const right={...a,from:mid,start:pos,fadeIn:0,fadeOut:Math.min(a.fadeOut,d-t)};
  splitKeys26(a,right,f);
  a.to=mid;a.fadeOut=0;a.fadeIn=Math.min(a.fadeIn,t);
  for(const [k,to] of [['rate','endRate'],['level','endLevel'],['pan','endPan'],['reverb','verbEnd']])
    right[k]=a[to]=(a[k]||0)*(1-f)+a[to]*f;
  return right;
}
const arrangements=new WeakMap();
let arrangementBusy=false;
async function recoverMix25(saved,items){
  if(!Array.isArray(saved.ids)||!saved.ids.length||saved.ids.length>8||
    !Array.isArray(saved.clips)||!saved.clips.length||saved.clips.length>32||
    !Array.isArray(saved.markers)||saved.markers.length>32)throw Error('Invalid arrangement.');
  const refs=saved.ids.map((id,i)=>items[id]?.name===saved.names[i]?items[id]:null);
  if(refs[0]!==queue[index]||refs.some(t=>!t))throw Error('Missing source.');
  if(saved.edit)await applyEdit(saved.edit);
  const original=deck.buf,source=editSource,buffers=[original];
  const pool=media27.pool();
  arrangementBusy=true;busy(true);
  try{
    let seconds=original.duration;
    for(const track of refs.slice(1)){
      const buf=await pool.load(track);
      seconds+=buf.duration;
      if(seconds>(compactMemory?480:limit*2))throw Error('Too much source audio.');
      buffers.push(buf);
    }
    if(saved.clips.some(a=>!buffers[a.source]||a.to>buffers[a.source].duration+.001||
      !Number.isInteger(a.lane)||a.lane<0||a.lane>7))throw Error('A source has changed.');
    const result=await bounce25(saved.clips,buffers,mixer26(saved.mixer));
    buffers.length=0;
    await deck.load(result);editSource=audioEdit=null;
    arrangements.set(refs[0],{refs,original,source,edit:saved.edit,mixer:mixer26(saved.mixer),clips:saved.clips,markers:saved.markers});
    beatMap=analyze(result);drawWave();transport();refreshPlay();
    $('editAudio').classList.add('edited');
  }finally{await pool.close();arrangementBusy=false;busy(false)}
}
function layers25(){
  if(loading||locked||!deck.buf||arrangementBusy)return;
  deck.pause();transport();
  const track=queue[index],previous=arrangements.get(track);
  const source=previous?.original||deck.buf;
  const buffers=[source],refs=[track],durationLimit=compactMemory?300:limit;
  const pool=media27.pool();
  let selected=0,pos=0,span=1,preview=null,busy=false;
  const clips=[clip25(0,source,0)],markers=[];
  const undo=[],redo=[];
  let current=null;
  const originalEdit=previous?previous.edit:audioEdit;
  const originalSource=previous?previous.source:editSource;
  popup('Multitrack', '<div id="layers25"><nav id="mixerJump29" aria-label="Mixer sections">'+
    '<button data-go="scroll26">Timeline</button><button data-go="panel25">Clip</button>'+
    '<button data-go="chain28">Effects</button><button data-go="mixer26">Master</button></nav>'+
    '<p>Drag to move a clip. Tap to edit its sound. Times are in seconds.</p>'+
    '<div class="zoomBar26"><button class="subbtn" id="wide26">Full screen</button><label>Zoom<input type="range" min="1" max="32" step=".1" value="1" id="zoom26"></label></div>'+
    '<div class="scroll26" id="scroll26"><div id="arrange"></div></div><div class="clipTools"><button id="undo25" class="subbtn" disabled>Undo</button><button id="redo25" class="subbtn" disabled>Redo</button><small id="clock25"></small><label><input type="checkbox" id="snap25"> Snap to beats</label></div>'+
    '<div id="meters26" aria-label="Layer input peak meters"></div>'+
    '<input type="range" min="0" step=".01" value="0" id="head25" aria-label="Playhead">'+
    '<div class="creatorGrid"><label class="field">Source<select id="source25"></select></label><button class="secondary" id="add25">Add at playhead</button><button class="secondary" id="import25">Import audio</button></div>'+
    buttons25({split25:'Split',dup25:'Duplicate',mute25:'Mute',solo25:'Solo',remove25:'Remove',cue25:'Add marker',cross25:'Crossfade',match25:'Match levels'})+
    '<label><input type="checkbox" id="multi26"> Select multiple</label>'+buttons25({copy26:'Copy',cut26:'Cut',paste26:'Paste'})+
    '<details><summary>Layers, tempo, loops &amp; mastering</summary><div id="mixer26"></div></details>'+
    '<div id="chain28"></div><div id="cues25" class="clipTools"></div><div id="panel25"></div>'+
    (native?'<button id="stems28" class="secondary full">Export layers as WAV stems · ZIP</button><p class="hint">Audible layers stay aligned. Includes layer effects and master gain, before Studio effects. Peaks above full scale are reduced per file.</p>':'')+
    '<p id="layerSpace27" class="hint"></p>'+
    '<p id="issue25" role="status"></p><p class="hint">Up to '+(compactMemory?4:8)+' layers · '+durationLimit/60+' min. Apply to hear the combined mix in Studio. Save a project to keep the original sources with your edits.</p>'+
    buttons25({preview25:'Preview mix',reset25:'Restore track',apply25:'Apply mix'})+'</div>');
  dialog.classList.add('creatorWide');
  const panel=$('layers25'),el=$('arrange');
  for(const b of $('mixerJump29').children)b.onclick=()=>{
    const dest=$(b.dataset.go);if(!dest)return;
    const section=dest.closest('details');if(section)section.open=true;
    for(const tab of $('mixerJump29').children)tab.setAttribute('aria-pressed',String(tab===b));
    const top=(section||dest).getBoundingClientRect().top-$('mixerJump29').getBoundingClientRect().bottom-12;
    dialog.scrollBy({top,behavior:reduced?'instant':'smooth'});
  };
  let mixer=mixer26(previous?.mixer),paste=[],group=new Set(),paintPoints=null;
  const laneCount=()=>compactMemory?Math.max(4,...clips.map(c=>c.lane+1)):8;
  const lockedClip=c=>mixer.lanes[c.lane].lock;
  const visible=()=>[...new Set([selected,...group])].filter(i=>clips[i]);
  function unlock(c){if(lockedClip(c))throw Error('Unlock this layer first.')}
  function selectClip(i,extend=false){
    if(extend||$('multi26').checked){
      if(i!==selected&&group.has(i)){group.delete(i);draw();return}
      group.add(selected);
    }else group.clear();
    selected=i;group.delete(i);draw();
  }
  function dragClip(b,i,e){
    if(busy)return;
    if(e.shiftKey||$('multi26').checked)return selectClip(i,true);
    if(lockedClip(clips[i]))return selectClip(i);
    if(!visible().includes(i))group.clear();
    else if(i!==selected){group.delete(i);group.add(selected)}
    selected=i;
    const items=visible().map(n=>clips[n]),original=items.map(c=>({...c})),width=el.clientWidth;
    if(items.some(lockedClip)){group.clear();draw();return}
    b.setPointerCapture(e.pointerId);
    const x=e.clientX,y=e.clientY;
    b.onpointermove=v=>{
      if(!b.hasPointerCapture(v.pointerId)||Math.hypot(v.clientX-x,v.clientY-y)<4)return;
      const head=original[0];
      const delta=clamp(snap(head.start+(v.clientX-x)*span/width)-head.start,-Math.min(...original.map(c=>c.start)),durationLimit-Math.max(...original.map(c=>c.start)));
      const lane=[...el.querySelectorAll('.lane')].findIndex(l=>{const r=l.getBoundingClientRect();return v.clientY>=r.top&&v.clientY<=r.bottom});
      const shift=lane<0?0:lane-head.lane;
      const canMove=original.every(c=>c.lane+shift>=0&&c.lane+shift<laneCount()&&!mixer.lanes[c.lane+shift].lock);
      items.forEach((c,n)=>{
        c.start=original[n].start+delta;c.lane=original[n].lane+(canMove?shift:0);
        const target=el.querySelector('[data-clip="'+clips.indexOf(c)+'"]');
        target.style.left=100*c.start/span+'%';
        target.style.transform='translateY('+(el.children[c.lane].offsetTop-target.parentElement.offsetTop)+'px)';
      });
    };
    b.onpointerup=b.onpointercancel=()=>{b.onpointermove=null;stop();draw()};
  }
  function clipboard(cut){
    const ids=visible().sort((x,y)=>y-x);
    if(cut&&ids.length===clips.length)throw Error('Keep one clip in the project.');
    if(cut)ids.forEach(i=>unlock(clips[i]));
    const first=Math.min(...ids.map(i=>clips[i].start));
    paste=ids.map(i=>({track:refs[clips[i].source],data:structuredClone({...clips[i],start:clips[i].start-first})}));
    if(cut){
      for(const i of ids)clips.splice(i,1);
      for(let n=refs.length-1;n>0;n--)if(!clips.some(c=>c.source===n)){
        refs.splice(n,1);buffers.splice(n,1);
        for(const c of clips)if(c.source>n)c.source--;
      }
      selected=0;group.clear();draw();
    }
    $('paste26').disabled=false;
  }
  function mixerPanel(){
    const a=clips[selected],lane=mixer.lanes[a.lane],out=$('mixer26');
    out.innerHTML='<div class="creatorGrid"><label class="field">Layer name<input maxlength="32" id="laneName26" value="'+h(lane.name)+'"></label>'+
      '<label class="field">Layer color<input type="color" id="tint26" value="'+h(lane.color)+'"></label>'+
      '<label><input type="checkbox" id="lock26" '+(lane.lock?'checked':'')+'> Lock layer</label>'+
      field25('height26','Height',lane.height,34,110,1)+field25('vol26','Layer volume %',lane.volume,0,200,1)+field25('master26','Mix volume %',mixer.master,0,200,1)+
      field25('tempo26','BPM · 0 auto',mixer.bpm,0,250,1)+field25('loopFrom26','Loop start',mixer.from,0,durationLimit)+field25('loopTo26','Loop end',mixer.to,0,durationLimit)+
      field25('target26','LUFS target',mixer.target,-30,-8,1)+'<label><input type="checkbox" id="cycle26" '+(mixer.loop?'checked':'')+'> Loop preview</label></div>'+
      select25('loud28','Loudness target',{'custom':'Custom','-14':'Music · −14 LUFS','-16':'Voice · −16 LUFS','-23':'Broadcast · −23 LUFS','-10':'Loud demo · −10 LUFS'},mixer.target)+
      buttons25({findKey26:'Detect BPM & key',tempoMatch26:'Match BPM',level26:'Normalize master'});
    $('loud28').onchange=e=>{if(e.target.value!=='custom'){$('target26').value=mixer.target=+e.target.value;paint25()}};
    if(!$('loud28').value)$('loud28').value='custom';
    $('lock26').onchange=()=>{lane.lock=$('lock26').checked;stop();draw()};
    $('laneName26').onchange=e=>{lane.name=e.target.value.trim()||'Layer';paint25()};
    $('tint26').onchange=e=>{lane.color=e.target.value;paint25()};
    for(const [key,target,k] of [['height',lane,'height'],['vol',lane,'volume'],['master',mixer,'master'],['loopFrom',mixer,'from'],['loopTo',mixer,'to'],['tempo',mixer,'bpm'],['target',mixer,'target']]){
      const input=$(key+'26');
      input.onchange=()=>{stop();input.value=target[k]=clamp(+input.value,+input.min,+input.max);paint25()};
    }
    $('cycle26').onchange=e=>{stop();mixer.loop=e.target.checked;paint25()};
    async function scan(needKey){
      const b=buffers[a.source];
      if(!b.disk)return {bpm:bpmOf(analyze(b).hits),key:needKey?key26(b):''};
      if(!b.metrics)await work(async()=>{
        const source=await b.read();
        b.metrics={bpm:bpmOf((await backgroundMap(source)).hits),key:key26(source)};
      });
      return b.metrics;
    }
    $('findKey26').onclick=wrap(async()=>{
      const info=await scan(true);alert25('Estimated '+(info.bpm||'unknown')+' BPM · '+info.key);
    });
    $('tempoMatch26').onclick=wrap(async()=>{
      unlock(a);
      const current=(await scan(false)).bpm,goal=mixer.bpm||bpmOf(hits);
      if(!current||!goal)throw Error('No reliable pulse detected. Set the stretch speed manually.');
      const rate=goal/current;
      if(rate<.5||rate>2)throw Error('Choose a closer tempo.');
      a.speed=rate;a.rate=a.endRate=1;delete a.keys?.speed;stop();draw();
    });
    $('level26').onclick=wrap(async()=>{
      stop();let result;
      await work(async()=>{result=await bounce25(clips,buffers,{...mixer,master:100})});
      const lufs=lufs26(result);if(!Number.isFinite(lufs))throw Error('Measure at least 0.4 seconds of audible material.');
      mixer.master=num25(100*Math.min(2,.97/level25(result).peak,10**((mixer.target-lufs)/20)));
      draw();alert25('Estimated '+(lufs+20*Math.log10(mixer.master/100)).toFixed(1)+' LUFS · peak protected');
    });
    $('panel25').inert=lane.lock;
    paintPoints=pointEditor26($('points26'),a,audioKeys26,()=>clamp((pos-a.start)/span25(a),0,1),
      (k,t)=>soundValue26(a,k,t),()=>{stop();paint25()});
  }
  zoom26($('scroll26'),el,$('zoom26'),$('head25'),$('wide26'));
  $('copy26').onclick=wrap(()=>clipboard(false));$('cut26').onclick=wrap(()=>clipboard(true));
  $('paste26').onclick=wrap(async()=>{
    if(!paste.length)return;
    if(clips.length+paste.length>32)throw Error('Keep up to 32 clips.');
    paste.forEach(x=>unlock(x.data));stop();group.clear();
    const add=[];
    await work(async()=>{
      for(const {data,track} of paste)add.push({...structuredClone(data),source:await resolve(track),start:snap(pos+data.start)});
    });
    for(const c of add){append(c);group.add(selected)}
    group.delete(selected);draw();
  });
  $('multi26').onchange=()=>{group.clear();paint25()};
  function stop(){
    if(preview){preview.stop();preview.disconnect();preview=null}
    if($('preview25'))$('preview25').textContent='Preview mix';
  }
  onPanelClose(panel,()=>{
    stop();
    // Detached editor callbacks otherwise keep every decoded layer alive.
    buffers.length=0;pool.close();
    panel.remove();
  });
  function alert25(err){if(panel.isConnected)$('issue25').textContent=err.message||String(err)}
  function wrap(fn){
    return async()=>{
      if(busy||!panel.isConnected)return;
      $('issue25').textContent='';
      try{await fn()}catch(e){alert25(e)}
    };
  }
  function at(n){
    pos=clamp(n,0,span);
    if(!preview)paintPoints?.();
    for(const [lane,meter] of [...$('meters26').children].entries()){
      let peak=0;
      for(const a of clips){
        if(a.lane!==lane||a.muted||pos<a.start||pos>=end25(a))continue;
        const src=buffers[a.source],samples=src.disk?src.peaks:src.getChannelData(0);
        const t=(pos-a.start)/span25(a),offset=Math.floor((a.from+travel26(a,t)*span25(a))*SR);
        let max=0;
        for(let i=offset;i<offset+1100;i+=5)max=Math.max(max,Math.abs(samples[src.disk?i>>8:i]||0));
        peak+=max*soundValue26(a,'level',t)*mixer.lanes[lane].volume/10000;
      }
      meter.value=peak;
    }
    $('head25').value=pos;$('needle').style.left=100*pos/span+'%';
    $('clock25').textContent=pos.toFixed(2)+' s / '+span.toFixed(2)+' s';
  }
  const hits=(previous?analyze(source):beatMap)?.hits||[];
  function snap(n){
    n=Math.max(0,n);
    if(!$('snap25').checked)return num25(n);
    if(mixer.bpm>=30)return num25(Math.round(n*mixer.bpm/60)*60/mixer.bpm);
    let x=n,gap=.25;
    for(const v of [...markers,...hits.map(h=>h/60)])if(Math.abs(v-n)<gap){x=v;gap=Math.abs(v-n)}
    return num25(x);
  }
  function store(){
    if(!shouldRemember()||busy||!panel.isConnected||!dialog.open)return;
    const ids=refs.map(t=>queue.indexOf(t));
    if(ids.some(i=>i<0||i>=50))return;
    put('layerDraft',{ids,names:refs.map(t=>t.name),clips,markers,mixer,edit:originalEdit});
    saveListening();
  }
  // History holds decisions and queue references only. Removing the last clip
  // for a secondary source frees its PCM and its slot, even while undo is available.
  function remember(){
    const data=JSON.stringify({clips,markers,mixer});
    if(current?.data===data)current.selected=selected;
    else{
      if(current){
        undo.push(current);if(undo.length>40)undo.shift();
        redo.length=0;store();
      }
      current={data,refs:refs.slice(),selected};
    }
    $('undo25').disabled=!undo.length;$('redo25').disabled=!redo.length;
  }
  async function recall(from,to){
    if(!from.length)return;
    stop();
    const next=from[from.length-1],data=JSON.parse(next.data);
    await work(async()=>{
      const audio=[];
      let seconds=0;
      for(const t of next.refs){
        const buf=buffers[refs.indexOf(t)]||await pool.load(t);
        seconds+=buf.duration;
        if(seconds>(compactMemory?480:limit*2)&&audio.length)throw Error('Use shorter clips on this device.');
        audio.push(buf);
      }
      if(data.clips.some(c=>c.to>audio[c.source].duration+.001))throw Error('A source has changed.');
      refs.splice(0,refs.length,...next.refs);buffers.splice(0,buffers.length,...audio);
      clips.splice(0,clips.length,...data.clips);markers.splice(0,markers.length,...data.markers);
      mixer=mixer26(data.mixer);group.clear();
      to.push(current);current=from.pop();selected=current.selected;
    });
    draw();store();
  }
  $('undo25').onclick=wrap(()=>recall(undo,redo));
  $('redo25').onclick=wrap(()=>recall(redo,undo));
  function sources(){
    $('source25').innerHTML=queue.map((t,i)=>'<option value="'+i+'">'+h(t.name)+'</option>').join('');
    $('source25').value=String(index);
  }
  async function resolve(t){
    if(refs.includes(t))return refs.indexOf(t);
    if(!t)throw Error('Open the source again.');
    if(refs.length>=Math.max(compactMemory?4:8,local?.refs?.length||0))throw Error('Source limit reached on this device.');
    const buf=await pool.load(t);
    if(buf.duration+buffers.reduce((sum,b)=>sum+b.duration,0)>(compactMemory?480:limit*2))throw Error('Use shorter clips on this device.');
    buffers.push(buf);refs.push(t);return refs.length-1;
  }
  function wave25(canvas,a){
    const c=canvas.getContext('2d'),src=buffers[a.source],s=src.disk?src.peaks:src.getChannelData(0);
    const len=(a.to-a.from)*SR,step=len/canvas.width;
    c.fillStyle='#e3dbff';
    for(let x=0;x<canvas.width;x+=2){
      let p=0;
      for(let k=0;k<32;k++)p=Math.max(p,Math.abs(s[Math.floor((a.from*SR+(x+k/32)*step)/(src.disk?256:1))]||0));
      c.fillRect(x,22-p*21,1.5,Math.max(1,p*42));
    }
  }
  function paint25(){
    const enabled=available25(clips);
    const disk=buffers.filter(b=>b.disk);
    $('layerSpace27').textContent=disk.length?disk.length+' disk-backed · '+Math.round(disk.reduce((n,b)=>n+b.bytes,0)/1048576)+' MiB on disk · Active intervals load for rendering.':'';
    span=Math.max(1,...clips.map(end25),...markers);
    const grid=mixer.bpm>=30?6000/(mixer.bpm*span):10;
    el.innerHTML=mixer.lanes.slice(0,laneCount()).map(l=>'<div class="lane" style="height:'+l.height+'px;background-size:'+grid+'% 100%" data-label="'+h(l.name)+'"></div>').join('')+
      markers.map(v=>'<i class="markerLine" style="left:'+v/span*100+'%"></i>').join('')+'<i id="needle"></i>';
    $('meters26').innerHTML=mixer.lanes.slice(0,laneCount()).map(l=>'<meter value="0" min="0" max="1" high=".91" optimum=".5" title="'+h(l.name)+' · estimated input peak" aria-label="'+h(l.name)+'"></meter>').join('');
    $('head25').max=span;
    clips.forEach((a,i)=>{
      const b=document.createElement('button');
      b.dataset.clip=i;b.style.background=mixer.lanes[a.lane].color;
      b.className='region'+(visible().includes(i)?' on':'')+(enabled.includes(a)?'':' silent');
      b.style.left=a.start/span*100+'%';b.style.width=span25(a)/span*100+'%';
      b.innerHTML='<canvas width="450" height="44"></canvas><span>'+h((lockedClip(a)?'🔒 ':'')+mixer.lanes[a.lane].name+' · '+refs[a.source].name)+'</span>';
      el.children[a.lane].append(b);wave25(b.firstChild,a);
      b.onpointerdown=e=>dragClip(b,i,e);
      b.onclick=e=>{if(!busy&&!e.detail)selectClip(i,e.shiftKey)};
    });
    $('cues25').innerHTML=markers.map((v,i)=>'<button class="subbtn" data-marker="'+i+'">◆ '+num25(v)+' s ×</button>').join('');
    $('cues25').querySelectorAll('button').forEach((b,i)=>b.onclick=wrap(()=>{at(markers[i]);markers.splice(i,1);draw()}));
    at(pos);remember();
  }
  function draw(){
    const a=clips[selected];
    const fields={lane:['Layer',1,laneCount(),1],start:['Start in mix',0,durationLimit],from:['Trim from',0,buffers[a.source].duration],to:['Trim to',0,buffers[a.source].duration],
      fadeIn:['Fade in',0,span25(a)],fadeOut:['Fade out',0,span25(a)],level:['Volume %',0,200,1],endLevel:['End volume %',0,200,1],
      pitch:['Pitch · st',-12,12],speed:['Stretch speed',.5,2],pan:['Pan',-100,100,1],endPan:['End pan',-100,100,1],rate:['Tape speed',.5,2],endRate:['End speed',.5,2],
      reverb:['Reverb %',0,100,1],verbEnd:['End reverb %',0,100,1],hz:['EQ · Hz',30,16000,1],q:['EQ · Q',.1,12],db:['EQ · dB',-15,15],
      echo:['Echo %',0,100],bass:['Bass dB',-15,15],cutoff:['Low pass Hz',40,20000,1],balance:['Balance',-100,100,1],
      gate:['Noise gate %',0,100,1],deess:['De-ess %',0,100,1],side:['Key layer · 0 off',0,laneCount(),1],duck:['Ducking %',0,100,1],
      repeat:['Beat repeat %',0,100,1],stop:['Tape stop %',0,100,1],reverseVerb:['Reverse reverb %',0,100,1],
      hz8:['8D · turns/s',.02,2],...Object.fromEntries(Object.entries(layerFX).filter(([k])=>k!=='reverb').map(([k,v])=>[k,[v+' %',0,100,1]]))};
    const row=([k,[label,min,max,step]])=>field25('c_'+k,label,num25(k==='lane'?a.lane+1:a[k]||0),min,max,step);
    const defs=Object.entries(fields);
    $('panel25').innerHTML='<h3>Clip '+(selected+1)+' · '+h(refs[a.source].name)+'</h3><div class="creatorGrid">'+defs.slice(0,10).map(row).join('')+'</div>'+
      '<details><summary>Automation points</summary><div id="points26"></div></details>'+
      '<details><summary>EQ &amp; effects</summary><p class="hint">Start and end values change gradually. Tape speed moves pitch with time.</p><div class="creatorGrid">'+defs.slice(10).map(row).join('')+'</div></details>';
    for(const [k,[label,min,max]] of defs){
      const input=$('c_'+k);
      input.onchange=()=>{
        if(busy)return;
        stop();const old=a[k],n=input.valueAsNumber;
        if(Number.isFinite(n))a[k]=k==='lane'?clamp(Math.round(n),1,laneCount())-1:clamp(n,min,max);
        if(k==='lane'){if(lockedClip(a))a.lane=old;draw();return}
        if(a.to-a.from<.05)a[k]=old;
        if(k==='level'&&a.endLevel===old||k==='pan'&&a.endPan===old||k==='rate'&&a.endRate===old||k==='reverb'&&a.verbEnd===(old||0)){
          const end={level:'endLevel',pan:'endPan',rate:'endRate',reverb:'verbEnd'}[k];
          a[end]=a[k];$('c_'+end).value=a[k];
        }
        input.value=num25(k==='lane'?a.lane+1:a[k]||0);paint25();
      };
    }
    mixerPanel();
    audio28.mount($('chain28'),a,mixer.lanes[a.lane],()=>{stop();paint25();paintPoints?.()});
    $('mute25').setAttribute('aria-pressed',!!a.muted);$('solo25').setAttribute('aria-pressed',!!a.solo);
    paint25();
  }
  function append(clip){
    if(clips.length>=32)throw Error('Keep up to 32 clips.');
    selected=clips.push(clip)-1;
  }
  function freeLane(){
    const slots=mixer.lanes.map((_,n)=>n).slice(0,laneCount()).filter(n=>!mixer.lanes[n].lock);
    if(!slots.length)throw Error('Unlock a layer first.');
    return slots.find(n=>!clips.some(a=>a.lane===n))??slots[0];
  }
  function controls(lock){
    busy=arrangementBusy=lock;
    panel.inert=lock;$('dismiss').disabled=lock;
    if(lock)$('issue25').textContent='Preparing layers…';
  }
  async function work(fn){
    controls(true);
    try{await fn()}finally{controls(false);if(panel.isConnected)$('issue25').textContent=''}
  }
  const commands={
    split25:a=>{if(clips.length>=32)throw Error('Keep up to 32 clips.');append(split25(a,pos))},
    dup25:a=>append({...structuredClone(a),start:end25(a)}),
    mute25:a=>a.muted=!a.muted,solo25:a=>a.solo=!a.solo,
    remove25:()=>{
      if(clips.length===1)return;
      const [removed]=clips.splice(selected,1);selected=0;
      const id=removed.source;
      if(id&&clips.every(c=>c.source!==id)){
        refs.splice(id,1);buffers.splice(id,1);
        for(const c of clips)if(c.source>id)c.source--;
      }
    },
    cue25:()=>{if(markers.length<32&&!markers.includes(pos))markers.push(pos)},
    cross25:a=>{
      const left=clips.filter(b=>b!==a&&b.start<=a.start).sort((x,y)=>end25(y)-end25(x))[0];
      if(!left)throw Error('Select a second clip to crossfade from the previous one.');
      unlock(left);
      const fade=Math.min(2,span25(left)/2,span25(a)/2);
      a.start=end25(left)-fade;a.fadeIn=fade;left.fadeOut=fade;
    },
    match25:()=>{
      clips.forEach(unlock);const levels=buffers.map(level25);
      for(const b of clips)b.level=b.endLevel=Math.min(200,Math.round(100*levels[0].rms/Math.max(.00001,levels[b.source].rms)));
    },
    add25:()=>work(async()=>{
      if(clips.length>=32)throw Error('Keep up to 32 clips.');
      const id=await resolve(queue[+$('source25').value]);append(clip25(id,buffers[id],freeLane(),snap(pos)));
    })
  };
  for(const [k,fn] of Object.entries(commands))$(k).onclick=wrap(async()=>{
    if(!['add25','cue25'].includes(k))unlock(clips[selected]);
    group.clear();stop();await fn(clips[selected]);draw();
  });
  $('head25').oninput=e=>{stop();at(+e.target.value)};
  $('import25').onclick=wrap(async()=>{
    async function add(items){
      if(!items?.length)return;
      queue.push(...items);sources();saveListening();$('source25').value=String(queue.length-items.length);
      await $('add25').onclick();
    }
    if(native)return add(await request('open'));
    const f=document.createElement('input');f.type='file';f.accept='audio/*';
    f.onchange=()=>add([...f.files].map(fileTrack));f.click();
  });
  $('preview25').onclick=wrap(async()=>{
    if(preview)return stop();
    let buf;
    await work(async()=>{buf=await bounce25(clips,buffers,mixer)});
    if(!panel.isConnected||!dialog.open)return;
    await deck.ctx.resume();
    const src=new AudioBufferSourceNode(deck.ctx,{buffer:buf});preview=src;
    src.connect(deck.monitor);src.onended=()=>{if(preview===src)stop()};
    const loop=mixer.loop&&mixer.from+.05<mixer.to&&mixer.to<=buf.duration;
    if(loop){src.loop=true;src.loopStart=mixer.from;src.loopEnd=mixer.to}
    const from=loop?mixer.from:pos>=buf.duration?0:pos,start=deck.ctx.currentTime;
    src.start(0,from);$('preview25').textContent='Stop';
    const amp=level25(buf).peak,loud=lufs26(buf);
    $('issue25').textContent=amp>1?'Peak above 0 dB. Lower clip levels to avoid distortion.':'Peak '+(20*Math.log10(Math.max(.000001,amp))).toFixed(1)+' dBFS';
    if(Number.isFinite(loud))$('issue25').textContent+=' · '+loud.toFixed(1)+' LUFS';
    function tick(){if(preview===src){
      if(!dialog.open||!panel.isConnected)return stop();
      const dt=deck.ctx.currentTime-start;at(from+(loop?dt%(mixer.to-mixer.from):dt));requestAnimationFrame(tick)
    }}
    tick();
  });
  async function use(buf,reset){
    if(!panel.isConnected||!dialog.open||track!==queue[index])return;
    cancelNext();deck.pause();await deck.load(buf);
    editSource=reset?originalSource:null;audioEdit=reset?originalEdit:null;
    if(reset){
      arrangements.delete(track);put('layerDraft',null);
    }else{
      arrangements.set(track,{original:source,edit:originalEdit,source:originalSource,mixer:structuredClone(mixer),clips:structuredClone(clips),markers:[...markers],refs:[...refs]});
    }
    $('editAudio').classList.toggle('edited',!!audioEdit||!reset);
    beatMap=analyze(buf);drawWave();transport();refreshPlay();saveListening();dialog.close();
    toast(reset?'Original track restored':'Mix ready. Export or save it to your library.');
  }
  if($('stems28'))$('stems28').onclick=wrap(async()=>{
    stop();let ok;
    await work(async()=>{
      locked=true;
      try{ok=await audio28.stems(clips,buffers,mixer,alert25)}
      finally{locked=false}
    });
    alert25(ok?'Stems saved.':'Stem export canceled.');
  });
  $('apply25').onclick=wrap(async()=>{stop();store();await work(async()=>use(await bounce25(clips,buffers,mixer),false))});
  $('reset25').onclick=wrap(async()=>{stop();await work(()=>use(source,true));put('layerDraft',null)});
  sources();
  const draft=shouldRemember()?get('layerDraft',null):null;
  const matches=Array.isArray(draft?.ids)&&draft.ids[0]===index&&
    draft.ids.every((id,i)=>queue[id]&&queue[id].name===draft.names?.[i])&&
    (!Object.hasOwn(draft,'edit')||JSON.stringify(draft.edit)===JSON.stringify(originalEdit));
  const local=matches?{...draft,refs:draft.ids.map(i=>queue[i])}:previous;
  async function restore(){
    if(local&&local.clips){
      try{
        await work(async()=>{
          if(local.clips.length>32||local.refs.length>8)throw Error('Invalid draft.');
          for(const t of local.refs.slice(1))await resolve(t);
          if(local.clips.some(c=>!buffers[c.source]||c.to>buffers[c.source].duration+.001||!Number.isInteger(c.lane)||c.lane<0||c.lane>7))throw Error('A source has changed.');
          mixer=mixer26(local.mixer);
          clips.splice(0,1,...structuredClone(local.clips));markers.push(...local.markers);
        });
      }catch(e){refs.length=buffers.length=1;alert25(e)}
    }
    if(panel.isConnected)draw();
  }
  restore();
}
