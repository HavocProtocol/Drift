'use strict';
// The owner is supplied by the signed-in native session. No media, paths or
// destination handles go into queue metadata, history or profiles.
const exports27=(()=>{
  const storage=name=>account?.space?name+'.'+account.space:name;
  const digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const key=async data=>Array.from(await digest(new TextEncoder().encode(JSON.stringify(data))),v=>v.toString(16).padStart(2,'0')).join('');
  async function audioHash(buf,check){
    // Domain and dimensions distinguish planar channels, including a short tail.
    const blocks=[],stride=262144;
    for(let c=0;c<buf.numberOfChannels;c++){
      const samples=buf.getChannelData(c);
      for(let k=0;k<samples.length;k+=stride){
        check();blocks.push(await digest(samples.subarray(k,k+stride)));
      }
    }
    const bytes=new Uint8Array(blocks.length*32);
    blocks.forEach((b,i)=>bytes.set(b,i*32));
    return [buf.sampleRate,buf.length,buf.numberOfChannels,Array.from(await digest(bytes))];
  }
  async function media(src){
    if(/^data:/i.test(src))return key(src);
    if(!src)throw Error('Reopen the missing artwork before exporting.');
    const response=await fetch(src);
    if(!response.ok)throw Error('Reopen the missing artwork before exporting.');
    return projects26.fingerprint(await response.blob());
  }
  async function identity(buf,params,kind,opt,track,check){
    const stamp={schema:27,kind,params,opt,audio:await audioHash(buf,check)};
    if(kind==='mp4'||kind==='webm'){
      const {track:unused,...options}=motionOptions(),layers=[];
      for(const {image,...layer} of v25.layers){
        if(image){
          const original=projects26.exportImage(image);
          layer.image=original?await projects26.fingerprint(original):await media(image.src);
        }
        layers.push(layer);check();
      }
      Object.assign(stamp,{visual,options,design:{...v25,layers},hardwareMode,
        title:track?.title||track?.name,artist:track?.artist});
      if(visual===7)stamp.background=await media(custom?.url);
      if(projects26.exportFont&&(v25.lyricFont==='DriftCustom'||layers.some(l=>l.font==='DriftCustom')))
        stamp.font=await projects26.fingerprint(projects26.exportFont);
    }
    check();return key(stamp);
  }
  // Probe the requested dimensions, AVC level, rate and bitrate. Runtime
  // failures quarantine only the affected configuration for this app session.
  const failed=new Set(),probes=new Map();
  const signature=c=>[c.codec,c.width,c.height,c.framerate,c.bitrate].join('/');
  function rejectEncoder(c){failed.add(signature(c))}
  async function encoder(c){
    if(hardwareMode==='software'||!window.VideoEncoder||failed.has(signature(c)))return null;
    if(!probes.has(signature(c))){
      let selected=null;
      for(const mode of ['prefer-hardware','no-preference']){
        const config={...c,hardwareAcceleration:mode};
        try{
          if((await VideoEncoder.isConfigSupported(config)).supported){selected=config;break}
        }catch{}
      }
      probes.set(signature(c),selected);
    }
    return probes.get(signature(c));
  }
  function captureFields(clip=true){
    const fields={};
    for(const el of inner.querySelectorAll('#details select,#details input')){
      if(clip||!['fromSec','toSec'].includes(el.id))fields[el.id]=el.value;
    }
    return fields;
  }
  function applyFields(fields){
    for(const el of inner.querySelectorAll('#details select,#details input')){
      if(!Object.hasOwn(fields,el.id))continue;
      el.value=fields[el.id];el.onchange?.();
    }
    projects26.exportFields(true);updateEstimate();
  }
  function profiles(names){
    const area=document.createElement('details'),id=storage('outputProfiles');
    area.className='clipRange profile27';$('details').before(area);
    function draw(){
      const all=get(id,[]),items=all.filter(p=>names.includes(p.kind));
      area.innerHTML='<summary>Export profiles · '+items.length+'</summary>'+
        '<p class="hint">Reuse format, quality and bitrate on another track. Clip times stay with the track.</p>'+
        items.map((p,i)=>'<div class="row"><button class="subbtn" data-apply27="'+i+'">'+h(p.name)+' · '+h(p.kind.toUpperCase())+'</button>'+
          '<button class="subbtn" data-remove27="'+i+'" aria-label="Remove '+h(p.name)+'">Remove</button></div>').join('')+
        '<div class="editPair"><input id="profileName27" maxlength="34" placeholder="Profile name" aria-label="Profile name">'+
        '<button id="profileSave27" class="secondary">Save current</button></div>';
      area.querySelectorAll('[data-apply27]').forEach(b=>b.onclick=()=>{
        const p=items[b.dataset.apply27];
        inner.querySelector('[data-kind="'+p.kind+'"]').click();applyFields(p.fields);
        area.open=false;toast('Applied '+p.name);
      });
      area.querySelectorAll('[data-remove27]').forEach(b=>b.onclick=()=>{
        put(id,all.filter(x=>x!==items[b.dataset.remove27]));draw();
      });
      $('profileSave27').onclick=()=>{
        const name=$('profileName27').value.trim();
        if(!name)return $('profileName27').focus();
        if(all.some(p=>p.name.toLowerCase()===name.toLowerCase()))return toast('Choose a different profile name.');
        if(all.length>=20)return toast('Remove a profile to make space.');
        try{
          if($('quality'))exportSize();
          put(id,[{name,kind:format,fields:captureFields(false)},...all]);draw();toast('Profile saved');
        }catch(e){toast(e.message)}
      };
    }
    draw();
  }
  function batchTools(){
    const box=inner.querySelector('.batchList'),toggles=[...box.querySelectorAll('[data-batch]')];
    box.insertAdjacentHTML('beforebegin','<div class="row"><strong id="batchTotal27"></strong>'+
      '<button class="subbtn" id="selectBatch27">Select all</button><button class="subbtn" id="clearBatch27">Clear</button></div>');
    const refresh=()=>{
      const count=toggles.filter(x=>x.checked).length;
      $('batchTotal27').textContent=count+' selected';
      $('batchIssue').textContent=count>50?'Choose up to 50 tracks.':'';
    };
    box.onchange=refresh;
    $('selectBatch27').onclick=()=>{toggles.forEach((x,i)=>x.checked=i<50);refresh()};
    $('clearBatch27').onclick=()=>{toggles.forEach(x=>x.checked=false);refresh()};refresh();
    if(toggles.length>50)$('selectBatch27').textContent='First 50';
  }
  const historyKey=()=>storage('exportHistory');
  function history(){
    const entries=get(historyKey(),[]).slice(0,20);
    if(!entries.length)return '';
    return '<details class="clipRange"><summary>Recent exports · '+entries.length+'</summary>'+
      entries.map(e=>'<div class="history27"><strong>'+h(e.name)+'</strong><small>'+h(e.outcome)+' · '+h(e.kind)+' · '+
        h(new Date(e.at).toLocaleString())+(e.seconds?' · '+time(e.seconds):'')+'</small></div>').join('')+
      '<button class="subbtn full" id="clearHistory27">Clear history</button></details>';
  }
  function begin(name,kind,count,length,cancel){
    popup(count>1?'Exporting '+count+' mixes':'Exporting '+kind,
      '<div class="row">'+icon('loader-circle')+'<strong id="status">Preparing</strong><small id="percent">0%</small></div>'+
      '<div class="bar"><div id="bar"></div></div><p id="exportTitle">'+h(name)+'</p>'+
      '<p class="hint" id="remaining">Estimating time…</p><p class="hint" id="resumed27"></p>'+
      '<div class="editPair"><button id="pauseJob" class="secondary">Pause</button><button id="cancel" class="secondary">Cancel export</button></div>'+
      '<button id="minimize27" class="subbtn full">Run in background</button>'+
      '<p class="hint">Keep Drift open. You can browse while editing and playback are paused.'+
      (mobile?' Android may suspend Drift when you switch apps.':'')+'</p>');
    $('dismiss').hidden=true;$('dismiss').style.display='none';
    inner.querySelector('.row svg').classList.add('busy');
    const job=jobControl(length),at=Date.now(),scope=historyKey();
    const main=document.querySelector('main'),pill=document.createElement('button');
    pill.id='exportPill27';pill.hidden=true;pill.title='Show export progress';document.body.append(pill);
    function record(outcome){
      if(!shouldRemember())return;
      try{
        const entry={at,name:count>1?count+' mixes':name,kind,outcome,seconds:Math.floor((Date.now()-at)/1000)};
        put(scope,[entry,...get(scope,[]).filter(e=>e.at!==at)].slice(0,20));
      }catch{} // A full preference store must not interrupt rendering.
    }
    record('Interrupted');
    const allow='#navigation,#window,#exportPill27,#toStudio,#query,[data-tag],#find26,#folders26,#stars26';
    function guard(e){
      if(pill.hidden)return;
      if(e.type==='keydown'){
        e.stopImmediatePropagation();
        if(e.key==='Escape'||(e.ctrlKey&&e.key.toLowerCase()==='e')){e.preventDefault();pill.click()}
      }else if(!e.target.closest?.(allow)||e.type==='drop'){
        e.preventDefault();e.stopImmediatePropagation();
        if(e.type==='click')toast('Editing is paused while exporting.');
      }
    }
    const events=['keydown','click','pointerdown','drop','dragover'];
    function background(on){
      main.inert=on;document.body.classList.toggle('exporting27',on);pill.hidden=!on;
      for(const type of events)if(on)window.addEventListener(type,guard,true);else window.removeEventListener(type,guard,true);
    }
    $('minimize27').onclick=()=>{background(true);dialog.close();pill.focus()};
    pill.onclick=()=>{background(false);if(!dialog.open)dialog.showModal();$('minimize27').focus()};
    $('cancel').onclick=()=>{
      job.resume();$('cancel').disabled=true;$('cancel').textContent='Canceling…';cancel();post('abort');
    };
    job.stop=outcome=>{
      const hidden=!pill.hidden;
      background(false);pill.remove();record(outcome);
      runningJob=null;return hidden;
    };
    job.output=(i,title)=>{
      job.current=i;$('exportTitle').textContent=(count>1?(i+1)+' of '+count+' · ':'')+title;
      $('resumed27').textContent='';
    };
    job.current=0;
    job.recovered=sec=>{$('resumed27').textContent='Reused '+time(sec)+' of verified video.'};
    job.progress=(n,label)=>{
      job.status(n);
      const text=(count>1?(job.current+1)+' / '+count+' · ':'')+Math.floor(n)+'% · '+label+' · '+$('remaining').textContent;
      if(pill.textContent!==text)pill.textContent=text;
    };
    job.encoded=n=>(job.current*100+n)/count;
    job.check=()=>{if(historyKey()!==scope)throw Error('Export stopped because the active account changed.')};
    job.progress(0,'Preparing');return job;
  }
  return {storage,identity,encoder,rejectEncoder,key,captureFields,applyFields,profiles,batchTools,history,begin};
})();
