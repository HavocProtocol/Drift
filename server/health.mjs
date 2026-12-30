// Fixed, anonymous HTTPS checks. Never forward credentials or follow redirects.
// A successful TCP connection alone does not distinguish the three services.
import {get} from 'node:https';

// Fit the measured free space over actual elapsed days. Logical library sizes
// alone cannot account for shared files, backup rotation or other phone apps.
export function forecast(samples,free,reserve){
  const days=(samples.at(-1)?.at-samples[0]?.at)/86400000;
  const pending={samples:samples.length,days:Math.floor(days||0),rate:null,remaining:null};
  if(samples.length<4||days<3)return pending;
  const mean=key=>samples.reduce((sum,s)=>sum+s[key],0)/samples.length;
  const time=mean('at'),space=mean('free');
  let covariance=0,variance=0;
  for(const s of samples){
    const x=(s.at-time)/86400000;
    covariance+=x*(s.free-space);variance+=x*x;
  }
  const rate=Math.round(-covariance/variance);
  return {...pending,rate,remaining:free<=reserve?0:rate>0?Math.floor((free-reserve)/rate):null};
}

export function performanceStats(){
  const history=[];
  let cpu=process.cpuUsage(),start=performance.now(),latencies=[],requests=0,failed=0,active=0;
  function observe(res){
    const begin=performance.now();
    active++;
    res.once('close',()=>{
      active--;requests++;
      if(!res.writableFinished||res.statusCode>=500)failed++;
      if(latencies.length<2048)latencies.push(performance.now()-begin);
    });
  }
  function sample(){
    const end=performance.now(),duration=end-start,elapsed=process.cpuUsage(cpu);
    latencies.sort((a,b)=>a-b);
    const p95=latencies.length?Math.round(latencies[Math.ceil(latencies.length*.95)-1]):null;
    history.push({at:Date.now(),cpu:Math.round((elapsed.user+elapsed.system)/(10*Math.max(1,duration))),
      rss:process.memoryUsage().rss,requests,failed,active,p95,seconds:Math.max(1,Math.round(duration/1000))});
    if(history.length>60)history.shift();
    cpu=process.cpuUsage();start=end;requests=failed=0;latencies=[];
  }
  const timer=setInterval(sample,5000).unref();
  return {observe,history,sample,stop(){clearInterval(timer)}};
}

// An optional operator-supplied destination. Never accept a URL from an HTTP
// request or include it, response bodies, account details or exceptions in logs.
export function serverAlerts(endpoint,send=fetch,now=Date.now){
  let url;
  if(endpoint){
    try{
      url=new URL(endpoint);
      if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error();
    }catch{throw Error('DRIFT_ALERT_URL requires a private HTTPS webhook URL.')}
  }
  const sent=new Map(),pending=new Set(),retry=new Map();
  let lastSuccess=0,lastFailure=0;
  async function update(name,state){
    if(!url||!['sync','site','dashboard','backup','storage','recovery'].includes(name)||
        !['ok','unreachable','failed','overdue','deferred','low','reserved'].includes(state))return;
    if(pending.has(name)||sent.get(name)===state||retry.get(name)>now())return;
    if(!sent.has(name)&&state==='ok'){sent.set(name,state);return}
    pending.add(name);
    try{
      const response=await send(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({service:'Drift Home',name,state,at:now()})});
      await response.body?.cancel();
      if(!response.ok)throw Error();
      sent.set(name,state);retry.delete(name);lastSuccess=now();
    }catch{
      lastFailure=now();retry.set(name,lastFailure+300000);
    }finally{pending.delete(name)}
  }
  return {update,status:()=>({enabled:!!url,lastSuccess,lastFailure})};
}

export function phoneProbe(origin){
  const host=new URL(origin);
  if(host.port!=='8443'||!host.hostname.endsWith('.ts.net'))return null;
  const endpoints={
    site:[443,'/','website'],sync:[10000,'/healthz','client'],dashboard:[8443,'/healthz','private']
  };
  return name=>new Promise(resolve=>{
    const [port,path,marker]=endpoints[name];
    const req=get({hostname:host.hostname,port,path,method:'GET',agent:false,
      headers:{'User-Agent':'Drift-Home-Monitor/2.9'},signal:AbortSignal.timeout(8000)},res=>{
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
