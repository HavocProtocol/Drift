import {createHash,randomBytes,randomInt,scrypt} from 'node:crypto';
import {promisify} from 'node:util';

const day=86400000,derive=promisify(scrypt);
const tiers=['monthly','yearly','lifetime'];
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const uid=()=>randomBytes(16).toString('hex');
function fail(status,message){throw Object.assign(Error(message),{status})}
function digest(code){return createHash('sha256').update(code).digest('hex')}
function check(ok){if(!ok)fail(400,'Invalid Premium request.')}
function note(value='',max=180){
  check(typeof value==='string'&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value));
  return value.trim();
}
// UTC anniversary at the same time of day, clamped to the last real day.
function through(start,tier){
  if(tier==='lifetime')return null;
  const end=new Date(start),d=end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth()+(tier==='yearly'?12:1));
  const last=new Date(end);last.setUTCMonth(last.getUTCMonth()+1,0);
  end.setUTCDate(Math.min(last.getUTCDate(),d));
  check(Number.isSafeInteger(+end));return +end;
}
export function memberships({db,now,budget,changed,audit}){
  const sql=s=>db.prepare(s);
  function atomic(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  atomic(()=>{
    db.exec(`
      CREATE TABLE IF NOT EXISTS grants(owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE,expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS passes(id TEXT PRIMARY KEY,verifier TEXT NOT NULL UNIQUE,days INTEGER NOT NULL,validUntil INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS premium_config(id INTEGER PRIMARY KEY CHECK(id=1),salt BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS premium_ops(request TEXT PRIMARY KEY,at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS premium(
        id TEXT PRIMARY KEY, verifier TEXT UNIQUE, tier TEXT NOT NULL CHECK(tier IN ('monthly','yearly','lifetime','legacy')),
        source TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('unused','disabled','redeemed','revoked')),
        created INTEGER NOT NULL, creator TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',customer TEXT NOT NULL DEFAULT '',ref TEXT NOT NULL DEFAULT '',
        owner TEXT REFERENCES accounts(owner) ON DELETE SET NULL, redeemed INTEGER, starts INTEGER, ends INTEGER);
      CREATE INDEX IF NOT EXISTS premium_owner ON premium(owner,status,ends);
      CREATE INDEX IF NOT EXISTS premium_source ON premium(source,status,created);
      CREATE TABLE IF NOT EXISTS premium_events(
        seq INTEGER PRIMARY KEY, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, id TEXT REFERENCES premium(id),
        owner TEXT REFERENCES accounts(owner) ON DELETE SET NULL, starts INTEGER, ends INTEGER);
      CREATE INDEX IF NOT EXISTS events_owner ON premium_events(owner,seq);
      CREATE INDEX IF NOT EXISTS events_id ON premium_events(id,seq);
      CREATE TRIGGER IF NOT EXISTS premium_retire BEFORE DELETE ON accounts BEGIN
        UPDATE premium SET note='',customer='',ref='',status='revoked' WHERE owner=OLD.owner;
      END;
    `);
    if(!sql('SELECT 1 FROM premium_config').get()){
      sql('INSERT INTO premium_config VALUES(1,?)').run(randomBytes(32));
      const t=now();
      for(const a of sql("SELECT a.owner,g.expires FROM accounts a LEFT JOIN grants g USING(owner) WHERE plan='premium'").all()){
        const id=uid();
        sql("INSERT INTO premium(id,tier,source,status,created,creator,owner,redeemed,starts,ends) VALUES(?,?,'import','redeemed',?,'Migration',?,?,?,?)")
          .run(id,a.expires==null?'lifetime':'legacy',t,a.owner,t,t,a.expires);
        event('Imported',id,a.owner,'Migration',t,a.expires,t);
      }
    }
  });
  const salt=Buffer.from(sql('SELECT salt FROM premium_config').get().salt);
  let hashing=0;
  async function verifier(code){
    if(hashing>=3)fail(429,'Server busy. Try again shortly.');
    hashing++;
    try{return (await derive(code,salt,32,{N:16384,r:8,p:1})).toString('hex')}
    finally{hashing--}
  }
  function event(action,id,owner,actor,starts,ends,t){
    sql('INSERT INTO premium_events(at,actor,action,id,owner,starts,ends) VALUES(?,?,?,?,?,?,?)')
      .run(t,actor,action,id,owner,starts,ends);
  }
  const latest=sql("SELECT tier,ends FROM premium WHERE status='redeemed' AND owner=? AND (ends IS NULL OR ends>?) ORDER BY ends IS NULL DESC,ends DESC LIMIT 1");
  const exists=sql('SELECT 1 FROM accounts WHERE owner=?');
  function status(owner,t=now()){
    if(!exists.get(owner))fail(404,'Account unavailable.');
    const row=latest.get(owner,t);
    return {plan:row?'premium':'free',tier:row?.tier||'free',expires:row?.ends??null,serverNow:t,version:2};
  }
  // Keep 2.3 reports compatible. Authorization always uses the ledger above.
  function project(owner,t){
    const current=status(owner,t);
    sql('UPDATE accounts SET plan=? WHERE owner=?').run(current.plan,owner);
    if(current.expires)sql('INSERT OR REPLACE INTO grants VALUES(?,?)').run(owner,current.expires);
    else sql('DELETE FROM grants WHERE owner=?').run(owner);
    return current;
  }
  function clean(){
    const t=now();
    sql('DELETE FROM passes WHERE validUntil<=?').run(t);
    const elapsed=sql('SELECT owner FROM grants WHERE expires<=?').all(t);
    if(elapsed.length)atomic(()=>{
      for(const {owner} of elapsed){project(owner,t);audit(owner,'Membership ended')}
    });
  }
  function credit(owner,tier,source,t,id=uid(),days=0,detail=''){
    const current=status(owner,t);
    if(current.tier==='lifetime')fail(409,'This account already has Lifetime.');
    const start=tier==='lifetime'?t:Math.max(t,current.expires||0);
    const end=days?start+days*day:through(start,tier);
    if(source==='key'){
      const updated=sql("UPDATE premium SET status='redeemed',owner=?,redeemed=?,starts=?,ends=? WHERE id=? AND status='unused' AND owner IS NULL")
        .run(owner,t,start,end,id);
      if(!updated.changes)fail(409,'Already redeemed.');
    }else{
      sql("INSERT INTO premium(id,tier,source,status,created,creator,owner,redeemed,starts,ends,note) VALUES(?,?,?,'redeemed',?,'Owner',?,?,?,?,?)")
        .run(id,tier,source,t,owner,t,start,end,detail);
    }
    event(source==='manual'?'Granted':'Redeemed',id,owner,source==='manual'?'Owner':'Account',start,end,t);
    audit(owner,'Premium '+tier+' · '+source);
    return project(owner,t);
  }
  function revokeSingle(row,t,reflow=true){
    const {owner,id,starts,ends}=row;
    sql("UPDATE premium SET status='revoked' WHERE id=?").run(id);
    event('Revoked',id,owner,'Owner',starts,ends,t);
    // Remove only this purchase's unspent time. Never recompute or shorten
    // the duration previously earned by a different purchase.
    if(reflow&&ends>t){
      const delta=ends-Math.max(t,starts);
      const future=sql("SELECT id,starts,ends FROM premium WHERE status='redeemed' AND owner=? AND starts>=? AND ends IS NOT NULL").all(owner,ends);
      for(const r of future){
        sql('UPDATE premium SET starts=starts-?,ends=ends-? WHERE id=?').run(delta,delta,r.id);
        event('Moved earlier',r.id,owner,'System',r.starts-delta,r.ends-delta,t);
      }
    }
    audit(owner,'Premium grant revoked');
  }
  function clear(owner,t){
    status(owner,t);
    for(const row of sql("SELECT * FROM premium WHERE owner=? AND status='redeemed' AND (ends IS NULL OR ends>?)").all(owner,t))
      revokeSingle(row,t,false);
    return project(owner,t);
  }
  function grant(owner,plan,days=0){
    if(!['free','premium'].includes(plan)||![0,7,30,90,365].includes(days)||(plan==='free'&&days))
      fail(400,'Invalid membership.');
    const t=now(),result=atomic(()=>plan==='free'?clear(owner,t):credit(owner,days?'legacy':'lifetime','manual',t,uid(),days));
    changed();return result;
  }
  function create(days){
    if(![7,30,90,365].includes(days))fail(400,'Invalid duration.');
    clean();
    if(sql('SELECT count(*) AS n FROM passes').get().n>=100)fail(409,'Too many active codes.');
    const code=randomBytes(16).toString('hex').toUpperCase();
    const id=randomBytes(8).toString('hex'),validUntil=now()+30*day;
    sql('INSERT INTO passes VALUES(?,?,?,?)').run(id,digest(code),days,validUntil);
    return {id,code:'DRIFT-'+code.match(/.{8}/g).join('-'),days,validUntil};
  }
  function list(){
    clean();
    return {codes:sql('SELECT id,days,validUntil FROM passes ORDER BY validUntil DESC').all()};
  }
  function revoke(id){
    if(!sql('DELETE FROM passes WHERE id=?').run(id).changes)fail(404,'Code unavailable.');
    return {ok:true};
  }
  async function manage(cmd,reauth){
    check(cmd&&typeof cmd==='object'&&typeof cmd.request==='string'&&/^[0-9a-f]{32,64}$/.test(cmd.request));
    const {op,id,owner,tier,count,request}=cmd,keys=[];
    const used=sql('SELECT 1 FROM premium_ops WHERE request=?');
    const duplicate=()=>{if(used.get(request))fail(409,'Action already processed. Review history before trying again.')};
    duplicate();
    const details=note(cmd.note),customer=note(cmd.customer,80),ref=note(cmd.ref,80);
    if(op==='issue'||op==='grant')check(tiers.includes(tier));
    if(op==='issue'){
      check(Number.isInteger(count)&&count>0&&count<=50);
      for(let i=0;i<count;i++){
        const raw=Array.from({length:12},()=>alphabet[randomInt(alphabet.length)]).join('');
        keys.push({id:uid(),code:raw.match(/.{4}/g).join('-'),hash:await verifier(raw)});
      }
    }
    reauth();
    const result=atomic(()=>{
      duplicate();
      const t=now();
      sql('INSERT INTO premium_ops VALUES(?,?)').run(request,t);
      if(op==='issue'){
        const insert=sql("INSERT INTO premium(id,verifier,tier,source,status,created,creator,note,customer,ref) VALUES(?,?,?,'key','unused',?,'Owner',?,?,?)");
        for(const k of keys){
          insert.run(k.id,k.hash,tier,t,details,customer,ref);
          event('Generated',k.id,null,'Owner',null,null,t);
        }
        return {keys:keys.map(({id,code})=>({id,code,tier}))};
      }
      if(op==='grant'||op==='clear'){
        check(typeof owner==='string'&&/^[1-9][0-9]{14,20}$/.test(owner));
        return {member:op==='grant'?credit(owner,tier,'manual',t,uid(),0,details):clear(owner,t)};
      }
      check(['disable','revoke'].includes(op)&&typeof id==='string');
      const row=sql('SELECT * FROM premium WHERE id=?').get(id);
      if(!row)fail(404,'Unknown key or grant.');
      if(op==='disable'&&row.status==='unused'){
        sql("UPDATE premium SET status='disabled' WHERE id=?").run(id);
        event('Disabled',id,null,'Owner',null,null,t);
        return {ok:true};
      }
      if(op==='revoke'&&row.status==='redeemed'&&row.owner){
        revokeSingle(row,t);
        return {member:project(row.owner,t)};
      }
      fail(409,'The status changed. Refresh and check the history.');
    });
    changed();return result;
  }
  async function redeem(owner,value,reauth=()=>{}){
    budget('redeem-'+owner,6);budget('redeem-all',120);
    const raw=typeof value==='string'&&value.length<=80?value.toUpperCase().replace(/[\s-]/g,''):'';
    const old=raw.replace(/^DRIFT/,'');
    const legacy=/^[A-F0-9]{32}$/.test(old);
    const decline=reason=>({accepted:false,reason,member:status(owner)});
    if(!legacy&&!/^[A-Z0-9]{12}$/.test(raw))return decline('invalid');
    const hash=legacy?digest(old):await verifier(raw);
    reauth();
    const result=atomic(()=>{
      const t=now();
      const row=legacy?sql('SELECT id,days FROM passes WHERE verifier=? AND validUntil>?').get(hash,t):
        sql('SELECT id,status,tier FROM premium WHERE verifier=?').get(hash);
      if(!row)return decline('invalid');
      if(!legacy&&row.status!=='unused')return decline(row.status);
      if(status(owner,t).tier==='lifetime')return decline('lifetime');
      if(legacy)sql('DELETE FROM passes WHERE id=?').run(row.id);
      const member=credit(owner,legacy?'legacy':row.tier,legacy?'legacy':'key',t,row.id,row.days);
      return {accepted:true,member};
    });
    if(result.accepted)changed();
    return result;
  }
  function view(input={}){
    const t=now(),query=note(input.q,100).toLowerCase(),state=note(input.state,16),tier=note(input.tier,16);
    const page=input.page??0,history=input.history??0;
    check([page,history].every(n=>Number.isSafeInteger(n)&&n>=0&&n<1000000));
    const owner=note(input.owner,21),id=note(input.id,32);
    clean();
    const stats={active:0,lifetime:0,monthly:0,yearly:0,legacy:0,expired:0,upcoming:0,total:0,unused:0,disabled:0,redeemed:0,revoked:0};
    for(const r of sql("SELECT status,count(*) AS n FROM premium WHERE source='key' GROUP BY status").all()){
      stats.total+=r.n;stats[r.status]=r.n;
    }
    const users=sql(`SELECT a.owner AS id,p.tier,p.ends AS expires FROM accounts a LEFT JOIN premium p ON p.id=(
      SELECT id FROM premium WHERE owner=a.owner AND status='redeemed' ORDER BY ends IS NULL DESC,ends DESC LIMIT 1)`).all();
    for(const u of users){
      if(!u.tier)u.tier='free';
      else if(u.expires&&u.expires<=t){stats.expired++;u.tier='expired'}
      else{stats.active++;stats[u.tier]++;if(u.expires&&u.expires<=t+30*day)stats.upcoming++}
    }
    const where=[],args=[];
    if(query){
      where.push("instr(lower(p.id||' '||p.note||' '||p.ref||' '||p.customer||' '||ifnull(a.name,'')||' '||ifnull(p.owner,'')),?)>0");
      args.push(query);
    }
    for(const [field,v] of [['p.status',state],['p.tier',tier],['p.owner',owner],['p.id',id]])if(v){where.push(field+'=?');args.push(v)}
    const rows=sql(`SELECT p.id,p.source,p.tier,p.status,p.created,p.creator,p.note,p.ref,p.customer,p.owner,p.redeemed,p.starts,p.ends,a.name
        FROM premium p LEFT JOIN accounts a USING(owner) ${where.length?'WHERE '+where.join(' AND '):''}
        ORDER BY p.created DESC,p.rowid DESC LIMIT 41 OFFSET ?`).all(...args,page*40);
    const events=sql(`SELECT e.at,e.actor,e.action,e.id,e.owner,e.starts,e.ends,p.tier FROM premium_events e JOIN premium p USING(id)
      WHERE (?='' OR e.id=?) AND (?='' OR e.owner=? OR p.owner=?) ORDER BY e.seq DESC LIMIT 41 OFFSET ?`).all(id,id,owner,owner,owner,history*40);
    const trends=sql("SELECT strftime('%Y-%m',at/1000,'unixepoch') AS month,count(*) AS n FROM premium_events WHERE action IN ('Granted','Redeemed') GROUP BY month ORDER BY month DESC").all();
    return {stats,users,serverNow:t,rows:rows.slice(0,40),more:rows.length>40,events:events.slice(0,40),older:events.length>40,trends};
  }
  return {status,clean,grant,create,list,revoke,redeem,manage,view};
}
