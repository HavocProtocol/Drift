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
      const level=c.codec.slice(-2);
      // A phone may advertise only Main or High at the requested resolution.
      // Retain Annex B and real-time mode, and validate packet order on output.
      candidates:for(const mode of ['prefer-hardware','no-preference']){
        for(const codec of [c.codec,'avc1.4d00'+level,'avc1.6400'+level]){
          const config={...c,codec,hardwareAcceleration:mode};
          try{
            if((await VideoEncoder.isConfigSupported(config)).supported){selected=config;break candidates}
          }catch{}
        }
      }
      probes.set(signature(c),selected);
    }
    return probes.get(signature(c));
  }
  function pipeline(width,height,profile){
    const large=width*height>1920*1080;
    const careful=large&&compactMemory||profile==='efficient'||
      (profile!=='fast'&&(typeof powerSave!=='undefined'&&powerSave||compactMemory&&width*height>=1920*1080));
    return {depth:careful?1:large?2:profile==='fast'?5:3,writes:careful?1:2,
      label:careful?'Efficient':profile==='fast'?'Fast':'Balanced'};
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
  function mobileOptions(){
    const area=document.createElement('details');
    area.className='clipRange export28';$('details').before(area);
    area.innerHTML='<summary>Android background exports</summary>'+
      '<label class="row"><strong>Continue with screen off</strong><input id="background28" type="checkbox"></label>'+
      '<p class="hint">Drift uses an Android service while exporting. Rendering pauses between steps if the battery is low or the phone gets hot. Android can still stop the app.</p>'+
      '<button id="notifyExport28" class="secondary full">Allow notification controls</button>'+
      '<p class="hint" id="notifyHint28"></p>';
    const toggle=$('background28'),button=$('notifyExport28'),hint=$('notifyHint28');
    toggle.checked=get('exportBackground28',true);
    toggle.onchange=()=>put('exportBackground28',toggle.checked);
    async function access(ask){
      button.disabled=true;
      const visible=await request('exportAccess',{ask}).catch(()=>false);
      button.hidden=!!visible;button.disabled=false;
      hint.textContent=visible?'Pause, resume or cancel from the export notification.':
        ask?'Enable notifications in Android settings for lock-screen controls. You can still export.':
        'Allow notifications to use pause, resume and cancel outside Drift.';
    }
    button.onclick=()=>access(true);access(false);
  }
  function recovery(track,names){
    const scope=storage('unfinished28'),item=get(scope,null);
    if(!shouldRemember()||!item||item.name!==track.name||!names.includes(item.kind))return;
    if(Date.now()-item.at>604800000){put(scope,null);return}
    const area=document.createElement('div');area.className='recover28';
    area.innerHTML='<strong>Unfinished '+h(item.kind.toUpperCase())+' export</strong>'+
      '<p class="hint">Restore the output settings, then choose a destination. Drift verifies the mix and visuals before reusing any frames.</p>'+
      '<div class="editPair"><button id="resume28" class="secondary">Restore settings</button>'+
      '<button id="dismiss28" class="subbtn">Dismiss</button></div>';
    inner.querySelector('h2').after(area);
    $('dismiss28').onclick=()=>{put(scope,null);area.remove()};
    $('resume28').onclick=()=>{
      inner.querySelector('[data-kind="'+item.kind+'"]').click();applyFields(item.fields);area.remove();
    };
  }
  function saveRecovery(track,kind){
    if(!shouldRemember())return;
    const scope=storage('unfinished28');
    try{put(scope,{at:Date.now(),name:track.name,kind,fields:captureFields()});return scope}catch{}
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
  function begin(name,kind,count,length,cancel,recoveryKey){
    const service=mobile&&get('exportBackground28',true),token=service?randomId():'';
    popup(count>1?'Exporting '+count+' mixes':'Exporting '+kind,
      '<div class="row">'+icon('loader-circle')+'<strong id="status">Preparing</strong><small id="percent">0%</small></div>'+
      '<div class="bar"><div id="bar"></div></div><p id="exportTitle">'+h(name)+'</p>'+
      '<p class="hint" id="remaining">Estimating time…</p><p class="hint" id="resumed27"></p><p class="hint" id="encode28"></p>'+
      '<div class="editPair"><button id="pauseJob" class="secondary">Pause</button><button id="cancel" class="secondary">Cancel export</button></div>'+
      '<button id="minimize27" class="subbtn full">'+(mobile?'Minimize progress':'Run in background')+'</button>'+
      '<p class="hint" id="backgroundHint28">'+(service?'Starting Android background processing…':
      'Keep Drift open. You can browse while editing and playback are paused.')+'</p>');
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
      if(service){
        native.postMessage({op:'exportStop',id:0,token});
        delete window.driftExport28;
      }
      if(recoveryKey&&outcome==='Saved')try{put(recoveryKey,null)}catch{}
      if(job.interrupted)outcome='Interrupted';
      background(false);pill.remove();record(outcome);
      runningJob=null;return hidden;
    };
    job.output=(i,title)=>{
      job.current=i;$('exportTitle').textContent=(count>1?(i+1)+' of '+count+' · ':'')+title;
      $('resumed27').textContent='';$('encode28').textContent='';
    };
    job.current=0;
    job.recovered=sec=>{$('resumed27').textContent='Reused '+time(sec)+' of verified video.'};
    let last=0,prior='',shown='Preparing',percent=0,restricted=false;
    job.rendering=(profile,frames,elapsed,bytes)=>{
      const speed=elapsed>500?' · '+(1000*frames/elapsed).toFixed(1)+' fps':'';
      $('encode28').textContent=renderStats.encoder+' · '+profile+speed+' · '+(bytes/1048576).toFixed(1)+' MiB staged';
    };
    job.progress=(n,label)=>{
      shown=label;percent=n;
      job.status(n);
      const text=(count>1?(job.current+1)+' / '+count+' · ':'')+Math.floor(n)+'% · '+label+' · '+$('remaining').textContent;
      if(pill.textContent!==text)pill.textContent=text;
      if(service){
        const pausable=restricted||!$('pauseJob').disabled,cancellable=!$('cancel').hidden&&!$('cancel').disabled;
        const phase=/Saving/.test(label)?4:/Encoding/.test(label)?3:/visual|video/.test(label)?2:/effects|audio/.test(label)?1:0;
        const state=[pausable,cancellable,phase].join();
        if(state!==prior||performance.now()-last>=1000){
          native.postMessage({op:'exportProgress',id:0,token,percent:Math.floor(n),phase,pausable,cancellable});
          last=performance.now();prior=state;
        }
      }
    };
    job.encoded=n=>(job.current*100+n)/count;
    job.check=()=>{if(historyKey()!==scope)throw Error('Export stopped because the active account changed.')};
    if(service){
      const hint=$('backgroundHint28'),button=$('pauseJob');
      function unavailable(){
        hint.textContent='Background processing is unavailable. Keep Drift open while the export runs.';
        if(restricted){button.disabled=false;job.resume();restricted=false}
      }
      job.changed=userPause=>{
        native.postMessage({op:'exportProgress',id:0,token,userPause});
        job.progress(percent,shown);
      };
      window.driftExport28=(id,action,reason)=>{
        if(id!==token||runningJob!==job)return;
        if(action==='started'){
          hint.textContent=reason==='visible'?'Background processing is active. Use the notification for controls.':
            'Background processing is active. Notifications are off, so use Drift for controls.';
        }else if(action==='unavailable')unavailable();
        else if(action==='encoded'){
          report('Encoding '+format.toUpperCase(),job.encoded(+reason));
        }else if(action==='saving'){
          $('cancel').disabled=true;report('Saving output',99);
        }else if(action==='cancel'||action==='interrupt'){
          job.interrupted=action==='interrupt'?reason:'';
          $('cancel').onclick();
          if(reason)toast(reason,7500);
        }else if(action==='pause'||action==='resume'){
          if(action==='pause'){
            restricted=reason!=='Paused';
            button.disabled=restricted;
            job.pause(reason);
          }else{
            if(restricted)button.disabled=false;
            restricted=false;job.resume();
          }
          job.progress(percent,shown);
        }
      };
      request('exportStart',{token}).then(ok=>{if(!ok&&runningJob===job)unavailable()},unavailable);
    }
    job.progress(0,'Preparing');return job;
  }
  return {storage,identity,encoder,rejectEncoder,key,pipeline,captureFields,applyFields,profiles,batchTools,history,begin,mobileOptions,recovery,saveRecovery};
})();
