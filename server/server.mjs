// Drift Home. Keep this service behind an HTTPS reverse proxy on the phone.
import {features} from './features.mjs';
import {phoneProbe,serviceMonitor,serverAlerts,forecast,performanceStats} from './health.mjs';
import http from 'node:http';
import {workspace} from './workspace.mjs';
import {memberships} from './membership.mjs';
import {recovery,restore} from './recovery.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const MiB=1024*1024;
const hash=text=>createHash('sha256').update(text).digest();
const newKey=()=>randomBytes(32).toString('base64url');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const filename=/^[a-f0-9]{32}\.(mp3|mp4)$/;
const idPattern=/^[1-9][0-9]{14,20}$/;
const check=(value,msg)=>{if(!value)fail(400,msg)};
const json=(r,obj,status=200)=>{r.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});r.end(JSON.stringify(obj))};

async function verifyDiscord(token) {
  let response;
  try{
    response=await fetch('https://discord.com/api/v10/oauth2/@me',{
      headers:{Authorization:'Bearer '+token,'User-Agent':'Drift/2.0'},
      redirect:'error',signal:AbortSignal.timeout(12000)
    });
  }catch{fail(503,'Cannot reach Discord. Try again later.')}
  if(response.status===401||response.status===403)fail(401,'Sign in with Discord again.');
  if(!response.ok)fail(503,'Discord is temporarily unavailable.');
  return response.json();
}

function readMeta(value,file,size){
  check(value && value.length<4000,'Missing or oversized metadata.');
  let m;
  try{m=JSON.parse(Buffer.from(value,'base64').toString('utf8'))}catch{fail(400,'Invalid metadata.')}
  check(m && m.file===file && m.format===file.slice(-3) && m.size===size,'Inconsistent file information.');
  check(typeof m.name==='string' && m.name.trim().length && m.name.length<=260 && !/[\u0000-\u001f]/.test(m.name),'Invalid title.');
  check(Number.isInteger(m.visual)&&m.visual>=0&&m.visual<=7,'Invalid visual.');
  check(Number.isFinite(m.seconds)&&m.seconds>0&&m.seconds<=2500,'Invalid duration.');
  check(Number.isSafeInteger(m.created)&&m.created>0,'Invalid timestamp.');
  return m;
}
function looksLikeMedia(data,format){
  if(format==='mp4')return data.length>=12 && data.toString('ascii',4,8)==='ftyp';
  return data.toString('ascii',0,3)==='ID3'||(data[0]===255&&(data[1]&224)===224);
}

function checkStoragePath(directory){
  if(!path.isAbsolute(directory)||path.resolve(directory)===HERE||path.resolve(directory).startsWith(HERE+path.sep))throw Error('Use an absolute persistent DRIFT_DATA_DIR outside the application.');
}

// Verify the installed phone runtime before configuring any credentials or opening a real database.
export function createReadinessServer(directory){
  checkStoragePath(directory);
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const testDir=fs.mkdtempSync(path.join(directory,'.drift-check-'));
  try{
    const db=new DatabaseSync(path.join(testDir,'probe.sqlite'));
    try{
      db.exec('PRAGMA journal_mode=WAL; CREATE TABLE probe (id INTEGER); INSERT INTO probe VALUES (1);');
      if(db.prepare('SELECT id FROM probe').get()?.id!==1)throw Error('SQLite check failed.');
    }finally{db.close()}
    fs.statfsSync(testDir);
  }finally{fs.rmSync(testDir,{recursive:true})}
  return http.createServer((req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Connection','close');
    if(req.method==='GET'&&req.url==='/healthz')return json(res,{status:'setup'});
    json(res,{error:'Setup in progress.'},503);
  });
}

