import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {open} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
import {totalmem,freemem} from 'node:os';
import {clean} from './workspace.mjs';

const day=86400000,uid=()=>randomBytes(16).toString('hex');
const digest=v=>createHash('sha256').update(v).digest('hex');
function fail(status=400){throw Object.assign(Error('Check the request or refresh Drift Home.'),{status})}
function check(ok,status){if(!ok)fail(status)}
function label(v,n){
  check(typeof v==='string'&&v.trim().length<=n&&!/[\u0000-\u001f]/.test(v));
  return v.trim();
}
const reports=['Copyright','Spam','Harmful content','Impersonation','Other'];
function image(s,limit){
  if(!s)return '';
  check(typeof s==='string'&&s.length<=limit&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(s));
  return s;
}
function visual(o={}){
  const out={};
  for(const k of ['brightness','blur','saturation','sensitivity','density','scale','x','y','size','dx','dy','tx','ty','font'])
    if(Number.isFinite(o[k])&&o[k]>=0&&o[k]<=200)out[k]=o[k];
  for(const k of ['particle','accent'])if(/^#[0-9a-f]{6}$/i.test(o[k]))out[k]=o[k];
  if(['owl','cat'].includes(o.character))out.character=o.character;
  if(['wave','bars','circle','classic'].includes(o.style))out.style=o.style;
  if(typeof o.placed==='boolean')out.placed=o.placed;
  return out;
}
function settings(o){
  check(o&&typeof o==='object');
  const out={};
  for(const k of ['spectrum','particles','cat','react','chime','reduced','shuffle','gapless','powerSave','notifyExports','reopen','sessionResume','tray'])
    if(typeof o[k]==='boolean')out[k]=o[k];
  for(const [k,max] of Object.entries({art:6,volume:100,crossfade:30}))
    if(Number.isInteger(o[k])&&o[k]>=0&&o[k]<=max)out[k]=o[k];
  for(const [k,list] of Object.entries({format:['mp3','wav','flac','mp4','m4a','webm'],repeatMode:['off','all','one'],previewMode:['auto','low','high'],hardwareMode:['auto','hardware','software']}))
    if(list.includes(o[k]))out[k]=o[k];
  if(Array.isArray(o.hearts))out.hearts=[...new Set(o.hearts.filter(x=>Number.isInteger(x)&&x>=0&&x<1024))];
  if(o.sceneLook)out.sceneLook={...visual(o.sceneLook),caption:label(o.sceneLook.caption||'',100),metadata:o.sceneLook.metadata===true};
  return out;
}
function base32(bytes){
  let n=0,v=0,out='';
  for(const b of bytes){v=(v<<8)|b;n+=8;while(n>=5){n-=5;out+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[v>>>n&31]}}
  return out;
}
export function otp(key,counter){
  const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(counter));
  const mac=createHmac('sha1',key).update(b).digest();
  return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}

