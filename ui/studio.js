"use strict";
function motionOptions(){return {dancer,react:reactive,particles,spectrum,reduced}}
let account=null,hub=null,viewName="studio",mini=false,filter="All",query="",library=[],syncing=false;
const page=$("page");
const tags=["Chill","Fast","Retro","Retro","Bass","Space","Retro","Chill","Fast","Space","Retro","Fast","Bass","Space","Bass","Chill","Retro","Chill","Space","Retro","Chill","Bass","Fast","Space"];
const descriptions=["A slower pulse with a spacious tail","Bright vocals and racing drums","Warm, detuned synths","Soft highs and a close stereo field","Heavy lows with clean highs","Wide, floating harmonies","Dulled highs and a tight cassette sound","A deep, unhurried groove","Top speed with a bright edge","Long, luminous reflections","A warm, late-night ride","High, candy-bright vocals","Submerged, thick low end","Crisp and open at the original pitch","Kick-forward club groove","Slow motion with lifted pitch","Narrow, distant and weathered","Half-time weight and deep echoes","Wide stereo repeats","Sparkling, punchy pop","Relaxed tempo with the original key","A lower register with extra weight","Light and buoyant with a wide tail","A suspended, otherworldly wash"];
let hearts=get("hearts",[]);
const artwork=i=>[1,2,3,4,5,6,4,0,2,1,0,3,6,1,5,6,4,0,2,3,4,5,0,6][i];
function setMini(on){
  if(on){navigate("studio");if(dialog.open&&!locked)dialog.close()}
  mini=on;document.body.classList.toggle('mini',on);setTimeout(resize,100)
}
$("mini").onclick=()=>post("mini");$("restore").onclick=()=>post("restore");
if(native&&!mobile)request("tray",{enabled:get("tray",false)});
function navigate(name){
  viewName=name;page.hidden=name==="studio";document.body.classList.toggle("browsing",!page.hidden);
  for(const n of ['studio','sounds','shelf'])$(n+"Tab").classList.toggle('here',n===name);
  if(name==='sounds')showSounds();
  if(name==='shelf')showShelf();
  if(name==='studio')setTimeout(resize,50);
  document.documentElement.scrollTop=0;page.scrollTop=0;
}
for(let name of ["studio","sounds","shelf"])$(name+"Tab").onclick=()=>navigate(name);
const chip=(id,ico,label,cls='secondary')=>'<button class="'+cls+'" id="'+id+'">'+icon(ico,17)+h(label)+'</button>';
function toolbar(title,extra){
  const image=art[0];
  page.innerHTML='<div class="pageIn"><div class="pageHead"><div><h1>'+title+'</h1></div><div class="grow"></div>'+extra+'</div><div class="banner" style="background-image:linear-gradient(90deg,#211b34e0,#130c2120),url('+image+')"><div class="now"><span id="playstatus">IN THE STUDIO</span><h2>'+h($('title').textContent)+'</h2></div>'+chip("quick","play","","play")+chip("toStudio","audio-waveform","Studio","glass")+'</div><div id="tools"></div><div id="list"></div></div>';
  $('quick').onclick=()=>{$('play').click();refreshPlay()};$('toStudio').onclick=()=>navigate("studio");refreshPlay();
}
function refreshPlay(){if(!page.hidden&&$('quick')){
  $('quick').innerHTML=icon(deck.playing?'pause':'play');$('quick').title=deck.playing?'Pause':'Play';
  $('playstatus').textContent=deck.playing?'NOW PLAYING':'IN THE STUDIO';
  const label=page.querySelector('.now h2');label.textContent=$('title').textContent;
}}
function showSounds(){
  toolbar("Presets",chip("owned","bookmark","My presets")+chip("random","shuffle","Shuffle","primary"));
  $("owned").onclick=showMine;
  $("random").onclick=()=>{const i=Math.floor(Math.random()*presets.length);filter='All';query='';choose(i);showSounds();page.querySelector('.selected')?.scrollIntoView({block:'nearest',behavior:reduced?'auto':'smooth'})};
  $("tools").innerHTML='<div class="filters">'+["All","Chill","Fast","Retro","Bass","Space","Favorites"].map(x=>'<button data-tag="'+x+'">'+x+'</button>').join('')+'</div><label class="search">'+icon('search',16)+'<input id="query" type="search" placeholder="Find a preset" value="'+h(query)+'"></label>';
  for(let b of page.querySelectorAll('[data-tag]'))b.onclick=()=>{filter=b.dataset.tag;drawSounds()};
  $("query").oninput=e=>{query=e.target.value;drawSounds()};drawSounds();
}
function choose(i){setParams(presets[i].p);if(!deck.playing&&!loading)$('play').click();drawSounds();refreshPlay()}
function drawSounds(){
  for(let b of page.querySelectorAll('[data-tag]'))b.classList.toggle('chosen',b.dataset.tag===filter);
  let body="";
  presets.forEach(({name,p},i)=>{
    const fav=hearts.includes(i),sel=enabled&&defs.every(([k])=>params[k]===p[k]);
    if(filter!=="All"&&!(filter==="Favorites"?fav:tags[i]===filter))return;
    if(![name,descriptions[i],tags[i]].join(' ').toLowerCase().includes(query.trim().toLowerCase()))return;
    body+='<div class="soundRow '+(sel?'selected':'')+'"><button class="pick" data-i="'+i+'"><span class="cover" style="background-image:url('+(art[artwork(i)]||art[0])+');filter:hue-rotate('+Math.floor(i/6)*24+'deg)">'+icon(sel?'audio-lines':'play',18)+'</span><span class="details"><strong>'+h(name)+'</strong><small>'+descriptions[i]+'</small></span><span class="ratio">'+p.speed.toFixed(2)+'×</span></button><button class="iconbtn love '+(fav?'loved':'')+'" title="Toggle favorite" data-love="'+i+'">'+icon('heart',16)+'</button></div>'
  });
  $("list").innerHTML=body||'<p class="empty">No presets here yet. Try another filter or tap a heart.</p>';
  for(let b of page.querySelectorAll('[data-i]'))b.onclick=()=>choose(+b.dataset.i);
  for(let b of page.querySelectorAll('[data-love]'))b.onclick=()=>{const i=+b.dataset.love;hearts=hearts.includes(i)?hearts.filter(k=>k!==i):[...hearts,i];put("hearts",hearts);drawSounds()};
}
// Keep Discord snowflakes as strings. Old per-device IDs cannot override this build.
function discordApplicationId(){
  const id=document.querySelector('meta[name="discord-application-id"]')?.content;
  return /^[1-9]\d{14,20}$/.test(id) ? id : "";
}
let afterLogin=null, discordPending=false;
// This local asset is for disclosure only. Each native host selects its own bundled
// server and holds the Discord credential. The UI never supplies an address or token.
let signInServer='';
if(native)fetch('home-origin.txt',{cache:'no-store'}).then(r=>r.ok?r.text():'')
  .then(value=>{signInServer=value.trim()}).catch(()=>{});
