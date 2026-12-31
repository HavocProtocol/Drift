// Run the portable file and version helpers without a browser, profile or server.
const assert=require('node:assert/strict');
if(require.main===module){
  const {test}=require('node:test');
  const fs=require('node:fs'),vm=require('node:vm');
  const ctx=vm.createContext({
    Blob,crypto,Uint8Array,TextEncoder,structuredClone,setInterval(){},document:{addEventListener(){}},
    account:null,randomId:()=>crypto.randomUUID().replaceAll('-',''),
    presetFile:json=>JSON.parse(json),cleanLook:x=>x,atmospheres26:{off:0},style25:{base:0}
  });
  const p=vm.runInContext(fs.readFileSync(require.resolve('../ui/projects.js'),'utf8')+'\nprojects26',ctx);
  const key='a'.repeat(32),data=new Blob(['abc'],{type:'audio/mpeg'});
  const state={tracks:[{asset:key,name:'song',format:'mp3'}],visual:0,enabled:true,particles:true,reactive:true,spectrum:true,dancer:true,
    format:'mp3',p:{speed:1},design:{layers:[],lyrics:[],scenes:[],cuts:[],period:1,lyricSize:4,lyricY:5,fade:0,atmosphere:'off',style:'base'}};
  const d={files:{[key]:{data,kind:'audio'}},latest:{state},versions:[],name:'Song',folder:'Test'};
  test('portable manifest has no originals or paths and only identical files match',async()=>{
    const lean=await p.pack(d,false),full=await p.pack(d,true);
    const copy=await p.unpack(lean),record=copy.files[key];
    assert.equal(record.data,null);
    assert.ok(full.size-lean.size>=data.size);
    assert.equal(await p.matches(record,data),true);
    assert.equal(await p.matches(record,new Blob(['abd'])),false);
    assert.equal(await p.matches({kind:'audio'},data),false);
    assert.equal((await p.unpack(full)).files[key].data.size,3);
    assert.equal(await p.fingerprint(new Blob(['abc'])),await p.fingerprint(data));
    assert.notEqual(await p.fingerprint(new Blob([new Uint8Array(1048576),'a'])),await p.fingerprint(new Blob([new Uint8Array(1048576),'b'])));
  });
  test('project storage counts each asset once and diffs flag equal-length edits',()=>{
    const copy=structuredClone(d),prev=structuredClone(state),second='b'.repeat(32);
    copy.versions.push({state:prev});
    copy.files[second]={kind:'image',data:new Blob(['01234'])};
    prev.background=second;prev.p.speed=.7;prev.design.lyrics=[{text:'Old',start:0,end:1}];
    copy.latest.state.design.lyrics=[{text:'New',start:0,end:1}];
    const use=p.storage(copy);
    assert.equal(use.total,8);assert.equal(use.current,3);assert.equal(use.history,5);
    assert.equal(use.missing,0);
    const delta=p.differences(prev,copy.latest.state).join(' ');
    assert.match(delta,/speed/i);assert.match(delta,/lyrics/i);
    assert.equal(p.differences(prev,prev).length,0);
    copy.files[key].data=null;
    assert.equal(p.storage(copy).missing,1);
  });
  test('folder scan skips a wrong same-name source, keeps verified matches and honors cancel',async()=>{
    const v=await p.unpack(await p.pack(d,false));
    const name='SONG',wrong={name,file:new Blob(['bad'])},renamed={name:'Other',file:data},right={name,file:data};
    assert.deepEqual(Object.keys(await p.folderMatches(v,v.latest,[wrong,renamed],()=>true)),[]);
    const found=await p.folderMatches(v,v.latest,[wrong,right],()=>true);
    assert.equal(found[key],data);
    assert.equal(await p.folderMatches(v,v.latest,[right],()=>false),null);
    delete v.files[key].sum;
    assert.deepEqual(Object.keys(await p.folderMatches(v,v.latest,[right],()=>true)),[]);
  });
  test('same-ID replacements preserve earlier media and omitted originals relink by content',async()=>{
    const prior=await p.unpack(await p.pack(d,true));prior.rev=3;
    const lean=await p.unpack(await p.pack(d,false));
    await p.preserveVersions(structuredClone(prior),lean);
    assert.equal(await lean.files[key].data.text(),'abc');
    assert.equal(lean.versions[0].rev,3);
    const other=structuredClone(d);other.files[key]={kind:'audio',data:new Blob(['xyz'])};
    const updated=await p.unpack(await p.pack(other,true));
    await p.preserveVersions(structuredClone(prior),updated);
    const original=updated.versions[0].state.tracks[0].asset;
    assert.notEqual(original,key);
    assert.equal(await updated.files[original].data.text(),'abc');
    assert.equal(await updated.files[key].data.text(),'xyz');
    const missing=await p.unpack(await p.pack(other,false));
    await p.preserveVersions(structuredClone(prior),missing);
    assert.equal(missing.files[key].data,null);
    const full=await p.pack(d,true);
    await assert.rejects(p.unpack(new Blob([full.slice(0,-1),'!'])),/Damaged/);
  });
}

