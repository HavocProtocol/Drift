// Real loopback server, disposable storage and simulated sign-in only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createService} from './server.mjs';

const media=readFileSync(new URL('../ui/demo.mp3',import.meta.url)).subarray(0,64000);
const digest=createHash('sha256').update(media).digest('hex');
const file='a'.repeat(32)+'.mp3',copy='b'.repeat(32)+'.mp3';
const one='100000000000000001',two='100000000000000002';
async function setup(t){
  const directory=mkdtempSync(join(tmpdir(),'drift-resume-'));
  const applicationId='10000000000000000';
  let server,base,key,now=Date.now();
  async function stop(){
    if(!server?.listening)return;
    const closed=once(server,'close');
    server.close();server.closeAllConnections();await closed;
  }
  t.after(async()=>{await stop();rmSync(directory,{recursive:true,force:true})});
  const request=(route,method='GET',headers={},body)=>fetch(base+'/v1/'+route,{method,headers:{Authorization:'Bearer '+key,...headers},body});
  async function login(owner){
    key=owner;
    key=(await (await request('session','POST')).json()).session;
    assert.ok(key);
  }
  async function start(){
    await stop();
    server=createService({directory,origin:'https://fixture.invalid',applicationId,
      maximum:media.length,quota:media.length*2,adminKey:randomBytes(32).toString('hex'),now:()=>now,
      authorize:async id=>({application:{id:applicationId},scopes:['identify'],user:{id,username:'qa'},expires:new Date(now+3600000).toISOString()})});
    server.listen(0,'127.0.0.1');await once(server,'listening');
    base='http://127.0.0.1:'+server.address().port;await login(one);
  }
  await start();
  const put=(name,body,offset,extra={})=>request('items/'+name,'PUT',{
    'X-Drift-Meta':Buffer.from(JSON.stringify({file:name,name:name.slice(0,1),format:'mp3',size:media.length,visual:1,seconds:1,created:1})).toString('base64'),
    'X-Drift-SHA256':digest,...(offset==null?{}:{'X-Drift-Offset':String(offset),'X-Drift-Size':String(media.length)}),...extra},body);
  const index=async()=>(await request('items')).json();
  return {index,request,login,put,start,expire:()=>{now+=2*86400000}};
}

test('upload checkpoints survive restart, isolate owners and reject overlapping writes',async t=>{
  const {put,start,login,index,request}=await setup(t);
  assert.equal((await index()).transferVersion,1);
  assert.equal((await put(file,media.subarray(0,16000),0)).status,202);
  await start();
  assert.deepEqual((await index()).items,[]);
  assert.deepEqual((await index()).partial,[{file,size:64000,sha256:digest,done:16000}]);
  assert.equal((await request('items/'+file)).status,404);
  await login(two);
  assert.deepEqual((await index()).partial,[]);
  assert.equal((await put(file,media.subarray(16000),16000)).status,409);
  await login(one);
  assert.equal((await put(file,media.subarray(15000),15000)).status,409);
  assert.equal((await put(file,media.subarray(16000),16000)).status,201);
  assert.deepEqual((await index()).partial,[]);
  assert.deepEqual(Buffer.from(await (await request('items/'+file)).arrayBuffer()),media);
});

test('legacy upload, ranged download and same-account media reuse preserve distinct edits',async t=>{
  const {put,login,index,request}=await setup(t);
  assert.equal((await put(file,media)).status,201);
  const range=await request('items/'+file,'GET',{Range:'bytes=1000-'});
  assert.equal(range.status,206);
  assert.equal(range.headers.get('content-range'),'bytes 1000-63999/64000');
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),media.subarray(1000));
  assert.equal((await request('items/'+file,'GET',{Range:'bytes=64000-'})).status,416);
  const reuse=()=>put(copy,Buffer.alloc(0),0,{'X-Drift-Source':file});
  await login(two);assert.equal((await reuse()).status,409);
  await login(one);assert.equal((await reuse()).status,201);
  assert.deepEqual((await index()).items.map(x=>x.name).sort(),['a','b']);
  assert.deepEqual(Buffer.from(await (await request('items/'+copy)).arrayBuffer()),media);
});

test('corrupt and abandoned transfers cannot become library items or retain storage permanently',async t=>{
  const {put,index,expire,start}=await setup(t);
  assert.equal((await put(file,media.subarray(0,8000),0)).status,202);
  assert.equal((await put(file,Buffer.alloc(56000),8000)).status,400);
  assert.deepEqual((await index()).items,[]);
  assert.deepEqual((await index()).partial,[]);
  assert.equal((await put(file,media.subarray(0,8000),0)).status,202);
  expire();await start();
  assert.deepEqual((await index()).partial,[]);
});
