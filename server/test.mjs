// No connection to Discord, local profiles, or production server.
import {otp} from './features.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createService,createReadinessServer,checkClientListener,prepareHomedroid,runtimeSettings} from './server.mjs';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
const applicationId=/name="discord-application-id" content="(\d+)"/.exec(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'))[1];
const media=readFileSync(new URL('../ui/demo.mp3',import.meta.url)).subarray(0,65536);
const one="100000000000000001",two="100000000000000002";
const hex=bytes=>createHash('sha256').update(bytes).digest('hex');
const secret=()=>randomBytes(32).toString('hex');

test('old Homedroid activation is explicit, verifier-only and scoped to one installation',t=>{
  const dir=mkdtempSync(path.join(tmpdir(),'drift-hd-config-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const old={DRIFT_ORIGIN:'https://drift.test:8443',DRIFT_DATA_DIR:dir,NODE_ENV:'production'};
  const admin=secret();
  const fresh={...old,DRIFT_ADMIN_KEY_SHA256:hex(admin),DRIFT_CLIENT_PORT:'18092',OTHER:secret()};
  assert.equal(runtimeSettings(old,true,dir).staging,true);
  assert.throws(()=>prepareHomedroid(old,dir),/verifier/);
  assert.throws(()=>prepareHomedroid({...fresh,DRIFT_ADMIN_KEY:admin},dir),/verifier/);
  prepareHomedroid(fresh,dir);
  const file=readFileSync(path.join(dir,'.drift-runtime.json'),'utf8');
  assert.ok(!file.includes(admin)&&!file.includes(fresh.OTHER));
  const cfg=runtimeSettings(old,true,dir);
  assert.equal(cfg.staging,false);
  assert.ok(cfg.env.DRIFT_ADMIN_KEY_SHA256===hex(admin));
  assert.equal(cfg.env.DRIFT_CLIENT_PORT,'18092');
  assert.equal(runtimeSettings(fresh,true,dir).staging,true);
  assert.equal(runtimeSettings({...old,NODE_ENV:'test'},true,dir).staging,true);
  assert.equal(runtimeSettings(old,false,dir).env.DRIFT_ADMIN_KEY_SHA256,undefined);
  assert.throws(()=>runtimeSettings({...old,DRIFT_ORIGIN:'https://new.test'},true,dir),/settings changed/);
});

test('verified sign-ins appear once on the private dashboard without a library request',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'drift-home-client-'));
  const adminKey=secret(),discord=secret(),origin='https://drift.test:8443';
  let username='test',time=Date.now();
  const server=createService({directory,adminKey,origin,applicationId,enableClientApi:true,now:()=>time,
    authorize:async value=>value===discord?{application:{id:applicationId},scopes:['identify'],
      user:{id:one,username},expires:new Date(time+600000).toISOString()}:null});
  const app=server.clientApi;
  t.after(async()=>{
    for(const s of [app,server])if(s?.listening){s.close();s.closeAllConnections();await once(s,'close')}
    rmSync(directory,{recursive:true,force:true});
  });
  assert.ok(app);
  for(const s of [app,server]){s.listen(0,'127.0.0.1');await once(s,'listening')}
  await checkClientListener(app);
  await assert.rejects(checkClientListener(server),/Client listener check failed/);
  const request=async (s,method,route,status,key,from,confirmation)=>{
    const headers={};if(confirmation)headers['X-Drift-Confirm']=confirmation;if(key)headers.Authorization='Bearer '+key;if(from)headers.Origin=from;
    const res=await fetch('http://127.0.0.1:'+s.address().port+route,{method,headers});
    assert.equal(res.status,status,method+' '+route);return res.json();
  };
  const admin=(await request(server,'POST','/admin/session',200,adminKey,origin)).session;
  for(const path of ['/','/admin.js','/admin.css','/admin/accounts','/admin/session','/admin/storage/0'])
    await request(app,'GET',path,404,admin);
  await request(app,'POST','/admin/session',404,adminKey);
  await request(app,'POST','/admin/accounts/'+one+'/premium',404,admin);
  await request(app,'GET','/healthz',200);
  await request(app,'GET','/v1/items',401);
  await request(app,'POST','/v1/session',403,discord,origin);
  await request(app,'POST','/v1/session',401,secret());
  assert.equal((await request(server,'GET','/admin/accounts',200,admin)).accounts.length,0);
  // A sign-in opens and immediately closes a session, without touching /v1/items.
  const register=async()=>{
    const {session}=await request(app,'POST','/v1/session',200,discord);
    await request(app,'DELETE','/v1/session',200,session);
    return (await request(server,'GET','/admin/accounts',200,admin)).accounts;
  };
  const first={id:one,name:username,plan:'free',joined:time,seen:time,mixes:0,bytes:0};
  assert.deepEqual(await register(),[first]);
  await request(server,'POST','/admin/accounts/'+one+'/premium',403,admin,origin);
  await request(server,'POST','/admin/accounts/'+one+'/premium',200,admin,origin,adminKey);
  username='renamed';time+=30000;
  assert.deepEqual(await register(),[{...first,name:username,seen:time,plan:'premium'}]);
  const session=(await request(app,'POST','/v1/session',200,discord)).session;
  await request(app,'GET','/v1/items',401,admin);
  await request(server,'GET','/v1/items',401,session);
  await request(app,'GET','/v1/items',200,session);
  const file='1'.repeat(32)+'.mp3', route='/v1/items/'+file;
  const meta={file,format:'mp3',name:'Small fixture',created:Date.now(),seconds:1,visual:0,size:media.length};
  const target='http://127.0.0.1:'+app.address().port+route;
  const headers={Authorization:'Bearer '+session,'X-Drift-SHA256':hex(media),'X-Drift-Meta':Buffer.from(JSON.stringify(meta)).toString('base64')};
  const put=await fetch(target,{method:'PUT',headers,body:media});
  assert.equal(put.status,201);await put.arrayBuffer();
  const download=await fetch(target,{headers:{Authorization:'Bearer '+session}});
  assert.equal(download.status,200);assert.equal(hex(Buffer.from(await download.arrayBuffer())),hex(media));
  await request(app,'DELETE','/v1/session',200,session);
  await request(app,'GET','/v1/items',401,session);
});