export function createService({directory,adminKey,adminKeySha256,applicationId,origin,quota=2048*MiB,maximum=512*MiB,
  reserve=512*MiB,authorize=verifyDiscord,now=Date.now,enableClientApi=false,automaticBackups=false,routeProbe=null,alertUrl,sendAlert}){
  const alerts=serverAlerts(alertUrl,sendAlert,now);
  if(!idPattern.test(applicationId))throw Error('Set the Drift public application ID.');
  if(adminKeySha256!==undefined){
    if(adminKey!==undefined||typeof adminKeySha256!=='string'||!/^[a-f0-9]{64}$/.test(adminKeySha256))
      throw Error('Provide only DRIFT_ADMIN_KEY_SHA256 as 64 lowercase hexadecimal characters.');
  }else if(typeof adminKey!=='string'||Buffer.byteLength(adminKey)<32){
    throw Error('Use at least 32 random characters for DRIFT_ADMIN_KEY or provide DRIFT_ADMIN_KEY_SHA256.');
  }
  checkStoragePath(directory);
  if(![quota,maximum,reserve].every(x=>Number.isSafeInteger(x)&&x>0))throw Error('Invalid storage limits.');
  const base=new URL(origin);
  if(base.protocol!=='https:' || base.origin!==origin)throw Error('DRIFT_ORIGIN must be an HTTPS origin without a path or trailing slash.');
  const adminHash=adminKeySha256===undefined?hash(adminKey):Buffer.from(adminKeySha256,'hex');
  const content=path.join(directory,'media');
  fs.mkdirSync(content,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(directory,'drift.sqlite'));
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;'+
    `CREATE TABLE IF NOT EXISTS accounts (owner TEXT PRIMARY KEY, name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','premium')), joined INTEGER NOT NULL, seen INTEGER NOT NULL);`+
    'CREATE TABLE IF NOT EXISTS items (owner TEXT NOT NULL REFERENCES accounts(owner), file TEXT NOT NULL, name TEXT NOT NULL, format TEXT NOT NULL, visual INTEGER NOT NULL, created INTEGER NOT NULL, seconds REAL NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY(owner,file));');
  const query=sql=>db.prepare(sql);
  const item=query('SELECT file,name,format,visual,created,seconds,size,sha256 FROM items WHERE owner=? AND file=?');
  const list=query('SELECT file,name,format,visual,created,seconds,size,sha256 FROM items WHERE owner=? ORDER BY created DESC');
  const usage=query('SELECT coalesce(sum(size),0) AS bytes, count(*) AS count FROM items WHERE owner=?');
  const register=query('INSERT INTO accounts(owner,name,joined,seen) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name, seen=excluded.seen');
  const insert=query('INSERT INTO items(owner,file,name,format,visual,created,seconds,size,sha256) VALUES(?,?,?,?,?,?,?,?,?)');
  const summaryRows=query('SELECT a.owner AS id,a.name,a.plan,a.joined,a.seen,count(i.file) AS mixes,coalesce(sum(i.size),0) AS bytes FROM accounts a LEFT JOIN items i ON i.owner=a.owner GROUP BY a.owner ORDER BY a.seen DESC');
  // Only one process owns this directory. Remove only abandoned upload fragments.
  // Checkpoints are scoped to the authenticated owner and never appear in items,
  // shares or backups. The file length is the authoritative resume position.
  function checkpoints(owner){
    const folder=path.join(content,owner),parts=[];
    if(!fs.existsSync(folder))return parts;
    for(const name of fs.readdirSync(folder)){
      const match=/^([a-f0-9]{32}\.mp[34])\.(\d{1,12})\.([a-f0-9]{64})\.resume$/.exec(name);
      if(!match)continue;
      const file=match[1],size=Number(match[2]),sha256=match[3];
      const part=path.join(folder,name),stat=fs.statSync(part),done=stat.size;
      if(!done||done>=size||size>maximum||now()-stat.mtimeMs>86400000||item.get(owner,file)){
        if(!busy.has(owner))fs.rmSync(part,{force:true});
      }else parts.push({file,size,sha256,done});
    }
    return parts;
  }
  const sessions=new Map(), busy=new Set(), budgets=new Map();
  for(const entry of fs.readdirSync(content,{withFileTypes:true})){
    if(!entry.isDirectory()||!idPattern.test(entry.name))continue;
    checkpoints(entry.name);
    for(const n of fs.readdirSync(path.join(content,entry.name))){
      if(/^[a-f0-9]{32}\.(mp3|mp4)\.part$/.test(n))fs.rmSync(path.join(content,entry.name,n),{force:true});
    }
  }
  // Private, authenticated long polls carry no account data. A committed upload
  // wakes the dashboard, which then fetches the current totals with its own session.
  let revision=0,hub;
  const watchers=new Set();
  function storageChanged(){
    revision++;hub?.sample();
    for(const wake of watchers)wake();
  }
  function watchStorage(res,last){
    if(last!==revision)return json(res,{changed:true});
    if(watchers.size>=8)fail(503,'Too many active dashboards.');
    const finish=()=>{clearTimeout(timer);watchers.delete(wake)};
    const wake=()=>{
      finish();
      if(!res.destroyed)json(res,{changed:last!==revision});
    };
    const timer=setTimeout(wake,18000);
    res.once('close',finish);
    watchers.add(wake);
  }
  const perf=performanceStats();
  const monitor=serviceMonitor({now,probe:routeProbe,alert:(name,state)=>{
    console.warn('Drift HTTPS check',name,state);alerts.update(name,state);
  }});
  const backups=recovery({db,directory,content,now,reserve,changed:storageChanged,maintenance(){
    membership.clean();work.expire();hub.sample();
    db.prepare('DELETE FROM devices WHERE seen<?').run(now()-90*86400000);
    db.prepare('DELETE FROM actions WHERE at<?').run(now()-30*86400000);
  }});
  const membership=memberships({db,now,budget,changed:storageChanged,audit:(owner,action)=>work.audit(owner,action)});
  const work=workspace({db,content,quota,now,busy,membership,changed:storageChanged,locked:backups.locked,
    revoke:owner=>{for(const [key,s] of sessions)if(s.owner===owner)sessions.delete(key)}});
  let reserved=0;
  hub=features({db,work,now,changed:storageChanged,content,budget});
  db.exec('CREATE TABLE IF NOT EXISTS disk_history(day INTEGER PRIMARY KEY,at INTEGER,free INTEGER)');
  function inspectStorage(){
    try{
      const stat=fs.statfsSync(directory),free=stat.bavail*stat.bsize;
      const backup=backups.status(),report=monitor.report(backup,free,reserve);
      for(const [name,route] of Object.entries(report.routes))alerts.update(name,route.state);
      if(backup.active)return;
      alerts.update('storage',report.storage);
      if(report.backup==='verified')alerts.update('backup','ok');
      else if(['overdue','failed'].includes(report.backup))alerts.update('backup',report.backup);
      const drill=backup.drills[0];
      if(drill)alerts.update('recovery',drill.state==='passed'?'ok':drill.state);
      const today=Math.floor(now()/86400000);
      query('INSERT OR IGNORE INTO disk_history VALUES(?,?,?)').run(today,now(),free);
      query('DELETE FROM disk_history WHERE day<?').run(today-29);
    }catch{alerts.update('storage','failed')}
  }
  inspectStorage();
  const serviceTimer=setInterval(inspectStorage,60000).unref();
  function budget(kind,limit){
    const t=now();
    let b=budgets.get(kind);
    if(!b||t>=b.until){b={n:0,until:t+60000};budgets.set(kind,b)}
    if(++b.n>limit)fail(429,'Too many attempts. Wait a minute.');
  }
  function issue(owner,expires,clientOnly=false){
    for(const [key,value] of sessions)if(value.expires<=now())sessions.delete(key);
    if(sessions.size>=2000)fail(503,'Session limit reached.');
    const key=newKey();
    sessions.set(hash(key).toString('hex'),{owner,expires,clientOnly});
    return {session:key,expires};
  }
  function authenticate(token,admin,clientOnly){
    const key=hash(token).toString('hex'),s=sessions.get(key);
    if(!s||s.expires<=now()||s.clientOnly!==clientOnly||(s.owner===null)!==admin)fail(401,'Sign in again.');
    return {owner:s.owner,key};
  }
  async function save(req,res,owner,file){
    const n=Number(req.headers['content-length']),resume=req.headers['x-drift-size']!==undefined;
    const size=resume?Number(req.headers['x-drift-size']):n;
    const offset=resume?Number(req.headers['x-drift-offset']):0;
    const source=req.headers['x-drift-source'];
    check(Number.isSafeInteger(size)&&size>0,'Require Content-Length.');
    check(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(n)&&
      (source?resume&&filename.test(source)&&!n&&!offset:n>0&&offset+n<=size),'Invalid transfer range.');
    if(size>maximum)fail(413,'Mix exceeds the configured file size limit.');
    const m=readMeta(req.headers['x-drift-meta'],file,size);
    const digest=req.headers['x-drift-sha256'];
    check(/^[a-f0-9]{64}$/.test(digest||''),'Invalid media hash.');
    if(busy.has(owner)||busy.size>=3)fail(409,'Another transfer is in progress. Retry shortly.');
    if(work.blocked(owner,file)){req.resume();return json(res,{added:false,deleted:true})}
    const known=item.get(owner,file);
    if(known){
      if(known.sha256!==digest||known.size!==size)fail(409,'This mix already exists with different contents.');
      req.resume();return json(res,{added:false});
    }
    const used=usage.get(owner),parts=checkpoints(owner);
    const prior=parts.find(p=>p.file===file);
    if(resume&&((prior?.done||0)!==offset||prior&&(prior.sha256!==digest||prior.size!==size)))
      fail(409,'Read the current upload offset.');
    const other=parts.filter(p=>p!==prior);
    if(used.bytes+work.studioUsage(owner)+size+other.reduce((sum,p)=>sum+p.done,0)>work.limit(owner)||used.count>=5000)
      fail(413,'Account storage limit reached.');
    if(offset+n<size&&!source&&other.length>=8)fail(409,'Finish another recording first.');
    const stat=fs.statfsSync(directory);
    if(stat.bavail*stat.bsize<reserve+reserved+size-offset)fail(507,'Insufficient free storage on the server.');
    const folder=path.join(content,owner);
    fs.mkdirSync(folder,{recursive:true,mode:0o700});
    const dest=path.join(folder,file),temp=resume&&!source?dest+'.'+size+'.'+digest+'.resume':dest+'.part';
    const original=source&&item.get(owner,source);
    if(source&&(!original||original.sha256!==digest||original.size!==size||original.format!==m.format))
      fail(409,'Source recording unavailable.');
    busy.add(owner);reserved+=size-offset;
    let keep=false;
    let length=0,head=Buffer.alloc(0);
    const sha=createHash('sha256');
    try{
      function measure(chunk){
        length+=chunk.length;sha.update(chunk);
        if(head.length<16)head=Buffer.concat([head,chunk.subarray(0,16-head.length)]);
      }
      if(source){
        // Reuse immutable content only within this account. Metadata and deletion
        // remain independent and logical bytes still count against the quota.
        const src=path.join(folder,source);
        try{fs.linkSync(src,temp)}
        catch(err){
          if(!['EPERM','EACCES','ENOTSUP','ENOSYS','EMLINK','EXDEV'].includes(err.code))throw err;
          await fs.promises.copyFile(src,temp,fs.constants.COPYFILE_EXCL);
        }
      }else{
        const meter=new Transform({transform(chunk,enc,done){
          if(!resume)measure(chunk);
          done(null,chunk);
        }});
        try{
          await pipeline(req,meter,fs.createWriteStream(temp,{flags:offset?'a':'wx',mode:0o600,flush:true}));
        }catch(err){
          if(offset&&fs.existsSync(temp)){fs.truncateSync(temp,offset);keep=true}
          throw err;
        }
        if(resume){
          check(fs.statSync(temp).size===offset+n,'Incomplete upload.');
          if(offset+n<size){keep=true;return json(res,{done:offset+n},202)}
        }
      }
      if(resume)for await(const chunk of fs.createReadStream(temp))measure(chunk);
      check(length===size&&sha.digest('hex')===digest,'Incomplete or corrupt upload.');
      check(looksLikeMedia(head,m.format),'Unsupported media.');
      // A crash after rename but before INSERT can leave one complete orphan. Never replace it.
      if(fs.existsSync(dest)){
        const old=createHash('sha256');
        for await(const chunk of fs.createReadStream(dest))old.update(chunk);
        if(old.digest('hex')!==digest)fail(409,'Existing file needs administrator review.');
      }else fs.renameSync(temp,dest);
      const bytes=fs.statSync(dest).size;
      check(bytes===length,'Stored file size mismatch.');
      insert.run(owner,file,m.name,m.format,m.visual,m.created,m.seconds,bytes,digest);
      storageChanged();
      json(res,{added:true,bytes},201);
    }finally{
      reserved-=size-offset;busy.delete(owner);
      if(!keep)fs.rmSync(temp,{force:true});
    }
  }

  const routes=new Map([['/',['index.html','text/html; charset=utf-8']],['/admin.css',['admin.css','text/css']],['/admin.js',['admin.js','text/javascript']],['/manrope.woff2',['manrope.woff2','font/woff2']],['/inter.woff2',['inter.woff2','font/woff2']]]);
  // Use the listening socket to choose the audience. A client cannot select it using HTTP headers.
  const listener=clientOnly=>http.createServer({maxHeaderSize:16384,requestTimeout:900000,headersTimeout:15000},async(req,res)=>{
    try{
      const method=req.method,uri=req.url;
      if(clientOnly)perf.observe(res);
      res.setHeader('Cache-Control','no-store');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; media-src blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
      res.setHeader('Referrer-Policy','no-referrer');
      if(clientOnly&&(uri==='/v1/community'||uri==='/v1/notice'||uri.startsWith('/share/')))return await hub.visitor(req,res,json);
      if(clientOnly){
        const allowed=(uri==='/healthz'&&method==='GET')||
          (uri==='/v1/session'&&(method==='POST'||method==='DELETE'))||
          (uri==='/v1/workspace'&&method==='POST')||
          (uri==='/v1/items'&&method==='GET')||
          ((method==='GET'||method==='PUT')&&uri.startsWith('/v1/items/')&&filename.test(uri.slice(10)));
        if(!allowed)fail(404,'Unknown route.');
        // The native clients do not send an Origin. No browser access is required here.
        if(req.headers.origin!==undefined)fail(403,'Wrong origin.');
      }else if(req.headers.origin && req.headers.origin!==origin)fail(403,'Wrong origin.');
      if(method==='GET'&&uri==='/healthz'){
        res.setHeader('X-Drift-Service',clientOnly?'client':'private');
        return json(res,{status:'ok'});
      }
      if(!clientOnly&&method==='GET'&&routes.has(uri)){
        const [file,type]=routes.get(uri);
        const packaged=path.join(HERE,'public',file);
        // Source checkouts share the UI fonts. The deployment ZIP contains its own copies.
        const asset=fs.readFileSync(type==='font/woff2'&&!fs.existsSync(packaged)?path.join(HERE,'..','ui',file):packaged);
        res.writeHead(200,{'Content-Type':type});return res.end(asset);
      }
      const premiumPost=method==='POST'&&['/admin/premium','/admin/operations'].includes(uri);
      const projectPost=method==='POST'&&uri==='/v1/workspace'&&req.headers['x-drift-project']==='1';
      if(!projectPost&&!premiumPost&&method!=='PUT'&&(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0))fail(400,'No body expected.');
      const token=/^Bearer ([^\s]{1,2048})$/.exec(req.headers.authorization||'')?.[1];
      if(!token)fail(401,'Sign in first.');
      if(!clientOnly&&method==='POST'&&uri==='/admin/session'){
        budget('admin',12);
        if(!timingSafeEqual(hash(token),adminHash))fail(401,'Check the admin key.');
        const result=issue(null,now()+20*60000);hub.adminEvent('Dashboard sign-in');return json(res,result);
      }
      if(uri.startsWith('/v1/')&&method!=='DELETE')hub.active();
      if(method==='POST'&&uri==='/v1/session'){
        budget(clientOnly?'clientLogin':'login',60);
        const auth=await authorize(token);
        if(auth?.application?.id!==applicationId || !Array.isArray(auth.scopes) ||
            !auth.scopes.includes('identify')||typeof auth.user?.id!=='string'||!idPattern.test(auth.user.id)||
            typeof auth.user.username!=='string'||!Number.isFinite(Date.parse(auth.expires))||
            Date.parse(auth.expires)<=now())fail(401,'Sign in to Drift with Discord.');
        const {id,username}=auth.user;
        work.login(id,auth.user.avatar);
        register.run(id,username,now(),now());hub.login(id);
        return json(res,issue(id,Math.min(now()+60*60000,Date.parse(auth.expires)),clientOnly));
      }
      const admin=uri.startsWith('/admin/');
      const {owner,key}=authenticate(token,admin,clientOnly);
      if(method==='DELETE'&&uri===(admin?'/admin/session':'/v1/session')){
        sessions.delete(key);if(admin)hub.adminEvent('Dashboard sign-out');return json(res,{signedOut:true});
      }
      if(admin){
        const confirm=()=>{
          budget('adminConfirm',15);
          if(!timingSafeEqual(hash(req.headers['x-drift-confirm']||''),adminHash))fail(403,'Confirm the admin key.');
        };
        if(method==='GET'&&uri==='/admin/premium')return json(res,membership.view());
        if(method==='GET'&&uri==='/admin/performance')return json(res,{history:perf.history});
        const listen=/^\/admin\/review\/([0-9a-f]{32})$/.exec(uri);
        if(listen&&method==='GET')return await hub.media(req,res,listen[1],true);
        if(premiumPost){
          budget('adminPremium',90);
          if(req.headers['transfer-encoding']||!/^application\/json\b/i.test(req.headers['content-type']||'')||
             !(Number(req.headers['content-length'])>0&&Number(req.headers['content-length'])<=4096))fail(400,'Invalid request.');
          let body='';
          req.setEncoding('utf8');
          for await(const chunk of req)body+=chunk;
          let cmd;try{cmd=JSON.parse(body)}catch{fail(400,'Invalid request.')}
          const reauth=()=>authenticate(token,true,false);
          reauth();
          if(uri==='/admin/operations'){
            confirm();const result=hub.manage(cmd);
            hub.adminEvent(({settings:'Updated announcement or maintenance',approve:'Approved post or cleared flags',
              hold:'Paused publication',challenge:'Opened community challenge',endChallenge:'Closed community challenge',
              remove:'Removed submission',deleteNote:'Removed reported feedback',dismissNote:'Dismissed feedback report'})[cmd.op]);
            return json(res,result);
          }
          if(cmd?.op==='view')return json(res,membership.view(cmd));
          confirm();
          const result=await membership.manage(cmd,reauth);
          hub.adminEvent('Updated membership or activation keys');return json(res,result);
        }
        if(method==='GET'&&uri==='/admin/codes')return json(res,membership.list());
        const code=/^\/admin\/codes\/(7|30|90|365|revoke\/[a-f0-9]{16})$/.exec(uri);
        if(method==='POST'&&code){
          confirm();
          const result=code[1].startsWith('revoke/')?membership.revoke(code[1].slice(7)):membership.create(+code[1]);
          hub.adminEvent('Updated legacy codes');return json(res,result);
        }
        if(method==='GET'&&uri==='/admin/accounts'){
          membership.clean();
          const stat=fs.statfsSync(directory);
          const backup=backups.status(),service=monitor.report(backup,stat.bavail*stat.bsize,reserve);
          const operations=hub.operations();
          operations.forecast=forecast(query('SELECT at,free FROM disk_history ORDER BY at').all(),stat.bavail*stat.bsize,reserve);
          operations.alerts=alerts.status();operations.performance=perf.history;
          operations.devices=query('SELECT platform,COUNT(DISTINCT CASE WHEN seen>=? THEN id END) recent,'+
            'COUNT(DISTINCT CASE WHEN seen>=? THEN id END) daily,COUNT(DISTINCT id) monthly '+
            'FROM devices WHERE seen>=? GROUP BY platform ORDER BY platform').all(now()-300000,now()-86400000,now()-30*86400000);
          return json(res,{accounts:summaryRows.all().map(a=>({...a,bytes:a.bytes+work.studioUsage(a.id)})),grants:query('SELECT owner,expires FROM grants').all(),quota,revision,free:stat.bavail*stat.bsize,reserve,backup,service,operations});
        }
        const watch=/^\/admin\/storage\/(\d{1,16})$/.exec(uri);
        if(method==='GET'&&watch)return watchStorage(res,Number(watch[1]));
        const manage=/^\/admin\/manage\/([1-9][0-9]{14,20})\/(details|suspend|resume|erase|remove|limit)(?:\/([a-z0-9.]{1,36}))?$/.exec(uri);
        if(manage&&method===(manage[2]==='details'?'GET':'POST')){
          if(method==='POST')confirm();
          const result=work.manage(manage[1],manage[2],manage[3]);
          if(method==='GET')result.growth=hub.growth(manage[1]);
          else hub.adminEvent('Account action · '+manage[2]);
          return json(res,result);
        }
        const edit=/^\/admin\/accounts\/([1-9][0-9]{14,20})\/(free|premium)(?:\/(7|30|90|365))?$/.exec(uri);
        if(method==='POST'&&edit){
          confirm();const result=membership.grant(edit[1],edit[2],Number(edit[3]||0));
          hub.adminEvent('Updated legacy membership');return json(res,result);
        }
        fail(404,'Unknown route.');
      }
      work.allowed(owner);
      const current=sessions.get(key);
      if(!hub.bind(current,req,res)){
        if(uri==='/v1/workspace')return json(res,{remoteLogout:true});
        fail(401,'Sign in again.');
      }
      work.touch(owner,req.headers['x-drift-device']);
      if(method==='POST'&&uri==='/v1/workspace'){
        if(projectPost){
          budget('project-'+owner,1800);
          const n=Number(req.headers['content-length']);
          check(!req.headers['transfer-encoding']&&Number.isSafeInteger(n)&&n>0&&n<=264000,'Invalid project request.');
          const body=[];for await(const chunk of req)body.push(chunk);
          let cmd;
          try{cmd=JSON.parse(Buffer.concat(body).toString('utf8'))}catch{fail(400,'Invalid project request.')}
          authenticate(token,false,clientOnly);work.allowed(owner);
          check(cmd&&typeof cmd==='object','Invalid action.');
          if(hub.held(owner,current.device))return json(res,{remoteLogout:true});
          if(hub.challenge(current,cmd))return json(res,{challenge:true});
          if(cmd.op==='hub')return json(res,await hub.action(current,cmd));
          if(cmd?.op==='part'){
            const stat=fs.statfsSync(directory);
            if(stat.bavail*stat.bsize<reserve+reserved+2*MiB)fail(507,'Insufficient free storage.');
          }
          return json(res,hub.project(owner,cmd));
        }
        budget('changes-'+owner,120);
        const result=await work.change(owner,req.headers['x-drift-change'],()=>authenticate(token,false,clientOnly),cmd=>hub.challenge(current,cmd));
        if(result.documents)Object.assign(result,hub.metadata(owner));
        return json(res,result);
      }
      if(method==='GET'&&uri==='/v1/items')return json(res,{items:list.all(owner),deleted:work.deleted(owner),quota:work.limit(owner),maximum,
        transferVersion:1,partial:checkpoints(owner)});
      const name=uri.startsWith('/v1/items/')?uri.slice(10):'';
      if(!filename.test(name))fail(404,'No such mix.');
      if(method==='PUT')return await save(req,res,owner,name);
      if(method==='GET'){
        const record=item.get(owner,name);
        if(!record)fail(404,'No such mix.');
        const dest=path.join(content,owner,name);
        if(fs.statSync(dest).size!==record.size)fail(503,'File requires repair.');
        const range=req.headers.range;
        let start=0,end=record.size-1;
        if(range!==undefined){
          const match=/^bytes=(\d{1,12})-(\d{0,12})$/.exec(range);
          if(match){start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]))}
          if(!match||start>end){res.setHeader('Content-Range','bytes */'+record.size);fail(416,'Invalid media range.')}
          res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+record.size);
        }
        res.writeHead(range?206:200,{'Accept-Ranges':'bytes','Content-Length':end-start+1,'Content-Type':'application/octet-stream',
          'X-Drift-SHA256':record.sha256,'Content-Disposition':'attachment'});
        return await pipeline(fs.createReadStream(dest,{start,end}),res);
      }
      fail(405,'Unsupported operation.');
    }catch(err){
      if(res.headersSent||res.destroyed){res.destroy();return}
      if(!req.complete)res.setHeader('Connection','close');
      const expected=Number.isInteger(err.status)&&err.status>=400&&err.status<=599;
      json(res,{error:expected?err.message:'Service error. Check storage and connectivity.'},expected?err.status:500);
    }
  });
  const server=listener(false);
  server.maxConnections=32;
  if(enableClientApi===true){
    server.clientApi=listener(true);
    server.clientApi.maxConnections=16;
  }
  server.backups=backups;
  if(automaticBackups)backups.start();
  server.monitor=monitor;
  const finish=()=>{clearInterval(serviceTimer);perf.stop();monitor.stop();backups.stop();sessions.clear();db.close()};
  server.on('close',()=>{
    if(server.clientApi?.listening)server.clientApi.close(finish);
    else finish();
  });
  return server;
}

