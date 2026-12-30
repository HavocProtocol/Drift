'use strict';
// Pure-JS bridge and compositor exercise. No profile, player, browser or native app.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,'..','ui',f),'utf8');
const store=new Map(),frames=[],checks=[],sampled=[],encoded=[],source={decode:async()=>{}};
let stop=280,base=0,rewinds=0;
const env=vm.createContext({
  console,crypto:require('node:crypto').webcrypto,TextEncoder,Uint8Array,Blob,performance,
  navigator:{userAgent:'test'},account:null,hardwareMode:'auto',compactMemory:true,
  get:(k,v)=>store.get(k)??v,put:(k,v)=>store.set(k,v),native:true,shouldRemember:()=>true,
  active:()=>({speed:2}),motionOptions:()=>({look:{}}),visual:0,v25:{scenes:[],cuts:[],layers:[],lyrics:[]},
  projects26:{},renderStats:{},runningJob:null,format:'mp4',window:{},HTMLVideoElement:class {},
  document:{addEventListener(){},createElement:()=>({getContext(){return {}},toBlob:cb=>cb(new Blob(['test']))})},
  $:()=>({lastElementChild:source}),scenery:(c,w,h,t,b)=>frames.push([t,b]),
  sendMedia:async(op,bytes,codec)=>{assert.equal(op,'frame');encoded.push(codec);if(frames.length===stop)throw Error('fixture stopped')},
  request:async(op,m)=>{
    if(op==='resumeFrames')return base;
    if(op==='saveFrames'){checks.push(m.endFrame);base=m.endFrame;return true}
    if(op==='resetFrames'){rewinds++;base=0;return true}
    throw Error(op);
  }
});
(async()=>{
  vm.runInContext(read('export27.js')+'\nthis.exports27=exports27',env);
  vm.runInContext(read('motion.js').slice(read('motion.js').indexOf('async function renderVideo')),env);
  const api=env.exports27;
  const data=[new Float32Array(270000),new Float32Array(270000)];
  const buf={numberOfChannels:2,length:data[0].length,sampleRate:44100,getChannelData:i=>data[i]};
  const p={speed:2},track={name:'Test'},opt={fps:24,size:[240,240],start:6,end:30};
  const id=()=>api.identity(buf,p,'mp4',opt,track,()=>{});
  const key=await id();assert.match(key,/^[a-f0-9]{64}$/);
  assert.equal(key,await id());data[1][269999]=.6;assert.notEqual(key,await id());data[1][269999]=0;
  p.speed=1;assert.notEqual(key,await id());p.speed=2;
  opt.fps=60;assert.notEqual(key,await id());opt.fps=24;
  env.v25.lyrics.push({start:2,text:'Different'});assert.notEqual(key,await id());env.v25.lyrics=[];
  env.projects26.exportImage=image=>image.driftCover;
  env.projects26.fingerprint=async blob=>blob.text();
  const image={src:'blob:revoked',driftCover:new Blob(['cover A'])};
  env.v25.layers.push({kind:'image',image});const firstCover=await id();
  image.driftCover=new Blob(['cover B']);assert.notEqual(firstCover,await id());env.v25.layers=[];
  const guest=api.storage('renderQueue');env.account={space:'other'};assert.notEqual(guest,api.storage('renderQueue'));
  const render=()=>env.renderVideo({sample:t=>(sampled.push(t),t)},12,240,()=>{},()=>{},false,opt.size,track,{...opt,checkpoint:key});
  await assert.rejects(render,/fixture stopped/);
  assert.deepEqual(checks,[192]);frames.length=0;stop=0;await render();
  assert.deepEqual(checks,[192,288]);assert.equal(frames.length,96);
  assert.deepEqual(frames[0],[11,8]);assert.equal(frames.at(-1)[0],3+287/24);
  assert.equal(rewinds,0);assert.ok(encoded.every(x=>x==='mjpeg'));
  env.VideoFrame=class {close(){}};
  let attempts=0;
  env.window.VideoEncoder=env.VideoEncoder=class {
    static async isConfigSupported(config){return {supported:config.hardwareAcceleration==='prefer-hardware'}}
    configure(){attempts++}
    encode(){throw Error('Hardware stopped')}
    close(){}
  };
  base=0;await render();assert.equal(rewinds,1);assert.equal(attempts,1);
  await render();assert.equal(attempts,1,'Failed hardware was selected again');
  console.log('Export identity, scope, resume frame timing, interruption and hardware fallback passed');
  if(process.argv.includes('--journals'))journals();
  if(process.argv.includes('--browser'))await browserTest();
})().catch(e=>{console.error(e);process.exitCode=1});

