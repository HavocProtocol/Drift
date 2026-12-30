// No network, profile, account or native bridge. Reload a synthetic project
// store across VM instances to model interruption between two checkpoints.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const source=name=>readFileSync(require.resolve('../ui/'+name+'.js'),'utf8');
function fixture(store=new Map()){
  const timers={},events={},key=id=>JSON.stringify(id);
  const table={
    get(id){const req={result:structuredClone(store.get(key(id)))};queueMicrotask(()=>req.onsuccess?.());return req},
    put(v,id){store.set(key(id),structuredClone(v));return {result:id}},
    delete(id){store.delete(key(id));return {}},
    getAll({lo,hi}){return {result:[...store].filter(([k])=>JSON.parse(k)>=lo&&JSON.parse(k)<=hi).map(([,v])=>structuredClone(v))}}
  };
  const db={transaction(){const tx={objectStore:()=>table};setImmediate(()=>tx.oncomplete());return tx}};
  const c=vm.createContext({
    Blob,crypto,structuredClone,TextEncoder,atob,window:{},setInterval(cb,ms){timers[ms]=cb},
    indexedDB:{open(){const r={result:db};queueMicrotask(()=>r.onsuccess());return r}},
    IDBKeyRange:{bound:(lo,hi)=>({lo,hi})},document:{addEventListener:(k,fn)=>events[k]=fn},
    account:null,randomId:()=>crypto.randomUUID().replaceAll('-',''),connected:()=>false,
    h:s=>String(s).replaceAll('<','&lt;'),cleanLook:x=>x,presetFile:s=>JSON.parse(s),
    deck:{buf:true,time:7.5},queue:[{name:'Sample',format:'wav',file:new Blob(['original'])}],index:0,
    locked:false,loading:false,arrangementBusy:false,arrangements:new Map(),params:{speed:1},
    v25:{layers:[],lyrics:[],period:6,lyricSize:5,lyricY:80,fade:1,scenes:[],cuts:[],atmosphere:'none',style:'none'},
    visual:2,enabled:true,spectrum:true,particles:false,reactive:true,dancer:true,look:{},format:'wav',
    audioEdit:null,shouldRemember:()=>true,style25:{none:0},atmospheres26:{none:0},toast(){},
    viewName:'studio'
  });
  return {store,c,timers,table,...vm.runInContext(source('history29')+'\n'+source('projects')+'\n;({p:projects26,h:history29})',c)};
}
if(require.main===module){
  const {test}=require('node:test');
  test('account conflict choices preserve related settings, untouched fields and explicit removals',()=>{
    const c=vm.createContext({window:{},crypto,get:()=>'',put(){},setInterval(){},document:{addEventListener(){}}});
    vm.runInContext(source('workspace'),c);
    const mine={name:'Desktop',p:{speed:.8}},home={name:'Phone',p:{speed:1},edit:{reverse:true}};
    const combined=c.chooseDocumentFields(mine,home,['p','edit']);
    assert.equal(combined.p.speed,.8);assert.equal(combined.name,'Phone');
    assert.ok(!Object.hasOwn(combined,'edit'));assert.equal(home.edit.reverse,true);
  });
  test('a remote change cancels a stale deletion so conflict review can resume',async()=>{
    const {c,p,table}=fixture(),id='e'.repeat(32),owner='qa';
    c.account={space:owner};
    table.put({id,owner,rev:1,token:'old',dirty:true,cloud:true,removing:true},owner+'/'+id);
    c.community26={guarded:async()=>({items:[{id,rev:2,token:'new'}]})};
    assert.equal(await p.sync(c.account),false);
    const local=await p.get(id);
    assert.equal(local.removing,false);assert.equal(local.token,'old');assert.equal(local.dirty,true);
  });
  test('interrupted autosaves retain source bytes, protected manual checkpoints and playhead under the correct owner',async()=>{
    const {p,c,timers,store}=fixture();
    const d=await p.save('QA','',undefined,false,{},'Before edit');
    c.params.speed=.9;await timers[3000]();
    c.params.speed=.7;await timers[3000]();
    c.params.speed=.6;c.loading=true;await p.beforeTrackChange();
    const restart=fixture(store),saved=await restart.p.get(d.id);
    assert.equal(saved.latest.state.p.speed,.6);assert.equal(saved.latest.auto,true);
    assert.equal(saved.latest.position,7.5);assert.equal(saved.versions.at(-1).label,'Before edit');
    assert.equal(saved.versions.at(-1).state.p.speed,1);
    assert.equal(Object.keys(saved.files).length,1);
    const asset=saved.latest.state.tracks[0].asset;
    assert.equal(await saved.files[asset].data.text(),'original');
    restart.c.account={space:'other'};
    assert.equal(await restart.p.get(d.id),undefined);
    c.loading=false;c.shouldRemember=()=>false;c.params.speed=1.1;await timers[3000]();
    assert.equal((await p.get(d.id)).latest.state.p.speed,.6);
  });
  test('selective conflict resolution retains distinct same-ID source files, local edits and previous remote settings',async()=>{
    const {p,c,table}=fixture();
    const local=await p.save('Local');
    const remote=structuredClone(local),asset=remote.latest.state.tracks[0].asset;
    remote.id='b'.repeat(32);remote.cloud=true;remote.rev=3;remote.token='a'.repeat(32);
    remote.latest.state.enabled=false;
    const data=new Blob(['other']);
    remote.files[asset]={data,sum:await p.fingerprint(data),bytes:data.size,kind:'audio'};
    local.conflictOf=remote.id;
    const update=d=>table.put(d,'local/'+d.id);
    update(local);update(remote);
    const edits=await p.resolveConflict(local,remote,[0]);
    assert.equal(edits.dirty,true);assert.equal(edits.include,false);assert.equal(edits.rev,3);
    assert.equal(edits.latest.state.enabled,false);
    assert.equal(await edits.files[asset].data.text(),'original');
    const previous=edits.versions[0].state.tracks[0].asset;
    assert.equal(await edits.files[previous].data.text(),'other');
    assert.equal((await p.get(local.id)).conflictOf,null);
    assert.equal((await p.get(local.id)).latest.state.enabled,true);
    await assert.rejects(p.resolveConflict(local,remote,[1]),/changed/);
    update(local);update(remote);c.account={space:'other'};
    await assert.rejects(p.resolveConflict(local,remote,[]),/changed/);
    c.account=null;await p.resolveConflict(local,remote,[]);
    assert.equal((await p.get(remote.id)).token,remote.token);
  });
  test('templates exclude custom media, lyrics, titles and recording ranges while retaining visual layout',async()=>{
    const {p,h}=fixture();
    const {latest:{state}}=await p.save('QA');
    state.visual=7;state.background='private';state.font='private';
    state.design.layers=[{kind:'image',asset:'private'},{kind:'text',font:'DriftCustom',text:'private',x:42}];
    state.design.lyrics=[{text:'private'}];state.look.caption='private';state.exportOpts={fromSec:'12',toSec:'20',quality:'720'};
    const t=h.template(state);
    assert.doesNotMatch(JSON.stringify(t),/private|DriftCustom|Sample|fromSec|toSec/);
    assert.equal(t.exportOpts.quality,'720');assert.equal(t.design.layers[0].x,42);
    assert.equal(state.design.lyrics.length,1);
    assert.match(h.compare({design:{lyrics:[{text:'a'}]}},{design:{lyrics:[{text:'<b>'}]}}),/Lyrics 1 · Text.*&lt;b>/);
    assert.equal(h.changes({},Array.from({length:3000},()=>1)).length,1);
    assert.ok(h.changes([],Array.from({length:3000},()=>1)).length<=61);
  });
}