// Confirm the native listener cannot serve administrative routes before a proxy is configured.
export async function checkClientListener(listener){
  const address=listener.address();
  if(address?.address!=='127.0.0.1')throw Error('Expected a loopback listener.');
  for(const [method,route,status] of [
    ['GET','/healthz',200],['GET','/',404],['GET','/admin/accounts',404],
    ['POST','/admin/session',404],['GET','/v1/items',401],['POST','/v1/session',401]
  ]){
    const result=await fetch('http://127.0.0.1:'+address.port+route,{
      method,signal:AbortSignal.timeout(5000),redirect:'error'
    });
    await result.arrayBuffer();
    if(result.status!==status)throw Error('Client listener check failed.');
  }
}

// Homedroid runs this during the build, before the new service opens the live database.
export async function checkUpgradeBackup(directory,reserveMiB=512){
  checkStoragePath(directory||'');
  const reserve=Number(reserveMiB)*MiB;
  if(!Number.isSafeInteger(reserve)||reserve<0)throw Error('Invalid storage reserve.');
  const exists=name=>fs.statSync(path.join(directory,name),{throwIfNoEntry:false});
  if(!exists('drift.sqlite')&&!exists('backups-v1'))return false;
  const scratch=fs.mkdtempSync(path.join(directory,'.drift-upgrade-'));
  try{
    await restore(directory,path.join(scratch,'check'),undefined,reserve);
    return true;
  }finally{fs.rmSync(scratch,{recursive:true,force:true})}
}