// Called only by check-ui.cjs --27 with its existing isolated Chromium instance.
module.exports.browser=async(browser,url)=>{
  const page=await browser.newPage({viewport:{width:360,height:780}}),errors=[];
  const origin=new URL(url).origin;
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(30000);
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const fits=async()=>assert.ok(await page.evaluate(()=>inner.scrollWidth<=inner.clientWidth+2),'Narrow dialog overflow');
  try{
    await page.addInitScript(()=>localStorage.setItem('drift.reduced','true'));
    await page.goto(url);await page.waitForFunction(()=>window.document.getElementById('play')&&deck.buf&&!restoringList);
    await page.evaluate(async()=>{
      // No native session. Synthetic data only, and the mock accepts only the
      // specific feedback actions exercised on this disposable page.
      signInServer='https://home.test';queueHome=()=>{};
      account={name:'QA',space:'d'.repeat(32),home:signInServer,hubVersion:1,communityVersion:2,studioVersion:1};
      initWorkspace(account);
      const notes=[],profile={id:'a'.repeat(32),creator:'a'.repeat(32),name:'Lilac',author:'Lilac',kind:'profile',followers:5,genre:'Ambient',likes:0};
      request=async(op,{data}={})=>{
        if(op==='discordInvite'){window.qaInvite=data;return true}
        if(op!=='workspace'||!data.startsWith('#'))throw Error('Unexpected operation');
        const c=JSON.parse(data.slice(1));
        if(c.action==='feed')return {posts:[profile],reactions:[],mine:[],history:[{name:'Old',status:'removed',kind:'template',reason:'Test reason',at:1}]};
        if(c.action==='creator')return {profile,posts:[]};
        if(c.action==='feedback')return {notes,name:'Mix',host:false,rev:1,maxMs:10000};
        if(c.action==='note'){notes.push({...c,id:'e'.repeat(32),at:1,mine:true,message:c.text});return {ok:true}}
        if(c.action==='resolve'){notes[0].done=c.done;return {ok:true}}
        throw Error('Unexpected action');
      };
      const media=new File([await (await fetch('demo.mp3')).blob()],'Local.mp3',{type:'audio/mpeg'});
      queue.push(fileTrack(media));await loadTrack(queue.length-1);
      const doc=await projects26.save('Original');
      v25.lyrics=lyrics25('[00:00.00] New');
      const next=await projects26.save('Second','Local',doc.id);
      account.sharedProjects=[doc.id];
      window.qaDoc={...next,rev:1,cloud:true};projects26.details(window.qaDoc);
    });
    await page.click('#portable27 summary');await page.waitForSelector('#share26:enabled');
    assert.match(await page.innerText('#contents27'),/Omitted/);
    await page.check('#bundle26');await page.waitForSelector('#share26:enabled');
    assert.match(await page.innerText('#contents27'),/Ready to open/);await fits();
    await page.getByText('Version history (1)',{exact:true}).click();await page.click('[data-version="0"]');
    assert.match(await page.innerText('#changes27'),/Lyrics/);await fits();
    await page.click('#restoreCopy27');await page.waitForFunction(()=>document.querySelector('#inner h2')?.textContent.includes('Restored'));
    await page.evaluate(()=>projects26.details(window.qaDoc));
    await page.getByText('Drift Home · On',{exact:true}).click();await page.click('#projectNotes27');
    await page.fill('#seconds27','1.5');await page.selectOption('#kind27','suggestion');
    await page.fill('#message27','<b>Fade here</b>');await page.click('#send27');
    await page.waitForSelector('#seek270');assert.match(await page.innerText('.notes27'),/0:01.500/);
    assert.equal(await page.locator('.notes27 b').count(),0);await fits();
    await page.click('#done270');await page.getByText('Resolved',{exact:true}).waitFor();
    await page.evaluate(()=>profile());await page.click('#public26');await page.waitForSelector('#creator270');
    const invite=await page.locator('meta[name="discord-invite"]').getAttribute('content');
    const configured=/^https:\/\/discord\.gg\/[A-Za-z0-9-]{2,64}$/.test(invite);
    assert.equal(await page.locator('#discordInvite27').count(),configured?1:0);
    if(configured){
      await page.click('#discordInvite27');
      assert.equal(await page.evaluate(()=>window.qaInvite),invite);
    }
    await page.click('#creator270');await page.waitForSelector('#discover27');
    assert.match(await page.innerText('#results26'),/5 followers/);await fits();
    await page.getByText('Submission history · 1',{exact:true}).click();
    await page.getByText('Test reason',{exact:true}).waitFor();
    await page.getByText('Mix feedback',{exact:true}).click();
    await page.fill('#mixLink27','https://home.test/share/'+'a'.repeat(32));await page.click('#mixFeedback27');
    await page.waitForSelector('#message27');assert.equal(await page.locator('#mark27').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Project preview, local restore copy, private feedback, creator profile and history passed at 360 px');
  }finally{await page.close()}
};
