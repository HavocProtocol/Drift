// Fixed, anonymous HTTPS checks. Never forward credentials or follow redirects.
// A successful TCP connection alone does not distinguish the three services.
import {get} from 'node:https';

export function phoneProbe(origin){
  const host=new URL(origin);
  if(host.port!=='8443'||!host.hostname.endsWith('.ts.net'))return null;
  const endpoints={
    site:[443,'/','website'],sync:[10000,'/healthz','client'],dashboard:[8443,'/healthz','private']
  };
  return name=>new Promise(resolve=>{
    const [port,path,marker]=endpoints[name];
    const req=get({hostname:host.hostname,port,path,method:'GET',agent:false,
      headers:{'User-Agent':'Drift-Home-Monitor/2.8'},signal:AbortSignal.timeout(8000)},res=>{
      const valid=res.statusCode===200&&res.headers['x-drift-service']===marker;
      res.destroy();resolve(valid);
    });
    req.on('error',()=>resolve(false));
  });
}

export function serviceMonitor({now,probe,alert=()=>{}}){
  const started=now(),routes={},events=[];
  for(const name of ['site','sync','dashboard'])routes[name]={
    state:probe?'checking':'unconfigured',checked:0,okAt:0,failedAt:0,successes:0,failures:0
  };
  let timer,pending,stopped=false;
  async function inspect([name,r]){
    let ok=false;
    try{ok=await probe(name)===true}catch{ /* treat unavailable DNS like an unreachable route */ }
    if(stopped)return;
    const state=ok?'ok':'unreachable';
    r.checked=now();
    if(r.state!==state&&(state==='unreachable'||r.state==='unreachable')){
      if(!ok)r.downSince=r.checked;
      events.unshift({name,state,at:r.checked,duration:ok?Math.max(0,r.checked-r.downSince):0});
      if(events.length>50)events.pop();
      if(ok)delete r.downSince;
      alert(name,state);
    }
    r.state=state;
    if(ok){r.okAt=r.checked;r.successes++}else{r.failedAt=r.checked;r.failures++}
  }
  function check(){
    if(!probe||stopped)return Promise.resolve();
    if(!pending)pending=Promise.all(Object.entries(routes).map(inspect)).finally(()=>pending=null);
    return pending;
  }
  function start(){
    if(timer||!probe)return;
    const run=async()=>{
      await check();
      if(!stopped)timer=setTimeout(run,Object.values(routes).some(r=>r.state==='unreachable')?60000:300000).unref();
    };
    timer=setTimeout(run,5000).unref();
  }
  function report(snapshot,free,reserve){
    const uptime=Math.max(0,Math.floor((now()-started)/1000));
    const age=snapshot.latest?Math.max(now()-snapshot.latest,0):null;
    const backup=snapshot.failed?'failed':snapshot.active?'verifying':
      age===null?(uptime>1800?'overdue':'pending'):age>25*3600000?'overdue':
      snapshot.runs?.some(r=>r.at===snapshot.latest&&r.state==='verified')?'verified':'present';
    return {started,uptime,routes,events:events.slice(),backup,storage:free<=reserve?'reserved':free<reserve*2?'low':'ok'};
  }
  return {start,check,report,stop(){stopped=true;clearTimeout(timer)}};
}
