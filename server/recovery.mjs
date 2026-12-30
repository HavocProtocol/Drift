import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {Writable} from 'node:stream';
import {createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

// This module never serves a route. Store a second copy on persistent phone
// storage. Shared, encrypted media objects keep seven days of snapshots small.
const day=86400000, stamp=/^\d{13}\.dbx$/, object=/^[0-9a-f]{64}\.media$/;
const join=path.join;
const list=dir=>fs.readdirSync(dir).filter(n=>stamp.test(n)).sort();
const privateMode={mode:0o600,flags:'wx',flush:true};
function getKey(dir,create=false){
  const file=join(dir,'.key');
  if(create&&!fs.existsSync(file)&&!fs.readdirSync(dir).some(n=>stamp.test(n)||object.test(n)))
    fs.writeFileSync(file,randomBytes(32),{mode:0o600,flag:'wx',flush:true});
  const key=fs.readFileSync(file);
  if(key.length!==32)throw Error('Invalid backup key');
  return key;
}
async function seal(src,temp,key,label){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(label));
  async function* encrypt(){
    yield iv;
    for await(const chunk of fs.createReadStream(src))yield cipher.update(chunk);
    yield cipher.final();yield cipher.getAuthTag();
  }
  await pipeline(encrypt(),fs.createWriteStream(temp,privateMode));
}
async function open(src,dest,key,label,expected){
  const len=fs.statSync(src).size;
  if(len<=28||expected&&len!==expected.size+28)throw Error('Incomplete snapshot');
  const iv=Buffer.alloc(12),tag=Buffer.alloc(16);
  const fd=fs.openSync(src,'r');
  try{fs.readSync(fd,iv,0,12,0);fs.readSync(fd,tag,0,16,len-16)}finally{fs.closeSync(fd)}
  const decipher=createDecipheriv('aes-256-gcm',key,iv);
  decipher.setAAD(Buffer.from(label));decipher.setAuthTag(tag);
  const hash=createHash('sha256');
  decipher.on('data',chunk=>hash.update(chunk));
  await pipeline(fs.createReadStream(src,{start:12,end:len-17}),decipher,
    dest?fs.createWriteStream(dest,privateMode):new Writable({write(chunk,enc,cb){cb()}}));
  if(expected&&hash.digest('hex')!==expected.sha256)throw Error('Incorrect recording');
}
function records(file){
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    if(db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())
      throw Error('Database integrity check failed');
    const rows=db.prepare('SELECT owner,file,size,sha256 FROM items').all();
    for(const r of rows)if(!/^[1-9][0-9]{14,20}$/.test(r.owner)||!/^[a-f0-9]{32}\.mp[34]$/.test(r.file)||
      !object.test(r.sha256+'.media')||!Number.isSafeInteger(r.size)||r.size<=0)throw Error('Invalid media index');
    return rows;
  }finally{db.close()}
}
function protectSpace(dir,reserve,size){
  const stat=fs.statfsSync(dir);
  if(stat.bavail*stat.bsize<reserve+size+1048576)throw Error('Storage reserve reached');
}
export function recovery({db,directory,content,now=Date.now,reserve=0,changed=()=>{},maintenance=()=>{}}){
  const dir=join(directory,'backups-v1');
  // These records describe completed checks at the time they ran. They
  // contain counts only. Never persist an exception, path or media identifier.
  db.exec('CREATE TABLE IF NOT EXISTS backup_events(seq INTEGER PRIMARY KEY,at INTEGER,finished INTEGER,state TEXT,database INTEGER,mixes INTEGER,bytes INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS restore_drills(seq INTEGER PRIMARY KEY,at INTEGER,finished INTEGER,state TEXT)');
  const drills=()=>db.prepare('SELECT at,finished,state FROM restore_drills ORDER BY seq DESC LIMIT 30').all();
  const recent=()=>db.prepare('SELECT at,finished,state,database,mixes,bytes FROM backup_events ORDER BY seq DESC LIMIT 30').all();
  let active=false,failed=recent()[0]?.state==='failed',timer;
  function status(){
    const names=fs.existsSync(dir)?list(dir):[];
    return {runs:recent(),drills:drills(),history:names.map(n=>Number(n.slice(0,13))),count:names.length,latest:Number(names.at(-1)?.slice(0,13)||0),active,failed};
  }
  async function run(){
    if(active)return;
    active=true;
    const tmp=join(dir,'.work'),started=now();
    let database=0,mixes=0,bytes=0;
    function record(state){
      db.prepare('INSERT INTO backup_events(at,finished,state,database,mixes,bytes) VALUES(?,?,?,?,?,?)')
        .run(started,now(),state,database,mixes,bytes);
      db.prepare('DELETE FROM backup_events WHERE seq<=(SELECT max(seq)-30 FROM backup_events)').run();
    }
    try{
      maintenance();
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      // No live files ever belong to the backup staging directory.
      fs.rmSync(tmp,{recursive:true,force:true});
      fs.mkdirSync(tmp,{mode:0o700});
      const key=getKey(dir,true),name=String(started)+'.dbx';
      if(!stamp.test(name)||fs.existsSync(join(dir,name)))throw Error('Invalid snapshot time');
      const copy=join(tmp,'drift.sqlite'),test=join(tmp,'verified.sqlite');
      protectSpace(dir,reserve,db.prepare('PRAGMA page_count').get().page_count*db.prepare('PRAGMA page_size').get().page_size*4);
      db.prepare('VACUUM INTO ?').run(copy);
      await seal(copy,join(tmp,name),key,name);
      await open(join(tmp,name),test,key,name);
      const keep=new Set(),verified=records(test);
      database=fs.statSync(test).size;mixes=verified.length;
      for(const r of verified){
        bytes+=r.size;
        const label=r.sha256+'.media';
        if(keep.has(label))continue;
        keep.add(label);
        const dest=join(dir,label),part=join(tmp,label);
        if(!fs.existsSync(dest)){
          protectSpace(dir,reserve,r.size);
          await seal(join(content,r.owner,r.file),part,key,label);
          await open(part,null,key,label,r);
          fs.renameSync(part,dest);
        }else await open(dest,null,key,label,r);
      }
      fs.renameSync(join(tmp,name),join(dir,name));
      // Exercise the operator's actual restore path before expiring older
      // snapshots. A space deferral is distinct from a failed verification.
      fs.rmSync(copy);fs.rmSync(test);
      let state='failed';
      try{
        const stat=fs.statfsSync(dir);
        if(stat.bavail*stat.bsize<reserve+database+bytes+1048576+mixes*4096)state='deferred';
        else{
          const destination=join(fs.mkdtempSync(join(tmp,'drill-')),'restored');
          await restore(directory,destination,name,reserve);
          try{
            const rows=records(join(destination,'drift.sqlite'));
            if(rows.length!==mixes)throw Error('Missing index records');
            for(const r of rows){
              const file=join(destination,'media',r.owner,r.file);
              const hash=createHash('sha256');
              for await(const part of fs.createReadStream(file))hash.update(part);
              if(fs.statSync(file).size!==r.size||hash.digest('hex')!==r.sha256)throw Error('Restored media failed verification');
            }
          }finally{fs.rmSync(destination,{recursive:true,force:true})}
          state='passed';
        }
      }finally{
        if(state==='failed')fs.rmSync(join(dir,name),{force:true});
        db.prepare('INSERT INTO restore_drills(at,finished,state) VALUES(?,?,?)').run(started,now(),state);
        db.prepare('DELETE FROM restore_drills WHERE seq<=(SELECT max(seq)-30 FROM restore_drills)').run();
      }
      const names=list(dir);
      // Check every retained index before collecting unreferenced media.
      for(const id of names.slice(-7)){
        if(id===name)continue;
        const index=join(tmp,id+'.sqlite');
        await open(join(dir,id),index,key,id);
        for(const row of records(index))keep.add(row.sha256+'.media');
        fs.rmSync(index);
      }
      for(const id of names.slice(0,-7))fs.rmSync(join(dir,id));
      for(const n of fs.readdirSync(dir))if(object.test(n)&&!keep.has(n))fs.rmSync(join(dir,n));
      record('verified');failed=false;
    }catch(e){
      failed=true;
      // A full disk can prevent even this small audit write.
      try{record('failed')}catch{}
      throw e;
    }
    finally{
      active=false;
      try{fs.rmSync(tmp,{recursive:true,force:true})}finally{changed()}
    }
  }
  function start(){
    const tick=async()=>{
      try{
        // A crash can leave private staging files even if the new snapshot
        // already has a timestamp. Always clean and retry that interrupted run.
        if(failed||fs.existsSync(join(dir,'.work'))||now()-status().latest>=day){
          await run();
          console.log('Drift Home automatic backup verified.');
        }
      }
      catch{failed=true;console.warn('Drift Home backup needs attention. Check storage and the private backup folder.')}
      if(timer)timer=setTimeout(tick,30*60000).unref();
    };
    timer=setTimeout(tick,5000).unref();
  }
  return {start,stop(){clearTimeout(timer);timer=null},run,status,locked:()=>active};
}

