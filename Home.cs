using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

partial class Studio {
    // Only a maintainer can select the service. Never accept an origin from a bridge request.
    static readonly string HomeOrigin=ReadHomeOrigin();
    static string ReadHomeOrigin(){
        using(var z=new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("Drift.zip"),ZipArchiveMode.Read))
        using(var r=new StreamReader(z.GetEntry("ui/home-origin.txt").Open())){
            var s=r.ReadToEnd().Trim();
            Uri u;
            if(!Regex.IsMatch(s,@"\Ahttps://[a-z0-9][a-z0-9.-]*[a-z0-9](:[0-9]{1,5})?\z")||!Uri.TryCreate(s,UriKind.Absolute,out u))return null;
            return s;
        }
    }
    volatile string homeBearer;
    volatile HttpWebRequest libraryRequest;
    bool homeWorking;
    class HomeEntry : Entry { public string sha256{get;set;} }
    class HomeIndex { public HomeEntry[] items{get;set;} public HomeEntry[] deleted{get;set;} public long maximum{get;set;} public int transferVersion{get;set;} public Checkpoint[] partial{get;set;} }
    class HomeSession { public string session{get;set;} public long expires{get;set;} }
    HomeSession homeSession;
    readonly object libraryMove=new object();
    readonly Dictionary<string,string> checkedFiles=new Dictionary<string,string>();
    string CheckFile(string path){
        var file=new FileInfo(path);
        string key=file.Length+"-"+file.LastWriteTimeUtc.Ticks+"-",prior;
        if(checkedFiles.TryGetValue(path,out prior)&&prior.StartsWith(key,StringComparison.Ordinal))return prior.Substring(key.Length);
        var digest=HomeHash(path);checkedFiles[path]=key+digest;return digest;
    }
    void EndHomeSession(){
        var old=homeSession;homeSession=null;
        if(old!=null)Task.Run(()=>{
            try{using(var res=HomeResponse(HomeRequest(HomeOrigin,"session","DELETE",old.session))){}}
            catch(WebException e){if(e.Response!=null)e.Response.Close();}catch(IOException){}
        });
    }
    string homeDevice;
    HttpWebRequest HomeRequest(string origin,string route,string method,string credential){
        var req=(HttpWebRequest)WebRequest.Create(origin+"/v1/"+route);
        req.Method=method;req.UserAgent="Drift/2.0";
        if(credential!=null&&homeDevice!=null)req.Headers["X-Drift-Device"]="Windows/"+homeDevice;
        if(credential!=null)req.Headers["X-Drift-Version"]=typeof(Studio).Assembly.GetName().Version.ToString(3);
        req.AllowAutoRedirect=false;req.AllowWriteStreamBuffering=false;
        req.Timeout=route=="session"?15000:45000;req.ReadWriteTimeout=route=="session"?15000:60000;
        if(credential!=null)req.Headers[HttpRequestHeader.Authorization]="Bearer "+credential;
        else req.Timeout=req.ReadWriteTimeout=6000;
        if(method=="POST"||method=="DELETE")req.ContentLength=0;
        return req;
    }
    static HttpWebResponse HomeResponse(HttpWebRequest req){
        var res=(HttpWebResponse)req.GetResponse();
        if((int)res.StatusCode/100==2)return res;
        res.Dispose();throw new IOException("Unexpected response from Drift Home.");
    }
    static string HomeHash(string file){
        using(var f=File.OpenRead(file))using(var sha=SHA256.Create())return Hex(sha.ComputeHash(f));
    }
    static T HomeJson<T>(HttpWebRequest req){
        using(var response=HomeResponse(req))
        using(var input=response.GetResponseStream())
        using(var ms=new MemoryStream()){
            var buffer=new byte[32768];int n;
            while((n=input.Read(buffer,0,buffer.Length))!=0){
                if(ms.Length+n>8388608)throw new IOException("Drift Home response is too large.");
                ms.Write(buffer,0,n);
            }
            return new JavaScriptSerializer{MaxJsonLength=8388608}.Deserialize<T>(Encoding.UTF8.GetString(ms.ToArray()));
        }
    }
    class Checkpoint {
        public string file{get;set;} public string sha256{get;set;}
        public long size{get;set;} public long done{get;set;}
    }
    class TransferRecord {
        public string file,name,state,error;
        public long size,done,retry,updated,resumed;
        public bool upload,network;
        public int attempts;
    }
    // The journal is confined to the signed-in account folder. It stores media
    // identifiers, titles and fixed error descriptions, never URLs or credentials.
    class TransferJournal {
        public Dictionary<string,TransferRecord> rows=new Dictionary<string,TransferRecord>();
        public Dictionary<string,Entry> online=new Dictionary<string,Entry>();
        public Dictionary<string,bool> restoring=new Dictionary<string,bool>();
        public long observed,lastMedia;
        static readonly object journalLock=new object();
        static string PathFor(string folder){return Path.Combine(folder,".transfers.json");}
        static JavaScriptSerializer Serializer(){return new JavaScriptSerializer{MaxJsonLength=16777216};}
        public static TransferJournal Read(string folder){
            string path=PathFor(folder);
            lock(journalLock)return File.Exists(path)?Serializer().Deserialize<TransferJournal>(File.ReadAllText(path)):new TransferJournal();
        }
        public void Save(string folder){
            foreach(var old in rows.Values.Where(x=>x.state=="complete").OrderByDescending(x=>x.updated).Skip(60).ToArray())rows.Remove(old.file);
            string path=PathFor(folder),part=path+".new";
            File.WriteAllText(part,Serializer().Serialize(this),new UTF8Encoding(false));
            lock(journalLock){
                if(File.Exists(path))File.Replace(part,path,null);else File.Move(part,path);
            }
        }
        public TransferRecord Queue(Entry rec,bool upload){
            TransferRecord r;
            if(!rows.TryGetValue(rec.file,out r)||r.state=="complete"||r.upload!=upload||r.size!=rec.size)
                rows[rec.file]=r=new TransferRecord{file=rec.file,name=rec.name,upload=upload,size=rec.size,state="queued",updated=NowMs()};
            return r;
        }
        public void Finish(TransferRecord r){
            r.state="complete";r.done=r.size;r.updated=NowMs();r.retry=0;r.error=null;r.network=false;
        }
        public void Failed(TransferRecord r,string reason,bool network=false){
            r.state="waiting";r.error=reason;r.updated=NowMs();r.attempts++;r.network=network;
            r.retry=r.updated+new int[]{3000,8000,20000,45000,120000,300000}[Math.Min(5,r.attempts-1)];
        }
    }
    static bool WifiOnly(string folder){return File.Exists(Path.Combine(folder,".wifi-only"));}
    static bool WifiPaused(string folder){
        if(!WifiOnly(folder))return false;
        try{
            // Avoid silently falling back to another default route on multi-homed PCs.
            bool wifi=false;
            foreach(var adapter in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces()){
                if(adapter.OperationalStatus!=System.Net.NetworkInformation.OperationalStatus.Up||
                    adapter.GetIPProperties().GatewayAddresses.Count==0)continue;
                if(adapter.NetworkInterfaceType!=System.Net.NetworkInformation.NetworkInterfaceType.Wireless80211)return true;
                wifi=true;
            }
            return !wifi;
        }catch(System.Net.NetworkInformation.NetworkInformationException){return true;}
    }
    static void RequireNetwork(string folder){
        if(WifiPaused(folder))throw new IOException("Waiting for Wi-Fi.");
    }
    async Task<object> HomeTransfers(MessageData m){
        if(identity==null||homeBearer==null||identity.Substring(0,32)!=m.name)throw new IOException("Sign in with Discord first.");
        var folder=Vault();
        bool editing=m.data!="read"&&m.data!="wifi";
        if(editing&&homeWorking)throw new IOException("Wait for the current transfer to finish.");
        if(editing)homeWorking=true;
        try{
            return await Task.Run<object>(()=>{
                var journal=TransferJournal.Read(folder);
                string copy=null;
                if(m.data=="wifi"){
                    string flag=Path.Combine(folder,".wifi-only");
                    if(m.enabled)File.WriteAllText(flag,"1");else File.Delete(flag);
                }else if(m.data=="prepare"||m.data=="reconnect"){
                    // Register new saves before a network check, even on an offline launch.
                    bool changed=false;
                    foreach(var row in journal.rows.Values){
                        if(row.state=="active"&&Entry.Valid(row.file)){
                            string part=Path.Combine(folder,row.file+".download");
                            if(!row.upload)row.done=File.Exists(part)?Math.Min(row.size,new FileInfo(part).Length):0;
                            row.state="waiting";row.error="Interrupted. Will resume automatically.";row.retry=0;changed=true;
                        }
                        if(m.data=="reconnect"&&row.network&&row.retry>0){row.retry=0;changed=true;}
                    }
                    foreach(var rec in ReadList(folder)){
                        if(rec.created<=journal.observed||journal.rows.ContainsKey(rec.file))continue;
                        journal.Queue(rec,true);changed=true;
                    }
                    if(changed)journal.Save(folder);
                }else if(editing){
                    if(!Entry.Valid(m.file))throw new IOException("Invalid mix.");
                    var file=Path.Combine(folder,m.file);
                    if(m.data=="offline"){
                        Entry online;
                        if(!File.Exists(file)&&journal.online.TryGetValue(m.file,out online)){
                            journal.restoring[m.file]=true;journal.Queue(online,false);
                        }else{journal.online.Remove(m.file);journal.restoring.Remove(m.file);}
                    }else if(m.data=="online"&&journal.restoring.Remove(m.file)){
                        Delete(file+".download");journal.rows.Remove(m.file);
                    }
                    else{
                        var rec=ReadList(folder).FirstOrDefault(x=>x.file==m.file);
                        if(rec==null)throw new IOException("Make this mix available offline first.");
                        if(m.data=="online")journal.online[m.file]=rec; // Release only after a fresh server match.
                        else if(m.data=="copy"||(m.data=="split"&&journal.rows.ContainsKey(m.file)&&journal.rows[m.file].state=="conflict")){
                            copy=TempName(rec.format);
                            var target=Path.Combine(folder,copy);rec.file=copy;
                            File.Copy(file,target);WriteMeta(target,rec);
                            if(m.data=="split"&&HomeHash(target)==HomeHash(file)){
                                File.Delete(file);File.Delete(file+".meta");checkedFiles.Remove(file);
                                journal.rows.Remove(m.file);journal.online.Remove(m.file);
                            }
                        }else throw new IOException("Invalid library action.");
                    }
                    journal.Save(folder);
                }
                return new{wifi=WifiOnly(folder),paused=WifiPaused(folder),lastMedia=journal.lastMedia,rows=journal.rows.Values.ToArray(),online=journal.online.Values.ToArray(),restoring=journal.restoring.Keys.ToArray(),copy};
            });
        }finally{if(editing)homeWorking=false;}
    }
    void TransferBytes(Stream input,Stream output,long start,long length,TransferRecord row,TransferJournal journal,string folder,Func<bool> current){
        var buffer=new byte[65536];long done=start;
        var clock=System.Diagnostics.Stopwatch.StartNew();
        while(done<length){
            int n=input.Read(buffer,0,(int)Math.Min(length-done,buffer.Length));
            if(n<=0)throw new EndOfStreamException();
            output.Write(buffer,0,n);done+=n;
            if(done==start+n||done==length||clock.ElapsedMilliseconds>=300){
                if(!current())throw new IOException("Signed out.");
                RequireNetwork(folder);
                long count=done;
                if(!row.upload&&NowMs()-row.updated>1500){row.done=done;row.updated=NowMs();journal.Save(folder);}
                if(IsHandleCreated&&!closing)BeginInvoke((Action)(()=>Send(new{command="transfer",upload=row.upload,done=count,length=row.size})));
                clock.Restart();
            }
        }
    }
    async Task<object> HomeAction(bool sync,string change=null,string device=null){
        if(homeWorking)throw new IOException("Drift Home is already syncing.");
        if(HomeOrigin==null||homeBearer==null||identity==null)throw new IOException("Sign in with Discord first.");
        homeWorking=true;
        try{
            if(sync){string root=Vault();await Task.Run(()=>RequireNetwork(root));}
            await RenewLogin();
            var bearer=homeBearer;
            string folder=sync?Vault():null;
            if(change!=null){
                bool studio=change.StartsWith("#",StringComparison.Ordinal);
                if(change.Length>(studio?264001:6000)||!Regex.IsMatch(device??"",@"\A[a-f0-9]{32}\z"))throw new IOException("Invalid library action.");
                string root=studio?Vault():null;
                homeDevice=device;
                return await Task.Run(()=>{
                    bool project=studio&&WifiOnly(root)&&!change.StartsWith("#{\"op\":\"hub\"",StringComparison.Ordinal);
                    if(project)RequireNetwork(root);
                    RunHome(HomeOrigin,bearer,null,()=>homeBearer==bearer);
                    var req=HomeRequest(HomeOrigin,"workspace","POST",homeSession.session);
                    req.Headers["X-Drift-Device"]="Windows/"+device;
                    if(studio){
                        byte[] bytes=Encoding.UTF8.GetBytes(change.Substring(1));
                        req.Headers["X-Drift-Project"]="1";req.ContentType="application/json";req.ContentLength=bytes.Length;
                        using(var stream=req.GetRequestStream())stream.Write(bytes,0,bytes.Length);
                    }else req.Headers["X-Drift-Change"]=Convert.ToBase64String(Encoding.UTF8.GetBytes(change));
                    return HomeJson<object>(req);
                });
            }
            return await Task.Run(()=>RunHome(HomeOrigin,bearer,folder,()=>homeBearer==bearer));
        }catch(WebException ex){
            using(var response=ex.Response as HttpWebResponse){
                int status=response==null?0:(int)response.StatusCode;
                if(status==410){ForgetLogin();throw new IOException("Account removed. Sign in again.");}
                if(status==503)throw new IOException("Drift Home is under maintenance or temporarily unavailable.");
                if(status==403)throw new IOException("Account suspended. Contact the administrator.");
                if(status==404&&change!=null)throw new IOException("This action needs the updated server and a completed upload.");
                if(status==401){
                    if(homeSession!=null){homeSession=null;throw new IOException("Reconnecting to Drift Home.");}
                    if(loginState!=null&&loginState.until!=0){loginState.until=0;throw new IOException("Renewing your sign-in.");}
                    throw new IOException("Your session expired. Sign out and sign in again.");
                }
                if(status==413||status==507)throw new IOException("Drift Home storage or file limit reached.");
                if(status==409)throw new IOException("Another transfer or a conflicting recording prevented sync.");
                throw new IOException("Cannot reach Drift Home. Check the server and try again.");
            }
        }finally{libraryRequest=null;homeWorking=false;}
    }
    string RunHome(string origin,string credential,string folder,Func<bool> current){
        if(homeSession==null||homeSession.expires<=NowMs()+60000){
            homeSession=null;
            var fresh=HomeJson<HomeSession>(HomeRequest(origin,"session","POST",credential));
            if(fresh==null||!Regex.IsMatch(fresh.session??"",@"\A[a-zA-Z0-9_-]{43}\z"))throw new IOException("Invalid Drift Home response.");
            homeSession=fresh;
        }
        string token=homeSession.session;
        if(folder==null)return "Account connected.";
        RequireNetwork(folder);
        var journal=TransferJournal.Read(folder);
        var index=HomeJson<HomeIndex>(libraryRequest=HomeRequest(origin,"items","GET",token));
        libraryRequest=null;
        var removed=new HashSet<string>();
        bool dirty=false;
        foreach(var old in index.deleted??new HomeEntry[0]){
            if(!Entry.Valid(old.file)||!Regex.IsMatch(old.sha256??"",@"\A[a-f0-9]{64}\z")||!current())throw new IOException("Invalid removal.");
            removed.Add(old.file);
            var path=Path.Combine(folder,old.file);
            dirty|=journal.online.Remove(old.file);dirty|=journal.rows.Remove(old.file);
            dirty|=journal.restoring.Remove(old.file);
            lock(libraryMove){
                Delete(path+".download");
                if(File.Exists(path)&&HomeHash(path)==old.sha256){File.Delete(path);File.Delete(path+".meta");checkedFiles.Remove(path);dirty=true;}
            }
        }
        var local=ReadList(folder);
        int sent=0,received=0;
        var remote=new HashSet<string>();
        var sources=new Dictionary<string,string>();
        var copies=new Dictionary<string,string>();
        var pending=new List<Entry>();
        foreach(var rec in index.items){
            rec.Validate();
            if(!Regex.IsMatch(rec.sha256??"",@"\A[0-9a-f]{64}\z")||!remote.Add(rec.file))throw new IOException("Invalid server index.");
            sources[rec.sha256+rec.format]=rec.file;
        }
        foreach(var rec in local){
            if(rec.created>journal.observed){journal.observed=rec.created;dirty=true;}
            if(remote.Contains(rec.file)||removed.Contains(rec.file))continue;
            pending.Add(rec);journal.Queue(rec,true);
        }
        foreach(var rec in index.items){
            if(!current())throw new IOException("Signed out.");
            var path=Path.Combine(folder,rec.file);
            if(File.Exists(path)){
                if(new FileInfo(path).Length!=rec.size||CheckFile(path)!=rec.sha256){
                    var collision=journal.Queue(rec,false);
                    collision.state="conflict";collision.error="Different mixes share one ID. Both copies were kept.";
                    dirty=true;continue;
                }
                TransferRecord row;
                if(journal.rows.TryGetValue(rec.file,out row)&&row.state!="complete"){journal.Finish(row);dirty=true;}
                if(journal.restoring.Remove(rec.file)){journal.online.Remove(rec.file);dirty=true;}
                if(journal.online.ContainsKey(rec.file)){
                    // An online-only request must never remove a new, unsent recording.
                    if(HomeHash(path)!=rec.sha256)continue;
                    lock(libraryMove){File.Delete(path);File.Delete(path+".meta");checkedFiles.Remove(path);}
                    dirty=true;
                }else{
                    if(!File.Exists(path+".meta"))WriteMeta(path,rec);
                    copies[rec.sha256+rec.format]=path;
                }
            }else if(!journal.online.ContainsKey(rec.file)||journal.restoring.ContainsKey(rec.file)){
                pending.Add(rec);journal.Queue(rec,false);
            }
        }
        if(dirty||pending.Count>0)journal.Save(folder);
        foreach(var rec in pending){
            if(!current())throw new IOException("Signed out.");
            RequireNetwork(folder);
            var row=journal.rows[rec.file];
            if(row.retry>NowMs()&&row.retry<=NowMs()+300000)continue;
            string file=Path.Combine(folder,rec.file);
            row.state="active";row.updated=NowMs();row.error=null;row.retry=0;row.network=false;
            journal.Save(folder);
            try{
                if(row.upload){
                    if(rec.size>index.maximum){journal.Failed(row,"Mix exceeds the server file limit.");continue;}
                    string digest=CheckFile(file),source;
                    var prior=(index.partial??new Checkpoint[0]).FirstOrDefault(p=>p.file==rec.file&&p.size==rec.size&&p.sha256==digest&&p.done>0&&p.done<rec.size);
                    bool modern=index.transferVersion>=1;
                    row.resumed=row.done=modern&&prior!=null?prior.done:0;
                    sources.TryGetValue(digest+rec.format,out source);
                    bool reuse=modern&&source!=null&&row.done==0;
                    using(var input=File.OpenRead(file)){
                        input.Position=row.done;
                        while(row.done<rec.size){
                            RequireNetwork(folder);
                            long count=reuse?0:Math.Min(rec.size-row.done,modern?4194304L:rec.size);
                            var req=HomeRequest(origin,"items/"+rec.file,"PUT",token);
                            libraryRequest=req;
                            req.ContentType="application/octet-stream";req.ContentLength=count;
                            req.Headers["X-Drift-Meta"]=Convert.ToBase64String(Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(rec)));
                            req.Headers["X-Drift-SHA256"]=digest;
                            if(modern){
                                req.Headers["X-Drift-Size"]=rec.size.ToString();
                                req.Headers["X-Drift-Offset"]=row.done.ToString();
                                if(reuse)req.Headers["X-Drift-Source"]=source;
                            }
                            if(count>0)using(var output=req.GetRequestStream())TransferBytes(input,output,row.done,row.done+count,row,journal,folder,current);
                            using(var response=HomeResponse(req)){
                                if(response.StatusCode==HttpStatusCode.Created)sent++;
                                if(response.StatusCode==HttpStatusCode.Accepted&&count>0&&row.done+count<rec.size){
                                    row.done+=count;row.updated=NowMs();journal.Save(folder);continue;
                                }
                                if(response.StatusCode!=HttpStatusCode.OK&&response.StatusCode!=HttpStatusCode.Created)throw new IOException("Upload incomplete.");
                                break;
                            }
                        }
                    }
                    sources[digest+rec.format]=rec.file;copies[digest+rec.format]=file;
                }else{
                    var item=(HomeEntry)rec;
                    string temp=file+".download",source;
                    long start=File.Exists(temp)?new FileInfo(temp).Length:0;
                    if(start>rec.size){File.Delete(temp);start=0;}
                    row.resumed=row.done=start;
                    if(new DriveInfo(Path.GetPathRoot(folder)).AvailableFreeSpace<rec.size-start+16777216){
                        journal.Failed(row,"Not enough storage on this device.");continue;
                    }
                    if(start==0&&copies.TryGetValue(item.sha256+rec.format,out source))File.Copy(source,temp,true);
                    else if(start<rec.size){
                        var req=HomeRequest(origin,"items/"+rec.file,"GET",token);
                        libraryRequest=req;
                        if(start>0&&index.transferVersion>=1)req.AddRange(start);
                        using(var res=HomeResponse(req)){
                            if(res.StatusCode==HttpStatusCode.OK)row.resumed=row.done=start=0;
                            else if(res.StatusCode!=HttpStatusCode.PartialContent||res.Headers["Content-Range"]!="bytes "+start+"-"+(rec.size-1)+"/"+rec.size)throw new IOException("Invalid transfer range.");
                            if(res.ContentLength!=rec.size-start)throw new IOException("Size mismatch.");
                            using(var f=new FileStream(temp,start>0?FileMode.Append:FileMode.Create,FileAccess.Write))
                                TransferBytes(res.GetResponseStream(),f,start,rec.size,row,journal,folder,current);
                        }
                    }
                    if(!current())throw new IOException("Signed out.");
                    if(HomeHash(temp)!=item.sha256){
                        File.Delete(temp);row.done=0;journal.Failed(row,"Checksum mismatch. Download will restart.");continue;
                    }
                    lock(libraryMove){
                        if(!File.Exists(file)){File.Move(temp,file);if(!File.Exists(file+".meta"))WriteMeta(file,rec);received++;}
                        else if(CheckFile(file)!=item.sha256)throw new IOException("Different mixes share one ID. Both copies were kept.");
                        else Delete(temp);
                    }
                    journal.restoring.Remove(rec.file);journal.online.Remove(rec.file);
                    copies[item.sha256+rec.format]=file;
                }
                journal.Finish(row);
            }catch(WebException e){
                var res=e.Response as HttpWebResponse;
                int code=res==null?0:(int)res.StatusCode;
                journal.Failed(row,code==413||code==507?"Server storage limit reached.":code==409?"Recording changed or busy.":
                    code==401?"Renewing your sign-in.":code==503?"Service temporarily unavailable.":"Connection interrupted.",code==0);
                if(code==413||code==507||code==409){res.Dispose();continue;}
                throw;
            }catch(IOException){
                if(!row.upload&&File.Exists(file+".download"))row.done=new FileInfo(file+".download").Length;
                journal.Failed(row,WifiPaused(folder)?"Waiting for Wi-Fi.":"Transfer interrupted. Check storage and connection.",true);
                throw;
            }finally{libraryRequest=null;journal.Save(folder);}
        }
        if(current()&&journal.rows.Values.All(r=>r.state=="complete")){
            journal.lastMedia=NowMs();journal.Save(folder);
        }
        return "Synced · "+received+" received · "+sent+" sent";
    }
}
