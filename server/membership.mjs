import {createHash,randomBytes} from 'node:crypto';

// Only a membership label. No feature flags, billing or automatic renewal.
const day=86400000;
function fail(status,message){throw Object.assign(Error(message),{status})}
function digest(code){return createHash('sha256').update(code).digest('hex')}
export function memberships({db,now,budget,changed,audit}){
  db.exec('CREATE TABLE IF NOT EXISTS grants(owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE,expires INTEGER NOT NULL);'+
    'CREATE TABLE IF NOT EXISTS passes(id TEXT PRIMARY KEY,verifier TEXT NOT NULL UNIQUE,days INTEGER NOT NULL,validUntil INTEGER NOT NULL);');
  const sql=s=>db.prepare(s);
  const lookup=sql('SELECT a.plan,g.expires FROM accounts a LEFT JOIN grants g ON a.owner=g.owner WHERE a.owner=?');
  const setPlan=sql('UPDATE accounts SET plan=? WHERE owner=?');
  const drop=sql('DELETE FROM grants WHERE owner=?');
  function atomic(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result}
    catch(e){db.exec('ROLLBACK');throw e}
  }
  function clean(){
    const t=now();
    sql('DELETE FROM passes WHERE validUntil<=?').run(t);
    const elapsed=sql('SELECT owner FROM grants WHERE expires<=?').all(t);
    if(elapsed.length)atomic(()=>{
      for(const {owner} of elapsed){setPlan.run('free',owner);drop.run(owner);audit(owner,'Membership ended')}
    });
  }
  function status(owner){
    const row=lookup.get(owner);
    if(!row)fail(404,'Account unavailable.');
    if(row.plan==='free'||(row.expires!=null&&row.expires<=now()))return {plan:'free',expires:null};
    return {plan:'premium',expires:row.expires};
  }
  function grant(owner,plan,days=0){
    if(!['free','premium'].includes(plan)||![0,7,30,90,365].includes(days)||(plan==='free'&&days))
      fail(400,'Invalid membership.');
    atomic(()=>{
      if(!setPlan.run(plan,owner).changes)fail(404,'No such account.');
      drop.run(owner);
      if(days)sql('INSERT INTO grants VALUES(?,?)').run(owner,now()+days*day);
      audit(owner,plan==='free'?'Membership revoked':days?'Membership granted for '+days+' days':'Membership granted indefinitely');
    });
    changed();return status(owner);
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
  function redeem(owner,value){
    budget('redeem-'+owner,6);
    const code=typeof value==='string'?value.toUpperCase().replace(/[\s-]/g,'').replace(/^DRIFT/,''):'';
    if(!/^[A-F0-9]{32}$/.test(code))return {accepted:false};
    const accepted=atomic(()=>{
      const pass=sql('SELECT id,days FROM passes WHERE verifier=? AND validUntil>?').get(digest(code),now());
      if(!pass)return false;
      const current=status(owner);
      // A permanent grant must never be replaced by a shorter code.
      if(current.plan==='premium'&&!current.expires)return false;
      const expires=Math.max(now(),current.expires||0)+pass.days*day;
      sql('DELETE FROM passes WHERE id=?').run(pass.id);
      setPlan.run('premium',owner);
      sql('INSERT OR REPLACE INTO grants VALUES(?,?)').run(owner,expires);
      audit(owner,'Redeemed '+pass.days+' days');
      return true;
    });
    if(accepted)changed();
    return {accepted,member:status(owner)};
  }
  return {status,clean,grant,create,list,revoke,redeem};
}
