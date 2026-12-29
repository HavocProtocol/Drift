'use strict';
// Editable projects are separate from the small 2.5 account presets. The media
// table belongs to the project, so revisions can share unmodified Blobs.
const projects26=(()=>{
  const limitBytes=256*1024*1024,headerMax=4*1024*1024;
  const scope=()=>account?.space||'local';
  const path=(id,owner=scope())=>owner+'/'+id;
  const refs=new WeakMap(),imageData=new WeakMap();
  let db,activeDoc,fontBlob,exportOpts={},writing=false,opening=false,serial=0;
  const assert=ok=>{if(!ok)throw Error('Invalid or unsupported Drift project.')};
  const checkSize=b=>{if(b.size>limitBytes)throw Error('Use a project up to 256 MB. Try shorter source tracks.');return b};
  const title=s=>String(s||'').replace(/[\x00-\x1f\\/]/g,' ').trim().slice(0,64);
  const uid=obj=>{if(!refs.has(obj))refs.set(obj,randomId());return refs.get(obj)};
  function connect(){
    return db??=new Promise((resolve,reject)=>{
      const r=indexedDB.open('DriftProjects',1);
      r.onupgradeneeded=()=>r.result.createObjectStore('projects');
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
  }
  async function tx(fn,write=false){
    const conn=await connect();
    return new Promise((resolve,reject)=>{
      const t=conn.transaction('projects',write?'readwrite':'readonly'),r=fn(t.objectStore('projects'));
      t.oncomplete=()=>resolve(r.result);
      t.onabort=()=>reject(t.error||Error('Project storage is full.'));
    });
  }
  const getDoc=(id,owner)=>tx(s=>s.get(path(id,owner)));
  const all=owner=>tx(s=>s.getAll(IDBKeyRange.bound(path('',owner),path('\uffff',owner))));
  const write=d=>tx(s=>s.put(d,path(d.id,d.owner)),true);
  function exportFields(read=false){
    for(const id of ['template','orientation','quality','frameW','frameH','fps','videoKbps','audioKbps','fromSec','toSec']){
      const el=$(id);if(!el)continue;
      if(read)exportOpts[id]=el.value;
      else if(exportOpts[id]!=null){
        if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===exportOpts[id]))continue;
        if(el.type==='number'&&!Number.isFinite(+exportOpts[id]))continue;
        el.value=exportOpts[id];
        if(id==='template'||id==='quality')el.onchange();
      }
    }
  }
  async function blob(url){
    const res=await fetch(url);if(!res.ok)throw Error('Reopen missing media before saving.');
    return checkSize(await res.blob());
  }
  async function source(t){
    if(t.file)return checkSize(t.file);
    // Store the audio used by the native decoder. A selected video must never
    // silently attach its original footage, metadata or device file path.
    return blob(t.url||await request('decode',{key:t.key}));
  }
  function snapshot(){
    const track=queue[index],mix=arrangements.get(track),items=mix?.refs||[track];
    const media=new Map();
    function use(obj,kind,read){
      const id=uid(obj);media.set(id,{kind,read});return id;
    }
    const tracks=items.map(t=>({name:title(t.name)||'Track',format:title(t.format).slice(0,12),demo:!!t.demo,
      asset:t.demo?null:use(t,'audio',()=>source(t))}));
    const design={...v25,layers:v25.layers.map(({image,...l})=>image?{...l,asset:use(image,'image',()=>imageData.get(image)||blob(image.src))}:l)};
    const state={tracks,design,format,exportOpts,p:params,enabled,spectrum,particles,reactive,dancer,visual,look,
      postEdit:mix?audioEdit:null,edit:mix?mix.edit:audioEdit,arrangement:mix?{clips:mix.clips,markers:mix.markers,mixer:mix.mixer}:null};
    if(visual===7&&custom)state.background=use(custom,custom.video?'movie':'image',()=>blob(custom.url));
    if(fontBlob&&(v25.lyricFont==='DriftCustom'||v25.layers.some(l=>l.font==='DriftCustom')))
      state.font=use(fontBlob,'font',()=>fontBlob);
    return {state:structuredClone(state),media};
  }
  function thumbnail(){
    try{
      const c=document.createElement('canvas');c.width=256;c.height=144;
      scenery(c.getContext('2d'),256,144,deck.time/active().speed,beatMap?.sample(deck.time)||still,visual,$('back').lastElementChild,motionOptions(),true);
      return c.toDataURL('image/jpeg',.73);
    }catch{return ''}
  }
  function mediaIds(s){
    return [...new Set([...s.tracks.map(t=>t.asset),...s.design.layers.map(l=>l.asset),s.background,s.font].filter(Boolean))];
  }
  async function save(name,folder='',id=randomId(),auto=false,options={}){
    if(!deck.buf||loading||locked||writing||opening||arrangementBusy)throw Error('Wait for the current operation to finish.');
    const owner=scope(),track=queue[index],{state,media}=snapshot(),stamp=JSON.stringify(state);
    if(!title(name))throw Error('Enter a project name.');
    writing=true;
    try{
      const old=await getDoc(id,owner);
      if(auto&&(!old||activeDoc?.token!==old.token))throw Error('Project changed. Save a copy to keep your edits.');
      const d=old||{id,owner,versions:[],files:{},rev:0};
      const version={at:Date.now(),auto,state};
      if(old&&(!auto||!old.latest.auto))d.versions.unshift(old.latest);
      d.versions=d.versions.slice(0,10);
      Object.assign(d,{name:title(name),folder:title(folder),latest:version,thumb:thumbnail(),token:randomId(),...options});
      const keep=new Set([version,...d.versions].flatMap(v=>mediaIds(v.state)));
      for(const k of Object.keys(d.files))if(!keep.has(k))delete d.files[k];
      let total=0;
      for(const [key,item] of media){
        if(!d.files[key]?.data)d.files[key]={kind:item.kind,data:await item.read()};
        total+=d.files[key].data.size;
        if(total>limitBytes-headerMax)throw Error('Use shorter source files. Project media exceeds 252 MB.');
      }
      if(owner!==scope()||d.owner!==owner||track!==queue[index])throw Error('Track or account changed. Save again.');
      d.dirty=!!d.cloud;
      await write(d);
      activeDoc={id,track,owner,stamp,name:d.name,folder:d.folder,token:d.token};
      if(d.cloud)syncSoon();
      return d;
    }finally{writing=false}
  }
  async function autosave(){
    const d=activeDoc;
    if(!d||d.owner!==scope()||d.track!==queue[index]||writing||opening||loading||locked||arrangementBusy||!shouldRemember())return;
    if(JSON.stringify(snapshot().state)===d.stamp)return;
    try{await save(d.name,d.folder,d.id,true)}
    catch(e){activeDoc=null;toast('Autosave paused. '+e.message)}
  }
  setInterval(autosave,5000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)autosave()});
  function validate(state){
    const s=state;
    // No URLs, HTML or host handles are imported. Only named controls can be bound.
    assert(s&&Array.isArray(s.tracks)&&s.tracks.length&&s.tracks.length<=8);
    const id=k=>typeof k==='string'&&/^[a-f0-9]{32}$/.test(k);
    for(const t of s.tracks)assert(typeof t.name==='string'&&t.name===title(t.name)&&typeof t.format==='string'&&(t.demo===true||id(t.asset)));
    s.p=presetFile(JSON.stringify({type:'DriftPreset',name:'Project',version:1,p:s.p})).p;
    s.look=cleanLook(s.look);
    assert(['mp3','mp4','wav','m4a','flac','webm'].includes(s.format)&&Number.isInteger(s.visual)&&s.visual>=0&&s.visual<=7);
    assert(typeof s.enabled==='boolean'&&typeof s.spectrum==='boolean'&&typeof s.reactive==='boolean'&&typeof s.particles==='boolean'&&typeof s.dancer==='boolean');
    if(s.edit)checkEdit(s.edit,1201);
    if(s.postEdit)checkEdit(s.postEdit,1201);
    const a=s.arrangement,v=s.design;
    if(a){
      assert(Array.isArray(a.clips)&&a.clips.length<=32&&a.clips.length>0&&Array.isArray(a.markers)&&a.markers.length<=32&&a.markers.every(Number.isFinite));
      for(const c of a.clips){
        assert(Number.isInteger(c.source)&&s.tracks[c.source]&&Number.isInteger(c.lane)&&c.lane>=0&&c.lane<8);
        assert(['rate','endRate','start','from','to','level','endLevel','pan','endPan','fadeIn','fadeOut'].every(k=>Number.isFinite(c[k])));
        assert(c.rate>=.5&&c.rate<=2&&c.endRate>=.5&&c.endRate<=2&&c.start>=0&&c.from>=0&&c.to<=1201);
        for(const [k,x] of Object.entries(c))assert(k==='keys'||typeof x==='boolean'||Number.isFinite(x));
        for(const [k,[,lo,hi]] of Object.entries(audioKeys26))if(c[k]!=null)assert(Number.isFinite(c[k])&&c[k]>=lo&&c[k]<=hi);
        assert(c.to>c.from&&c.fadeIn>=0&&c.fadeOut>=0);
        if(c.keys)validateCurves26(c.keys);
      }
      if(a.mixer)a.mixer=mixer26(a.mixer);
    }
    assert(Array.isArray(v.layers)&&v.layers.length<=8&&Array.isArray(v.lyrics)&&v.lyrics.length<=3000);
    assert(Array.isArray(v.scenes)&&v.scenes.length<=12&&v.scenes.every(x=>Number.isInteger(x)&&x>=0&&x<=6));
    assert(Array.isArray(v.cuts)&&v.cuts.length<=48&&v.cuts.every(l=>Number.isInteger(l.n)&&l.n>=0&&l.n<7&&Number.isFinite(l.start)&&Number.isFinite(l.end)));
    for(const l of v.layers){
      assert(Object.hasOwn(layerKinds,l.kind)&&!l.image&&typeof l.text==='string'&&l.text.length<=160);
      for(const k of ['x','x2','y','y2','size','size2','start','end','opacity'])assert(Number.isFinite(l[k]));
      if(l.keys)validateCurves26(l.keys);
    }
    for(const c of v.lyrics){
      assert(Number.isFinite(c.start)&&Number.isFinite(c.end)&&typeof c.text==='string'&&c.text.length<=400);
      if(c.words)assert(Array.isArray(c.words)&&c.words.length<=400&&c.words.every(w=>Number.isFinite(w.start)&&Number.isInteger(w.at)));
    }
    for(const k of ['period','fade','lyricY','lyricSize'])assert(Number.isFinite(v[k]));
    assert(v.period>=1&&v.period<=120&&v.lyricSize>=1&&v.lyricSize<=15&&v.fade>=0&&v.fade<=5);
    assert(Object.hasOwn(atmospheres26,v.atmosphere)&&Object.hasOwn(style25,v.style));
    assert(mediaIds(s).every(id));
    return s;
  }
  async function pack(d,include=false,version=d.latest){
    const state=version.state,files=[],parts=[];
    for(const key of mediaIds(state)){
      const {kind,data}=d.files[key]||{};
      if(include&&!data)throw Error('Relink missing media before including it.');
      files.push({key,kind,size:include?data.size:0,type:include?data.type:''});
      if(include)parts.push(data);
    }
    const json=new TextEncoder().encode(JSON.stringify({version:1,name:d.name,folder:d.folder,state,files}));
    assert(json.length<=headerMax);
    return checkSize(new Blob(['DRIFT26\n',String(json.length).padStart(8,'0'),json,...parts]));
  }
  async function unpack(b){
    checkSize(b);
    const head=await b.slice(0,16).text(),len=Number(head.slice(8));
    assert(/^DRIFT26\n\d{8}$/.test(head)&&len>1&&len<=headerMax);
    const j=JSON.parse(await b.slice(16,16+len).text(),(k,v)=>{
      assert(!['__proto__','constructor','prototype'].includes(k));return v;
    });
    assert(j.version===1&&title(j.name)&&Array.isArray(j.files)&&j.files.length<=18);
    const state=validate(j.state),ids=mediaIds(state);assert(ids.length===j.files.length);
    let at=16+len;
    const files={},assets=[];
    for(const [i,{key,size,kind,type}] of j.files.entries()){
      assert(key===ids[i]&&Number.isSafeInteger(size)&&size>=0&&at+size<=b.size&&['image','audio','font','movie'].includes(kind));
      const data=size?b.slice(at,at+size,/^(image\/(png|jpe?g|webp|gif)|video\/mp4|audio\/[\w.+-]+)$/.test(type)?type:''):null;
      files[key]={data,kind};assets.push(data);at+=size;
    }
    assert(at===b.size);
    return {name:title(j.name),folder:title(j.folder),files,assets,latest:{at:Date.now(),state},versions:[],rev:0,id:randomId(),owner:scope(),token:randomId()};
  }
  function font(bytes){fontBlob=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))])}
  async function restoreFont(data){
    const face=new FontFace('DriftCustom',await data.arrayBuffer());await face.load();
    for(const f of [...document.fonts])if(f.family==='DriftCustom')document.fonts.delete(f);
    document.fonts.add(face);typefaces.DriftCustom='Custom';fontBlob=data;
  }
  async function open(d,version=d.latest){
    if(opening||writing||locked||loading||arrangementBusy||scope()!==d.owner)throw Error('Finish the current task first.');
    const s=validate(structuredClone(version.state));
    const current=await getDoc(d.id,d.owner);
    if(current?.token!==d.token)throw Error('Project changed. Reopen it from Projects.');
    const missing=mediaIds(s).filter(k=>!d.files[k]?.data);
    if(missing.length)return relink(d,version,missing[0]);
    await autosave();
    opening=true;
    try{
      const tracks=s.tracks.map(t=>{
        if(t.demo)return {...t,url:'demo.mp3'};
        const item={name:t.name,format:t.format,file:d.files[t.asset].data};refs.set(item,t.asset);return item;
      });
      for(const l of s.design.layers)if(l.asset){
        const img=new Image();img.src=URL.createObjectURL(d.files[l.asset].data);
        try{await img.decode()}finally{URL.revokeObjectURL(img.src)}
        imageData.set(img,d.files[l.asset].data);refs.set(img,l.asset);l.image=img;delete l.asset;
      }
      if(scope()!==d.owner)throw Error('Account changed.');
      const first=queue.length;
      queue.push(...tracks);
      if(!await loadTrack(first,false,true)){queue.splice(first,tracks.length);throw Error('Could not open the project audio.')}
      activeDoc=null;put('layerDraft',null);
      if(s.arrangement)await recoverMix25({...s.arrangement,ids:tracks.map((_,i)=>first+i),names:tracks.map(t=>t.name),edit:s.edit},queue);
      else if(s.edit)await applyEdit(s.edit);
      if(s.postEdit)await applyEdit(s.postEdit);
      if(s.font){await restoreFont(d.files[s.font].data);refs.set(fontBlob,s.font)}
      if(s.background){
        const file=d.files[s.background];await useCustom(URL.createObjectURL(file.data),file.kind==='movie');refs.set(custom,s.background);
      }else changeArt(s.visual<7?s.visual:0);
      for(const k of Object.keys(v25))if(Object.hasOwn(s.design,k))v25[k]=s.design[k];
      for(const n of v25.scenes)if(!sceneImages.has(n)){const img=new Image();img.src=art[n];sceneImages.set(n,img)}
      subtitleSource25='';draft25();
      setParams(s.p);enabled=!!s.enabled;update();
      spectrum=!!s.spectrum;particles=!!s.particles;reactive=!!s.reactive;dancer=!!s.dancer;
      applyLook(s.look);motion();format=s.format;exportOpts=s.exportOpts||{};
      saveListening();if(dialog.open)dialog.close();navigate('studio');
      activeDoc={id:d.id,owner:d.owner,name:d.name,folder:d.folder,token:d.token,track:tracks[0],stamp:JSON.stringify(snapshot().state)};
      if(version!==d.latest){
        opening=false;await save(d.name,d.folder,d.id);
      }
      toast('Opened '+d.name);
    }finally{opening=false}
  }
  function choose(accept){
    const f=document.createElement('input');f.type='file';f.accept=accept;
    return new Promise(resolve=>{f.oncancel=()=>resolve(null);f.onchange=()=>resolve(f.files[0]);f.click()});
  }
  const act=fn=>async e=>{
    const b=e?.currentTarget;if(b)b.disabled=true;
    try{await fn()}catch(err){toast(err.message)}finally{if(b)b.disabled=false}
  };
  function relink(d,v,k){
    const kind=d.files[k].kind,t=v.state.tracks.find(x=>x.asset===k);
    popup('Relink media','<p>Choose a replacement for '+h(t?.name||kind)+'. This also updates versions using this source.</p>'+
      '<button class="primary full" id="linkFile26">Choose '+h(kind)+'</button>');
    $('linkFile26').onclick=act(async()=>{
      let data;
      if(!native)data=await choose(({audio:'audio/*',image:'image/*',movie:'video/mp4',font:'.ttf,.otf,.woff2'})[kind]);
      else if(kind==='audio'){
        const selected=await request('open');if(selected?.length)data=await source(selected[0]);
      }else if(kind==='font'){
        const b=await request('readFont');if(b)data=new Blob([Uint8Array.from(atob(b),x=>x.charCodeAt(0))]);
      }else{
        const item=await request('picture',kind==='movie'?{format:'mp4'}:{});if(item)data=await blob(item.url);
      }
      if(!data)return;
      if(kind==='audio')await decodeTrack({file:data});
      d.files[k].data=checkSize(data);await write(d);await open(d,v);
    });
  }
  async function base64(b){
    return new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(r.error);r.readAsDataURL(b);
    });
  }
  let sending=false;
  async function send(data,ext){
    if(sending)throw Error('Another file is being saved.');
    checkSize(data);
    if(!native){
      const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download='Drift.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);return;
    }
    sending=true;
    try{
      await request('startProject');
      const n=384*1024;
      for(let offset=0;offset<data.size;offset+=n)await request('projectPart',{data:await base64(data.slice(offset,offset+n))});
      if(await request('finishProject',{format:ext}))toast('File saved');
    }finally{sending=false}
  }
  async function importFile(){
    const input=native?await request('readProject'):await choose('.drift');
    if(!input)return;
    const d=await unpack(native?await blob(input):input);delete d.assets;
    await write(d);await list();details(d);
  }
  function fields(d){
    return '<label class="field">Project name<input id="name26" maxlength="64" value="'+h(d?.name||queue[index]?.name||'')+'"></label>'+
      '<label class="field">Folder<input id="folder26" maxlength="64" placeholder="Unfiled" value="'+h(d?.folder||'')+'"></label>';
  }
  function saveAs(){
    const d=activeDoc?.owner===scope()&&activeDoc.track===queue[index]?activeDoc:null;
    popup('Save project',fields(d)+'<p>Stores audio, visuals and any custom font on this device. Autosaves changes while you edit when session restore is on. Keeps ten previous save points.</p>'+
      (d?'<button id="point26" class="primary full">Save point</button>':'')+
      '<button id="create26" class="'+(d?'secondary':'primary')+' full">Save as new project</button>');
    const run=id=>act(async()=>{
      await save($('name26').value,$('folder26').value,id);
      dialog.close();toast('Project saved');await list();
    });
    if(d)$('point26').onclick=run(d.id);
    $('create26').onclick=run();
  }
  function details(d){
    const s=d.latest.state;
    popup(d.name,'<p>'+s.tracks.length+' source(s) · '+s.design.layers.length+' layers · '+s.design.lyrics.length+' lines</p>'+
      '<button id="launch26" class="primary full">Open in Studio</button>'+
      '<details><summary>Manage project</summary>'+fields(d)+'<button id="rename26" class="secondary full">Save details</button>'+
      '<button id="clone26" class="secondary full">Duplicate</button><button id="delete26" class="subbtn full danger">Delete local project</button></details>'+
      '<details><summary>Version history ('+d.versions.length+')</summary>'+d.versions.map((v,i)=>'<button class="secondary full" data-version="'+i+'">Restore '+new Date(v.at).toLocaleString()+'</button>').join('')+'</details>'+
      '<details><summary>Share a .drift file</summary><p>Always includes edits, lyrics and source names. Only include media and fonts you have permission to share.</p>'+
      '<label><input type="checkbox" id="bundle26"> Include audio, artwork, video and fonts</label><button id="share26" class="secondary full">Export .drift</button></details>'+
      syncControls(d));
    $('launch26').onclick=act(()=>open(d));
    $('share26').onclick=act(async()=>send(await pack(d,$('bundle26').checked),'drift'));
    const manage=async copy=>{
      const name=title($('name26').value);if(!name)throw Error('Enter a name.');
      const next={...d,name,folder:title($('folder26').value)};
      if(copy)Object.assign(next,{guest:false,name:title(name+' copy'),id:randomId(),rev:0,cloud:false,dirty:false,token:randomId()});
      else if(activeDoc?.id===d.id)Object.assign(activeDoc,{name,folder:next.folder});
      await updateDoc(next);dialog.close();await list();
    };
    $('rename26').onclick=act(()=>manage(false));$('clone26').onclick=act(()=>manage(true));
    $('delete26').onclick=()=>{
      popup('Delete local project?','<p>All saved versions and local media in this project will be removed.</p><button class="secondary full danger" id="confirm26">Delete project</button>');
      $('confirm26').onclick=act(async()=>{
        if(activeDoc?.id===d.id)activeDoc=null;
        await tx(s=>s.delete(path(d.id,d.owner)),true);dialog.close();await list();
      });
    };
    for(const b of inner.querySelectorAll('[data-version]'))b.onclick=act(()=>open(d,d.versions[+b.dataset.version]));
    bindCloud(d);
  }
  async function list(){
    const seq=++serial,owner=scope();
    toolbar('Projects',chip('import26','folder-open','Import')+chip('save26','bookmark','Save','primary'));
    $('save26').onclick=saveAs;$('import26').onclick=act(importFile);
    $('tools').innerHTML='<label class="search"><input type="search" id="find26" placeholder="Search projects"></label><select id="folders26" aria-label="Filter folder"><option value="">All folders</option></select><button class="secondary" id="stars26" aria-pressed="false">★ Favorites</button>';
    const docs=(await all(owner)).sort((x,y)=>y.latest.at-x.latest.at);
    if(seq!==serial||viewName!=='projects'||scope()!==owner)return;
    for(const f of new Set(docs.map(d=>d.folder).filter(Boolean)))$('folders26').add(new Option(f,f));
    let stars=false;
    function render(){
      const q=$('find26').value.trim().toLowerCase(),folder=$('folders26').value;
      const found=docs.filter(d=>(!stars||d.star)&&(!folder||folder===d.folder)&&(d.name+' '+d.folder).toLowerCase().includes(q));
      $('list').innerHTML=found.map((d,i)=>'<article class="project26"><button class="pick" data-project="'+i+'"><span class="cover"></span><span class="details"><strong>'+h(d.name)+'</strong><small>'+h(d.folder||'Unfiled')+' · '+new Date(d.latest.at).toLocaleDateString()+'</small><small>'+h(d.problem||(d.cloud?d.dirty?'Sync pending':'Synced':d.latest.auto?'Autosaved':'On this device'))+'</small></span></button><button class="star26" aria-label="Favorite" aria-pressed="'+!!d.star+'">'+(d.star?'★':'☆')+'</button></article>').join('')||
        '<p class="hint">'+(docs.length?'No matching projects.':'Save the current Studio session or import a .drift file. Earlier settings-only projects stay in Library.')+'</p>';
      [...$('list').querySelectorAll('.project26')].forEach((row,i)=>{
        const d=found[i];row.querySelector('.cover').style.backgroundImage='url('+(d.thumb||art[d.latest.state.visual]||art[0])+')';
        row.firstChild.onclick=act(async()=>{
          if(owner!==scope())return;
          const fresh=await getDoc(d.id,owner);if(fresh)details(fresh);else await list();
        });
        row.lastChild.onclick=act(async()=>{
          const fresh=await getDoc(d.id,owner);if(!fresh||owner!==scope())return;
          fresh.star=d.star=!fresh.star;await write(fresh);render();
        });
      });
    }
    $('find26').oninput=$('folders26').onchange=render;
    $('stars26').onclick=e=>{stars=!stars;e.currentTarget.setAttribute('aria-pressed',stars);render()};
    render();
  }
  async function updateDoc(d){
    const current=await getDoc(d.id,d.owner);
    if(current&&current.token!==d.token)throw Error('Project changed. Reopen it from Projects.');
    if(current)d.rev=current.rev;
    d.token=randomId();d.dirty=!!d.cloud;
    if(activeDoc?.id===d.id)activeDoc.token=d.token;
    await write(d);if(d.cloud)syncSoon();
  }
  function syncControls(d){
    if(!connected())return '<p>Sign in before saving to create account projects. Local projects remain on this device.</p>';
    return '<details><summary>Drift Home · '+(d.cloud?'On':'Off')+'</summary>'+
      '<p>Sync the latest edits and source names to this account. Earlier versions stay here. Only upload files you have permission to use.</p>'+
      '<label><input type="checkbox" id="media26" '+(d.include?'checked':'')+'> Include all audio, artwork, video and fonts in future saves</label>'+
      '<button id="cloud26" class="primary full">'+(d.cloud?'Save sync settings':'Enable automatic sync')+'</button>'+
      community26.collaboration(d)+
      (d.cloud&&!d.guest?'<button id="stop26" class="secondary full">Remove server copy and keep local</button>':'')+
      '<p>'+h(d.problem||(!account.studioVersion?'Waiting for the Drift Home project update.':'Changes sync when online.'))+'</p></details>';
  }
  function bindCloud(d){
    if(!$('cloud26'))return;
    community26.bindCollab(account,d);
    $('cloud26').onclick=act(async()=>{
      d.include=$('media26').checked;d.cloud=true;d.removing=false;d.problem='';
      await updateDoc(d);dialog.close();await list();
    });
    if($('stop26'))$('stop26').onclick=act(async()=>{
      d.removing=true;await updateDoc(d);dialog.close();await list();
    });
    $('delete26').disabled=!!d.cloud;
  }
  function syncSoon(){if(connected())queueHome()}
  const partSize=196608;
  // Array keys cannot overlap project records, whose keys are strings. Keep
  // just one partial download per account and resume only the exact revision.
  async function download(owner,item,call){
    const range=IDBKeyRange.bound([owner,0],[owner,2000]);
    const parts=await tx(s=>s.getAll(range));
    if(parts.some((r,i)=>r.token!==item.token||r.id!==item.id||r.part!==i)){
      await tx(s=>s.delete(range),true);parts.length=0;
    }
    while(parts.length*partSize<item.size){
      const part=parts.length,r=await call({...item,op:'get',part});
      const data=new Blob([Uint8Array.from(atob(r.data),c=>c.charCodeAt(0))]);
      assert(data.size===Math.min(item.size-part*partSize,partSize));
      const row={id:item.id,token:item.token,part,data};
      await tx(s=>s.put(row,[owner,part]),true);parts.push(row);
    }
    const file=new Blob(parts.map(r=>r.data));assert(file.size===item.size);
    try{return await unpack(file)}finally{await tx(s=>s.delete(range),true)}
  }
  async function sync(user){
    const owner=user.space;
    const call=async cmd=>{
      if(user!==account||user.leaving)throw Error('Account changed.');
      const v=await community26.guarded(user,'#'+JSON.stringify(cmd),false);
      if(user!==account||user.leaving||!v)throw Error('Sync interrupted.');
      return v;
    };
    let changed=false;
    try{
      const remote=(await call({op:'list'})).items;
      const docs=await all(owner);
      async function fork(d){
        const copy={...d,guest:false,id:randomId(),name:title('Local · '+d.name),cloud:false,rev:0,dirty:false,problem:'Kept local after a remote change'};
        await write(copy);
        if(activeDoc?.id===d.id)Object.assign(activeDoc,{id:copy.id,name:copy.name});
      }
      for(const d of docs.filter(x=>x.cloud)){
        const live=remote.find(x=>x.id===d.id);
        if(d.removing){
          if(live&&live.rev!==d.rev){d.problem='Remote version changed. Open a fresh copy first.';await write(d);continue}
          if(live)await call({...live,op:'remove'});
          Object.assign(d,{rev:0,cloud:false,dirty:false,removing:false,problem:''});await write(d);changed=true;continue;
        }
        if(live&&live.token===d.token){
          if(d.dirty||d.rev!==live.rev){d.rev=live.rev;d.dirty=false;d.problem='';await write(d);changed=true}
          continue;
        }
        if((live?.rev||0)!==d.rev){
          if(!live){
            await fork(d);await tx(s=>s.delete(path(d.id,owner)),true);changed=true;
          }
          continue;
        }
        if(!d.dirty)continue;
        const b=await pack(d,d.include),info={id:d.id,token:d.token,rev:d.rev,size:b.size};
        let {part}=await call({...info,op:'begin'});
        while(part*partSize<b.size){
          const data=await base64(b.slice(part*partSize,(part+1)*partSize));
          await call({...info,op:'part',part,data});part++;
          if(user.queued||document.hidden){user.queued=!document.hidden;return}
        }
        const {rev}=await call({...info,op:'commit'});
        const next=await getDoc(d.id,owner);
        if(next){next.rev=rev;next.dirty=next.token!==d.token;next.problem='';await write(next)}
        changed=true;
      }
      for(const item of remote){
        const d=docs.find(x=>x.id===item.id);
        if(d?.removing||d?.rev===item.rev||d?.token===item.token||!d?.cloud&&d)continue;
        assert(Number.isSafeInteger(item.size)&&item.size>0&&item.size<=limitBytes);
        const next=await download(owner,item,call);delete next.assets;
        const prev=await getDoc(item.id,owner);
        if(prev?.token!==d?.token||owner!==scope())continue;
        if(prev&&(prev.dirty||activeDoc?.id===item.id))await fork(prev);
        for(const [k,m] of Object.entries(next.files))if(!m.data&&prev?.files[k]?.data)m.data=prev.files[k].data;
        if(prev&&!prev.dirty){
          next.versions=[prev.latest,...prev.versions].slice(0,10);
          for(const key of new Set(next.versions.flatMap(v=>mediaIds(v.state))))next.files[key]??=prev.files[key];
        }
        // Consent to upload additional originals is specific to this device.
        await write({...next,guest:!!item.guest,id:item.id,rev:item.rev,token:item.token,owner,cloud:true,include:!!prev?.include,star:!!prev?.star});
        changed=true;
      }
    }catch(err){
      if(user===account)user.projectError=/Unlock/.test(err.message)?err.message:'Project transfer paused. Will retry when online.';
      return;
    }
    user.projectError='';
    if(changed&&viewName==='projects'&&!dialog.open)await list();
  }
  function template(vertical,loop){
    format='mp4';exportOpts={template:vertical?'short':'youtube',orientation:vertical?'portrait':'landscape'};
    if(loop){exportOpts.fromSec='0';exportOpts.toSec=String(Math.min(deck.length,8*active().speed))}
  }
  return {template,sync,list,get:getDoc,save,open,pack,unpack,send,exportFields,font,syncSoon};
})();
