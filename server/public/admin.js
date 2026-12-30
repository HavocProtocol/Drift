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
    if(r.status===409&&route.startsWith('codes/'))throw Error('Revoke an unused code before generating another.');
    if(r.status===409)throw Error('A transfer or backup is in progress. Try again shortly.');
    throw Error(r.status===401?'Check the admin key.':r.status===429?'Too many attempts. Wait a minute.':'Server unavailable. Please retry.');
  }
  return r.json();
}
function reset(){
  resetAlerts();resetOperations();
  clearPremium();
  watch?.abort();watch=null;revision=undefined;$('capacity').textContent='';$('backup').textContent='';
  $('routePanel').hidden=true;$('routes27').replaceChildren();
  for(const id of ['people','premium','mixes','size'])$(id).textContent='';
  clearTimeout(expiry);generation++;session='';accounts=[];filter='all';
  $('search').value='';$('key').value='';$('rows').replaceChildren();
  $('manage').close();clearManage();$('confirm').close();clearPlan();$('change').textContent='';$('message').textContent='';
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
    button.onclick=()=>openPremium(a);
    const manage=make('button','Manage'),actions=make('div','','actions');
    manage.setAttribute('aria-label','Manage '+a.name);
    manage.onclick=()=>manageAccount(a);actions.append(manage,button);
    const last=make('span',fmt.format(a.seen),'date');last.title='Joined '+fmt.format(a.joined);
    const badge=make('span',a.plan==='premium'?'Drift+':'Free','tag '+a.plan);
    if(a.expires)badge.title='Ends '+fmt.format(a.expires);
    row.append(who,badge,make('span',a.mixes+' '+(a.mixes===1?'mix':'mixes')),make('span',bytes(a.bytes)),last,actions);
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
      make('h3','Storage history · UTC'));
    if(data.growth?.length){
      const delta=data.growth.at(-1).bytes-data.growth[0].bytes;
      details.append(series('Mixes and projects',data.growth.map(r=>({date:r.date,n:r.bytes})),bytes),
        make('p',(delta<0?'Decrease of ':delta>0?'Increase of ':'Change of ')+bytes(Math.abs(delta))+' across '+data.growth.length+' daily samples.'));
    }else details.append(make('p','Waiting for the first storage sample.'));
    details.append(make('h3','Storage limit in MiB'));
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
const routeLabels={site:'Website',sync:'Account & sync',dashboard:'Private dashboard'};
let notifyRoutes=false,routeStates={},offline=false;
function resetAlerts(){
  notifyRoutes=false;routeStates={};offline=false;
  $('notify28').setAttribute('aria-pressed','false');$('notify28').textContent='Enable outage alerts';
  for(const k of ['outages28','connection28','warning27','uptime27'])$(k).replaceChildren();
  $('alertInfo28').textContent='Optional desktop notifications while signed in here.';
}
function notify(text){
  if(!notifyRoutes||!session)return;
  try{new Notification('Drift Home',{body:text})}
  catch{
    notifyRoutes=false;$('notify28').setAttribute('aria-pressed','false');$('notify28').textContent='Enable outage alerts';
    $('alertInfo28').textContent='Desktop alerts unavailable in this browser. Check this dashboard for changes.';
  }
}
$('notify28').onclick=async()=>{
  if(!session)return;
  const key=session;
  let enabled=false;
  if(!notifyRoutes&&'Notification' in window){
    try{enabled=(await Notification.requestPermission())==='granted'}catch{}
  }
  if(key!==session)return;
  $('alertInfo28').textContent=notifyRoutes?'Alerts off.':enabled?'On for this tab until sign-out. Background tabs may be delayed.':'Desktop alerts unavailable. Allow notifications in your browser or check this dashboard.';
  notifyRoutes=enabled;
  $('notify28').setAttribute('aria-pressed',String(enabled));
  $('notify28').textContent=enabled?'Disable outage alerts':'Enable outage alerts';
};
function connectionFailure(failed){
  if(!session||offline===failed)return;
  offline=failed;
  const label=failed?'Dashboard connection lost. Showing the last available data.':'Dashboard connection restored.';
  $('connection28').textContent=label;notify(label);
}
function showOutages(s){
  for(const [name,r] of Object.entries(s.routes)){
    const last=routeStates[name];
    if(last&&last!==r.state){
      if(r.state==='unreachable')notify(routeLabels[name]+' is unreachable.');
      if(last==='unreachable'&&r.state==='ok')notify(routeLabels[name]+' is reachable again.');
    }
    routeStates[name]=r.state;
  }
  const log=$('outages28');
  log.replaceChildren(...(s.events||[]).map(e=>make('p',fmt.format(e.at)+' · '+routeLabels[e.name]+
    (e.state==='ok'?' recovered after '+Math.round(e.duration/1000)+' s':' became unreachable'))));
  if(!log.childElementCount)log.append(make('p','No outages recorded since startup.'));
}
const utcDate=ms=>new Date(ms).toISOString().slice(0,10);
function series(title,values,format=String){
  const box=make('article','','series28'),plot=make('figure',''),table=make('details','');
  const peak=Math.max(1,...values.map(v=>v.n));
  plot.setAttribute('aria-label',title+' in UTC');
  table.append(make('summary','View values'));
  const rows=make('div','','events28');
  for(const v of values){
    const bar=make('i','');bar.style.height=Math.max(2,v.n/peak*100)+'%';
    bar.title=utcDate(v.date)+' · '+format(v.n);plot.append(bar);rows.prepend(make('div',bar.title));
  }
  table.append(rows);
  const caption=values.length?(values.length===1?utcDate(values[0].date):utcDate(values[0].date)+' – '+utcDate(values.at(-1).date))+' · Latest '+format(values.at(-1).n):'Waiting for data';
  box.append(make('strong',title),plot,make('small',caption));
  if(values.length)box.append(table);
  return box;
}
function aggregate(rows,period,storage){
  const buckets=new Map();
  for(const r of rows){
    const d=new Date(r.date);
    if(period==='weekly')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    if(period==='months')d.setUTCDate(1);
    const date=d.getTime();
    buckets.set(date,storage?r.bytes:(buckets.get(date)||0)+r.n);
  }
  return Array.from(buckets,([date,n])=>({date,n}));
}
function trends(o){
  const period=$('period28').value;
  const title={daily:'Daily',weekly:'Weekly',months:'Monthly'}[period];
  $('charts').replaceChildren(series(title+' active users',o[period]||[]),series('New accounts',aggregate(o.signups,period,false)),
    series('Stored mixes & projects',aggregate(o.growth,period,true),bytes));
}
function renderReports(o){
  const box=$('reports28');box.replaceChildren();
  for(const r of o.reports||[]){
    const row=make('article','');
    row.append(make('strong',r.subject+' · '+r.reason),make('p',fmt.format(r.at)));
    if(r.detail)row.append(make('p','Reporter’s note · '+r.detail));
    if(r.post)row.append(make('p','Review “'+r.name+'” below · '+r.post.slice(0,8)));
    else{
      row.append(make('p','Reported text · '+r.excerpt));
      const dismiss=make('button','Dismiss'),remove=make('button','Delete '+r.subject);
      dismiss.onclick=()=>operate({op:'dismissNote',id:r.id});remove.onclick=()=>operate({op:'deleteNote',id:r.id});
      row.append(dismiss,remove);
    }
    box.append(row);
  }
  if(!box.childElementCount)box.append(make('p','No pending in-app reports.'));
}
function servicePanel(data){
  const s=data.service;
  $('routePanel').hidden=!s;
  if(!s)return;
  showOutages(s);
  $('routeHelp27').hidden=s.routes.site.state==='unconfigured';
  const hours=Math.floor(s.uptime/3600), minutes=Math.floor(s.uptime/60)%60;
  $('uptime27').textContent='Running '+hours+'h '+minutes+'m · Started '+new Date(s.started).toLocaleString();
  const alerts=[];
  const drill=data.backup?.drills?.[0];
  if(drill&&drill.state!=='passed')alerts.push(drill.state==='failed'?'Restore test failed. Verify the backup independently.':'Restore test deferred for low storage.');
  const delivery=data.operations?.alerts;
  $('delivery29').textContent=delivery?.enabled?'Server alerts enabled, including when this tab is closed.'+
    (delivery.lastSuccess?' Last delivered '+fmt.format(delivery.lastSuccess)+'.':'')+
    (delivery.lastFailure>delivery.lastSuccess?' Delivery failed at '+fmt.format(delivery.lastFailure)+'. Check the private webhook.':''):
    'Server alerts are off. To receive alerts with this dashboard closed, set DRIFT_ALERT_URL in the private server environment.';
  if(s.backup==='overdue')alerts.push('No recent verified backup. Check the backup folder and available storage.');
  if(s.backup==='failed')alerts.push('Backup verification failed. Check storage before relying on recovery.');
  if(s.storage!=='ok')alerts.push(s.storage==='reserved'?'Storage reserve reached. Uploads may stop.':'Storage is low. Plan more space soon.');
  const list=$('routes27');
  list.replaceChildren();
  for(const [key,label] of Object.entries(routeLabels)){
    const r=s.routes[key],row=make('div','', 'route27'),bad=r.state==='unreachable';
    const state={ok:'Reachable',checking:'Checking',unreachable:'Unreachable',unconfigured:'Checks off'}[r.state];
    row.append(make('strong',label),make('span',state,bad?'low':''));
    if(r.checked){
      const total=r.successes+r.failures;
      row.append(make('small',r.successes+' of '+total+' checks passed since startup · Last check '+new Date(r.checked).toLocaleTimeString()+
        (r.failedAt?' · Last failure '+new Date(r.failedAt).toLocaleString():'')));
    }
    if(bad)alerts.push(label+' is unreachable from the phone.'+(key==='dashboard'?' The phone may lack private DNS. Keep this route private.':''));
    list.append(row);
  }
  $('warning27').textContent=alerts.join(' ');
  $('warning27').classList.toggle('low',!!alerts.length);
}
async function refresh(automatic=false){
  const stamp=++generation;
  let data;
  // Finish a stalled request before the next automatic refresh supersedes it.
  try{data=await api('accounts','GET',session,AbortSignal.timeout?.(15000))}
  catch(e){if(stamp===generation&&session)connectionFailure(true);throw e}
  if(stamp!==generation)return;
  connectionFailure(false);
  if(automatic&&$('confirm').open)return;
  revision=data.revision;
  if(Number.isFinite(data.free)){
    const available=Math.max(0,data.free-data.reserve);
    $('capacity').textContent=bytes(data.free)+' free on server · '+bytes(available)+' available for uploads · '+bytes(data.quota)+' per account';
    $('capacity').classList.toggle('low',available<data.reserve);
  }
  servicePanel(data);
  if(data.operations)renderOperations(data);
  const b=data.backup;
  if(b){
    const last=b.latest?' · Last snapshot '+new Date(b.latest).toLocaleString()+
      (data.service?.backup==='present'?' · No verification record for this snapshot':''):'';
    $('backup').textContent=(b.failed?'Backup needs attention':b.active?'Verifying backup':b.count?b.count+' of 7 daily backups on this server':'First server backup pending')+last;
    $('backup').classList.toggle('low',!!b.failed||data.service?.backup==='overdue');
  }
  const dates=new Map((data.grants||[]).map(x=>[x.owner,x.expires]));
  for(const a of data.accounts)if(dates.has(a.id))a.expires=dates.get(a.id);
  watchUploads();
  if(automatic&&JSON.stringify(accounts)===JSON.stringify(data.accounts)){await loadPremium();return}
  accounts=data.accounts;
  await loadPremium();
  $('people').textContent=accounts.length;
  $('premium').textContent=accounts.filter(a=>a.plan==='premium').length;
  $('mixes').textContent=accounts.reduce((n,a)=>n+a.mixes,0);
  $('size').textContent=bytes(accounts.reduce((n,a)=>n+a.bytes,0));
  $('message').textContent='Updated '+new Date().toLocaleTimeString();
  show();
}
let planRequest=0;
function clearPlan(){
  planRequest++;
  $('accessForm').onsubmit=null;$('planKey').value='';$('planError').textContent='';
  $('activeCodes').replaceChildren();$('issued').replaceChildren();$('change').textContent='';
}
$('closePlan').onclick=()=>$('confirm').close();
$('codes').onclick=legacyCodes;
$('confirm').onclose=()=>{clearPlan();refreshVisible()};
async function legacyCodes(){
  clearPlan();
  const current=planRequest;
  $('planTitle').textContent='Legacy codes';
  $('change').textContent='Previously issued codes remain valid until their original expiry.';
  $('accessForm').hidden=true;$('confirm').showModal();
  try{
    const {codes}=await api('codes');
    if(current!==planRequest)return;
    $('activeCodes').replaceChildren(make('h3','Unused codes · '+codes.length));
    for(const code of codes){
      const row=make('div','','recordLine'),remove=make('button','Revoke');
      row.append(make('span',code.id.slice(0,8)+' · '+code.days+' days · use by '+fmt.format(code.validUntil)),remove);
      remove.onclick=()=>{
        $('applyPlan').textContent='Revoke '+code.id.slice(0,8);
        $('accessForm').hidden=false;$('planKey').value='';$('planKey').focus();
        $('accessForm').onsubmit=async e=>{
          e.preventDefault();
          const result=api('codes/revoke/'+code.id,'POST',session,undefined,$('planKey').value);$('planKey').value='';
          try{
            await result;
            if(current===planRequest){$('accessForm').hidden=true;row.remove();$('issued').textContent='Code revoked.'}
          }catch(err){if(current===planRequest)$('planError').textContent=err.message}
        };
      };
      $('activeCodes').append(row);
    }
  }catch(err){if(current===planRequest)$('planError').textContent=err.message}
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
  if(session&&(notifyRoutes||!document.hidden)&&(!$('board').hidden||!$('licensePage').hidden)&&!$('confirm').open)refresh(true).catch(error);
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

// The owner role is enforced by the private listener. Never persist the one-time reveal.
let pageIndex=0,historyIndex=0,userIndex=0,selectedOwner='',selectedId='',members=[],stamp=0,revealTimer,filterTimer;
const cap=s=>s.slice(0,1).toUpperCase()+s.slice(1);
const date=t=>t?fmt.format(t):'—';
const message=s=>$('premiumMessage').textContent=s;
function hideIssued(){
  clearTimeout(revealTimer);
  $('newKeys').replaceChildren();$('reveal').hidden=true;
  $('copyKeys').onclick=$('exportKeys').onclick=null;
  $('generateKeys').disabled=false;
}
function clearPremium(){
  stamp++;hideIssued();clearTimeout(filterTimer);
  pageIndex=historyIndex=userIndex=0;members=[];selectedOwner=selectedId='';
  $('keyForm').reset();$('secureAction').close();$('approveForm').reset();$('approveForm').onsubmit=null;
  $('actionSummary').textContent=$('actionIssue').textContent='';
  for(const k of ['keySearch','keyTier','keyState','userSearch','userPlan'])$(k).value='';
  for(const k of ['premiumStats','premiumUsers','premiumEvents','newKeys','trends'])$(k).replaceChildren();
  $('keyTable').tBodies[0].replaceChildren();
  $('licensePage').hidden=true;message('');
}
async function clipboard(text){
  try{await navigator.clipboard.writeText(text);message('Copied. Clear your clipboard after delivering the key.')}
  catch{message('Clipboard access denied. Select the key to copy it manually.')}
}
function revealKeys(keys){
  hideIssued();
  $('generateKeys').disabled=true;$('reveal').hidden=false;
  for(const key of keys){
    const line=make('div','','licenseTools'),copy=make('button','Copy');
    copy.onclick=()=>clipboard(key.code);
    line.append(make('code',key.code),make('span',cap(key.tier)+' · '+key.id.slice(0,10)),copy);
    $('newKeys').append(line);
  }
  $('copyKeys').onclick=()=>clipboard(keys.map(k=>k.code).join('\n'));
  $('exportKeys').onclick=()=>{
    const csv=['identifier,tier,key',...keys.map(k=>[k.id,k.tier,k.code].join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=make('a','');a.href=url;a.download='Drift-keys.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  };
  revealTimer=setTimeout(hideIssued,120000);
  $('reveal').scrollIntoView({block:'nearest'});
}
async function premiumApi(body,key){
  const current=session;
  const response=await fetch('/admin/premium',{method:'POST',cache:'no-store',redirect:'error',body:JSON.stringify(body),
    headers:{Authorization:'Bearer '+current,'Content-Type':'application/json',...(key?{'X-Drift-Confirm':key}:{})}});
  const data=await response.json();
  if(response.status===401&&current===session)reset();
  if(!response.ok)throw Error(data.error||'Request failed. Check your connection.');
  if(!session||current!==session||$('licensePage').hidden)throw Error('Account changed.');
  return data;
}
function approvePremium(body,summary){
  const dialog=$('secureAction'),btn=$('approvePremium'),input=$('approveKey');
  body.request=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  $('actionSummary').textContent=summary;$('actionIssue').textContent='';input.value='';
  input.disabled=btn.disabled=$('cancelPremium').disabled=false;
  dialog.oncancel=e=>{if(btn.disabled)e.preventDefault()};
  $('cancelPremium').onclick=()=>dialog.close();
  dialog.onclose=()=>{input.value='';$('approveForm').onsubmit=null};
  $('approveForm').onsubmit=async e=>{
    e.preventDefault();if(btn.disabled)return;
    const pending=premiumApi(body,input.value);
    input.value='';input.disabled=btn.disabled=$('cancelPremium').disabled=true;btn.textContent='Working…';
    try{
      const result=await pending;
      if(!dialog.open)return;
      dialog.close();
      if(result.keys){revealKeys(result.keys);$('keyForm').reset()}
      message(result.keys?'Keys generated. Save them now.':'Access updated.');
      await loadPremium();refresh(true).catch(err=>message(err.message));
    }catch(err){
      if(dialog.open)$('actionIssue').textContent=err.message+' Check history before retrying an interrupted request.';
    }finally{btn.textContent='Confirm';input.disabled=btn.disabled=$('cancelPremium').disabled=false}
  };
  dialog.showModal();input.focus();
}
function control(title,action,fn){
  const b=make('button',title);b.dataset.op=action;b.onclick=fn;
  if(['clear','disable','revoke'].includes(action))b.className='warnButton';
  return b;
}
function focusHistory(owner='',id=''){
  selectedOwner=owner;selectedId=id;pageIndex=historyIndex=0;
  for(const k of ['keySearch','keyTier','keyState'])$(k).value='';
  loadPremium().then(()=>$('eventTitle').scrollIntoView({block:'start'}));
}
function renderUsers(){
  const query=$('userSearch').value.trim().toLowerCase().replace(/^@/,'');
  const filter=$('userPlan').value;
  const list=members.filter(a=>(a.id.includes(query)||a.name.toLowerCase().includes(query))&&
    (!filter||(filter==='premium'?a.active:filter==='free'?!a.active:filter===a.tier)));
  userIndex=Math.max(0,Math.min(userIndex,Math.ceil(list.length/30)-1));
  const panel=$('premiumUsers');panel.replaceChildren();
  if(!list.length)panel.append(make('p','No matching accounts.'));
  for(const a of list.slice(userIndex*30,userIndex*30+30)){
    const row=make('div','','licenseUser'),info=make('div',''),actions=make('div','','licenseTools');
    info.append(make('b','@'+a.name),make('p',a.id));
    const term=make('div',cap(a.tier));
    const left=a.expires-a.serverNow;
    if(a.expires)term.append(make('p',date(a.expires)+(left>0?' · '+Math.ceil(left/3600000)+' h left':'')));
    actions.append(control('History','history',()=>focusHistory(a.id)));
    if(a.tier!=='lifetime')actions.append(control(a.active?'Extend / upgrade':'Grant','grant',()=>{
      const tier=$('userTier').value;
      approvePremium({op:'grant',owner:a.id,tier},'Grant '+cap(tier)+' to @'+a.name+' ('+a.id+')? Timed access adds to the current term.');
    }));
    if(a.active)actions.append(control('Revoke all','clear',()=>approvePremium({op:'clear',owner:a.id},
      'Revoke every active and queued grant for @'+a.name+' ('+a.id+')? To remove just one purchase, use its own row. Saved mixes stay intact.')));
    row.append(info,term,actions);panel.append(row);
  }
  $('prevUsers').disabled=!userIndex;$('nextUsers').disabled=(userIndex+1)*30>=list.length;
  $('userPage').textContent='Page '+(userIndex+1)+' · '+list.length+' accounts';
}
async function loadPremium(){
  if(!session||$('licensePage').hidden)return;
  const current=++stamp;
  try{
    const data=await premiumApi({op:'view',q:$('keySearch').value,state:$('keyState').value,tier:$('keyTier').value,
      owner:selectedOwner,id:selectedId,page:pageIndex,history:historyIndex});
    if(current!==stamp)return;
    const names=new Map(accounts.map(a=>[a.id,a.name]));
    members=data.users.map(a=>({...a,name:names.get(a.id)||a.id,active:!['free','expired'].includes(a.tier),serverNow:data.serverNow}));
    renderUsers();
    $('clearFilters').hidden=!selectedOwner&&!selectedId;
    $('premiumStats').replaceChildren();
    const labels={active:'Premium users',monthly:'Monthly',yearly:'Yearly',lifetime:'Lifetime',expired:'Expired accounts',
      upcoming:'Ends in 30 days',total:'Keys issued',unused:'Unused',redeemed:'Redeemed',disabled:'Disabled',revoked:'Revoked',legacy:'Legacy terms'};
    for(const [k,title] of Object.entries(labels)){
      const tile=make('article','');tile.append(make('span',title),make('strong',data.stats[k]));$('premiumStats').append(tile);
    }
    $('trends').replaceChildren();
    if(!data.trends.length)$('trends').append(make('p','No activations yet.'));
    const max=Math.max(1,...data.trends.map(row=>row.n));
    for(const row of data.trends){
      const bar=make('meter','');bar.value=row.n/max;
      const line=make('div','','licenseTools');line.append(make('span',row.month),bar,make('b',row.n));$('trends').append(line);
    }
    const table=$('keyTable').tBodies[0];table.replaceChildren();
    for(const r of data.rows){
      const row=table.insertRow(),cell=text=>{const td=row.insertCell();td.textContent=text;return td};
      const ref=cell(r.id.slice(0,12));ref.title=r.id;ref.append(make('p',r.source));
      cell(cap(r.tier)).append(make('p',cap(r.status),'licenseState'));
      cell(r.owner?'@'+r.name+' · '+r.owner:'—');
      cell(r.creator).append(make('p',date(r.created)));
      cell(date(r.redeemed));cell(r.redeemed&&!r.ends?'Lifetime':date(r.ends));
      cell([r.customer,r.ref,r.note].filter(Boolean).join(' · ')||'—');
      const actions=cell('');actions.append(control('History','history',()=>focusHistory('',r.id)));
      if(r.status==='unused'||r.status==='redeemed'){
        const op=r.status==='unused'?'disable':'revoke';
        actions.append(control(cap(op),op,()=>approvePremium({op,id:r.id},
          cap(op)+' '+r.tier+' '+r.source+' '+r.id.slice(0,12)+(r.owner?' for @'+r.name:'')+'? '+(r.owner?'Only this grant is removed. Other valid terms are preserved.':'This cannot be undone.'))));
      }
    }
    if(!data.rows.length)table.insertRow().insertCell().textContent='No matches';
    $('prevKeys').disabled=!pageIndex;$('nextKeys').disabled=!data.more;$('keyPage').textContent='Page '+(pageIndex+1);
    $('eventTitle').textContent='Transaction history'+(selectedOwner?' · '+(names.get(selectedOwner)||selectedOwner):selectedId?' · '+selectedId.slice(0,12):'');
    $('premiumEvents').replaceChildren();
    for(const e of data.events){
      const evt=make('div','','licenseEvent');
      evt.append(make('strong',e.action+' · '+cap(e.tier)),make('span',e.id.slice(0,12)+' · '+e.actor+(e.owner?' · '+(names.get(e.owner)||e.owner):'')),
        make('span',date(e.at)+(e.ends?' → '+date(e.ends):'')));
      $('premiumEvents').append(evt);
    }
    $('newer').disabled=!historyIndex;$('older').disabled=!data.older;$('historyPage').textContent='Page '+(historyIndex+1);
  }catch(err){if(current===stamp)message(err.message)}
}
function openPremium(user){
  $('board').hidden=true;$('licensePage').hidden=false;
  if(user){$('userSearch').value=user.id;selectedOwner=user.id}
  loadPremium().then(()=>{if(user)$('userSearch').scrollIntoView({block:'center'})});
}
$('managePremium').onclick=()=>openPremium();
$('backAccounts').onclick=()=>{clearPremium();$('board').hidden=false;refreshVisible()};
$('hideKeys').onclick=hideIssued;
$('keyForm').onsubmit=e=>{
  e.preventDefault();const count=Number($('quantity').value),tier=$('newTier').value;
  approvePremium({op:'issue',count,tier,note:$('keyNote').value,ref:$('order').value,customer:$('customer').value},
    'Generate '+count+' '+cap(tier)+' activation '+(count===1?'key':'keys')+'? Save the one-time result before leaving.');
};
$('keyState').onchange=$('keyTier').onchange=()=>{pageIndex=0;loadPremium()};
$('keySearch').oninput=()=>{clearTimeout(filterTimer);pageIndex=0;filterTimer=setTimeout(loadPremium,300)};
$('nextKeys').onclick=()=>{pageIndex++;loadPremium()};
$('prevKeys').onclick=()=>{pageIndex--;loadPremium()};
$('older').onclick=()=>{historyIndex++;loadPremium()};
$('newer').onclick=()=>{historyIndex--;loadPremium()};
$('prevUsers').onclick=()=>{userIndex--;renderUsers()};
$('nextUsers').onclick=()=>{userIndex++;renderUsers()};
$('userSearch').oninput=$('userPlan').onchange=()=>{userIndex=0;renderUsers()};
$('clearFilters').onclick=()=>{selectedOwner=selectedId='';pageIndex=historyIndex=0;loadPremium()};
let reviewList='',editingOps=false,polling=false;
function livePerformance(history){
  const last=history.at(-1);
  if(!last){$('sample29').textContent='Waiting for the first five-second sample…';return}
  $('sample29').textContent='Updated '+new Date(last.at).toLocaleTimeString()+' · '+last.active+' in progress · '+
    history.reduce((total,p)=>total+p.failed,0)+' failed in this window';
  const metrics=[['cpu','CPU · one core',n=>n+'%'],['rss','Process memory',bytes],['requests','Completed',String],['p95','95th percentile',n=>n==null?'—':n+' ms']];
  $('live29').replaceChildren(...metrics.map(([key,title,format])=>{
    const box=make('div','','series28'),plot=make('figure','');
    const peak=Math.max(1,...history.map(s=>s[key]||0));
    for(const s of history){
      const bar=make('i','');
      bar.style.height=Math.max(2,s[key]/peak*100)+'%';
      bar.title=new Date(s.at).toLocaleTimeString()+' · '+format(s[key]);
      plot.append(bar);
    }
    box.append(make('small',title),make('strong',format(last[key])+(key==='requests'?' in '+last.seconds+' s':'')),plot);
    return box;
  }));
}
async function updatePerformance(){
  if(polling||!session||document.hidden||$('board').hidden||!$('ops').open)return;
  polling=true;
  const current=session;
  try{
    const data=await api('performance','GET',current,AbortSignal.timeout?.(10000));
    if(session===current)livePerformance(data.history);
  }catch{
    if(session===current)$('sample29').textContent='Live samples paused. Reconnecting…';
  }finally{polling=false}
}
setInterval(updatePerformance,5000);
$('ops').ontoggle=updatePerformance;
function filterReviews(){
  const query=$('reviewSearch29').value.toLowerCase().trim(),filter=$('reviewFilter29').value;
  const rows=$('reviews').querySelectorAll('article');
  let count=0;
  for(const row of rows){
    row.hidden=!row.dataset.query.includes(query)||!!filter&&!row.dataset.flags.split(' ').includes(filter);
    if(!row.hidden)count++;
  }
  $('reviewCount29').textContent=count+' of '+rows.length+' recent submissions · up to 100 shown';
}
$('reviewSearch29').oninput=$('reviewFilter29').onchange=filterReviews;
$('open29').onclick=()=>{
  const title=$('title29').value.trim(),prompt=$('prompt29').value.trim();
  if(!title||!prompt){$(title?'prompt29':'title29').focus();return}
  operate({op:'challenge',title,prompt,kind:$('kind29').value,days:+$('days29').value});
};
function resetOperations(){
  editingOps=false;reviewList='';$('ops').hidden=true;
  $('period28').onchange=null;
  for(const k of ['healthLine','charts','history','moderation27','reviews','opsResult','deviceRows28','operator28','snapshots28','reports28'])$(k).replaceChildren();
  $('opsKey').value=$('announcement').value='';$('maintenance').checked=false;
  for(const id of ['title29','prompt29','reviewFilter29','reviewSearch29'])$(id).value='';
  for(const id of ['delivery29','drills29','sample29','forecast29','live29','active29','reviewCount29'])$(id).replaceChildren();
}
for(const k of ['announcement','maintenance'])$(k).oninput=()=>editingOps=true;
$('postNotice').onclick=()=>operate({op:'settings',message:$('announcement').value.trim(),maintenance:$('maintenance').checked});
async function operate(cmd){
  if(!$('opsKey').value){$('opsKey').focus();return}
  const key=session;
  try{
    const task=fetch('/admin/operations',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','X-Drift-Confirm':$('opsKey').value},redirect:'error',body:JSON.stringify(cmd)});
    $('opsKey').value='';
    const response=await task;if(key!==session)return;
    if(!response.ok)throw Error('Check your key and refresh the dashboard.');
    if(cmd.op==='settings')editingOps=false;
    if(cmd.op==='challenge')$('title29').value=$('prompt29').value='';
    $('opsResult').textContent='Saved';await refresh();
  }catch(e){if(session===key)$('opsResult').textContent=e.message}
}
function renderOperations(data){
  const o=data.operations,date=n=>new Date(n).toISOString().slice(0,10);
  $('ops').hidden=false;
  livePerformance(o.performance||[]);
  const forecast=o.forecast;
  $('forecast29').textContent=forecast?.rate==null?'Waiting for at least four daily samples spanning three days.':
    'Based on '+forecast.samples+' samples across '+forecast.days+' days of actual free space. '+
    (forecast.rate>0?'Estimated use of '+bytes(forecast.rate)+' per day. About '+forecast.remaining+' days before the storage reserve is reached.':
      'Free space is steady or increasing.')+' Usage can change with backups and other apps on the server.';
  $('forecast29').classList.toggle('low',forecast?.remaining!=null&&forecast.remaining<14);
  const drills=data.backup.drills||[];
  $('drills29').replaceChildren(...drills.map(d=>make('p',fmt.format(d.at)+' · '+cap(d.state),d.state==='passed'?'':'low')));
  if(!drills.length)$('drills29').textContent='Waiting for the next backup.';
  $('active29').replaceChildren(...(o.challenges||[]).map(c=>{
    const row=make('p',c.title+' · '+c.kind+' · Ends '+fmt.format(c.until)+' · '+c.prompt),end=make('button','Close challenge');
    end.onclick=()=>operate({op:'endChallenge',id:c.id});
    row.append(end);return row;
  }));
  if(!editingOps){$('announcement').value=o.message||'';$('maintenance').checked=!!o.maintenance}
  const growth=o.growth,delta=growth.at(-1)?.bytes-growth.at(-8)?.bytes;
  const available=data.free-data.reserve;
  $('healthLine').textContent=[o.maintenance?'Maintenance':'Online',o.active+' active in 24h',o.monthly+' active in 30 days',
    Math.floor(o.uptime/3600)+'h '+Math.floor(o.uptime%3600/60)+'m uptime',o.cpu+'% CPU (one core)',bytes(o.rss)+' process RAM',
    bytes(o.freeRam)+' of '+bytes(o.ram)+' RAM free',available<Math.max(data.reserve,delta*2||0)?'⚠ Plan more storage soon':''].filter(Boolean).join(' · ');
  $('period28').onchange=()=>trends(o);trends(o);
  const devices=$('deviceRows28');devices.replaceChildren();
  for(const platform of ['Windows','Android']){
    const d=o.devices?.find(r=>r.platform===platform);
    const tr=make('tr','');tr.append(make('th',platform),make('td',d?.recent||0),make('td',d?.daily||0),make('td',d?.monthly||0));devices.append(tr);
  }
  $('operator28').replaceChildren(...(o.admin||[]).map(x=>make('div',fmt.format(x.at)+' · '+x.action)));
  if(!o.admin?.length)$('operator28').append(make('p','No administrator activity recorded.'));
  const snapshots=$('snapshots28'),runs=data.backup.runs||[];
  snapshots.replaceChildren();
  for(const r of runs){
    const retained=data.backup.history.includes(r.at);
    const state=r.state==='verified'?'Verified'+(retained?' · Retained':' · Rotated'):'Failed';
    snapshots.append(make('p',fmt.format(r.at)+' · '+state+' · '+Math.ceil((r.finished-r.at)/1000)+' s'+
      (r.state==='verified'?' · Database '+bytes(r.database)+' · '+r.mixes+' mixes · '+bytes(r.bytes):'')));
  }
  for(const at of data.backup.history)if(!runs.some(r=>r.state==='verified'&&r.at===at))
    snapshots.append(make('p',fmt.format(at)+' · Snapshot present · No verification record'));
  if(!snapshots.childElementCount)snapshots.append(make('p','No backup attempts recorded.'));
  $('history').replaceChildren(make('p','Users by platform and version · 30 days'),...o.platforms.map(v=>make('div',v.platform+' · '+v.version+' · '+v.n)),
    make('p','Sync request failures · UTC'),...o.failures.map(v=>make('div',date(v.date)+' · HTTP '+v.code+' × '+v.n)));
  renderReports(o);
  $('moderation27').replaceChildren(...(o.moderation||[]).map(p=>make('p',fmt.format(p.at)+' · '+p.kind+' · '+
    p.name+' · '+p.status+(p.reason?' · '+p.reason:''))));
  if(!o.moderation?.length)$('moderation27').append(make('p','No review history yet.'));
  const list=JSON.stringify(o.posts);if(list===reviewList)return;reviewList=list;
  $('reviews').replaceChildren();
  if(!o.posts.length)$('reviews').append(make('p','No submissions yet.'));
  for(const p of o.posts){
    const row=make('article','');
    row.dataset.query=[p.name,p.kind,p.id,p.entered].join(' ').toLowerCase();
    row.dataset.flags=p.status+(p.reports?' reported':'')+(p.entered?' entered':'');
    row.append(make('strong',p.name),make('p',p.kind+' · '+p.id.slice(0,8)+' · '+p.status+' · '+fmt.format(p.created)+(p.reports?' · '+p.reports:'')));
    if(p.entered)row.append(make('p','Challenge · '+p.entered));
    if(p.kind!=='mix')row.append(make('small',p.value),make('br',''));
    else{
      const listen=make('button','Review mix');
      listen.onclick=async()=>{
        const key=session;listen.disabled=true;
        try{
          const r=await fetch('/admin/review/'+p.id,{headers:{Authorization:'Bearer '+key},redirect:'error'});
          if(!r.ok)throw Error();
          const url=URL.createObjectURL(await r.blob());
          if(!row.isConnected||session!==key){URL.revokeObjectURL(url);return}
          const player=make('video','');player.controls=true;player.src=url;
          player.onloadedmetadata=()=>URL.revokeObjectURL(url);row.append(player);
        }catch{listen.disabled=false;listen.textContent='Retry review'}
      };row.append(listen);
    }
    const reason=make('input','');
    reason.placeholder='Optional note to creator';reason.autocomplete='off';reason.maxLength=160;
    reason.setAttribute('aria-label','Optional review note for '+p.name);
    row.append(reason,make('br',''));
    for(const op of ['approve','hold','remove']){
      if(op==='hold'&&p.status!=='live')continue;
      if(op==='approve'&&p.status==='live'&&!p.reports)continue;
      const b=make('button',op==='remove'?'Take down':op==='hold'?'Pause publication':p.reports?'Approve & clear reports':'Approve');
      b.onclick=()=>operate({op,id:p.id,reason:reason.value.trim()});row.append(b);
    }
    $('reviews').append(row);
  }
  filterReviews();
}