test('readiness mode only answers health checks and leaves production storage untouched',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'drift-home-ready-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const server=createReadinessServer(directory);
  try{
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port;
    const check=await fetch(base+'/healthz');
    assert.equal(check.status,200);assert.deepEqual(await check.json(),{status:'setup'});
    for(const route of ['/','/admin/accounts','/v1/items','/admin/session','/v1/session']){
      const response=await fetch(base+route,{method:route.endsWith('session')?'POST':'GET'});
      assert.equal(response.status,503);await response.text();
    }
    assert.equal(existsSync(path.join(directory,'drift.sqlite')),false);
  }finally{server.close();server.closeAllConnections();await once(server,'close')}
});

test('offline admin verifier authenticates only the original key',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'drift-home-admin-'));
  const key=secret(), digest=hex(key), origin='https://drift.test:8443';
  const opts={directory,origin,applicationId};
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  for(const invalid of [{},{adminKeySha256:'xx'},{adminKeySha256:digest,adminKey:key}]){
    assert.throws(()=>createService({...opts,...invalid}),/DRIFT_ADMIN/);
  }
  const server=createService({...opts,adminKeySha256:digest});
  assert.equal(server.clientApi,undefined);
  try{
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const login=async (token,from=origin)=>{
      const res=await fetch('http://127.0.0.1:'+server.address().port+'/admin/session',{
        method:'POST',headers:{Authorization:'Bearer '+token,Origin:from}});
      await res.arrayBuffer();return res.status;
    };
    assert.equal(await login(digest),401);
    assert.equal(await login(secret()),401);
    assert.equal(await login(key,'https://wrong.test'),403);
    assert.equal(await login(key),200);
  }finally{server.close();server.closeAllConnections();await once(server,'close')}
});

