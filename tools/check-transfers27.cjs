// Exercise the shared workspace code without a browser or a real user profile.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),vm=require('node:vm');
function fixture(){
  const store=new Map(),user={space:'a'.repeat(32),home:true,pending:[],docs:[]};
  const context=vm.createContext({crypto:require('node:crypto').webcrypto,window:{},account:user,
    get:(k,d)=>store.get(k)??d,put:(k,v)=>store.set(k,structuredClone(v)),queueHome(){},setInterval(){},
    document:{addEventListener(){}},viewName:'studio'});
  vm.runInContext(readFileSync(join(__dirname,'../ui/workspace.js'),'utf8'),context);
  return {user,context};
}
test('keeping both preserves the remote revision and saves the full pending edit under a new ID',async()=>{
  const {user,context}=fixture();
  const id='b'.repeat(32),value={name:'Studio',p:{speed:1.2}};
  user.docs.push({id,kind:'project',rev:2,value:{name:'Phone',p:{speed:1}}});
  user.pending.push(user.conflict={op:'save',id,kind:'project',rev:1,value});
  await context.keepBoth(user,user.conflict);
  assert.equal(user.docs[0].value.name,'Phone');
  assert.equal(user.pending.length,1);
  const saved=user.pending[0];
  assert.notEqual(saved.id,id);assert.match(saved.id,/^[a-f0-9]{32}$/);
  assert.equal(saved.rev,0);assert.equal(saved.value.p.speed,1.2);
  assert.equal(user.conflict,null);
  user.pending=[];context.initWorkspace(user);assert.equal(user.pending[0].id,saved.id);
  const other={home:true,space:'c'.repeat(32)};context.initWorkspace(other);
  assert.equal(other.pending.length,0);
});
test('offline and online listings merge by ID without hiding local playback or resurrecting deletions',()=>{
  const {context,user}=fixture();
  user.deleted=['gone'];
  user.transfers={online:[{file:'a'},{file:'b'},{file:'gone'}]};
  const list=context.transferItems(user,[{file:'a',name:'local'}]);
  assert.equal(list.length,2);
  assert.equal(list[0].name,'local');assert.ok(!list[0].remoteOnly);
  assert.equal(list[1].file,'b');assert.ok(list[1].remoteOnly);
});
test('Wi-Fi pause is scoped to the current account',()=>{
  const {context,user}=fixture();
  user.transfers={paused:true};
  assert.equal(context.window.driftWifiPaused(),true);
  context.account=null;assert.equal(context.window.driftWifiPaused(),false);
});
test('the online-only mix stays visible while its offline copy waits for connectivity',()=>{
  const {context,user}=fixture();
  user.deleted=[];
  user.transfers={online:[{file:'a',name:'Mix'}],restoring:['a']};
  const [row]=context.transferItems(user,[]);
  assert.equal(row.name,'Mix');assert.equal(row.restoring,true);
  assert.equal(context.onlinePreference(user,row),false);
});
test('an edit that fails to copy leaves the original queued revision intact',async()=>{
  const {context,user}=fixture();
  context.request=async()=>{throw Error('Storage full')};
  user.pending.push(user.conflict={op:'save',id:'d'.repeat(32)+'.mp3',kind:'mix',rev:4,value:{name:'Edit'}});
  await assert.rejects(context.keepBoth(user,user.conflict),/Storage full/);
  assert.equal(user.pending[0],user.conflict);
  assert.equal(user.pending[0].rev,4);
});

