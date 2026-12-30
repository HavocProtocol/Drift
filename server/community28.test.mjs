// Synthetic in-memory records and a disposable loopback service only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createService} from './server.mjs';
import {serviceMonitor} from './health.mjs';
import {features} from './features.mjs';

const id='1'.repeat(32),other='2'.repeat(32),a='creator-private',b='editor-private',c='reader-private';
function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE accounts(owner TEXT PRIMARY KEY,seen INTEGER,joined INTEGER);
    CREATE TABLE studios(owner TEXT,id TEXT,rev INTEGER,size INTEGER,PRIMARY KEY(owner,id));
    CREATE TABLE items(owner TEXT,file TEXT,seconds REAL,size INTEGER,PRIMARY KEY(owner,file));
    CREATE TABLE config(name TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE controls(owner TEXT PRIMARY KEY,suspended INTEGER);
    INSERT INTO accounts VALUES('${a}',0,0),('${b}',0,0),('${c}',0,0);
    INSERT INTO studios VALUES('${a}','${id}',5,1024),('${a}','${other}',1,1024);
    INSERT INTO items VALUES('${a}','private.mp3',90.5,2048);`);
  const work={allowed:owner=>assert.ok([a,b,c].includes(owner))};
  let time=Date.UTC(2026,11,29);
  const hub=features({db,work,now:()=>time,changed(){},budget(){}});
  const call=(owner,action,data={})=>hub.action({owner},{action,...data});
  const publish=(kind,fields={})=>call(a,'publish',{kind,name:'Lavender',rights:true,...fields}).id;
  return {db,hub,call,publish,tick:days=>{time+=days*86400000;hub.sample()}};
}
const denied=f=>assert.throws(f,e=>[400,403,404,409].includes(e.status));
function catalog(t){
  const data=fixture(t),{hub,publish}=data;
  const profile=publish('profile',{genre:'Ambient'}),mix=publish('mix',{file:'private.mp3'}),visual=publish('template',{look:{},art:3});
  for(const id of [profile,mix,visual])hub.manage({op:'approve',id});
  return {...data,profile,mix,visual};
}
test('trending uses only recent unique likes and discovery never indexes mix links',t=>{
  const {call,profile,mix,visual,publish,tick}=catalog(t);
  const pending=publish('template',{look:{},art:2}),trending=()=>call(c,'feed',{sort:'trending'}).posts;
  for(const id of [visual,mix])call(b,'react',{id,kind:'like'});
  assert.deepEqual(trending().map(x=>x.id),[visual]);
  assert.equal(call(c,'feed',{sort:'creators'}).posts[0].id,profile);
  assert.ok(!JSON.stringify(call(c,'feed')).includes(pending));
  call(b,'react',{id:visual,kind:'like'});assert.deepEqual(trending(),[]);
  call(b,'react',{id:visual,kind:'like'});tick(8);assert.deepEqual(trending(),[]);
  assert.equal(call(b,'feed').posts.find(x=>x.id===visual).likes,1);
});
test('blocks are bilateral, survive a profile replacement and protect shared feedback',t=>{
  const {call,hub,profile,mix,visual,publish}=catalog(t);
  const item={target:'mix',id:mix};
  call(b,'join',call(a,'invite',{id}));
  call(b,'react',{id:profile,kind:'follow'});
  call(b,'note',{...item,text:'Do not disclose',ms:2000,kind:'comment'});
  denied(()=>call(a,'block',{id:profile}));
  call(b,'block',{id:visual});
  const feed=call(b,'feed');assert.equal(feed.blocks.length,1);
  assert.deepEqual(feed.posts,[]);assert.deepEqual(feed.reactions,[]);
  assert.ok(!JSON.stringify(feed).includes(a));
  assert.deepEqual(call(a,'feedback',item).notes,[]);
  denied(()=>call(b,'feedback',item));denied(()=>call(b,'feedback',{id,target:'project'}));
  denied(()=>call(b,'react',{id:visual,kind:'like'}));denied(()=>call(b,'creator',{id:profile}));
  denied(()=>call(b,'join',call(a,'invite',{id})));
  denied(()=>call(c,'unblock',{id:feed.blocks[0].id}));
  assert.equal(call(c,'feed').posts.length,2);
  call(a,'unpublish',{id:profile});
  const replacement=publish('profile');hub.manage({op:'approve',id:replacement});
  assert.deepEqual(call(b,'feed').posts,[]);
  call(b,'unblock',{id:feed.blocks[0].id});assert.equal(call(b,'feed').posts[0].id,replacement);
});
test('report details stay private, duplicates do not multiply and only submitted feedback is reviewed',t=>{
  const {call,hub,visual,mix}=catalog(t);
  const cmd={id:visual,reason:'Spam',detail:'Confidential context'};
  call(b,'report',cmd);call(b,'report',cmd);
  assert.equal(call(b,'feed').reports.length,1);
  assert.equal(hub.operations().posts.find(x=>x.id===visual).reports,'Spam × 1');
  assert.ok(!JSON.stringify(call(a,'feed')).includes(cmd.detail));
  assert.ok(!JSON.stringify(call(c,'feed')).includes(cmd.detail));
  assert.ok(JSON.stringify(hub.operations().reports).includes(cmd.detail));
  hub.manage({op:'approve',id:visual});
  assert.equal(call(b,'feed').reports[0].status,'reviewed');
  const item={target:'mix',id:mix};
  call(b,'note',{...item,kind:'comment',text:'Selected text',ms:2});
  call(c,'note',{...item,kind:'comment',text:'Unrelated message',ms:3});
  const note=call(a,'feedback',item).notes[0].id;
  denied(()=>call(c,'reportNote',{...item,note,reason:'Spam'}));
  call(a,'reportNote',{...item,note,reason:'Spam'});
  const reports=hub.operations().reports;
  assert.ok(JSON.stringify(reports).includes('Selected text'));
  assert.ok(!JSON.stringify(reports).includes('Unrelated message'));
  assert.ok(!JSON.stringify(reports).includes(b));
  hub.manage({op:'deleteNote',id:reports[0].id});
  assert.equal(call(a,'feedback',item).notes.length,1);
});
test('a report on a reply never grants access to a later edit or the original listener message',t=>{
  const {call,hub,mix,tick}=catalog(t),item={target:'mix',id:mix};
  call(b,'note',{...item,kind:'comment',text:'Private request',ms:20});
  const note=call(b,'feedback',item).notes[0].id;
  call(a,'reply',{...item,note,text:'Reported response'});
  denied(()=>call(b,'reportNote',{...item,note,reason:'Spam',observed:'Stale text'}));
  call(b,'reportNote',{...item,note,reason:'Spam',observed:'Reported response'});
  const reports=hub.operations().reports;
  assert.ok(!JSON.stringify(reports).includes('Private request'));
  assert.equal(reports[0].excerpt,'Reported response');
  call(a,'reply',{...item,note,text:'New private response'});
  assert.deepEqual(hub.operations().reports,[]);
  assert.equal(call(b,'feed').reports[0].status,'unavailable');
  denied(()=>hub.manage({op:'deleteNote',id:reports[0].id}));
  assert.equal(call(b,'feedback',item).notes[0].reply,'New private response');
  tick(31);assert.deepEqual(call(b,'feed').reports,[]);
});
test('weekly and monthly activity deduplicate users and account histories are isolated',t=>{
  const {db,hub,tick}=fixture(t);
  hub.login(a);hub.login(b);tick(1);hub.login(a);
  db.exec("UPDATE studios SET size=4500 WHERE id='"+id+"'");hub.sample();
  const o=hub.operations();
  assert.equal(o.weekly[0].n,2);assert.equal(o.months[0].n,2);
  assert.equal(hub.growth(a).at(-1).bytes,4500+1024+2048);
  assert.equal(hub.growth(b).at(-1).bytes,0);
  assert.equal(hub.growth(a).length,2);
  tick(91);assert.equal(hub.growth(a).length,1);
  db.exec("DELETE FROM accounts WHERE owner='"+b+"'");
  assert.deepEqual(hub.growth(b),[]);
});
test('a retained filename alone is not a new verification record',()=>{
  const now=Date.now(),monitor=serviceMonitor({now:()=>now});
  const snapshot={latest:now-600000,runs:[]};
  assert.equal(monitor.report(snapshot,500,100).backup,'present');
  snapshot.runs.push({at:snapshot.latest,state:'verified'});
  assert.equal(monitor.report(snapshot,500,100).backup,'verified');
});
test('private device totals, operator events, verification details and route transitions stay off the public listener',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'drift-home28-'));
  let time=Date.now(),down=true;
  const key=randomBytes(32).toString('hex'),origin='https://drift.test:8443',applicationId='100000000000000000',owner='100000000000000001';
  const server=createService({directory,adminKey:key,applicationId,origin,now:()=>time,
    enableClientApi:true,routeProbe:async name=>name!=='sync'||!down,
    authorize:async()=>({application:{id:applicationId},user:{id:owner,username:'Fixture'},scopes:['identify'],expires:new Date(time+900000).toISOString()})});
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));rmSync(directory,{force:true,recursive:true})});
  for(const s of [server,server.clientApi]){s.listen(0,'127.0.0.1');await once(s,'listening')}
  const get=async(s,url,token,method='GET',headers={},status=200)=>{
    const res=await fetch('http://127.0.0.1:'+s.address().port+url,{method,headers:{...headers,...(token?{Authorization:'Bearer '+token}:{})}});
    assert.equal(res.status,status);return res.json();
  };
  const admin=(await get(server,'/admin/session',key,'POST')).session;
  const device='e'.repeat(32);
  const user=(await get(server.clientApi,'/v1/session','fixture','POST')).session;
  await get(server.clientApi,'/v1/items',user,'GET',{'X-Drift-Device':'Windows/'+device});
  await server.monitor.check();await server.monitor.check();time+=42000;down=false;await server.monitor.check();
  await server.backups.run();
  await get(server,'/admin/manage/'+owner+'/limit/120',admin,'POST',{'X-Drift-Confirm':key});
  const result=await get(server,'/admin/accounts',admin);
  assert.equal(result.operations.devices[0].recent,1);
  assert.equal(result.service.events.length,2);assert.equal(result.service.events[0].duration,42000);
  assert.equal(result.backup.runs[0].state,'verified');assert.ok(result.backup.runs[0].database>0);
  // A duplicate timestamp is rejected without touching the previous backup.
  await assert.rejects(server.backups.run());
  const history=(await get(server,'/admin/accounts',admin)).backup;
  assert.deepEqual(history.runs.map(x=>x.state),['failed','verified']);
  assert.equal(history.count,1);
  assert.ok(!JSON.stringify(history).includes(directory));
  assert.ok(result.operations.admin.some(x=>x.action.includes('limit')));
  assert.ok((await get(server,'/admin/manage/'+owner+'/details',admin)).growth.length);
  for(const value of [key,admin,device,user])assert.ok(!JSON.stringify(result).includes(value));
  await get(server.clientApi,'/admin/accounts',admin,'GET',{},404);
  for(const route of ['/v1/community','/healthz','/v1/notice']){
    const value=JSON.stringify(await get(server.clientApi,route));
    for(const word of ['events','devices','admin','backup','growth',owner])assert.ok(!value.includes(word));
  }
});
