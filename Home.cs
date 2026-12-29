using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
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
    bool homeWorking;
    class HomeEntry : Entry { public string sha256{get;set;} }
    class HomeIndex { public HomeEntry[] items{get;set;} public HomeEntry[] deleted{get;set;} public long maximum{get;set;} }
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
    void TransferBytes(Stream input,Stream output,long length,bool upload){
        var buffer=new byte[65536];long done=0;
        var clock=System.Diagnostics.Stopwatch.StartNew();
        while(done<length){
            int n=input.Read(buffer,0,(int)Math.Min(length-done,buffer.Length));
            if(n<=0)throw new EndOfStreamException();
            output.Write(buffer,0,n);done+=n;
            if(done==n||done==length||clock.ElapsedMilliseconds>=300){
                long count=done;
                if(IsHandleCreated&&!closing)BeginInvoke((Action)(()=>Send(new{command="transfer",upload,done=count,length})));
                clock.Restart();
            }
        }
    }
    async Task<object> HomeAction(bool sync,string change=null,string device=null){
        if(homeWorking)throw new IOException("Drift Home is already syncing.");
        if(HomeOrigin==null||homeBearer==null||identity==null)throw new IOException("Sign in with Discord first.");
        homeWorking=true;
        try{
            await RenewLogin();
            var bearer=homeBearer;
            string folder=sync?Vault():null;
            if(change!=null){
                bool studio=change.StartsWith("#",StringComparison.Ordinal);
                if(change.Length>(studio?264001:6000)||!Regex.IsMatch(device??"",@"\A[a-f0-9]{32}\z"))throw new IOException("Invalid library action.");
                homeDevice=device;
                return await Task.Run(()=>{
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
        }finally{homeWorking=false;}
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
        var index=HomeJson<HomeIndex>(HomeRequest(origin,"items","GET",token));
        var removed=new HashSet<string>();
        foreach(var old in index.deleted??new HomeEntry[0]){
            if(!Entry.Valid(old.file)||!Regex.IsMatch(old.sha256??"",@"\A[a-f0-9]{64}\z")||!current())throw new IOException("Invalid removal.");
            removed.Add(old.file);
            var path=Path.Combine(folder,old.file);
            lock(libraryMove){
                if(File.Exists(path)&&HomeHash(path)==old.sha256){File.Delete(path);File.Delete(path+".meta");checkedFiles.Remove(path);}
            }
        }
        var local=ReadList(folder);
        int sent=0,received=0;
        var remote=new HashSet<string>();
        foreach(var rec in index.items){
            rec.Validate();
            if(!Regex.IsMatch(rec.sha256??"",@"\A[0-9a-f]{64}\z")||!remote.Add(rec.file))throw new IOException("Invalid server index.");
        }
        bool tooLarge=false;
        foreach(var rec in local){
            if(remote.Contains(rec.file)||removed.Contains(rec.file))continue;
            if(!current())throw new IOException("Signed out.");
            if(rec.size>index.maximum){tooLarge=true;continue;}
            var file=Path.Combine(folder,rec.file);
            var req=HomeRequest(origin,"items/"+rec.file,"PUT",token);
            req.ContentType="application/octet-stream";req.ContentLength=rec.size;
            req.Headers["X-Drift-Meta"]=Convert.ToBase64String(Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(rec)));
            req.Headers["X-Drift-SHA256"]=CheckFile(file);
            using(var input=File.OpenRead(file))using(var output=req.GetRequestStream())TransferBytes(input,output,rec.size,true);
            using(var response=HomeResponse(req))if(response.StatusCode==HttpStatusCode.Created)sent++;
        }
        foreach(var rec in index.items){
            if(!current())throw new IOException("Signed out.");
            var file=Path.Combine(folder,rec.file);
            if(File.Exists(file)){
                if(new FileInfo(file).Length!=rec.size||CheckFile(file)!=rec.sha256)throw new IOException("Different mixes share one ID. Both copies were kept.");
                if(!File.Exists(file+".meta"))WriteMeta(file,rec);
                continue;
            }
            if(new DriveInfo(Path.GetPathRoot(folder)).AvailableFreeSpace<rec.size+16777216)throw new IOException("Not enough storage.");
            string temp=Path.Combine(folder,TempName(".download"));
            try{
                using(var res=HomeResponse(HomeRequest(origin,"items/"+rec.file,"GET",token))){
                    if(res.ContentLength!=rec.size)throw new IOException("Size mismatch.");
                    using(var f=new FileStream(temp,FileMode.CreateNew,FileAccess.Write))TransferBytes(res.GetResponseStream(),f,rec.size,false);
                }
                if(!current()||HomeHash(temp)!=rec.sha256)throw new IOException("Transfer interrupted or corrupt.");
                lock(libraryMove){
                    if(!File.Exists(file)){File.Move(temp,file);WriteMeta(file,rec);received++;}
                    else if(CheckFile(file)!=rec.sha256)throw new IOException("Different mixes share one ID. Both copies were kept.");
                }
            }finally{Delete(temp);}
        }
        if(tooLarge)throw new IOException("A mix exceeds the Drift Home file limit.");
        return "Synced · "+received+" received · "+sent+" sent";
    }
}