test('authorized accounts, copy-only sync, quota, plans, isolation and restart',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'drift-home-test-'));
  const adminKey=secret(),client1=secret(),client2=secret(),bad=secret(),wrongScope=secret(),expired=secret();
  let time=Date.now(),server,url;
  const start=async()=>{
    server=createService({origin:'https://drift.test',directory,adminKey,applicationId,quota:media.length*2,maximum:media.length,now:()=>time,
      authorize:async token=>({application:{id:token===bad?'0':applicationId},
        user:{id:token===client1?one:two,username:token===client1?'one':'two'},
        scopes:[token===wrongScope?'email':'identify'],expires:new Date(time+(token===expired?-1:7200000)).toISOString()})});
    server.listen(0,'127.0.0.1');await once(server,'listening');
    url='http://127.0.0.1:'+server.address().port;
  };
  const close=async()=>{server.close();server.closeAllConnections();await once(server,'close')};
  t.after(async()=>{if(server?.listening)await close();rmSync(directory,{recursive:true,force:true})});
  await start();
  async function req(route,key,code=200,method='GET',body,headers={}){
    if(key)headers.Authorization='Bearer '+key;
    const r=await fetch(url+route,{method,headers,body});
    assert.equal(r.status,code,route+' HTTP '+r.status);
    return r;
  }
  const session=async (token,admin=false)=>(await(await req(admin?'/admin/session':'/v1/session',token,200,'POST')).json()).session;
  await req('/healthz');
  await req('/admin/accounts',null,401);
  await req('/admin/session',secret(),401,'POST');
  for(const tok of [bad,wrongScope,expired])await req('/v1/session',tok,401,'POST');
  const key=await session(adminKey,true);
  const stats=async auth=>(await(await req('/admin/accounts',auth)).json()).accounts;
  assert.equal((await stats(key)).length,0);
  const a=await session(client1),b=await session(client2);
  await req('/admin/accounts',a,401);
  await req('/v1/items',key,401);
  await req('/v1/items',a,403,'GET',undefined,{Origin:'https://other.test'});
  await req('/v1/items/not-a-mix',a,404);
  const name=n=>String(n).repeat(32)+'.mp3';
  const items=async auth=>(await(await req('/v1/items',auth)).json()).items;
  const put=async(auth,id,data,status,digest=hex(data))=>{
    const meta={file:name(id),format:'mp3',name:'Short QA mix 🎧',created:time,seconds:1,visual:2,size:data.length};
    const r=await req('/v1/items/'+name(id),auth,status,'PUT',data,{
      'X-Drift-SHA256':digest,'X-Drift-Meta':Buffer.from(JSON.stringify(meta)).toString('base64')
    });
    return r.json();
  };
  await put(a,1,media,400,'0'.repeat(64));
  await put(a,1,Buffer.alloc(12),400);
  await put(a,1,Buffer.alloc(media.length+1),413);
  assert.equal((await items(a)).length,0);
  const before=await (await req('/admin/accounts',key)).json();
  assert.equal(before.revision,0);assert.ok(before.free>0);
  await req('/admin/storage/0',a,401);
  const notice=req('/admin/storage/0',key);
  const saved=await put(a,1,media,201);
  assert.ok(saved.added);assert.equal(saved.bytes,media.length);
  assert.deepEqual(await (await notice).json(),{changed:true});
  assert.equal((await put(a,1,media,200)).added,false);
  const after=await (await req('/admin/accounts',key)).json();
  assert.equal(after.revision,1);
  assert.equal(after.accounts.find(r=>r.id===one).bytes,media.length);
  await put(a,1,media.subarray(0,1500),409);
  await req('/v1/items/'+name(1),b,404);
  await put(b,1,media.subarray(0,4000),201);
  const phone=await session(client1);
  const down=await req('/v1/items/'+name(1),phone);
  assert.ok(media.equals(Buffer.from(await down.arrayBuffer())));
  await put(phone,2,media,201);
  assert.equal((await items(a)).length,2);
  assert.equal((await items(b)).length,1);
  await put(phone,3,media,413);
  const details=await stats(key);
  assert.equal(details.length,2);
  assert.equal(details.find(r=>r.id===one).bytes,media.length*2);
  assert.ok(!JSON.stringify(details).includes('Short QA'));
  await req('/admin/accounts/'+one+'/premium',a,401,'POST');
  await req('/admin/accounts/'+one+'/premium',key,200,'POST',undefined,{'X-Drift-Confirm':adminKey});
  await req('/v1/session',phone,200,'DELETE');
  await req('/v1/items',phone,401);
  time+=3600001;
  await req('/admin/accounts',key,401);
  await req('/v1/items',a,401);
  await close();
  for(const s of [client1,adminKey,a,key])assert.ok(!readFileSync(path.join(directory,'drift.sqlite')).includes(s));
  assert.ok(!existsSync(path.join(directory,'media',one,name(1)+'.part')));
  await start();
  assert.equal((await stats(await session(adminKey,true))).find(r=>r.id===one).plan,'premium');
  assert.equal((await items(await session(client1))).length,2);
});

