'use strict';
// Only portable settings cross devices. Never upload credentials, local paths,
// pairing data, queues, recovery material or Discord presence consent.
const community26=(()=>{
  const portable=['hearts','cat','particles','spectrum','react','reduced','chime','reopen','sessionResume','tray','shuffle','gapless','powerSave','notifyExports','art','volume','crossfade','format','repeatMode','previewMode','hardwareMode','sceneLook'];
  const syncKey=u=>'settings26.'+u.space;
  const current=()=>{
    const defaults={hearts:[],cat:true,particles:true,spectrum:true,react:true,reduced,chime:true,reopen:true,sessionResume:true,tray:false,
      shuffle:false,gapless:true,powerSave:false,notifyExports:true,art:0,volume:75,crossfade:0,format:'mp3',repeatMode:'off',
      previewMode:'auto',hardwareMode:'auto',sceneLook:cleanLook()};
    return Object.fromEntries(portable.map(k=>[k,get(k,defaults[k])]));
  };
  const size=n=>!n?'0 B':n>=1073741824?(n/1073741824).toFixed(1)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
  const btn=(id,label,style='secondary')=>'<button id="'+id+'" class="'+style+' full">'+h(label)+'</button>';
  const field=(id,title,limit=42,value='')=>'<label class="field">'+h(title)+'<input autocomplete="off" id="'+id+'" maxlength="'+limit+'" value="'+h(value)+'"></label>';
  const wire=(id,fn)=>{
    const el=$(id);if(!el)return;
    el.onclick=async()=>{
      if(el.disabled)return;el.disabled=true;
      try{await fn()}catch(e){toast(e.message||'Reconnect and try again.',5000)}
      finally{el.disabled=false}
    };
  };
  function check(u){if(!u||account!==u||u.leaving)throw Error('Account changed.')}
  async function raw(u,data){
    check(u);
    const res=await request('workspace',{data,file:installId});check(u);
    if(!res)throw Error('Drift Home unavailable.');
    if(res.remoteLogout){
      clearTimeout(homeRetry);u.leaving=true;
      try{await request('logout')}finally{
        account=hub=null;library=[];signed();dialog.close();navigate('studio');toast('Signed out remotely',5000);
      }
      throw Error('Signed out remotely.');
    }
    return res;
  }
  function codePrompt(){
    return new Promise(resolve=>{
      popup('Security check','<p>Enter an authenticator code. Sensitive actions stay unlocked for two minutes. Using the recovery key turns off verification.</p>'+
        '<label class="field">Code or recovery key<input type="password" autocomplete="one-time-code" maxlength="32" id="auth26"></label>'+
        btn('verify26','Verify','primary'));
      $('auth26').focus();
      const el=$('auth26');
      onPanelClose(el,()=>resolve(''));
      $('verify26').onclick=()=>{const v=el.value.trim();el.value='';resolve(v);dialog.close()};
    });
  }
  async function guarded(u,data,ask=true){
    const r=await raw(u,data);
    if(!r.challenge)return r;
    if(!ask)throw Error('Unlock sensitive actions in Account to continue.');
    const code=await codePrompt();if(!code)throw Error('Verification cancelled.');
    const result=await raw(u,'#'+JSON.stringify({op:'hub',action:'unlock',code}));
    if(result.invalid)throw Error('Check your code or wait for the next one.');
    if(result.recovered)toast('Recovery key used. Set up your authenticator again.',5000);
    return guarded(u,data,false);
  }
  const query=(u,action,values={},ask=true)=>guarded(u,'#'+JSON.stringify({...values,op:'hub',action}),ask);
  async function api(u,action,values={}){
    check(u);if(!u.hubVersion)throw Error('Waiting for the Drift Home update.');
    if(u.busy||syncing)throw Error('Wait for the current transfer to finish.');
    u.busy=true;
    try{return await query(u,action,values)}
    finally{u.busy=false;if(account===u)queueHome(u.queued?0:12000)}
  }
  function prefsChanged(k){
    if(!portable.includes(k)||!account?.space||!account.settingsOn||account.applying)return;
    clearTimeout(account.settingsTimer);
    const u=account;
    u.settingsTimer=setTimeout(()=>{if(account===u)queueHome()},1500);
  }
  function store(u,data){
    u.settingsOn=true;
    put(syncKey(u),{rev:data.rev,base:current()});
  }
  function apply(u,p){
    u.applying=true;
    try{
      for(const k of portable)if(Object.hasOwn(p,k))put(k,p[k]);
      hearts=get('hearts',[]);spectrum=get('spectrum',spectrum);dancer=get('cat',dancer);
      particles=get('particles',particles);reactive=get('react',reactive);reduced=get('reduced',reduced);
      if(p.sceneLook)applyLook(p.sceneLook);
      if(p.art!=null&&p.art!==visual&&art[p.art]&&(visual<7||!p.hearts))changeArt(p.art);
      motion();tunePreview();last=0;
      if(!deck.playing){
        if(p.volume!=null)volume(p.volume);
        if(p.repeatMode)setRepeat(p.repeatMode);
        randomOrder=get('shuffle',false);
      }
      if(!dialog.open)format=get('format',format);
      if(!mobile&&native&&p.tray!=null)request('tray',{enabled:p.tray}).catch(()=>{});
    }finally{u.applying=false}
  }
  function accept(u,data){
    u.hubVersion=data.hubVersion||0;u.prefsRev=data.prefsRev||0;
    u.communityVersion=data.communityVersion||0;
    if(u.communityVersion>=4)unread(u,data.unread||0,true);
    if(data.announcement&&get('lastNotice','')!==data.announcement){
      put('lastNotice',data.announcement);toast(data.announcement,11000);
    }
    u.notice=data.announcement||'';
  }
  async function reconcile(u){
    if(!u.hubVersion||locked)return;
    if(!u.photoLoaded){
      const d=await query(u,'account');decorate(u,d);u.photoLoaded=true;
    }
    const prev=get(syncKey(u),null);if(!prev)return;
    u.settingsOn=true;
    const local=current(),delta={};
    for(const k of portable)if(k in local&&JSON.stringify(prev.base[k])!==JSON.stringify(local[k]))delta[k]=local[k];
    if(prev.rev===u.prefsRev&&!Object.keys(delta).length)return;
    const remote=await query(u,'account');
    if(!remote.prefs){u.settingsOn=false;put(syncKey(u),null);return}
    if(delta.hearts&&remote.prefs.hearts){
      const old=prev.base.hearts||[],removed=old.filter(i=>!delta.hearts.includes(i));
      delta.hearts=[...new Set([...remote.prefs.hearts.filter(i=>!removed.includes(i)),...delta.hearts.filter(i=>!old.includes(i))])];
    }
    const data=Object.keys(delta).length?await query(u,'settings',{prefs:{...remote.prefs,...delta},rev:remote.rev},false):remote;
    if(locked||JSON.stringify(current())!==JSON.stringify(local)){u.queued=true;return}
    apply(u,data.prefs);store(u,data);
  }
  async function picture(banner){
    const f=await request('picture');if(!f)return;
    const img=new Image();img.src=f.url;await img.decode();
    const canvas=document.createElement('canvas'),w=canvas.width=banner?640:144,h=canvas.height=banner?200:144;
    const scale=Math.max(w/img.width,h/img.height),x=img.width*scale,y=img.height*scale;
    canvas.getContext('2d').drawImage(img,(w-x)/2,(h-y)/2,x,y);
    return canvas.toDataURL('image/jpeg',.78);
  }
  function decorate(u,d){u.customAvatar=d.avatar||'';u.banner=d.banner||''}
  async function tools(u){
    const d=await api(u,'account');decorate(u,d);
    const enabled=!!get(syncKey(u),null);
    popup('Account & security','<div class="home26"><div class="cover26" id="banner26"><span id="pic26"></span></div>'+
      '<strong>'+h(u.name)+'</strong><p>'+size(d.used)+' of '+size(d.quota)+' used by mixes and projects</p><progress value="'+d.used+'" max="'+d.quota+'"></progress>'+
      (Number.isFinite(d.projectBytes)?'<small>Projects · '+size(d.projectBytes)+' &nbsp; Mixes · '+size(d.used-d.projectBytes)+'</small>':'')+
      '<div class="editPair">'+btn('avatar26','Photo')+btn('chooseBanner','Banner')+'</div>'+btn('resetPic','Use Discord photo & clear banner','subbtn')+
      '<h3>Settings & favorites</h3><p>Sync your studio, scene and playback preferences, including scene captions. Opt in on each device. Private files, account access and presence stay local.</p>'+
      (enabled?btn('syncPrefs','Stop on this device'):(d.prefs?btn('pullPrefs','Use account settings & stay synced','primary'):'')+
        btn('syncPrefs',d.prefs?'Replace account settings with these':'Sync this device’s settings','secondary'))+
      (d.prefs?btn('forgetPrefs','Remove server settings','subbtn'):'')+
      '<h3>Device sessions</h3><p>Remote sign-out takes effect at the next connection on updated clients. Local files remain. For a lost device, also revoke Drift in Discord.</p>'+
      d.devices.map((x,i)=>'<div class="row"><span>'+h(x.platform)+' · '+h(x.id.slice(0,6))+'<small>'+h(new Date(x.seen).toLocaleString())+'</small></span>'+
        (installId===x.id?'Here':'<button class="secondary" id="revoke'+i+'">Sign out</button>')+'</div>').join('')+
      '<h3>Authenticator</h3><p>Protect deletion, publishing, invitations, device sign-out and account downloads. Use a new code for each unlock.</p>'+
      (d.factor?btn('unlock26','Unlock for two minutes')+btn('factor26','Disable authenticator','subbtn'):btn('factor26','Set up two-step verification'))+
      '<h3>Your data</h3><p>Download profile, settings, library index, project metadata and community activity. Export media and project files separately from your library.</p>'+
      btn('export26','Download account JSON')+btn('return26','Back to account','subbtn')+'</div>');
    if(d.banner)$('banner26').style.backgroundImage='url("'+d.banner+'")';
    const photo=d.avatar||u.avatar;
    if(photo){const img=new Image();img.alt='Profile photo';img.src=photo;$('pic26').append(img)}
    else $('pic26').textContent=u.name.slice(0,1).toUpperCase();
    wire('return26',profile);
    const save=async(avatar,banner)=>{await api(u,'pictures',{avatar,banner});await tools(u)};
    wire('avatar26',async()=>{const v=await picture(false);if(v)await save(v,d.banner)});
    wire('chooseBanner',async()=>{const v=await picture(true);if(v)await save(d.avatar,v)});
    wire('resetPic',()=>save('',''));
    const disable=()=>{put(syncKey(u),null);u.settingsOn=false};
    wire('syncPrefs',async()=>{
      if(enabled)disable();
      else store(u,await api(u,'settings',{prefs:current(),rev:d.rev}));
      await tools(u);
    });
    wire('pullPrefs',async()=>{apply(u,d.prefs);store(u,d);await tools(u)});
    wire('forgetPrefs',async()=>{await api(u,'settings',{prefs:null,rev:d.rev});disable();await tools(u)});
    d.devices.forEach((x,i)=>wire('revoke'+i,async()=>{await api(u,'revoke',{id:x.id});await tools(u)}));
    wire('export26',async()=>projects26.send(new Blob([JSON.stringify(await api(u,'export'),null,2)],{type:'application/json'}),'json'));
    wire('unlock26',async()=>{
      const code=await codePrompt();if(!code)return;
      const res=await api(u,'unlock',{code});if(res.invalid)throw Error('Try the next code.');
      queueHome();toast(res.recovered?'Authenticator reset':'Unlocked');
    });
    wire('factor26',async()=>{
      if(d.factor){await api(u,'disable');return tools(u)}
      const setup=await api(u,'setup');
      popup('Authenticator setup','<p>Add a time-based entry named Drift in your authenticator. Enter this private setup key there.</p>'+
        '<code class="select26" id="private26"></code><label class="field">Six-digit code<input type="password" id="code26" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></label>'+
        btn('enable26','Enable protection','primary'));
      const key=$('private26');key.textContent=setup.key;onPanelClose(key,()=>key.textContent='');
      wire('enable26',async()=>{
        const code=$('code26').value;$('code26').value='';
        const result=await api(u,'enable',{code});if(result.invalid)throw Error('Check the code and try again.');
        popup('Save your recovery key','<p>Save this single-use key in a password manager. It resets your authenticator if you lose access. It cannot be shown again.</p><code class="select26" id="recovery26"></code>'+btn('got26','I saved it','primary'));
        const key=$('recovery26');key.textContent=result.recovery;onPanelClose(key,()=>key.textContent='');
        wire('got26',()=>{key.textContent='';dialog.close()});
      });
    });
  }
  function showLink(label,value,invite=false){
    popup(label,'<p>'+(invite?'Send privately to one trusted collaborator. The code expires after 24 hours or one use.':'Anyone with this link can view approved content. Share only what you own.')+'</p>'+
      '<input id="shared26" class="select26" aria-label="Share link" readonly>'+btn('copy26','Copy','primary')+
      (!invite&&mobile?btn('discord26','Share to Discord'):'')+btn('doneShare','Done','subbtn'));
    const input=$('shared26');input.value=value;input.onfocus=()=>input.select();
    wire('copy26',async()=>{
      input.focus();input.select();
      try{await navigator.clipboard.writeText(value)}catch{if(!document.execCommand('copy'))throw Error('Select and copy the link manually.')}
      toast('Copied');
    });
    wire('discord26',()=>request('discordShare',{data:value}));
    wire('doneShare',()=>dialog.close());
    onPanelClose(input,()=>input.value='');
  }
  function share(id){
    if(!/^[a-f0-9]{32}$/.test(id)||!signInServer.startsWith('https://'))return toast('Waiting for Drift Home.');
    showLink('Share link',signInServer+'/share/'+id);
  }
  async function publish(u,kind){
    const mixes=kind==='mix'?await request('list'):[];
    check(u);
    if(kind==='mix'&&!mixes.length)return toast('Save a mix to your library first.');
    const tip={profile:'Choose a public alias. Your private profile, photos and Discord ID stay separate.',preset:'Share the current effect settings without the track.',template:'Share the current built-in background and visual settings. Text, layers and personal media are excluded.',mix:'Anyone with the link can play or copy this mix. Choose a synced file. It will stay out of search.'};
    popup('Share '+kind,'<p>'+tip[kind]+'</p>'+field('title26',kind==='profile'?'Public name':'Public title')+
      (kind==='profile'?field('bio26','Short public bio',160)+(u.communityVersion>=2?field('genre27','Genre or style (optional)',48):''):'')+
      (kind==='mix'?'<label class="field">Mix<select id="source26">'+mixes.map((x,i)=>'<option value="'+i+'">'+h(x.name)+'</option>').join('')+'</select></label>':'')+
      '<label class="consentLine"><input type="checkbox" id="rights26"> I have permission to publish this and agree to public access after moderation.</label>'+
      btn('publish26','Submit for review','primary')+btn('back26','Cancel','subbtn'));
    const button=$('publish26');button.disabled=true;
    $('rights26').onchange=e=>button.disabled=!e.target.checked;
    wire('back26',()=>feed(u));
    wire('publish26',async()=>{
      const name=$('title26').value.trim();if(!name||!$('rights26').checked)throw Error('Enter a name and confirm permission.');
      const fields=kind==='preset'?{p:params}:kind==='mix'?{file:mixes[+$('source26').value].file}:kind==='profile'?{bio:$('bio26').value,genre:$('genre27')?.value}:
        {look:{...look,caption:'',metadata:false},art:visual<7?visual:0,particles,cat:dancer,spectrum,react:reactive};
      await api(u,'publish',{kind,name,rights:true,...fields});await feed(u);toast('Submitted for review');
    });
  }
  const stamp=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
  function mixLink(value){
    const prefix=signInServer+'/share/';
    const id=value.trim().slice(prefix.length);
    if(!signInServer.startsWith('https://')||!value.trim().startsWith(prefix)||!/^[a-f0-9]{32}$/.test(id))
      throw Error('Paste a full mix link from this Drift Home server.');
    return id;
  }
  async function feedback(u,target,id,d){
    const project=target==='project',item={target,id},result=await api(u,'feedback',item);
    const refresh=()=>feedback(u,target,id,d),time=project?projects26.playhead(d):null;
    const canWrite=project?result.rev===d.rev&&!d.dirty:!result.host;
    const notes=result.notes||[];
    if(!result.notes)throw Error('Feedback is unavailable for this link.');
    const entry='<div class="editPair"><label class="field">Time in seconds<input id="seconds27" type="number" min="0" step=".001" max="'+
      result.maxMs/1000+'" value="'+Math.min(time||0,result.maxMs)/1000+'"></label>'+
      '<label class="field">Type<select id="kind27"><option value="comment">Comment</option><option value="suggestion">Suggestion</option></select></label></div>'+
      (time!=null?btn('mark27','Use playhead','subbtn'):'')+field('message27','Message',400)+btn('send27','Send feedback','primary');
    popup('Feedback','<div class="home26"><strong>'+h(project?d.name:result.name)+'</strong><p>'+
      (project?'Revision '+result.rev+' · Shared only with the current editor and owner. Ending access clears this conversation.':
       result.host?'You can reply privately to each listener. Unpublishing the link removes its feedback.':
       'Only you and the creator can see your feedback and their reply. Listen using the shared link and enter the time here.')+'</p>'+
      (canWrite?entry:project?'<p>Wait for the current revision to sync before commenting.</p>':'')+
      (!project&&!result.host&&u.communityVersion>=3?'<div class="editPair">'+btn('reportMix28','Report mix','subbtn')+btn('blockMix28','Block creator','subbtn')+'</div>':'')+
      (!project&&u.communityVersion>=4?btn('saveMix29','Add to private playlist'):'')+
      '<div class="editPair">'+btn('refresh27','Refresh')+btn('back27',project?'Project':'Community')+'</div>'+
      '<div class="notes27">'+notes.map((n,i)=>'<article><small>'+h(n.mine?'You':n.owner?'Owner':project?'Editor':'Listener')+
        ' · '+h(n.kind)+(n.rev?' · Revision '+n.rev:'')+' · '+h(new Date(n.at).toLocaleString())+'</small>'+
        (time!=null&&n.rev===d.rev?'<button id="seek27'+i+'">Go to '+stamp(n.ms)+'</button>':'<strong>'+stamp(n.ms)+'</strong>')+
        (n.done?'<small>Resolved</small>':'')+'<p>'+h(n.message)+'</p>'+
        (n.reply?'<small>Creator reply</small><p>'+h(n.reply)+'</p>':'')+
        (result.host||project?'<button id="done27'+i+'">'+(n.done?'Reopen':'Resolve')+'</button>':'')+
        (!project&&result.host&&!n.mine?'<button id="reply27'+i+'">'+(n.reply?'Edit reply':'Reply')+'</button>':'')+
        (u.communityVersion>=3&&(!n.mine||n.reply)?'<button id="reportNote28'+i+'">Report '+(n.mine?'reply':'message')+'</button><button id="blockNote28'+i+'">Block sender</button>':'')+
        (result.host||n.mine?'<button id="erase27'+i+'">Delete</button>':'')+'</article>').join('')+
        (notes.length?'':'<p>No feedback yet.</p>')+'</div></div>');
    wire('refresh27',refresh);
    wire('saveMix29',async()=>shelfPicker(u,(await api(u,'feed')).shelves,{kind:'mix',id,name:result.name},refresh));
    wire('reportMix28',()=>reportContent(u,{id},'mix',refresh));
    wire('blockMix28',()=>blockUser(u,{id},'this creator',refresh));
    wire('back27',()=>project?projects26.details(d):feed(u));
    wire('mark27',()=>$('seconds27').value=Math.min(projects26.playhead(d)||0,result.maxMs)/1000);
    wire('send27',async()=>{
      const text=$('message27').value.trim(),seconds=$('seconds27'),ms=Math.round(seconds.valueAsNumber*1000);
      if(!text||!Number.isSafeInteger(ms)||ms<0||ms>result.maxMs)throw Error('Enter a message and time up to '+stamp(result.maxMs)+'.');
      await api(u,'note',{...item,kind:$('kind27').value,text,ms,rev:result.rev});await refresh();
    });
    notes.forEach((n,i)=>{
      const note=n.id;
      wire('seek27'+i,()=>projects26.jump(d,n.ms));
      wire('reportNote28'+i,()=>reportContent(u,{...item,note,observed:n.mine?n.reply:undefined},n.mine?'reply':'message',refresh));
      wire('blockNote28'+i,()=>blockUser(u,{...item,note},'this sender',refresh));
      wire('done27'+i,async()=>{await api(u,'resolve',{...item,note,done:!n.done});await refresh()});
      wire('erase27'+i,()=>{
        popup('Delete feedback?','<p>This removes the note and any reply.</p>'+btn('delete27','Delete','secondary')+btn('cancel27','Cancel','subbtn'));
        wire('delete27',async()=>{await api(u,'eraseNote',{...item,note});await refresh()});wire('cancel27',refresh);
      });
      wire('reply27'+i,()=>{
        popup('Private reply','<p>'+h(n.message)+'</p>'+field('answer27','Reply to listener',400,n.reply||'')+
          btn('submitReply27','Save reply','primary')+btn('cancel27','Cancel','subbtn'));
        wire('submitReply27',async()=>{await api(u,'reply',{...item,note,text:$('answer27').value.trim()});await refresh()});
        wire('cancel27',refresh);
      });
    });
  }
  function submissionHistory(rows){
    return '<details><summary>Submission history · '+rows.length+'</summary><div class="notes27">'+
      (rows.map(p=>'<article><small>'+h(new Date(p.at).toLocaleString())+' · '+h(p.kind)+'</small>'+
        '<strong>'+h(p.name)+' · '+h(p.status)+'</strong>'+(p.reason?'<p>'+h(p.reason)+'</p>':'')+'</article>').join('')||'<p>No submissions yet.</p>')+
      '</div></details>';
  }
  function reportContent(u,ref,title,back){
    const modern=u.communityVersion>=3;
    popup('Report '+title,'<div class="home26">'+
      (modern?'<p>A moderator can review '+(ref.note?'the selected message':'this submission')+' and anything you enter here. Leave out personal details. Reports stay in your history for up to 30 days. If the message is edited or removed, review stops.</p>':'')+
      '<label class="field">Reason<select id="reason26"><option>Copyright</option><option>Spam</option><option>Harmful content</option><option>Impersonation</option><option>Other</option></select></label>'+
      (modern?field('context28','What happened? (optional)',240):'')+btn('report26','Send report','primary')+btn('cancel28','Cancel','subbtn')+'</div>');
    wire('cancel28',back);
    wire('report26',async()=>{
      await api(u,ref.note?'reportNote':'report',{...ref,reason:$('reason26').value,detail:$('context28')?.value.trim()});
      dialog.close();toast('Sent for review');
    });
  }
  function blockUser(u,ref,name,back){
    popup('Block '+name+'?','<p>You will no longer see each other’s posts or be able to interact while signed in. Public links stay visible when signed out.</p>'+
      '<p>This ends all shared projects between you and clears your conversations, reactions and saved links to each other. Unblocking will not restore them. Local files stay on your devices.</p>'+
      btn('confirmBlock28','Block this account','secondary')+btn('cancel28','Cancel','subbtn'));
    wire('cancel28',back);
    wire('confirmBlock28',async()=>{
      await api(u,ref.note?'blockNote':'block',ref);await feed(u);queueHome();toast('Account blocked');
    });
  }
  function safetyPanel(data){
    const reports=data.reports||[],blocks=data.blocks||[];
    return '<details id="safety28"><summary>Reports &amp; blocked accounts</summary>'+
      '<h3>Your reports · 30 days</h3><div class="notes27">'+
      (reports.map(r=>'<article><small>'+h(new Date(r.at).toLocaleString())+' · '+h(r.subject)+'</small><strong>'+h(r.reason)+' · '+h(r.status)+'</strong>'+
        (r.detail?'<p>'+h(r.detail)+'</p>':'')+'</article>').join('')||'<p>No recent reports.</p>')+'</div>'+
      '<h3>Blocked accounts · '+blocks.length+'</h3><div class="notes27">'+
      (blocks.map((x,i)=>'<article><strong>'+h(x.label)+'</strong><small>'+h(new Date(x.at).toLocaleString())+'</small><button id="unblock28'+i+'">Unblock</button></article>').join('')||
        '<p>No blocked accounts.</p>')+'</div></details>';
  }
  function unread(u,count,announce=false){
    if(announce&&count>(u.unread||0))toast(count+' unread in Community',4200);
    u.unread=count;
    if($('public26'))$('public26').textContent='Community'+(count?' · '+count+' new':'');
  }
  function usePost(u,p){
    if(p.kind==='preset')setParams(presetFile(JSON.stringify({type:'DriftPreset',version:1,name:p.name,p:p.p})).p);
    else if(p.kind==='template')apply(u,{sceneLook:cleanLook(p.look),art:p.art,particles:p.particles,cat:p.cat,spectrum:p.spectrum,react:p.react});
    dialog.close();navigate('studio');toast('Applied '+p.name);
  }
  function inboxPanel(u,data){
    const labels={approved:'Approved · see submission history',held:'Publication paused · see submission history',
      removed:'Removed · see submission history',new:'New work from a creator you follow',project:'New feedback on a shared project',
      feedback:'New mix feedback',reply:'New creator reply'};
    const rows=data.inbox;
    popup('Notifications','<div class="home26"><p>Most recent 60 updates within 30 days.</p>'+
      (rows.some(x=>!x.seen)?btn('read29','Mark all as read','primary'):'')+
      '<div class="notes27">'+(rows.map((x,i)=>'<article class="'+(x.seen?'':'unread29')+'"><small>'+(x.seen?'':'New · ')+
        h(new Date(x.at).toLocaleString())+'</small><strong>'+h(labels[x.event]||'Community update')+'</strong>'+
        (x.id?'<button id="notice29'+i+'">'+h(x.name)+'</button>':'')+'</article>').join('')||'<p>No updates yet.</p>')+'</div>'+
      btn('back29','Back to Community','subbtn')+'</div>');
    wire('read29',async()=>{
      await api(u,'readInbox',{through:rows[0].seq});
      rows.forEach(x=>x.seen=true);unread(u,0);inboxPanel(u,data);
    });
    wire('back29',()=>feed(u));
    rows.forEach((x,i)=>wire('notice29'+i,()=>x.kind==='mix'?feedback(u,'mix',x.id):feed(u,'all',x.name,x.creator)));
  }
  function shelfPicker(u,lists,post=null,back=()=>feed(u)){
    const kind=post?.kind==='mix'?'playlist':'collection';
    const available=lists.filter(x=>!post||x.kind===kind);
    const noun=post?kind:'collection or playlist';
    popup(post?'Add to '+kind:'Saved in Community','<div class="home26"><p>'+
      (post?'Choose a private '+kind+' for “'+h(post.name)+'”.':'Collections hold creators, presets and visuals. Playlists hold unlisted mix links. Only you can see these lists.')+'</p>'+
      '<div class="notes27">'+available.map((x,i)=>btn('list29'+i,(x.kind==='playlist'?'♫ ':'')+x.name)).join('')+'</div>'+
      '<details '+(available.length?'':'open')+'><summary>New '+noun+'</summary>'+
      (!post?'<label class="field">Type<select id="listKind29"><option value="collection">Collection</option><option value="playlist">Playlist</option></select></label>':'')+
      field('listName29','Name')+btn('createList29',post?'Create & add':'Create','primary')+'</details>'+
      btn('back29','Back','subbtn')+'</div>');
    const open=async id=>{
      if(post)await api(u,'addPost',{id,post:post.id});
      await shelfPanel(u,id);
    };
    wire('back29',back);
    available.forEach((list,i)=>wire('list29'+i,()=>open(list.id)));
    wire('createList29',async()=>{
      const name=$('listName29').value.trim();if(!name)throw Error('Enter a name.');
      if(lists.length>=30)throw Error('You already have 30 lists. Remove one to make space.');
      const list=await api(u,'createShelf',{kind:post?kind:$('listKind29').value,name});
      await open(list.id);
    });
  }
  async function shelfPanel(u,id){
    const list=await api(u,'shelf',{id}),rows=list.posts,playlist=list.kind==='playlist',refresh=()=>shelfPanel(u,id);
    popup(list.name,'<div class="home26"><small>Private '+list.kind+' · '+rows.length+' visible</small>'+
      (playlist?(rows.length?btn('play29','Play in order','primary'):'')+
        '<details '+(rows.length?'':'open')+'><summary>Add a mix link</summary>'+field('url29','Link from this Drift Home server',240)+btn('add29','Add to playlist')+'</details>'+
        '<small>Playback loads one file at a time. Limit '+(mobile?32:64)+' MiB per mix. Larger mixes open via their original links.</small>':
        '<small>Choose Add to collection on any creator, preset or visual in discovery.</small>')+
      '<div class="notes27">'+(rows.map((p,i)=>'<article><small>'+h(p.author)+' · '+h(p.kind)+'</small><strong>'+h(p.name)+'</strong>'+
        '<button id="use29'+i+'">'+(playlist?'Play from here':p.kind==='profile'?'View creator':'Apply')+'</button>'+
        (playlist?'<button id="link29'+i+'">Mix link</button><button id="feedback29'+i+'">Feedback</button>':'')+
        (i?'<button id="up29'+i+'">Move up</button>':'')+(i<rows.length-1?'<button id="down29'+i+'">Move down</button>':'')+
        '<button id="drop29'+i+'">Remove</button></article>').join('')||'<p>No available posts yet.</p>')+'</div>'+
      '<details><summary>Manage list</summary>'+field('rename29','Name',42,list.name)+btn('renameList29','Rename')+btn('deleteList29','Delete list','subbtn')+'</details>'+
      btn('back29','Back to Community','subbtn')+'</div>');
    wire('back29',()=>feed(u));
    wire('add29',async()=>{await api(u,'addPost',{id,post:mixLink($('url29').value)});await refresh()});
    wire('play29',()=>playList(u,list,0));
    wire('renameList29',async()=>{
      const name=$('rename29').value.trim();if(!name)throw Error('Enter a name.');
      await api(u,'renameShelf',{id,name});await refresh();
    });
    wire('deleteList29',()=>{
      popup('Delete list?','<p>Remove “'+h(list.name)+'” from your account? Original posts and files stay available.</p>'+btn('confirm29','Delete')+btn('cancel29','Cancel','subbtn'));
      wire('confirm29',async()=>{await api(u,'dropShelf',{id});await feed(u)});wire('cancel29',refresh);
    });
    rows.forEach((p,i)=>{
      wire('use29'+i,()=>playlist?playList(u,list,i):p.kind==='profile'?feed(u,'all','',p.id):usePost(u,p));
      wire('link29'+i,()=>share(p.id));
      wire('feedback29'+i,()=>feedback(u,'mix',p.id));
      for(const [name,step] of [['up',-1],['down',1],['drop',0]])wire(name+'29'+i,async()=>{
        await api(u,step?'movePost':'dropPost',{id,post:p.id,step});await refresh();
      });
    });
  }
  function playList(u,list,start){
    deck.pause();transport();refreshPlay();
    popup(list.name,'<div class="home26"><small id="track29"></small><strong id="titleMix29"></strong>'+
      '<audio id="player29" controls preload="none"></audio><p role="status" id="status29"></p>'+
      '<div class="editPair">'+btn('previous29','Previous')+btn('next29','Next')+'</div>'+
      btn('retry29','Reload mix','subbtn')+btn('stop29','Back to playlist','subbtn')+'</div>');
    const player=$('player29'),status=$('status29'),rows=list.posts;
    let generation=0,index=start,url='';
    function release(){
      generation++;
      player.pause();player.removeAttribute('src');player.load();
      if(url){URL.revokeObjectURL(url);url=''}
    }
    onPanelClose(player,release);
    if(mobile)watchLibraryPlayer(player,{name:rows[start].name,seconds:0});
    async function play(i){
      if(!rows[i]||!player.isConnected||!dialog.open)return;
      release();index=i;
      const stamp=generation,current=()=>generation===stamp&&dialog.open&&player.isConnected&&account===u&&!u.leaving;
      const post=rows[i],parts=[];
      $('track29').textContent=(i+1)+' / '+rows.length+' · '+post.author;
      $('titleMix29').textContent=post.name;
      if(libraryPlayer?.el===player)libraryPlayer.name=post.name;
      $('previous29').disabled=i===0;$('next29').disabled=i===rows.length-1;
      $('retry29').hidden=true;
      let size=0,offset=0,type;
      status.textContent='Loading mix…';
      try{
        do{
          // Wait for other transfers to relinquish the existing native bridge.
          while(current()&&(u.busy||syncing))await new Promise(resolve=>setTimeout(resolve,250));
          if(!current())return;
          const r=await api(u,'playPart',{id:list.id,post:post.id,offset});
          if(!current())return;
          if(!Number.isSafeInteger(r.size)||r.size<1||size&&size!==r.size||!['mp3','mp4'].includes(r.format))throw Error('Invalid mix.');
          if(r.size>(mobile?32:64)*1048576)throw Error('This mix is too large for in-app playback. Use its original link.');
          type=r.format==='mp4'?'video/mp4':'audio/mpeg';size=r.size;
          const binary=atob(r.data),chunk=new Uint8Array(binary.length);
          if(!binary.length||offset+binary.length>size)throw Error('Incomplete mix.');
          for(let j=0;j<binary.length;j++)chunk[j]=binary.charCodeAt(j);
          offset+=chunk.length;parts.push(chunk);
          status.textContent='Loading mix · '+Math.floor(100*offset/size)+'%';
        }while(offset<size);
        url=URL.createObjectURL(new Blob(parts,{type}));parts.length=0;
        player.src=url;status.textContent='';
        try{await player.play()}catch{if(current())status.textContent='Press play to begin.'}
      }catch(e){
        if(current()){status.textContent=e.message||'Unable to play this mix.';$('retry29').hidden=false}
      }
    }
    player.onended=()=>{if(rows[index+1])play(index+1);else status.textContent='End of playlist'};
    player.onerror=()=>{
      if(url&&player.isConnected&&dialog.open){status.textContent='Playback unavailable on this device.';$('retry29').hidden=false}
    };
    $('next29').onclick=()=>play(index+1);$('previous29').onclick=()=>play(index-1);
    $('retry29').onclick=()=>play(index);
    wire('stop29',async()=>{
      release();
      while(u.busy||syncing){if(!dialog.open||!player.isConnected)return;await new Promise(resolve=>setTimeout(resolve,150))}
      if(dialog.open&&player.isConnected){dialog.close();await shelfPanel(u,list.id)}
    });
    play(start);
  }
  function challengePanel(u,data){
    const events=data.challenges;
    popup('Challenges','<div class="home26"><p>Choose one of your approved posts to enter. Anyone in Community can see entries until the challenge closes.</p>'+
      (events.map((c,i)=>'<article><small>'+h(c.kind)+' · Ends '+h(new Date(c.until).toLocaleString())+'</small><strong>'+h(c.title)+'</strong>'+
        '<p>'+h(c.prompt)+'</p><button id="event29'+i+'">View challenge</button></article>').join('')||'<p>No active challenges yet.</p>')+
      btn('back29','Back to Community','subbtn')+'</div>');
    events.forEach((c,i)=>wire('event29'+i,()=>challengeEntries(u,data,c)));
    wire('back29',()=>feed(u));
  }
  async function challengeEntries(u,data,c){
    const id=c.id,{posts,entered}=await api(u,'entries',{id});
    const approved=data.mine.some(p=>p.kind==='profile'&&p.status==='live');
    const options=data.mine.filter(p=>approved&&p.kind===c.kind&&p.status==='live');
    const refresh=()=>challengeEntries(u,data,c);
    popup(c.title,'<div class="home26"><p>'+h(c.prompt)+'</p><small>Ends '+h(new Date(c.until).toLocaleString())+'</small>'+
      (options.length?'<label class="field">Your public entry<select id="entry29">'+options.map(p=>'<option value="'+h(p.id)+'"'+
        (p.id===entered?' selected':'')+'>'+h(p.name)+'</option>').join('')+'</select></label>'+
        btn('enter29',entered?'Replace entry':'Enter challenge','primary'):'<p>Publish a '+(c.kind==='template'?'visual':'preset')+' and wait for profile and post approval to enter.</p>')+
      (entered?btn('withdraw29','Withdraw entry','subbtn'):'')+
      '<div class="notes27">'+(posts.map((p,i)=>'<article><small>'+h(p.author)+(p.id===entered?' · Your entry':'')+'</small><strong>'+h(p.name)+'</strong>'+
        '<button id="apply29'+i+'">Apply</button><button id="creator29'+i+'">View creator</button><button id="report29'+i+'">Report</button></article>').join('')||'<p>No visible entries yet.</p>')+'</div>'+
      btn('back29','All challenges','subbtn')+'</div>');
    wire('enter29',async()=>{await api(u,'enter',{id,post:$('entry29').value});await refresh()});
    wire('withdraw29',async()=>{await api(u,'withdraw',{id});await refresh()});
    posts.forEach((p,i)=>{
      wire('apply29'+i,()=>usePost(u,p));wire('creator29'+i,()=>feed(u,'all','',p.creator));
      wire('report29'+i,()=>reportContent(u,{id:p.id},'entry',refresh));
    });
    wire('back29',()=>challengePanel(u,data));
  }
  async function feed(u,filter='all',search='',creator=''){
    const modern=u.communityVersion>=2,updated=u.communityVersion>=3;
    const nextVersion=u.communityVersion>=4;
    const sortBy=f=>updated&&!creator?(nextVersion&&f==='forYou'?'forYou':f==='trending'?'trending':f==='profile'?'creators':''):'';
    const sort=sortBy(filter),data=await api(u,'feed',sort?{sort}:{});
    if(nextVersion)unread(u,data.inbox.filter(x=>!x.seen).length);
    const invite=document.querySelector('meta[name="discord-invite"]')?.content||'';
    const configured=/^https:\/\/discord\.gg\/[a-zA-Z0-9-]{2,64}$/.test(invite);
    if(creator){
      const entry=await api(u,'creator',{id:creator});
      data.posts=[entry.profile,...entry.posts];
    }
    const profile=data.mine.find(x=>x.kind==='profile');
    popup(creator?'Creator profile':'Community','<div class="home26">'+
      (creator?btn('discover27','Back to discovery','subbtn'):'<p>Discover free presets and visuals. Only reviewed posts appear here.</p>')+
      (nextVersion&&!creator?'<div class="links29">'+btn('shelves29','Saved')+btn('inbox29','Inbox'+(u.unread?' · '+u.unread:''))+btn('challenges29','Challenges')+'</div>':'')+
      (updated&&!creator?'<div id="discover28" class="'+(nextVersion?'tabs29':'')+'">'+[['all','Latest'],...(nextVersion?[['forYou','For you']]:[]),['trending','Trending'],['profile','Creators']].map(([key,text])=>
        '<button id="browse28'+key+'" aria-pressed="'+(sortBy(key)===sort)+'">'+text+'</button>').join('')+'</div>':'')+
      (sort==='forYou'?'<small>Based on creators you follow, likes and favorites. Recent likes help surface new work.</small>':
       sort==='trending'?'<small>Most new likes from other accounts in the past seven days.</small>':
        sort==='creators'?'<small>Creators by followers. Search by name, genre or bio.</small>':'')+
      '<div class="editPair"><input type="search" id="find26" aria-label="Search community" placeholder="Search…">'+
      '<select id="filter26" aria-label="Show"><option value="all">Discover</option>'+(updated&&!creator?'<option value="trending">Trending</option>':'')+
        (nextVersion&&!creator?'<option value="forYou">For you</option>':'')+
        '<option value="preset">Presets</option><option value="template">Visuals</option><option value="profile">Creators</option><option value="following">Following</option><option value="favorite">Favorites</option></select></div>'+
      '<div id="results26"></div><details><summary>My posts &amp; links · '+data.mine.length+'</summary><div id="my26"></div></details>'+
      (updated?safetyPanel(data):'')+
      (modern?submissionHistory(data.history||[])+
        '<details><summary>Mix feedback</summary>'+field('mixLink27','Paste a Drift mix link',240)+btn('mixFeedback27','Open feedback')+'</details>':'')+
      (profile?'<div class="editPair">'+btn('sharePreset','Share preset')+btn('shareTemplate','Share visual')+'</div>'+btn('shareMix','Create mix link','primary'):btn('create26','Create a public profile','primary'))+
      '<details><summary>Join a shared project</summary><p>Accept only a trusted creator’s invitation. Both editors can change the latest revision, including any bundled files. The owner controls access. Local copies may remain.</p>'+
      field('invite26','Private invitation code',32)+btn('join26','Accept & sync project')+'</details>'+
      (configured?btn('discordInvite27','Join the official Drift Discord'):'<button class="subbtn full" disabled>Official Discord invite unavailable</button>')+'</div>');
    if(configured)wire('discordInvite27',()=>request('discordInvite',{data:invite}));
    wire('shelves29',()=>shelfPicker(u,data.shelves));
    wire('inbox29',()=>inboxPanel(u,data));
    wire('challenges29',()=>challengePanel(u,data));
    wire('discover27',()=>feed(u));
    wire('mixFeedback27',()=>feedback(u,'mix',mixLink($('mixLink27').value)));
    if(updated)(data.blocks||[]).forEach((x,i)=>wire('unblock28'+i,async()=>{
      await api(u,'unblock',{id:x.id});await feed(u);$('safety28').open=true;toast('Account unblocked');
    }));
    const has=(kind,id)=>data.reactions.some(x=>x.kind===kind&&x.id===id);
    function render(){
      const el=$('results26');
      const rows=data.posts.filter(p=>(filter==='all'||filter==='forYou'||filter==='trending'||filter===p.kind||filter==='following'&&has('follow',p.creator)||filter==='favorite'&&has('favorite',p.id))&&
        (p.name+' '+p.author+' '+(p.genre||'')+' '+(p.bio||'')).toLowerCase().includes(search.toLowerCase()));
      el.innerHTML=rows.map((p,i)=>'<article><small>'+h(p.kind)+' · '+h(p.author)+'</small><strong>'+h(p.name)+'</strong>'+
        (filter==='trending'?'<small>'+p.recentLikes+' new likes in 7 days</small>':'')+
        (filter==='forYou'?'<small class="why29">'+(p.followed?'Following':p.familiar?'You liked or saved work by this creator':p.preferred?'More of a type you like':p.recentLikes?'Popular this week':'Discover something new')+'</small>':'')+
        (p.bio?'<p>'+h(p.bio)+'</p>':'')+(p.kind==='profile'&&modern?'<small>'+(p.genre?h(p.genre)+' · ':'')+p.followers+' followers</small>':'')+'<div>'+
        (modern&&!creator?'<button id="creator27'+i+'">View creator</button>':'')+
        (p.kind!=='profile'?'<button id="use'+i+'">Apply</button>':'')+
        (nextVersion?'<button id="collect29'+i+'">Add to collection</button>':'')+
        '<button aria-label="Like" aria-pressed="'+has('like',p.id)+'" id="like'+i+'">'+(has('like',p.id)?'♥':'♡')+' '+p.likes+'</button><button id="favorite'+i+'">'+(has('favorite',p.id)?'Saved':'Favorite')+'</button>'+
        '<button id="follow'+i+'">'+(has('follow',p.creator)?'Following':'Follow')+'</button><button id="share'+i+'">Share</button><button id="flag'+i+'">Report</button>'+
        (updated&&p.creator!==profile?.id?'<button id="block28'+i+'">Block</button>':'')+'</div></article>').join('')||
        '<p>'+(filter==='trending'&&!search?'No new likes in the last 7 days. Browse Latest to discover more.':'No matching posts yet.')+'</p>';
      rows.forEach((p,i)=>{
        wire('creator27'+i,()=>feed(u,'all','',p.creator));
        for(const kind of ['like','favorite','follow'])wire(kind+i,async()=>{
          await api(u,'react',{kind,id:kind==='follow'?p.creator:p.id});await feed(u,filter,search,creator);
        });
        wire('share'+i,()=>share(p.id));
        const back=()=>feed(u,filter,search,creator);
        wire('flag'+i,()=>reportContent(u,{id:p.id},'post',back));
        wire('block28'+i,()=>blockUser(u,{id:p.id},p.author,back));
        wire('collect29'+i,()=>shelfPicker(u,data.shelves,p,back));
        wire('use'+i,()=>usePost(u,p));
      });
    }
    $('filter26').value=filter;$('find26').value=search;
    async function select(next){
      if(sortBy(next)!==sort)return feed(u,next,search,creator);
      $('filter26').value=filter=next;render();
    }
    for(const key of ['all','forYou','trending','profile'])wire('browse28'+key,()=>select(key));
    $('filter26').onchange=e=>select(e.target.value).catch(err=>{e.target.value=filter;toast(err.message)});
    $('find26').oninput=e=>{search=e.target.value;render()};render();
    $('my26').innerHTML=data.mine.map((p,i)=>'<article><small>'+h(p.kind)+' · '+
      h(p.status==='live'&&profile?.status!=='live'?'Waiting for profile approval':p.status)+
      (p.created?' · '+h(new Date(p.created).toLocaleDateString()):'')+'</small><strong>'+h(p.name)+'</strong>'+
      (p.status==='live'&&profile?.status==='live'?'<button id="link26'+i+'">Share</button>'+
        (modern&&p.kind==='mix'?'<button id="feedback27'+i+'">Feedback · '+p.pendingNotes+' open</button>':''):'')+
      '<button id="remove26'+i+'">Unpublish</button></article>').join('')||'<p>Your account is private.</p>';
    data.mine.forEach((p,i)=>{
      wire('link26'+i,()=>share(p.id));
      wire('feedback27'+i,()=>feedback(u,'mix',p.id));
      wire('remove26'+i,()=>{
        popup('Stop sharing?','<p>'+(p.kind==='profile'?'This removes your public profile and all your public posts and links.':'This disables the link. Your private files stay in your library.')+' Existing copies cannot be recalled.</p>'+btn('stopPublic','Unpublish'));
        wire('stopPublic',async()=>{await api(u,'unpublish',{id:p.id});await feed(u)});
      });
    });
    for(const [id,kind] of Object.entries({create26:'profile',sharePreset:'preset',shareTemplate:'template',shareMix:'mix'}))wire(id,()=>publish(u,kind));
    wire('join26',async()=>{
      const invite=$('invite26').value.trim();$('invite26').value='';
      await api(u,'join',{invite});dialog.close();navigate('projects');queueHome();toast('Joined project');
    });
  }
  function collaboration(d){
    if(!d.cloud||!d.rev||!account?.hubVersion)return '';
    const shared=d.guest||account.sharedProjects?.includes(d.id);
    return '<p>'+(d.guest?'You are editing a shared copy. Changes sync to its owner.':'Invite one editor to change this synced project, including bundled files. A new invitation replaces access and clears feedback.')+'</p>'+
      (shared&&account.communityVersion>=2?btn('projectNotes27','Comments & suggestions'):'')+
      (d.guest?'':btn('inviteEditor','Create private invitation'))+btn('endEdit',d.guest?'Leave shared project':'Revoke editor access','subbtn');
  }
  function bindCollab(u,d){
    wire('projectNotes27',()=>feedback(u,'project',d.id,d));
    wire('inviteEditor',async()=>showLink('Invite editor',(await api(u,'invite',{id:d.id})).invite,true));
    wire('endEdit',()=>{
      popup('End collaboration?','<p>This clears shared feedback. Local project copies stay on each device.</p>'+btn('leave27','End collaboration')+btn('back27','Cancel','subbtn'));
      wire('leave27',async()=>{await api(u,'close',{id:d.id});dialog.close();queueHome();toast('Collaboration ended')});
      wire('back27',()=>projects26.details(d));
    });
  }
  function bind(u){
    if(u.communityVersion>=4)unread(u,u.unread||0);
    wire('tools26',()=>tools(u));wire('public26',()=>feed(u));
  }
  return {guarded,accept,reconcile,prefsChanged,bind,collaboration,bindCollab,decorate};
})();
window.driftPreferenceChanged=community26.prefsChanged;
