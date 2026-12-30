// Synthetic accounts, timers and native bridge. No installed app or real network.
const {test}=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const source=file=>readFileSync(join(__dirname,'../ui',file),'utf8');
function fixture(){
  const store=new Map(),timers=new Map(),events={},calls=[];
  let n=0;
  const user={space:'a'.repeat(32),name:'QA',home:true};
  const c=vm.createContext({window:{addEventListener:(k,f)=>events[k]=f},document:{addEventListener(){},hidden:false},
    navigator:{onLine:true,connection:{addEventListener:(k,f)=>events[k]=f}},account:user,
    crypto:require('node:crypto').webcrypto,performance,structuredClone,native:true,locked:false,syncing:false,
    viewName:'studio',get:(k,d)=>store.get(k)??d,put:(k,v)=>store.set(k,structuredClone(v)),
    setInterval(){},setTimeout:(cb,ms)=>{timers.set(++n,{cb,ms});return n},clearTimeout:i=>timers.delete(i),
    $:()=>null,queueHome:()=>calls.push('queue'),memberState:()=>true,
    request:async(op,args)=>{calls.push(op);return op==='homeTransfers'?{rows:[],online:[]}:true},
    community26:{accept(){},guarded:async()=>({documents:[],deleted:[]})}});
  vm.runInContext(source('workspace.js'),c);
  c.initWorkspace(user);
  return {c,user,calls,store,events,timers};
}
test('network switch wakes exactly one automatic account pass even without an offline event',()=>{
  const {c,user,calls,timers,events}=fixture();
  vm.runInContext(source('connection27.js'),c);
  c.window.driftNetworkChanged();events.change();c.window.driftNetworkChanged();
  for(const t of [...timers.values()])if(t.ms<=2000)t.cb();
  assert.deepEqual(calls,['queue']);assert.equal(user.switched,true);
});
test('merge independent edits, preserve the conflicting title for review and keep local base off the wire',async()=>{
  const {c,user}=fixture();
  const id='d'.repeat(32)+'.mp3',base={name:'Original',folder:'A',tags:[]};
  user.docs=[{kind:'mix',id,rev:1,value:base}];
  c.saveDocument('mix',id,{...base,folder:'B'},1);
  let current={kind:'mix',id,rev:2,value:{...base,name:'Changed on phone'}};
  c.community26.guarded=async(u,raw)=>{
    const cmd=JSON.parse(raw);
    if(cmd.op==='save'){
      assert.ok(!Object.hasOwn(cmd,'base'));assert.equal(cmd.rev,current.rev);
      current={...current,value:cmd.value,rev:cmd.rev+1};
    }
    return {documents:[current],deleted:[]};
  };
  await c.refreshWorkspace(user);
  assert.equal(current.value.name,'Changed on phone');assert.equal(current.value.folder,'B');
  assert.equal(user.pending.length,0);
  c.saveDocument('mix',id,{...current.value,name:'Desktop'},3);
  current={...current,rev:4,value:{...current.value,name:'Phone'}};
  await c.refreshWorkspace(user);
  assert.equal(user.conflict?.value.name,'Desktop');assert.equal(current.value.name,'Phone');
});
test('a dropped response or suspended project never advances the last complete sync',async()=>{
  const {c,user}=fixture();
  const js=source('studio.js');
  vm.runInContext(js.slice(js.indexOf('let homeRetry;'),js.indexOf('function librarySaved()')),c);
  await c.syncHome(user);
  const stamp=user.lastSync;
  assert.ok(stamp>0);
  user.lastSync=1;
  c.community26.guarded=async()=>({documents:[],deleted:[],studioVersion:1});
  c.projects26={sync:async()=>false};
  await c.syncHome(user);assert.equal(user.lastSync,1);
  c.request=async()=>{throw Error('Connection lost')};
  await c.syncHome(user);assert.equal(user.lastSync,1);
  const restored={space:user.space,home:true};
  c.initWorkspace(restored);assert.equal(restored.lastSync,stamp);
  const other={space:'b'.repeat(32),home:true};c.initWorkspace(other);assert.ok(!other.lastSync);
});
test('interrupted project diagnostics resume under the same account and never include payloads',()=>{
  const {c,user,store}=fixture();
  c.window.driftProjectProgress(user,{id:'b'.repeat(32),name:'Clip',size:600000,done:196608,upload:true,state:'active',data:'raw-bytes'});
  const restored={space:user.space,home:true};c.initWorkspace(restored);
  assert.equal(restored.projectRows[0].state,'waiting');assert.equal(restored.projectRows[0].done,196608);
  assert.ok(!JSON.stringify([...store.values()]).includes('raw-bytes'));
});

