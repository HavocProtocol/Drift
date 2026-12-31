"use strict";
// Store edit decisions in source seconds. The playback worklet, waveform,
// beat map and export all receive the same resulting PCM buffer.
function durationAfterCuts(e){
  return e.end-e.start-e.cuts.reduce((sum,[a,b])=>sum+b-a,0);
}
function checkEdit(e,length){
  if(!e||![e.start,e.end,e.fadeIn,e.fadeOut].every(Number.isFinite)||e.start<0||e.end>length+.001||
     e.end<=e.start||e.fadeIn<0||e.fadeOut<0||!Array.isArray(e.cuts)||e.cuts.length>16)
    throw Error('Choose a valid time range within this track.');
  let prev=e.start;
  for(const cut of e.cuts){
    if(!Array.isArray(cut)||cut.length!==2||!cut.every(Number.isFinite)||cut[0]<prev||cut[1]<=cut[0]||cut[1]>e.end)
      throw Error('Cuts must be inside the trim range and cannot overlap.');
    prev=cut[1];
  }
  const remaining=durationAfterCuts(e);
  if(remaining<.05)throw Error('Keep at least 0.05 seconds of audio.');
  if(e.fadeIn+e.fadeOut>remaining+.00001)throw Error('Shorten the fades to fit the edited track.');
  return e;
}
// Beat markers use the same 60 Hz onset map as the stage. Estimate the modal pulse.
function bpmOf(hits){
  const votes=new Map();
  for(let i=1;i<hits.length;i++){
    let gap=hits[i]-hits[i-1];if(gap<=0||gap>180)continue;
    while(gap>52)gap/=2;
    while(gap<18)gap*=2;
    gap=Math.round(gap);votes.set(gap,(votes.get(gap)||0)+1);
  }
  if(!votes.size||hits.length<3)return null;
  const best=[...votes].sort((a,b)=>b[1]-a[1])[0][0];
  return Math.round(3600/best);
}
function audibleRange(buf){
  let start=buf.length,end=0;
  for(let ch=0;ch<buf.numberOfChannels;ch++){
    const a=buf.getChannelData(ch);
    let i=0,j=a.length;
    while(i<start&&Math.abs(a[i])<.00316)i++;
    while(j>end&&Math.abs(a[j-1])<.00316)j--;
    start=Math.min(i,start);end=Math.max(j,end);
  }
  return end>start?[start/buf.sampleRate,end/buf.sampleRate]:[0,buf.duration];
}
function editedBuffer(src,e){
  if(!e)return src;
  checkEdit(e,src.duration);
  const sample=t=>Math.min(src.length,Math.round(t*src.sampleRate));
  const spans=[];
  let head=sample(e.start);
  for(const [from,to] of e.cuts){
    spans.push([head,sample(from)]);head=sample(to);
  }
  spans.push([head,sample(e.end)]);
  const count=spans.reduce((n,[a,b])=>n+b-a,0);
  if(count===src.length&&!e.fadeIn&&!e.fadeOut&&!e.reverse&&!e.normalize)return src;
  const dst=deck.ctx.createBuffer(src.numberOfChannels,count,src.sampleRate);
  const fi=sample(e.fadeIn),fo=sample(e.fadeOut);
  for(let ch=0;ch<src.numberOfChannels;ch++){
    const input=src.getChannelData(ch),output=dst.getChannelData(ch);
    let at=0;
    for(const [a,b] of spans){
      output.set(input.subarray(a,b),at);
      at+=b-a;
    }
    if(e.reverse)output.reverse();
    for(let i=0;i<fi;i++)output[i]*=i/Math.max(1,fi-1);
    for(let i=0;i<fo;i++)output[count-1-i]*=i/Math.max(1,fo-1);
  }
  if(e.normalize){
    const channels=Array.from({length:dst.numberOfChannels},(_,i)=>dst.getChannelData(i));
    let peak=0;
    for(const a of channels)for(let i=0;i<count;i++)peak=Math.max(peak,Math.abs(a[i]));
    if(peak>1e-7)for(const a of channels)for(let i=0;i<count;i++)a[i]*=.98/peak;
  }
  return dst;
}
async function applyEdit(edit){
  if(loading||locked||!deck.buf)throw Error('Wait for the current track to finish loading.');
  const src=editSource||deck.buf,buffer=editedBuffer(src,edit);
  busy(true);
  try{
    clearLoopPoints();cancelNext();
    if(buffer!==deck.buf)await deck.load(buffer);
    editSource=buffer===src?null:src;
    audioEdit=editSource?edit:null;
    beatMap=analyze(buffer);drawWave();transport();refreshPlay();
    $('editAudio').classList.toggle('edited',!!audioEdit);
  }finally{busy(false)}
}
const editTabs=(eq=false)=>'<div class="audioTabs"><button class="'+(eq?'':'here')+'" id="trimTab">Trim &amp; fade</button><button id="equalizerTab" class="'+(eq?'here':'')+'">Equalizer</button></div>';
function editAudio(){
  if(loading||locked||!deck.buf)return toast('Open a track first');
  const src=editSource||deck.buf,len=src.duration;
  const initial=audioEdit||{start:0,end:len,fadeIn:0,fadeOut:0,cuts:[]};
  let cuts=initial.cuts.map(x=>x.slice());
  const number=(id,name,v)=>'<label class="field">'+name+'<input id="'+id+'" type="number" step="0.001" min="0" max="'+(Math.round(len*1000)/1000)+'" inputmode="decimal" value="'+(Math.round(v*1000)/1000)+'"></label>';
  popup('Edit audio',editTabs()+'<button class="secondary full" id="layers">Multitrack &amp; automation</button><div class="clipHeader"><strong id="clipDuration"></strong><span>Source seconds</span></div>'+
    '<div class="clipTools"><button id="clipUndo" class="subbtn">Undo</button><button class="subbtn" id="clipRedo">Redo</button><button id="zoomOut" aria-label="Zoom out">−</button><input aria-label="Waveform zoom" type="range" min="1" max="16" value="1" id="clipZoom"><button id="zoomIn" aria-label="Zoom in">+</button></div>'+
    '<div id="clipScroll"><canvas id="clipWave" width="800" height="148" tabindex="0" aria-label="Drag to select or adjust either edge. Left and right move From by a millisecond, Shift moves To. Hold Ctrl for ten milliseconds, Alt for a hundred."></canvas></div>'+
    '<div class="clipTools"><small id="tempo"></small><label><input id="snapBeat" type="checkbox"> Beat</label><label title="Snap to a nearby zero crossing to avoid clicks"><input id="zero29" type="checkbox"> Zero crossing</label></div>'+
    '<div class="editPair"><button class="secondary" id="listenClip" aria-pressed="false">Preview selection</button><button class="secondary" id="autoTrim">Trim silence</button></div>'+
    '<div class="clipTools"><label><input type="checkbox" id="reverseClip"> Reverse</label><label><input type="checkbox" id="normalizeClip"> Normalize peak</label></div>'+
    '<div class="editPair">'+number('clipStart','From',initial.start)+number('clipEnd','To',initial.end)+'</div>'+
    '<div class="editPair"><button id="cutRange" class="secondary">Cut selection</button><button id="fullRange" class="secondary">Select all</button></div>'+
    '<div id="cuts"></div><div class="editPair">'+number('fadeIn','Fade in',initial.fadeIn)+number('fadeOut','Fade out',initial.fadeOut)+'</div>'+
    '<p class="hint">Apply keeps the selected range and removes listed cuts. Fades apply to the remaining audio. Your source file stays unchanged.</p>'+
    '<p id="editIssue" role="alert"></p><button id="applyClip" class="primary full">Apply edits</button><button id="resetClip" class="subbtn full">Restore original audio</button>');
  $('layers').onclick=()=>{stop();layers25()};
  const hits=(editSource?analyze(src):beatMap).hits,bpm=bpmOf(hits);
  $('tempo').textContent=bpm?'≈ '+bpm+' BPM':'No steady beat';
  $('snapBeat').disabled=!hits.length;
  $('reverseClip').checked=!!initial.reverse;$('normalizeClip').checked=!!initial.normalize;
  const undo=[],redo=[];
  let preview=null;
  function stop(){
    if(preview){preview.onended=null;preview.stop();preview.disconnect();preview=null}
    if($('listenClip')){$('listenClip').textContent='Preview selection';$('listenClip').setAttribute('aria-pressed','false')}
  }
  dialog.addEventListener('close',stop,{once:true});
  $('equalizerTab').onclick=()=>{stop();equalizer()};
  $('listenClip').onclick=()=>{
    if(preview)return stop();
    try{
      const e=read();
      if(!(e.start>=0&&e.end<=len+.001&&e.end>e.start))throw Error('Select a range first.');
      deck.pause();transport();deck.ctx.resume();
      preview=new AudioBufferSourceNode(deck.ctx,{buffer:src});
      preview.onended=stop;preview.connect(deck.monitor);preview.start(0,e.start,e.end-e.start);
      $('listenClip').textContent='Stop preview';$('listenClip').setAttribute('aria-pressed','true');
    }catch(err){stop();$('editIssue').textContent=err.message}
  };
  const wave=$('clipWave'),c=wave.getContext('2d'),data=src.getChannelData(0);
  const peaks=new Float32Array(3200);
  for(let i=0;i<data.length;i+=Math.max(1,Math.floor(data.length/80000))){
    const k=Math.floor(i*peaks.length/data.length);peaks[k]=Math.max(peaks[k],Math.abs(data[i]));
  }
  function read(){
    return {start:$('clipStart').valueAsNumber,end:$('clipEnd').valueAsNumber===Math.round(len*1000)/1000?len:$('clipEnd').valueAsNumber,
      fadeIn:$('fadeIn').valueAsNumber,fadeOut:$('fadeOut').valueAsNumber,cuts:cuts.map(pair=>pair.slice()),
      ...($('reverseClip').checked?{reverse:true}:{}),...($('normalizeClip').checked?{normalize:true}:{})};
  }
  function draw(){
    const e=read();
    const width=wave.width;
    c.clearRect(0,0,width,148);c.fillStyle='#302545';c.fillRect(e.start*width/len,0,(e.end-e.start)*width/len,148);
    for(let x=0;x<width;x+=4){
      const t=x*len/width;
      let v=0;for(let j=Math.floor(x*peaks.length/width);j<(x+4)*peaks.length/width;j++)v=Math.max(v,peaks[j]||0);
      c.fillStyle=cuts.some(([a,b])=>t>=a&&t<b)?'#f28da7':t>=e.start&&t<=e.end?'#c2a5ff':'#575360';
      c.fillRect(x,73-66*v,2.8,2+132*v);
    }
    c.fillStyle='#ffc48e';for(const hit of hits)c.fillRect(hit/60/len*width,0,2,15);
    c.fillStyle='#ecdbff';for(const edge of [e.start,e.end])c.fillRect(clamp(edge/len*width,0,width-4),0,4,148);
    $('clipUndo').disabled=!undo.length;$('clipRedo').disabled=!redo.length;
    $('cuts').innerHTML=cuts.map(([a,b],i)=>'<button class="subbtn" data-cut="'+i+'">Undo cut · '+a+'–'+b+' s ×</button>').join('');
    $('cuts').querySelectorAll('button').forEach(b=>b.onclick=()=>{stashClip();cuts.splice(+b.dataset.cut,1);draw()});
    $('clipDuration').textContent=Math.max(0,durationAfterCuts(e)||0).toFixed(2)+' s kept';
    $('softEdges').textContent=e.fadeIn||e.fadeOut?'Remove fades':'Fade both ends';
    $('softEdges').setAttribute('aria-pressed',String(!!(e.fadeIn||e.fadeOut)));
    $('editIssue').textContent='';
    try{checkEdit(e,len);$('applyClip').disabled=false}catch(err){$('editIssue').textContent=err.message;$('applyClip').disabled=true}
  }
  function range(a,b){
    const decimals=$('zero29').checked?6:3;
    $('clipStart').value=+a.toFixed(decimals);$('clipEnd').value=+b.toFixed(decimals);draw();
  }
  let last=read();
  function stashClip(e=read()){
    stop();undo.push(e);if(undo.length>60)undo.shift();redo.length=0;
  }
  function restoreClip(from,to){
    if(!from.length)return;
    stop();to.push(read());const e=from.pop();cuts=e.cuts;
    $('fadeIn').value=e.fadeIn;$('fadeOut').value=e.fadeOut;
    $('reverseClip').checked=!!e.reverse;$('normalizeClip').checked=!!e.normalize;
    range(e.start,e.end);last=read();
  }
  $('clipUndo').onclick=()=>restoreClip(undo,redo);
  $('clipRedo').onclick=()=>restoreClip(redo,undo);
  $('autoTrim').onclick=()=>{stashClip();const [a,b]=audibleRange(src);range(Math.min(a,cuts[0]?.[0]??a),Math.max(b,cuts.at(-1)?.[1]??b))};
  function zoom(n){
    const box=$('clipScroll'),center=(box.scrollLeft+box.clientWidth/2)/box.scrollWidth;
    const z=clamp(n,1,16);$('clipZoom').value=z;wave.width=z*800;wave.style.width=z*100+'%';
    box.scrollLeft=box.scrollWidth*center-box.clientWidth/2;draw();
  }
  $('clipZoom').oninput=e=>zoom(+e.target.value);
  $('zoomIn').onclick=()=>zoom(+$('clipZoom').value*2);
  $('zoomOut').onclick=()=>zoom(+$('clipZoom').value/2);
  let anchor,downX;
  $('zero29').onchange=()=>{if($('zero29').checked)$('snapBeat').checked=false};
  $('snapBeat').onchange=()=>{if($('snapBeat').checked)$('zero29').checked=false};
  function zero(t){
    const i=Math.round(t*src.sampleRate);
    for(let d=0;d<=src.sampleRate*.008;d++){
      for(const j of [i-d,i+d]){
        if(j>0&&j<data.length&&data[j]*data[j-1]<=0)return j/src.sampleRate;
      }
    }
    return t;
  }
  const point=e=>{const rect=wave.getBoundingClientRect();const t=len*clamp((e.clientX-rect.left)/rect.width,0,1);
    if($('zero29').checked)return zero(t);
    if(!$('snapBeat').checked||!hits.length)return t;
    return hits.reduce((a,b)=>Math.abs(b-t*60)<Math.abs(a-t*60)?b:a)/60;
  };
  wave.onpointerdown=e=>{
    if(!e.isPrimary)return;
    wave.setPointerCapture(e.pointerId);downX=e.clientX;
    const {start,end}=read(),r=wave.getBoundingClientRect(),t=(downX-r.left)*len/r.width;
    const left=Math.abs(t-start),right=Math.abs(t-end);
    anchor=Math.min(left,right)*r.width/len<=15?(left<=right?end:start):point(e);
  };
  wave.onpointermove=e=>{
    if(!e.isPrimary||anchor==null)return;
    if(downX!=null){if(Math.abs(e.clientX-downX)<2)return;stashClip();downX=null}
    const t=point(e);range(Math.min(anchor,t),Math.max(anchor,t));
  };
  wave.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();e.stopPropagation();
    const d=(e.key==='ArrowRight'?1:-1)*(e.altKey ? .1 : e.ctrlKey ? .01 : .001);
    const {start,end}=read();
    stashClip();range(e.shiftKey?start:clamp(start+d,0,end),e.shiftKey?clamp(end+d,start,len):end);
    const t=e.shiftKey?read().end:read().start,box=$('clipScroll'),x=t/len*box.scrollWidth;
    if(x<box.scrollLeft||x>box.scrollLeft+box.clientWidth)box.scrollLeft=x-box.clientWidth/2;
  };
  wave.onlostpointercapture=()=>anchor=null;
  $('fullRange').onclick=()=>{stashClip();range(0,len)};
  // Use the editor's own undo stack for the guided trim and fade shortcuts.
  $('clipScroll').insertAdjacentHTML('afterend','<div class="easyOnly quickTrim"><button id="clip15" class="subbtn">15 s clip</button><button id="clip30" class="subbtn">30 s clip</button><button id="softEdges" class="subbtn">Fade both ends</button></div>');
  for(const [id,seconds] of [['clip15',15],['clip30',30]]){
    $(id).onclick=()=>{
      const e=read(), start=clamp(e.start||0,0,Math.max(0,len-seconds));
      const end=Math.min(len,start+seconds);
      try{checkEdit({...e,start,end},len)}catch(err){$('editIssue').textContent=err.message;return}
      stashClip();range(start,end);
    };
  }
  $('softEdges').onclick=()=>{
    const e=read(), duration=durationAfterCuts(e);
    if(!Number.isFinite(duration)||duration<.05)return;
    stashClip();
    const fade=e.fadeIn||e.fadeOut?0:Math.min(1,Math.floor(duration*500)/1000);
    $('fadeIn').value=$('fadeOut').value=fade;
    draw();
  };
  $('cutRange').onclick=()=>{
    const {start,end}=read();
    const next=[...cuts,[start,end]].sort((a,b)=>a[0]-b[0]);
    try{checkEdit({start:0,end:len,cuts:next,fadeIn:0,fadeOut:0},len);stashClip();cuts=next;range(0,len)}
    catch(e){$('editIssue').textContent=e.message}
  };
  for(const id of ['clipStart','clipEnd','fadeIn','fadeOut','reverseClip','normalizeClip']){
    $(id).onfocus=()=>last=read();
    $(id).oninput=()=>{stashClip(last);draw();last=read()};
  }
  async function commit(e){
    try{stop();await applyEdit(e);dialog.close();toast(audioEdit?'Audio edits applied':'Original audio restored')}
    catch(err){if($('editIssue'))$('editIssue').textContent=err.message}
  }
  $('applyClip').onclick=()=>commit(read());$('resetClip').onclick=()=>commit(null);
  draw();
}
$('editAudio').onclick=editAudio;
const frequencies=['31','63','125','250','500','1k','2k','4k','8k','16k'];
function equalizer(){
  const bands=params.eq||Array(10).fill(0);
  function slider(id,title,v,max,unit){
    const min=unit==='dB'?-12:0;
    return '<label class="eqRow"><span>'+title+'</span><input type="range" id="'+id+'" value="'+v+'" min="'+min+'" max="'+max+'" step="'+(min?0.5:1)+'"><output>'+v+' '+unit+'</output></label>';
  }
  popup('Edit audio',editTabs(true)+'<p>10-band equalizer · ±12 dB</p><div id="eqBank">'+
    frequencies.map((f,i)=>slider('band'+i,f+' Hz',bands[i],12,'dB')).join('')+
    '<h3>Color</h3>'+slider('warmth','Warmth',params.warmth||0,100,'%')+slider('muffle','Low-pass',params.muffle||0,100,'%')+
    '<h3>Dynamics &amp; texture</h3>'+['compressor','limiter','distortion','chorus'].map(k=>slider(k,k[0].toUpperCase()+k.slice(1),params[k]||0,100,'%')).join('')+'</div>'+
    '<button class="primary full" id="eqDone">Done</button><button id="flat" class="subbtn full">Reset equalizer and color</button>');
  $('trimTab').onclick=editAudio;
  const values=Array.from($('eqBank').querySelectorAll('input'));
  let fresh=true;
  for(const el of values){
    el.oninput=()=>{
      if(fresh){stash();fresh=false}
      enabled=true;
      params={...params,eq:values.slice(0,10).map(k=>+k.value)};
      for(const el of values.slice(10)){
        if(+el.value)params[el.id]=+el.value;else delete params[el.id];
      }
      el.nextElementSibling.textContent=el.value+(el.id.startsWith('band')?' dB':' %');rail(el);update();
    };
    el.onchange=()=>fresh=true;rail(el);
  }
  $('flat').onclick=()=>{const {eq,warmth,muffle,compressor,limiter,distortion,chorus,...base}=params;setParams(base);equalizer()};
  $('eqDone').onclick=()=>dialog.close();
}


