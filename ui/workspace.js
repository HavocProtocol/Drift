"use strict";
// Synced data is scoped to the native account. Files and credentials stay in the host.
function randomId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')}
let installId=get('installId','');
if(!/^[0-9a-f]{32}$/.test(installId)){installId=randomId();put('installId',installId)}
const connected=()=>!!(account?.space&&account.home);
const spaceKey=u=>'space.'+u.space;
function initWorkspace(user){
  if(!user?.space||!user.home)return;
  const cached=get(spaceKey(user),{});
  user.docs=cached.docs||[];
  user.pending=cached.pending||[];
  user.deleted=cached.deleted||[];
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
  const response=await request('workspace',{data:JSON.stringify(command),file:installId});
  if(!response||user!==account)throw Error('Drift Home is unavailable.');
  return response;
}
function acceptWorkspace(u,data){
  if(!Array.isArray(data.documents))throw Error('Drift Home needs an update.');
  const changed=JSON.stringify(data.documents)!==JSON.stringify(u.docs)||JSON.stringify(u.deleted)!==JSON.stringify(data.deleted);
  u.docs=data.documents;u.devices=data.devices||[];u.deleted=data.deleted||[];u.hasAvatar=data.avatar;
  u.member=data.member||null;
  if(!data.avatar)u.avatar=null;
  return changed;
}
async function refreshWorkspace(user){
  if(!user.docs)return false;
  let changed=false;
  // Older servers silently strip unfamiliar project fields. Keep those drafts local
  // while still syncing finished mixes, profiles and compatible presets.
  const advanced=d=>!!(d.value?.edit||d.value?.p?.eq||d.value?.p?.warmth!=null||d.value?.p?.muffle!=null);
  const pending=[...user.pending];
  user.awaitingEditor=false;
  if(pending.some(advanced)){
    const server=await changeServer(user,{op:'read'});
    changed=acceptWorkspace(user,server)||changed;
    user.awaitingEditor=!(server.editorVersion>=1);
  }
  for(const d of pending){
    if(user.awaitingEditor&&advanced(d))continue;
    if(user!==account||user.leaving)return false;
    const latest=user.docs.find(row=>row.id===d.id&&row.kind===d.kind);
    if(latest&&latest.rev!==d.rev&&JSON.stringify(latest.value)!==JSON.stringify(d.value)){
      user.conflict=d;continue;
    }
    try{
      const data=await changeServer(user,d);
      changed=acceptWorkspace(user,data)||changed;
      // If this record was edited again while in flight, rebase that edit
      // only onto the exact revision just acknowledged by the server.
      const next=user.pending.find(x=>x!==d&&x.kind===d.kind&&x.id===d.id);
      const accepted=user.docs.find(x=>x.kind===d.kind&&x.id===d.id);
      if(next&&accepted&&next.rev===d.rev)next.rev=accepted.rev;
      user.pending=user.pending.filter(x=>x!==d);
      if(user.conflict===d)user.conflict=null;
      storeWorkspace(user);
    }catch(err){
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
  u.pending=u.pending.filter(d=>d.id!==id||d.kind!==kind);
  u.pending.push({op:'save',kind,id,value,rev});
  if(u.conflict?.id===id)u.conflict=null;
  storeWorkspace(u);
  u.dirty=true;queueHome();
}
function reviewChanges(){
  const u=account,d=u.conflict;if(!d)return profile();
  popup('Review changes','<p>Drift could not apply your edit to “'+h(d.value.name||d.kind)+'”. The server copy may have changed on another device.</p>'+
    '<button id="retryMine" class="primary full">Keep my edit</button><button class="secondary full" id="discardMine">Discard my edit</button>');
  $('retryMine').onclick=()=>{const live=u.docs.find(x=>x.id===d.id&&x.kind===d.kind);saveDocument(d.kind,d.id,d.value,live?.rev||0);dialog.close()};
  $('discardMine').onclick=()=>{u.pending=u.pending.filter(x=>x!==d);u.conflict=null;storeWorkspace(u);dialog.close();queueHome();if(viewName==='shelf')showShelf(true)};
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
    (info.bio?'<p class="shortBio">'+h(info.bio)+'</p>':'')+
    '<button id="editProfile" class="subbtn full">Profile &amp; devices</button>'+
    (user.member?'<button id="membership" class="subbtn full">Membership &amp; codes</button>':'')+
    (user.conflict?'<button class="secondary full" id="review">Review unsynced edit</button>':'');
  if($('review'))$('review').onclick=reviewChanges;
  if($('membership'))$('membership').onclick=()=>showMembership(user);
  $('editProfile').onclick=()=>editProfile(user,profile);
  const avatar=$('avatar');
  function draw(){if(user.avatar&&avatar.isConnected){const image=new Image();image.alt='Discord avatar';image.src=user.avatar;avatar.replaceChildren(image)}}
  if(user.avatar)draw();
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
    '<button id="saveMixInfo" class="primary full">Save changes</button><button class="subbtn full danger" id="removeMix">Delete mix</button>');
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
    saveDocument('project',record?.id||randomId(),{name,p:{...params},track:track.name.slice(0,260),visual,enabled,spectrum,particles,reactive,dancer,edit:audioEdit},record?.rev);
    dialog.close();if(viewName==='shelf')showShelf(true);toast('Project saved');
  };
}
function projectDetails(record){
  const v=record.value;
  popup(v.name,'<p>Original track · '+h(v.track)+'</p><p>Reopen the source or apply these settings to the current track.</p>'+
    '<button id="reopenProject" class="primary full">Open project</button><button id="useProject" class="secondary full">Apply to current track</button>'+
    '<button id="editProject" class="subbtn full">Update with current settings</button><button id="dropProject" class="subbtn full danger">Delete project</button>');
  async function apply(){
    if(v.edit||audioEdit){
      try{await applyEdit(v.edit||null)}catch(err){toast(err.message);return}
    }
    setParams(v.p);enabled=v.enabled;update();
    spectrum=v.spectrum;particles=v.particles;reactive=v.reactive;dancer=v.dancer;
    if(v.visual<7&&art[v.visual])changeArt(v.visual);
    if(v.visual===7)toast('Choose the custom background again in Visuals');
    motion();dialog.close();navigate('studio');
  }
  $('useProject').onclick=apply;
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
  const rows=items.filter(x=>!u.deleted.includes(x.file)).map(x=>{
    const v=meta.get(x.file)||{};
    if(v.folder)folders.add(v.folder);
    for(const t of v.tags||[])tags.add(t);
    return {...x,...v};
  });
  const options=(set,prefix)=>[...set].sort().map(t=>'<option value="'+prefix+h(t)+'">'+h(t)+'</option>').join('');
  const focus=document.activeElement?.id==='librarySearch',cursor=$('librarySearch')?.selectionStart;
  $('tools').innerHTML='<div class="collection"><div class="overview"><strong id="results"></strong><span id="syncStatus" role="status"></span></div>'+
    '<progress id="transferMeter" aria-label="File transfer" hidden max="100"></progress><div class="organize"><label class="search">'+icon('search',16)+'<input type="search" id="librarySearch" aria-label="Search library" placeholder="Search library" value="'+h(u.search)+'"></label>'+
    '<select id="collection" aria-label="Collection"><option value="">All mixes</option><option value="projects">Projects</option><option value="unfiled">Unfiled</option>'+
    '<optgroup label="Folders">'+options(folders,'f:')+'</optgroup><optgroup label="Playlists">'+options(tags,'p:')+'</optgroup></select>'+
    '<select id="sort" aria-label="Sort by"><option value="recent">Newest first</option><option value="old">Oldest first</option><option value="name">Title A–Z</option><option value="length">Duration</option><option value="size">File size</option></select>'+
    '<button id="newProject" class="secondary">Save project</button></div></div>';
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
      (!u.section||projects||(u.section==='unfiled'?!x.folder:u.section.startsWith('f:')?x.folder===key:x.tags?.includes(key)))&&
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

function hasMembership(u){
  return u?.member?.plan==='premium'&&(!u.member.expires||u.member.expires>Date.now());
}
function showMembership(user){
  const active=hasMembership(user),permanent=active&&!user.member.expires;
  const term=active?(permanent?'No expiry':'Ends '+new Date(user.member.expires).toLocaleString()):'Free';
  popup('Membership','<p>'+(active?'<span class="plusMark">Drift+</span> · ':'')+h(term)+'</p>'+
    '<p>All editing, sync and export features are free. Drift+ adds a profile badge. No billing or automatic renewal.</p>'+
    (permanent?'':'<label class="field">Membership code<input id="passCode" maxlength="64" spellcheck="false" autocomplete="off" placeholder="DRIFT-…"></label>'+
    '<button class="primary full" id="redeemPass">Redeem code</button>')+
    '<p id="codeMessage" role="status"></p><button class="subbtn full" id="backProfile">Back to account</button>');
  $('backProfile').onclick=profile;
  if(permanent)return;
  const input=$('passCode'),submit=$('redeemPass'),message=$('codeMessage');
  submit.onclick=async()=>{
    if(user.busy||syncing){message.textContent='Wait for the current transfer to finish.';return}
    const code=input.value.trim();
    if(!code)return;
    submit.disabled=true;input.value='';user.busy=true;
    try{
      const result=await changeServer(user,{op:'redeem',code});
      if(!result.accepted){message.textContent='This code is invalid, expired or already used.';return}
      user.member=result.member;
      if(submit.isConnected&&dialog.open)showMembership(user);
      toast('Drift+ membership activated');
    }catch{message.textContent='Could not redeem the code. Check your connection and try again later.'}
    finally{submit.disabled=false;user.busy=false;if(account===user)queueHome()}
  };
}
