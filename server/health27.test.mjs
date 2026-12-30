import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createService} from './server.mjs';

test('Only the authenticated dashboard gets uptime, route failures and storage warnings',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'drift-routes-'));
  let now=Date.now(),down=true;
  const key=randomBytes(32).toString('hex'), origin='https://drift.test:8443';
  const server=createService({directory,adminKey:key,applicationId:'100000000000000000',origin,now:()=>now,
    enableClientApi:true,routeProbe:async name=>name!=='sync'||!down});
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    rmSync(directory,{force:true,recursive:true});
  });
  for(const s of [server,server.clientApi]){
    s.listen(0,'127.0.0.1');await once(s,'listening');
  }
  const req=(s,path,token,method='GET')=>fetch('http://127.0.0.1:'+s.address().port+path,{
    method,headers:token?{Authorization:'Bearer '+token,Origin:origin}:{}});
  assert.equal((await req(server.clientApi,'/admin/accounts')).status,404);
  assert.equal((await req(server,'/admin/accounts')).status,401);
  const admin=async()=>(await (await req(server,'/admin/session',key,'POST')).json()).session;
  const metrics=async session=>(await(await req(server,'/admin/accounts',session)).json()).service;
  const session=await admin();
  assert.ok(await metrics(session),'Missing private diagnostics');
  await server.monitor.check();
  now+=35000;
  const first=await metrics(session);
  assert.equal(first.uptime,35);
  assert.equal(first.routes.sync.state,'unreachable');
  assert.equal(first.routes.site.state,'ok');
  assert.equal(first.routes.sync.failures,1);
  assert.equal(first.backup,'pending');
  assert.equal((await req(server.clientApi,'/healthz')).headers.get('x-drift-service'),'client');
  assert.equal((await req(server,'/healthz')).headers.get('x-drift-service'),'private');
  assert.deepEqual(await (await req(server.clientApi,'/healthz')).json(),{status:'ok'});
  down=false;
  await server.monitor.check();
  const latest=await metrics(session);
  assert.equal(latest.routes.sync.state,'ok');
  assert.equal(latest.routes.sync.successes,1);
  assert.equal(latest.routes.sync.failures,1);
  await server.backups.run();
  assert.equal((await metrics(session)).backup,'verified');
  now+=26*3600000;
  assert.equal((await metrics(await admin())).backup,'overdue');
  const warning=server.monitor.report({failed:true},20,15);
  assert.equal(warning.backup,'failed');
  assert.equal(warning.storage,'low');
});
