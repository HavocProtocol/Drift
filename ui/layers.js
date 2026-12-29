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
  let sum=0,peak=0;
  for(let ch=0;ch<buf.numberOfChannels;ch++){
    const x=buf.getChannelData(ch);
    for(let i=0;i<x.length;i++){sum+=x[i]*x[i];peak=Math.max(peak,Math.abs(x[i]))}
  }
  return {rms:Math.sqrt(sum/(buf.numberOfChannels*buf.length)),peak};
}
function clip25(source,buf,lane,start=0){
  return {source,lane,start,from:0,to:buf.duration,rate:1,endRate:1,level:100,endLevel:100,pan:0,endPan:0,
    fadeIn:0,fadeOut:0,hz:1200,q:1,db:0,orbit:0,hz8:.14,verbEnd:0,muted:false,solo:false};
}
const span25=a=>2*(a.to-a.from)/(a.rate+a.endRate);
const end25=a=>a.start+span25(a);
function renderClip25(ctx,a,buf,destination){
  const at=a.start,d=span25(a),end=at+d;
  const src=new AudioBufferSourceNode(ctx,{buffer:buf});
  const sweep=(param,x,y)=>{param.setValueAtTime(x,at);param.linearRampToValueAtTime(y,end)};
  function mod(target,freq,amount){
    const osc=new OscillatorNode(ctx,{frequency:freq});
    osc.connect(gain(ctx,amount)).connect(target);osc.start(at);osc.stop(end);
  }
  let node=src;
  function filter(type,frequency,Q,db=0){
    const f=new BiquadFilterNode(ctx,{type,frequency,Q,gain:db});node=node.connect(f);return f;
  }
  function shape(fn){
    const curve=Float32Array.from({length:4097},(_,i)=>fn(i/2048-1));
    node=node.connect(new WaveShaperNode(ctx,{curve}));
  }
  sweep(src.playbackRate,a.rate,a.endRate);
  if(a.vinyl){mod(src.detune,.57,a.vinyl*.17);mod(src.detune,6.3,a.vinyl*.053);filter('lowpass',19000-a.vinyl*112,.6)}
  if(a.vibrato)mod(src.detune,5.7,a.vibrato*1.1);
  if(a.db)filter('peaking',a.hz,a.q,a.db);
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
  sweep(pan.pan,a.pan/100,a.endPan/100);
  if(a.orbit)mod(pan.pan,a.hz8,a.orbit/100);
  const level=gain(ctx),fade=gain(ctx);
  sweep(level.gain,a.level/100,a.endLevel/100);
  fade.gain.setValueAtTime(a.fadeIn?0:1,at);
  if(a.fadeIn)fade.gain.linearRampToValueAtTime(1,at+a.fadeIn);
  if(a.fadeOut){fade.gain.setValueAtTime(1,end-a.fadeOut);fade.gain.linearRampToValueAtTime(0,end)}
  node.connect(pan).connect(level).connect(fade).connect(destination);
  if(a.reverb||a.verbEnd){
    const send=gain(ctx);sweep(send.gain,(a.reverb||0)/100,a.verbEnd/100);
    fade.connect(send).connect(new ConvolverNode(ctx,{buffer:impulse(ctx)})).connect(destination);
  }
  src.start(at,a.from);src.stop(end);
}
function available25(clips){
  const solo=clips.some(a=>a.solo&&!a.muted);
  return clips.filter(a=>!a.muted&&(!solo||a.solo));
}
async function bounce25(clips,buffers){
  const active=available25(clips);
  if(!active.length)throw Error('Unmute a clip first.');
  const length=Math.max(...active.map(a=>end25(a)+(a.reverb||a.verbEnd?3:0)));
  const maxSeconds=compactMemory?300:limit;
  if(!Number.isFinite(length)||length<.05||length>maxSeconds)throw Error('Keep this arrangement within '+maxSeconds/60+' minutes.');
  const ctx=new OfflineAudioContext(2,Math.ceil(length*SR),SR);
  for(const a of active){
    if(!buffers[a.source]||a.from<0||a.to>buffers[a.source].duration+.001||a.to-a.from<.04||a.start<0||
       a.fadeIn+a.fadeOut>span25(a)+.0001)throw Error('Check the source range and fade lengths.');
    renderClip25(ctx,a,buffers[a.source],ctx.destination);
  }
  return ctx.startRendering();
}
function split25(a,pos){
  const d=span25(a),t=pos-a.start,f=t/d;
  if(t<.06||d-t<.06)throw Error('Place the playhead inside the selected clip.');
  const mid=a.from+t*(a.rate+(a.endRate-a.rate)*f/2);
  const right={...a,from:mid,start:pos,fadeIn:0,fadeOut:Math.min(a.fadeOut,d-t)};
  a.to=mid;a.fadeOut=0;a.fadeIn=Math.min(a.fadeIn,t);
  for(const [k,to] of [['rate','endRate'],['level','endLevel'],['pan','endPan'],['reverb','verbEnd']])
    right[k]=a[to]=(a[k]||0)*(1-f)+a[to]*f;
  return right;
}
const arrangements=new WeakMap();
let arrangementBusy=false;
async function recoverMix25(saved,items){
  if(!Array.isArray(saved.ids)||!saved.ids.length||saved.ids.length>4||
    !Array.isArray(saved.clips)||!saved.clips.length||saved.clips.length>32||
    !Array.isArray(saved.markers)||saved.markers.length>32)throw Error('Invalid arrangement.');
  const refs=saved.ids.map((id,i)=>items[id]?.name===saved.names[i]?items[id]:null);
  if(refs[0]!==queue[index]||refs.some(t=>!t))throw Error('Missing source.');
  if(saved.edit)await applyEdit(saved.edit);
  const original=deck.buf,source=editSource,buffers=[original];
  arrangementBusy=true;busy(true);
  try{
    let seconds=original.duration;
    for(const track of refs.slice(1)){
      const buf=await decodeTrack(track);
      seconds+=buf.duration;
      if(seconds>(compactMemory?480:limit*2))throw Error('Too much source audio.');
      buffers.push(buf);
    }
    if(saved.clips.some(a=>!buffers[a.source]||a.to>buffers[a.source].duration+.001||
      !Number.isInteger(a.lane)||a.lane<0||a.lane>3))throw Error('A source has changed.');
    const result=await bounce25(saved.clips,buffers);
    buffers.length=0;
    await deck.load(result);editSource=audioEdit=null;
    arrangements.set(refs[0],{refs,original,source,edit:saved.edit,clips:saved.clips,markers:saved.markers});
    beatMap=analyze(result);drawWave();transport();refreshPlay();
    $('editAudio').classList.add('edited');
  }finally{arrangementBusy=false;busy(false)}
}
function layers25(){
  if(loading||locked||!deck.buf||arrangementBusy)return;
  deck.pause();transport();
  const track=queue[index],previous=arrangements.get(track);
  const source=previous?.original||deck.buf;
  const buffers=[source],refs=[track],durationLimit=compactMemory?300:limit;
  let selected=0,pos=0,span=1,preview=null,busy=false;
  const clips=[clip25(0,source,0)],markers=[];
  const undo=[],redo=[];
  let current=null;
  const originalEdit=previous?previous.edit:audioEdit;
  const originalSource=previous?previous.source:editSource;
  popup('Multitrack', '<div id="layers25"><p>Drag a clip to move it. Select a clip to adjust its sound. Times are in seconds.</p>'+
    '<div id="arrange"></div><div class="clipTools"><button id="undo25" class="subbtn" disabled>Undo</button><button id="redo25" class="subbtn" disabled>Redo</button><small id="clock25"></small><label><input type="checkbox" id="snap25"> Snap to beats</label></div>'+
    '<input type="range" min="0" step=".01" value="0" id="head25" aria-label="Playhead">'+
    '<div class="creatorGrid"><label class="field">Source<select id="source25"></select></label><button class="secondary" id="add25">Add at playhead</button><button class="secondary" id="import25">Import audio</button></div>'+
    buttons25({split25:'Split',dup25:'Duplicate',mute25:'Mute',solo25:'Solo',remove25:'Remove',cue25:'Add marker',cross25:'Crossfade',match25:'Match levels'})+
    '<div id="cues25" class="clipTools"></div><div id="panel25"></div>'+
    '<p id="issue25" role="status"></p><p class="hint">Up to four layers · '+durationLimit/60+' min. Apply to hear the combined mix in Studio. Layers stay on this device. Keep source files in the queue.</p>'+
    buttons25({preview25:'Preview mix',reset25:'Restore track',apply25:'Apply mix'})+'</div>');
  dialog.classList.add('creatorWide');
  const panel=$('layers25'),el=$('arrange');
  function stop(){
    if(preview){preview.stop();preview.disconnect();preview=null}
    if($('preview25'))$('preview25').textContent='Preview mix';
  }
  onPanelClose(panel,()=>{
    stop();
    // Detached editor callbacks otherwise keep every decoded layer alive.
    buffers.length=0;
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
    $('head25').value=pos;$('needle').style.left=100*pos/span+'%';
    $('clock25').textContent=pos.toFixed(2)+' s / '+span.toFixed(2)+' s';
  }
  const hits=(previous?analyze(source):beatMap)?.hits||[];
  function snap(n){
    n=Math.max(0,n);
    if(!$('snap25').checked)return num25(n);
    let x=n,gap=.25;
    for(const v of [...markers,...hits.map(h=>h/60)])if(Math.abs(v-n)<gap){x=v;gap=Math.abs(v-n)}
    return num25(x);
  }
  function store(){
    if(!shouldRemember()||busy||!panel.isConnected||!dialog.open)return;
    const ids=refs.map(t=>queue.indexOf(t));
    if(ids.some(i=>i<0||i>=50))return;
    put('layerDraft',{ids,names:refs.map(t=>t.name),clips,markers,edit:originalEdit});
    saveListening();
  }
  // History holds decisions and queue references only. Removing the last clip
  // for a secondary source frees its PCM and its slot, even while undo is available.
  function remember(){
    const data=JSON.stringify({clips,markers});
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
        const buf=buffers[refs.indexOf(t)]||await decodeTrack(t);
        seconds+=buf.duration;
        if(seconds>(compactMemory?480:limit*2)&&audio.length)throw Error('Use shorter clips on this device.');
        audio.push(buf);
      }
      if(data.clips.some(c=>c.to>audio[c.source].duration+.001))throw Error('A source has changed.');
      refs.splice(0,refs.length,...next.refs);buffers.splice(0,buffers.length,...audio);
      clips.splice(0,clips.length,...data.clips);markers.splice(0,markers.length,...data.markers);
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
    if(refs.length>=4)throw Error('Four source files are already loaded.');
    const buf=await decodeTrack(t);
    if(buf.duration+buffers.reduce((sum,b)=>sum+b.duration,0)>(compactMemory?480:limit*2))throw Error('Use shorter clips on this device.');
    buffers.push(buf);refs.push(t);return refs.length-1;
  }
  function wave25(canvas,a){
    const c=canvas.getContext('2d'),s=buffers[a.source].getChannelData(0);
    const len=(a.to-a.from)*SR,step=len/canvas.width;
    c.fillStyle='#e3dbff';
    for(let x=0;x<canvas.width;x+=2){
      let p=0;
      for(let k=0;k<32;k++)p=Math.max(p,Math.abs(s[Math.floor(a.from*SR+(x+k/32)*step)]||0));
      c.fillRect(x,22-p*21,1.5,Math.max(1,p*42));
    }
  }
  function paint25(){
    const enabled=available25(clips);
    span=Math.max(1,...clips.map(end25),...markers);
    el.innerHTML=Array.from({length:4},(_,i)=>'<div class="lane" data-label="Layer '+(i+1)+'"></div>').join('')+
      markers.map(v=>'<i class="markerLine" style="left:'+v/span*100+'%"></i>').join('')+'<i id="needle"></i>';
    $('head25').max=span;
    clips.forEach((a,i)=>{
      const b=document.createElement('button');
      b.className='region'+(i===selected?' on':'')+(enabled.includes(a)?'':' silent');
      b.style.left=a.start/span*100+'%';b.style.width=span25(a)/span*100+'%';
      b.innerHTML='<canvas width="450" height="44"></canvas><span>'+h(refs[a.source].name)+'</span>';
      el.children[a.lane].append(b);wave25(b.firstChild,a);
      b.onpointerdown=e=>{
        if(busy)return;
        b.setPointerCapture(e.pointerId);
        const x=e.clientX,start=a.start,width=el.clientWidth;
        b.onpointermove=v=>{
          if(!b.hasPointerCapture(v.pointerId)||Math.abs(v.clientX-x)<2)return;
          const at=snap(start+(v.clientX-x)*span/width);
          a.start=Math.min(durationLimit,at);b.style.left=100*a.start/span+'%';
        };
        b.onpointerup=b.onpointercancel=()=>{b.onpointermove=null;selected=i;stop();draw()};
      };
      b.onclick=()=>{if(!busy){selected=i;draw()}};
    });
    $('cues25').innerHTML=markers.map((v,i)=>'<button class="subbtn" data-marker="'+i+'">◆ '+num25(v)+' s ×</button>').join('');
    $('cues25').querySelectorAll('button').forEach((b,i)=>b.onclick=wrap(()=>{at(markers[i]);markers.splice(i,1);draw()}));
    at(pos);remember();
  }
  function draw(){
    const a=clips[selected];
    const fields={lane:['Layer',1,4,1],start:['Start',0,durationLimit],from:['Source in',0,buffers[a.source].duration],to:['Source out',0,buffers[a.source].duration],
      fadeIn:['Fade in',0,span25(a)],fadeOut:['Fade out',0,span25(a)],level:['Volume %',0,200,1],endLevel:['End volume %',0,200,1],
      pan:['Pan',-100,100,1],endPan:['End pan',-100,100,1],rate:['Tape speed',.5,2],endRate:['End speed',.5,2],
      reverb:['Reverb %',0,100,1],verbEnd:['End reverb %',0,100,1],hz:['EQ · Hz',30,16000,1],q:['EQ · Q',.1,12],db:['EQ · dB',-15,15],
      hz8:['8D · turns/s',.02,2],...Object.fromEntries(Object.entries(layerFX).filter(([k])=>k!=='reverb').map(([k,v])=>[k,[v+' %',0,100,1]]))};
    const row=([k,[label,min,max,step]])=>field25('c_'+k,label,num25(k==='lane'?a.lane+1:a[k]||0),min,max,step);
    const defs=Object.entries(fields);
    $('panel25').innerHTML='<h3>Clip '+(selected+1)+' · '+h(refs[a.source].name)+'</h3><div class="creatorGrid">'+defs.slice(0,8).map(row).join('')+'</div>'+
      '<details><summary>Automation, EQ &amp; effects</summary><p class="hint">Start and end values change gradually. Tape speed moves pitch with time.</p><div class="creatorGrid">'+defs.slice(8).map(row).join('')+'</div></details>';
    for(const [k,[label,min,max]] of defs){
      const input=$('c_'+k);
      input.onchange=()=>{
        if(busy)return;
        stop();const old=a[k],n=input.valueAsNumber;
        if(Number.isFinite(n))a[k]=k==='lane'?clamp(Math.round(n),1,4)-1:clamp(n,min,max);
        if(a.to-a.from<.05)a[k]=old;
        if(k==='level'&&a.endLevel===old||k==='pan'&&a.endPan===old||k==='rate'&&a.endRate===old||k==='reverb'&&a.verbEnd===(old||0)){
          const end={level:'endLevel',pan:'endPan',rate:'endRate',reverb:'verbEnd'}[k];
          a[end]=a[k];$('c_'+end).value=a[k];
        }
        input.value=num25(k==='lane'?a.lane+1:a[k]||0);paint25();
      };
    }
    $('mute25').setAttribute('aria-pressed',!!a.muted);$('solo25').setAttribute('aria-pressed',!!a.solo);
    paint25();
  }
  function append(clip){
    if(clips.length>=32)throw Error('Keep up to 32 clips.');
    selected=clips.push(clip)-1;
  }
  function freeLane(){return [0,1,2,3].find(n=>!clips.some(a=>a.lane===n))??(clips[selected].lane+1)%4}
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
    dup25:a=>append({...a,start:end25(a)}),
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
      const fade=Math.min(2,span25(left)/2,span25(a)/2);
      a.start=end25(left)-fade;a.fadeIn=fade;left.fadeOut=fade;
    },
    match25:()=>{
      const levels=buffers.map(level25);
      for(const b of clips)b.level=b.endLevel=Math.min(200,Math.round(100*levels[0].rms/Math.max(.00001,levels[b.source].rms)));
    },
    add25:()=>work(async()=>{
      if(clips.length>=32)throw Error('Keep up to 32 clips.');
      const id=await resolve(queue[+$('source25').value]);append(clip25(id,buffers[id],freeLane(),snap(pos)));
    })
  };
  for(const [k,fn] of Object.entries(commands))$(k).onclick=wrap(async()=>{stop();await fn(clips[selected]);draw()});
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
    await work(async()=>{buf=await bounce25(clips,buffers)});
    if(!panel.isConnected||!dialog.open)return;
    await deck.ctx.resume();
    const src=new AudioBufferSourceNode(deck.ctx,{buffer:buf});preview=src;
    src.connect(deck.monitor);src.onended=()=>{if(preview===src)stop()};
    const from=pos>=buf.duration?0:pos,start=deck.ctx.currentTime;
    src.start(0,from);$('preview25').textContent='Stop';
    const amp=level25(buf).peak;
    $('issue25').textContent=amp>1?'Peak above 0 dB. Lower clip levels to avoid distortion.':'Peak '+(20*Math.log10(Math.max(.000001,amp))).toFixed(1)+' dBFS';
    function tick(){if(preview===src){if(!dialog.open||!panel.isConnected)return stop();at(from+deck.ctx.currentTime-start);requestAnimationFrame(tick)}}
    tick();
  });
  async function use(buf,reset){
    if(!panel.isConnected||!dialog.open||track!==queue[index])return;
    cancelNext();deck.pause();await deck.load(buf);
    editSource=reset?originalSource:null;audioEdit=reset?originalEdit:null;
    if(reset){
      arrangements.delete(track);put('layerDraft',null);
    }else{
      arrangements.set(track,{original:source,edit:originalEdit,source:originalSource,clips:structuredClone(clips),markers:[...markers],refs:[...refs]});
    }
    $('editAudio').classList.toggle('edited',!!audioEdit||!reset);
    beatMap=analyze(buf);drawWave();transport();refreshPlay();saveListening();dialog.close();
    toast(reset?'Original track restored':'Mix ready. Export or save it to your library.');
  }
  $('apply25').onclick=wrap(async()=>{stop();store();await work(async()=>use(await bounce25(clips,buffers),false))});
  $('reset25').onclick=wrap(async()=>{stop();await work(()=>use(source,true));put('layerDraft',null)});
  sources();
  const draft=shouldRemember()?get('layerDraft',null):null;
  const matches=Array.isArray(draft?.ids)&&draft.ids[0]===index&&
    draft.ids.every((id,i)=>queue[id]&&queue[id].name===draft.names?.[i])&&
    (!Object.hasOwn(draft,'edit')||JSON.stringify(draft.edit)===JSON.stringify(originalEdit));
  const local=matches?{...draft,refs:draft.ids.map(i=>queue[i])}:previous;
  async function restore(){
    if(local){
      try{
        await work(async()=>{
          if(local.clips.length>32||local.refs.length>4)throw Error('Invalid draft.');
          for(const t of local.refs.slice(1))await resolve(t);
          if(local.clips.some(c=>!buffers[c.source]||c.to>buffers[c.source].duration+.001||!Number.isInteger(c.lane)||c.lane<0||c.lane>3))throw Error('A source has changed.');
          clips.splice(0,1,...structuredClone(local.clips));markers.push(...local.markers);
        });
      }catch(e){refs.length=buffers.length=1;alert25(e)}
    }
    if(panel.isConnected)draw();
  }
  restore();
}
