'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const text=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
function policy(){
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'drift-export28-'));
  try{
    fs.writeFileSync(path.join(cwd,'ExportPolicy.java'),text('android/ExportPolicy.java').replace(/^package .+;$/m,''));
    fs.writeFileSync(path.join(cwd,'Check.java'),[
      'class Check {',
      'static void ok(boolean test){if(!test)throw new AssertionError();}',
      'public static void main(String[] args){',
      'ExportPolicy p=new ExportPolicy();',
      'ok(!p.paused());p.sample(3,60,false);ok(p.paused()&&p.hot);',
      'p.sample(2,60,false);ok(p.hot);p.sample(1,60,false);ok(!p.paused());',
      'p.sample(0,10,false);ok(p.paused()&&p.low);p.sample(0,11,false);ok(p.paused());',
      'p.sample(0,11,true);ok(!p.paused());',
      'p.user=true;p.sample(4,60,false);p.sample(0,60,false);ok(p.paused());',
      'p.user=false;p.sample(0,-1,false);ok(!p.paused());',
      'ok(ExportPolicy.stale(600001,false,false));ok(!ExportPolicy.stale(50000,false,false));',
      'ok(!ExportPolicy.stale(600001,true,false));ok(ExportPolicy.stale(3600000,true,false));',
      '}}'
    ].join('\n'));
    execFileSync('javac',['-encoding','UTF-8','ExportPolicy.java','Check.java'],{cwd,stdio:'inherit'});
    execFileSync('java',['-cp','.','Check'],{cwd,stdio:'inherit'});
  }finally{
    for(const name of fs.readdirSync(cwd))fs.unlinkSync(path.join(cwd,name));
    fs.rmdirSync(cwd);
  }
}
(async()=>{
  policy();
  const manifest=text('android/AndroidManifest.xml'),service=text('android/ExportService.java');
  assert.match(manifest,/ExportService"[^>]+exported="false"[^>]+mediaProcessing/);
  assert.match(service,/onTimeout\(int /);assert.match(service,/PARTIAL_WAKE_LOCK/);
  assert.match(service,/START_NOT_STICKY/);assert.match(service,/FLAG_IMMUTABLE/);
  const probes=[],vmEnv=vm.createContext({window:{},hardwareMode:'auto',compactMemory:false,
    navigator:{},mobile:true,document:{addEventListener(){}},storage:null});
  vmEnv.VideoEncoder=vmEnv.window.VideoEncoder={isConfigSupported:async c=>{
    probes.push(c);return {supported:c.hardwareAcceleration==='prefer-hardware'&&c.codec.startsWith('avc1.4d')};
  }};
  vm.runInContext(text('ui/export27.js')+'\nthis.api=exports27',vmEnv);
  const config={codec:'avc1.420028',width:1280,height:720,framerate:30,bitrate:5500000};
  const selected=await vmEnv.api.encoder(config);
  assert.equal(selected.hardwareAcceleration,'prefer-hardware');
  assert.equal(selected.codec,'avc1.4d0028');
  const count=probes.length;await vmEnv.api.encoder(config);assert.equal(probes.length,count);
  assert.equal(vmEnv.api.pipeline(1280,720,'fast').depth,5);
  assert.equal(vmEnv.api.pipeline(1280,720,'efficient').depth,1);
  vmEnv.compactMemory=true;
  assert.equal(vmEnv.api.pipeline(3840,2160,'fast').depth,1);
  vmEnv.hardwareMode='software';assert.equal(await vmEnv.api.encoder(config),null);
  console.log('Export policy hysteresis, pause intent, watchdog and H.264 profile probing passed');
  if(process.argv.includes('--browser'))await mobile();
})().catch(e=>{console.error(e);process.exitCode=1});

// Private origin and disposable browser context. The entire bridge is local.
async function mobile(){
  const {chromium}=require('playwright-core');
  const options={headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']};
  let browser;
  try{
    try{browser=await chromium.launch(options)}
    catch(e){if(!e.message.includes("Executable doesn't exist"))throw e;browser=await chromium.launch({...options,channel:'msedge'})}
    const page=await browser.newPage({viewport:{width:360,height:780}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(16000);
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url()),file=path.resolve(__dirname,'../ui',path.basename(u.pathname));
      if(u.origin!=='https://drift.local'||!fs.existsSync(file))return route.abort();
      return route.fulfill({path:file});
    });
    await page.addInitScript(()=>{
      localStorage.setItem('drift.reduced','true');
      window.traffic=[];
      window.DriftHost={send(raw){
        const m=JSON.parse(raw);traffic.push(m);
        if(!m.id)return;
        queueMicrotask(()=>window.deliver({id:m.id,value:m.op==='exportStart'||m.op==='exportAccess'&&m.ask?true:null}));
      }};
    });
    await page.goto('https://drift.local/index.html');
    await page.waitForFunction(()=>!!deck.buf&&!restoringList);
    await page.evaluate(async()=>{
      format='mp4';exportDialog();
      if(traffic.find(m=>m.op==='exportAccess'&&m.ask))throw Error('Notification permission requested automatically');
      await $('notifyExport28').onclick();
      if(!traffic.some(m=>m.op==='exportAccess'&&m.ask))throw Error('Missing notification opt-in');
      $('fps').value='24';$('renderPolicy28').value='efficient';
      exports27.saveRecovery(queue[index],format);dialog.close();format='wav';exportDialog();
      $('resume28').click();
      if(format!=='mp4'||$('fps').value!=='24'||outputOptions().renderPolicy!=='efficient')throw Error('Recovery settings lost');
      if(dialog.scrollWidth>dialog.clientWidth+1)throw Error('Export overflow');
      let cancelled=false;
      locked=true;runningJob=exports27.begin('Fixture','MP4',1,14,()=>cancelled=true);
      const token=traffic.find(m=>m.op==='exportStart').token;
      window.driftExport28(token,'started','visible');
      report('Animating visuals',43);
      if(!traffic.some(m=>m.op==='exportProgress'&&m.percent===43&&m.phase===2))throw Error('Missing progress update');
      window.driftExport28('stale','cancel','');if(cancelled)throw Error('Stale action');
      window.driftExport28(token,'pause','Cooling down');
      let ran=false;const step=runningJob.step(()=>{}).then(()=>ran=true);
      await Promise.resolve();
      if(ran||!$('pauseJob').disabled)throw Error('Thermal pause');
      window.driftExport28(token,'pause','Paused');
      if($('pauseJob').disabled)throw Error('Manual pause lost after cooling');
      window.driftExport28(token,'resume','');await step;
      if(!ran||runningJob.paused)throw Error('Resume');
      $('pauseJob').click();
      if(!traffic.some(m=>m.op==='exportProgress'&&m.userPause===true))throw Error('Pause not sent');
      $('minimize27').click();
      window.driftExport28(token,'cancel','');
      if(!cancelled||runningJob.paused)throw Error('Background cancel');
      runningJob.stop('Canceled');locked=false;
      if(window.driftExport28||!traffic.some(m=>m.op==='exportStop'&&m.token===token))throw Error('Service cleanup');
    });
    assert.deepEqual(errors,[]);
    console.log('Simulated Android notifications, settings recovery, service actions and cleanup passed');
  }finally{await browser?.close()}
}