// Use source timestamps during export. The visual clip's audio never enters the mix.
async function loadMovie(url){
  const video=document.createElement('video');
  video.muted=video.defaultMuted=video.loop=video.playsInline=true;
  video.preload='auto';
  await new Promise((ok,no)=>{
    const timer=setTimeout(()=>done(false),20000);
    function done(good){
      clearTimeout(timer);
      video.onloadeddata=video.onerror=null;
      if(good&&video.videoWidth&&video.duration>0&&Number.isFinite(video.duration))ok();
      else{
        video.removeAttribute('src');video.load();
        no(Error('Cannot play this background. Try a local H.264 MP4 file.'));
      }
    }
    video.onloadeddata=()=>done(true);video.onerror=()=>done(false);
    video.src=url;video.load();
  });
  const preview=document.createElement('canvas');
  preview.width=160;preview.height=90;
  preview.getContext('2d').drawImage(video,0,0,160,90);
  return {url,video,poster:preview.toDataURL('image/jpeg',.8)};
}
function syncMovie(){
  const v=custom?.video;
  if(!v||visual!==7)return;
  if(locked||!deck.playing)v.pause();
  if(locked||!deck.buf||!v.duration)return;
  const t=deck.time/active().speed%v.duration;
  if(!v.seeking&&Math.abs(v.currentTime-t)>(deck.playing ? .22 : .025))v.currentTime=t;
  if(deck.playing&&v.paused&&!v.starting){
    v.starting=true;
    v.play().catch(()=>{}).finally(()=>v.starting=false);
  }
}
function seekFrame(v,t){
  if(v.readyState>=2&&!v.seeking&&Math.abs(v.currentTime-t)<.0001)return;
  return new Promise((ok,no)=>{
    const timer=setTimeout(failed,10000);
    function done(){
      clearTimeout(timer);
      v.removeEventListener('seeked',ready);v.removeEventListener('error',failed);
    }
    function ready(){done();ok()}
    function failed(){done();no(Error('Cannot read a frame from this background. Try another MP4.'))}
    v.addEventListener('seeked',ready);v.addEventListener('error',failed);
    v.currentTime=t;
  });
}