// Homedroid 0.9.6.8 supplies updated variables at build time but its existing
// daemon restarts with its first command and environment. Only an explicit
// activation build can opt into this file. ZIP redeploys replace the directory.
export function prepareHomedroid(env,dir=HERE){
  const {DRIFT_ORIGIN:origin,DRIFT_DATA_DIR:directory,DRIFT_ADMIN_KEY_SHA256:verifier,DRIFT_CLIENT_PORT:port}=env;
  if(env.DRIFT_ADMIN_KEY!==undefined||typeof verifier!=='string'||!/^[a-f0-9]{64}$/.test(verifier))
    throw Error('Homedroid activation requires only the administrator verifier.');
  checkStoragePath(directory||'');
  if(!origin||!origin.startsWith('https://')||new URL(origin).origin!==origin)throw Error('Check the private HTTPS origin.');
  if(port&&(!/^\d{4,5}$/.test(port)||Number(port)<1024||Number(port)>65535))throw Error('Check the client port.');
  const dest=path.join(dir,'.drift-runtime.json');
  const temp=dest+'.'+randomBytes(8).toString('hex');
  fs.writeFileSync(temp,JSON.stringify({origin,directory,verifier,port:port||''}),{mode:0o600,flag:'wx'});
  fs.renameSync(temp,dest);
}

