import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {workspace} from './workspace.mjs';
import {createService} from './server.mjs';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {request} from 'node:http';

const owner='100000000000000001',block=196608;
const a={id:'a'.repeat(32),token:'1'.repeat(32),size:block+10,rev:0};
const b={...a,id:'b'.repeat(32),token:'2'.repeat(32)};
const edit={...a,token:'3'.repeat(32)};
const part=(d,n,value=1)=>({...d,op:'part',part:n,data:Buffer.alloc(n?10:block,value).toString('base64')});
const conflict=e=>e.status===409;
function fixture(t,quota=16*block){
  const dir=mkdtempSync(join(tmpdir(),'drift-sync28-'));
  let db,work,clock=100000;
  function restart(){
    db?.close();
    db=new DatabaseSync(join(dir,'fixture.sqlite'));
    db.exec('CREATE TABLE IF NOT EXISTS items(owner TEXT,file TEXT,size INTEGER);');
    work=workspace({db,content:dir,quota,busy:new Set(),locked:()=>false,now:()=>clock,changed(){}});
  }
  restart();
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
  return {restart,call:cmd=>work.project(owner,cmd),expire:()=>{clock+=86400001;work.expire()}};
}

test('parallel projects and concurrent edits retain separate resumable stages after process loss',t=>{
  const {call,restart}=fixture(t);
  for(const d of [a,b,edit]){
    assert.equal(call({...d,op:'begin'}).part,0);
    call(part(d,0));
  }
  restart();
  for(const d of [a,b,edit])assert.equal(call({...d,op:'begin'}).part,1);
  for(const d of [a,b,edit])call(part(d,1));
  assert.equal(call({...edit,op:'commit'}).rev,1);
  assert.throws(()=>call({...a,op:'commit'}),conflict);
  assert.equal(call({...b,op:'commit'}).rev,1);
  assert.deepEqual(call({op:'list'}).items.map(d=>d.token).sort(),[b.token,edit.token]);
});

test('lost part and commit acknowledgements are replayable only for the same content',t=>{
  const {call}=fixture(t);
  call({...a,op:'begin'});call(part(a,0));
  assert.equal(call(part(a,0)).part,1);
  assert.throws(()=>call(part(a,0,7)),conflict);
  call(part(a,1));call({...a,op:'commit'});
  assert.equal(call({...a,op:'commit'}).rev,1);
  assert.throws(()=>call({...a,op:'commit',size:a.size+1}),conflict);
});

test('batched download returns consecutive ordered parts and preserves single reads',t=>{
  const {call}=fixture(t);
  call({...a,op:'begin'});call(part(a,0));call(part(a,1,2));call({...a,op:'commit'});
  const get={...a,op:'get',part:0,rev:1};
  assert.equal(call(get).data,part(a,0).data);
  const batch=call({...get,count:4});
  assert.equal(batch.parts?.length,2);
  assert.equal(batch.parts[1],part(a,1,2).data);
  assert.throws(()=>call({...get,count:1000}),e=>e.status===400);
});
test('unpublished writes cannot multiply account quota and expire without touching committed media',t=>{
  const {call,expire}=fixture(t,a.size+10);
  call({...a,op:'begin'});call(part(a,0));
  assert.throws(()=>call({...b,op:'begin'}),e=>e.status===413);
  expire();assert.equal(call({...b,op:'begin'}).part,0);
  assert.deepEqual(call({op:'list'}).items,[]);
});

test('a pending 2.7 stage survives the composite-key upgrade',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    db.exec('CREATE TABLE items(owner TEXT,file TEXT,size INTEGER);'+
      'CREATE TABLE studio_pending(owner TEXT PRIMARY KEY,id TEXT,token TEXT,rev INTEGER,size INTEGER,part INTEGER,touched INTEGER);'+
      'CREATE TABLE studio_parts(owner TEXT,id TEXT,token TEXT,part INTEGER,data BLOB,PRIMARY KEY(owner,id,token,part));');
    db.prepare('INSERT INTO studio_pending VALUES(?,?,?,?,?,?,?)').run(owner,a.id,a.token,0,a.size,1,Date.now());
    db.prepare('INSERT INTO studio_parts VALUES(?,?,?,?,?)').run(owner,a.id,a.token,0,Buffer.alloc(block,1));
    const work=workspace({db,now:Date.now,quota:16*block,busy:new Set(),locked:()=>false,changed(){}});
    const call=cmd=>work.project(owner,cmd);
    assert.equal(call({...a,op:'begin'}).part,1);
    call(part(a,1));assert.equal(call({...a,op:'commit'}).rev,1);
    assert.equal(call({...a,op:'get',part:0,rev:1}).data,part(a,0).data);
  }finally{db.close()}
});

test('loopback follows a lost HTTP response with an authenticated resume after restart',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'drift-resume28-'));
  const applicationId='10000000000000000';
  let service,url,headers;
  async function stop(){
    if(!service?.listening)return;
    const closed=once(service,'close');service.close();service.closeAllConnections();await closed;
  }
  t.after(async()=>{await stop();rmSync(directory,{recursive:true,force:true})});
  async function start(){
    await stop();
    service=createService({directory,origin:'https://fixture.invalid',applicationId,adminKey:randomBytes(32).toString('hex'),
      authorize:async()=>({application:{id:applicationId},scopes:['identify'],user:{id:owner,username:'qa'},expires:new Date(Date.now()+3600000).toISOString()})});
    service.listen(0,'127.0.0.1');await once(service,'listening');
    const base='http://127.0.0.1:'+service.address().port+'/v1/';
    const login=await fetch(base+'session',{method:'POST',headers:{Authorization:'Bearer fixture'}});
    const {session}=await login.json();
    url=base+'workspace';headers={Authorization:'Bearer '+session,'X-Drift-Project':'1','Content-Type':'application/json'};
  }
  const call=async cmd=>{
    const res=await fetch(url,{method:'POST',headers,body:JSON.stringify(cmd)});
    assert.equal(res.status,200);return res.json();
  };
  await start();
  assert.equal((await call({...a,op:'begin'})).part,0);
  const body=JSON.stringify(part(a,0));
  await new Promise((resolve,reject)=>{
    const req=request(url,{method:'POST',headers:{...headers,'Content-Length':Buffer.byteLength(body)}},res=>{
      res.destroy();resolve();
    });
    req.on('error',reject);req.end(body);
  });
  await start();
  assert.equal((await call({...a,op:'begin'})).part,1);
  assert.equal((await call({op:'list'})).items.length,0);
  await call(part(a,1));
  assert.equal((await call({...a,op:'commit'})).rev,1);
  assert.equal((await call({op:'list'})).items.length,1);
});
