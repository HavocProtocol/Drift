// Temporary accounts, synthetic media, loopback and injected transports only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readdirSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter,once} from 'node:events';
import {features} from './features.mjs';
import {forecast,performanceStats,serverAlerts} from './health.mjs';
import {createService,checkUpgradeBackup} from './server.mjs';
import {restore} from './recovery.mjs';

const day=86400000,a='100000000000000001',b='100000000000000002',c='100000000000000003';
const file='1'.repeat(32)+'.mp3',audio=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(210000,27)]);
const hash=createHash('sha256').update(audio).digest('hex');
const temp=()=>mkdtempSync(join(tmpdir(),'drift-home29-'));
const denied=fn=>assert.throws(fn,e=>[400,403,404,409].includes(e.status));
function fixture(t){
  const directory=temp(),content=join(directory,'media'),db=new DatabaseSync(':memory:');
  t.after(()=>{db.close();rmSync(directory,{recursive:true,force:true})});
  mkdirSync(join(content,a),{recursive:true});writeFileSync(join(content,a,file),audio);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE accounts(owner TEXT PRIMARY KEY,seen INTEGER,joined INTEGER);
    CREATE TABLE studios(owner TEXT,id TEXT,rev INTEGER,size INTEGER,PRIMARY KEY(owner,id));
    CREATE TABLE items(owner TEXT,file TEXT,seconds REAL,size INTEGER,format TEXT,PRIMARY KEY(owner,file));
    CREATE TABLE config(name TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE controls(owner TEXT PRIMARY KEY,suspended INTEGER);
    INSERT INTO accounts VALUES('${a}',0,0),('${b}',0,0),('${c}',0,0);
    INSERT INTO items VALUES('${a}','${file}',60,${audio.length},'mp3');`);
  let time=Date.UTC(2026,11,21);
  const hub=features({db,work:{allowed(){}},content,now:()=>time,changed(){},budget(){}});
  const call=(owner,action,data={})=>hub.action({owner},{action,...data});
  const publish=(kind,owner=a,name='Pastel',approve=true)=>{
    const {id}=call(owner,'publish',{kind,name,look:{},art:1,file,rights:true});
    if(approve)hub.manage({op:'approve',id});
    return id;
  };
  const profile=publish('profile'),visual=publish('template'),mix=publish('mix',a,'Unlisted mix');
  return {db,hub,call,publish,profile,visual,mix,tick:n=>{time+=day*n;hub.sample()}};
}

test('recommendations and inbox use real follows and visible posts, never index mix links',t=>{
  const {call,hub,profile,visual,publish,mix,tick}=fixture(t);
  call(b,'react',{id:profile,kind:'follow'});
  const recent=publish('template',a,'Night sky');
  tick(1);publish('profile',c);publish('template',c,'Newcomer');
  const feed=()=>call(b,'feed',{sort:'forYou'});
  assert.equal(feed().posts[0].creator,profile);
  assert.equal(feed().posts[0].followed,1);
  assert.equal(feed().inbox[0].id,recent);
  assert.equal(feed().inbox[0].creator,profile);
  assert.equal(hub.metadata(b).unread,1);
  assert.equal(hub.metadata(b).communityVersion,4);
  assert(!JSON.stringify(feed()).includes(mix));
  assert(!JSON.stringify(feed()).includes(a));
  assert(!call(c,'feed').inbox.some(x=>x.id===recent));
  const through=feed().inbox[0].seq;
  publish('template',a,'Later');
  call(b,'readInbox',{through});
  assert.equal(hub.metadata(b).unread,1);
  call(b,'react',{id:visual,kind:'like'});
  assert.equal(feed().posts.find(x=>x.id===recent).familiar,1);
  call(b,'block',{id:profile});
  assert(!feed().posts.some(x=>x.creator===profile));
  assert.equal(feed().inbox.length,0);
  tick(31);assert.equal(call(a,'feed').inbox.length,0);
});

test('private ordered lists enforce ownership, post types, blocking, removal and every playback offset',async t=>{
  const {call,hub,profile,visual,publish,mix,db}=fixture(t);
  const {id}=call(b,'createShelf',{kind:'collection',name:'Private inspiration'});
  const playlist=call(b,'createShelf',{kind:'playlist',name:'Private music'}).id;
  const list=()=>call(b,'shelf',{id}).posts.map(p=>p.id);
  for(const post of [visual,profile,visual])call(b,'addPost',{id,post});
  assert.deepEqual(list(),[visual,profile]);
  call(b,'movePost',{id,post:profile,step:-1});
  assert.deepEqual(list(),[profile,visual]);
  denied(()=>call(b,'movePost',{id,post:profile,step:-1}));
  denied(()=>call(b,'addPost',{id,post:mix}));
  denied(()=>call(b,'addPost',{id:playlist,post:visual}));
  denied(()=>call(b,'addPost',{id,post:publish('template',a,'Pending',false)}));
  for(const action of ['shelf','dropShelf','addPost','renameShelf','movePost','dropPost'])
    denied(()=>call(a,action,{id,post:profile,step:1,name:'Other'}));
  assert(!JSON.stringify(call(a,'feed')).includes('Private music'));
  const part=(owner,offset=0)=>call(owner,'playPart',{id:playlist,post:mix,offset});
  await assert.rejects(part(b));
  call(b,'addPost',{id:playlist,post:mix});
  await assert.rejects(part(c));await assert.rejects(part(b,-1));await assert.rejects(part(b,audio.length));
  const first=Buffer.from((await part(b)).data,'base64');
  assert.equal(first.length,192*1024);
  assert.deepEqual(Buffer.concat([first,Buffer.from((await part(b,first.length)).data,'base64')]),audio);
  db.prepare('INSERT INTO controls VALUES(?,1)').run(a);
  await assert.rejects(part(b,first.length));assert.deepEqual(list(),[]);
  db.prepare('DELETE FROM controls WHERE owner=?').run(a);
  hub.manage({op:'hold',id:profile});
  assert.deepEqual(list(),[]);await assert.rejects(part(b,first.length));
  hub.manage({op:'approve',id:profile});
  assert.equal(list().length,2);
  call(a,'unpublish',{id:visual});assert.deepEqual(list(),[profile]);
  call(b,'dropShelf',{id:playlist});await assert.rejects(part(b));
  call(b,'block',{id:profile});assert.deepEqual(list(),[]);
  call(b,'unblock',{id:call(b,'feed').blocks[0].id});assert.deepEqual(list(),[]);
  db.prepare('DELETE FROM accounts WHERE owner=?').run(b);
  assert.equal(db.prepare('SELECT count(*) n FROM shelves').get().n,0);
});

test('challenges accept one own approved entry and respect moderation, blocks, deadlines and close',t=>{
  const {call,hub,profile,visual,publish,mix,tick}=fixture(t);
  const start={op:'challenge',title:'Midnight',prompt:'Make a moonlit scene.',kind:'template',days:7};
  denied(()=>hub.manage({...start,kind:'mix'}));
  denied(()=>call(b,'challenge',start));
  hub.manage(start);
  const {id}=call(b,'feed').challenges[0];
  const entries=who=>call(who,'entries',{id});
  denied(()=>call(b,'enter',{id,post:visual}));
  for(const post of [profile,mix,publish('template',a,'Pending',false)])denied(()=>call(a,'enter',{id,post}));
  call(a,'enter',{id,post:visual});
  assert.equal(entries(a).entered,visual);assert.equal(entries(c).entered,undefined);
  assert.equal(entries(b).posts[0].id,visual);
  const replacement=publish('template');
  call(a,'enter',{id,post:replacement});
  assert.deepEqual(entries(b).posts.map(x=>x.id),[replacement]);
  call(b,'report',{id:replacement,reason:'Spam'});
  hub.manage({op:'hold',id:replacement,reason:'Checking rights'});
  assert.equal(hub.operations().reports.length,1);
  assert.deepEqual(entries(c).posts,[]);
  assert(call(a,'feed').history.some(x=>x.status==='held'));
  hub.manage({op:'approve',id:replacement});
  assert.equal(hub.operations().reports.length,0);
  call(b,'block',{id:profile});assert.deepEqual(entries(b).posts,[]);
  assert.equal(entries(c).posts.length,1);
  call(a,'withdraw',{id});assert.equal(entries(c).posts.length,0);
  hub.manage({op:'endChallenge',id});denied(()=>entries(a));
  hub.manage(start);const next=call(c,'feed').challenges[0].id;
  tick(7);denied(()=>call(a,'enter',{id:next,post:visual}));
  assert.deepEqual(call(c,'feed').challenges,[]);
});

test('feedback notifications never reveal private messages to other listeners and expire with their parent',t=>{
  const {call,mix}=fixture(t),item={id:mix,target:'mix'};
  call(b,'note',{...item,kind:'comment',text:'Private note',ms:4500});
  const note=call(a,'feedback',item).notes[0].id;
  call(a,'reply',{...item,note,text:'Confidential response'});
  assert.equal(call(a,'feed').inbox[0].event,'feedback');
  assert.equal(call(b,'feed').inbox[0].event,'reply');
  assert(!JSON.stringify(call(b,'feed')).includes('Confidential'));
  assert(!JSON.stringify(call(c,'feed')).includes(mix));
  call(b,'eraseNote',{...item,note});
  assert.equal(call(b,'feed').inbox.length,0);
  assert(!call(a,'feed').inbox.some(x=>x.event==='feedback'));
});

test('storage projection handles irregular intervals and leaves shallow history unprojected',()=>{
  const rows=[0,1,3,6].map(d=>({at:d*day,free:1800-d*100}));
  assert.equal(forecast(rows.slice(0,3),1200,200).remaining,null);
  assert.equal(forecast(rows,1200,200).remaining,10);
  assert.equal(forecast(rows,150,200).remaining,0);
  assert.equal(forecast(rows.map(r=>({...r,free:2000})),1200,200).remaining,null);
});

test('performance telemetry is bounded and counts interrupted responses without storing request data',()=>{
  const perf=performanceStats();
  try{
    const response=new EventEmitter();perf.observe(response);perf.sample();
    assert.equal(perf.history.at(-1).active,1);
    response.emit('close');perf.sample();
    assert.equal(perf.history.at(-1).failed,1);assert.equal(perf.history.at(-1).active,0);
    for(let i=0;i<63;i++)perf.sample();
    assert.equal(perf.history.length,60);
  }finally{perf.stop()}
});

test('closed-dashboard alerts are opt-in with fixed payloads, deduplication, recovery and failure backoff',async()=>{
  const events=[];let time=day,ok=true;
  const send=async(url,options)=>{
    assert.equal(url.protocol,'https:');assert.equal(options.redirect,'error');
    assert.deepEqual(Object.keys(options.headers),['Content-Type']);
    events.push(JSON.parse(options.body));return {ok};
  };
  await serverAlerts(null,send).update('site','unreachable');assert.equal(events.length,0);
  assert.throws(()=>serverAlerts('http://example.invalid'));
  const alerts=serverAlerts('https://example.invalid/private',send,()=>time);
  for(const state of ['ok','unreachable','unreachable','ok'])await alerts.update('site',state);
  assert.deepEqual(events.map(e=>e.state),['unreachable','ok']);
  assert.deepEqual(Object.keys(events[0]),['service','name','state','at']);
  await alerts.update('private','failed');assert.equal(events.length,2);
  ok=false;await alerts.update('backup','failed');await alerts.update('backup','failed');
  assert.equal(events.length,3);assert.equal(alerts.status().lastFailure,time);
  time+=300000;ok=true;await alerts.update('backup','failed');assert.equal(events.length,4);
  assert(!JSON.stringify(alerts.status()).includes('private'));
});

test('daily backup restores synthetic media in private scratch space and never publishes diagnostics',async t=>{
  const directory=temp(),adminKey=randomBytes(32).toString('hex'),sent=[];
  const app=createService({directory,adminKey,origin:'https://admin.invalid',applicationId:a,enableClientApi:true,
    routeProbe:async name=>name!=='site',alertUrl:'https://alerts.invalid/path',
    sendAlert:async(url,{body})=>{sent.push(JSON.parse(body));return {ok:true}}});
  t.after(async()=>{await new Promise(resolve=>app.close(resolve));rmSync(directory,{recursive:true,force:true})});
  for(const s of [app,app.clientApi]){s.listen(0,'127.0.0.1');await once(s,'listening')}
  await app.monitor.check();assert.equal(sent.length,1);
  const db=new DatabaseSync(join(directory,'drift.sqlite'));
  try{
    db.prepare("INSERT INTO accounts VALUES(?,?,'free',0,0)").run(a,'Fixture');
    db.prepare("INSERT INTO items VALUES(?,?,?,'mp3',0,1,5,?,?)").run(a,file,'Test',audio.length,hash);
  }finally{db.close()}
  const folder=join(directory,'media',a);
  mkdirSync(folder);writeFileSync(join(folder,file),audio);
  await app.backups.run();
  const snapshot=app.backups.status();
  assert.equal(await checkUpgradeBackup(directory,0),true);
  assert(!readdirSync(directory).some(n=>n.startsWith('.drift-upgrade-')));
  assert.equal(snapshot.drills[0].state,'passed');assert.equal(snapshot.runs[0].mixes,1);
  assert(!existsSync(join(directory,'backups-v1','.work')));
  assert.deepEqual(readFileSync(join(folder,file)),audio);
  const get=(listener,route,key,method='GET')=>fetch('http://127.0.0.1:'+listener.address().port+route,{
    method,headers:key?{Authorization:'Bearer '+key}:{}});
  const admin=(await (await get(app,'/admin/session',adminKey,'POST')).json()).session;
  assert.equal((await get(app.clientApi,'/admin/performance',admin)).status,404);
  assert.equal((await get(app,'/admin/performance')).status,401);
  assert.equal((await get(app,'/admin/performance',admin)).status,200);
  const result=await (await get(app,'/admin/accounts',admin)).json();
  assert.equal(result.backup.drills[0].state,'passed');assert.equal(result.operations.alerts.enabled,true);
  assert(!JSON.stringify(result).includes('alerts.invalid'));
  const backup=join(directory,'backups-v1');
  const object=readdirSync(backup).find(x=>x.endsWith('.media'));
  writeFileSync(join(backup,object),Buffer.from('broken'));
  const isolated=join(directory,'restore-test');
  await assert.rejects(restore(directory,isolated));
  await assert.rejects(checkUpgradeBackup(directory,0));
  assert(!readdirSync(directory).some(n=>n.startsWith('.drift-upgrade-')));
  assert(!existsSync(isolated));assert.deepEqual(readFileSync(join(folder,file)),audio);
});

test('Homedroid skips a clean installation and stops upgrades without a usable snapshot',async t=>{
  const dir=temp();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  assert.equal(await checkUpgradeBackup(dir),false);
  writeFileSync(join(dir,'drift.sqlite'),'existing');
  await assert.rejects(checkUpgradeBackup(dir));
  await assert.rejects(checkUpgradeBackup(dir,-1));
  assert.deepEqual(readdirSync(dir),['drift.sqlite']);
  assert.equal(readFileSync(join(dir,'drift.sqlite'),'utf8'),'existing');
});
