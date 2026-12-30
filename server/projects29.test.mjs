import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {workspace} from './workspace.mjs';

test('only the inviting owner can see pending expiry times, with no identity or code',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('CREATE TABLE items(owner TEXT,file TEXT,size INTEGER,sha256 TEXT)');
  let now=50;
  const work=workspace({db,now:()=>now});
  const list=(owner,inviteStatus=true)=>work.project(owner,{op:'list',inviteStatus});
  assert.deepEqual(list('a'),{items:[]}); // legacy database without collaboration
  db.exec('CREATE TABLE partners(owner TEXT,id TEXT,invite TEXT,expires INTEGER,guest TEXT)');
  const add=db.prepare('INSERT INTO partners VALUES(?,?,?,?,?)');
  add.run('a','waiting','fixture',100,null);
  add.run('a','ended','fixture',50,null);
  add.run('a','accepted',null,100,'b');
  add.run('c','other','fixture',100,null);
  assert.deepEqual(list('a',false),{items:[]});
  assert.deepEqual(list('a'),{items:[],invites:{waiting:100}});
  assert.deepEqual(list('b').invites,{});
  now=100;
  assert.deepEqual(list('a').invites,{});
});