test('2.1 database upgrade, two devices, management controls, daily encrypted recovery and retirement',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {restore}=await import('./recovery.mjs');
  const {readdirSync,writeFileSync,mkdirSync}=await import('node:fs');
  const root=mkdtempSync(path.join(tmpdir(),'drift-recovery-')),directory=path.join(root,'data');
  mkdirSync(directory);
  const db=new DatabaseSync(path.join(directory,'drift.sqlite'));
  db.exec("CREATE TABLE accounts(owner TEXT PRIMARY KEY,name TEXT NOT NULL,plan TEXT NOT NULL DEFAULT 'free',joined INTEGER NOT NULL,seen INTEGER NOT NULL);"+
    'CREATE TABLE items(owner TEXT NOT NULL REFERENCES accounts(owner),file TEXT NOT NULL,name TEXT NOT NULL,format TEXT NOT NULL,visual INTEGER NOT NULL,created INTEGER NOT NULL,seconds REAL NOT NULL,size INTEGER NOT NULL,sha256 TEXT NOT NULL,PRIMARY KEY(owner,file));');
  let clock=Date.now();
  db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?)').run(one,'before','free',clock,clock);
  const file='a'.repeat(32)+'.mp3';
  db.prepare('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?)').run(one,file,'Original','mp3',1,clock,2,media.length,hex(media));
  db.close();
  mkdirSync(path.join(directory,'media',one),{recursive:true});
  writeFileSync(path.join(directory,'media',one,file),media);
  const adminKey=secret(),server=createService({directory,adminKey,applicationId,origin:'https://drift.test',enableClientApi:true,now:()=>clock,
    authorize:async id=>({application:{id:applicationId},user:{username:'Synthetic',id},scopes:['identify'],expires:new Date(clock+3600000).toISOString()})});
  const app=server.clientApi;
  t.after(async()=>{
    for(const s of [app,server])if(s.listening){s.close();s.closeAllConnections();await once(s,'close')}
    rmSync(root,{recursive:true,force:true});
  });
  for(const s of [server,app]){s.listen(0,'127.0.0.1');await once(s,'listening')}
  async function call(s,url,token,code=200,method='GET',headers={},body){
    const r=await fetch('http://127.0.0.1:'+s.address().port+url,{headers:{Authorization:'Bearer '+token,...headers},method,body});
    assert.equal(r.status,code,url);return r.json();
  }
  const admin=(await call(server,'/admin/session',adminKey,200,'POST')).session;
  const login=async(id,code=200)=>(await call(app,'/v1/session',id,code,'POST')).session;
  const a=await login(one),b=await login(two),second=await login(one);
  const ws=(token,cmd={op:'read'},code=200)=>call(app,'/v1/workspace',token,code,'POST',{
    'X-Drift-Change':Buffer.from(JSON.stringify(cmd)).toString('base64'),
    'X-Drift-Device':token===second?'Android/'+'b'.repeat(32):'Windows/'+'a'.repeat(32)});
  const manage=(action,code=200,confirm=adminKey)=>call(server,'/admin/manage/'+one+'/'+action,admin,code,action==='details'?'GET':'POST',{'X-Drift-Confirm':confirm});
  await call(app,'/admin/manage/'+one+'/details',a,404);
  await call(app,'/admin/backup',admin,404);
  await ws(admin,{op:'read'},401);
  const codes=(path,expected=200,key=adminKey)=>call(server,'/admin/codes'+path,admin,expected,path?'POST':'GET',{'X-Drift-Confirm':key});
  await call(app,'/admin/codes',a,404);
  await codes('/30',403,secret());
  const issued=await codes('/30');
  const listed=await codes('');
  assert.ok(!JSON.stringify(listed).includes(issued.code));
  assert.equal(listed.codes.length,1);
  const redeem=(token,code)=>ws(token,{op:'redeem',code});
  assert.ok((await redeem(a,issued.code)).accepted);
  assert.equal((await ws(second)).member.expires,clock+30*86400000);
  assert.equal((await redeem(b,issued.code)).accepted,false);
  const cancel=await codes('/7');
  await codes('/revoke/'+cancel.id);
  assert.equal((await redeem(b,cancel.code)).accepted,false);
  const extra=await codes('/7');
  assert.equal((await redeem(a,extra.code)).member.expires,clock+37*86400000);
  assert.equal((await ws(b)).member.plan,'free');
  assert.equal((await ws(b)).editorVersion,2);
  assert.equal((await ws(b)).studioVersion,1);
  const project=(who,cmd,code)=>call(app,'/v1/workspace',who,code,'POST',{'X-Drift-Project':'1'},JSON.stringify(cmd));
  const hub=(who,action,data={},code=200)=>project(who,{op:'hub',action,...data},code);
  const ops=(cmd,code=200)=>call(server,'/admin/operations',admin,code,'POST',{'X-Drift-Confirm':adminKey,'Content-Type':'application/json'},JSON.stringify(cmd));
  const visitor=(url,init)=>fetch('http://127.0.0.1:'+app.address().port+url,init);
  const studio={id:'1'.repeat(32),token:'2'.repeat(32),rev:0,size:196614};
  const block=Buffer.alloc(196608,1).toString('base64');
  assert.equal((await project(a,{...studio,op:'begin'})).part,0);
  await project(a,{...studio,op:'part',part:1,data:block},409);
  await project(a,{...studio,op:'part',part:0,data:block});
  assert.equal((await project(a,{...studio,op:'begin'})).part,1);
  assert.deepEqual((await project(second,{op:'list'})).items,[]);
  await project(a,{...studio,op:'part',part:1,data:Buffer.alloc(6).toString('base64')});
  assert.equal((await project(a,{...studio,op:'commit'})).rev,1);
  const published={...studio,rev:1};
  assert.deepEqual((await project(second,{op:'list'})).items,[published]);
  assert.equal((await project(second,{...published,op:'get',part:0})).data,block);
  await project(b,{...published,op:'get',part:0},409);
  await project(second,{...studio,op:'begin',token:'3'.repeat(32)},409);
  const {invite}=await hub(a,'invite',{id:published.id});
  await hub(b,'join',{invite});
  await hub(b,'join',{invite},404);
  assert.equal((await project(b,{op:'list'})).items[0].guest,true);
  assert.equal((await project(b,{...published,op:'get',part:0})).data,block);
  await project(b,{...published,op:'remove'},403);
  const revision={...published,token:'5'.repeat(32),size:80};
  await project(b,{...revision,op:'begin'});
  await project(b,{...revision,op:'part',part:0,data:Buffer.alloc(80).toString('base64')});
  assert.equal((await project(b,{...revision,op:'commit'})).rev,2);
  revision.rev=2;
  assert.deepEqual((await project(a,{op:'list'})).items,[revision]);
  assert.equal((await project(b,{op:'list'})).items[0].rev,2);
  await hub(a,'close',{id:published.id});
  await project(b,{...revision,op:'get',part:0},409);
  await project(a,{...revision,op:'remove'});
  assert.deepEqual((await project(second,{op:'list'})).items,[]);
  assert.equal((await call(app,'/v1/items',a)).items[0].name,'Original');
  const save=(kind,id,value)=>({kind,op:'save',id,rev:0,value});
  const p={speed:.75,pitch:-2,reverb:10,echo:15,bass:1,treble:3,width:150,eq:[0,0,0,-1,1,0,0,0,2,0],warmth:12,muffle:25,compressor:42,limiter:8,distortion:55,chorus:3};
  const edit={start:0,end:3,fadeIn:.5,fadeOut:.2,cuts:[[1,2]],reverse:true,normalize:true};
  await hub(a,'publish',{kind:'preset',name:'Original',p,rights:true},400);
  const profile=await hub(a,'publish',{kind:'profile',name:'Lavender',bio:'Hello',rights:true});
  const publicPreset=await hub(a,'publish',{kind:'preset',name:'<test>',p:{...p,secret:'hidden'},rights:true});
  const share=await hub(a,'publish',{kind:'mix',name:'Song',file,rights:true});
  const link='/share/'+share.id;
  assert.equal((await visitor(link+'/media')).status,404);
  assert.equal((await visitor('/v1/community').then(r=>r.json())).posts.length,0);
  for(const id of [publicPreset.id,profile.id,share.id])await ops({op:'approve',id});
  const pub=await visitor('/v1/community').then(r=>r.json());
  assert.equal(pub.posts.length,2);
  for(const key of [one,file,'hidden','Synthetic',share.id])assert(!JSON.stringify(pub).includes(key));
  assert((await visitor('/share/'+publicPreset.id).then(r=>r.text())).includes('&lt;test&gt;'));
  const audio=await visitor(link+'/media',{headers:{Range:'bytes=0-1'}});
  assert.equal(audio.status,206);assert.deepEqual(Buffer.from(await audio.arrayBuffer()),media.subarray(0,2));
  for(const kind of ['like','favorite','follow'])await hub(b,'react',{kind,id:kind==='follow'?profile.id:publicPreset.id});
  assert.equal((await hub(b,'feed')).posts.find(x=>x.id===publicPreset.id).likes,1);
  await visitor(link,{method:'POST',body:new URLSearchParams({reason:'Copyright'})}).then(r=>assert.equal(r.status,200));
  assert((await call(server,'/admin/accounts',admin)).operations.posts.find(p=>p.id===share.id).reports);
  await ops({op:'remove',id:share.id});
  assert.equal((await visitor(link+'/media')).status,404);
  await hub(a,'unpublish',{id:profile.id});
  assert.equal((await visitor('/v1/community').then(r=>r.json())).posts.length,0);
  clock+=61000;
  await ops({op:'settings',message:'Welcome',maintenance:true});
  await ws(b,{op:'read'},503);
  assert.deepEqual(await visitor('/v1/notice').then(r=>r.json()),{announcement:'Welcome',maintenance:true});
  assert.equal((await visitor('/v1/community')).status,503);
  await ops({op:'settings',message:'Welcome',maintenance:false});
  assert.equal((await ws(b)).announcement,'Welcome');
  await hub(b,'pictures',{avatar:'data:text/plain;base64,AAAA'},400);
  await hub(b,'pictures',{avatar:'data:image/jpeg;base64,/9j/2Q==',banner:''});
  assert((await hub(b,'account')).avatar.startsWith('data:image/jpeg;'));
  assert(!(await hub(a,'account')).avatar);
  await hub(b,'settings',{prefs:{hearts:[1,2],password:'ignore'},rev:0});
  assert.deepEqual((await hub(b,'account')).prefs,{hearts:[1,2]});
  await hub(b,'settings',{prefs:{hearts:[]},rev:0},409);
  assert((await hub(a,'export')).items.length);
  const freeProject=save('project','c'.repeat(32),{name:'Free tools',track:'Tone',p,edit,visual:1,enabled:true,spectrum:true,particles:true,reactive:true,dancer:true});
  assert.deepEqual((await ws(b,freeProject)).documents[0].value.edit,edit);
  await ws(b,{...freeProject,value:{...freeProject.value,edit:{...edit,cuts:[[2,1]]}}},400);
  await ws(b,{...freeProject,value:{...freeProject.value,p:{...p,eq:[1000]}}},400);
  await ws(b,{op:'remove',kind:'project',id:freeProject.id,rev:1});
  const preset=save('preset','a'.repeat(32),{name:'Custom',p});
  await ws(a,preset);
  await ws(a,save('project','b'.repeat(32),{name:'Edit',track:'Tone',p,visual:5,enabled:true,spectrum:true,particles:false,reactive:true,dancer:false}));
  await ws(a,save('profile','me',{name:'Violet',bio:'About me'}));
  const rename=save('mix',file,{name:'New title',folder:'Chill',tags:['Favorites']});
  await ws(a,rename);
  assert.equal((await ws(second)).documents.length,4);
  assert.equal((await ws(b)).documents.length,0);
  await ws(b,rename,404);
  await ws(second,{...rename,value:{...rename.value,name:'Stale'}},409);
  await ws(a,{...preset,value:{name:'Invalid',p:{...p,width:500}}},400);
  assert.equal((await call(app,'/v1/items',a)).items[0].name,'New title');
  assert.equal((await manage('details')).devices.length,2);
  await manage('suspend',403,secret());
  await manage('limit/1');
  assert.equal((await ws(second)).quota,1048576);
  await manage('suspend');
  await ws(a,{op:'read'},401);await login(one,403);
  await manage('resume');
  const live=await login(one);
  await ws(live,{op:'remove',id:preset.id,kind:'preset',rev:1});
  assert.equal((await ws(live)).documents.length,3);
  await server.backups.run();
  const folder=path.join(directory,'backups-v1'),target=path.join(root,'restored');
  const names=()=>readdirSync(folder);
  assert.equal(server.backups.status().count,1);
  const blob=path.join(folder,names().find(n=>n.endsWith('.media')));
  const encrypted=readFileSync(blob);
  assert.ok(!encrypted.includes(media));
  await restore(directory,target);
  const copy=new DatabaseSync(path.join(target,'drift.sqlite'),{readOnly:true});
  assert.equal(copy.prepare('SELECT name FROM items').get().name,'New title');copy.close();
  assert.ok(readFileSync(path.join(target,'media',one,file)).equals(media));
  await assert.rejects(restore(directory,target),/EEXIST/);
  encrypted[20]^=1;writeFileSync(blob,encrypted);
  await assert.rejects(restore(directory,path.join(root,'broken')));
  assert.equal(existsSync(path.join(root,'broken')),false);
  clock+=100;
  await assert.rejects(server.backups.run());assert.equal(server.backups.status().count,1);
  encrypted[20]^=1;writeFileSync(blob,encrypted);
  await server.backups.run();
  assert.equal(names().filter(n=>n.endsWith('.media')).length,1);
  await ws(live,{op:'deleteMix',id:file,confirm:'DELETE'});
  const gone=await call(app,'/v1/items',live);
  assert.equal(gone.items.length,0);assert.equal(gone.deleted[0].sha256,hex(media));
  const meta={file,format:'mp3',name:'Old',created:clock,seconds:2,visual:1,size:media.length};
  const stale=await call(app,'/v1/items/'+file,live,200,'PUT',{'X-Drift-SHA256':hex(media),
    'X-Drift-Meta':Buffer.from(JSON.stringify(meta)).toString('base64')},media);
  assert.equal(stale.added,false);
  await ws(live,{op:'erase'},400);
  const tablet=await login(one);
  await call(app,'/v1/workspace',tablet,200,'POST',{'X-Drift-Device':'Android/'+'c'.repeat(32),'X-Drift-Change':Buffer.from('{"op":"read"}').toString('base64')});
  await hub(live,'revoke',{id:'c'.repeat(32)});
  assert.equal((await hub(tablet,'account')).remoteLogout,true);
  await call(app,'/v1/items',tablet,401);
  const setup=await hub(live,'setup');
  let bits=Array.from(setup.key,c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('');
  const keyBytes=Buffer.from(bits.match(/.{8}/g).map(n=>parseInt(n,2)));
  const code=otp(keyBytes,Math.floor(clock/30000));
  const enabled=await hub(live,'enable',{code});
  assert((await ws(live,{op:'erase',confirm:'DELETE'})).challenge);
  assert((await hub(live,'export')).challenge);
  assert((await hub(live,'unlock',{code})).invalid);
  clock+=31000;
  assert((await hub(live,'unlock',{code:otp(keyBytes,Math.floor(clock/30000))})).ok);
  assert((await hub(live,'export')).account);
  assert((await hub(await login(one),'export')).challenge);
  clock+=121000;
  assert((await hub(live,'export')).challenge);
  assert((await hub(live,'unlock',{code:enabled.recovery})).recovered);
  assert(!(await hub(live,'account')).factor);
  await call(server,'/admin/accounts/'+two+'/premium/7',admin,200,'POST',{'X-Drift-Confirm':adminKey});
  assert.equal((await ws(b)).member.plan,'premium');
  const unused=await codes('/30');
  await ws(live,{op:'erase',confirm:'DELETE'});await login(one,410);
  assert.equal((await ws(b)).documents.length,0);
  for(let i=0;i<7;i++){clock+=86400000;await server.backups.run()}
  assert.equal((await ws(await login(two))).member.plan,'free');
  clock+=24*86400000;
  assert.equal((await redeem(await login(two),unused.code)).accepted,false);
  assert.equal(server.backups.status().count,7);assert.equal(existsSync(blob),false);
  assert.equal(names().filter(n=>n.endsWith('.media')).length,0);
  await restore(directory,path.join(root,'clean'));
  const clean=new DatabaseSync(path.join(root,'clean','drift.sqlite'),{readOnly:true});
  assert.equal(clean.prepare('SELECT owner FROM accounts').get().owner,two);clean.close();
});

