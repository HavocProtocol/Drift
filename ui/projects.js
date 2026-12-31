'use strict';
// Editable projects are separate from the small 2.5 account presets. The media
// table belongs to the project, so revisions can share unmodified Blobs.
const projects26=(()=>{
  const limitBytes=256*1024*1024,headerMax=4*1024*1024;
  const scope=()=>account?.space||'local';
  const path=(id,owner=scope())=>owner+'/'+id;
  const refs=new WeakMap(),imageData=new WeakMap();
  let db,activeDoc,fontBlob,exportOpts={},writing=false,opening=false,serial=0,pendingSave;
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
    return blob(t.url||await media27.nativeSource(t));
  }
  function snapshot(){
    const track=queue[index],mix=arrangements.get(track),items=mix?.refs||[track];
    const media=new Map();
    function use(obj,kind,read){
      const id=uid(obj);media.set(id,{kind,read});return id;
    }
    const tracks=items.map(t=>({name:title(t.name)||'Track',format:title(t.format).slice(0,12),demo:!!t.demo,
      asset:t.demo?null:use(t,'audio',()=>source(t))}));
    const design={...v25,layers:v25.layers.map(({image,...l})=>image?{...l,asset:use(image,'image',()=>imageData.get(image)||image.driftCover||blob(image.src))}:l)};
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
  function save(...args){
    if(writing)return Promise.reject(Error('Wait for the current save to finish.'));
    return pendingSave=saveProject(...args).finally(()=>{pendingSave=null});
  }
  async function saveProject(name,folder='',id=randomId(),auto=false,options={},label='',template=null,leaving=false){
    if(!deck.buf||loading&&!leaving||locked||writing||opening||arrangementBusy)throw Error('Wait for the current operation to finish.');
    const owner=scope(),track=queue[index],current=snapshot();
    const state=template?validate(history29.select(current.state,template,[1,2,3])):current.state;
    const stamp=JSON.stringify(state),position=deck.time;
    if(!title(name))throw Error('Enter a project name.');
    writing=true;
    try{
      const old=await getDoc(id,owner);
      if((auto||activeDoc?.id===id)&&(!old||activeDoc?.token!==old.token))throw Error('Project changed. Save a copy to keep your edits.');
      const d=old||{id,owner,versions:[],files:{},rev:0};
      const version={at:Date.now(),auto,state,label:title(label),position};
      if(old)d.versions=history29.history(d,version.at,auto);
      Object.assign(d,{name:title(name),folder:title(folder),latest:version,thumb:template?'':thumbnail(),token:randomId(),...options});
      const keep=new Set([version,...d.versions].flatMap(v=>mediaIds(v.state)));
      for(const k of Object.keys(d.files))if(!keep.has(k))delete d.files[k];
      let total=0;
      for(const key of mediaIds(state)){
        const item=current.media.get(key);
        if(!d.files[key]?.data){
          const data=await item.read();
          d.files[key]={kind:item.kind,data,bytes:data.size,sum:await fingerprint(data)};
        }
        total+=d.files[key].data.size;
        if(total>limitBytes-headerMax)throw Error('Use shorter source files. Project media exceeds 252 MB.');
      }
      if(owner!==scope()||d.owner!==owner||!leaving&&track!==queue[index])throw Error('Track or account changed. Save again.');
      d.dirty=!!d.cloud;
      await write(d);
      if(!template&&track===queue[index])activeDoc={id,track,owner,stamp,name:d.name,folder:d.folder,token:d.token};
      if(d.cloud)syncSoon();
      return d;
    }finally{writing=false}
  }
  async function autosave(strict=false,leaving=false){
    if(strict&&writing)await pendingSave;
    const d=activeDoc;
    if(!d||d.owner!==scope()||d.track!==queue[index]||writing||opening||loading&&!leaving||locked||arrangementBusy||!shouldRemember())return;
    try{
      if(JSON.stringify(snapshot().state)===d.stamp)return;
      await save(d.name,d.folder,d.id,true,{},'',null,leaving);
    }catch(e){
      if(strict)throw e;
      if(!d.warned)toast('Autosave paused. '+e.message);
      d.warned=true;
    }
  }
  async function beforeTrackChange(){
    if(!opening)await autosave(true,true);
  }
  function depart(){
    const current=activeDoc;
    if(current)autosave(false,true).finally(()=>{
      if(activeDoc?.track===current.track)activeDoc=null;
    });
  }
  setInterval(autosave,3000);
  let checkpoint;
  document.addEventListener('change',()=>{
    if(!activeDoc)return;
    clearTimeout(checkpoint);checkpoint=setTimeout(autosave,650);
  });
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
    if(typeof video29!=='undefined')video29.validate(v,assert);
    for(const k of ['period','fade','lyricY','lyricSize'])assert(Number.isFinite(v[k]));
    assert(v.period>=1&&v.period<=120&&v.lyricSize>=1&&v.lyricSize<=15&&v.fade>=0&&v.fade<=5);
    assert(Object.hasOwn(atmospheres26,v.atmosphere)&&Object.hasOwn(style25,v.style));
    assert(mediaIds(s).every(id));
    return s;
  }
  // Hash whole files in bounded blocks. The same manifest works for an omitted
  // file, a decoded WAV from either host and a browser File. No paths travel.
  const fingerprints=new WeakMap();
  async function fingerprint(data){
    if(fingerprints.has(data))return fingerprints.get(data);
    const chunk=1048576,hash=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const parts=new Uint8Array(Math.ceil(data.size/chunk)*32);
    for(let pos=0;pos<data.size;pos+=chunk){
      parts.set(await hash(await data.slice(pos,pos+chunk).arrayBuffer()),pos/chunk*32);
    }
    const sum=Array.from(await hash(parts),n=>n.toString(16).padStart(2,'0')).join('');
    fingerprints.set(data,sum);return sum;
  }
  async function matches(record,data){
    return !!record?.sum&&record.bytes===data?.size&&record.sum===await fingerprint(data);
  }
  const kindNames={audio:'Audio',image:'Artwork',movie:'Video',font:'Fonts'};
  const bytes=n=>n>=1048576?(n/1048576).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B';
  const missingKeys=(d,v=d.latest)=>mediaIds(v.state).filter(k=>!d.files[k]?.data?.size);
  function storage(d,v=d.latest){
    const current=new Set(mediaIds(v.state));
    const used={total:0,current:0,history:0,missing:missingKeys(d,v).length,audio:0,image:0,movie:0,font:0};
    for(const [key,file] of Object.entries(d.files)){
      const n=file.data?.size||0;
      used.total+=n;
      if(current.has(key)){used.current+=n;used[file.kind]+=n}
      else used.history+=n;
    }
    return used;
  }
  function differences(a,b){
    const lines=[],different=(x,y)=>JSON.stringify(x)!==JSON.stringify(y);
    const group=(name,x,y)=>{
      if(!different(x,y))return;
      if(Array.isArray(x)&&Array.isArray(y)){
        const edited=x.filter((item,i)=>i<y.length&&different(item,y[i])).length;
        lines.push(name+' · '+x.length+' → '+y.length+(edited?' · '+edited+' changed':''));
      }else lines.push(name+' changed');
    };
    group('Source tracks',a.tracks,b.tracks);group('Audio edits',[a.edit,a.postEdit],[b.edit,b.postEdit]);
    group('Clips',a.arrangement?.clips||[],b.arrangement?.clips||[]);
    group('Markers',a.arrangement?.markers||[],b.arrangement?.markers||[]);
    group('Mixer',a.arrangement?.mixer,b.arrangement?.mixer);
    for(const key of new Set([...Object.keys(a.p),...Object.keys(b.p)])){
      const x=a.p[key],y=b.p[key];
      if(different(x,y))lines.push('Effects · '+key+(typeof x==='number'&&typeof y==='number'?' · '+x+' → '+y:' changed'));
    }
    if(a.enabled!==b.enabled)lines.push('Effects turned '+(b.enabled?'on':'off'));
    const {layers,lyrics,...design}=a.design,{layers:layers2,lyrics:lyrics2,...design2}=b.design;
    group('Layers',layers,layers2);group('Lyrics',lyrics,lyrics2);group('Video design',design,design2);
    for(const [key,name] of Object.entries({background:'Background',font:'Font',visual:'Scene',look:'Look',spectrum:'Spectrum',
      particles:'Particles',reactive:'Beat effects',dancer:'Dancer',format:'Export format',exportOpts:'Export settings'}))group(name,a[key],b[key]);
    return lines;
  }
  async function pack(d,include=false,version=d.latest){
    const state=version.state,files=[],parts=[];
    for(const key of mediaIds(state)){
      const file=d.files[key]||{}, {kind,data}=file;
      if(include&&!data)throw Error('Relink missing media before including it.');
      const sum=data?file.sum||await fingerprint(data):file.sum;
      if(data)file.sum=sum;
      files.push({key,kind,size:include?data.size:0,type:include?data.type:'',sum,bytes:data?.size||file.bytes});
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
    for(const [i,{key,size,kind,type,sum,bytes}] of j.files.entries()){
      assert(key===ids[i]&&Number.isSafeInteger(size)&&size>=0&&at+size<=b.size&&['image','audio','font','movie'].includes(kind));
      const data=size?b.slice(at,at+size,/^(image\/(png|jpe?g|webp|gif)|video\/mp4|audio\/[\w.+-]+)$/.test(type)?type:''):null;
      if(sum!=null)assert(typeof sum==='string'&&/^[a-f0-9]{64}$/.test(sum)&&Number.isSafeInteger(bytes)&&bytes>0&&bytes<=limitBytes&&(!size||size===bytes));
      if(data&&sum&&await fingerprint(data)!==sum)throw Error('Damaged project media. Request another copy.');
      files[key]={data,kind,...(sum?{sum,bytes}:{})};assets.push(data);at+=size;
    }
    assert(at===b.size);
    return {name:title(j.name),folder:title(j.folder),files,assets,latest:{at:Date.now(),state},versions:[],rev:0,id:randomId(),owner:scope(),token:randomId()};
  }
  function font(bytes){fontBlob=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))])}
  async function restoreFont(data){
    const face=await video29.font(data);
    for(const f of [...document.fonts])if(f.family==='DriftCustom')document.fonts.delete(f);
    document.fonts.add(face);typefaces.DriftCustom='Custom';fontBlob=data;
  }
  async function open(d,version=d.latest){
    if(opening||writing||locked||loading||arrangementBusy||scope()!==d.owner)throw Error('Finish the current task first.');
    const s=validate(structuredClone(version.state));
    const current=await getDoc(d.id,d.owner);
    if(current?.token!==d.token)throw Error('Project changed. Reopen it from Projects.');
    if(missingKeys(d,version).length)return relink(d,version);
    await autosave(true);
    if(scope()!==d.owner||(await getDoc(d.id,d.owner))?.token!==d.token)throw Error('A newer save is available. Reopen Projects.');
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
      if(shouldRemember()&&version.auto&&version.position>0&&version.position<deck.length-.1){deck.seek(version.position);transport()}
      saveListening();if(dialog.open)dialog.close();navigate('studio');
      activeDoc={id:d.id,owner:d.owner,name:d.name,folder:d.folder,token:d.token,track:tracks[0],stamp:JSON.stringify(snapshot().state)};
      if(version!==d.latest){
        opening=false;await save(d.name,d.folder,d.id,false,{},'Restored · '+(version.label||new Date(version.at).toLocaleString()));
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
  const assetName=(s,k,kind)=>s.tracks.find(x=>x.asset===k)?.name||
    (s.background===k?'Background':s.font===k?'Custom font':'Layer '+(s.design.layers.findIndex(l=>l.asset===k)+1))+' · '+kindNames[kind];
  async function pickMedia(kind){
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
    checkSize(data);
    if(!data.size)throw Error('The selected file is empty.');
    if(kind==='audio')await decodeTrack({file:data});
    else if(kind==='font')await video29.font(data);
    else{
      const url=URL.createObjectURL(data);
      try{
        if(kind==='image'){const img=new Image();img.src=url;await img.decode()}
        else await new Promise((resolve,reject)=>{
          const video=document.createElement('video');video.preload='metadata';
          video.onloadedmetadata=()=>video.videoWidth?resolve():reject(Error('Choose a video.'));
          video.onerror=()=>reject(Error('Choose a supported MP4 video.'));video.src=url;
        });
      }finally{URL.revokeObjectURL(url)}
    }
    return data;
  }
  async function folderTracks(){
    if(native)return await request('openFolder')||[];
    const picker=document.createElement('input');picker.type='file';picker.webkitdirectory=true;
    return new Promise(resolve=>{
      picker.oncancel=()=>resolve([]);
      picker.onchange=()=>resolve([...picker.files].filter(f=>f.type.startsWith('audio/')&&f.webkitRelativePath.split('/').length===2).slice(0,50).map(fileTrack));
      picker.click();
    });
  }
  async function folderMatches(d,v,tracks,progress){
    const pending=v.state.tracks.filter(t=>t.asset&&!d.files[t.asset].data&&d.files[t.asset].sum);
    const key=s=>title(s).normalize('NFC').toLowerCase(),found={};
    for(const t of tracks.slice(0,50)){
      const candidates=pending.filter(x=>!found[x.asset]&&key(x.name)===key(t.name));
      if(!candidates.length)continue;
      if(!progress(title(t.name)))return null;
      try{
        const data=await source(t);
        for(const {asset} of candidates)if(await matches(d.files[asset],data))found[asset]=data;
      }catch{/* A moved or unreadable file must not discard earlier matches. */}
    }
    return found;
  }
  function relink(d,v){
    const missing=missingKeys(d,v);
    const canScan=missing.some(k=>d.files[k].kind==='audio'&&d.files[k].sum);
    const sync=d.cloud&&d.include&&v===d.latest;
    popup('Relink media','<div class="home26"><p>'+missing.length+' missing · Changes also apply to versions using these files.'+
      (sync?' This project syncs media. Added files will be uploaded.':'')+'</p>'+
      (canScan?'<button class="primary full" id="folder27">Find audio in a folder</button><small>Checks up to 50 tracks directly in the selected folder. Only same-name, byte-identical audio is linked automatically. Choose other replacements individually.</small>':'')+
      '<p id="repairStatus27" role="status"></p>'+
      missing.map((k,i)=>'<article><strong>'+h(assetName(v.state,k,d.files[k].kind))+'</strong><small>'+kindNames[d.files[k].kind]+
        (d.files[k].bytes?' · '+bytes(d.files[k].bytes):' · No fingerprint')+'</small><button id="pick27'+i+'">Choose file</button></article>').join('')+
      '<button id="back27" class="subbtn full">Back to project</button></div>');
    const status=$('repairStatus27'),back=()=>details(d);
    $('back27').onclick=back;
    async function apply(found){
      const files={...d.files};
      for(const [k,data] of Object.entries(found))files[k]={kind:files[k].kind,data,bytes:data.size,sum:await fingerprint(data)};
      const next={...d,files};
      if([d.latest,...d.versions].some(x=>storage(next,x).current>limitBytes-headerMax))throw Error('These files would exceed 252 MiB in a version.');
      if(d.owner!==scope()||writing||opening)throw Error('Project changed. Open it again.');
      const latest=await getDoc(d.id,d.owner);
      if(latest?.token!==d.token)throw Error('Project changed. Open it again.');
      // Repairing a private copy should never start an upload without consent.
      if(sync)await updateDoc({...latest,files});
      else if(!await publish(d.owner,d.id,d,(s,current,key)=>s.put({...current,files},key)))throw Error('Project changed. Open it again.');
      const fresh=await getDoc(d.id,d.owner);
      if(!fresh||scope()!==d.owner)return;
      const version=v===d.latest?fresh.latest:fresh.versions[d.versions.indexOf(v)];
      if(missingKeys(fresh,version).length)relink(fresh,version);
      else if(version===fresh.latest)details(fresh);
      else compare(fresh,version);
      toast('Linked '+Object.keys(found).length+' file(s)');
    }
    if(canScan)$('folder27').onclick=act(async()=>{
      const tracks=await folderTracks();if(!tracks.length)return;
      const found=await folderMatches(d,v,tracks,name=>{
        status.textContent='Checking '+name+'…';return status.isConnected&&dialog.open&&scope()===d.owner;
      });
      if(!found||!status.isConnected||!dialog.open)return;
      if(!Object.keys(found).length){status.textContent='No exact matches. Choose files individually.';return}
      await apply(found);
    });
    missing.forEach((k,i)=>$('pick27'+i).onclick=act(async()=>{
      const file=d.files[k],data=await pickMedia(file.kind);
      if(!data||!status.isConnected||!dialog.open||d.owner!==scope())return;
      if(await matches(file,data))return apply({[k]:data});
      popup('Use a replacement?','<p>'+h(assetName(v.state,k,file.kind))+' · '+bytes(data.size)+'</p>'+
        '<p>'+(file.sum?'The contents differ.':'This project has no fingerprint for this file.')+
        ' Check timing and appearance after replacing it. All versions using this file will change.</p>'+
        '<button class="primary full" id="replace27">'+(sync?'Replace and sync':'Use replacement')+'</button>'+
        '<button class="subbtn full" id="cancel27">Cancel</button>');
      $('replace27').onclick=act(()=>apply({[k]:data}));$('cancel27').onclick=()=>relink(d,v);
    }));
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
    popup('Save project',fields(d)+'<label class="field">Save point label (optional)<input id="label29" maxlength="64" placeholder="Before the final mix"></label>'+
      '<p>Stores audio, artwork and fonts on this device. Keeps ten save points and two earlier autosaves. '+
      (shouldRemember()?'Autosave checks for edits every three seconds.':'Enable playback restoration in Settings for autosave.')+'</p>'+
      (d?'<button id="point26" class="primary full">Save point</button>':'')+
      '<button id="create26" class="'+(d?'secondary':'primary')+' full">Save as new project</button>');
    const run=id=>act(async()=>{
      const name=$('name26').value,folder=$('folder26').value,label=$('label29').value;
      if(writing)await pendingSave;
      if(id&&(d.owner!==scope()||activeDoc?.id!==id||d.track!==queue[index]))throw Error('Reopen the project before saving.');
      await save(name,folder,id,false,{},label);
      dialog.close();toast('Project saved');await list();
    });
    if(d)$('point26').onclick=run(d.id);
    $('create26').onclick=run();
  }
  function mediaPanel(d,v=d.latest){
    const use=storage(d,v),ids=mediaIds(v.state);
    return '<details><summary>Media storage · '+bytes(use.total)+'</summary><div class="projectInfo27">'+
      Object.entries(kindNames).map(([key,label])=>'<div><span>'+label+'</span><b>'+bytes(use[key])+'</b></div>').join('')+
      '<div><span>This version</span><b>'+bytes(use.current)+'</b></div><div><span>Other versions only</span><b>'+bytes(use.history)+'</b></div>'+
      '<small>Media on this device, counted once per project asset. Excludes edit data and previews.</small>'+
      ids.map(k=>'<div><span>'+h(assetName(v.state,k,d.files[k].kind))+'</span><b>'+(d.files[k].data?bytes(d.files[k].data.size):'Missing')+'</b></div>').join('')+
      '</div></details>';
  }
  function versionName(v){
    return (v.label?v.label+' · ':'')+(v.rev?'Revision '+v.rev:v.auto?'Autosave':'Save point')+' · '+new Date(v.at).toLocaleString();
  }
  function compare(d,v){
    const versions=[d.latest,...d.versions].filter(x=>x!==v),missing=missingKeys(d,v).length;
    popup('Compare versions','<div class="home26"><label class="field">From<select id="compare27">'+versions.map((x,i)=>
      '<option value="'+i+'">'+(i===0?'Current · ':'')+h(versionName(x))+'</option>').join('')+
      '</select></label><strong>To '+h(versionName(v))+'</strong><div id="changes27" role="status"></div>'+mediaPanel(d,v)+
      '<p>Restore keeps the current version in history.'+(d.cloud?' The restored version will sync to Drift Home.':'')+
      ' A separate copy stays on this device.</p>'+
      '<button class="primary full" id="restore27">'+(missing?'Relink '+missing+' missing file(s)':'Restore in Studio')+'</button>'+
      '<button class="secondary full" id="restoreCopy27">Save version as a separate copy</button>'+
      '<button class="subbtn full" id="back27">Back to project</button></div>');
    const update=()=>{
      $('changes27').innerHTML=history29.compare(versions[+$('compare27').value].state,v.state);
    };
    $('compare27').onchange=update;update();
    $('back27').onclick=()=>details(d);
    $('restore27').onclick=act(()=>open(d,v));
    $('restoreCopy27').onclick=act(async()=>{
      if(scope()!==d.owner)throw Error('Account changed.');
      const copy={id:randomId(),owner:d.owner,name:title('Restored · '+d.name),folder:d.folder,token:randomId(),
        latest:{at:Date.now(),state:v.state},versions:[],rev:0,files:Object.fromEntries(mediaIds(v.state).map(k=>[k,d.files[k]]))};
      await write(copy);await list();if(scope()===copy.owner)details(copy);
    });
  }
  function sharing(d){
    const s=d.latest.state,ids=mediaIds(s),missing=missingKeys(d).length;
    return '<details id="portable27"><summary>Share a .drift file</summary>'+
      '<div class="projectInfo27"><strong>Package preview</strong><span>'+h(d.name)+(d.folder?' · '+h(d.folder):'')+'</span>'+
      '<span>'+h(s.tracks.map(t=>t.name).join(', '))+'</span>'+
      '<small>Includes the latest edits, source names, media fingerprints, layer text and '+s.design.lyrics.length+' lyric lines. Earlier versions, comments and local paths stay out.</small>'+
      '<label><input type="checkbox" id="bundle26" '+(missing||!ids.length?'disabled':'')+'> Include audio, artwork, video and fonts</label>'+
      (missing?'<small>Relink '+missing+' missing file(s) to include media.</small>':'')+
      '<div id="contents27" role="status"></div></div><p>Only include material you have permission to share.</p>'+
      '<button id="share26" class="secondary full" disabled>Export .drift</button></details>';
  }
  function bindSharing(d){
    const panel=$('portable27'),bundle=$('bundle26'),button=$('share26'),contents=$('contents27');
    let preview,attempt=0;
    panel.ontoggle=bundle.onchange=async()=>{
      const run=++attempt;preview=null;button.disabled=true;
      if(!panel.open)return;
      const include=bundle.checked,ids=mediaIds(d.latest.state);
      contents.textContent='Checking package…';
      try{
        const data=await pack(d,include);
        if(run!==attempt||!panel.isConnected||scope()!==d.owner)return;
        preview=data;
        contents.innerHTML='<strong>'+bytes(data.size)+' · '+(include||!ids.length?'Ready to open':'Recipient supplies media')+'</strong>'+
          ids.map(k=>'<small>'+h(assetName(d.latest.state,k,d.files[k].kind))+' · '+(include?bytes(d.files[k].data.size):'Omitted')+'</small>').join('');
        button.disabled=false;
      }catch(err){if(run===attempt)contents.textContent=err.message}
    };
    button.onclick=act(async()=>{
      if(!preview||scope()!==d.owner||(await getDoc(d.id,d.owner))?.token!==d.token)throw Error('Reopen the project to update the preview.');
      await send(preview,'drift');
    });
  }
  // String keys outside the document prefix keep these settings out of sync,
  // project packages and the resumable download ranges.
  const templatePath=(owner,id)=>'template29/'+owner+'/'+id;
  const templates=owner=>tx(s=>s.getAll(IDBKeyRange.bound(templatePath(owner,''),templatePath(owner,'\uffff'))));
  async function saveTemplate(name,state,owner){
    name=title(name);
    if(!name)throw Error('Name the template.');
    if((await templates(owner)).length>=40)throw Error('Remove an older template first.');
    if(scope()!==owner)throw Error('Account changed.');
    const id=randomId(),settings=history29.template(state);
    await tx(s=>s.put({name,id,settings,at:Date.now()},templatePath(owner,id)),true);
  }
  function nameTemplate(name,state,owner){
    popup('Save a template','<label class="field">Template name<input id="templateName29" maxlength="64" value="'+h(name)+'"></label>'+
      '<p>Reuse effects, visuals, title placement and export settings on this device. Audio, images, custom fonts, lyrics and original titles stay out.</p>'+
      '<button class="primary full" id="storeTemplate29">Save template</button>');
    $('storeTemplate29').onclick=act(async()=>{
      await saveTemplate($('templateName29').value,state,owner);await showTemplates(owner);
    });
  }
  async function showTemplates(owner){
    const items=(await templates(owner)).sort((a,b)=>b.at-a.at);
    if(scope()!==owner)return;
    popup('Project templates','<div class="home26"><p>Start a separate local project with the audio currently in Studio.</p>'+
      '<button id="currentTemplate29" class="secondary full">Save Studio settings as a template</button>'+
      items.map((t,i)=>'<article><strong>'+h(t.name)+'</strong><small>'+h(t.settings.format.toUpperCase())+' · '+
        t.settings.design.layers.length+' layers · '+new Date(t.at).toLocaleDateString()+'</small>'+
        '<button data-use29="'+i+'">Use template</button><button data-remove29="'+i+'">Delete</button></article>').join('')+'</div>');
    $('currentTemplate29').onclick=act(()=>{
      if(!deck.buf||loading||locked)throw Error('Open a track in Studio first.');
      nameTemplate('',snapshot().state,owner);
    });
    for(const b of inner.querySelectorAll('[data-use29]'))b.onclick=act(async()=>{
      if(scope()!==owner)throw Error('Account changed.');
      const t=items[+b.dataset.use29];
      await autosave(true);
      const doc=await save(t.name+' · '+queue[index].name,'',undefined,false,{},'From template',t.settings);
      await open(doc);
    });
    for(const b of inner.querySelectorAll('[data-remove29]'))b.onclick=()=>{
      const t=items[+b.dataset.remove29];
      popup('Delete template?','<p>Projects made with “'+h(t.name)+'” will stay.</p><button id="deleteTemplate29" class="secondary full danger">Delete template</button>'+
        '<button id="cancelTemplate29" class="subbtn full">Cancel</button>');
      $('cancelTemplate29').onclick=act(()=>showTemplates(owner));
      $('deleteTemplate29').onclick=act(async()=>{
        if(scope()!==owner)return;
        await tx(s=>s.delete(templatePath(owner,t.id)),true);await showTemplates(owner);
      });
    };
  }
  function details(d){
    const s=d.latest.state,missing=missingKeys(d).length;
    popup(d.name,'<p>'+s.tracks.length+' source(s) · '+s.design.layers.length+' layers · '+s.design.lyrics.length+' lines'+(d.rev?' · Revision '+d.rev:'')+'</p>'+
      '<button id="launch26" class="primary full">'+(missing?'Relink '+missing+' missing file(s)':d.latest.auto?'Resume autosave':'Open in Studio')+'</button>'+
      (d.conflictOf?'<button id="resolve29" class="secondary full">Compare with Drift Home</button>':'')+
      (d.latest.label?'<p>Current save · '+h(d.latest.label)+'</p>':'')+
      '<details><summary>Version history ('+d.versions.length+')</summary>'+
      (d.versions.length?d.versions.map((v,i)=>'<button class="secondary full version27" data-version="'+i+'">Compare · '+h(versionName(v))+'</button>').join(''):
        '<p>Use Save point to keep the previous version here.</p>')+'</details>'+mediaPanel(d)+
      '<details><summary>Manage project</summary>'+fields(d)+'<button id="rename26" class="secondary full">Save details</button>'+
      '<button id="newTemplate29" class="secondary full">Save as template</button>'+
      '<button id="clone26" class="secondary full">Duplicate</button><button id="delete26" class="subbtn full danger">Delete local project</button></details>'+
      sharing(d)+syncControls(d));
    $('launch26').onclick=act(()=>open(d));
    $('newTemplate29').onclick=()=>nameTemplate(d.name,d.latest.state,d.owner);
    if($('resolve29'))$('resolve29').onclick=act(()=>reviewConflict(d));
    bindSharing(d);
    const manage=async copy=>{
      const name=title($('name26').value);if(!name)throw Error('Enter a name.');
      const next={...d,name,folder:title($('folder26').value)};
      if(copy)Object.assign(next,{guest:false,include:false,conflictOf:null,problem:'',removing:false,name:title(name+' copy'),id:randomId(),rev:0,cloud:false,dirty:false,token:randomId()});
      await updateDoc(next,copy);dialog.close();await list();
    };
    $('rename26').onclick=act(()=>manage(false));$('clone26').onclick=act(()=>manage(true));
    $('delete26').onclick=()=>{
      popup('Delete local project?','<p>All saved versions and local media in this project will be removed.</p><button class="secondary full danger" id="confirm26">Delete project</button>');
      $('confirm26').onclick=act(async()=>{
        if(d.cloud||!await publish(d.owner,d.id,d,(s,current,key)=>s.delete(key)))throw Error('Project changed. Reopen it from Projects.');
        if(activeDoc?.id===d.id&&activeDoc.owner===d.owner)activeDoc=null;
        dialog.close();await list();
      });
    };
    for(const b of inner.querySelectorAll('[data-version]'))b.onclick=act(()=>compare(d,d.versions[+b.dataset.version]));
    bindCloud(d);
  }
  async function list(){
    const seq=++serial,owner=scope();
    const prior=$('find26')?.dataset.owner===owner?{query:$('find26').value,folder:$('folders26').value,
      stars:$('stars26').getAttribute('aria-pressed')==='true',shared:$('shared29')?.getAttribute('aria-pressed')==='true'}:{};
    toolbar('Projects',chip('import26','folder-open','Import')+chip('save26','bookmark','Save','primary'));
    $('save26').onclick=saveAs;$('import26').onclick=act(importFile);
    $('tools').innerHTML='<div class="projects29"><div class="searchRow29"><input type="search" id="find26" aria-label="Search projects" placeholder="Search projects">'+
      '<select id="folders26" aria-label="Filter folder"><option value="">All folders</option></select></div>'+
      '<div class="actions29"><button id="stars26" aria-pressed="false">★ Favorites</button><button id="templates29">Templates</button>'+
      (connected()?'<button id="shared29" aria-pressed="false">Shared</button><button id="joinProject29">Join</button>':'')+
      '</div><div id="attention29"></div></div>';
    $('find26').dataset.owner=owner;$('find26').value=prior.query||'';
    $('templates29').onclick=act(()=>showTemplates(owner));
    if($('joinProject29'))$('joinProject29').onclick=()=>history29.join(account);
    const docs=(await all(owner)).sort((x,y)=>y.latest.at-x.latest.at);
    if(seq!==serial||viewName!=='projects'||scope()!==owner)return;
    $('tools').querySelector('.projects29').classList.toggle('emptyProjects',!docs.length);
    for(const f of new Set(docs.map(d=>d.folder).filter(Boolean)))$('folders26').add(new Option(f,f));
    if(prior.folder)$('folders26').value=prior.folder;
    if($('folders26').selectedIndex<0)$('folders26').value='';
    const conflicts=docs.filter(d=>d.conflictOf);
    const recent=shouldRemember()&&docs.find(d=>d.latest.auto&&!d.conflictOf&&d.id!==activeDoc?.id);
    const shared=d=>d.guest||account?.sharedProjects?.includes(d.id)||account?.invites29?.[d.id]>Date.now();
    $('attention29').innerHTML=(conflicts.length?'<button id="review29"><span>'+conflicts.length+' conflicting '+(conflicts.length===1?'project':'projects')+'</span><b>Review</b></button>':'')+
      (recent?'<button id="resume29"><span>Autosaved · '+h(recent.name)+'<small>'+new Date(recent.latest.at).toLocaleString()+'</small></span><b>Resume</b></button>':'');
    if($('review29'))$('review29').onclick=act(()=>reviewConflict(conflicts[0]));
    if($('resume29'))$('resume29').onclick=act(()=>open(recent));
    let stars=!!prior.stars,collab=!!prior.shared;
    function render(){
      $('stars26').setAttribute('aria-pressed',stars);
      $('shared29')?.setAttribute('aria-pressed',collab);
      const q=$('find26').value.trim().toLowerCase(),folder=$('folders26').value;
      const found=docs.filter(d=>(!stars||d.star)&&(!collab||shared(d))&&(!folder||folder===d.folder)&&(d.name+' '+d.folder).toLowerCase().includes(q));
      $('list').innerHTML=found.map((d,i)=>'<article class="project26"><button class="pick" data-project="'+i+'"><span class="cover"></span><span class="details"><strong>'+h(d.name)+'</strong><small>'+h(d.folder||'Unfiled')+' · '+new Date(d.latest.at).toLocaleDateString()+'</small><small>'+h(missingKeys(d).length?'Missing media · '+missingKeys(d).length:d.problem||(d.cloud?d.dirty?'Sync pending':'Synced':d.latest.auto?'Autosaved':'On this device'))+' · '+bytes(storage(d).total)+'</small></span></button><button class="star26" aria-label="Favorite" aria-pressed="'+!!d.star+'">'+(d.star?'★':'☆')+'</button></article>').join('')||
        (docs.length?'<p class="hint">No matching projects.</p>':
          '<section class="firstProject">'+icon('bookmark',32)+'<h2>Keep working on this mix</h2>'+
          '<p>Save the current track with its edits, or import a .drift file from another device.</p>'+
          '<button id="firstSave" class="primary">Save this project</button></section>');
      if($('firstSave'))$('firstSave').onclick=saveAs;
      [...$('list').querySelectorAll('.project26')].forEach((row,i)=>{
        const d=found[i];row.querySelector('.cover').style.backgroundImage='url('+(d.thumb||art[d.latest.state.visual]||art[0])+')';
        if(shared(d)||d.conflictOf){
          const status=row.querySelector('small');
          status.classList.add('status29');
          status.textContent=(d.conflictOf?'Review changes':d.guest?'Shared with me':account.sharedProjects?.includes(d.id)?'Shared by me':'Invited')+' · '+status.textContent;
        }
        row.firstChild.onclick=act(async()=>{
          if(owner!==scope())return;
          const fresh=await getDoc(d.id,owner);if(fresh)details(fresh);else await list();
        });
        row.lastChild.onclick=act(async()=>{
          const fresh=await getDoc(d.id,owner);if(!fresh||owner!==scope())return;
          if(!await publish(owner,d.id,fresh,(s,current,key)=>{
            current.star=d.star=!current.star;s.put(current,key);
          }))throw Error('Project changed. Try again.');
          render();
        });
      });
    }
    $('find26').oninput=$('folders26').onchange=render;
    $('stars26').onclick=()=>{stars=!stars;render()};
    if($('shared29'))$('shared29').onclick=()=>{collab=!collab;render()};
    render();
  }
  async function updateDoc(d,copy=false){
    if(scope()!==d.owner)throw Error('Account changed.');
    const token=randomId();
    if(!await publish(d.owner,d.id,copy?null:d,(s,current,key)=>{
      s.put({...d,token,dirty:!!d.cloud,rev:current?.rev||0,star:current?.star??d.star},key);
    }))throw Error('Project changed. Reopen it from Projects.');
    if(activeDoc?.id===d.id&&activeDoc.owner===d.owner)Object.assign(activeDoc,{token,name:d.name,folder:d.folder});
    if(d.cloud)syncSoon();
  }
  async function combine(local,remote,selected,include){
    const state=validate(history29.select(remote.latest.state,local.latest.state,selected));
    const audio=new Set(state.tracks.map(t=>t.asset).filter(Boolean));
    const files={};
    for(const id of mediaIds(state)){
      const source=selected.includes(audio.has(id)?0:2)?local:remote;
      files[id]={...source.files[id]};
      assert(audio.has(id)?files[id].kind==='audio':!!kindNames[files[id].kind]);
    }
    const next={...remote,files,latest:{state,label:'Combined edits',at:Date.now()},
      versions:[],include,thumb:'',token:randomId(),dirty:true,problem:''};
    await preserveVersions(structuredClone(remote),next);
    if(storage(next).current>limitBytes-headerMax)throw Error('The combined media exceeds 252 MiB.');
    if(include&&missingKeys(next).length)throw Error('Relink missing files first or send edits only.');
    return next;
  }
  // Update both records in one transaction. Keep the local fork even after
  // sending selected changes and retain the old remote version for rollback.
  async function resolveConflict(local,remote,selected,include=false){
    const owner=local.owner;
    const stale=()=>Error('Project changed. Review the latest edits again.');
    if(!local.conflictOf||scope()!==owner||local.cloud)throw stale();
    if(selected.length&&(!remote?.cloud||remote.dirty||remote.removing||remote.id!==local.conflictOf||
      remote.owner!==owner||activeDoc?.id===remote.id))throw Error('Finish syncing and close the Home version first.');
    const next=selected.length?await combine(local,remote,selected,include):null;
    let done=false;
    await tx(s=>{
      const key=path(local.id,owner),other=path(local.conflictOf,owner),a=s.get(key),b=s.get(other);
      b.onsuccess=()=>{
        const mine=a.result,home=b.result;
        if(writing||opening||scope()!==owner||mine?.token!==local.token||mine.conflictOf!==local.conflictOf||
          home?.token!==remote?.token||home?.rev!==remote?.rev||next&&(home.dirty||activeDoc?.id===home.id))return;
        if(next)s.put({...next,star:home.star},other);
        s.put({...mine,conflictOf:null,problem:''},key);done=true;
      };
      return b;
    },true);
    if(!done)throw stale();
    if(next)syncSoon();
    return next;
  }
  async function reviewConflict(d){
    const local=await getDoc(d.id,d.owner);
    if(!local?.conflictOf||scope()!==d.owner)throw Error('Open Projects to review any new changes.');
    const remote=await getDoc(local.conflictOf,d.owner);
    if(scope()!==d.owner)return;
    const canSend=remote?.cloud&&!remote.dirty&&!remote.removing&&activeDoc?.id!==remote.id;
    const delta=remote?history29.compare(remote.latest.state,local.latest.state,'Home · '+remote.rev,'This device'):'';
    popup('Review project edits','<div class="home26"><strong>'+h(local.name)+'</strong>'+delta+
      '<button class="primary full" id="both29">'+(remote?'Keep both versions':'Keep this local project')+'</button>'+
      (canSend?'<details><summary>Use local edits on Drift Home</summary>'+
        '<p>Choose the parts to replace in “'+h(remote.name)+'”. Unchecked parts keep the Home version. Both originals remain available here.</p>'+
        '<div class="choices29">'+history29.groups.map(([name],i)=>'<label><input type="checkbox" value="'+i+'">'+h(name)+'</label>').join('')+'</div>'+
        '<label class="consent29"><input id="include29" type="checkbox">Include all media in future saves</label>'+
        '<p>With media off, the new revision contains only settings, names and fingerprints. Other editors may need to relink files.</p>'+
        '<button id="choose29" class="secondary full" disabled>Sync selected edits</button></details>':
        '<p>'+(remote?'Wait for sync and open the local copy before combining edits.':'The Home project is no longer available.')+'</p>')+
      '<button class="subbtn full" id="back29">View local project</button></div>');
    const finish=async selected=>{
      await resolveConflict(local,remote,selected,!!$('include29')?.checked);
      dialog.close();await list();toast(selected.length?'Selected edits queued for sync':'Local copy kept');
    };
    $('both29').onclick=act(()=>finish([]));
    if(canSend){
      const selected=()=>[...inner.querySelectorAll('.choices29 input:checked')].map(el=>+el.value);
      inner.querySelector('.choices29').onchange=()=>{$('choose29').disabled=!selected().length};
      $('choose29').onclick=act(()=>finish(selected()));
    }
    $('back29').onclick=()=>details(local);
  }
  function syncControls(d){
    if(!connected())return '<p>Sign in before saving to create account projects. Local projects remain on this device.</p>';
    const expires=account.invites29?.[d.id],shared=account.sharedProjects?.includes(d.id);
    return '<details><summary>Drift Home · '+(d.cloud?'On':'Off')+'</summary>'+
      (d.guest?'<p>Editor · Changes go to the owner.</p>':shared?'<p>Owner · An editor has access.</p>':
        expires>Date.now()?'<p>Waiting for an editor. Code expires '+new Date(expires).toLocaleString()+'.</p>':'')+
      '<p>Sync the latest edits, source names and media fingerprints to this account. Earlier versions stay here. Only upload files you have permission to use.</p>'+
      '<label><input type="checkbox" id="media26" '+(d.include?'checked':'')+'> Include all audio, artwork, video and fonts in future saves</label>'+
      '<button id="cloud26" class="primary full">'+(d.cloud?'Save sync settings':'Enable automatic sync')+'</button>'+
      community26.collaboration(d)+
      (d.cloud&&!d.guest?'<button id="stop26" class="secondary full">Remove server copy and keep local</button>':'')+
      '<p>'+h(d.problem||(!account.studioVersion?'Waiting for the Drift Home project update.':'Changes sync when online.'))+'</p></details>';
  }
  function bindCloud(d){
    if(!$('cloud26'))return;
    community26.bindCollab(account,d);
    const invite=$('inviteEditor'),user=account;
    if(invite){
      const create=invite.onclick;
      invite.onclick=()=>{
        const replacing=user.sharedProjects?.includes(d.id)||user.invites29?.[d.id]>Date.now();
        popup(replacing?'Replace invitation?':'Invite an editor?','<p>'+h(d.name)+' · Revision '+d.rev+'</p>'+
          '<p>This lets one editor download and change the synced project, including any bundled media. Creating a code ends previous access and clears shared feedback.</p>'+
          '<button id="confirmInvite29" class="primary full">Create one-use code</button><button id="cancelInvite29" class="subbtn full">Cancel</button>');
        $('cancelInvite29').onclick=()=>details(d);
        $('confirmInvite29').onclick=act(async()=>{
          if(user!==account||(await getDoc(d.id,d.owner))?.token!==d.token)throw Error('Reopen the updated project first.');
          await create();
        });
      };
      if(d.dirty||d.removing){invite.disabled=true;invite.textContent='Waiting for sync before inviting'}
    }
    $('cloud26').onclick=act(async()=>{
      if($('media26').checked&&missingKeys(d).length)throw Error('Relink missing files before syncing media.');
        d.include=$('media26').checked;d.cloud=true;d.removing=false;d.problem='';d.conflictOf=null;
      await updateDoc(d);dialog.close();await list();
    });
    if($('stop26'))$('stop26').onclick=act(async()=>{
      d.removing=true;await updateDoc(d);dialog.close();await list();
    });
    $('delete26').disabled=!!d.cloud;
  }
  function syncSoon(){if(connected())queueHome()}
  const partSize=196608;
  // Array keys occupy a separate IndexedDB key range from project documents.
  // Resume only the exact ID/revision and retain the staging data until publication.
  const projectParts=(owner,id)=>IDBKeyRange.bound([owner,id,0],[owner,id,2000]);
  async function download(owner,item,call,progress){
    const range=projectParts(owner,item.id);
    const parts=await tx(s=>s.getAll(range));
    const valid=(r,i)=>r.token===item.token&&r.id===item.id&&r.part===i&&
      r.data?.size===Math.min(item.size-i*partSize,partSize);
    if(!parts.every(valid)){await tx(s=>s.delete(range),true);parts.length=0}
    if(!parts.length){
      // Migrate a matching 2.7 download on its first retry.
      const legacy=IDBKeyRange.bound([owner,0],[owner,2000]),old=await tx(s=>s.getAll(legacy));
      if(old.length&&old.every(valid)){
        await tx(s=>{for(const row of old)s.put(row,[owner,item.id,row.part]);return s.delete(legacy)},true);
        parts.push(...old);
      }
    }
    const resumed=Math.min(item.size,parts.length*partSize);
    progress({done:resumed,resumed});
    while(parts.length*partSize<item.size){
      const part=parts.length;
      // Probe one part first. Servers before 2.8 ignore count and return data.
      const r=await call({...item,op:'get',part,...(part?{count:4}:{})});
      const batch=r.parts||[r.data];
      assert(Array.isArray(batch)&&batch.length>0&&batch.length<=4);
      const rows=batch.map((encoded,i)=>{
        assert(typeof encoded==='string'&&encoded.length<=262144);
        const raw=atob(encoded),bytes=new Uint8Array(raw.length);
        for(let k=0;k<bytes.length;k++)bytes[k]=raw.charCodeAt(k);
        const row={id:item.id,token:item.token,part:part+i,data:new Blob([bytes])};
        assert(valid(row,row.part));return row;
      });
      await tx(s=>{let result;for(const row of rows)result=s.put(row,[owner,item.id,row.part]);return result},true);
      parts.push(...rows);progress({done:Math.min(item.size,parts.length*partSize)});
    }
    const file=new Blob(parts.map(r=>r.data));assert(file.size===item.size);
    try{return await unpack(file)}
    catch(e){await tx(s=>s.delete(range),true);throw e}
  }
  // Check the local edit token and publish the remote revision (with a local
  // fork if needed) inside one transaction. A late reply cannot erase a save.
  async function publish(owner,id,expected,edit){
    let applied=false;
    await tx(s=>{
      const key=path(id,owner),read=s.get(key);
      read.onsuccess=()=>{
        const current=read.result;
        if(owner!==scope()||writing||opening||current?.token!==expected?.token)return;
        edit(s,current,key);applied=true;
      };
      return read;
    },true);
    return applied;
  }
  async function preserveVersions(prev,next){
    if(!prev)return;
    if(!prev.dirty){
      const latest={...prev.latest,rev:prev.rev};
      next.versions=typeof history29==='undefined'?[latest,...prev.versions].slice(0,10):
        history29.history({...prev,latest},next.latest.at,false);
    }
    // A collaborator can replace an asset while keeping its ID. Keep the old
    // bytes attached to old revisions and reuse only verified identical files.
    for(const [k,m] of Object.entries(next.files)){
      const old=prev.files[k];if(!old)continue;
      const same=m.kind===old.kind&&((m.sum&&m.sum===old.sum&&m.bytes===old.bytes)||
        (!m.sum&&!m.data&&!old.sum)||(!old.sum&&old.data&&await matches(m,old.data)));
      if(same){if(!m.data&&old.data)m.data=old.data;continue}
      const replacement=randomId();
      for(const {state} of next.versions){
        for(const ref of [...state.tracks,...state.design.layers])if(ref.asset===k)ref.asset=replacement;
        for(const field of ['font','background'])if(state[field]===k)state[field]=replacement;
      }
      prev.files[replacement]=old;
    }
    for(const key of new Set(next.versions.flatMap(v=>mediaIds(v.state))))next.files[key]??=prev.files[key];
  }
  async function sync(user){
    const owner=user.space;
    const call=async cmd=>{
      if(user!==account||user.leaving)throw Error('Account changed.');
      if(user.switched||document.hidden||user.transfers?.paused)throw Error('Connection changed.');
      const v=await community26.guarded(user,'#'+JSON.stringify(cmd),false);
      if(user!==account||user.leaving||!v)throw Error('Sync interrupted.');
      return v;
    };
    let changed=false,complete=true,transfer;
    function progress(delta){
      transfer={...transfer,...delta};
      window.driftProjectProgress?.(user,transfer);
    }
    function start(item,upload){
      transfer=null;
      progress({id:item.id,name:item.name||'Project '+item.id.slice(0,8),size:item.size||0,rev:item.rev,
        done:0,upload,state:'active'});
    }
    function finish(rev,name){
      progress({done:transfer.size,state:'complete',rev,name:name||transfer.name});transfer=null;
    }
    try{
      const result=await call({op:'list',inviteStatus:true}),remote=result.items;
      const invitations=result.invites||{};
      changed=JSON.stringify(invitations)!==JSON.stringify(user.invites29||{})||
        JSON.stringify(result.shared||[])!==JSON.stringify(user.sharedProjects||[]);
      user.invites29=invitations;
      user.sharedProjects=result.shared||[];
      const docs=await all(owner);
      const liveById=new Map(remote.map(x=>[x.id,x])),localById=new Map(docs.map(x=>[x.id,x]));
      async function replace(prev,item,next){
        const id=item?.id||prev.id;
        let copy;
        const ok=await publish(owner,id,prev,(s,current,key)=>{
          if(current&&(!next||current.dirty||activeDoc?.id===id)){
            copy={...current,guest:false,id:randomId(),name:title('Local · '+current.name),cloud:false,
              removing:false,include:false,rev:0,dirty:false,conflictOf:next?id:null,problem:'Kept local after a remote change'};
            s.put(copy,path(copy.id,owner));
          }
          if(next)s.put({...next,guest:!!item.guest,id,rev:item.rev,token:item.token,owner,cloud:true,
            include:!!current?.include,star:!!current?.star},key);
          else s.delete(key);
          s.delete(projectParts(owner,id));
        });
        if(ok&&copy&&activeDoc?.id===id&&activeDoc.owner===owner)Object.assign(activeDoc,{id:copy.id,name:copy.name});
        return ok;
      }
      for(const d of docs.filter(x=>x.cloud)){
        const live=liveById.get(d.id);
        if(d.removing){
          const conflict=live&&live.rev!==d.rev;
          if(live&&!conflict)await call({...live,op:'remove'});
          const ok=await publish(owner,d.id,d,(s,current,key)=>{
            if(conflict){
              // A delete requested against an older revision cannot proceed.
              // Resume ordinary reconciliation and retain this edit for review.
              current.removing=false;current.problem='A newer version arrived. Checking both copies.';
            }
            else Object.assign(current,{rev:0,cloud:false,dirty:false,removing:false,problem:''});
            s.put(current,key);
          });
          if(!ok||conflict)complete=false;
          changed=true;continue;
        }
        if(live&&live.token===d.token){
          if(d.dirty||d.rev!==live.rev){
            if(!await publish(owner,d.id,d,(s,current,key)=>{
              current.latest.rev=current.rev=live.rev;current.dirty=false;current.problem='';s.put(current,key);
            }))complete=false;
            else{start({...live,name:d.name},true);finish(live.rev)}
            changed=true;
          }
          continue;
        }
        if((live?.rev||0)!==d.rev){
          if(!live){if(!await replace(d,null,null))complete=false;changed=true}
          continue;
        }
        if(!d.dirty)continue;
        start(d,true);
        const b=await pack(d,d.include),info={id:d.id,token:d.token,rev:d.rev,size:b.size};
        progress({size:b.size});
        let {part}=await call({...info,op:'begin'});
        const count=Math.ceil(b.size/partSize);
        assert(Number.isSafeInteger(part)&&part>=0&&part<=count);
        const resumed=Math.min(part*partSize,b.size);
        progress({done:resumed,resumed});
        while(part<count){
          const data=await base64(b.slice(part*partSize,(part+1)*partSize));
          const ack=await call({...info,op:'part',part,data});
          assert(Number.isSafeInteger(ack.part)&&ack.part>part&&ack.part<=count);
          part=ack.part;progress({done:Math.min(b.size,part*partSize)});
        }
        const {rev}=await call({...info,op:'commit'});
        assert(rev===d.rev+1);
        const next=await getDoc(d.id,owner);
        if(!next||next.rev!==d.rev||!await publish(owner,d.id,next,(s,current,key)=>{
          current.rev=rev;current.dirty=current.token!==d.token;
          if(!current.dirty)current.latest.rev=rev;
          current.problem='';s.put(current,key);
        }))complete=false;
        if(next?.token!==d.token)complete=false;
        finish(rev);changed=true;
      }
      for(const item of remote){
        const d=localById.get(item.id);
        if(d?.removing||d?.rev===item.rev||d?.token===item.token||!d?.cloud&&d)continue;
        assert(Number.isSafeInteger(item.size)&&item.size>0&&item.size<=limitBytes);
        start({...item,name:d?.name},false);
        const next=await download(owner,item,call,progress);delete next.assets;
        const prev=await getDoc(item.id,owner);
        if(prev?.token!==d?.token||owner!==scope()){complete=false;transfer=null;continue}
        next.latest.rev=item.rev;
        await preserveVersions(prev,next);
        if(!await replace(prev,item,next)){complete=false;transfer=null;continue}
        finish(item.rev,next.name);changed=true;
      }
    }catch(err){
      if(user===account&&!user.leaving){
        user.projectError=/Unlock/.test(err.message)?'Unlock sensitive actions in Account to continue.':
          /storage|quota|limit/i.test(err.message)?'Check project size and available storage.':
          /conflict|project changed/i.test(err.message)?'Another edit arrived. Comparing project versions.':
          /damaged|invalid/i.test(err.message)?'Project verification failed. A fresh copy will be requested.':
          /missing media/i.test(err.message)?'Relink missing media before syncing this project.':
          'Project transfer paused. Will retry when online.';
        if(transfer)progress({state:'waiting',error:user.projectError});
      }
      return false;
    }
    if(complete&&user.projectRows)user.projectRows=user.projectRows.filter(r=>r.state==='complete');
    user.projectError=complete?'':'Project changed during sync. Checking the latest edits.';
    if(changed&&viewName==='projects'&&!dialog.open)await list();
    return complete;
  }
  function playhead(d){
    if(activeDoc?.owner!==scope()||activeDoc.id!==d.id||activeDoc.token!==d.token||activeDoc.track!==queue[index]||!deck.buf)return null;
    return Math.round(deck.time*1000/active().speed);
  }
  function jump(d,ms){
    if(playhead(d)===null||locked||loading)throw Error('Open this version in Studio first.');
    const position=ms*active().speed/1000;
    if(position>deck.length)throw Error('This time is past the end of the track.');
    deck.seek(position);transport();dialog.close();navigate('studio');
  }
  function layout28(mode){
    const square=mode==='square',portrait=mode==='vertical';
    format='mp4';exportOpts={template:square?'square':portrait?'short':'youtube',orientation:portrait?'portrait':'landscape',
      quality:mode==='light'?'720':'1080',fps:'30',videoKbps:'0',audioKbps:'256'};
  }
  function template(vertical,loop){
    format='mp4';exportOpts={template:vertical?'short':'youtube',orientation:vertical?'portrait':'landscape'};
    if(loop){exportOpts.fromSec='0';exportOpts.toSec=String(Math.min(deck.length,8*active().speed))}
  }
  return {saveAs,layout28,template,sync,list,details,playhead,jump,get:getDoc,save,open,pack,unpack,send,exportFields,font,syncSoon,
    beforeTrackChange,depart,detach(){activeDoc=null},resolveConflict,
    get exportFont(){return fontBlob},exportImage:image=>imageData.get(image)||image.driftCover,fingerprint,matches,storage,differences,folderMatches,preserveVersions};
})();
