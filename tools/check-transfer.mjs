// Run the existing Windows QA executable against an isolated, loopback-only Drift Home.
import {createService} from '../server/server.mjs';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const directory=mkdtempSync(join(tmpdir(),'drift-transfer-test-'));
const applicationId='10000000000000000',adminKey=randomBytes(32).toString('hex');
let calls=0;
const service=createService({directory,adminKey,origin:'https://fixture.invalid',applicationId,
  authorize:async token=>{
    assert.equal(token,'fixture');calls++;
    return {application:{id:applicationId},scopes:['identify'],expires:new Date(Date.now()+3600000).toISOString(),
      user:{id:'10000000000000001',username:'qa'}};
  }});
try{
  service.listen(0,'127.0.0.1');await once(service,'listening');
  const base='http://127.0.0.1:'+service.address().port;
  const verify=spawn('pwsh',['-NoProfile','-File','verify.ps1'],{stdio:'inherit',windowsHide:true,env:{...process.env,DRIFT_QA_HOME:base}});
  assert.equal((await once(verify,'exit'))[0],0);
  const get=async(path,key,method='GET')=>(await fetch(base+path,{method,headers:{authorization:'Bearer '+key}})).json();
  const admin=await get('/admin/session',adminKey,'POST');
  const {accounts}=await get('/admin/accounts',admin.session);
  assert.equal(calls,1);assert.equal(accounts.length,1);assert.equal(accounts[0].mixes,2);
  assert.ok(accounts[0].bytes>0);
  console.log('Windows transfer and storage checks passed. Both saves used one verified session.');
}finally{
  service.close();service.closeAllConnections();await once(service,'close');
  rmSync(directory,{recursive:true,force:true});
}