// Restore only to a never-used directory. Do not point the service to the
// recovered copy until the operator has reviewed deletions since that date.
export async function restore(directory,destination,id,reserve=0){
  const dir=join(directory,'backups-v1'),name=id||list(dir).at(-1);
  if(!stamp.test(name))throw Error('Select a valid backup');
  const key=getKey(dir);
  fs.mkdirSync(destination,{mode:0o700});
  try{
    const file=join(destination,'drift.sqlite');
    protectSpace(destination,reserve,fs.statSync(join(dir,name)).size);
    await open(join(dir,name),file,key,name);
    for(const row of records(file)){
      const folder=join(destination,'media',row.owner),label=row.sha256+'.media';
      protectSpace(destination,reserve,row.size);
      fs.mkdirSync(folder,{recursive:true,mode:0o700});
      await open(join(dir,label),join(folder,row.file),key,label,row);
    }
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [cmd,src,dest,id]=process.argv.slice(2);
  if(cmd!=='restore'||!src||!dest||!path.isAbsolute(src)||!path.isAbsolute(dest))
    throw Error('Usage: node recovery.mjs restore /absolute/data /new/target [timestamp.dbx]');
  try{await restore(src,dest,id);console.log('Restored and verified a separate copy. Live data is unchanged.')}
  catch{console.error('Restore stopped. Check snapshot integrity, free space and the destination.');process.exitCode=1}
}
