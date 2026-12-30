"use strict";
// Synced data is scoped to the native account. Files and credentials stay in the host.
function randomId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
let installId=get('installId','');
if(!/^[0-9a-f]{32}$/.test(installId)){installId=randomId();put('installId',installId)}
const connected=()=>!!(account?.space&&account.home);
const spaceKey=u=>'space.'+u.space;
const syncKey=u=>'sync28.'+u.space;
const syncStamp=u=>u.lastSync?new Date(u.lastSync).toLocaleString():'No completed sync yet';
function saveSyncState(u){
  if(!u.space||u!==account||u.leaving)return;
  try{put(syncKey(u),{lastSync:u.lastSync,rows:u.projectRows})}
  catch{try{put(syncKey(u),{lastSync:u.lastSync})}catch{}}
}
// Keep only the transfer description and byte counts. Project Blobs and upload
// parts remain in IndexedDB. Never cache bridge replies or error payloads here.
window.driftProjectProgress=(u,info)=>{
  if(!u?.space||account!==u||u.leaving)return;
  const {id,name,size,done,upload,state,error,resumed,rev}=info;
  const rows=u.projectRows||[],prior=rows.find(x=>x.id===id);
  const attempts=(prior?.state==='complete'?0:prior?.attempts||0)+(state==='waiting'?1:0);
  const updated=Date.now();
  const row={project:true,id,name,size,done,upload,state,updated,error,rev,attempts,resumed,
    retry:state==='waiting'?updated+Math.min(45000,3000*2**Math.min(attempts-1,4)):0};
  u.projectRows=[row,...rows.filter(x=>x.id!==id)].slice(0,30);
  if(state!=='active'||!prior||prior.state!==state||updated-(u.lastProjectWrite||0)>1200){
    u.lastProjectWrite=updated;saveSyncState(u);
    if(state==='active'&&size){
      u.progress=Math.floor(done*100/size);
      u.status=(upload?'Uploading':'Downloading')+' project · '+u.progress+'%';
      window.driftProjectStatus?.();
    }
  }
};
function initWorkspace(user){
  if(!user?.space||!user.home)return;
  const cached=get(spaceKey(user),{});
  user.docs=cached.docs||[];
  user.pending=cached.pending||[];
  user.deleted=cached.deleted||[];
  const sync=get(syncKey(user),{})||{};
  user.lastSync=Number.isSafeInteger(sync.lastSync)?sync.lastSync:0;
  user.projectRows=(sync.rows||[]).map(r=>r.state==='active'?{...r,state:'waiting',error:'Interrupted · Will resume automatically'}:r);
  user.search='';user.section='';user.order='recent';
}
function storeWorkspace(u){
  const cache={docs:u.docs,pending:u.pending,deleted:u.deleted};
  // Prefer retaining pending edits if a large library outgrows the WebView cache.
  if(JSON.stringify(cache).length>110000)cache.docs=[];
  try{put(spaceKey(u),cache)}catch{put(spaceKey(u),{pending:u.pending})}
}
function documents(kind,u=account){
  if(!u?.docs)return [];
  const byId=new Map(u.docs.filter(d=>d.kind===kind).map(d=>[d.id,d]));
  for(const d of u.pending)if(d.kind===kind&&d.op==='save')byId.set(d.id,d);
  return [...byId.values()];
}
function documentFor(kind,id){return documents(kind).find(d=>d.id===id)}
async function changeServer(user,command){
  if(user!==account||user.leaving)throw Error('Account changed.');
  const sent=performance.now();
  const response=await community26.guarded(user,JSON.stringify(command));
  if(!response||user!==account)throw Error('Drift Home is unavailable.');
  if(response.member)acceptMember(user,response.member,sent);
  return response;
}
function acceptWorkspace(u,data){
  if(!Array.isArray(data.documents))throw Error('Drift Home needs an update.');
  const changed=JSON.stringify(data.documents)!==JSON.stringify(u.docs)||JSON.stringify(u.deleted)!==JSON.stringify(data.deleted);
  u.studioVersion=data.studioVersion||0;community26.accept(u,data);
  u.docs=data.documents;u.devices=data.devices||[];u.deleted=data.deleted||[];u.hasAvatar=data.avatar;
  if(!data.avatar)u.avatar=null;
  return changed;
}
// Merge only independently edited fields. Arrays and related nested settings
// are indivisible so two changes to one field always go through review.
function mergeDocument(base,mine,remote){
  if(!base)return null;
  const value={...remote},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const key of new Set([...Object.keys(mine),...Object.keys(base)])){
    if(same(mine[key],base[key]))continue;
    if(!same(remote[key],base[key])&&!same(mine[key],remote[key]))return null;
    if(Object.hasOwn(mine,key))value[key]=mine[key];else delete value[key];
  }
  return value;
}
async function refreshWorkspace(user){
  if(!user.docs)return false;
  let changed=false;
  // Older servers silently strip unfamiliar project fields. Keep those drafts local
  // while still syncing finished mixes, profiles and compatible presets.
  const modern=d=>!!(d.value?.edit?.reverse||d.value?.edit?.normalize||d.value?.look||['compressor','limiter','distortion','chorus'].some(k=>d.value?.p?.[k]!=null));
  const advanced=d=>modern(d)||!!(d.value?.edit||d.value?.p?.eq||d.value?.p?.warmth!=null||d.value?.p?.muffle!=null);
  const pending=[...user.pending];
  let supported=0;
  user.awaitingEditor=false;
  if(pending.length){
    const server=await changeServer(user,{op:'read'});
    changed=acceptWorkspace(user,server)||changed;
    supported=server.editorVersion||0;
    user.awaitingEditor=pending.some(d=>advanced(d)&&supported<(modern(d)?2:1));
  }
  for(const d of pending){
    if(!user.pending.includes(d))continue;
    if(advanced(d)&&supported<(modern(d)?2:1))continue;
    if(user!==account||user.leaving)return false;
    const latest=user.docs.find(row=>row.id===d.id&&row.kind===d.kind);
    if(latest&&latest.rev!==d.rev&&JSON.stringify(latest.value)!==JSON.stringify(d.value)){
      const merged=mergeDocument(d.base,d.value,latest.value);
      if(!merged){user.conflict=d;continue}
      d.value=merged;d.base=latest.value;d.rev=latest.rev;storeWorkspace(user);
    }
    try{
      const data=await changeServer(user,{op:d.op,kind:d.kind,id:d.id,rev:d.rev,value:d.value});
      changed=acceptWorkspace(user,data)||changed;
      // If this record was edited again while in flight, rebase that edit
      // only onto the exact revision just acknowledged by the server.
      const next=user.pending.find(x=>x!==d&&x.kind===d.kind&&x.id===d.id);
      const accepted=user.docs.find(x=>x.kind===d.kind&&x.id===d.id);
      if(next&&accepted&&next.rev===d.rev){next.rev=accepted.rev;next.base=accepted.value}
      user.pending=user.pending.filter(x=>x!==d);
      if(user.conflict===d)user.conflict=null;
      storeWorkspace(user);
    }catch(err){
      if(!user.pending.includes(d))continue;
      if(/conflict|changed|updated server|action|limit|accept the request/i.test(err.message)){user.conflict=d;continue}
      throw err;
    }
  }
  const result=await changeServer(user,{op:'read'});
  changed=acceptWorkspace(user,result)||changed;
  if(changed)storeWorkspace(user);
  return changed;
}
function saveDocument(kind,id,value,rev=0){
  const u=account;
  if(!u?.docs)return;
  if(u.pending.length>=80&&!u.pending.some(d=>d.id===id))throw Error('Reconnect to save more edits.');
  const previous=u.pending.find(d=>d.kind===kind&&d.id===id&&d.rev===rev);
  const base=previous?.base||u.docs.find(d=>d.kind===kind&&d.id===id&&d.rev===rev)?.value;
  u.pending=u.pending.filter(d=>d.id!==id||d.kind!==kind);
  u.pending.push({op:'save',kind,id,value,rev,base});
  if(u.conflict?.id===id)u.conflict=null;
  storeWorkspace(u);
  u.dirty=true;queueHome();
}
function chooseDocumentFields(mine,server,fields){
  const result={...server};
  for(const key of fields){
    if(Object.hasOwn(mine,key))result[key]=mine[key];
    else delete result[key];
  }
  return result;
}
async function keepBoth(u,d){
  if(u!==account||u.conflict!==d||!u.pending.includes(d)||d.kind==='profile')throw Error('Open the current edit to compare again.');
  let id=randomId();
  if(d.kind==='mix'){
    const result=await transferControl(u,'copy',d.id);
    if(!result?.copy||u!==account||!u.pending.includes(d))throw Error('Make this mix available offline first.');
    id=result.copy;
  }
  const limit=d.kind==='mix'?260:60;
  const name=(d.value.name||'Mix').slice(0,limit-7).trimEnd()+' · copy';
  u.pending=u.pending.filter(x=>x!==d);
  u.conflict=null;
  saveDocument(d.kind,id,{...d.value,name},0);
}
function reviewChanges(){
  const u=account,d=u.conflict;if(!d)return profile();
  const latest=()=>u.docs.find(x=>x.id===d.id&&x.kind===d.kind),live=latest();
  const names={p:'Effects',name:'Name',edit:'Audio edits',look:'Look',tags:'Playlists',bio:'About me'};
  const fields=live?[...new Set([...Object.keys(d.value),...Object.keys(live.value)])].filter(k=>
    JSON.stringify(d.value[k])!==JSON.stringify(live.value[k])):[];
  popup('Review changes','<p>Compare “'+h(d.value.name||d.kind)+'” with '+(live?'Drift Home revision '+h(live.rev):'the missing server copy')+'.</p>'+
    history29.compare(live?.value||{},d.value,'Drift Home','My edit')+'<p id="compareError" role="status"></p>'+
    (d.kind!=='profile'?'<button class="primary full" id="keepBoth">Keep both</button>':'')+
    (fields.length>1?'<div class="home26"><details><summary>Combine changes</summary><p>Use my edit for checked fields. Keep the Home version for the rest.</p>'+
      '<div class="choices29">'+fields.map((key,i)=>'<label><input type="checkbox" value="'+i+'">'+h(names[key]||key)+'</label>').join('')+'</div>'+
      '<button class="secondary full" id="combine29" disabled>Save combined version</button></details></div>':'')+
    '<button id="retryMine" class="secondary full">Keep my edit</button><button class="subbtn full" id="discardMine">Discard my edit</button>');
  const finish=()=>{dialog.close();if(viewName==='shelf')showShelf(true)};
  function current(){
    if(account===u&&u.conflict===d&&u.pending.includes(d)&&latest()?.rev===live?.rev)return true;
    $('compareError').textContent='The versions changed. Reopen this review first.';
    return false;
  }
  if($('keepBoth'))$('keepBoth').onclick=async e=>{
    if(!current())return;
    e.currentTarget.disabled=true;
    try{await keepBoth(u,d);finish()}
    catch(err){if($('compareError')){$('compareError').textContent=err.message;$('keepBoth').disabled=false}}
  };
  const accept=value=>{if(!current())return;saveDocument(d.kind,d.id,value,live?.rev||0);finish()};
  if($('combine29')){
    const selected=()=>[...inner.querySelectorAll('.choices29 input:checked')].map(el=>fields[+el.value]);
    inner.querySelector('.choices29').onchange=()=>{$('combine29').disabled=!selected().length};
    $('combine29').onclick=()=>accept(chooseDocumentFields(d.value,live.value,selected()));
  }
  $('retryMine').onclick=()=>accept(d.value);
  $('discardMine').onclick=()=>{if(!current())return;u.pending=u.pending.filter(x=>x!==d);u.conflict=null;storeWorkspace(u);finish();queueHome()};
}
window.driftWifiPaused=()=>!!account?.transfers?.paused;
async function transferControl(u,data='read',file='',enabled=false){
  if(!u?.space||u!==account||u.leaving)return;
  const result=await request('homeTransfers',{name:u.space,data,file,enabled});
  if(u!==account||u.leaving||!Array.isArray(result?.rows))return;
  u.transfers=result;
  return result;
}
function transferItems(u,items){
  const present=new Set(items.map(x=>x.file));
  const online=(u.transfers?.online||[]).filter(x=>!present.has(x.file)&&!u.deleted.includes(x.file));
  const restoring=new Set(u.transfers?.restoring);
  return [...items,...online.map(x=>({...x,remoteOnly:true,restoring:restoring.has(x.file)}))];
}
function onlinePreference(u,x){return !x.restoring&&u.transfers?.online?.some(y=>y.file===x.file)}
async function changeAvailability(x){
  const u=account,download=onlinePreference(u,x);
  try{
    const result=await transferControl(u,download?'offline':'online',x.file);
    if(!result)return;
    u.refreshAvailability=true;dialog.close();queueHome();
    if(viewName==='shelf')showShelf(true);
    toast(download?'Keeping an offline copy on this device':'Local copy will be removed after Drift Home verifies the upload.');
  }catch(e){toast(e.message)}
}
function transferPanel(){
  const u=account;
  popup('Library transfers','<div class="consentLine"><input id="wifiTransfers" type="checkbox" disabled><label for="wifiTransfers">Wi-Fi only</label></div>'+
    '<p class="hint">Applies to automatic Drift Home library transfers on this device, including background copies. Keep Drift open for faster retries.</p>'+
    '<p id="lastSync28"></p><p id="lastMedia28" class="hint"></p><p id="transferStatus" role="status"></p><div id="transferHistory"></div>');
  const box=$('wifiTransfers'),status=$('transferStatus'),list=$('transferHistory');
  let timer,changing=false;
  const visible=()=>account===u&&dialog.open&&box.isConnected&&!u.leaving;
  function paint(data){
    if(!visible()||changing)return;
    if(!data){status.textContent='Transfer details require an updated app.';return}
    box.disabled=false;box.checked=data.wifi;
    $('lastSync28').textContent='Last successful sync · '+syncStamp(u);
    $('lastMedia28').textContent=data.lastMedia?'Library files checked · '+new Date(data.lastMedia).toLocaleString():'';
    const rows=[...data.rows,...(u.projectRows||[])].sort((a,b)=>(a.state==='complete')-(b.state==='complete')||b.updated-a.updated);
    const waiting=rows.filter(r=>r.state!=='complete').length;
    status.textContent=data.paused?'Waiting for Wi-Fi':rows.some(r=>r.state==='conflict')?'Review conflicting recordings':waiting?waiting+' pending · Automatic retries':u.status||'No pending transfers';
    const size=n=>(n<1048576?Math.round(n/1024)+' KiB':(n/1048576).toFixed(1)+' MiB');
    list.innerHTML=rows.map((r,i)=>{
      const complete=r.state==='complete',active=r.state==='active'&&u.busy;
      const percent=active&&!r.project&&u.progress!=null?u.progress:Math.floor(100*r.done/Math.max(1,r.size));
      const stamp=new Date(r.updated).toLocaleString();
      const retry=r.retry>Date.now()?' · Retry after '+new Date(r.retry).toLocaleTimeString():'';
      return '<section style="overflow-wrap:anywhere"><strong>'+h(r.name)+'</strong><p>'+
        (r.project?'Project · ':'Mix · ')+(r.upload?'Upload':'Download')+' · '+(complete?'Complete':active?'In progress':r.state==='conflict'?'Conflict':'Waiting')+
        ' · '+size(r.done)+' / '+size(r.size)+'<br>'+h(stamp)+(r.attempts?' · Attempts '+r.attempts:'')+
        (r.resumed?'<br>Resumed at '+size(r.resumed):'')+(r.rev?' · Revision '+h(r.rev):'')+
        (r.error?'<br>'+h(r.error):'')+h(retry)+'</p>'+
        (complete?'':'<progress aria-label="Transfer progress" max="100" value="'+percent+'"></progress>')+
        (r.state==='conflict'?'<button class="secondary full" data-split="'+i+'">Keep both recordings</button>':'')+'</section>';
    }).join('')||'<p>Completed and pending recordings appear here.</p>';
    list.querySelectorAll('[data-split]').forEach(btn=>btn.onclick=async()=>{
      btn.disabled=true;
      try{
        const r=rows[+btn.dataset.split];
        if(await transferControl(u,'split',r.file)){dialog.close();queueHome();if(viewName==='shelf')showShelf(true)}
      }catch(err){status.textContent=err.message;btn.disabled=false}
    });
  }
  async function refresh(){
    if(!visible())return;
    try{paint(await transferControl(u))}catch(e){status.textContent=e.message}
    if(visible())timer=setTimeout(refresh,2500);
  }
  box.onchange=async()=>{
    changing=true;box.disabled=true;
    try{
      const data=await transferControl(u,'wifi','',box.checked);
      changing=false;paint(data);if(data)queueHome();
    }catch(e){changing=false;box.disabled=false;box.checked=!box.checked;status.textContent=e.message}
  };
  dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
  refresh();
}
async function onlineAction(command){
  const user=account;
  if(!user||user.busy||syncing||user.leaving)throw Error('Wait for the current transfer to finish.');
  user.busy=true;
  try{
    const result=await changeServer(user,command);
    if(result.erased){
      user.leaving=true;clearTimeout(homeRetry);
      put(spaceKey(user),null);
      put(syncKey(user),null);
      try{await request('logout')}finally{account=hub=null;library=[];signed();dialog.close();navigate('studio');toast('Drift Home account deleted')}
      return;
    }
    acceptWorkspace(user,result);
    user.pending=user.pending.filter(d=>d.id!==command.id||d.kind!==(command.kind||'mix'));
    if(user.conflict?.id===command.id)user.conflict=null;
    storeWorkspace(user);
  }finally{user.busy=false;if(account===user)queueHome()}
}
function confirmRemoval(title,description,command){
  popup(title,'<p>'+h(description)+'</p><label class="field">Type DELETE to confirm<input id="confirmWord" autocomplete="off"></label>'+
    '<p id="deleteError" role="status"></p><button class="secondary full danger" disabled id="permanent">Delete permanently</button><button class="subbtn full" id="backOut">Cancel</button>');
  const button=$('permanent'),word=$('confirmWord'),error=$('deleteError');
  word.oninput=()=>button.disabled=word.value!=='DELETE';
  $('backOut').onclick=()=>dialog.close();
  button.onclick=async()=>{
    if(word.value!=='DELETE')return;
    button.disabled=true;
    try{
      await onlineAction({...command,confirm:'DELETE'});
      if(account){dialog.close();if(viewName==='shelf')showShelf(true);toast('Deleted from Drift Home')}
    }catch(err){button.disabled=false;error.textContent=err.message}
  };
}
function profileTools(){
  const user=account,profile=documentFor('profile','me'),info=profile?.value||{};
  $('profileExtras').innerHTML='<div class="identity"><span id="avatar">'+h(user.name.replace(/^@/,'').slice(0,1).toUpperCase())+'</span><div><strong>'+h(info.name||user.name)+(hasMembership(user)?' <span class="plusMark">Drift+</span>':'')+'</strong><small>'+h(info.name?user.name:'Discord account')+'</small></div></div>'+
    (user.banner?'<div class="cover26" id="profileBanner26"></div>':'')+
    (info.bio?'<p class="shortBio">'+h(info.bio)+'</p>':'')+
    (user.hubVersion?'<button id="tools26" class="subbtn full">Account &amp; security</button><button id="public26" class="subbtn full">Community</button>':'')+
    (user.notice?'<p>'+h(user.notice)+'</p>':'')+
    '<button id="editProfile" class="subbtn full">Profile &amp; devices</button>'+
    '<button id="membership" class="subbtn full">Drift+ · Premium &amp; codes</button>'+
    '<button id="accountTransfers" class="subbtn full">Library transfers</button>'+
    (user.conflict?'<button class="secondary full" id="review">Review unsynced edit</button>':'');
  if($('profileBanner26'))$('profileBanner26').style.backgroundImage='url("'+user.banner+'")';
  community26.bind(user);
  $('accountTransfers').onclick=transferPanel;
  if($('review'))$('review').onclick=reviewChanges;
  if($('membership'))$('membership').onclick=()=>showMembership(user);
  $('editProfile').onclick=()=>editProfile(user,profile);
  const avatar=$('avatar');
  function draw(){if((user.customAvatar||user.avatar)&&avatar.isConnected){const image=new Image();image.alt='Discord avatar';image.src=user.customAvatar||user.avatar;avatar.replaceChildren(image)}}
  if(user.customAvatar||user.avatar)draw();
  else if(user.hasAvatar&&!user.busy)changeServer(user,{op:'avatar'}).then(data=>{
    if(/^data:image\/png;base64,/.test(data.image)){user.avatar=data.image;draw()}
  }).catch(()=>{});
}
function editProfile(u,record){
  const value=record?.value||{};
  popup('Profile & devices','<label class="field">Display name<input id="displayName" maxlength="42" value="'+h(value.name||'')+'" placeholder="'+h(u.name)+'"></label>'+
    '<label class="field">About me<input id="bio" maxlength="160" value="'+h(value.bio||'')+'"></label>'+
    '<button id="updateProfile" class="primary full">Save profile</button><h3>Recent devices</h3>'+
    ((u.devices||[]).map(d=>'<p>'+h(d.platform)+' · '+h(d.label)+(installId.startsWith(d.label)?' · This device':'')+'<br>'+h(new Date(d.seen).toLocaleString())+'</p>').join('')||'<p>Connect to see recent activity.</p>')+
    '<button class="subbtn full danger" id="eraseAccount">Delete Drift Home account</button>');
  $('updateProfile').onclick=()=>{saveDocument('profile','me',{name:$('displayName').value.trim(),bio:$('bio').value.trim()},record?.rev);profile()};
  $('eraseAccount').onclick=()=>confirmRemoval('Delete account?',
    'This erases your server profile, devices, recordings, projects and account presets. Automatic re-registration will be blocked. Device files, exports and existing backup snapshots remain. This cannot be undone.',{op:'erase'});
}
function editMix(x){
  const record=documentFor('mix',x.file),v=record?.value||{};
  popup('Edit mix','<label class="field">Title<input id="mixTitle" required maxlength="260" value="'+h(x.name)+'"></label>'+
    '<label class="field">Folder<input id="folder" maxlength="48" value="'+h(v.folder||'')+'" placeholder="Unfiled"></label>'+
    '<label class="field">Playlists<input id="tags" value="'+h((v.tags||[]).join(', '))+'" placeholder="Night drive, Favorites"></label>'+
    '<p class="hint">Separate playlists with commas. New names create new collections.</p><p id="editError" role="status"></p>'+
    (account.transfers?'<button class="secondary full" id="availability">'+(onlinePreference(account,x)?'Keep offline on this device':'Make online only on this device')+'</button>':'')+
    '<button id="saveMixInfo" class="primary full">Save changes</button><button class="subbtn full danger" id="removeMix">Delete mix</button>');
  if($('availability'))$('availability').onclick=()=>changeAvailability(x);
  $('saveMixInfo').onclick=()=>{
    const name=$('mixTitle').value.trim(),folder=$('folder').value.trim();
    const tags=[...new Set($('tags').value.split(',').map(t=>t.trim()).filter(Boolean))];
    if(!name||tags.length>16||tags.some(t=>t.length>48)){ $('editError').textContent='Enter a title and up to 16 playlist names of 48 characters each.';return }
    saveDocument('mix',x.file,{name,folder,tags},record?.rev);dialog.close();showShelf(true);
  };
  $('removeMix').onclick=()=>confirmRemoval('Delete mix?',
    'Remove “'+x.name+'” from the server and synced 2.2 libraries? This requires a completed upload and an internet connection. Exports stay on your device.',{op:'deleteMix',id:x.file});
}
function projectEditor(record){
  const track=queue[index];
  if(!deck.buf||loading||!track)return toast('Open a track first');
  popup(record?'Update project':'Save project','<label class="field">Project name<input id="projectTitle" maxlength="60" value="'+h((record?.value.name||track.name).slice(0,60))+'"></label>'+
    '<p>Store the source name, effect controls and visual settings. Keep your original audio and any custom background on your device.</p>'+
    '<button id="writeProject" class="primary full">'+(record?'Replace project settings':'Save editable project')+'</button>');
  $('writeProject').onclick=()=>{
    const name=$('projectTitle').value.trim();if(!name)return;
    saveDocument('project',record?.id||randomId(),{name,p:{...params},track:track.name.slice(0,260),visual,enabled,spectrum,particles,reactive,dancer,edit:audioEdit,...(JSON.stringify(look)!==JSON.stringify(cleanLook())?{look}:{})},record?.rev);
    dialog.close();if(viewName==='shelf')showShelf(true);toast('Project saved');
  };
}
function projectDetails(record){
  const v=record.value;
  popup(v.name,'<p>Original track · '+h(v.track)+'</p><p>Reopen the source or apply these settings to the current track.</p>'+
    '<button id="reopenProject" class="primary full">Open project</button><button id="useProject" class="secondary full">Apply to current track</button>'+
    '<button id="versionProject" class="secondary full">Save current as new version</button><button id="editProject" class="subbtn full">Update with current settings</button><button id="dropProject" class="subbtn full danger">Delete project</button>');
  async function apply(){
    if(v.edit||audioEdit){
      try{await applyEdit(v.edit||null)}catch(err){toast(err.message);return}
    }
    setParams(v.p);enabled=v.enabled;update();
    spectrum=v.spectrum;particles=v.particles;reactive=v.reactive;dancer=v.dancer;
    applyLook(v.look||{});
    if(v.visual<7&&art[v.visual])changeArt(v.visual);
    if(v.visual===7)toast('Choose the custom background again in Visuals');
    motion();dialog.close();navigate('studio');
  }
  $('useProject').onclick=apply;
  $('versionProject').onclick=()=>{
    projectEditor();
    const stem=v.name.replace(/ · v\d+$/,'').slice(0,50);
    let n=2;
    while(account.docs.some(d=>d.kind==='project'&&d.value.name===stem+' · v'+n))n++;
    $('projectTitle').value=stem+' · v'+n;
  };
  $('editProject').onclick=()=>projectEditor(record);
  $('dropProject').onclick=()=>confirmRemoval('Delete project?',v.name+' will be deleted. Finished mixes stay in the Library.',{op:'remove',kind:'project',id:record.id,rev:record.rev});
  $('reopenProject').onclick=async()=>{
    const slot=queue.findIndex(x=>x.name===v.track);
    if(slot>=0){if(slot===index||await loadTrack(slot))apply();return}
    const files=await request('open');if(!files?.length)return;
    const next=queue.length;queue.push(files[0]);if(await loadTrack(next))apply();
  };
}
function libraryTools(items){
  const u=account;
  const folders=new Set(),tags=new Set();
  const meta=new Map(documents('mix').map(r=>[r.id,r.value]));
  const rows=transferItems(u,items).filter(x=>!u.deleted.includes(x.file)).map(x=>{
    const v=meta.get(x.file)||{};
    if(v.folder)folders.add(v.folder);
    for(const t of v.tags||[])tags.add(t);
    return {...x,...v};
  });
  const options=(set,prefix)=>[...set].sort().map(t=>'<option value="'+prefix+h(t)+'">'+h(t)+'</option>').join('');
  const focus=document.activeElement?.id==='librarySearch',cursor=$('librarySearch')?.selectionStart;
  $('tools').innerHTML='<div class="collection"><div class="overview"><strong id="results"></strong><button id="libraryTransfers" class="subbtn">Transfers</button><span id="syncStatus" role="status"></span></div>'+
    '<progress id="transferMeter" aria-label="File transfer" hidden max="100"></progress><div class="organize"><label class="search">'+icon('search',16)+'<input type="search" id="librarySearch" aria-label="Search library" placeholder="Search library" value="'+h(u.search)+'"></label>'+
    '<select id="collection" aria-label="Collection"><option value="">All mixes</option><option value="projects">Projects</option><option value="offline">Available offline</option><option value="online">Online only</option><option value="unfiled">Unfiled</option>'+
    '<optgroup label="Folders">'+options(folders,'f:')+'</optgroup><optgroup label="Playlists">'+options(tags,'p:')+'</optgroup></select>'+
    '<select id="sort" aria-label="Sort by"><option value="recent">Newest first</option><option value="old">Oldest first</option><option value="name">Title A–Z</option><option value="length">Duration</option><option value="size">File size</option></select>'+
    '<button id="newProject" class="secondary">Save project</button></div></div>';
  $('libraryTransfers').onclick=transferPanel;
  $('newProject').onclick=()=>projectEditor();
  $('collection').value=u.section;
  if($('collection').selectedIndex<0)$('collection').value=u.section='';
  $('sort').value=u.order;
  $('librarySearch').oninput=e=>{u.search=e.target.value;draw()};
  $('collection').onchange=e=>{u.section=e.target.value;draw()};
  $('sort').onchange=e=>{u.order=e.target.value;draw()};
  if(focus){$('librarySearch').focus();$('librarySearch').setSelectionRange(cursor,cursor)}
  function draw(){
    const projects=u.section==='projects',key=u.section.slice(2),q=u.search.trim().toLowerCase();
    const projectRows=documents('project').map(r=>({...r.value,project:r}));
    library=(projects?projectRows:rows).filter(x=>
      (!u.section||projects||(u.section==='offline'?!x.remoteOnly:u.section==='online'?x.remoteOnly:u.section==='unfiled'?!x.folder:u.section.startsWith('f:')?x.folder===key:x.tags?.includes(key)))&&
      [x.name,x.track,x.format,x.folder,...(x.tags||[])].join(' ').toLowerCase().includes(q));
    if(projects){
      $('sort').value='name';$('sort').disabled=true;
    }else{$('sort').disabled=false;$('sort').value=u.order}
    const order=projects?'name':u.order;
    library.sort((a,b)=>order==='name'?a.name.localeCompare(b.name):order==='length'?b.seconds-a.seconds:order==='size'?b.size-a.size:order==='old'?a.created-b.created:b.created-a.created);
    $('results').textContent=library.length+(projects?' projects':library.length===1?' mix':' mixes');
    if(projects){
      $('list').innerHTML=library.map((x,i)=>'<div class="soundRow"><button class="pick" data-project="'+i+'">'+icon('audio-lines',22)+'<span class="details"><strong>'+h(x.name)+'</strong><small>'+h(x.track)+'</small></span></button></div>').join('')||'<p class="empty">No matching projects. Use Save project to keep your current settings.</p>';
      page.querySelectorAll('[data-project]').forEach(b=>b.onclick=()=>projectDetails(library[+b.dataset.project].project));
    }else drawMixes();
  }
  draw();showConnection();
}
window.driftProgress=(upload,done,length)=>{
  if(!account||account.leaving||!(length>0))return;
  const percent=Math.min(100,Math.round(100*done/length));
  account.progress=percent;account.status=(upload?'Uploading':'Downloading')+' · '+percent+'%';
  showConnection();
};
window.driftResume=()=>{if(account&&viewName==='shelf')showShelf(true)};