// Presets are plain effect values only. Never accept markup, URLs, track names or account data.
function presetFile(data){
  const invalid=()=>{throw Error('Choose a valid Drift preset file (.json).')};
  if(typeof data!=='string'||data.length>16384)invalid();
  let file;
  try{file=JSON.parse(data)}catch{invalid()}
  if(file?.type!=='DriftPreset'||file.version!==1||typeof file.name!=='string'||
    !file.name.trim()||file.name.length>42||/[\x00-\x1f\x7f]/.test(file.name))invalid();
  const p={},read=(n,min,max)=>{
    if(!Number.isFinite(n)||n<min||n>max)invalid();
    return n;
  };
  for(const [k,,,min,max] of defs)p[k]=read(file.p?.[k],min,max);
  for(const k of ['warmth','muffle','compressor','limiter','distortion','chorus'])if(file.p[k]!==undefined)p[k]=read(file.p[k],0,100);
  if(file.p.eq!==undefined){
    if(!Array.isArray(file.p.eq)||file.p.eq.length!==10)invalid();
    p.eq=file.p.eq.map(n=>read(n,-12,12));
  }
  return {type:'DriftPreset',version:1,name:file.name.trim(),p};
}
function presetActions(){
  inner.querySelector('h2').insertAdjacentHTML('afterend',
    '<div class="editPair fileActions"><button class="secondary" id="readPreset">Import file</button><button class="secondary" id="writePreset">Share current</button></div>');
  $('readPreset').onclick=async()=>{
    const data=await request('readPreset');
    if(data==null)return;
    const {name,p}=presetFile(data);
    popup('Import preset','<p>'+h(name)+' · '+p.speed.toFixed(2)+'× · '+p.pitch+' st</p>'+
      '<p>Apply these effects to the player. Use Save preset to keep a copy.</p>'+
      '<button class="primary full" id="usePreset">Apply effects</button><button class="subbtn full" id="backPresets">Back</button>');
    $('usePreset').onclick=()=>{setParams(p);dialog.close();toast('Applied “'+name+'”')};
    $('backPresets').onclick=showMine;
  };
  $('writePreset').onclick=()=>{
    popup('Share current preset','<p>Save your current effect settings as a JSON file. Audio, edits and account details stay private.</p>'+
      '<label class="field">Preset name<input id="shareName" type="text" maxlength="42" value="My mix"></label>'+
      '<button class="primary full" id="shareSave">Save preset file</button>');
    $('shareSave').onclick=async()=>{
      const name=$('shareName').value.trim();
      if(!name)return $('shareName').focus();
      const file=presetFile(JSON.stringify({type:'DriftPreset',version:1,name,p:params}));
      if(await request('writePreset',{data:JSON.stringify(file)})){
        dialog.close();toast('Preset file saved');
      }
    };
  };
}