// Optional isolated tests of the exact native storage implementations, with
// the .NET Framework compiler and a JDK, without WebView, APK or app profiles.
function journals(){
  const cwd=fs.mkdtempSync(path.resolve(__dirname,'../bin/frames27-'));
  function run(name,args){
    require('node:child_process').execFileSync(name,args,{cwd,stdio:'inherit'});
  }
  function source(file,marker){
    const data=fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
    return data.slice(data.indexOf(marker),data.indexOf('    FrameJournal journal;'));
  }
  try{
    fs.writeFileSync(path.join(cwd,'Test.java'),
      'import java.io.*; import java.util.*; class Test {\n'+source('android/Main.java','static final class FrameJournal')+`
    public static void main(String[] args)throws Exception{
      File file=new File("android.raw");
      FrameJournal j=new FrameJournal(file,24,480);
      try(RandomAccessFile data=j.open(()->false)){
        data.write(new byte[105000]);j.seal(data,192,()->false);
        data.write(new byte[260011]);j.seal(data,384,()->false);
        data.writeByte(5);
      }
      j=new FrameJournal(file,24,480);
      try(RandomAccessFile data=j.open(()->false)){
        if(j.end!=384||data.length()!=365011)throw new AssertionError();
        data.seek(105002);data.writeByte(77);
      }
      j=new FrameJournal(file,24,480);
      try(RandomAccessFile data=j.open(()->false)){
        if(j.end!=192||data.length()!=105000)throw new AssertionError();
        data.writeByte(3);j.seal(data,384,()->false);
        data.writeByte(6);j.seal(data,480,()->false);
        if(!j.complete(data))throw new AssertionError();
      }
    }
  }`);
    run('javac',['-encoding','UTF-8','Test.java']);run('java',['-cp','.','Test']);
    fs.writeFileSync(path.join(cwd,'Test.cs'),
      'using System; using System.IO; using System.Linq; class Test {\n'+source('Drift.cs','sealed class FrameJournal')+`
    static void Main(){
      var j=new FrameJournal("windows.raw",24,480);
      using(var data=j.Open(()=>false)){
        data.Write(new byte[105000],0,105000);j.Seal(data,192,()=>false);
        data.Write(new byte[260011],0,260011);j.Seal(data,384,()=>false);
        data.WriteByte(5);
      }
      j=new FrameJournal("windows.raw",24,480);
      using(var data=j.Open(()=>false)){
        if(j.End!=384||data.Length!=365011)throw new Exception();
        data.Position=105002;data.WriteByte(77);
      }
      j=new FrameJournal("windows.raw",24,480);
      using(var data=j.Open(()=>false)){
        if(j.End!=192||data.Length!=105000)throw new Exception();
        data.WriteByte(3);j.Seal(data,384,()=>false);
        data.WriteByte(6);j.Seal(data,480,()=>false);
        if(!j.Complete(data))throw new Exception();
      }
    }
  }`);
    run(path.join(process.env.windir,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),['/nologo','Test.cs']);
    run(path.join(cwd,'Test.exe'),[]);
    console.log('Android JVM and Windows .NET frame journals passed tail truncation, corruption recovery and completion');
  }finally{
    for(const name of fs.readdirSync(cwd))fs.unlinkSync(path.join(cwd,name));
    fs.rmdirSync(cwd);
  }
}