// Short, memory-only display lease, bound to this session object. No clock or
// stored flag can renew it. Any future gated server operation must check status().
const membershipCache=new WeakMap(),maxOffline=120000;
function acceptMember(user,m,checked){
  if(user!==account||user.leaving||!['free','premium'].includes(m.plan))return;
  const old=membershipCache.get(user);
  if(old&&old.checked>checked)return;
  const modern=m.version===2;
  if(modern&&(!Number.isSafeInteger(m.serverNow)||!['free','legacy','monthly','yearly','lifetime'].includes(m.tier)))return;
  const ttl=m.expires==null?Infinity:modern?m.expires-m.serverNow:maxOffline;
  const tier=modern?m.tier:m.plan==='free'?'free':m.expires?'legacy':'lifetime';
  user.member={plan:m.plan,tier,expires:m.expires,modern};
  membershipCache.set(user,{checked,ttl});
  refreshMembership();
}
function memberState(u){
  const lease=u&&membershipCache.get(u);
  if(!lease||u!==account||u.leaving||u.expired)return null;
  const elapsed=performance.now()-lease.checked;
  if(elapsed<0||elapsed>=maxOffline)return null;
  return {...u.member,left:lease.ttl-elapsed};
}
function hasMembership(u){
  const m=memberState(u);
  return m?.plan==='premium'&&m.left>0;
}
function refreshMembership(){
  const user=account;
  if(!user||!dialog.open)return;
  const active=hasMembership(user),m=memberState(user);
  const name=$('profileExtras')?.querySelector('strong');
  if(name&&!!name.querySelector('.plusMark')!==active){
    if(active)name.insertAdjacentHTML('beforeend',' <span class="plusMark">Drift+</span>');
    else name.querySelector('.plusMark')?.remove();
  }
  if(!$('premiumStatus'))return;
  const label={monthly:'Monthly',yearly:'Yearly',lifetime:'Lifetime',legacy:'Existing term'};
  $('premiumStatus').innerHTML=active?'<span class="plusMark">Drift+</span> '+label[m.tier]:m?'Free':'Waiting for Drift Home';
  const minutes=active?Math.ceil(m.left/60000):0,days=Math.floor(minutes/1440);
  $('premiumTerm').textContent=!m?'Reconnect to verify this account. All tools remain free.':
    !active?(m.expires?'This term has ended. Renew with a new key.':'All studio tools are included.'):
    m.expires?'Ends '+new Date(m.expires).toLocaleString()+(m.modern?' · '+(days?days+'d ':'')+Math.floor(minutes/60%24)+'h '+minutes%60+'m left':''):
    'No expiration. You won’t need another key.';
  $('premiumInput').hidden=active&&m.tier==='lifetime';
  if(!$('redeemPass').disabled)$('redeemPass').textContent=active?'Extend or upgrade':'Activate Drift+';
}
setInterval(()=>{if($('premiumStatus')||$('profileExtras'))refreshMembership()},1000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&account)membershipCache.delete(account);
  else refreshMembership();
});
function formatKey(text){
  const raw=text.toUpperCase().replace(/[\s-]/g,'');
  if(raw.startsWith('DRIFT')&&raw.length>12)return 'DRIFT-'+(raw.slice(5).match(/.{1,8}/g)||[]).join('-');
  return (raw.match(/.{1,4}/g)||[]).join('-');
}
function showMembership(user,success=''){
  if(!user||user!==account||!connected()||user.expired)return toast('Sign in with Discord to activate a key.');
  popup('Drift+','<section class="membershipCard"><small>Account membership</small><h3 id="premiumStatus"></h3><div id="premiumTerm"></div></section>'+
    '<p>Monthly, Yearly and Lifetime add the same Drift+ badge across devices. Editing, sync and exports are free. No charges or automatic renewals.</p>'+
    '<div id="premiumInput"><label class="field">Activation key<input id="passCode" maxlength="64" spellcheck="false" autocorrect="off" autocapitalize="characters" autocomplete="off" placeholder="XXXX-XXXX-XXXX"></label>'+
    '<div class="keyActions"><button class="secondary" id="pasteKey">Paste</button><button class="primary" id="redeemPass">Activate Drift+</button></div></div>'+
    '<p id="codeMessage" role="status"></p><button class="subbtn full" id="backProfile">Back to account</button>');
  $('backProfile').onclick=profile;
  const input=$('passCode'),submit=$('redeemPass'),message=$('codeMessage');
  message.textContent=success;refreshMembership();
  if(!memberState(user))queueHome();
  input.oninput=()=>{
    const before=input.value,at=input.selectionStart;
    const offset=before.slice(0,at).replace(/[\s-]/g,'').length;
    input.value=formatKey(before);
    if(at<before.length){
      let pos=0,n=0;
      while(pos<input.value.length&&n<offset)if(input.value[pos++]!=='-')n++;
      input.setSelectionRange(pos,pos);
    }
    message.textContent='';
  };
  $('pasteKey').onclick=async()=>{
    try{
      const text=await navigator.clipboard.readText();
      if(input.isConnected&&account===user){input.value=text.trim().slice(0,64);input.oninput()}
    }catch{input.focus();message.textContent=mobile?'Touch and hold the field, then choose Paste.':'Press Ctrl+V to paste into the field.'}
  };
  input.onkeydown=e=>{if(e.key==='Enter')submit.click()};
  submit.onclick=async()=>{
    if(user!==account||user.expired||user.leaving){message.textContent='Sign in again to redeem a key.';return}
    if(user.busy||syncing){message.textContent='Wait for this transfer to finish, then try again.';return}
    const code=input.value.trim();
    if(!/^(?:[A-Z0-9]{4}-){2}[A-Z0-9]{4}$/.test(code)&&!/^DRIFT-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/.test(code)){
      message.textContent='This key is invalid. Enter all 12 letters and numbers.';return;
    }
    if(!user.member?.modern&&!/^DRIFT-(?:[A-F0-9]{8}-){3}[A-F0-9]{8}$/.test(code)){
      message.textContent='Reconnect to an updated Drift Home before activating this key.';queueHome();return;
    }
    submit.disabled=input.disabled=$('pasteKey').disabled=true;
    input.value='';user.busy=true;message.textContent='Checking with Drift Home…';
    submit.textContent='Checking…';
    try{
      const result=await changeServer(user,{op:'redeem',code});
      if(!result.accepted){
        const errors={redeemed:'This key has already been redeemed.',disabled:'This key was disabled.',revoked:'This key was revoked.',lifetime:'You already have Lifetime. Your key is still unused.'};
        message.textContent=errors[result.reason]||'This key is invalid or expired.';return;
      }
      if(submit.isConnected&&dialog.open)showMembership(user,'Activated on your account. No need to enter this key again.');
      toast('Drift+ membership activated');
    }catch(e){
      message.textContent=/too many|429|wait a minute/i.test(e.message)?'Too many attempts. Please wait a minute.':
        'Could not confirm activation. Reconnect and check your status before retrying.';
    }finally{
      submit.disabled=input.disabled=false;user.busy=false;
      if(submit.isConnected){$('pasteKey').disabled=false;refreshMembership()}
      if(account===user)queueHome();
    }
  };
}
