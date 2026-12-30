'use strict';
// Health and maintenance use the existing anonymous notice endpoint. A transition
// back online wakes the same automatic reconciler used by library saves.
const connection27=(()=>{
  let status=native?'Checking…':'Local preview',checked=0,failures=0,timer,pending,epoch=0;
  function paint(){
    const paused=window.driftWifiPaused?.();
    const label=navigator.onLine===false?'Offline':paused?'Waiting for Wi-Fi':status;
    if($('connection27'))$('connection27').textContent='Drift Home · '+label+
      (checked?' · '+new Date(checked).toLocaleTimeString():'');
    const user=$('user');
    if(user){
      user.dataset.connection=label;
      user.title=(account?.name||'Account')+' · Drift Home '+label;
    }
  }
  function schedule(ms){
    clearTimeout(timer);
    if(native&&!document.hidden)timer=setTimeout(probe,ms);
  }
  function update(ok,maintenance=false){
    epoch++;
    const before=status;
    status=maintenance?'Maintenance':ok?'Online':'Unavailable · retrying';
    checked=Date.now();
    failures=ok?0:failures+1;
    paint();
    schedule(!ok?Math.min(120000,5000*2**Math.min(failures-1,5)):maintenance?45000:180000);
    if(account?.home&&!account.busy&&status==='Online'&&(before.startsWith('Unavailable')||before==='Maintenance'))queueHome();
  }
  async function probe(){
    if(!native||pending||document.hidden)return;
    if(navigator.onLine===false){update(false);return}
    if(locked||account?.busy||window.driftWifiPaused?.()){paint();schedule(20000);return}
    const stamp=epoch;
    pending=true;
    try{
      const data=await request('announcement');
      if(stamp!==epoch)return;
      update(!!data,data?.maintenance===true);
      if(data?.announcement&&get('lastNotice','')!==data.announcement){
        put('lastNotice',data.announcement);toast(data.announcement,11000);
      }
    }catch{if(stamp===epoch)update(false)}
    finally{pending=false}
  }
  window.driftConnectionHealth=update;
  window.addEventListener('offline',()=>update(false));
  window.addEventListener('online',()=>schedule(500));
  document.addEventListener('visibilitychange',()=>schedule(1500));
  schedule(4000);
  return {paint};
})();