// Native IndexedDB is absent in Node. Keep actual project packing, validation,
// conflict handling and progress reporting and supply just its storage events.
function projectFixture(){
  const f=fixture(),entries=new Map();
  const key=k=>JSON.stringify(k);
  const matches=(k,r)=>Array.isArray(k)?Array.isArray(r.low)&&
    r.low.slice(0,-1).every((v,i)=>v===k[i])&&k.at(-1)>=r.low.at(-1)&&k.at(-1)<=r.high.at(-1):
    typeof r.low==='string'&&k>=r.low&&k<=r.high;
  const range=r=>[...entries.keys()].map(k=>JSON.parse(k)).filter(k=>matches(k,r));
  const store={
    get(k){const req={result:structuredClone(entries.get(key(k)))};queueMicrotask(()=>req.onsuccess?.());return req},
    getAll(r){return {result:range(r).map(k=>structuredClone(entries.get(key(k))))}},
    getAllKeys(r){return {result:range(r)}},
    put(v,k){entries.set(key(k),structuredClone(v));return {result:k}},
    delete(k){for(const id of k?.low?range(k):[k])entries.delete(key(id));return {}}
  };
  const db={transaction(){const t={objectStore:()=>store};setImmediate(()=>t.oncomplete());return t}};
  Object.assign(f.c,{indexedDB:{open(){const r={result:db};queueMicrotask(()=>r.onsuccess());return r}},
    IDBKeyRange:{bound:(low,high)=>({low,high})},Blob,TextEncoder,atob,presetFile:()=>({p:{}}),cleanLook:()=>({}),
    atmospheres26:{none:{}},style25:{none:{}}});
  const projects=vm.runInContext(source('projects.js')+'\nprojects26',f.c);
  return {...f,projects,store};
}
test('large project resumes after a dropped batch and publishes only the complete version',async()=>{
  const {c,user,projects}=projectFixture();
  const id='b'.repeat(32),asset='c'.repeat(32),token='d'.repeat(32);
  const state={tracks:[{name:'Track',format:'wav',asset}],design:{layers:[],lyrics:[],scenes:[],cuts:[],
    period:1,fade:1,lyricY:1,lyricSize:1,atmosphere:'none',style:'none'},visual:1,enabled:true,spectrum:false,
    particles:false,reactive:false,dancer:false,format:'wav'};
  const file=await projects.pack({name:'Demo',folder:'',files:{[asset]:{kind:'audio',data:new Blob([Buffer.alloc(650000)])}},latest:{state}},true);
  const body=Buffer.from(await file.arrayBuffer()),item={id,rev:1,size:body.length,token};
  const fetched=[];let interrupted=false;
  c.community26.guarded=async(u,raw)=>{
    const q=JSON.parse(raw.slice(1));
    if(q.op==='list')return {items:[item]};
    fetched.push(q.part);
    if(q.part===1&&!interrupted){interrupted=true;throw Error('Offline')}
    const parts=[];
    for(let i=q.part;i<q.part+(q.count||1)&&i*196608<body.length;i++)
      parts.push(body.subarray(i*196608,(i+1)*196608).toString('base64'));
    return q.count?{parts}:{data:parts[0]};
  };
  assert.equal(await projects.sync(user),false);
  assert.ok(!await projects.get(id));
  assert.equal(await projects.sync(user),true);
  const saved=await projects.get(id);
  assert.equal(saved.files[asset].data.size,650000);
  assert.deepEqual(fetched,[0,1,1]);
  assert.equal(user.projectRows[0].state,'complete');assert.equal(user.projectRows[0].resumed,196608);
});
test('a local edit made while removing a server copy survives the acknowledgement',async()=>{
  const {c,user,projects,store}=projectFixture();
  const id='c'.repeat(32),path=user.space+'/'+id;
  const original={id,owner:user.space,rev:1,token:'a'.repeat(32),name:'First',cloud:true,removing:true};
  store.put(original,path);
  c.community26.guarded=async(u,raw)=>{
    const cmd=JSON.parse(raw.slice(1));
    if(cmd.op==='list')return {items:[original]};
    store.put({...original,name:'Edited during request',token:'b'.repeat(32),dirty:true,removing:false},path);
    return {removed:true};
  };
  await projects.sync(user);
  assert.equal((await projects.get(id)).name,'Edited during request');
});
