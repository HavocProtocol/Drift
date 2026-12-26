// Offline browser test. Use synthetic data only and never include the input in assertion output.
import {chromium} from 'playwright-core';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try{
  const p=await browser.newPage({viewport:{width:360,height:740}});
  let external=false;
  await p.route(/^https?:/,r=>{external=true;return r.abort()});
  await p.goto(new URL('../server/Admin-Setup.html',import.meta.url).href);
  await p.fill('#key','short');
  await p.click('#make');
  assert.ok(await p.isVisible('#entry'));
  const value=randomBytes(36).toString('base64url');
  const expected='DRIFT_ADMIN_KEY_SHA256='+createHash('sha256').update(value).digest('hex');
  await p.fill('#key',value);
  await p.click('#make');
  await p.waitForSelector('#line',{timeout:7000});
  assert.ok(await p.inputValue('#line')===expected);
  assert.ok(await p.inputValue('#key')==='');
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.click('#reset');
  assert.ok(await p.inputValue('#line')==='');
  assert.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
  assert.equal(external,false);
  console.log('Admin Setup offline verifier, field cleanup and narrow layout passed.');
}finally{await browser.close()}