function signInNotice(){
  if(signInServer==='disabled'||!discordApplicationId())return '';
  const host=signInServer.startsWith('https://')?' <small>'+h(signInServer)+'</small>':'';
  return '<p class="signInNotice">Drift Home uses your Discord access token to verify sign-in. The administrator can see your Discord ID, username and connection dates. Mixes stay local until you sync.'+host+'</p>';
}
const discordMark='<svg width="19" height="16" viewBox="0 0 24 20" fill="#b3baff"><path d="M5 2l4-1 1 2h4l1-2 4 1c3 4 4 9 4 14l-6 3-2-3 2-1a17 17 0 0 1-10 0l2 1-2 3-6-3C1 11 2 6 5 2Z"/><circle cx="8.5" cy="10" r="2" fill="#222131"/><circle cx="15.5" cy="10" r="2" fill="#222131"/></svg>';
function login(startDiscord=false){
  if(account)return profile();
  const client=discordApplicationId();
  popup('Sign in',
    '<p>Sign in to save mixes on this device.</p>'+signInNotice()+
    '<button id="discord" class="primary full">'+discordMark+(client?'Continue with Discord':'Discord temporarily unavailable')+'</button>'+
    '<p id="authError" role="status"></p>'+
    (native?'<button id="cancelDiscord" class="subbtn full" hidden>Cancel sign-in</button>':'')+
    '<button type="button" class="emailPaused" disabled aria-disabled="true">'+
      icon('circle-user-round',20)+'<span>Email and password<small>Temporarily unavailable</small></span></button>'+
    '<p class="hint">You can still remix and export files as a guest.</p>');
  const button=$('discord'),cancel=$('cancelDiscord');
  if(cancel){
    cancel.hidden=!discordPending;
    cancel.onclick=async()=>{
      cancel.disabled=true;
      try{
        if(!await request('cancelDiscord')&&discordPending&&cancel.isConnected)
          $('authError').textContent='Finishing sign-in…';
      }catch{cancel.disabled=false}
    };
  }
  const waiting=ios?'Approve access in the sign-in window.':mobile?'Approve in your browser, then tap Return to Drift. If needed, switch back using Recent apps.':'Finish signing in with Discord in your browser.';
  button.disabled=!client||discordPending;
  if(discordPending)$('authError').textContent=waiting;
  const continueWithDiscord=async()=>{
    if(!client||discordPending)return;
    discordPending=button.disabled=true;
    if(cancel){cancel.disabled=false;cancel.hidden=false}
    $('authError').textContent=waiting;
    try{
      account=await request('discord',{client});
    }catch(e){
      if(dialog.open && $('discord')){
        $('authError').textContent=e.message;
        $('discord').disabled=false;
        if($('cancelDiscord'))$('cancelDiscord').hidden=true;
      }
      return;
    }finally{
      discordPending=false;
    }
    const resume=dialog.open && $('discord') && afterLogin;
    afterLogin=null;
    if(dialog.open && $('discord'))dialog.close();
    signed();
    startAccountServices();
    if(resume)resume();
    else if(viewName==='shelf')showShelf();
    else toast("Signed in as "+account.name);
  };
  button.onclick=continueWithDiscord;
  if(startDiscord)continueWithDiscord();
}
function signed(){$("user").classList.toggle("on",!!account);$('user').title=account?account.name:"Sign in"}
function profile(){
  popup('Your account','<div class="row">'+icon('circle-user-round',23)+'<strong>'+h(account.name)+'</strong></div><p>Your saved mixes stay on this device when you sign out.</p>'+chip("pair","monitor-smartphone","Library sync","primary full")+(account.home?chip("home","library-big","Drift Home","secondary full"):"")+chip("signOut","log-out","Sign out","secondary full"));
  $('pair').onclick=pair;
  if($('home'))$('home').onclick=homeDialog;
  $('signOut').onclick=async()=>{await request('logout');clearTimeout(homeRetry);account=hub=null;library=[];signed();dialog.close();if(viewName==='shelf')showShelf();toast("Signed out")};
}
// Registration only opens and closes a verified session. Never start a media
// transfer here. A late response must not affect a different signed-in user.
let homeRetry;
function startAccountServices(){
  if(account.home)connectHome(account);
  backgroundSync();
}
async function connectHome(user,attempt=0){
  if(!user?.home||user!==account||user.connection==='pending'||user.connection==='connected')return;
  clearTimeout(homeRetry);
  user.connection='pending';
  showConnection();
  try{
    await request('homeLink');
    if(account!==user)return;
    user.connection='connected';
  }catch{
    if(account!==user)return;
    user.connection='offline';
    const delay=[15000,60000,300000][attempt];
    if(delay)homeRetry=setTimeout(()=>connectHome(user,attempt+1),delay);
  }
  showConnection();
}
window.addEventListener('online',()=>{if(account?.connection==='offline')connectHome(account)});
function showConnection(){
  if(!dialog.open||!$('homeStatus')||!account)return;
  const state=account.connection;
  $('homeLink').hidden=state!=='offline';
  $('homeSync').disabled=state!=='connected';
  $('homeStatus').textContent=state==='connected'?'Account connected.':
    state==='offline'?'You’re signed in on this device. Drift Home couldn’t confirm your account.':'Connecting to Drift Home…';
}
function homeDialog(){
  if(!account?.home)return;
  if(syncing)return toast("Wait for the other sync to finish.");
  popup('Drift Home','<p><strong>'+h(account.home)+'</strong></p>'+
    '<p role="status" id="homeStatus"></p>'+
    chip("homeLink","refresh-cw","Retry connection","secondary full")+
    '<p>Signing in registers your Discord ID, username and connection dates. The administrator can see your plan, mix count and storage use.</p>'+
    '<p>Sync library copies missing finished mixes both ways. The server operator can access uploaded files. Deleting a local copy does not remove the server copy.</p>'+
    chip("homeSync","refresh-cw","Sync library","primary full")+
    '<button id="homeBack" class="subbtn full">Back</button>');
  showConnection();
  $('homeBack').onclick=profile;
  $('homeLink').onclick=()=>connectHome(account);
  $('homeSync').onclick=async()=>{
    if(syncing||locked||account.connection!=='connected')return;
    const status=$('homeStatus');
    const controls=inner.querySelectorAll('button');
    syncing=locked=true;controls.forEach(b=>b.disabled=true);
    status.textContent='Syncing your library… Keep Drift open.';
    try{
      status.textContent=await request("homeSync");
      if(viewName==='shelf')await showShelf(true);
    }catch(e){status.textContent=e.message}
    finally{syncing=locked=false;controls.forEach(b=>b.disabled=false)}
  };
}
$('user').onclick=()=>{afterLogin=null;login()};
async function pair(){
  if(!account)return login();
  if(!mobile){
    popup('Library sync','<p>Pair only on a trusted private network. While enabled, the PC accepts encrypted transfers from your paired phone. Keep Drift open and signed in on both devices.</p><div id="hubInfo"></div>'+chip("startSync",'monitor-smartphone',hub?'New pairing code':'Enable local sync','primary full')+(hub?chip('stopSync','x','Turn off sync','secondary full'):''));
    function info(){if(!hub)return;if(!hub.pin){$('hubInfo').innerHTML='<h3>Phone paired</h3><p>Sync is active at '+h(hub.host)+'. Pairing another phone will replace the current one.</p>';return}const qr=qrcode(0,'M');qr.addData('DRIFT2 '+hub.host+' '+hub.pin.replaceAll('-',''));qr.make();$('hubInfo').innerHTML='<div class="qrBox">'+qr.createImgTag(6,24)+'</div><h3>PC address</h3><code class="addr">'+h(hub.host)+'</code><h3>Private pairing code</h3><code class="addr">'+h(hub.pin)+'</code><p>On Android, open Library → Sync and scan the QR or enter both values. Use the same account identity. Only share the code with your own phone.</p>'}
    info();$("startSync").onclick=async()=>{$("startSync").disabled=true;hub=await request("hub",{enabled:true});pair()};
    if($('stopSync'))$('stopSync').onclick=async()=>{await request("hub",{enabled:false});hub=null;dialog.close();toast('Sync disabled')};
    return;
  }
  popup('Sync with Windows','<p>Open Library → Sync on your signed-in PC, enable sync and enter the private pairing details shown there.</p>'+chip('scan','scan-line','Scan pairing QR','secondary full')+'<form id="linkForm"><label>PC address<input type="text" id="host" autocomplete="off" required placeholder="192.168.1.20" value="'+h(get('host',''))+'"></label><label>Pairing code<input type="text" id="pin" autocomplete="off" placeholder="'+(get('paired',false)?'Leave blank to reconnect':'Enter the code shown on PC')+'"></label><p id="authError"></p><button class="primary full" id="doSync">Sync now</button></form><p style="margin-top:14px">While open, Drift checks for new mixes every minute. Existing files are kept on both devices.</p>'+ (get('paired',false)?'<button id="forget" class="subbtn full">Forget this PC</button>':''));
  $('scan').onclick=async()=>{
    try{
      const url=await request('camera');if(!url)return;
      const im=new Image();im.src=url;await im.decode();
      const c=document.createElement('canvas');c.width=im.width*2;c.height=im.height*2;
      const g=c.getContext('2d');g.drawImage(im,0,0,c.width,c.height);
      const data=jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data||'';
      const hit=data.match(/^DRIFT2 ([0-9.]+) ([a-f0-9]{40})$/);
      if(!hit)throw Error('Center the code in the photo and try again, or enter the details below.');
      $('host').value=hit[1];$('pin').value=hit[2];$('authError').textContent='Check the PC address, then tap Sync now.';
    }catch(e){$('authError').textContent=e.message}
  };
  if($('forget'))$('forget').onclick=async()=>{await request('forget');put('paired',false);dialog.close()};
  $('linkForm').onsubmit=async e=>{e.preventDefault();if(syncing){$('authError').textContent='Sync is already running. Please wait a moment.';return}syncing=true;const host=$('host').value.trim();$('doSync').disabled=true;$("authError").textContent='Syncing…';
    try{const msg=await request("sync",{host,pin:$('pin').value.replace(/[\s-]/g,'').toLowerCase()});put('host',host);put('paired',true);dialog.close();toast(msg);if(viewName==='shelf')showShelf(true)}
    catch(err){if($('authError'))$('authError').textContent=err.message;if($('doSync'))$('doSync').disabled=false}
    finally{syncing=false}
  }
}
async function backgroundSync(){
  if(!mobile||!account||!get('paired',false)||syncing||locked||document.hidden||dialog.open)return;
  syncing=true;
  try{await request('sync',{host:get('host',''),pin:''});if(viewName==='shelf')showShelf(true)}
  catch(e){if($('syncStatus'))$('syncStatus').textContent='PC offline or unpaired · Tap Sync to reconnect'}
  finally{syncing=false}
}
if(mobile)setInterval(backgroundSync,60000);
$('store').onclick=()=>{if(!account){afterLogin=()=>exportDialog(true);login()}else exportDialog(true)};
async function showShelf(quiet=false){
  if(!quiet)toolbar("Library",account?chip("sync","refresh-cw","Sync")+chip("newMix","plus","Save mix","primary"):chip("join","circle-user-round","Sign in","primary"));
  if(!account){
    $('join').onclick=()=>{afterLogin=null;login()};
    $('list').innerHTML='<div class="welcome">'+icon("library-big",38)+'<h2>Keep your favorite mixes</h2><p>Sign in to save mixes or export files as a guest.</p>'+signInNotice()+chip("libraryLogin","circle-user-round",discordApplicationId()?"Continue with Discord":"Sign in","primary")+'</div>';
    $('libraryLogin').onclick=()=>{afterLogin=null;login(true)};return;
  }
  if($('newMix'))$('newMix').onclick=()=>{if(deck.buf&&!loading)exportDialog(true)};
  if($('sync'))$('sync').onclick=pair;
  const items=await request("list");if(viewName!=='shelf'||!account)return;library=items;
  $('tools').innerHTML='<div class="row"><strong>'+library.length+' saved '+(library.length===1?'mix':'mixes')+'</strong></div><p id="syncStatus">'+h(account.name)+'</p>';
  $('list').innerHTML=library.map((x,i)=>'<div class="soundRow"><button class="pick" data-view="'+i+'"><span class="cover" style="background-image:url('+(art[x.visual]||art[0])+')">'+icon(x.format==='mp4'?'film':'play',18)+'</span><span class="details"><strong>'+h(x.name)+'</strong><small>'+h(x.format.toUpperCase())+' · '+time(x.seconds)+' · '+new Date(x.created).toLocaleDateString()+'</small></span></button><button class="iconbtn download" data-out="'+i+'" title="Export a copy">'+icon('download')+'</button></div>').join('')||'<div class="welcome">'+icon('disc-3',38)+'<h2>Your library is ready</h2><p>Choose Save mix to keep the current track here.</p></div>';
  page.querySelectorAll('[data-out]').forEach(b=>b.onclick=()=>saveCopy(library[+b.dataset.out]));
  page.querySelectorAll('[data-view]').forEach(b=>b.onclick=async()=>{
    const x=library[+b.dataset.view];deck.pause();transport();refreshPlay();const url=await request('view',{file:x.file});
    const tag=x.format==='mp4'?'video':'audio';
    popup(x.name,'<'+tag+' id="record" controls autoplay playsinline src="'+h(url)+'"></'+tag+'>'+chip("copyOut","download","Export a copy","primary full"));
    if(mobile)watchLibraryPlayer($('record'),x);
    else dialog.addEventListener('close',()=>{if($('record')){$('record').pause();$('record').removeAttribute('src');$('record').load()}},{once:true});
    $('copyOut').onclick=()=>saveCopy(x)
  });
}
async function saveCopy(x){if(await request("copy",{file:x.file,name:x.name})){if(dialog.open)dialog.close();toast("Copy exported")}}
if(native)request('session').then(v=>{
  if(!v||account)return;
  account=v;signed();
  startAccountServices();
});