function exportSize(){
  const t=$('template').value,n=+$('quality').value;
  if(t==='square')return [n,n];
  if(t==='custom'){
    const w=$('frameW').valueAsNumber,h=$('frameH').valueAsNumber;
    if(![w,h].every(n=>Number.isInteger(n)&&n%2===0&&n>=240&&n<=3840)||w*h>3840*2160)
      throw Error('Use even sides from 240 to 3840 pixels, up to 8,294,400 pixels total.');
    return [w,h];
  }
  return $('orientation').value==='portrait'?[n,n*16/9]:[n*16/9,n];
}
function videoSettings(){
  return '<div class="row"><strong>Template</strong><select id="template"><option value="youtube">YouTube · 16:9</option><option value="short">TikTok, Reels &amp; Shorts · 9:16</option><option value="square">Instagram · 1:1</option><option value="custom">Custom size</option></select></div>'+
    '<div class="editPair" id="frameDims" hidden><label class="field">Width<input type="number" id="frameW" value="1280" step="2"></label><label class="field">Height<input type="number" id="frameH" value="720" step="2"></label></div>'+
    '<div class="row"><strong>Layout</strong><select id="orientation" aria-label="Layout"><option value="landscape">Landscape · 16:9</option><option value="portrait">Portrait · 9:16</option></select></div>'+
    '<div class="row"><strong>Resolution</strong><select id="quality" aria-label="Resolution"></select></div>'+
    '<p class="hint" id="qualityHint"></p><p>Includes your visual, motion and dancer settings'+(spectrum?' and live spectrum':'')+'. Background videos loop silently.</p>';
}
function orientationOptions(){
  const layout=$('orientation'),size=$('quality');
  size.onchange=()=>{
    $('qualityHint').textContent=+size.value>1080?'High resolution needs more memory, free space and encoder support. Choose 720p on low-memory devices.':'';
  };
  const template=$('template');
  template.onchange=()=>{
    const manual=template.value==='custom',square=template.value==='square';
    layout.parentElement.hidden=manual||square;size.parentElement.hidden=manual;
    $('frameDims').hidden=!manual;layout.value=template.value==='short'?'portrait':'landscape';
    layout.onchange();
  };
  layout.onchange=()=>{
    if(!layout.parentElement.hidden)template.value=layout.value==='portrait'?'short':'youtube';
    const value=size.value||'720';
    size.innerHTML=[720,1080,1440,2160].map(n=>{
      const dims=template.value==='square'?[n,n]:[n*16/9,n];
      if(layout.value==='portrait')dims.reverse();
      return '<option value="'+n+'">'+dims.join(' × ')+(n===2160?' · 4K':'')+'</option>';
    }).join('');
    size.value=value;size.onchange();
  };
  layout.onchange();
}
function batchButton(){
  const items=queue.filter(t=>!t.demo);
  if(!native||items.length<2)return;
  inner.insertAdjacentHTML('beforeend','<button class="secondary full" id="batchOpen">Batch export</button>');
  $('batchOpen').onclick=()=>exportDialog(false,items);
}
function batchSelection(items){
  return '<p>Apply the same effects to each track. Trims, cuts and fades apply only to the current track. Save '+
    'one ZIP archive on this device.</p><div class="batchList">'+
    items.map((t,i)=>'<label><input type="checkbox" data-batch="'+i+'" '+(i<50?'checked':'')+'><span>'+h(t.name)+(t===queue[index]?' · current':'')+'</span></label>').join('')+
    '</div><p role="alert" id="batchIssue"></p>';
}
async function renderTrack(buf,p,kind,height,vertical,check,progress,outputSize,track,opt){
  const video=kind==='mp4'||kind==='webm';
  // Avoid an extra full-length stereo allocation when the unedited source is already the output.
  const bypass=buf.numberOfChannels===2&&Object.keys(p).every(k=>p[k]===neutral[k]||(!Object.hasOwn(neutral,k)&&(k==='eq'?!p.eq.some(Boolean):!p[k])));
  let mixed=bypass?buf:await renderMix(buf,p,x=>progress('Rendering effects',(video?20:63)*x));
  check();
  if(video&&native&&shouldRemember()&&mixed.duration>10){
    progress('Checking video inputs',20);
    opt={...opt,checkpoint:await exports27.identity(mixed,p,kind,opt,track,check)};
  }
  await sendPCM(mixed,async data=>{if(runningJob)await runningJob.step(check);check();return sendMedia('pcm',data)},
    x=>progress('Writing audio',video?20+6*x:63+28*x));
  check();
  const seconds=mixed.duration,map=video?analyze(mixed,v25.style==='scope'||v25.layers.some(l=>l.kind==='spectrum'&&l.style==='scope'&&!l.hide)):null;
  mixed=null;
  if(map)await renderVideo(map,seconds,height,check,x=>progress('Animating visuals',26+65*x),vertical,outputSize,track,opt);
  return seconds;
}