export function features({db,work,now,changed,content,budget}){
  const q=s=>db.prepare(s),fk='TEXT REFERENCES accounts(owner) ON DELETE CASCADE';
  db.exec([
    'activity(owner '+fk+',date INTEGER,platform TEXT,version TEXT,seen INTEGER,PRIMARY KEY(owner,date,platform))',
    'account_space(owner '+fk+',date INTEGER,bytes INTEGER,PRIMARY KEY(owner,date))',
    'operator_log(seq INTEGER PRIMARY KEY,at INTEGER,action TEXT)',
    'community_blocks(id TEXT PRIMARY KEY,actor '+fk+',target '+fk+',label TEXT,at INTEGER,UNIQUE(actor,target))',
    'community_reports(id TEXT PRIMARY KEY,actor '+fk+',post TEXT REFERENCES posts(id) ON DELETE SET NULL,note TEXT REFERENCES feedback(id) ON DELETE SET NULL,subject TEXT,reason TEXT,detail TEXT,at INTEGER,status TEXT)',
    'recent_likes(owner TEXT,id TEXT,kind TEXT,at INTEGER,PRIMARY KEY(owner,id,kind),FOREIGN KEY(owner,id,kind) REFERENCES reactions(owner,id,kind) ON DELETE CASCADE)',
    'daily(date INTEGER PRIMARY KEY,bytes INTEGER)',
    'failures(date INTEGER,code INTEGER,n INTEGER,PRIMARY KEY(date,code))',
    'preferences(owner '+fk+' PRIMARY KEY,rev INTEGER DEFAULT 0,prefs TEXT,avatar TEXT,banner TEXT)',
    'blocked(owner '+fk+',id TEXT,PRIMARY KEY(owner,id))',
    'authenticator(owner '+fk+' PRIMARY KEY,secret BLOB,recovery TEXT,last INTEGER)',
    'posts(id TEXT PRIMARY KEY,owner '+fk+',kind TEXT,name TEXT,value TEXT,file TEXT,status TEXT,created INTEGER,FOREIGN KEY(owner,file) REFERENCES items(owner,file) ON DELETE CASCADE)',
    'reactions(owner '+fk+',id TEXT REFERENCES posts(id) ON DELETE CASCADE,kind TEXT,PRIMARY KEY(owner,id,kind))',
    'shelves(id TEXT PRIMARY KEY,owner '+fk+',kind TEXT,name TEXT)',
    'shelf_items(shelf TEXT REFERENCES shelves(id) ON DELETE CASCADE,post TEXT REFERENCES posts(id) ON DELETE CASCADE,pos INTEGER,PRIMARY KEY(shelf,post))',
    'challenges(id TEXT PRIMARY KEY,title TEXT,prompt TEXT,kind TEXT,until INTEGER)',
    'entries(challenge TEXT REFERENCES challenges(id) ON DELETE CASCADE,owner '+fk+',post TEXT REFERENCES posts(id) ON DELETE CASCADE,PRIMARY KEY(challenge,owner))',
    'inbox(seq INTEGER PRIMARY KEY AUTOINCREMENT,owner '+fk+',event TEXT,at INTEGER,seen INTEGER DEFAULT 0,post TEXT REFERENCES posts(id) ON DELETE CASCADE,note TEXT REFERENCES feedback(id) ON DELETE CASCADE)',
    'flags(id TEXT REFERENCES posts(id) ON DELETE CASCADE,reason TEXT,n INTEGER,PRIMARY KEY(id,reason))',
    'partners(owner '+fk+',id TEXT,invite TEXT UNIQUE,expires INTEGER,guest '+fk+',PRIMARY KEY(owner,id),UNIQUE(guest,id),FOREIGN KEY(owner,id) REFERENCES studios(owner,id) ON DELETE CASCADE)',
    'moderation(seq INTEGER PRIMARY KEY,owner '+fk+',id TEXT,name TEXT,kind TEXT,status TEXT,reason TEXT,at INTEGER)',
    'feedback(id TEXT PRIMARY KEY,host '+fk+',author '+fk+',project TEXT,mix TEXT REFERENCES posts(id) ON DELETE CASCADE,rev INTEGER,ms INTEGER,kind TEXT,message TEXT,at INTEGER,done INTEGER DEFAULT 0,reply TEXT,'+
      'CHECK((project IS NULL)!=(mix IS NULL)),FOREIGN KEY(host,project) REFERENCES partners(owner,id) ON DELETE CASCADE)'
  ].map(t=>'CREATE TABLE IF NOT EXISTS '+t+';').join(''));
  db.exec('CREATE INDEX IF NOT EXISTS feedback_target ON feedback(host,project,mix);'+
    'CREATE INDEX IF NOT EXISTS private_shelves ON shelves(owner);'+
    'CREATE INDEX IF NOT EXISTS saved_post ON shelf_items(post);'+
    'CREATE INDEX IF NOT EXISTS challenge_post ON entries(post);'+
    'CREATE INDEX IF NOT EXISTS private_inbox ON inbox(owner,seq);'+
    'CREATE INDEX IF NOT EXISTS notified_note ON inbox(note);'+
    'CREATE INDEX IF NOT EXISTS notified_post ON inbox(post);'+
    'CREATE INDEX IF NOT EXISTS creator_posts ON posts(owner,kind,status);'+
    'CREATE INDEX IF NOT EXISTS feedback_mix ON feedback(mix,done);'+
    'CREATE INDEX IF NOT EXISTS recently_liked ON recent_likes(id,at);'+
    'CREATE INDEX IF NOT EXISTS submitted_reports ON community_reports(actor,at);'+
    'CREATE INDEX IF NOT EXISTS sampled_space ON account_space(date);'+
    'CREATE INDEX IF NOT EXISTS reported_note ON community_reports(note);'+
    'CREATE INDEX IF NOT EXISTS reported_post ON community_reports(post);'+
    'CREATE INDEX IF NOT EXISTS moderation_creator ON moderation(owner,seq);'+
    'CREATE INDEX IF NOT EXISTS reaction_totals ON reactions(id,kind);');
  const config=()=>JSON.parse(q("SELECT value FROM config WHERE name='operations'").get()?.value||'{}');
  const today=()=>Math.floor(now()/day)*day;
  const active=()=>{if(config().maintenance)throw Object.assign(Error('Drift Home is under maintenance.'),{status:503})};
  const held=(owner,id)=>!!id&&!!q('SELECT 1 FROM blocked WHERE owner=? AND id=?').get(owner,id);
  function bind(s,req,res){
    const owner=s.owner,m=/^(Windows|Android)\/([a-f0-9]{32})$/.exec(req.headers['x-drift-device']||'');
    if(m){
      check(!s.device||s.device===m[2],401);
      s.device=m[2];
    }
    if(held(owner,s.device))return false;
    if(m){
      const v=req.headers['x-drift-version'];
      q('INSERT INTO activity VALUES(?,?,?,?,?) ON CONFLICT(owner,date,platform) DO UPDATE SET seen=excluded.seen,version=excluded.version WHERE excluded.seen-seen>=60000')
        .run(owner,today(),m[1],/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v)?v:'Earlier',now());
    }
    res.once('finish',()=>{
      if(res.statusCode>=400&&db.isOpen)q('INSERT INTO failures VALUES(?,?,1) ON CONFLICT(date,code) DO UPDATE SET n=n+1').run(today(),res.statusCode);
    });
    return true;
  }
  const accountStorage='SELECT owner,?,coalesce((SELECT sum(size) FROM items i WHERE i.owner=a.owner),0)+'+
    'coalesce((SELECT sum(size) FROM studios s WHERE s.owner=a.owner),0) FROM accounts a ';
  function login(owner){
    q("INSERT OR IGNORE INTO activity VALUES(?,?,'Login','',?)").run(owner,today(),now());
    q('INSERT OR IGNORE INTO account_space '+accountStorage+' WHERE a.owner=?').run(today(),owner);
  }
  function sample(){
    const date=today();
    q('INSERT INTO account_space '+accountStorage+'WHERE true '+
      'ON CONFLICT(owner,date) DO UPDATE SET bytes=excluded.bytes WHERE bytes!=excluded.bytes').run(date);
    q('INSERT OR REPLACE INTO daily SELECT ?,coalesce(sum(bytes),0) FROM account_space WHERE date=?').run(date,date);
    for(const table of ['activity','daily','failures','account_space'])q('DELETE FROM '+table+' WHERE date<?').run(date-89*day);
    for(const table of ['operator_log','community_reports'])q('DELETE FROM '+table+' WHERE at<?').run(now()-30*day);
    q('DELETE FROM recent_likes WHERE at<?').run(now()-7*day);
    q('DELETE FROM inbox WHERE at<?').run(now()-30*day);
    q('DELETE FROM challenges WHERE until<?').run(now()-30*day);
    q('DELETE FROM partners WHERE guest IS NULL AND expires<=?').run(now());
  }
  sample();
  let cpu=process.cpuUsage(),at=process.hrtime.bigint(),percent=0;
  const growth=owner=>q('SELECT date,bytes FROM account_space WHERE owner=? AND date>=? ORDER BY date').all(owner,today()-89*day);
  // Only constant action descriptions from the authenticated listener belong
  // here. Keep account data, operator input and credentials out of this log.
  function adminEvent(action){
    q('INSERT INTO operator_log(at,action) VALUES(?,?)').run(now(),action);
    q('DELETE FROM operator_log WHERE seq <= (SELECT max(seq)-1000 FROM operator_log)').run();
  }
  function operations(){
    const elapsed=Number(process.hrtime.bigint()-at)/1000;
    if(elapsed>500000){
      const diff=process.cpuUsage(cpu);percent=Math.round((diff.user+diff.system)/elapsed*100);
      at=process.hrtime.bigint();cpu=process.cpuUsage();
    }
    return {...config(),uptime:Math.floor(process.uptime()),cpu:percent,rss:process.memoryUsage().rss,ram:totalmem(),freeRam:freemem(),
      active:q('SELECT count(*) n FROM accounts WHERE seen>=?').get(now()-day).n,
      monthly:q('SELECT count(DISTINCT owner) n FROM activity WHERE date>=?').get(today()-29*day).n,
      daily:q('SELECT date,count(DISTINCT owner) n FROM activity GROUP BY date ORDER BY date').all(),
      weekly:q("SELECT unixepoch(date/1000,'unixepoch','-6 days','weekday 1')*1000 AS period,count(DISTINCT owner) n FROM activity GROUP BY period ORDER BY period").all().map(({period,n})=>({date:period,n})),
      months:q("SELECT unixepoch(date/1000,'unixepoch','start of month')*1000 AS period,count(DISTINCT owner) n FROM activity GROUP BY period ORDER BY period").all().map(({period,n})=>({date:period,n})),
      admin:q('SELECT at,action FROM operator_log WHERE at>=? ORDER BY seq DESC LIMIT 100').all(now()-30*day),
      reports:q("SELECT r.id,r.subject,r.reason,r.detail,r.at,r.post,p.name,CASE WHEN r.subject='reply' THEN f.reply ELSE f.message END AS excerpt "+
        "FROM community_reports r LEFT JOIN posts p ON r.post=p.id LEFT JOIN feedback f ON r.note=f.id "+
        "WHERE r.status='pending' AND (p.id IS NOT NULL OR f.id IS NOT NULL) AND r.at>=? ORDER BY r.at LIMIT 100").all(now()-30*day),
      signups:q('SELECT cast(joined/86400000 AS integer)*86400000 date,count(*) n FROM accounts WHERE joined>=? GROUP BY date ORDER BY date').all(today()-89*day),
      platforms:q('SELECT platform,version,count(DISTINCT owner) n FROM activity WHERE platform!=\'Login\' AND date>=? GROUP BY platform,version ORDER BY n DESC LIMIT 40').all(today()-29*day),
      growth:q('SELECT * FROM daily ORDER BY date').all(),
      failures:q('SELECT * FROM failures ORDER BY date DESC LIMIT 40').all(),
      moderation:history(),challenges:challenges(),
      posts:q("SELECT id,kind,name,value,status,created,(SELECT group_concat(reason||' × '||n) FROM flags WHERE id=p.id) reports,"+
        "(SELECT group_concat(c.title,', ') FROM entries e JOIN challenges c ON e.challenge=c.id WHERE e.post=p.id AND c.until>?) entered "+
        "FROM posts p ORDER BY reports IS NULL,status='pending' DESC,status='held' DESC,created DESC LIMIT 100").all(now())};
  }
  function history(owner){
    return q('SELECT id,name,kind,status,reason,at FROM moderation'+(owner?' WHERE owner=?':'')+' ORDER BY seq DESC LIMIT 100').all(...(owner?[owner]:[]));
  }
  function record(p,status,reason=''){
    q('INSERT INTO moderation(owner,id,name,kind,status,reason,at) VALUES(?,?,?,?,?,?,?)').run(p.owner,p.id,p.name,p.kind,status,reason,now());
    q('DELETE FROM moderation WHERE owner=? AND seq IN (SELECT seq FROM moderation WHERE owner=? ORDER BY seq DESC LIMIT -1 OFFSET 100)').run(p.owner,p.owner);
  }
  function remove(p,status='withdrawn',reason=''){
    if(p.kind==='profile'){
      for(const row of q('SELECT * FROM posts WHERE owner=? AND id!=?').all(p.owner,p.id))record(row,status,'Profile '+status);
      q('DELETE FROM posts WHERE owner=?').run(p.owner);
    }else q('DELETE FROM posts WHERE id=?').run(p.id);
    record(p,status,reason);
  }
  function manage(cmd){
    if(cmd?.op==='settings'){
      q("INSERT OR REPLACE INTO config VALUES('operations',?)").run(JSON.stringify({maintenance:cmd.maintenance===true,message:label(cmd.message,300)}));
    }else if(cmd?.op==='challenge'){
      const title=label(cmd.title,60),prompt=label(cmd.prompt,240);
      check(title&&prompt&&['template','preset'].includes(cmd.kind)&&[7,14,30].includes(cmd.days));
      check(challenges().length<5,409);
      q('INSERT INTO challenges VALUES(?,?,?,?,?)').run(uid(),title,prompt,cmd.kind,now()+day*cmd.days);
    }else if(cmd?.op==='endChallenge'){
      check(typeof cmd.id==='string'&&q('UPDATE challenges SET until=? WHERE id=? AND until>?').run(now(),cmd.id,now()).changes,404);
    }else if(['deleteNote','dismissNote'].includes(cmd?.op)){
      check(typeof cmd.id==='string');
      const r=q("SELECT note,subject FROM community_reports WHERE id=? AND note IS NOT NULL AND status='pending'").get(cmd.id);check(r,404);
      q("UPDATE community_reports SET status='reviewed' WHERE note=? AND subject=?").run(r.note,r.subject);
      if(cmd.op==='deleteNote'){
        if(r.subject==='reply'){
          q('UPDATE feedback SET reply=NULL WHERE id=?').run(r.note);
          q("DELETE FROM inbox WHERE note=? AND event='reply'").run(r.note);
        }
        else q('DELETE FROM feedback WHERE id=?').run(r.note);
      }
    }else{
      check(typeof cmd?.id==='string');
      const p=q('SELECT * FROM posts WHERE id=?').get(cmd?.id||'');check(p,404);
      const reason=label(cmd.reason||'',160);
      check(['approve','remove','hold'].includes(cmd.op));
      if(cmd.op!=='hold')q("UPDATE community_reports SET status='reviewed' WHERE post=?").run(p.id);
      if(cmd.op==='remove')remove(p,'removed',reason);
      else if(cmd.op==='hold'){
        check(p.status==='live',409);
        q("UPDATE posts SET status='held' WHERE id=?").run(p.id);
        record(p,'held',reason);
      }
      else{
        record(p,p.status==='live'?'reviewed':'approved',reason);
        q("UPDATE posts SET status='live' WHERE id=?").run(p.id);
        q('DELETE FROM flags WHERE id=?').run(p.id);
        if(p.status==='pending'&&['preset','template'].includes(p.kind)){
          q("INSERT INTO inbox(owner,event,at,post) SELECT r.owner,'new',?,? FROM reactions r JOIN posts a ON r.id=a.id "+
            "WHERE r.kind='follow' AND a.owner=? AND r.owner!=?").run(now(),p.id,p.owner,p.owner);
        }
      }
      notify(p.owner,cmd.op==='hold'?'held':cmd.op==='remove'?'removed':'approved');
    }
    changed();return {ok:true};
  }
  const publicRows=" FROM posts p JOIN posts a ON p.owner=a.owner AND a.kind='profile' AND a.status='live' LEFT JOIN controls c ON c.owner=p.owner WHERE p.status='live' AND coalesce(c.suspended,0)=0";
  const apart=(a,b)=>!!q('SELECT 1 FROM community_blocks WHERE (actor=? AND target=?) OR (target=? AND actor=?)').get(a,b,a,b);
  // Bind the viewer on both sides. Anonymous pages remain public, while the
  // signed-in feed and direct lookups enforce the same visibility rules.
  const excluded='NOT EXISTS(SELECT 1 FROM community_blocks WHERE (actor=? AND target=p.owner) OR (target=? AND actor=p.owner))';
  function postsFor(owner='',id='',creator='',sort='',source=''){
    const trend=sort==='trending',creators=sort==='creators';
    const personalized=sort==='forYou'&&!!owner,list=sort==='shelf',contest=sort==='challenge';
    // Scores use this viewer's explicit reactions only. Do not infer preferences
    // from listening habits, unlisted links, or the contents of private files.
    const interests=personalized?"WITH interests AS MATERIALIZED (SELECT x.owner,x.kind,r.kind reaction FROM reactions r JOIN posts x ON x.id=r.id "+
      "JOIN posts alias ON alias.owner=x.owner AND alias.kind='profile' AND alias.status='live' LEFT JOIN controls ctl ON ctl.owner=x.owner "+
      "WHERE r.owner=? AND x.status='live' AND x.kind!='mix' AND coalesce(ctl.suspended,0)=0) ":'';
    const columns=personalized?",EXISTS(SELECT 1 FROM interests WHERE owner=p.owner AND reaction='follow') AS followed,"+
      "EXISTS(SELECT 1 FROM interests WHERE owner=p.owner AND reaction!='follow') AS familiar,"+
      "EXISTS(SELECT 1 FROM interests WHERE kind=p.kind AND reaction!='follow') AS preferred":
      list?",(SELECT pos FROM shelf_items WHERE shelf=? AND post=p.id) AS position":'';
    const scope=id?' AND p.id=?':list?' AND position IS NOT NULL':
      " AND p.kind!='mix'"+(creator?' AND a.id=?':'')+(contest?' AND EXISTS(SELECT 1 FROM entries WHERE challenge=? AND post=p.id)':'');
    const rows=q(interests+"SELECT p.id,p.kind,p.name,p.value,a.name author,a.id creator,(SELECT count(*) FROM reactions WHERE id=p.id AND kind='like') likes,"+
      "(SELECT count(*) FROM reactions WHERE id=a.id AND kind='follow') followers"+columns+","+
      "(SELECT count(*) FROM recent_likes WHERE id=p.id AND at>=?) recentLikes"+publicRows+
      scope+(owner?' AND '+excluded:'')+
      (personalized?" AND p.owner!=? ORDER BY followed DESC,familiar DESC,preferred DESC,recentLikes DESC,":
       list?' ORDER BY position,':trend?" AND recentLikes>0 ORDER BY recentLikes DESC,":creators?" AND p.kind='profile' ORDER BY followers DESC,":" ORDER BY ")+
      ' p.created DESC,p.id LIMIT 200').all(...(personalized?[owner]:list?[source]:[]),now()-7*day,
        ...(id||creator||contest?[id||creator||source]:[]),...(owner?[owner,owner]:[]),...(personalized?[owner]:[]));
    return rows.map(({value,...p})=>({...p,...JSON.parse(value)}));
  }
  function shelves(owner){
    return q('SELECT id,name,kind FROM shelves WHERE owner=? ORDER BY name COLLATE NOCASE,id').all(owner);
  }
  function shelf(owner,c){
    const {id,post}=c;
    if(c.action==='createShelf'){
      const name=label(c.name,42),key=uid();check(name&&['playlist','collection'].includes(c.kind));
      check(shelves(owner).length<30,429);
      q('INSERT INTO shelves VALUES(?,?,?,?)').run(key,owner,c.kind,name);return {id:key};
    }
    check(id);
    const list=q('SELECT id,kind,name FROM shelves WHERE owner=? AND id=?').get(owner,id);check(list,404);
    if(c.action==='shelf')return {...list,posts:postsFor(owner,'','','shelf',id)};
    if(c.action==='dropShelf')q('DELETE FROM shelves WHERE id=?').run(id);
    else if(c.action==='renameShelf'){
      const name=label(c.name,42);check(name);
      q('UPDATE shelves SET name=? WHERE id=?').run(name,id);
    }else{
      check(typeof post==='string'&&/^[a-f0-9]{32}$/.test(post));
      if(c.action==='addPost'){
        const p=postsFor(owner,post)[0];check(p,404);
        check((p.kind==='mix')===(list.kind==='playlist'));
        const {n,pos}=q('SELECT count(*) n,coalesce(max(pos),0)+1 pos FROM shelf_items WHERE shelf=?').get(id);
        check(n<100,429);
        q('INSERT OR IGNORE INTO shelf_items VALUES(?,?,?)').run(id,post,pos);
      }else if(c.action==='dropPost')q('DELETE FROM shelf_items WHERE shelf=? AND post=?').run(id,post);
      else{
        check([-1,1].includes(c.step));
        const visible=postsFor(owner,'','','shelf',id);
        const i=visible.findIndex(p=>p.id===post),next=visible[i+c.step];check(i>=0&&next,409);
        q('UPDATE shelf_items SET pos=CASE post WHEN ? THEN ? ELSE ? END WHERE shelf=? AND post IN (?,?)')
          .run(post,next.position,visible[i].position,id,post,next.id);
      }
    }
    return {ok:true};
  }
  async function playPart(owner,c){
    const {id,post,offset}=c;
    check(id&&typeof post==='string'&&Number.isSafeInteger(offset)&&offset>=0);
    // Recheck ownership, approval, blocking and playlist membership on every
    // part. The native workspace transport keeps unlisted URLs out of WebViews.
    const p=q('SELECT p.owner,p.file '+publicRows+" AND p.kind='mix' AND p.id=? AND "+excluded+
      ' AND EXISTS(SELECT 1 FROM shelf_items t JOIN shelves s ON t.shelf=s.id WHERE s.owner=? AND s.id=? AND t.post=p.id)')
      .get(post,owner,owner,owner,id);check(p,404);
    const {size,format}=q('SELECT size,format FROM items WHERE owner=? AND file=?').get(p.owner,p.file);
    check(offset<size);
    const data=Buffer.alloc(Math.min(192*1024,size-offset));
    const file=await open(join(content,p.owner,p.file),'r');
    try{
      const {bytesRead}=await file.read(data,0,data.length,offset);check(bytesRead===data.length,503);
      return {size,format,data:data.toString('base64')};
    }finally{await file.close()}
  }
  function challenges(){
    return q('SELECT * FROM challenges WHERE until>? ORDER BY until').all(now());
  }
  function contest(owner,c){
    const event=challenges().find(x=>x.id===c.id);check(event,404);
    if(c.action==='entries')return {posts:postsFor(owner,'','','challenge',c.id),
      entered:q('SELECT post FROM entries WHERE challenge=? AND owner=?').get(c.id,owner)?.post};
    if(c.action==='withdraw')q('DELETE FROM entries WHERE challenge=? AND owner=?').run(c.id,owner);
    else{
      check(typeof c.post==='string'&&q("SELECT 1 FROM posts WHERE owner=? AND id=? AND kind=?").get(owner,c.post,event.kind));
      check(postsFor(owner,c.post).length,404);
      q('INSERT OR REPLACE INTO entries VALUES(?,?,?)').run(c.id,owner,c.post);
    }
    return {ok:true};
  }
  function notify(owner,event,post=null,note=null){
    q('INSERT INTO inbox(owner,event,at,post,note) VALUES(?,?,?,?,?)').run(owner,event,now(),post,note);
  }
  function notifications(owner){
    return q("SELECT i.seq,i.event,i.at,i.seen,p.id,p.kind,p.name,a.id creator FROM inbox i LEFT JOIN posts p ON i.post=p.id "+
      "LEFT JOIN posts a ON a.owner=p.owner AND a.kind='profile' LEFT JOIN controls c ON c.owner=p.owner "+
      "WHERE i.owner=? AND i.at>=? AND (i.post IS NULL OR (p.status='live' AND a.status='live' AND coalesce(c.suspended,0)=0 AND "+excluded+
      ")) ORDER BY i.seq DESC LIMIT 60").all(owner,now()-30*day,owner,owner);
  }
  function safety(owner){
    return {
      blocks:q('SELECT id,label,at FROM community_blocks WHERE actor=? ORDER BY at DESC').all(owner),
      reports:q("SELECT subject,reason,detail,at,CASE WHEN status='pending' AND post IS NULL AND note IS NULL THEN 'unavailable' ELSE status END status "+
        "FROM community_reports WHERE actor=? AND at>=? ORDER BY at DESC LIMIT 100").all(owner,now()-30*day)
    };
  }
  function feed(owner='',id='',sort=''){
    const posts=postsFor(owner,id,'',sort);
    if(!owner)return {posts};
    return {posts,...safety(owner),shelves:shelves(owner),challenges:challenges(),inbox:notifications(owner),
      mine:q('SELECT name,id,status,kind,created,(SELECT count(*) FROM feedback WHERE mix=p.id AND done=0) pendingNotes FROM posts p WHERE owner=? ORDER BY created DESC').all(owner),
      history:history(owner),reactions:q('SELECT id,kind FROM reactions WHERE owner=?').all(owner)};
  }
  function creatorPage(id,owner=''){
    check(id);
    const profile=postsFor(owner,id)[0];check(profile?.kind==='profile',404);
    return {profile,posts:postsFor(owner,'',id).filter(p=>p.kind!=='profile')};
  }
  function block(actor,target,name){
    check(actor!==target);
    check(q('SELECT count(*) n FROM community_blocks WHERE actor=?').get(actor).n<500,429);
    db.exec('BEGIN IMMEDIATE');
    try{
      q('INSERT OR IGNORE INTO community_blocks VALUES(?,?,?,?,?)').run(uid(),actor,target,name,now());
      q('DELETE FROM partners WHERE (guest=? AND owner=?) OR (guest=? AND owner=?)').run(actor,target,target,actor);
      for(const [from,to] of [[actor,target],[target,actor]]){
        q('DELETE FROM shelf_items WHERE shelf IN(SELECT id FROM shelves WHERE owner=?) AND post IN(SELECT id FROM posts WHERE owner=?)').run(from,to);
        q('DELETE FROM inbox WHERE owner=? AND post IN(SELECT id FROM posts WHERE owner=?)').run(from,to);
        q('DELETE FROM reactions WHERE owner=? AND id IN(SELECT id FROM posts WHERE owner=?)').run(from,to);
        q('DELETE FROM feedback WHERE mix IS NOT NULL AND host=? AND author=?').run(from,to);
      }
      db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    changed();return {ok:true};
  }
  function submitReport(actor,c,post,note,subject){
    check(reports.includes(c.reason));
    const detail=label(c.detail||'',240);
    if(q("SELECT 1 FROM community_reports WHERE actor=? AND post IS ? AND note IS ? AND subject=? AND status='pending'")
      .get(actor,post,note,subject))return {ok:true};
    budget('reports-'+actor,10);
    check(q('SELECT count(*) n FROM community_reports WHERE actor=?').get(actor).n<100,429);
    q("INSERT INTO community_reports VALUES(?,?,?,?,?,?,?,?,'pending')").run(uid(),actor,post,note,subject,c.reason,detail,now());
    if(post)return report(post,c.reason);
    changed();return {ok:true};
  }
  function publish(owner,c){
    check(c.rights===true&&['profile','template','mix','preset'].includes(c.kind));
    const name=label(c.name,42);check(name);
    const profile=q("SELECT id FROM posts WHERE owner=? AND kind='profile'").get(owner);
    const id=uid();
    let value={},file=null;
    if(c.kind==='profile'){
      check(!profile,409);value.bio=label(c.bio||'',160);value.genre=label(c.genre||'',48);
    }else{
      check(profile);
      check(q('SELECT count(*) n FROM posts WHERE owner=?').get(owner).n<51,429);
      if(c.kind==='mix'){
        check(typeof c.file==='string'&&q('SELECT 1 FROM items WHERE owner=? AND file=?').get(owner,c.file));
        file=c.file;
      }else if(c.kind==='preset'){
        check(c.p&&typeof c.p==='object');
        value.p=clean('preset',{name,p:c.p}).p;
      }else{
        check(c.look&&typeof c.look==='object'&&Number.isInteger(c.art)&&c.art>=0&&c.art<7);
        value={look:visual(c.look),art:c.art,particles:!!c.particles,cat:!!c.cat,spectrum:!!c.spectrum,react:!!c.react};
      }
    }
    q("INSERT INTO posts VALUES(?,?,?,?,?,?,'pending',?)").run(id,owner,c.kind,name,JSON.stringify(value),file,now());
    record({id,owner,name,kind:c.kind},'submitted');
    changed();return {id};
  }
  function report(id,reason){
    check(reports.includes(reason));
    q('INSERT INTO flags VALUES(?,?,1) ON CONFLICT(id,reason) DO UPDATE SET n=n+1').run(id,reason);
    changed();return {ok:true};
  }
  async function media(req,res,id,privateReview=false){
    const p=q('SELECT owner,file FROM posts WHERE id=?').get(id);check(p?.file,404);
    if(!privateReview)check(feed('',id).posts.length,404);
    const {size,format}=q('SELECT size,format FROM items WHERE owner=? AND file=?').get(p.owner,p.file);
    let start=0,end=size-1;
    if(req.headers.range){
      const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);check(m,416);
      start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));
      check(start<=end,416);res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
    }
    res.writeHead(req.headers.range?206:200,{'Content-Type':format==='mp4'?'video/mp4':'audio/mpeg','Accept-Ranges':'bytes','Content-Length':end-start+1});
    await pipeline(createReadStream(join(content,p.owner,p.file),{start,end}),res);
  }
  async function visitor(req,res,json){
    const m=/^\/share\/([0-9a-f]{32})(\/media|\/preset)?$/.exec(req.url);
    check(req.method==='GET'||m&&!m[2]&&req.method==='POST',404);
    budget('visitors',600);
    if(req.url==='/v1/notice'){
      const {message,maintenance}=config();
      return json(res,{announcement:message||'',maintenance:!!maintenance});
    }
    active();
    if(req.url==='/v1/community'){
      res.setHeader('Access-Control-Allow-Origin','*');
      return json(res,feed());
    }
    check(m,404);
    if(m[2]==='/media')return media(req,res,m[1]);
    const p=feed('',m[1]).posts[0];check(p,404);
    if(m[2]==='/preset'){
      check(p.kind==='preset',404);
      res.setHeader('Content-Disposition','attachment; filename="Drift-preset.json"');
      return json(res,{type:'DriftPreset',version:1,name:p.name,p:p.p});
    }
    const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const submitted=req.method==='POST';
    if(submitted){
      budget('reports',60);
      check(!req.headers['transfer-encoding']&&Number(req.headers['content-length'])<=120);
      let data='';for await(const chunk of req)data+=chunk;
      report(p.id,new URLSearchParams(data).get('reason'));
    }
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    const next=p.kind==='profile'?'<p>'+esc(p.genre||'')+' · '+p.followers+' followers</p><h2>Presets &amp; visuals</h2>'+
      creatorPage(p.id).posts.map(x=>'<p><a href="/share/'+x.id+'">'+esc(x.name)+'</a> · '+x.kind+' · ♥ '+x.likes+'</p>').join(''):'';
    res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><title>Drift · '+esc(p.name)+'</title>'+
      '<style>body{background:#131019;color:#faf7ff;font:17px system-ui;max-width:660px;margin:9vh auto;padding:24px;overflow-wrap:anywhere}video{width:100%;max-height:55vh}a{color:#ccbaff}button,select{padding:11px;border-radius:15px;background:#d7c5ff;border:none}form{margin-top:44px}</style>'+
      'DRIFT · '+p.kind+'<h1>'+esc(p.name)+'</h1><a href="/share/'+p.creator+'">'+esc(p.author)+'</a><p>'+esc(p.bio||'')+'</p>'+next+
      (p.kind==='mix'?'<video controls preload="metadata" src="/share/'+p.id+'/media"></video><p>To leave private feedback, copy this link into Account → Community → Mix feedback in Drift.</p>':p.kind==='preset'?'<a href="/share/'+p.id+'/preset">Download for Drift</a>':p.kind==='template'?'<p>Search for this visual in Drift Community.</p>':'')+
      (submitted?'<p>Report sent for review.</p>':'<form method="post"><select name="reason" aria-label="Report reason">'+reports.map(x=>'<option>'+x+'</option>').join('')+'</select> <button>Report</button></form>'));
  }

  const factor=owner=>q('SELECT * FROM authenticator WHERE owner=?').get(owner);
  function challenge(session,cmd){
    const row=factor(session.owner);
    if(!row||session.verified>now()&&session.factorId===digest(row.secret))return false;
    if(cmd.op==='hub'&&cmd.action==='settings')return cmd.prefs===null;
    if(cmd.op==='hub')return ['export','revoke','disable','invite','join','publish','unpublish','close','pictures','note','reply','eraseNote','resolve','block','blockNote','unblock','enter','withdraw','dropShelf','dropPost'].includes(cmd.action);
    return ['erase','deleteMix','remove'].includes(cmd.op);
  }
  function verify(s,code,setup){
    budget('otp-'+s.owner,6);
    const row=setup?s.setup:factor(s.owner);
    check(row&&(!setup||row.until>now()));
    const attempt=String(code||'').trim(),counter=Math.floor(now()/30000);
    if(!setup&&row.recovery&&timingSafeEqual(Buffer.from(digest(attempt)),Buffer.from(row.recovery))){
      q('DELETE FROM authenticator WHERE owner=?').run(s.owner);
      return {recovered:true};
    }
    for(const step of [counter,counter-1,counter+1]){
      if(step<=row.last||!/^\d{6}$/.test(attempt)||!timingSafeEqual(Buffer.from(otp(row.secret,step)),Buffer.from(attempt)))continue;
      if(setup){
        check(!factor(s.owner),409);
        const recovery=uid();
        q('INSERT INTO authenticator VALUES(?,?,?,?)').run(s.owner,row.secret,digest(recovery),step);
        delete s.setup;return {recovery};
      }
      q('UPDATE authenticator SET last=? WHERE owner=?').run(step,s.owner);
      s.verified=now()+120000;s.factorId=digest(row.secret);return {ok:true};
    }
    return {invalid:true};
  }
  const shared=(guest,id)=>q('SELECT owner FROM partners WHERE guest=? AND id=?').get(guest,id);
  function project(owner,c){
    if(c.op==='list'){
      const list=work.project(owner,c);
      const rows=q('SELECT s.id,s.rev,s.size,s.token FROM partners p JOIN studios s ON p.owner=s.owner AND p.id=s.id LEFT JOIN controls a ON p.owner=a.owner WHERE p.guest=? AND coalesce(a.suspended,0)=0').all(owner);
      list.shared=q('SELECT id FROM partners WHERE owner=? AND guest IS NOT NULL').all(owner).map(x=>x.id);
      list.items.push(...rows.map(r=>({...r,guest:true})));return list;
    }
    check(typeof c.id==='string');
    const partner=shared(owner,c.id);
    if(!partner)return work.project(owner,c);
    check(['get','begin','part','commit'].includes(c.op),403);
    work.allowed(partner.owner);
    return work.project(partner.owner,c);
  }
  // A collaboration ends with the invitation. The composite foreign key removes
  // its notes even if the owner immediately invites someone else. Mix links
  // never publish a listener's feedback or reveal it to another listener.
  function feedback(actor,c){
    const {id,target}=c;check(id&&['project','mix'].includes(target));
    const project=target==='project';
    const item=project?q('SELECT p.owner,s.rev FROM partners p JOIN studios s ON p.owner=s.owner AND p.id=s.id WHERE p.id=? AND p.guest IS NOT NULL AND (p.owner=? OR p.guest=?)').get(id,actor,actor):
      q('SELECT p.owner,p.name,i.seconds FROM posts p JOIN items i ON p.owner=i.owner AND p.file=i.file WHERE p.kind=\'mix\' AND p.id=?').get(id);
    check(item&&!apart(actor,item.owner)&&(project||postsFor(actor,id).length),404);work.allowed(item.owner);
    const host=actor===item.owner,maxMs=project?1201000:Math.round(item.seconds*1000);
    const keys=[item.owner,project?id:null,project?null:id];
    const where='host=? AND project IS ? AND mix IS ?',visible=where+(!project&&!host?' AND author=?':'');
    const args=!project&&!host?[...keys,actor]:keys;
    if(c.action==='feedback'){
      const notes=q('SELECT id,author,rev,ms,kind,message,at,done,reply FROM feedback WHERE '+visible+' ORDER BY ms,at').all(...args)
        .map(({author,done,...row})=>({...row,mine:author===actor,owner:author===item.owner,done:!!done}));
      return {name:item.name,host,rev:item.rev,maxMs,notes};
    }
    budget('feedback-'+actor,30);
    if(c.action==='note'){
      const message=label(c.text,400);
      check(message&&['comment','suggestion'].includes(c.kind)&&Number.isSafeInteger(c.ms)&&c.ms>=0&&c.ms<=maxMs);
      if(project)check(c.rev===item.rev,409);
      check(q('SELECT count(*) n FROM feedback WHERE '+where).get(...keys).n<200,429);
      if(!project&&!host)check(q('SELECT count(*) n FROM feedback WHERE '+visible).get(...args).n<25,429);
      const noteId=uid();
      q('INSERT INTO feedback(id,host,project,mix,author,rev,ms,kind,message,at) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(noteId,...keys,actor,item.rev??null,c.ms,c.kind,message,now());
      if(!host)notify(item.owner,project?'project':'feedback',project?null:id,noteId);
      else if(project)notify(q('SELECT guest FROM partners WHERE owner=? AND id=?').get(actor,id).guest,'project',null,noteId);
    }else{
      check(typeof c.note==='string');
      const note=q('SELECT id,author,reply FROM feedback WHERE '+visible+' AND id=?').get(...args,c.note);
      check(note,404);
      if(c.action==='reportNote'||c.action==='blockNote'){
        const reply=actor===note.author;
        if(reply)check(!project&&!host&&note.reply,403);
        if(c.action==='blockNote')return block(actor,reply?item.owner:note.author,reply?'Mix creator':project?'Project collaborator':'Mix listener');
        if(reply)check(c.observed===note.reply,409);
        return submitReport(actor,c,null,note.id,reply?'reply':'comment');
      }
      if(c.action==='eraseNote'){
        check(host||note.author===actor,403);
        q('DELETE FROM feedback WHERE id=?').run(note.id);
      }else if(c.action==='reply'){
        check(!project&&host&&actor!==note.author,403);
        // Review permission applies to the text that the listener selected.
        // Editing or clearing a reply must not expose a later version.
        const text=label(c.text,400);
        if(text!==note.reply)q("UPDATE community_reports SET note=NULL WHERE subject='reply' AND status='pending' AND note=?").run(note.id);
        q('UPDATE feedback SET reply=? WHERE id=?').run(text,note.id);
        if(text!==note.reply){
          q("DELETE FROM inbox WHERE note=? AND event='reply'").run(note.id);
          if(text)notify(note.author,'reply',id,note.id);
        }
      }else{
        check((host||project)&&c.action==='resolve'&&typeof c.done==='boolean',403);
        q('UPDATE feedback SET done=? WHERE id=?').run(+c.done,note.id);
      }
    }
    return {ok:true};
  }
  function action(s,c){
    const owner=s.owner,id=c.id;
    if(id!==undefined)check(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id));
    if(c.action==='playPart'){budget('playback-'+owner,900);return playPart(owner,c)}
    budget('features-'+owner,120);
    const prefs=()=>q('SELECT rev,prefs,avatar,banner FROM preferences WHERE owner=?').get(owner)||{rev:0};
    const storage=()=>q('SELECT coalesce(sum(size),0) n FROM items WHERE owner=?').get(owner).n+work.studioUsage(owner);
    switch(c.action){
      case 'setup':{
        check(!factor(owner));s.setup={secret:randomBytes(20),last:-1,until:now()+600000};return {key:base32(s.setup.secret)};
      }
      case 'enable':case 'unlock':return verify(s,c.code,c.action==='enable');
      case 'disable':q('DELETE FROM authenticator WHERE owner=?').run(owner);return {ok:true};
      case 'account':case 'export':{
        const p=prefs();
        const data={...p,prefs:JSON.parse(p.prefs||'null'),used:storage(),projectBytes:work.studioUsage(owner),quota:work.limit(owner),factor:!!factor(owner),
          devices:q('SELECT id,platform,seen FROM devices WHERE owner=? ORDER BY seen DESC').all(owner)};
        if(c.action==='export')Object.assign(data,{
          account:q('SELECT owner,name,joined,seen,plan FROM accounts WHERE owner=?').get(owner),
          items:q('SELECT * FROM items WHERE owner=?').all(owner),projects:project(owner,{op:'list'}).items,
          documents:q('SELECT kind,id,rev,value FROM documents WHERE owner=?').all(owner).map(x=>({...x,value:JSON.parse(x.value)})),
          posts:q('SELECT id,name,kind,value,status,created FROM posts WHERE owner=?').all(owner),
          shelves:shelves(owner).map(list=>({...list,posts:q('SELECT post FROM shelf_items WHERE shelf=? ORDER BY pos').all(list.id).map(x=>x.post)})),
          entries:q('SELECT challenge,post FROM entries WHERE owner=?').all(owner),inbox:notifications(owner),
          ...safety(owner),history:history(owner),feedback:q('SELECT project,mix,ms,kind,message,at,rev,done FROM feedback WHERE author=?').all(owner),
          reactions:q('SELECT id,kind FROM reactions WHERE owner=?').all(owner)});
        return data;
      }
      case 'revoke':
        check(s.device&&s.device!==id&&q('SELECT 1 FROM devices WHERE owner=? AND id=?').get(owner,id));
        q('INSERT OR IGNORE INTO blocked VALUES(?,?)').run(owner,id);
        q('DELETE FROM devices WHERE owner=? AND id=?').run(owner,id);return {ok:true};
      case 'settings':{
        check(prefs().rev===c.rev,409);
        const clean=c.prefs===null?null:settings(c.prefs);
        q('INSERT INTO preferences(owner,rev,prefs) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET rev=excluded.rev,prefs=excluded.prefs')
          .run(owner,c.rev+1,JSON.stringify(clean));return {rev:c.rev+1,prefs:clean};
      }
      case 'pictures':
        q('INSERT INTO preferences(owner,avatar,banner) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET avatar=excluded.avatar,banner=excluded.banner')
          .run(owner,image(c.avatar,48000),image(c.banner,142000));return {ok:true};
      case 'invite':{
        check(q('SELECT 1 FROM studios WHERE owner=? AND id=?').get(owner,id));
        const invite=uid();
        q('INSERT OR REPLACE INTO partners VALUES(?,?,?,?,NULL)').run(owner,id,digest(invite),now()+day);
        return {invite};
      }
      case 'join':{
        budget('join-'+owner,20);
        const p=q('SELECT owner,id FROM partners WHERE invite=? AND guest IS NULL AND expires>?').get(digest(label(c.invite,32)),now());
        check(p&&!apart(owner,p.owner),404);work.allowed(p.owner);
        check(p.owner!==owner&&!shared(owner,p.id)&&!q('SELECT 1 FROM studios WHERE owner=? AND id=?').get(owner,p.id),409);
        q('UPDATE partners SET guest=?,invite=NULL WHERE owner=? AND id=?').run(owner,p.owner,p.id);
        return {ok:true};
      }
      case 'close':q('DELETE FROM partners WHERE (owner=? OR guest=?) AND id=?').run(owner,owner,id);return {ok:true};
      case 'creator':return creatorPage(id,owner);
      case 'note':case 'feedback':case 'resolve':case 'reply':case 'eraseNote':case 'reportNote':case 'blockNote':return feedback(owner,c);
      case 'feed':return feed(owner,'',['trending','creators','forYou'].includes(c.sort)?c.sort:'');
      case 'shelf':case 'createShelf':case 'dropShelf':case 'renameShelf':
      case 'dropPost':case 'addPost':case 'movePost':return shelf(owner,c);
      case 'entries':case 'enter':case 'withdraw':return contest(owner,c);
      case 'readInbox':
        check(Number.isSafeInteger(c.through)&&c.through>0);
        q('UPDATE inbox SET seen=1 WHERE owner=? AND seq<=?').run(owner,c.through);return {ok:true};
      case 'block':{
        check(id);const p=postsFor(owner,id)[0];check(p,404);
        return block(owner,q('SELECT owner FROM posts WHERE id=?').get(id).owner,p.author);
      }
      case 'unblock':{
        check(id&&q('DELETE FROM community_blocks WHERE actor=? AND id=?').run(owner,id).changes,404);
        return {ok:true};
      }
      case 'publish':return publish(owner,c);
      case 'unpublish':{
        const p=q('SELECT * FROM posts WHERE owner=? AND id=?').get(owner,id);check(p,404);remove(p);changed();return {ok:true};
      }
      case 'report':case 'react':{
        check(id);const p=postsFor(owner,id)[0];check(p&&id===p.id,404);
        if(c.action==='report')return submitReport(owner,c,id,null,p.kind);
        check(['favorite','like','follow'].includes(c.kind)&&!(c.kind==='follow'&&p.kind!=='profile'));
        if(!q('DELETE FROM reactions WHERE owner=? AND id=? AND kind=?').run(owner,id,c.kind).changes){
          check(q('SELECT count(*) n FROM reactions WHERE owner=?').get(owner).n<2000,429);
          q('INSERT INTO reactions VALUES(?,?,?)').run(owner,id,c.kind);
          if(c.kind==='like'&&!q('SELECT 1 FROM posts WHERE id=? AND owner=?').get(id,owner))
            q('INSERT INTO recent_likes VALUES(?,?,?,?)').run(owner,id,c.kind,now());
        }
        return {ok:true};
      }
      default:fail();
    }
  }
  function metadata(owner){
    return {hubVersion:1,communityVersion:4,unread:notifications(owner).filter(x=>!x.seen).length,
      announcement:config().message||'',prefsRev:q('SELECT rev FROM preferences WHERE owner=?').get(owner)?.rev||0};
  }
  return {login,operations,adminEvent,growth,manage,action,project,active,bind,challenge,metadata,sample,media,visitor,held};
}
