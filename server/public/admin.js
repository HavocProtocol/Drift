'use strict';
const $=id=>document.getElementById(id);
let session='',accounts=[],filter='all',generation=0,expiry;
const fmt=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
function bytes(n){
  if(!n)return '0 B';
  const i=Math.min(4,Math.floor(Math.log(n)/Math.log(1024)));
  return (n/1024**i).toLocaleString(undefined,{maximumFractionDigits:1})+' '+['B','KB','MB','GB','TB'][i];
}
let watch,revision;
async function api(route,method='GET',key=session,signal,confirmKey){
  const r=await fetch('/admin/'+route,{method,signal,redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+key,...(confirmKey?{'X-Drift-Confirm':confirmKey}:{})}});
  if(!r.ok){
    if(r.status===401&&session&&session===key){reset();throw Error('Your session expired. Sign in again.')}
    if(r.status===403)throw Error('Check your admin key.');
    if(r.status===409)throw Error('A transfer or backup is in progress. Try again shortly.');
    throw Error(r.status===401?'Check the admin key.':r.status===429?'Too many attempts. Wait a minute.':'Server unavailable. Please retry.');
  }
  return r.json();
}
function reset(){
  watch?.abort();watch=null;revision=undefined;$('capacity').textContent='';$('backup').textContent='';
  for(const id of ['people','premium','mixes','size'])$(id).textContent='';
  clearTimeout(expiry);generation++;session='';accounts=[];filter='all';
  $('search').value='';$('key').value='';$('rows').replaceChildren();
  $('manage').close();clearManage();$('confirm').close();$('change').textContent='';$('message').textContent='';
  $('board').hidden=$('logout').hidden=true;$('login').hidden=false;
  $('loginError').textContent='';
  for(const button of $('filters').children)button.setAttribute('aria-pressed',button.dataset.plan===filter);
}
function error(e){$(session?'message':'loginError').textContent=e.message}
function make(tag,text,cls){const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el}
function show(){
  const term=$('search').value.trim().toLowerCase().replace(/^@/,'');
  const matches=accounts.filter(a=>(filter==='all'||filter===a.plan)&&(a.name.toLowerCase().includes(term)||a.id.includes(term)));
  $('rows').replaceChildren();
  if(!matches.length){
    const empty=make('div','','empty');
    empty.append(make('h2',accounts.length?'No matching accounts':'No linked accounts yet'),
      make('p',accounts.length?'Try a different name or plan.':'Accounts appear here when someone signs in with Discord in a connected version of Drift.'));
    $('rows').append(empty);
  }
  for(const a of matches){
    const row=make('div','','row');
    const who=make('div','','who'),name=make('div','');
    name.append(make('b','@'+a.name),make('span',a.id));who.append(make('i',a.name.slice(0,1).toUpperCase()),name);
    const button=make('button','Change plan');button.setAttribute('aria-label','Change plan for '+a.name);
    button.onclick=()=>change(a);
    const manage=make('button','Manage'),actions=make('div','','actions');
    manage.setAttribute('aria-label','Manage '+a.name);
    manage.onclick=()=>manageAccount(a);actions.append(manage,button);
    const last=make('span',fmt.format(a.seen),'date');last.title='Joined '+fmt.format(a.joined);
    row.append(who,make('span',a.plan,'tag '+a.plan),make('span',a.mixes+' '+(a.mixes===1?'mix':'mixes')),make('span',bytes(a.bytes)),last,actions);
    $('rows').append(row);
  }
}
let managementId=0;
function clearManage(){
  managementId++;$('confirmKey').value='';$('details').replaceChildren();$('manageTitle').textContent='Manage account';
  $('confirmAction').hidden=true;$('confirmAction').onsubmit=null;$('warning').textContent='';$('manageError').textContent='';
}
$('doneManage').onclick=()=>$('manage').close();
$('manage').onclose=()=>{clearManage();refreshVisible()};
$('cancelAction').onclick=()=>{$('confirmAction').hidden=true;$('confirmKey').value='';$('details').hidden=false};
async function manageAccount(a){
  clearManage();
  const number=managementId,details=$('details'),base='manage/'+a.id+'/';
  $('manageTitle').textContent='@'+a.name;details.hidden=false;
  if(!$('manage').open)$('manage').showModal();
  const issue=err=>{if(number===managementId)$('manageError').textContent=err.message};
  function action(label,route,warning){
    const btn=make('button',label);
    btn.onclick=()=>{
      const path=typeof route==='function'?route():route;
      if(!path)return;
      $('manageError').textContent='';details.hidden=true;$('confirmAction').hidden=false;
      $('warning').textContent=typeof warning==='function'?warning():warning;
      $('approveAction').textContent=label;$('confirmKey').focus();
      $('confirmAction').onsubmit=async e=>{
        e.preventDefault();$('approveAction').disabled=true;
        try{
          const wait=api(base+path,'POST',session,undefined,$('confirmKey').value);
          $('confirmKey').value='';await wait;
          if(number!==managementId)return;
          if(path==='erase')$('manage').close();else await manageAccount(a);
          await refresh();
        }catch(err){issue(err)}finally{$('approveAction').disabled=false}
      };
    };
    return btn;
  }
  try{
    const data=await api(base+'details');if(number!==managementId)return;
    details.append(make('p',(data.suspended?'Suspended':'Active')+' · Joined '+fmt.format(a.joined)),
      action(data.suspended?'Reinstate':'Suspend',data.suspended?'resume':'suspend',
      data.suspended?'Allow new sessions for this account?':'End server sessions and block sign-in? Local files will remain on devices.'),
      make('h3','Storage limit in MiB'));
    const quota=make('input','');quota.type='number';quota.value=Math.ceil(data.quota/1048576);
    quota.min=1;quota.max=999999;quota.required=true;quota.setAttribute('aria-label','Storage limit in MiB');
    details.append(quota,action('Apply limit',()=>quota.reportValidity()?'limit/'+Number(quota.value):'',
      ()=>'Limit uploads to '+quota.value+' MiB for this account? Existing media will be kept.'),make('h3','Device activity'));
    if(!data.devices.length)details.append(make('p','No recent devices running 2.2 or later.'));
    for(const d of data.devices)details.append(make('p',d.platform+' · '+d.label+' · '+fmt.format(d.seen)));
    details.append(make('h3','Recordings · '+data.mixes.length));
    for(const rec of data.mixes){
      const row=make('div','','recordLine');row.append(make('span',rec.name+' · '+bytes(rec.size)),
        action('Delete mix','remove/'+rec.file,'Permanently remove “'+rec.name+'” from this server and synced 2.2 libraries?'));
      details.append(row);
    }
    details.append(make('h3','Recent activity'));
    for(const line of data.history)details.append(make('p',fmt.format(line.at)+' · '+line.action));
    details.append(action('Delete account','erase','Permanently delete @'+a.name+' and all server media, profile and synced projects? This blocks automatic re-registration.'));
  }catch(err){issue(err)}
}
function watchUploads(){
  if(watch||!session||!Number.isSafeInteger(revision)||document.hidden||$('confirm').open)return;
  const current=watch=new AbortController();
  const key=session;
  (async()=>{
    while(session===key&&!current.signal.aborted&&!document.hidden&&!$('confirm').open){
      const result=await api('storage/'+revision,'GET',key,current.signal);
      if(current.signal.aborted||session!==key||$('confirm').open||document.hidden)return;
      if(result.changed)await refresh(true);
    }
  })().catch(()=>{/* The regular refresh below restarts a dropped watch. */})
    .finally(()=>{if(watch===current)watch=null});
}
async function refresh(automatic=false){
  const stamp=++generation;
  const data=await api('accounts');
  if(stamp!==generation)return;
  if(automatic&&$('confirm').open)return;
  revision=data.revision;
  if(Number.isFinite(data.free)){
    const available=Math.max(0,data.free-data.reserve);
    $('capacity').textContent=bytes(data.free)+' free on server · '+bytes(available)+' available for uploads · '+bytes(data.quota)+' per account';
    $('capacity').classList.toggle('low',available<data.reserve);
  }
  const b=data.backup;
  if(b){
    const last=b.latest?' · Last verified '+new Date(b.latest).toLocaleString():'';
    $('backup').textContent=(b.failed?'Backup needs attention':b.active?'Verifying backup':b.count?b.count+' of 7 daily backups on this server':'First server backup pending')+last;
    $('backup').classList.toggle('low',!!b.failed);
  }
  watchUploads();
  if(automatic&&JSON.stringify(accounts)===JSON.stringify(data.accounts))return;
  accounts=data.accounts;
  $('people').textContent=accounts.length;
  $('premium').textContent=accounts.filter(a=>a.plan==='premium').length;
  $('mixes').textContent=accounts.reduce((n,a)=>n+a.mixes,0);
  $('size').textContent=bytes(accounts.reduce((n,a)=>n+a.bytes,0));
  $('message').textContent='Updated '+new Date().toLocaleTimeString();
  show();
}
function change(account){
  const plan=account.plan==='free'?'premium':'free',dialog=$('confirm');
  $('change').textContent='Move @'+account.name+' to '+plan+'? This only changes the plan label on your server.';
  dialog.returnValue='';
  dialog.onclose=async()=>{
    if(dialog.returnValue!=='ok'||!session){refreshVisible();return}
    try{await api('accounts/'+account.id+'/'+plan,'POST');await refresh()}catch(e){error(e)}
  };
  dialog.showModal();
}
$('access').onsubmit=async e=>{
  e.preventDefault();const btn=e.currentTarget.querySelector('button');btn.disabled=true;
  $('loginError').textContent='';const pending=api('session','POST',$('key').value);$('key').value='';
  try{
    const data=await pending;session=data.session;
    expiry=setTimeout(()=>{reset();$('loginError').textContent='Session ended. Sign in again.'},20*60*1000);
    await refresh();
    if(session){$('login').hidden=true;$('board').hidden=$('logout').hidden=false}
  }catch(e){reset();error(e)}finally{btn.disabled=false}
};
$('logout').onclick=()=>{api('session','DELETE').catch(()=>{});reset()};
$('refresh').onclick=()=>refresh().catch(error);
function refreshVisible(){
  if(session&&!document.hidden&&!$('board').hidden&&!$('confirm').open)refresh(true).catch(error);
}
setInterval(refreshVisible,30000);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){watch?.abort();watch=null}else refreshVisible();
});
$('search').oninput=show;
for(const button of $('filters').children)button.onclick=()=>{
  filter=button.dataset.plan;
  for(const b of $('filters').children)b.setAttribute('aria-pressed',b===button);
  show();
};
window.addEventListener('pagehide',reset);