async function browserTest(){
  const {chromium}=require('playwright-core');
  const options={headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']};
  let browser;
  try{
    try{browser=await chromium.launch(options)}
    catch(e){if(!e.message.includes("Executable doesn't exist"))throw e;browser=await chromium.launch({...options,channel:'msedge'})}
    for(const mobile of [false,true]){
      const page=await browser.newPage({viewport:{width:mobile?390:1280,height:820}});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
      await page.route('**/*',async route=>{
        const u=new URL(route.request().url()),file=path.resolve(__dirname,'../ui',path.basename(u.pathname));
        if(u.origin!=='https://drift.local'||!fs.existsSync(file))return route.abort();
        await route.fulfill({path:file});
      });
      await page.addInitScript(mobile=>{
        localStorage.setItem('drift.reduced','true');
        let receive;
        function handle({id,op}){
          const reply={id,value:op==='freeSpace'?1e10:['target','finish','batchBegin','batchEnd'].includes(op)?true:null};
          const send=()=>mobile?window.deliver(reply):receive({data:reply});
          if(op==='pcm'&&!window.releaseBlock)window.releaseBlock=send;
          else queueMicrotask(send);
        }
        if(mobile)window.DriftHost={send:s=>handle(JSON.parse(s))};
        else{
          window.chrome??={};window.chrome.webview={postMessage:handle,addEventListener:(n,fn)=>{if(n==='message')receive=fn}};
        }
      },mobile);
      await page.goto('https://drift.local/index.html');
      await page.waitForFunction(()=>!!deck.buf&&!restoringList);
      await page.evaluate(()=>{
        format='mp4';exportDialog();
        $('fps').value='24';$('profileName27').value='Reusable';$('profileSave27').click();
        inner.querySelector('[data-kind=wav]').click();inner.querySelector('[data-apply27]').click();
        if(format!=='mp4'||$('fps').value!=='24'||dialog.scrollWidth>dialog.clientWidth+1)throw Error('Profile failed');
        inner.querySelector('[data-kind=wav]').click();$('toSec').value='0.24';
        window.rendered=$('render').onclick();
      });
      await page.waitForFunction(()=>!!window.releaseBlock);
      await page.click('#minimize27');await page.click('#soundsTab');
      await page.evaluate(()=>{
        const paramsBefore=JSON.stringify(active());inner.ownerDocument.querySelector('[data-i]').click();
        if(!locked||viewName!=='sounds'||dialog.open||JSON.stringify(active())!==paramsBefore)throw Error('Editing lock failed');
      });
      await page.click('#exportPill27');
      await page.evaluate(async()=>{
        window.releaseBlock();await window.rendered;
        if(locked||runningJob||$('exportPill27')||get('exportHistory',[])[0]?.outcome!=='Saved')throw Error('Manager cleanup failed');
        dialog.close();
        const calls=[],stored=new Set();let failed=false;
        request=async(op,m)=>{
          calls.push(op);
          if(op==='finish'){
            if(stored.size===1&&!failed){failed=true;throw Error('Interrupted')}
            stored.add(m.file);
          }
          if(op==='resumeExport')return stored.has(m.file);
          if(op==='freeSpace')return 1e9;
          return true;
        };
        saveJobs([1,2,3].map(id=>({id,kind:'wav',sources:[{name:queue[index].name,index}],options:{start:0,end:.24,size:null,videoKbps:0,audioKbps:0},fields:{}})));
        renderQueue();inner.querySelector('[data-select27="2"]').click();inner.querySelector('[data-down27="0"]').click();
        await $('runAll').onclick();
        if(!failed||jobs()[0].id!==2||!jobs()[0].done?.[0])throw Error('Missing checkpoint');
        inner.querySelector('[data-select27="2"]').click();await $('runAll').onclick();
        if(jobs().length!==1||jobs()[0].id!==3||calls.filter(k=>k==='finish').length!==3||stored.size!==2)throw Error('Queue replayed a completed or unselected output');
        account={space:'test'};
        if(jobs().length||exports27.history())throw Error('Cross-account history');
      });
      assert.deepEqual(errors,[]);await page.close();
      console.log((mobile?'Android':'Windows')+' simulated bridge profiles, background lock, history and selected queue restart passed');
    }
  }finally{await browser?.close()}
}