test('private premium API • calendar renewal, concurrent use, device restore, rollback and audit',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const directory=mkdtempSync(path.join(tmpdir(),'drift-licenses-'));
  const adminKey=secret();
  let clock=Date.UTC(2028,0,31,18),server,app,admin;
  const call=async(s,url,token,method='GET',data,headers={})=>{
    const r=await fetch('http://127.0.0.1:'+s.address().port+url,{method,body:data?JSON.stringify(data):undefined,
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...headers}});
    return {status:r.status,...await r.json()};
  };
  async function start(){
    server=createService({directory,adminKey,applicationId,origin:'https://drift.test',enableClientApi:true,now:()=>clock,
      authorize:async id=>({application:{id:applicationId},user:{username:'Test',id},scopes:['identify'],expires:new Date(clock+3600000).toISOString()})});
    app=server.clientApi;
    for(const s of [server,app]){s.listen(0,'127.0.0.1');await once(s,'listening')}
    admin=(await call(server,'/admin/session',adminKey,'POST')).session;
  }
  async function stop(){
    if(!server?.listening)return;
    const done=once(server,'close');server.close();server.closeAllConnections();app.closeAllConnections();await done;
    if(app.listening)await once(app,'close');
  }
  t.after(async()=>{await stop();rmSync(directory,{recursive:true,force:true})});
  await start();
  const login=async id=>(await call(app,'/v1/session',id,'POST')).session;
  const ws=(token,code)=>call(app,'/v1/workspace',token,'POST',null,{
    'X-Drift-Change':Buffer.from(JSON.stringify(code?{op:'redeem',code}:{op:'read'})).toString('base64')});
  const client=await login(one),other=await login(two),device=await login(one);
  const membership=await call(app,'/v1/workspace',client,'POST',null,{
    'X-Drift-Change':Buffer.from(JSON.stringify({op:'membership',owner:two})).toString('base64')});
  assert.equal(membership.member?.plan,'free');assert.ok(!membership.documents);
  const manage=(op,args={},confirm=adminKey)=>call(server,'/admin/premium',admin,'POST',{request:secret(),op,...args},{'X-Drift-Confirm':confirm});
  const list=()=>call(server,'/admin/premium',admin);
  assert.equal((await call(app,'/admin/premium',admin)).status,404);
  assert.equal((await call(server,'/admin/premium',client)).status,401);
  assert.equal((await manage('issue',{tier:'monthly',count:1},secret())).status,403);
  assert.equal((await manage('issue',{tier:'invalid',count:1})).status,400);
  const request=secret(),batch=await manage('issue',{tier:'monthly',count:5,request,note:'order 42'});
  assert.equal(batch.status,200);
  assert.equal((await manage('issue',{tier:'monthly',count:5,request})).status,409);
  assert.ok(batch.keys.every(k=>/^[A-Z0-9]{4}(-[A-Z0-9]{4}){2}$/.test(k.code)));
  assert.equal(new Set(batch.keys.map(k=>k.code)).size,5);
  const [a,b,c,d,e]=batch.keys;
  assert.ok(!JSON.stringify(await list()).includes(a.code));
  const sql=new DatabaseSync(path.join(directory,'drift.sqlite'));
  t.after(()=>{if(sql.isOpen)sql.close()});
  assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM premium').all()).includes(a.code.replaceAll('-','')));
  assert.equal((await ws(client,'ZZZZZZZZZZZZ')).reason,'invalid');
  const race=await Promise.all([ws(client,a.code),ws(device,a.code)]);
  assert.equal(race.filter(x=>x.accepted).length,1);
  assert.equal(race.find(x=>!x.accepted).reason,'redeemed');
  assert.equal((await ws(other,a.code)).reason,'redeemed');
  assert.equal((await ws(device)).member.expires,Date.UTC(2028,1,29,18));
  assert.equal((await ws(other)).member.plan,'free');
  assert.equal((await ws(client,b.code.toLowerCase())).member.expires,Date.UTC(2028,2,29,18));
  clock+=65000;
  const yearly=(await manage('issue',{tier:'yearly',count:1})).keys[0];
  assert.equal((await ws(client,yearly.code)).member.expires,Date.UTC(2029,2,29,18));
  const lifetime=(await manage('issue',{tier:'lifetime',count:1})).keys[0];
  assert.equal((await ws(client,lifetime.code)).member.tier,'lifetime');
  assert.equal((await ws(client,c.code)).reason,'lifetime');
  assert.equal((await manage('disable',{id:c.id})).status,200);
  assert.equal((await ws(other,c.code)).reason,'disabled');
  assert.equal((await manage('revoke',{id:lifetime.id})).status,200);
  assert.equal((await ws(device)).member.expires,Date.UTC(2029,2,29,18));
  assert.equal((await manage('revoke',{id:b.id})).status,200);
  assert.equal((await ws(device)).member.expires,Date.UTC(2029,1,28,18));
  assert.equal((await ws(other,b.code)).reason,'revoked');
  sql.exec("CREATE TRIGGER stop_issue BEFORE INSERT ON premium_events BEGIN SELECT RAISE(ABORT,'test'); END");
  assert.equal((await ws(other,d.code)).status,500);
  sql.exec('DROP TRIGGER stop_issue');
  assert.equal((await ws(other,d.code)).accepted,true);
  assert.equal((await manage('grant',{owner:two,tier:'yearly'})).status,200);
  assert.equal((await ws(other)).member.expires,Date.UTC(2029,1,28,18,1,5));
  assert.equal((await manage('grant',{owner:two,tier:'lifetime'})).status,200);
  assert.equal((await ws(other)).member.tier,'lifetime');
  assert.equal((await manage('clear',{owner:two})).status,200);
  assert.equal((await ws(other)).member.plan,'free');
  const view=await list();
  assert.equal(view.stats.total,7);assert.equal(view.stats.unused,1);assert.equal(view.stats.active,1);
  assert.ok(view.events.length>10&&view.trends.length);
  sql.close();
  await stop();await start();
  assert.equal((await ws(await login(one))).member.plan,'premium');
  clock=Date.UTC(2029,1,28,18);
  admin=(await call(server,'/admin/session',adminKey,'POST')).session;
  const fresh=await login(one);
  assert.equal((await ws(fresh)).member.plan,'free');
  assert.equal((await list()).stats.expired,1);
  assert.equal((await ws(fresh,e.code)).member.expires,Date.UTC(2029,2,28,18));
  for(let n=0;n<5;n++)await ws(fresh,'not-valid');
  assert.equal((await ws(fresh,'not-valid')).status,429);
});

