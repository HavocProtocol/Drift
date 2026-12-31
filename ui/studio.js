"use strict";
function motionOptions(){return {dancer,react:reactive,particles,spectrum,reduced,look,track:queue[index],mini}}
let account=null,hub=null,viewName="studio",mini=false,filter="All",query="",library=[],syncing=false;
const page=$("page");
const tags=["Chill","Fast","Retro","Retro","Bass","Space","Retro","Chill","Fast","Space","Retro","Fast","Bass","Space","Bass","Chill","Retro","Chill","Space","Retro","Chill","Bass","Fast","Space","Chill","Space","Chill","Retro"];
const descriptions=["A slower pulse with a spacious tail","Bright vocals and racing drums","Warm, detuned synths","Soft highs and a close stereo field","Heavy lows with clean highs","Wide, floating harmonies","Dulled highs and a tight cassette sound","A deep, unhurried groove","Top speed with a bright edge","Long, luminous reflections","A warm, late-night ride","High, candy-bright vocals","Submerged, thick low end","Crisp and open at the original pitch","Kick-forward club groove","Slow motion with lifted pitch","Narrow, distant and weathered","Half-time weight and deep echoes","Wide stereo repeats","Sparkling, punchy pop","Relaxed tempo with the original key","A lower register with extra weight","Light and buoyant with a wide tail","A suspended, otherworldly wash","Gentle saturation and a softer pulse","A bright room with warm edges","Muted highs and a narrow stereo field","Soft clipping and a rounded top end"];
let hearts=get("hearts",[]);
const artwork=i=>[1,2,3,4,5,6,4,0,2,1,0,3,6,1,5,6,4,0,2,3,4,5,0,6,2,6,5,1][i];
function setMini(on){
  if(on){navigate("studio");if(dialog.open&&!locked)dialog.close()}
  mini=on;document.body.classList.toggle('mini',on);setTimeout(resize,100)
}
$("mini").onclick=()=>post("mini");$("restore").onclick=()=>post("restore");
if(native&&!mobile)request("tray",{enabled:get("tray",false)});
function navigate(name){
  viewName=name;page.hidden=name==="studio";document.body.classList.toggle("browsing",!page.hidden);
  for(const n of ['studio','sounds','projects','shelf']){
    const tab=$(n+'Tab');
    tab.classList.toggle('here',n===name);
    if(n===name)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  }
  window.shell29?.refresh();
  window.guided?.positionOpen();
  if(name==='sounds')showSounds();
  if(name==='projects')projects26.list();
  if(name==='shelf')showShelf();
  if(name==='studio')setTimeout(resize,50);
  document.documentElement.scrollTop=0;page.scrollTop=0;
}
for(let name of ["studio","sounds","projects","shelf"])$(name+"Tab").onclick=()=>navigate(name);
const chip=(id,ico,label,cls='secondary')=>'<button class="'+cls+'" id="'+id+'">'+icon(ico,17)+h(label)+'</button>';
function toolbar(title,extra){
  const image=art[0];
  page.innerHTML='<div class="pageIn"><div class="pageHead"><div><h1>'+title+'</h1></div><div class="grow"></div>'+extra+'</div><div class="banner" style="background-image:linear-gradient(90deg,#211b34e0,#130c2120),url('+image+')"><div class="now"><span id="playstatus">IN THE STUDIO</span><h2>'+h($('title').textContent)+'</h2></div>'+chip("quick","play","","play")+chip("toStudio","audio-waveform","Studio","glass")+'</div><div id="tools"></div><div id="list"></div></div>';
  $('quick').onclick=()=>{$('play').click();refreshPlay()};$('toStudio').onclick=()=>navigate("studio");refreshPlay();
  const help={
    Presets:'Pick a sound to hear it on your track. Tap the heart to keep a favorite.',
    Projects:'Save an editable copy here. Use Export for a finished song or video.',
    Library:account?'Play your saved mixes or export a copy to your device.':'Export a file without signing in, or sign in to keep mixes in your library.'
  };
  page.querySelector('.banner').insertAdjacentHTML('afterend','<p class="pageGuide">'+h(help[title]||'')+'</p>');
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
    const fav=hearts.includes(i),sel=matchesPreset(p);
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
function signInNotice(id){
  const sync=signInServer!=='disabled';
  return '<div class="consent"><div class="consentLine"><input type="checkbox" id="'+id+'">'+
    '<label for="'+id+'">I agree to the</label> <button type="button" class="termsLink">Terms of Service</button></div>'+
    (sync?'<small>Drift Home verifies your Discord ID and username and automatically uploads your saved mixes, including existing ones.</small>':'')+'</div>';
}
function showTerms(back){
  popup('Terms of Service','<article class="termsCopy">'+
    '<p>Drift · Terms and privacy · 30 December 2026</p>'+
    '<h3>Using Drift</h3><p>Use the studio and export to your device as a guest. Signing in enables your account library. Only use Discord if you meet its age and eligibility requirements. Get a parent or guardian’s permission where required.</p>'+
    '<h3>Your recordings</h3><p>You keep your rights. Only save, remix or distribute material you have permission to use. This includes music, artwork and recordings. You allow the service to store and transfer your saved mixes to operate your library. This does not grant rights to other people’s work.</p>'+
    '<h3>What gets uploaded</h3><p>With Drift Home enabled, signing in sends your Discord access token over HTTPS to verify your account. The server records your Discord ID, username, avatar reference, plan and connection dates. It can request your Discord avatar. It stores your profile, library organization, new account presets, project settings and source filenames. A random installation ID, platform and last activity identify up to 20 recent devices for 90 days. It receives your existing and new library audio and videos, titles, size, duration, creation times, visual numbers and file checksums. The operator can access stored files and see usage. Imports, batch exports and shared preset files stay local until you choose to share them.</p>'+
    '<h3>Activity and preferences</h3><p>Drift can check service availability and public announcements while open without sending an account or device ID. Drift Home keeps up to 90 days of account activity by day, platform and app version, and aggregate failed request and storage totals. It does not collect listening history. Settings and favorites sync when enabled. Profile photos and banners stay private. Remote sign-out acts on the next connection. Optional verification protects sensitive actions. Keep your recovery key private.</p>'+
    '<h3>Community</h3><p>Your library stays private by default. Approved public names, bios, genres, presets and visual templates appear in Community. Anyone with an approved mix link can access and copy that mix. Moderators can review submissions, reports and copyright concerns. Use Report or contact the maintainer. Unpublishing cannot recall copies. Likes, favorites and follows are stored with your account. Sharing a project gives the invited editor access to change it and copy included files. Share only with permission. Drift Home stores timestamped comments and replies for the active project collaborators or the individual listener and mix creator. Ending access or unpublishing the link clears the associated messages from the live service. The service keeps up to 100 submission events per account, including removed titles and moderation notes, until pruned or the account is deleted. Optional Discord activity shows a general studio status.</p>'+
    '<h3>Optional badge</h3><p>Drift+ shows a badge on your profile. All tools are free. There are no charges or automatic renewals. Drift Home stores key verifiers, membership activity, expiry dates and optional order details. Deleting your account removes its association with the Premium history. Anonymized transaction records stay on the server to prevent reuse.</p>'+
    (signInServer.startsWith('https://')?'<p>Service address<br>'+h(signInServer)+'</p>':'')+
    '<h3>Automatic copies</h3><p>Drift checks on sign-in, opening your library and saving a mix. Background transfers depend on your device and network. Allow time for sync before closing. Copies can use mobile data and device storage. Your device can keep a transfer history and unfinished downloads. Choosing online-only for a mix removes the device copy after the server copy is verified. Synced projects and portable files include source sizes and content fingerprints even when media is omitted. Files may wait when offline or over a limit. Delete mix in Drift removes the server copy and matching files on connected 2.2 devices when they sync. Deleting files outside Drift can cause them to download again. Keep your own backups.</p>'+
    '<h3>Private devices</h3><p>Drift remembers your session using device-protected storage. Sign out on shared devices. Signing out clears the saved login and leaves local files on the device. Revoke Discord access in Discord’s Authorized Apps. Optional PC pairing transfers library files directly over a trusted network. Only scan your own PC code. Camera frames are read on the device and discarded.</p>'+
    '<h3>Storage and requests</h3><p>Delete your account in Profile &amp; devices to remove live server data. A salted identifier blocks automatic re-registration. Device files and exports remain. Encrypted daily backups on the server rotate after seven successful snapshots. A separate administrative history with shortened identifiers is retained up to 30 days. Signing out or revoking Discord does not erase existing copies. For access, correction, removal or copyright concerns, contact the Drift maintainer through the HavocProtocol/Drift project on GitHub to arrange a private request. Never post account details, keys or media publicly.</p>'+
    '<h3>Responsible use</h3><p>Do not upload unlawful or harmful material, interfere with the service or access another person’s account. Access may be limited for abuse, maintenance or storage constraints. Availability and recovery are not guaranteed. These terms do not limit rights provided by law or the software licenses listed in About Drift.</p></article>'+
    '<button class="secondary full" id="termsBack">Back</button>');
  $('termsBack').onclick=back;
}
function bindConsent(id,button,back){
  const box=$(id),update=()=>button.disabled=!box.checked||!discordApplicationId()||discordPending;
  const link=box.closest('.consent').querySelector('.termsLink');
  link.onclick=()=>{if(!discordPending)showTerms(back)};
  box.onchange=update;update();
}
const discordMark='<svg width="19" height="16" viewBox="0 0 24 20" fill="#b3baff"><path d="M5 2l4-1 1 2h4l1-2 4 1c3 4 4 9 4 14l-6 3-2-3 2-1a17 17 0 0 1-10 0l2 1-2 3-6-3C1 11 2 6 5 2Z"/><circle cx="8.5" cy="10" r="2" fill="#222131"/><circle cx="15.5" cy="10" r="2" fill="#222131"/></svg>';
function login(startDiscord=false){
  if(account)return profile();
  const client=discordApplicationId();
  popup('Sign in',
    signInNotice('agreeLogin')+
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
  const waiting=mobile?'Approve in your browser, then tap Return to Drift. If needed, switch back using Recent apps.':'Finish signing in with Discord in your browser.';
  bindConsent('agreeLogin',button,()=>login());
  if(discordPending){
    // The user accepted before starting this same, still pending request.
    $('agreeLogin').checked=$('agreeLogin').disabled=true;
    $('authError').textContent=waiting;
  }
  const continueWithDiscord=async()=>{
    if(!client||discordPending||!$('agreeLogin').checked)return;
    discordPending=button.disabled=$('agreeLogin').disabled=true;
    if(cancel){cancel.disabled=false;cancel.hidden=false}
    $('authError').textContent=waiting;
    try{
      account=await request('discord',{client});
      installId=randomId();put('installId',installId);
    }catch(e){
      if(dialog.open && $('discord')){
        $('authError').textContent=e.message;
        $('discord').disabled=$('agreeLogin').disabled=false;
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
  if(startDiscord){$('agreeLogin').checked=true;continueWithDiscord()}
}
function signed(){$("user").classList.toggle("on",!!account);$('user').title=account?account.name:"Sign in"}
function profile(){
  popup('Your account',(connected()?'<div id="profileExtras"></div>':'<div class="row">'+icon('circle-user-round',23)+'<strong>'+h(account.name)+'</strong></div>')+
    '<p id="homeStatus" role="status"></p><p class="hint">Signing out leaves saved mixes on this device.</p>'+
    chip("pair","monitor-smartphone",mobile?"Pair with Windows":"Pair a phone","secondary full")+
    chip("signOut","log-out","Sign out","secondary full"));
  showConnection();
  if(connected())profileTools();
  $('pair').onclick=pair;
  $('signOut').onclick=async()=>{
    const user=account;user.leaving=true;clearTimeout(homeRetry);
    try{
      await request('logout');
      account=hub=null;library=[];signed();dialog.close();
      if(viewName==='projects')projects26.list();
      if(viewName==='shelf')showShelf();toast("Signed out");
    }catch(e){user.leaving=false;$('homeStatus').textContent=e.message;queueHome(3000)}
  };
}
// The per-account library is the durable queue. Each pass reconciles immutable file IDs.
// Collapse saves during a transfer into one immediate follow-up pass.
let homeRetry;
function startAccountServices(){
  initWorkspace(account);
  if(viewName==='projects')projects26.list();
  if(account.home)queueHome();
  else backgroundSync();
}
function showConnection(){
  if(!account)return;
  const label=account.status||(account.home?'Connecting to Drift Home…':'Saved on this device');
  const meter=$('transferMeter');
  if(meter){meter.hidden=account.progress==null;meter.value=account.progress||0}
  if($('homeStatus'))$('homeStatus').textContent=label;
  if($('syncStatus'))$('syncStatus').textContent=label;
  if($('lastSync28'))$('lastSync28').textContent='Last successful sync · '+syncStamp(account);
  if($('syncStatus'))$('syncStatus').title='Last successful sync · '+syncStamp(account);
}
window.driftProjectStatus=showConnection;
function queueHome(delay=0){
  const user=account;
  if(!user?.home||user.leaving||user.expired)return;
  clearTimeout(homeRetry);
  if(user.busy||syncing){if(!delay)user.queued=true;return}
  if(delay){homeRetry=setTimeout(()=>{if(user===account&&!document.hidden)queueHome()},delay);return}
  syncHome(user);
}
async function syncHome(user){
  user.busy=true;user.queued=false;
  if(!user.ready||user.dirty){user.status='Syncing your library…';showConnection()}
  let delay=viewName==='shelf'||viewName==='projects'?12000:45000;
  try{
    const before=user.transfers;
    const switched=user.switched;user.switched=false;
    const state=await transferControl(user,switched?'reconnect':!user.ready||user.dirty?'prepare':'read');
    if(user!==account||user.leaving)return;
    if(state?.paused){
      user.status='Waiting for Wi-Fi · Saved on this device';
      delay=12000;
      if(!before&&viewName==='shelf')await showShelf(true);
      return;
    }
    // Restore access even if downloading a large library takes minutes or storage is full.
    if(user.docs&&(!user.ready||!memberState(user))){
      try{await changeServer(user,{op:'membership'})}catch{ /* Older servers return the badge in read. */ }
      if(account!==user||user.leaving)return;
    }
    const message=await request('homeSync');
    if(user!==account)return;
    window.driftConnectionHealth?.(true);
    const transfers=await transferControl(user);
    if(user!==account||user.leaving)return;
    if(transfers?.paused){user.status='Waiting for Wi-Fi · Saved on this device';delay=12000;return}
    const pending=transfers?.rows.filter(r=>r.state!=='complete')||[];
    const next=Math.min(...pending.filter(r=>r.retry>Date.now()).map(r=>r.retry));
    if(Number.isFinite(next))delay=Math.max(1000,Math.min(delay,next-Date.now()));
    const changedFiles=transfers&&(!before||JSON.stringify(before.online)!==JSON.stringify(transfers.online)||
      pending.length!==before.rows.filter(r=>r.state!=='complete').length);
    const metaChanged=await refreshWorkspace(user);
    const projectsOk=!user.studioVersion||user===account&&await projects26.sync(user);
    if(user!==account||user.leaving)return;
    if(!projectsOk){
      user.projectFailures=(user.projectFailures||0)+1;
      delay=Math.min(delay,3000*2**Math.min(4,user.projectFailures-1));
    }else user.projectFailures=0;
    if(user===account&&user.hubVersion){
      try{await community26.reconcile(user);user.prefIssue=''}
      catch(e){user.prefIssue=/Unlock/.test(e.message)?e.message:'Settings sync paused. Will retry.'}
    }
    if(user!==account)return;
    user.ready=true;user.failures=0;user.dirty=false;
    const complete=projectsOk&&!user.queued&&!user.switched&&!user.pending?.length&&!pending.length&&
      !user.conflict&&!user.awaitingEditor&&!user.projectError&&!user.prefIssue;
    if(complete&&user.space){user.lastSync=Date.now();saveSyncState(user)}
    user.status=user.conflict?'Review unsynced edits in Account':
      pending.length?pending.length+' pending · See Transfers':
      user.awaitingEditor?'Advanced edits saved locally until Drift Home updates':user.projectError||user.prefIssue||
      (complete?'Library up to date':'Changes waiting to sync');
    if(viewName==='shelf'&&(user.refreshAvailability||changedFiles||metaChanged||!/\b0 received\b/.test(String(message))))await showShelf(true);
    user.refreshAvailability=false;
  }catch(e){
    if(user!==account)return;
    const problem=String(e.message||'');
    if(/waiting for wi-fi/i.test(problem)){
      user.status='Waiting for Wi-Fi · Saved on this device';
      if(user.transfers)user.transfers.paused=true;
      delay=12000;return;
    }
    if(/offline|network|unavailable|cannot reach|connection|timed out/i.test(problem))window.driftConnectionHealth?.(false);
    if(/account removed/i.test(problem)){
      if(user.space){put(spaceKey(user),null);put(syncKey(user),null)}
      account=hub=null;library=[];signed();dialog.close();navigate('studio');toast('Drift Home account removed');return;
    }
    user.expired=/session expired|sign in again/i.test(problem);
    if(user.expired||/suspended/i.test(problem)){membershipCache.delete(user);refreshMembership()}
    user.status=user.expired?'Session expired. Sign out and sign in again.':
      /limit|storage|conflict|different mixes|suspended|maintenance|needs an update|updated server/i.test(problem)?problem:
      'Saved on this device · Retrying connection…';
    user.failures=(user.failures||0)+1;
    delay=[3000,8000,20000,45000][Math.min(user.failures-1,3)];
  }finally{
    user.progress=null;user.busy=false;
    if(user===account&&!user.leaving){
      showConnection();
      if(user.queued)queueHome();
      else {
        queueHome(delay);
        if(user.localPending||(!user.ready&&user.failures===1))backgroundSync();
      }
    }
  }
}
function librarySaved(){
  if(!account)return;
  account.dirty=true;account.localPending=true;
  if(account.home)queueHome();else backgroundSync();
}
function checkLibrary(){
  if(document.hidden||!account)return;
  if(account.home)queueHome();else backgroundSync();
}
window.addEventListener('online',()=>{if(account)account.switched=true;checkLibrary()});
document.addEventListener('visibilitychange',checkLibrary);
$('user').onclick=()=>{afterLogin=null;login()};
let stopScan;
async function scanPairing(){
  const scan=$('scan'),video=$('scanFeed'),message=$('authError'),form=$('linkForm');
  if(stopScan){stopScan();return}
  let stream,frame,closed=false;
  const close=()=>{
    closed=true;clearTimeout(frame);stream?.getTracks().forEach(t=>t.stop());
    video.srcObject=null;video.hidden=true;form.hidden=false;
    scan.innerHTML=icon('scan-line',17)+'Scan pairing QR';
    dialog.removeEventListener('close',close);
    document.removeEventListener('visibilitychange',hide);
    if(stopScan===close)stopScan=null;
  };
  const hide=()=>{if(document.hidden)close()};
  stopScan=close;dialog.addEventListener('close',close);
  document.addEventListener('visibilitychange',hide);
  message.textContent='Point the camera at the code on your PC.';
  scan.textContent='Cancel scan';form.hidden=true;
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:960},height:{ideal:720}}});
    if(closed||!dialog.open||!video.isConnected){close();return}
    video.srcObject=stream;video.hidden=false;await video.play();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
    function read(){
      if(closed||!dialog.open||!video.isConnected){close();return}
      try{
        if(video.readyState>=2&&video.videoWidth){
          const side=Math.min(video.videoWidth,video.videoHeight);
          const size=Math.min(540,side);
          if(canvas.width!==size)canvas.width=canvas.height=size;
          ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,size,size);
          const text=jsQR(ctx.getImageData(0,0,size,size).data,size,size,{inversionAttempts:'dontInvert'})?.data||'';
          const hit=text.match(/^DRIFT2 ((?:[0-9]{1,3}\.){3}[0-9]{1,3}) ([a-f0-9]{40})$/);
          if(hit){
            close();$('host').value=hit[1];$('pin').value=hit[2];
            form.requestSubmit();return;
          }
          if(text)message.textContent='Use the pairing QR shown in Drift on Windows.';
        }
        frame=setTimeout(read,180);
      }catch{close();message.textContent='Could not scan. Enter the details below.'}
    }
    read();
  }catch{
    if(!closed)message.textContent='Allow camera access or enter the details below.';
    close();
  }
}
async function pair(){
  if(!account)return login();
  if(!mobile){
    popup('Pair a phone','<p>Pair only on a trusted private network. While enabled, the PC accepts encrypted transfers from your paired phone. Keep Drift open and signed in on both devices.</p><div id="hubInfo"></div>'+chip("startSync",'monitor-smartphone',hub?'New pairing code':'Show pairing QR','primary full')+(hub?chip('stopSync','x','Stop pairing','secondary full'):''));
    function info(){if(!hub)return;if(!hub.pin){$('hubInfo').innerHTML='<h3>Phone paired</h3><p>Sync is active at '+h(hub.host)+'. Pairing another phone will replace the current one.</p>';return}const qr=qrcode(0,'M');qr.addData('DRIFT2 '+hub.host+' '+hub.pin.replaceAll('-',''));qr.make();$('hubInfo').innerHTML='<div class="qrBox">'+qr.createImgTag(6,24)+'</div><h3>PC address</h3><code class="addr">'+h(hub.host)+'</code><h3>Private pairing code</h3><code class="addr">'+h(hub.pin)+'</code><p>On your phone, open Account → Pair with Windows and scan the code. Use the same account identity. Only share the code with your own phone.</p>'}
    info();$("startSync").onclick=async()=>{$("startSync").disabled=true;hub=await request("hub",{enabled:true});pair()};
    if($('stopSync'))$('stopSync').onclick=async()=>{await request("hub",{enabled:false});hub=null;dialog.close();toast('Sync disabled')};
    return;
  }
  popup('Pair with Windows','<p>On your PC, open Account → Pair a phone. Scan only your own code on a trusted network.</p>'+chip('scan','scan-line','Scan pairing QR','secondary full')+'<video id="scanFeed" autoplay muted playsinline hidden></video><p id="authError" role="status"></p><form id="linkForm"><label>PC address<input type="text" id="host" autocomplete="off" required placeholder="192.168.1.20" value="'+h(get('host',''))+'"></label><label>Pairing code<input type="text" id="pin" autocomplete="off" placeholder="'+(get('paired',false)?'Leave blank to reconnect':'Enter the code shown on PC')+'"></label><button class="primary full" id="doSync">Connect to PC</button></form><p style="margin-top:14px">Pairing is optional. It copies missing mixes directly between your devices.</p>'+ (get('paired',false)?'<button id="forget" class="subbtn full">Forget this PC</button>':''));
  $('scan').onclick=scanPairing;
  if($('forget'))$('forget').onclick=async()=>{await request('forget');put('paired',false);dialog.close()};
  $('linkForm').onsubmit=async e=>{e.preventDefault();if(syncing)return;
    const user=account;syncing=true;stopScan?.();$('scan').disabled=true;
    if(user.busy){
      $('authError').textContent='Finishing current transfer…';
      while(user.busy&&user===account&&dialog.open)await new Promise(resolve=>setTimeout(resolve,150));
      if(user!==account||!dialog.open||!$('doSync')){syncing=false;queueHome();return}
    }
    const host=$('host').value.trim();$('doSync').disabled=true;$("authError").textContent='Syncing…';
    try{const msg=await request("sync",{host,pin:$('pin').value.replace(/[\s-]/g,'').toLowerCase()});put('host',host);put('paired',true);dialog.close();toast(msg);if(viewName==='shelf')showShelf(true)}
    catch(err){if($('authError'))$('authError').textContent=err.message;if($('doSync'))$('doSync').disabled=false}
    finally{syncing=false;if($('scan'))$('scan').disabled=false;queueHome()}
  }
}
async function backgroundSync(){
  if(!mobile||!account||account.busy||account.leaving||window.driftWifiPaused?.()||!get('paired',false)||syncing||locked||document.hidden||dialog.open)return;
  const user=account;user.localPending=false;
  syncing=true;
  try{const result=await request('sync',{host:get('host',''),pin:''});if(user===account&&!/\b0 received\b/.test(String(result))){user.queued=true;if(viewName==='shelf')showShelf(true)}}
  catch(e){if(!user.home&&$('syncStatus'))$('syncStatus').textContent='PC offline or unpaired'}
  finally{syncing=false;if(account===user&&user.queued)queueHome()}
}
if(mobile)setInterval(backgroundSync,20000);
$('store').onclick=()=>{if(!account){afterLogin=()=>exportDialog(true);login()}else exportDialog(true)};
async function showShelf(quiet=false){
  if(!quiet)toolbar("Library",account?chip("newMix","plus","Save mix","primary"):chip("join","circle-user-round","Sign in","primary"));
  if(!account){
    $('join').onclick=()=>{afterLogin=null;login()};
    $('list').innerHTML='<div class="welcome">'+icon("library-big",38)+'<h2>Keep your favorite mixes</h2><p>Sign in to save mixes or export files as a guest.</p>'+signInNotice("agreeShelf")+chip("libraryLogin","circle-user-round",discordApplicationId()?"Continue with Discord":"Sign in","primary")+'</div>';
    bindConsent('agreeShelf',$('libraryLogin'),()=>dialog.close());
    $('list').querySelector('.welcome p').insertAdjacentHTML('afterend',chip('guestFile','download','Export as guest'));
    $('guestFile').onclick=()=>$('export').click();
    $('libraryLogin').onclick=()=>{if($('agreeShelf').checked){afterLogin=null;login(true)}};return;
  }
  if($('newMix'))$('newMix').onclick=()=>{if(deck.buf&&!loading)exportDialog(true)};
  if(!quiet&&!account.busy)queueHome();
  const owner=account;
  if(owner.space&&owner.home&&!owner.transfers)await transferControl(owner).catch(()=>{});
  if(viewName!=='shelf'||owner!==account)return;
  const items=await request("list");if(viewName!=='shelf'||owner!==account)return;library=items;
  if(owner.docs)return libraryTools(items);
  $('tools').innerHTML='<div class="row"><strong>'+library.length+' saved '+(library.length===1?'mix':'mixes')+'</strong></div><p id="syncStatus">'+h(account.name)+'</p>';showConnection();
  drawMixes();
}
function drawMixes(){
  $('list').innerHTML=library.map((x,i)=>'<div class="soundRow"><button class="pick" data-view="'+i+'"><span class="cover" style="background-image:url('+(art[x.visual]||art[0])+')">'+icon(x.format==='mp4'?'film':'play',18)+'</span><span class="details"><strong>'+h(x.name)+'</strong><small>'+h(x.format.toUpperCase())+' · '+time(x.seconds)+' · '+new Date(x.created).toLocaleDateString()+(x.folder?' · '+h(x.folder):'')+(x.restoring?' · Saving offline…':x.remoteOnly?' · Online only':account.transfers?' · Available offline':'')+'</small></span></button>'+(connected()?'<button class="subbtn editMix" data-edit="'+i+'">Edit</button>':'')+'<button class="iconbtn download" data-out="'+i+'" title="Export a copy">'+icon('download')+'</button></div>').join('')||'<div class="welcome">'+icon('disc-3',38)+'<h2>Your library is ready</h2><p>Choose Save mix to keep the current track here.</p></div>';
  page.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editMix(library[+b.dataset.edit]));
  page.querySelectorAll('[data-out]').forEach(b=>{
    const x=library[+b.dataset.out];
    if(x.remoteOnly){b.title=x.restoring?'Cancel offline copy':'Keep offline on this device';b.onclick=()=>changeAvailability(x)}
    else b.onclick=()=>saveCopy(x);
  });
  page.querySelectorAll('[data-view]').forEach(b=>b.onclick=async()=>{
    if(library[+b.dataset.view].remoteOnly)return editMix(library[+b.dataset.view]);
    const x=library[+b.dataset.view];deck.pause();transport();refreshPlay();const url=await request('view',{file:x.file});
    const tag=x.format==='mp4'?'video':'audio';
    popup(x.name,'<'+tag+' id="record" controls autoplay playsinline src="'+h(url)+'"></'+tag+'>'+chip("copyOut","download","Export a copy","primary full"));
    if(mobile)watchLibraryPlayer($('record'),x);
    else dialog.addEventListener('close',()=>{if($('record')){$('record').pause();$('record').removeAttribute('src');$('record').load()}},{once:true});
    $('copyOut').onclick=()=>saveCopy(x)
  });
}
async function saveCopy(x){if(await request("copy",{file:x.file,name:x.name})){if(dialog.open)dialog.close();toast("Copy exported")}}
// connection27.js handles maintenance notices, reachability and retries.
if(native&&!mobile&&get('presence',false))request('presence',{enabled:true,client:discordApplicationId()}).catch(()=>{});
if(native)request('session').then(v=>{
  if(!v||account)return;
  account=v;signed();
  startAccountServices();if(viewName==="shelf")showShelf();
});

