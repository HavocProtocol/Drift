"use strict";
// The browser only sees queue indices. Bookmarks/paths stay in each native host.
let repeatMode=get('repeatMode','off'),randomOrder=get('shuffle',false);
let recently=[],abRange=null,sleepHandle=0,sleepUntil=0,prepared=null,priming=null;
let lastOrder='',lastPosition='',restoringList=true,shufflePick=null;
const shouldRemember=()=>get(mobile?'reopen':'sessionResume',true);
function nextIndex(delta){
  if(!queue.length)return -1;
  if(randomOrder&&queue.length>1){
    if(delta<0&&recently[1]&&queue.includes(recently[1]))return queue.indexOf(recently[1]);
    if(!shufflePick||shufflePick===queue[index]||!queue.includes(shufflePick))
      shufflePick=queue[(index+1+Math.floor(Math.random()*(queue.length-1)))%queue.length];
    return queue.indexOf(shufflePick);
  }
  const i=index+delta;
  return queue[i]?i:repeatMode==='all'?(i+queue.length)%queue.length:-1;
}
function clearLoopPoints(){abRange=null}
function setLoopPoints(a,b){
  if(![a,b].every(Number.isFinite)||a<0||b>deck.length+.001||b-a<.05)return false;
  setRepeat('off');abRange=[a,Math.min(b,deck.length)];deck.seek(a);transport();return true;
}
function setRepeat(mode){
  cancelNext();clearLoopPoints();
  repeatMode=mode;put('repeatMode',mode);deck.repeat(mode==='one');transport();
}
function updateQueueUI(){
  for(const [id,d] of [['prevTrack',-1],['nextTrack',1]])$(id).disabled=loading||locked||nextIndex(d)<0;
  const title=abRange?'A–B loop':repeatMode==='all'?'Repeat all':repeatMode==='one'?'Repeat one':'Repeat off';
  controlHint($('loop'),title,' (L)');
  $('loop').classList.toggle('on',repeatMode!=='off'||!!abRange);
  $('loop').setAttribute('aria-pressed',repeatMode!=='off'||!!abRange);
  $('loop').dataset.mode=abRange?'AB':repeatMode==='one'?'1':'';
}
function setSleep(minutes){
  clearTimeout(sleepHandle);
  sleepUntil=minutes?performance.now()+minutes*60000:0;
  if(minutes)sleepHandle=setTimeout(checkSleep,minutes*60000+5);
}
function checkSleep(){
  if(!sleepUntil||performance.now()<sleepUntil)return;
  sleepUntil=0;playAfterLoad=false;deck.pause();libraryPlayer?.el.pause();transport();toast('Sleep timer ended');
}
function reorderTrack(from,to){
  if(!queue[from]||!queue[to]||from===to||locked||loading)return;
  const current=queue[index],before=queue.slice();cancelNext();
  queue.splice(to,0,queue.splice(from,1)[0]);index=queue.indexOf(current);
  remapSources(before);transport();
}
// Local jobs and drafts store queue positions, never native paths. Map by object
// identity while both orders are available. A removed source stays unavailable,
// even if another track with the same display name takes its former position.
function remapSources(before){
  if(!shouldRemember())return;
  function locate(i,name){
    const track=before[i];
    return track&&track.name===name?queue.indexOf(track):-1;
  }
  const draft=get('layerDraft',null);
  if(Array.isArray(draft?.ids)&&Array.isArray(draft.names)){
    draft.ids=draft.ids.map((i,k)=>locate(i,draft.names[k]));
    put('layerDraft',draft);
  }
  const list=jobs();
  for(const job of list)for(const source of job.sources)source.index=locate(source.index,source.name);
  if(list.length)saveJobs(list);
}
function saveListening(){
  if(restoringList||!queue[index]||!shouldRemember()||loading)return;
  const items=queue.slice(0,50);
  if(!items.includes(queue[index]))items[49]=queue[index];
  const order=items.map(t=>t.demo?-1:Number.isInteger(t.key)?t.key:-2);
  const id=order.join(',');
  if(id!==lastOrder){
    lastOrder=id;
    if(native)request('saveQueue',{data:JSON.stringify(order)}).catch(()=>{lastOrder=''});
  }
  const state={order,sections:media27.ranges(items),selected:items.indexOf(queue[index]),position:Math.floor(deck.time*10)/10,
    p:params,enabled,edit:audioEdit,recent:recently.map(t=>items.indexOf(t)).filter(n=>n>=0)};
  const mix=arrangements.get(queue[index]);
  if(mix){
    const ids=mix.refs.map(t=>items.indexOf(t));
    if(ids.every(i=>i>=0&&order[i]!==-2)){
      state.mix={ids,names:mix.refs.map(t=>t.name),clips:mix.clips,markers:mix.markers,mixer:mix.mixer,edit:mix.edit};
    }else state.edit=null;
  }
  const serialized=JSON.stringify(state);
  if(serialized!==lastPosition){
    lastPosition=serialized;
    try{put('listening',state)}catch{}
  }
}
function forgetListening(){
  lastOrder=lastPosition='';put('listening',null);saveJobs([]);put(exports27.storage('exportHistory'),[]);put(exports27.storage('unfinished28'),null);post('clearExports');put('layerDraft',null);put('composition',null);recently=[];
  if(native)request('saveQueue',{data:'[]'}).catch(()=>{});
}
async function resumeListening(){
  const s=shouldRemember()&&get('listening',null);
  try{
    if(s&&native&&Array.isArray(s.order)&&s.order.length<=50){
      const tracks=await request('readQueue').catch(()=>null);
      if(Array.isArray(tracks)&&tracks.length===s.order.length){
        const demo=queue[0],items=media27.restore(tracks.map((t,i)=>s.order[i]===-1?demo:t),s.sections);
        const selected=items[s.selected];
        if(selected){
          queue=items.filter(Boolean);
          if(queue.length!==items.length)remapSources(items);
          recently=(s.recent||[]).map(i=>items[i]).filter(Boolean);
          if(await loadTrack(queue.indexOf(selected),false,true)){
            try{
              let recovered=true;
              if(s.mix){
                // If the OS kills the app during a large bounce, do not
                // re-enter the same render on every subsequent startup.
                put('listening',{...s,mix:null,position:0,edit:s.mix.edit});
                try{await recoverMix25(s.mix,items)}
                catch{recovered=false;toast('Mix could not reopen. Check the original sources in Multitrack.')}
              }
              if(recovered&&s.edit)await applyEdit(s.edit);
              setParams(presetFile(JSON.stringify({type:'DriftPreset',version:1,name:'Last',p:s.p})).p);
              enabled=s.enabled!==false;update();
              if(recovered&&s.position>0&&s.position<deck.length-.1)deck.seek(s.position);
              transport();
            }catch{toast('Some settings could not be restored')}
            return;
          }
          queue=[demo];recently=[];
        }
      }
    }
    if(mobile)await restoreTrack();else await loadTrack(0);
  }finally{
    restoringList=false;
    ready29();
    setRepeat(repeatMode);
    saveListening();
  }
}
function trackChanged(track){
  clearLoopPoints();shufflePick=null;abRange=null;
  recently=[track,...recently.filter(x=>x!==track)].slice(0,15);
  $('title').textContent=track.title||track.name;$('title').title=$('title').textContent;
  $('artist').textContent=track.artist||(track.demo?'Demo track':'Local track');
  coverArt=null;$('artThumb').hidden=true;
  stream28.show(track);
  if(!track.demo&&!track.continue28)loadTags(track).catch(()=>{});
  if(mobile&&!restoringList&&shouldRemember())rememberTrack(track);
}
function readTags(bytes){
  const tag={},str=(a,b)=>String.fromCharCode(...bytes.subarray(a,b));
  if(str(0,3)!=='ID3'||![3,4].includes(bytes[3]))return tag;
  function size(at,sync){
    let n=0;for(let j=0;j<4;j++)n=n*(sync?128:256)+bytes[at+j];return n;
  }
  const end=Math.min(10+size(6,true),bytes.length);
  for(let i=10;i+10<=end;){
    const key=str(i,i+4),len=size(i+4,bytes[3]===4);
    i+=10;
    if(!len||i+len>end)break;
    const data=bytes.subarray(i,i+len);i+=len;
    if(['TIT2','TPE1','TALB'].includes(key)&&len<2048){
      const encoding=['windows-1252','utf-16','utf-16be','utf-8'][data[0]];
      if(encoding)tag[{TIT2:'title',TPE1:'artist',TALB:'album'}[key]]=new TextDecoder(encoding).decode(data.subarray(1)).replace(/\0/g,'').trim().slice(0,160);
    }else if(key==='APIC'){
      let n=data.indexOf(0,1)+2;
      if(n<3)continue;
      if(data[0]===1||data[0]===2){while(n+1<len&&(data[n]||data[n+1]))n+=2;n+=2}
      else n=data.indexOf(0,n)+1;
      if(n&&((data[n]===255&&data[n+1]===216)||(data[n]===137&&data[n+1]===80)))
        tag.art=data.subarray(n);
    }
  }
  return tag;
}
let coverArt=null,coverURL=null;
async function loadTags(t){
  if(!['MP3','AAC','AIFF','AIF'].includes(t.format))return;
  let bytes;
  if(t.file)bytes=new Uint8Array(await t.file.slice(0,1572864).arrayBuffer());
  else if(native&&Number.isInteger(t.key)){
    const data=await request('tagBytes',{key:t.key});if(!data)return;
    bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  }else return;
  if(queue[index]!==t)return;
  const {art,...info}=readTags(bytes);Object.assign(t,info);
  if(info.title)$('title').textContent=$('title').title=info.title;
  if(info.artist)$('artist').textContent=[info.artist,info.album].filter(Boolean).join(' · ');
  if(art){
    const blob=new Blob([art],{type:art[0]===255?'image/jpeg':'image/png'});
    const url=URL.createObjectURL(blob);
    const img=new Image();img.src=url;img.driftCover=blob;
    try{await img.decode()}catch{URL.revokeObjectURL(url);return}
    if(queue[index]!==t){URL.revokeObjectURL(url);return}
    if(coverURL)URL.revokeObjectURL(coverURL);
    coverURL=url;coverArt=img;
    $('artThumb').src=url;$('artThumb').hidden=false;
  }
}
function cancelNext(){
  priming=null;
  const next=prepared;if(!next)return;
  prepared=null;
  next.player.pause();next.player.stretch?.port.close();
  if(deck.fader){
    deck.fader.gain.cancelScheduledValues(deck.ctx.currentTime);
    glide(deck.ctx,deck.fader.gain,1);
  }
}
async function scheduleNext(track,buffer,fade,token={}){
  if(prepared||!deck.playing)return;
  priming=token;
  const voice=new Deck(deck);voice.set(active());
  const [map]=await Promise.all([backgroundMap(buffer),voice.load(buffer)]);
  if(priming!==token||!deck.playing||deck.loop||abRange||locked){
    voice.stretch.port.close();return;
  }
  const now=deck.ctx.currentTime,end=now+(deck.length-deck.time)/deck.p.speed;
  const overlap=Math.min(fade,Math.max(0,end-now-.02),buffer.duration/voice.p.speed/2);
  const at=end-overlap;
  voice.play(at);
  const f=voice.fader.gain;
  f.cancelScheduledValues(now);f.setValueAtTime(overlap?0:1,now);
  if(overlap){
    f.setValueAtTime(0,at);f.linearRampToValueAtTime(1,end);
    deck.fader.gain.setValueAtTime(1,at);deck.fader.gain.linearRampToValueAtTime(0,end);
  }
  prepared={track,player:voice,end,map};
}
function automaticAdvance(){
  if(abRange&&deck.time>=abRange[1])deck.seek(abRange[0]);
  if(deck.loop||abRange||locked||loading)return;
  if(prepared&&deck.ctx.currentTime>=prepared.end){
    const {track,player,map}=prepared;
    prepared=priming=null;
    deck.pause();deck.stretch?.port.close();
    if(typeof projects26!=='undefined')projects26.depart?.();
    arrangements.delete(queue[index]);Object.assign(deck,player);
    if(!stream28.install(track))index=queue.indexOf(track);
    beatMap=map;
    editSource=audioEdit=null;$('editAudio').classList.remove('edited');
    $('format').textContent=track.format;trackChanged(track);drawWave();transport();
    return;
  }
  if(stream28.prepare())return;
  const target=nextIndex(1),fade=get('crossfade',0);
  if(target<0||priming||prepared||!get('gapless',true)||deck.length<2||
     (deck.length-deck.time)/deck.p.speed>fade+5)return;
  // Bound the overlap on memory-constrained devices. Long files use normal advance.
  if(deck.length*SR*16>renderStats.budget*1048576||compactMemory&&deck.length>(previewMode==="low"?90:300))return;
  const t=queue[target],token=priming={};
  decodeTrack(t).then(buffer=>{
    if(priming===token)return scheduleNext(t,buffer,fade,token);
  }).catch(()=>{ /* normal end-of-track fallback */ });
}
function jumpTrack(delta){
  if(dialog.open&&($('layers25')||$('composer')))return;
  const n=nextIndex(delta);
  if(n>=0&&!loading&&!locked)return loadTrack(n,deck.playing);
}
function queueTools(){
  if(native){
    $('more').insertAdjacentHTML('afterend','<button class="subbtn full" id="openSection27">Open a section of a long recording</button>');
    $('openSection27').onclick=media27.openSection;
    $('openSection27').insertAdjacentHTML('afterend','<button class="secondary full" id="recording29">Edit a full recording</button>');
    $('recording29').onclick=recording29.open;
  }
  const controls='<div class="editPair"><button class="secondary" id="shuffleTracks" aria-pressed="'+randomOrder+'">Shuffle '+(randomOrder?'on':'off')+'</button><button class="secondary" id="playOptions">Playback settings</button></div>';
  inner.querySelector('h2').insertAdjacentHTML('afterend',controls);
  $('shuffleTracks').onclick=()=>{randomOrder=!randomOrder;shufflePick=null;cancelNext();put('shuffle',randomOrder);showQueue();updateQueueUI()};
  $('playOptions').onclick=playOptions;
  for(const b of inner.querySelectorAll('[data-track]')){
    const i=+b.dataset.track,row=b.closest('.row');
    row.draggable=true;
    row.ondragstart=e=>{e.dataTransfer.setData('text/x-drift',String(i))};
    row.ondragover=e=>e.preventDefault();
    row.ondrop=e=>{
      e.preventDefault();e.stopPropagation();const from=e.dataTransfer.getData('text/x-drift');
      if(from!==''){reorderTrack(+from,i);showQueue()}
    };
    for(const d of [-1,1]){
      const btn=document.createElement('button');btn.className='moveTrack';btn.disabled=!queue[i+d];
      btn.textContent=d<0?'↑':'↓';btn.title=d<0?'Move up':'Move down';
      btn.onclick=()=>{reorderTrack(i,i+d);showQueue()};row.append(btn);
    }
  }
  const history=recently.filter(t=>queue.includes(t));
  if(history.length){
    inner.insertAdjacentHTML('beforeend','<h3>Recently played</h3>'+history.map((t,i)=>'<button class="historyItem" data-recent="'+i+'">'+h(t.title||t.name)+'</button>').join(''));
    inner.querySelectorAll('[data-recent]').forEach(b=>b.onclick=()=>{dialog.close();loadTrack(queue.indexOf(history[+b.dataset.recent]),true)});
  }
}
function playOptions(){
  const point=(name,label,v)=>'<label class="field">'+label+'<input id="'+name+'" type="number" min="0" step=".01" value="'+v.toFixed(2)+'"></label>';
  popup('Playback settings','<div class="row"><strong>Repeat</strong><select id="repeatMode"><option value="off">Off</option><option value="one">One</option><option value="all">All</option></select></div>'+
    '<div class="row"><strong>Transition</strong><select id="transition"><option value="-1">Standard</option><option value="0">Gapless</option>'+[1,2,3,5,8].map(n=>'<option value="'+n+'">'+n+' s crossfade</option>').join('')+'</select></div>'+
    '<p class="hint">Long tracks may use standard playback to conserve memory.</p>'+
    '<div class="row"><strong>Sleep timer</strong><select id="sleep"><option value="">'+(sleepUntil?'Keep · '+Math.ceil((sleepUntil-performance.now())/60000)+' min':'Off')+'</option>'+[5,10,15,30,45,60,90,0].map(n=>'<option value="'+n+'">'+(n?n+' min':'Cancel timer')+'</option>').join('')+'</select></div>'+
    '<h3>Loop a section · source seconds</h3><div class="editPair">'+point('loopFrom','A',abRange?.[0]??deck.time)+point('loopTo','B',abRange?.[1]??deck.length)+'</div>'+
    '<button class="secondary full" id="loopAB">'+(abRange?'Clear loop':'Loop selection')+'</button><p id="loopError" role="alert"></p><button class="primary full" id="playDone">Done</button>');
  $('repeatMode').value=repeatMode;
  $('repeatMode').onchange=e=>setRepeat(e.target.value);
  $('transition').value=get('gapless',true)?get('crossfade',0):-1;
  $('transition').onchange=e=>{cancelNext();put('gapless',+e.target.value>=0);put('crossfade',Math.max(0,+e.target.value))};
  $('sleep').onchange=e=>{if(e.target.value!=='')setSleep(+e.target.value)};
  $('loopAB').onclick=()=>{
    if(abRange)clearLoopPoints();
    else if(!setLoopPoints($('loopFrom').valueAsNumber,Math.min(deck.length,$('loopTo').valueAsNumber))){
      $('loopError').textContent='Choose a valid range of at least 0.05 seconds.';return;
    }
    transport();dialog.close();
  };
  $('playDone').onclick=showQueue;
}
$('prevTrack').onclick=()=>jumpTrack(-1);$('nextTrack').onclick=()=>jumpTrack(1);
$('loop').onclick=()=>setRepeat(abRange?'off':repeatMode==='off'?'one':repeatMode==='one'?'all':'off');
setInterval(()=>{checkSleep();if(deck.playing)saveListening()},1500);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveListening();else checkSleep()});
window.addEventListener('pagehide',saveListening);
window.addEventListener('DOMContentLoaded',resumeListening,{once:true});
