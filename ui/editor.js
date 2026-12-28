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
  if(count===src.length&&!e.fadeIn&&!e.fadeOut)return src;
  const dst=deck.ctx.createBuffer(src.numberOfChannels,count,src.sampleRate);
  const fi=sample(e.fadeIn),fo=sample(e.fadeOut);
  for(let ch=0;ch<src.numberOfChannels;ch++){
    const input=src.getChannelData(ch),output=dst.getChannelData(ch);
    let at=0;
    for(const [a,b] of spans){
      output.set(input.subarray(a,b),at);
      at+=b-a;
    }
    for(let i=0;i<fi;i++)output[i]*=i/Math.max(1,fi-1);
    for(let i=0;i<fo;i++)output[count-1-i]*=i/Math.max(1,fo-1);
  }
  return dst;
}
async function applyEdit(edit){
  if(loading||locked||!deck.buf)throw Error('Wait for the current track to finish loading.');
  const src=editSource||deck.buf,buffer=editedBuffer(src,edit);
  busy(true);
  try{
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
  popup('Edit audio',editTabs()+'<div class="clipHeader"><strong id="clipDuration"></strong><span>Source seconds</span></div>'+
    '<canvas id="clipWave" width="800" height="148" aria-label="Original waveform. Drag to select a range."></canvas>'+
    '<div class="editPair">'+number('clipStart','From',initial.start)+number('clipEnd','To',initial.end)+'</div>'+
    '<div class="editPair"><button id="cutRange" class="secondary">Cut selection</button><button id="fullRange" class="secondary">Select all</button></div>'+
    '<div id="cuts"></div><div class="editPair">'+number('fadeIn','Fade in',initial.fadeIn)+number('fadeOut','Fade out',initial.fadeOut)+'</div>'+
    '<p class="hint">Apply keeps the selected range and removes listed cuts. Fades apply to the remaining audio. Your source file stays unchanged.</p>'+
    '<p id="editIssue" role="alert"></p><button id="applyClip" class="primary full">Apply edits</button><button id="resetClip" class="subbtn full">Restore original audio</button>');
  $('equalizerTab').onclick=equalizer;
  const wave=$('clipWave'),c=wave.getContext('2d'),data=src.getChannelData(0);
  const peaks=new Float32Array(200);
  for(let i=0;i<data.length;i+=Math.max(1,Math.floor(data.length/80000))){
    const k=Math.floor(i*peaks.length/data.length);peaks[k]=Math.max(peaks[k],Math.abs(data[i]));
  }
  function read(){
    return {start:$('clipStart').valueAsNumber,end:$('clipEnd').valueAsNumber===Math.round(len*1000)/1000?len:$('clipEnd').valueAsNumber,
      fadeIn:$('fadeIn').valueAsNumber,fadeOut:$('fadeOut').valueAsNumber,cuts};
  }
  function draw(){
    const e=read();
    c.clearRect(0,0,800,148);c.fillStyle='#302545';c.fillRect(e.start*800/len,0,(e.end-e.start)*800/len,148);
    peaks.forEach((v,i)=>{
      const t=i*len/peaks.length;
      c.fillStyle=cuts.some(([a,b])=>t>=a&&t<b)?'#f28da7':t>=e.start&&t<=e.end?'#c2a5ff':'#575360';
      c.fillRect(i*4,73-66*v,2.8,2+132*v);
    });
    c.fillStyle='#ecdbff';for(const edge of [e.start,e.end])c.fillRect(clamp(edge/len*800,0,796),0,4,148);
    $('cuts').innerHTML=cuts.map(([a,b],i)=>'<button class="subbtn" data-cut="'+i+'">Undo cut · '+a+'–'+b+' s ×</button>').join('');
    $('cuts').querySelectorAll('button').forEach(b=>b.onclick=()=>{cuts.splice(+b.dataset.cut,1);draw()});
    $('clipDuration').textContent=Math.max(0,durationAfterCuts(e)||0).toFixed(2)+' s kept';
    $('editIssue').textContent='';
    try{checkEdit(e,len);$('applyClip').disabled=false}catch(err){$('editIssue').textContent=err.message;$('applyClip').disabled=true}
  }
  function range(a,b){$('clipStart').value=Math.round(a*1000)/1000;$('clipEnd').value=Math.round(b*1000)/1000;draw()}
  let anchor;
  const point=e=>{const rect=wave.getBoundingClientRect();return len*clamp((e.clientX-rect.left)/rect.width,0,1)};
  wave.onpointerdown=e=>{wave.setPointerCapture(e.pointerId);anchor=point(e)};
  wave.onpointermove=e=>{if(anchor!=null)range(Math.min(anchor,point(e)),Math.max(anchor,point(e)))};
  wave.onlostpointercapture=()=>anchor=null;
  $('fullRange').onclick=()=>range(0,len);
  $('cutRange').onclick=()=>{
    const {start,end}=read();
    const next=[...cuts,[start,end]].sort((a,b)=>a[0]-b[0]);
    try{checkEdit({start:0,end:len,cuts:next,fadeIn:0,fadeOut:0},len);cuts=next;range(0,len)}
    catch(e){$('editIssue').textContent=e.message}
  };
  for(const id of ['clipStart','clipEnd','fadeIn','fadeOut'])$(id).oninput=draw;
  async function commit(e){
    try{await applyEdit(e);dialog.close();toast(audioEdit?'Audio edits applied':'Original audio restored')}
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
    '<h3>Color</h3>'+slider('warmth','Warmth',params.warmth||0,100,'%')+slider('muffle','Low-pass',params.muffle||0,100,'%')+'</div>'+
    '<button class="primary full" id="eqDone">Done</button><button id="flat" class="subbtn full">Reset equalizer and color</button>');
  $('trimTab').onclick=editAudio;
  const values=Array.from($('eqBank').querySelectorAll('input'));
  let fresh=true;
  for(const el of values){
    el.oninput=()=>{
      if(fresh){stash();fresh=false}
      enabled=true;
      params={...params,eq:values.slice(0,10).map(k=>+k.value),warmth:+$('warmth').value,muffle:+$('muffle').value};
      el.nextElementSibling.textContent=el.value+(el.id.startsWith('band')?' dB':' %');rail(el);update();
    };
    el.onchange=()=>fresh=true;rail(el);
  }
  $('flat').onclick=()=>{const {eq,warmth,muffle,...base}=params;setParams(base);equalizer()};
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
  for(const k of ['warmth','muffle'])if(file.p[k]!==undefined)p[k]=read(file.p[k],0,100);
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

function videoSettings(){
  return '<div class="row"><strong>Layout</strong><select id="orientation" aria-label="Layout"><option value="landscape">Landscape · 16:9</option><option value="portrait">Portrait · 9:16</option></select></div>'+
    '<div class="row"><strong>Resolution</strong><select id="quality" aria-label="Resolution"></select></div>'+
    '<p class="hint" id="qualityHint"></p><p>Includes your visual, motion and dancer settings'+(spectrum?' and live spectrum':'')+'. Background videos loop silently.</p>';
}
function orientationOptions(){
  const layout=$('orientation'),size=$('quality');
  size.onchange=()=>{
    $('qualityHint').textContent=+size.value>1080?'High resolution needs more memory, free space and encoder support. Choose 720p on low-memory devices.':'';
  };
  layout.onchange=()=>{
    const value=size.value||'720';
    size.innerHTML=[720,1080,1440,2160].map(n=>{
      const dims=[n*16/9,n];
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
    (ios?'the files together in Files':'one ZIP archive')+' on this device.</p><div class="batchList">'+
    items.map((t,i)=>'<label><input type="checkbox" data-batch="'+i+'" '+(i<50?'checked':'')+'><span>'+h(t.name)+(t===queue[index]?' · current':'')+'</span></label>').join('')+
    '</div><p role="alert" id="batchIssue"></p>';
}
async function renderTrack(buf,p,kind,height,vertical,check,progress){
  const video=kind==='mp4';
  let mixed=await renderMix(buf,p,x=>progress('Rendering effects',(video?20:63)*x));
  check();
  await sendPCM(mixed,data=>{check();return sendMedia('pcm',data)},
    x=>progress('Writing audio',video?20+6*x:63+28*x));
  check();
  const seconds=mixed.duration,map=video?analyze(mixed):null;
  mixed=null;
  if(map)await renderVideo(map,seconds,height,check,x=>progress('Animating visuals',26+65*x),vertical);
  return seconds;
}