test('existing fixed and permanent memberships migrate once and account deletion unlinks records',async t=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {memberships}=await import('./membership.mjs');
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  let clock=Date.UTC(2028,1,29,16);
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE accounts(owner TEXT PRIMARY KEY,plan TEXT NOT NULL,name TEXT DEFAULT '');"+
    "CREATE TABLE grants(owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE,expires INTEGER NOT NULL);");
  for(const id of [one,two])db.prepare("INSERT INTO accounts(owner,plan) VALUES(?,'premium')").run(id);
  db.prepare("INSERT INTO grants VALUES(?,?)").run(one,clock+3600000);
  const options={db,now:()=>clock,budget(){},audit(){},changed(){}};
  const first=memberships(options);
  assert.equal(first.status(one).expires,clock+3600000);
  assert.equal(first.status(two).tier,'lifetime');
  const again=memberships(options);
  assert.equal(again.view().events.length,2);
  const action=(op,args)=>again.manage({op,request:secret(),...args},()=>{});
  const {keys}=await action('issue',{tier:'yearly',count:1,note:'order',customer:'Example',ref:'reference'});
  assert.equal((await again.redeem(two,keys[0].code)).reason,'lifetime');
  clock+=3600000;
  assert.equal(again.status(one).plan,'free');
  const winner=await again.redeem(one,keys[0].code);
  assert.equal(winner.member.expires,Date.UTC(2029,1,28,17));
  assert.equal(again.view({q:'order'}).rows.length,1);
  assert.equal(again.view({owner:one}).events.length,3);
  db.prepare('DELETE FROM accounts WHERE owner=?').run(one);
  assert.equal(again.view({q:'order'}).rows.length,0);
  assert.equal(again.view({owner:one}).events.length,0);
  assert.equal((await again.redeem(two,keys[0].code)).reason,'revoked');
  await action('clear',{owner:two});
  const next=await action('issue',{tier:'monthly',count:1});
  db.prepare("INSERT INTO accounts(owner,plan) VALUES(?,'free')").run(one);
  const race=await Promise.all([one,two].map(id=>again.redeem(id,next.keys[0].code)));
  assert.equal(race.filter(r=>r.accepted).length,1);
  assert.equal(again.view().stats.active,1);
});