// Optional existing isolated Chromium session supplied by the UI runner.
module.exports.browser=async(browser,url)=>{
  const page=await browser.newPage({viewport:{width:360,height:780}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const ready=()=>page.waitForFunction(()=>deck.buf&&!restoringList);
  const fits=async()=>assert.ok(await page.evaluate(()=>inner.scrollWidth<=inner.clientWidth+2&&document.documentElement.scrollWidth<=innerWidth+2));
  try{
    await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
    await page.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    await page.goto(url);await ready();
    const id=await page.evaluate(async()=>{
      const file=new File([await (await fetch('demo.mp3')).blob()],'Source.mp3',{type:'audio/mpeg'});
      queue.push(fileTrack(file));await loadTrack(queue.length-1);
      const d=await projects26.save('Recovery','',undefined,false,{},'First mix');
      v25.lyrics=lyrics25('[00:00.00] Restored');
      return d.id;
    });
    await page.evaluate(async id=>{
      const start=performance.now();
      while(!(await projects26.get(id)).latest.auto){
        if(performance.now()-start>12000)throw Error('Autosave did not commit');
        await new Promise(resolve=>setTimeout(resolve,120));
      }
    },id);
    await page.reload();await ready();await page.waitForSelector('#splash',{state:'detached'});
    await page.click('#projectsTab');
    await page.waitForSelector('#resume29',{timeout:5000}).catch(async e=>{
      console.log(errors,await page.evaluate(async id=>[viewName,shouldRemember(),!!$('attention29'),(await projects26.get(id))?.latest?.auto,document.querySelector('#list')?.childElementCount],id));
      throw e;
    });await fits();
    await page.click('#resume29');
    await page.waitForFunction(()=>viewName==='studio'&&queue[index].file?.size&&v25.lyrics[0]?.text==='Restored');
    await page.click('#projectsTab');await page.click('#templates29');await page.click('#currentTemplate29');
    await page.fill('#templateName29','First style');await page.click('#storeTemplate29');
    await page.waitForSelector('[data-use29]');await fits();await page.click('[data-use29]');
    await page.waitForFunction(()=>viewName==='studio'&&v25.lyrics.length===0);
    await page.click('#projectsTab');await page.waitForSelector('[data-project="1"]');await fits();
    assert.equal(await page.evaluate(async id=>(await projects26.get(id)).latest.state.design.lyrics[0].text,id),'Restored');
    assert.deepEqual(errors,[]);
    console.log('Project autosave, restart, original source, templates and narrow layout passed');
  }finally{await page.close()}
};
