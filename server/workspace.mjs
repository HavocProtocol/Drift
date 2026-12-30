import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';

function fail(status,message){throw Object.assign(Error(message),{status})}
function check(ok){if(!ok)fail(400,'Invalid library change.')}
function text(s,max,optional=false){
  check(typeof s==='string'&&!/[\u0000-\u001f\u007f]/.test(s)&&s.length<=max&&(optional||s.trim()));
  return s.trim();
}
const mix=/^[0-9a-f]{32}\.mp[34]$/;
const uuid=/^[0-9a-f]{32}$/;
const ranges={speed:[.5,2],pitch:[-12,12],reverb:[0,100],echo:[0,100],bass:[-12,12],treble:[-12,12],width:[0,200]};
export function clean(kind,value){
  if(kind==='profile')return {name:text(value.name,42,true),bio:text(value.bio,160,true)};
  if(kind==='mix'){
    check(Array.isArray(value.tags)&&value.tags.length<=16);
    return {name:text(value.name,260),folder:text(value.folder,48,true),tags:[...new Set(value.tags.map(x=>text(x,48)))]};
  }
  const record={name:text(value.name,60),p:{}};
  for(const [key,[min,max]] of Object.entries(ranges)){
    const n=value.p?.[key];check(Number.isFinite(n)&&n>=min&&n<=max);record.p[key]=n;
  }
  if(value.p.eq!==undefined){
    const eq=value.p.eq;
    check(Array.isArray(eq)&&eq.length===10&&eq.every(n=>Number.isFinite(n)&&Math.abs(n)<=12));
    record.p.eq=eq;
  }
  for(const key of ['warmth','muffle','compressor','limiter','distortion','chorus'])if(value.p[key]!==undefined){
    const n=value.p[key];check(Number.isFinite(n)&&n>=0&&n<=100);record.p[key]=n;
  }
  if(kind==='project'){
    if(value.edit!=null){
      const {start,end,fadeIn,fadeOut,cuts}=value.edit;
      check([start,end,fadeIn,fadeOut].every(n=>Number.isFinite(n)&&n>=0&&n<=1200.001));
      check(Array.isArray(cuts)&&cuts.length<=16);
      let last=start,left=end-start;
      for(const cut of cuts){
        check(Array.isArray(cut)&&cut.length===2&&cut.every(Number.isFinite)&&cut[0]>=last&&cut[1]>cut[0]&&cut[1]<=end);
        last=cut[1];left-=cut[1]-cut[0];
      }
      check(left>=.05&&fadeIn+fadeOut<=left+.00001);
      record.edit={start,end,fadeIn,fadeOut,cuts};
      for(const k of ['reverse','normalize'])if(value.edit[k]!==undefined){
        check(typeof value.edit[k]==='boolean');record.edit[k]=value.edit[k];
      }
    }
    if(value.look){
      const style=value.look,o={};
      for(const k of ['accent','particle']){check(/^#[a-f0-9]{6}$/i.test(style[k]));o[k]=style[k]}
      for(const k of ['brightness','blur','saturation','sensitivity','density','scale','x','y','size','dx','dy','tx','ty','font']){
        check(Number.isFinite(style[k])&&style[k]>=0&&style[k]<=200);o[k]=style[k];
      }
      check(['classic','circle','bars','wave'].includes(style.style)&&['cat','owl'].includes(style.character));
      record.look={...o,style:style.style,character:style.character,placed:style.placed===true,metadata:style.metadata===true,caption:text(style.caption,100,true)};
    }
    record.track=text(value.track,260);
    check(Number.isInteger(value.visual)&&value.visual>=0&&value.visual<=7);
    record.visual=value.visual;
    for(const key of ['enabled','spectrum','particles','reactive','dancer']){check(typeof value[key]==='boolean');record[key]=value[key]}
  }
  return record;
}

export function workspace({db,now,quota,content,busy,membership,changed,revoke,locked}){
  db.exec("PRAGMA secure_delete=ON;"+
    "CREATE TABLE IF NOT EXISTS studios(owner TEXT,id TEXT,rev INTEGER,token TEXT,size INTEGER,PRIMARY KEY(owner,id));"+
    "CREATE TABLE IF NOT EXISTS studio_pending(owner TEXT,id TEXT,token TEXT,rev INTEGER,size INTEGER,part INTEGER,touched INTEGER,PRIMARY KEY(owner,id,token));"+
    "CREATE TABLE IF NOT EXISTS studio_parts(owner TEXT,id TEXT,token TEXT,part INTEGER,data BLOB,PRIMARY KEY(owner,id,token,part));"+
    "CREATE TABLE IF NOT EXISTS documents(owner TEXT,kind TEXT,id TEXT,rev INTEGER,value TEXT,PRIMARY KEY(owner,kind,id));"+
    "CREATE TABLE IF NOT EXISTS removed(owner TEXT,file TEXT,sha256 TEXT,PRIMARY KEY(owner,file));"+
    "CREATE TABLE IF NOT EXISTS devices(owner TEXT,id TEXT,platform TEXT,seen INTEGER,PRIMARY KEY(owner,id));"+
    "CREATE TABLE IF NOT EXISTS controls(owner TEXT PRIMARY KEY,suspended INTEGER DEFAULT 0,cap INTEGER,avatar TEXT);"+
    "CREATE TABLE IF NOT EXISTS retired(subject TEXT PRIMARY KEY);"+
    "CREATE TABLE IF NOT EXISTS actions(seq INTEGER PRIMARY KEY,at INTEGER,action TEXT,subject TEXT);"+
    "CREATE TABLE IF NOT EXISTS config(name TEXT PRIMARY KEY,value TEXT);");
  const sql=s=>db.prepare(s);
  sql("INSERT OR IGNORE INTO config VALUES('salt',?)").run(randomBytes(32).toString('hex'));
  const salt=sql("SELECT value FROM config WHERE name='salt'").get().value;
  const subject=owner=>createHash('sha256').update(salt+owner).digest('hex');
  const controls=sql('SELECT * FROM controls WHERE owner=?');
  const removed=sql('SELECT file,sha256 FROM removed WHERE owner=?');
  const item=sql('SELECT * FROM items WHERE owner=? AND file=?');
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
  // Preserve interrupted 2.7 uploads during the first upgrade. No media rows move.
  if(sql("PRAGMA table_info(studio_pending)").all().filter(c=>c.pk).length===1){
    transaction(()=>db.exec(
      "CREATE TABLE staged28(owner TEXT,id TEXT,token TEXT,rev INTEGER,size INTEGER,part INTEGER,touched INTEGER,PRIMARY KEY(owner,id,token));"+
      "INSERT INTO staged28 SELECT owner,id,token,rev,size,part,touched FROM studio_pending;"+
      "DROP TABLE studio_pending;ALTER TABLE staged28 RENAME TO studio_pending;"
    ));
  }
  function audit(owner,action){
    sql('INSERT INTO actions(at,action,subject) VALUES(?,?,?)').run(now(),action,subject(owner).slice(0,12));
    sql('DELETE FROM actions WHERE at<? OR seq<=(SELECT max(seq)-1000 FROM actions)').run(now()-30*86400000);
  }
  function allowed(owner){
    if(sql('SELECT 1 FROM retired WHERE subject=?').get(subject(owner)))fail(410,'Account removed.');
    if(controls.get(owner)?.suspended)fail(403,'Account suspended.');
  }
  function login(owner,avatar){
    allowed(owner);
    sql('INSERT INTO controls(owner,avatar) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET avatar=excluded.avatar')
      .run(owner,/^(a_)?[0-9a-f]{32}$/.test(avatar||'')?avatar:null);
  }
  function touch(owner,header){
    const m=/^(Windows|Android)\/([0-9a-f]{32})$/.exec(header||'');
    if(!m)return;
    const time=now();
    sql('INSERT INTO devices VALUES(?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET seen=excluded.seen WHERE excluded.seen-seen>=30000')
      .run(owner,m[2],m[1],time);
    sql('UPDATE accounts SET seen=? WHERE owner=? AND seen<?').run(time,owner,time-30000);
    sql('DELETE FROM devices WHERE owner=? AND (seen<? OR id NOT IN (SELECT id FROM devices WHERE owner=? ORDER BY seen DESC LIMIT 20))')
      .run(owner,time-90*86400000,owner);
  }
  function devices(owner){
    return sql('SELECT substr(id,1,6) AS label,platform,seen FROM devices WHERE owner=? AND seen>=? ORDER BY seen DESC')
      .all(owner,now()-90*86400000);
  }
  function guard(owner){
    if(locked()||busy.has(owner))fail(409,'Transfer or backup in progress. Try again.');
  }
  function removeMix(owner,file,action){
    guard(owner);check(mix.test(file));
    const row=item.get(owner,file);
    if(!row)fail(404,'Mix not found.');
    transaction(()=>{
      sql('INSERT OR REPLACE INTO removed VALUES(?,?,?)').run(owner,file,row.sha256);
      sql('DELETE FROM items WHERE owner=? AND file=?').run(owner,file);
      sql("DELETE FROM documents WHERE owner=? AND kind='mix' AND id=?").run(owner,file);
      audit(owner,action);
    });
    changed();fs.rmSync(path.join(content,owner,file),{force:true});
  }
  function erase(owner,action){
    guard(owner);
    transaction(()=>{
      for(const table of ['studios','studio_pending','studio_parts','documents','removed','devices','items','controls','accounts'])sql('DELETE FROM '+table+' WHERE owner=?').run(owner);
      sql('INSERT OR IGNORE INTO retired VALUES(?)').run(subject(owner));
      audit(owner,action);
    });
    revoke(owner);changed();
    // Only this owner's validated server media directory belongs to the account.
    fs.rmSync(path.join(content,owner),{recursive:true,force:true});
  }
  // Concurrent editors stage independent packages. Publish by switching the
  // pointer only after the final part is present, retaining the old revision
  // through disconnects. SQLite snapshots include both metadata and bytes.
  const partSize=196608;
  const studioUsage=owner=>sql('SELECT coalesce(sum(size),0) AS n FROM studios WHERE owner=?').get(owner).n;
  function expire(){
    sql('DELETE FROM studio_parts WHERE (owner,id,token) IN (SELECT owner,id,token FROM studio_pending WHERE touched<?)').run(now()-86400000);
    sql('DELETE FROM studio_pending WHERE touched<?').run(now()-86400000);
  }
  function project(owner,cmd){
    check(cmd&&typeof cmd==='object');
    const {op,id,token,rev,size,part}=cmd;
    if(op==='list'){
      const result={items:sql('SELECT id,rev,token,size FROM studios WHERE owner=?').all(owner)};
      // Optional on upgraded clients. Only return expiry times to the owner.
      // The invitation and the editor's identity never enter the project list.
      if(cmd.inviteStatus===true&&sql("SELECT 1 FROM sqlite_master WHERE type='table' AND name='partners'").get()){
        const waiting=sql('SELECT id,expires FROM partners WHERE owner=? AND guest IS NULL AND expires>?').all(owner,now());
        result.invites=Object.fromEntries(waiting.map(p=>[p.id,p.expires]));
      }
      return result;
    }
    check(typeof id==='string'&&uuid.test(id)&&typeof token==='string'&&uuid.test(token));
    const live=sql('SELECT rev,token,size FROM studios WHERE owner=? AND id=?').get(owner,id);
    const conflict=()=>fail(409,'Project changed. Refresh or save a separate copy.');
    if(op==='commit'&&live?.token===token&&live.rev===rev+1&&live.size===size)return {rev:live.rev};
    if((live?.rev??0)!==rev)conflict();
    if(op==='get'){
      if(!live||token!==live.token)conflict();
      check(Number.isSafeInteger(part)&&part>=0&&part<Math.ceil(live.size/partSize));
      if(cmd.count!==undefined){
        check(Number.isInteger(cmd.count)&&cmd.count>0&&cmd.count<=4);
        const count=Math.min(cmd.count,Math.ceil(live.size/partSize)-part);
        const rows=sql('SELECT part,data FROM studio_parts WHERE owner=? AND id=? AND token=? AND part>=? ORDER BY part LIMIT ?')
          .all(owner,id,token,part,count);
        if(rows.length!==count||rows.some((r,i)=>r.part!==i+part))fail(503,'Part unavailable.');
        return {parts:rows.map(r=>Buffer.from(r.data).toString('base64'))};
      }
      const row=sql('SELECT data FROM studio_parts WHERE owner=? AND id=? AND token=? AND part=?').get(owner,id,token,part);
      if(!row)fail(503,'Part unavailable.');
      return {data:Buffer.from(row.data).toString('base64')};
    }
    guard(owner);
    function discardStages(except=''){
      sql('DELETE FROM studio_parts WHERE owner=? AND id=? AND token<>? AND token IN (SELECT token FROM studio_pending WHERE owner=? AND id=?)').run(owner,id,except,owner,id);
      sql('DELETE FROM studio_pending WHERE owner=? AND id=?').run(owner,id);
    }
    const clear=()=>sql('DELETE FROM studio_parts WHERE owner=? AND id=? AND token=?').run(owner,id,live.token);
    if(op==='remove'){
      if(!live||live.token!==token)conflict();
      transaction(()=>{clear();discardStages();sql('DELETE FROM studios WHERE owner=? AND id=?').run(owner,id)});
      changed();return {removed:true};
    }
    check(Number.isSafeInteger(size)&&size>16&&size<=268435456&&token!==live?.token);
    const pending=sql('SELECT * FROM studio_pending WHERE owner=? AND id=? AND token=?').get(owner,id,token);
    const same=pending&&pending.token===token&&pending.id===id&&pending.size===size&&pending.rev===rev;
    function capacity(){
      const mixes=sql('SELECT coalesce(sum(size),0) AS bytes FROM items WHERE owner=?').get(owner).bytes;
      const other=sql('SELECT coalesce(sum(size),0) AS n FROM studio_pending WHERE owner=? AND (id<>? OR token<>?)').get(owner,id,token);
      if(mixes+studioUsage(owner)+other.n+size-(live?.size||0)>limit(owner))fail(413,'Account storage limit reached.');
      if(!live&&sql('SELECT count(*) AS n FROM studios WHERE owner=?').get(owner).n>=100)fail(413,'Project limit reached.');
    }
    if(op==='begin'){
      if(same){
        sql('UPDATE studio_pending SET touched=? WHERE owner=? AND id=? AND token=?').run(now(),owner,id,token);
        return {part:pending.part};
      }
      if(pending)conflict();
      if(sql('SELECT count(*) AS n FROM studio_pending WHERE owner=?').get(owner).n>=4)fail(409,'Finish a pending project first.');
      capacity();
      sql('INSERT INTO studio_pending VALUES(?,?,?,?,?,0,?)').run(owner,id,token,rev,size,now());
      return {part:0};
    }
    if(!same)conflict();
    if(op==='part'){
      if(!Number.isSafeInteger(part)||part<0||part>pending.part)conflict();
      const n=Math.min(size-part*partSize,partSize);
      check(n>0&&typeof cmd.data==='string'&&cmd.data.length===4*Math.ceil(n/3));
      const data=Buffer.from(cmd.data,'base64');check(data.length===n&&data.toString('base64')===cmd.data);
      if(part<pending.part){
        const prior=sql('SELECT data FROM studio_parts WHERE owner=? AND id=? AND token=? AND part=?').get(owner,id,token,part);
        if(!prior||!data.equals(prior.data))conflict();
        return {part:pending.part};
      }
      transaction(()=>{
        sql('INSERT INTO studio_parts VALUES(?,?,?,?,?)').run(owner,id,token,part,data);
        sql('UPDATE studio_pending SET part=part+1,touched=? WHERE owner=? AND id=? AND token=?').run(now(),owner,id,token);
      });
      return {part:part+1};
    }
    check(op==='commit'&&pending.part===Math.ceil(size/partSize));capacity();
    transaction(()=>{
      if(live)clear();
      sql('INSERT INTO studios VALUES(?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET token=excluded.token,size=excluded.size,rev=excluded.rev').run(owner,id,rev+1,token,size);
      discardStages(token);
    });
    changed();return {rev:rev+1};
  }
  function snapshot(owner){
    return {studioVersion:1,editorVersion:2,member:membership.status(owner),documents:sql('SELECT kind,id,rev,value FROM documents WHERE owner=?').all(owner).map(r=>({...r,value:JSON.parse(r.value)})),
      deleted:removed.all(owner).map(r=>r.file),devices:devices(owner),avatar:!!controls.get(owner)?.avatar,quota:limit(owner)};
  }
  function limit(owner){return controls.get(owner)?.cap??quota}
  async function change(owner,input,reauth,challenge){
    check(typeof input==='string'&&input.length<8192);
    let cmd;
    try{cmd=JSON.parse(Buffer.from(input,'base64').toString('utf8'))}catch{check(false)}
    check(cmd&&typeof cmd==='object');
    if(challenge?.(cmd))return {challenge:true};
    const {op,kind,id,value}=cmd;
    if(op==='membership')return {member:membership.status(owner)};
    if(op==='read')return snapshot(owner);
    if(op==='redeem')return membership.redeem(owner,cmd.code,()=>{reauth();allowed(owner)});
    if(op==='avatar'){
      const icon=controls.get(owner)?.avatar;
      if(!icon)return {};
      const response=await fetch('https://cdn.discordapp.com/avatars/'+owner+'/'+icon+'.png?size=128',
        {redirect:'error',signal:AbortSignal.timeout(6000)});
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/png'))return {};
      const bytes=Buffer.from(await response.arrayBuffer());
      if(bytes.length>256000)return {};
      return {image:'data:image/png;base64,'+bytes.toString('base64')};
    }
    if(op==='erase'){check(cmd.confirm==='DELETE');erase(owner,'Account removed by owner');return {erased:true}}
    if(op==='deleteMix'){check(cmd.confirm==='DELETE');removeMix(owner,text(id,36),'Mix removed by owner');return snapshot(owner)}
    check(['preset','project','profile','mix'].includes(kind)&&typeof id==='string'&&
      (kind==='profile'?id==='me':kind==='mix'?mix.test(id):uuid.test(id)));
    if(kind==='mix'&&!item.get(owner,id))fail(404,'Wait for this mix to finish uploading.');
    const current=sql('SELECT rev,value FROM documents WHERE owner=? AND kind=? AND id=?').get(owner,kind,id);
    if(op==='remove'&&['project','preset'].includes(kind)){
      if(current&&cmd.rev!==current.rev)fail(409,'Library changed on another device.');
      sql('DELETE FROM documents WHERE owner=? AND kind=? AND id=?').run(owner,kind,id);
    }else{
      check(op==='save'&&value&&typeof value==='object');
      const record=clean(kind,value),encoded=JSON.stringify(record);
      if(current?.value===encoded)return snapshot(owner);
      if((current?.rev||0)!==cmd.rev)fail(409,'Library changed on another device.');
      const total=sql('SELECT count(*) AS n,coalesce(sum(length(CAST(value AS BLOB))),0) AS bytes FROM documents WHERE owner=?').get(owner);
      if((!current&&total.n>=5500)||total.bytes+Buffer.byteLength(encoded)-Buffer.byteLength(current?.value||'')>1500000)
        fail(413,'Library details limit reached.');
      transaction(()=>{
        sql('INSERT OR REPLACE INTO documents VALUES(?,?,?,?,?)').run(owner,kind,id,cmd.rev+1,encoded);
        if(kind==='mix')sql('UPDATE items SET name=? WHERE owner=? AND file=?').run(record.name,owner,id);
      });
    }
    return snapshot(owner);
  }
  function manage(owner,action,param){
    if(!sql('SELECT 1 FROM accounts WHERE owner=?').get(owner))fail(404,'No such account.');
    if(action==='details')return {devices:devices(owner),suspended:!!controls.get(owner)?.suspended,quota:limit(owner),
      mixes:sql('SELECT file,name,size FROM items WHERE owner=? ORDER BY created DESC').all(owner),
      history:sql('SELECT at,action FROM actions WHERE subject=? AND at>=? ORDER BY seq DESC LIMIT 30').all(subject(owner).slice(0,12),now()-30*86400000)};
    if(action==='erase')erase(owner,'Account erased by administrator');
    else if(action==='remove')removeMix(owner,param,'Mix erased by administrator');
    else{
      guard(owner);
      sql('INSERT OR IGNORE INTO controls(owner) VALUES(?)').run(owner);
      if(action==='limit'){
        check(/^[1-9]\d{0,5}$/.test(param));
        sql('UPDATE controls SET cap=? WHERE owner=?').run(Number(param)*1048576,owner);
      }else if(action==='suspend'||action==='resume'){
        sql('UPDATE controls SET suspended=? WHERE owner=?').run(action==='suspend'?1:0,owner);
        if(action==='suspend')revoke(owner);
      }else fail(404,'Unknown action.');
      audit(owner,action==='limit'?'Quota set to '+param+' MiB':action==='suspend'?'Suspended':'Reinstated');
      changed();
    }
    return {ok:true};
  }
  return {allowed,login,touch,limit,studioUsage,project,expire,deleted:owner=>removed.all(owner),change,manage,audit,
    blocked:(owner,file)=>!!sql('SELECT 1 FROM removed WHERE owner=? AND file=?').get(owner,file)};
}