// Compile the real Windows transfer code against a headless, local-only fixture.
// Avoid initializing the desktop app, its stored account or a WebView profile.
test('Windows resumes both directions, reuses bytes and releases only verified local copies',
  {skip:process.platform!=='win32'},async t=>{
  const fs=require('node:fs'),{execFile}=require('node:child_process'),run=require('node:util').promisify(execFile);
  const {createService}=await import('../server/server.mjs');
  const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'drift-transfer27-'));
  const service=createService({directory:join(root,'server'),origin:'https://fixture.invalid',
    applicationId:'10000000000000000',adminKey:crypto.randomUUID(),authorize:async id=>({
      application:{id:'10000000000000000'},user:{id:'10000000000000001',username:'qa'},scopes:['identify'],
      expires:new Date(Date.now()+3600000).toISOString()
    })});
  t.after(async()=>{
    if(service.listening){const closed=require('node:events').once(service,'close');service.close();service.closeAllConnections();await closed}
    fs.rmSync(root,{recursive:true,force:true});
  });
  const lib=readFileSync(join(__dirname,'../Library.cs'),'utf8'),source=join(root,'Fixture.cs');
  const entry=lib.slice(lib.indexOf('class Entry{'),lib.indexOf('partial class Studio'));
  const library=lib.slice(lib.indexOf('static Entry[] ReadList'),lib.indexOf('string Stage('));
  fs.writeFileSync(source,`
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
${entry}
class MessageData {public string name,data,file;public bool enabled;}
partial class Studio{
  ${library}
  string identity=new string('a',64),root;
  class Session{public long until;}
  Session loginState;
  Task RenewLogin(){throw new Exception();}
  void ForgetLogin(){throw new Exception();}
  bool IsHandleCreated=false,closing=false;
  void BeginInvoke(Action a){}
  void Send(object o){}
  static string Hex(byte[] bytes){return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();}
  static string TempName(string ext){return Guid.NewGuid().ToString("N")+"."+ext;}
  string Vault(){return root;}
  static long NowMs(){return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();}
  static void Delete(string path){File.Delete(path);}
  static void Main(string[] args){
    var s=new Studio{root=args[0],homeBearer="fixture"};
    if(!args[1].StartsWith("http://127.0.0.1:"))throw new Exception();
    if(args[2]!="pass")s.HomeTransfers(new MessageData{name=s.identity.Substring(0,32),data=args[2],file=args[3]}).Wait();
    if(args[2]=="prepare")return;
    Console.WriteLine(s.RunHome(args[1],"fixture",s.root,()=>true));
  }
}`);
  await run('pwsh',['-NoProfile','-Command',
    "$z=[IO.Compression.ZipFile]::Open('fixture.zip','Create');$w=[IO.StreamWriter]::new($z.CreateEntry('ui/home-origin.txt').Open());$w.Write('disabled');$w.Dispose();$z.Dispose()"],{cwd:root,windowsHide:true});
  const exe=join(root,'Fixture.exe');
  await run(join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),
    ['/nologo','/target:exe','/out:'+exe,'/resource:fixture.zip,Drift.zip',
      '/r:System.dll,System.Core.dll,System.Web.Extensions.dll,System.IO.Compression.dll',
      source,join(__dirname,'../Home.cs')],{cwd:root,windowsHide:true});
  const media=readFileSync(join(__dirname,'../ui/demo.mp3')).subarray(0,64000);
  const file='1'.repeat(32)+'.mp3',other='2'.repeat(32)+'.mp3';
  const meta={file,name:'test',format:'mp3',created:1,seconds:1,visual:1,size:media.length};
  const sender=join(root,'sender'),receiver=join(root,'receiver');
  for(const d of [sender,receiver])fs.mkdirSync(d);
  for(const n of [file,other]){
    fs.writeFileSync(join(sender,n),media);
    fs.writeFileSync(join(sender,n+'.meta'),JSON.stringify({...meta,file:n,created:n===file?2:1}));
  }
  fs.writeFileSync(join(receiver,file+'.download'),media.subarray(0,16000));
  service.listen(0,'127.0.0.1');await require('node:events').once(service,'listening');
  const base='http://127.0.0.1:'+service.address().port;
  const {session}=await (await fetch(base+'/v1/session',{method:'POST',headers:{Authorization:'Bearer fixture'}})).json();
  const seed=await fetch(base+'/v1/items/'+file,{method:'PUT',headers:{Authorization:'Bearer '+session,
    'X-Drift-Size':'64000','X-Drift-Offset':'0','X-Drift-Meta':Buffer.from(JSON.stringify(meta)).toString('base64'),
    'X-Drift-SHA256':require('node:crypto').createHash('sha256').update(media).digest('hex')},body:media.subarray(0,8000)});
  assert.equal(seed.status,202);
  const uploads=[],downloads=[];
  service.on('request',req=>{
    if(req.method==='PUT')uploads.push([req.headers['x-drift-offset'],req.headers['content-length']]);
    if(req.method==='GET'&&req.url.startsWith('/v1/items/'))downloads.push(req.headers.range);
  });
  const sync=(dir,action='pass')=>run(exe,[dir,base,action,file],{cwd:root,windowsHide:true,timeout:30000});
  await sync(sender,'prepare');
  const queued=JSON.parse(readFileSync(join(sender,'.transfers.json'),'utf8'));
  assert.equal(queued.rows[file].state,'queued');
  assert.equal(queued.rows[other].state,'queued');
  assert.deepEqual(uploads,[]);
  await sync(sender);
  assert.deepEqual(uploads,[['8000','56000'],['0','0']]);
  await sync(receiver);
  assert.deepEqual(downloads,['bytes=16000-']);
  assert.deepEqual(readFileSync(join(receiver,other)),media);
  await sync(receiver,'online');
  assert.equal(fs.existsSync(join(receiver,file)),false);
  await sync(receiver);
  assert.equal(fs.existsSync(join(receiver,file)),false);
  await sync(receiver,'offline');
  assert.deepEqual(readFileSync(join(receiver,file)),media);
  const history=JSON.parse(readFileSync(join(receiver,'.transfers.json'),'utf8'));
  assert.equal(history.rows[file].state,'complete');
  assert.equal(history.rows[file].done,64000);
});