export function runtimeSettings(env,checkHost,dir=HERE){
  const file=path.join(dir,'.drift-runtime.json');
  const fallback={env,staging:checkHost};
  if(!fs.existsSync(file))return fallback;
  const config=JSON.parse(fs.readFileSync(file,'utf8'));
  if(config.origin!==env.DRIFT_ORIGIN||config.directory!==env.DRIFT_DATA_DIR)
    throw Error('Homedroid settings changed. Rebuild the deployment.');
  if(env.DRIFT_ADMIN_KEY!==undefined||env.DRIFT_ADMIN_KEY_SHA256!==undefined)return fallback;
  if(!checkHost||env.DRIFT_CLIENT_PORT!==undefined||env.NODE_ENV!=='production')return fallback;
  return {staging:false,env:{...env,DRIFT_ADMIN_KEY_SHA256:config.verifier,DRIFT_CLIENT_PORT:config.port}};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.umask(0o077);
  if(process.argv.includes('--activate-homedroid')){
    try{
      if(await checkUpgradeBackup(process.env.DRIFT_DATA_DIR,process.env.DRIFT_RESERVE_MIB||512))
        console.log('Verified an isolated restore of the latest Drift Home backup.');
    }catch{
      console.error('Upgrade stopped. Check the latest backup, data directory and disk reserve.');
      process.exit(1);
    }
    prepareHomedroid(process.env);
    console.log('Homedroid activation settings validated.');
    process.exit(0);
  }
  const {env:e,staging}=runtimeSettings(process.env,process.argv.includes('--check-host'));
  const cfg=JSON.parse(fs.readFileSync(path.join(HERE,'application.json'),'utf8'));
  const port=Number(e.PORT||8091);
  const clientPort=staging||!e.DRIFT_CLIENT_PORT?null:Number(e.DRIFT_CLIENT_PORT);
  if(clientPort!==null&&(!Number.isInteger(clientPort)||clientPort<1024||clientPort>65535||clientPort===port))
    throw Error('DRIFT_CLIENT_PORT must be a distinct unprivileged port.');
  const instance=staging?createReadinessServer(e.DRIFT_DATA_DIR||''):createService({directory:e.DRIFT_DATA_DIR||'',adminKey:e.DRIFT_ADMIN_KEY,adminKeySha256:e.DRIFT_ADMIN_KEY_SHA256,
    origin:e.DRIFT_ORIGIN,applicationId:cfg.applicationId,enableClientApi:clientPort!==null,automaticBackups:true,
    alertUrl:e.DRIFT_ALERT_URL,
    routeProbe:clientPort!==null&&e.DRIFT_ROUTE_CHECKS!=='off'?phoneProbe(e.DRIFT_ORIGIN):null,
    quota:Number(e.DRIFT_ACCOUNT_MIB||2048)*MiB,maximum:Number(e.DRIFT_FILE_MIB||512)*MiB,
    reserve:Number(e.DRIFT_RESERVE_MIB||512)*MiB});
  instance.listen(port,'127.0.0.1',()=>{
    console.log(staging?'Drift Home setup only. SQLite and storage checks passed.':'Drift Home ready on loopback.');
    if(staging)console.log(e.DRIFT_ADMIN_KEY_SHA256||e.DRIFT_ADMIN_KEY?'Setup flag still active with administrator configured.':'Setup mode awaiting administrator configuration.');
    if(instance.clientApi)instance.clientApi.listen(clientPort,'127.0.0.1',async()=>{
      try{
        await checkClientListener(instance.clientApi);
        console.log('Drift client API ready on separate loopback port. Admin routes excluded and login required.');
        instance.monitor.start();
      }catch{
        console.error('Client check failed. Client listener stopped.');
        instance.clientApi.close();instance.clientApi.closeAllConnections();
      }
    });
  });
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>instance.close());
}

