'use strict';
// Local render jobs retain references and settings only, never paths or audio.
// A job always asks again for the destination after restarting the app.
let previewMode='auto', powerSave=false, hardwareMode='auto', runningJob=null;
function tunePreview(){
  previewMode=get('previewMode','auto');
  powerSave=get('powerSave',false);
  hardwareMode=get('hardwareMode','auto');
  compactMemory=previewMode==='low'||(previewMode==='auto'&&(navigator.deviceMemory||4)<=4);
  resize();last=0;
}
function performancePanel(){
  const select=(key,label,items,value)=>'<label class="row"><strong>'+label+'</strong><select id="'+key+'">'+items.map(([k,v])=>'<option value="'+k+'" '+(value===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
  return '<h3>Performance</h3>'+select('previewMode','Preview',[['auto','Automatic'],['low','Low memory'],['high','Full quality']],previewMode)+
    select('powerSave','Battery saver',[['no','Off'],['yes','On · 30 fps']],powerSave?'yes':'no')+
    select('hardwareMode','Video encoder',[['auto','Automatic'],['hardware','Prefer hardware'],['software','Software']],hardwareMode)+
    '<p class="hint">Automatic adjusts live preview resolution to available memory and frame rate. Exports keep your chosen quality.</p>'+
    (!mobile&&native?'<label class="row"><strong>Discord Rich Presence</strong><input type="checkbox" id="presence26" '+(get('presence',false)?'checked':'')+'></label><p class="hint">Shows “Remixing in Drift” while the app is open. Track names stay private.</p>':'')+
    '<label class="row"><strong>Export notifications</strong><input type="checkbox" id="notify26" '+(get('notifyExports',true)?'checked':'')+'></label>'+
    '<details><summary>Performance statistics &amp; storage</summary><p class="hint" style="white-space:pre-line" id="stats26"></p>'+
    '<button class="secondary full" id="clearCache26">Clear audio cache</button><button class="subbtn full" id="deleteChecks">Discard export checkpoints</button></details>';
}
function bindPerformance(){
  bindStats();
  if($('presence26'))$('presence26').onchange=async e=>{
    const on=e.target.checked;put('presence',on);
    if(!await request('presence',{enabled:on,client:discordApplicationId()}).catch(()=>false))toast('Open Discord and toggle presence again.');
  };
  for(const k of ['previewMode','hardwareMode','powerSave']){
    if($(k))$(k).onchange=()=>{put(k,k==='powerSave'?$(k).value==='yes':$(k).value);tunePreview()};
  }
}
function encodingControls(kind,batch){
  return (['webm','mp4'].includes(kind)?'<div class="editPair"><label class="field">Frame rate<select id="fps"><option>30</option><option>24</option><option>60</option></select></label>'+
    '<label class="field">Video bitrate<select id="videoKbps"><option value="0">Auto</option>'+[3000,5500,9500,18000,35000,50000].map(n=>'<option value="'+n+'">'+n/1000+' Mbps</option>').join('')+'</select></label></div>'+
    '<label class="row"><strong>Render profile</strong><select id="renderPolicy28"><option value="auto">Automatic</option><option value="efficient">Efficient · low memory</option><option value="fast">Fast · more memory</option></select></label>'+
    '<p class="hint">Changes how many frames Drift processes at once. Output quality stays the same.</p>':'')+
    (['mp3','mp4','m4a','webm'].includes(kind)?'<label class="row"><strong>Audio bitrate</strong><select id="audioKbps">'+[128,192,256,320].map(k=>'<option value="'+k+'" '+(k===(kind==='mp3'?320:256)?'selected':'')+'>'+k+' kbps</option>').join('')+'</select></label>':'')+
    (!batch?'<details class="clipRange"><summary>Export a shorter clip</summary><div class="editPair"><label class="field">From · source seconds<input type="number" id="fromSec" min="0" step=".01" value="0"></label><label class="field">To<input type="number" id="toSec" step=".01" value="'+deck.length+'"></label></div></details>':'')+
    '<p class="hint" id="estimate"></p>';
}
function outputOptions(){
  const rate=+$('fps')?.value||30;
  let size=null,videoKbps=0;
  if($('quality')){
    size=exportSize();
    const unit=Math.max(Math.min(...size),Math.max(...size)*9/16);
    videoKbps=+$('videoKbps')?.value||Math.round((unit>=2160?35000:unit>=1440?18000:unit>=1080?9500:5500)*(rate===60?1.5:1));
  }
  const start=$('fromSec')?.valueAsNumber??0,end=$('toSec')?.valueAsNumber??deck.length;
  if(!Number.isFinite(start+end)||start<0||end>deck.length+.001||end-start<.05)throw Error('Choose at least 0.05 seconds inside this track.');
  const opt={fps:rate,videoKbps,audioKbps:+$('audioKbps')?.value||0,size,start,end};
  if(size&&$('renderPolicy28').value!=='auto')opt.renderPolicy=$('renderPolicy28').value;
  return opt;
}
function estimateBytes(kind,opt,secs){
  return Math.ceil(secs*(kind==='wav'?176400:kind==='flac'?120000:125*(opt.videoKbps+opt.audioKbps)));
}
function updateEstimate(){
  if(!$('estimate'))return;
  try{
    const opt=outputOptions(),sec=renderLength({duration:opt.end-opt.start},active());
    const output=estimateBytes(format,opt,sec)/1048576;
    let working=0;
    $('estimate').textContent='About '+output.toFixed(1)+' MB · '+time(sec)+(inner.querySelector('[data-batch]')?' per similar track':'')+'. Temporary files need additional space.';
    if(opt.size&&(format==='webm'||hardwareMode==='software'||!window.VideoEncoder)){
      const temp=Math.ceil(sec*opt.fps*opt.size[0]*opt.size[1]*.1/1048576);
      working=temp;
      $('estimate').textContent+=' Software rendering may need around '+temp+' MB for temporary frames, depending on visual detail.';
    }
    if(renderStats.space>0&&output+working+256>renderStats.space)
      $('estimate').textContent+=' Storage is tight. Free some space or choose a shorter range.';
    if(native&&opt.size&&sec>10)$('estimate').textContent+=shouldRemember()?
      ' Video progress saves every 8 seconds. Export the same mix, visuals and settings to resume. Checkpoints expire in 7 days.':
      ' Turn on playback restoration to save video progress.';
  }catch(err){$('estimate').textContent=err.message}
}
async function capacity(kind,opt,seconds,recovery=false){
  const free=await request('freeSpace');
  const need=estimateBytes(kind,opt,seconds)*(recovery?3:2)+seconds*176400+20*1048576;
  if(typeof free==='number'&&free>0&&free<need)throw Error('Temporary storage is low. Free at least '+Math.ceil((need-free)/1048576)+' MB or choose a shorter clip.');
}
function jobControl(length=deck.length/active().speed){
  let paused=false,started=performance.now(),elapsed=0,wake,reason='';
  const button=$('pauseJob');
  function resume(){
    if(!paused)return;
    started=performance.now();paused=false;reason='';button.textContent='Pause';
    $('remaining').textContent='Continuing export…';
    wake?.();wake=null;
  }
  function pause(message='Paused'){
    reason=message;
    if(!paused)elapsed+=performance.now()-started;
    paused=true;button.textContent='Resume';
    $('remaining').textContent=wake?reason:reason==='Paused'?'Pausing at the next render step…':reason;
  }
  button.onclick=()=>{
    if(paused)resume();else pause();
    control.changed?.(paused);
  };
  const control={pause,resume,get paused(){return paused},async step(check){
    check();
    while(paused){
      $('remaining').textContent=reason;
      await new Promise(resolve=>{wake=resolve});check();
    }
  },status(n){
    if(paused||n<2||!$('remaining'))return;
    const sec=Math.min(359999,Math.ceil((elapsed+performance.now()-started)*(100-n)/n/1000));
    const rate=(length*10*n/Math.max(1,elapsed+performance.now()-started)).toFixed(2);
    $('remaining').textContent=n>=92?'Finishing…':'About '+time(sec)+' left · ~'+rate+'× real time';
  }};
  return control;
}
const jobs=()=>get(exports27.storage('renderQueue'),[]).slice(0,10);
const saveJobs=list=>put(exports27.storage('renderQueue'),list);
function dropJob(id){
  for(const file of jobs().find(x=>x.id===id)?.done||[])if(file&&native)request('forgetExport',{file}).catch(()=>{});
  saveJobs(jobs().filter(x=>x.id!==id));
}
function queueSettings(selected,options){
  return {id:Date.now(),sources:selected.map(t=>({name:t.name,index:queue.indexOf(t)})),kind:format,fields:exports27.captureFields(),options};
}
function canRememberExports(selected){
  return selected.every(t=>t&&queue.slice(0,50).includes(t)&&(t.demo||Number.isInteger(t.key)));
}
function addJob(batch){
  if(!shouldRemember())return toast('Enable playback restoration to remember exports');
  const selected=batch?[...inner.querySelectorAll('[data-batch]:checked')].map(b=>batch[+b.dataset.batch]):[queue[index]];
  if(batch&&(selected.length<2||selected.length>50))throw Error('Select 2 to 50 tracks.');
  const items=jobs();
  if(items.length>=10)throw Error('Remove a queued job before adding another.');
  if(!canRememberExports(selected))throw Error('Keep each source in the first 50 queue positions.');
  items.push(queueSettings(selected,outputOptions()));
  saveJobs(items);renderQueue();
}
function renderQueue(){
  const list=jobs();
  const available=j=>j.sources.every(s=>queue[s.index]?.name===s.name);
  popup('Export queue','<p>Run selected jobs in order and save one ZIP. Each job uses the current mix and visuals. Reopen the same project and tracks to reuse verified files and video segments.</p>'+
    (list.length?'<button class="primary full" id="runAll">Run all</button>':'')+
    list.map((j,i)=>'<section class="queue27"><label><input type="checkbox" data-select27="'+i+'" '+(available(j)?'checked':'disabled')+'>'+
      '<strong>'+h(j.sources[0].name)+' · '+h(j.kind.toUpperCase())+(j.sources.length>1?' × '+j.sources.length:'')+'</strong></label>'+
      '<small>'+(available(j)?(j.done?.filter(Boolean).length||0)+' of '+j.sources.length+' saved locally':'Reopen missing sources or create a new job.')+'</small>'+
      '<div><button class="secondary" data-up27="'+i+'" aria-label="Move up" '+(!i?'disabled':'')+'>↑</button>'+
      '<button class="secondary" data-down27="'+i+'" aria-label="Move down" '+(i===list.length-1?'disabled':'')+'>↓</button>'+
      '<button class="subbtn" data-run="'+i+'">Open</button><button class="subbtn" data-drop="'+i+'">Remove</button></div></section>').join('')+
    '<button class="secondary full" id="newExport">New export</button>'+exports27.history());
  if($('runAll')){
    const selected=()=>[...inner.querySelectorAll('[data-select27]:checked')].map(b=>list[b.dataset.select27]);
    const refresh=()=>{
      const items=selected(),n=items.reduce((sum,item)=>sum+item.sources.length,0);
      $('runAll').textContent=(items.length===list.length?'Run all':'Run selected')+' · '+n+(n===1?' output':' outputs');
      $('runAll').disabled=!n;
    };
    inner.querySelectorAll('[data-select27]').forEach(b=>b.onchange=refresh);
    $('runAll').onclick=()=>runQueue(selected());refresh();
  }
  if($('clearHistory27'))$('clearHistory27').onclick=()=>{put(exports27.storage('exportHistory'),[]);renderQueue()};
  $('newExport').onclick=()=>exportDialog();
  function move(i,d){
    const checked=new Set([...inner.querySelectorAll('[data-select27]:checked')].map(b=>list[b.dataset.select27].id));
    list.splice(i+d,0,list.splice(i,1)[0]);saveJobs(list);renderQueue();
    for(const b of inner.querySelectorAll('[data-select27]'))b.checked=checked.has(list[b.dataset.select27].id);
    inner.querySelector('[data-select27]').onchange();
  }
  inner.querySelectorAll('[data-up27]').forEach(b=>b.onclick=()=>move(+b.dataset.up27,-1));
  inner.querySelectorAll('[data-down27]').forEach(b=>b.onclick=()=>move(+b.dataset.down27,1));
  inner.querySelectorAll('[data-drop]').forEach(b=>b.onclick=()=>{dropJob(list[b.dataset.drop].id);renderQueue()});
  inner.querySelectorAll('[data-run]').forEach(b=>b.onclick=async()=>{
    const job=list[b.dataset.run];
    if(!available(job))return toast('A source is missing. Open it again and create a new job.');
    const sources=job.sources.map(s=>queue[s.index]);
    if(sources.length===1&&queue[index]!==sources[0]&&!await loadTrack(queue.indexOf(sources[0])))return;
    format=job.kind;exportDialog(false,sources.length>1?sources:null,job.id);
    exports27.applyFields(job.fields);
  });
}
document.addEventListener('DOMContentLoaded',()=>{tunePreview();setInterval(()=>{if(!document.hidden&&!locked&&!loading)saveListening()},4000)},{once:true});
