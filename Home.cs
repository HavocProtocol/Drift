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
    class HomeIndex { public HomeEntry[] items{get;set;} public long maximum{get;set;} }
    class HomeSession { public string session{get;set;} }
    static HttpWebRequest HomeRequest(string origin,string route,string method,string credential){
        var req=(HttpWebRequest)WebRequest.Create(origin+"/v1/"+route);
        req.Method=method;req.UserAgent="Drift/2.0";
        req.AllowAutoRedirect=false;req.AllowWriteStreamBuffering=false;
        req.Timeout=route=="session"?15000:45000;req.ReadWriteTimeout=route=="session"?15000:60000;
        req.Headers[HttpRequestHeader.Authorization]="Bearer "+credential;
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
    async Task<string> HomeAction(bool sync){
        if(homeWorking)throw new IOException("Drift Home is already syncing.");
        if(HomeOrigin==null||homeBearer==null||identity==null)throw new IOException("Sign in with Discord first.");
        if(sync&&listener!=null)throw new IOException("Turn off local sync before syncing with Drift Home.");
        var bearer=homeBearer;
        string folder=sync?Vault():null;
        // Account-only registration has no files to protect and must not block logout.
        if(sync)homeWorking=true;
        try{
            return await Task.Run(()=>RunHome(HomeOrigin,bearer,folder,()=>homeBearer==bearer));
        }catch(WebException ex){
            using(var response=ex.Response as HttpWebResponse){
                int status=response==null?0:(int)response.StatusCode;
                if(status==401)throw new IOException("Your session expired. Sign out and sign in again.");
                if(status==413||status==507)throw new IOException("Drift Home storage or file limit reached.");
                if(status==409)throw new IOException("Another transfer or a conflicting recording prevented sync.");
                throw new IOException("Cannot reach Drift Home. Check the server and try again.");
            }
        }finally{if(sync)homeWorking=false;}
    }
    static string RunHome(string origin,string credential,string folder,Func<bool> current){
        var session=HomeJson<HomeSession>(HomeRequest(origin,"session","POST",credential));
        if(session==null||!Regex.IsMatch(session.session??"",@"\A[a-zA-Z0-9_-]{43}\z"))throw new IOException("Invalid Drift Home response.");
        string token=session.session;
        try{
            if(folder==null)return "Account linked to Drift Home.";
            var index=HomeJson<HomeIndex>(HomeRequest(origin,"items","GET",token));
            var local=ReadList(folder);
            int sent=0,received=0;
            var remote=new HashSet<string>();
            foreach(var rec in index.items){
                rec.Validate();
                if(!Regex.IsMatch(rec.sha256??"",@"\A[0-9a-f]{64}\z")||!remote.Add(rec.file))throw new IOException("Invalid server index.");
                if(!current())throw new IOException("Signed out.");
                var file=Path.Combine(folder,rec.file);
                if(File.Exists(file)){
                    if(new FileInfo(file).Length!=rec.size||HomeHash(file)!=rec.sha256)throw new IOException("Different mixes share one ID. Both copies were kept.");
                    if(!File.Exists(file+".meta"))WriteMeta(file,rec);
                    continue;
                }
                if(new DriveInfo(Path.GetPathRoot(folder)).AvailableFreeSpace<rec.size+16777216)throw new IOException("Not enough storage.");
                string temp=Path.Combine(folder,TempName(".download"));
                try{
                    using(var res=HomeResponse(HomeRequest(origin,"items/"+rec.file,"GET",token))){
                        if(res.ContentLength!=rec.size)throw new IOException("Size mismatch.");
                        using(var f=new FileStream(temp,FileMode.CreateNew,FileAccess.Write))PipeBytes(res.GetResponseStream(),f,rec.size);
                    }
                    if(!current()||HomeHash(temp)!=rec.sha256)throw new IOException("Transfer interrupted or corrupt.");
                    File.Move(temp,file); WriteMeta(file,rec); received++;
                }finally{Delete(temp);}
            }
            foreach(var rec in local){
                if(remote.Contains(rec.file))continue;
                if(!current())throw new IOException("Signed out.");
                if(rec.size>index.maximum)throw new IOException("A mix exceeds the Drift Home file limit.");
                var file=Path.Combine(folder,rec.file);
                var req=HomeRequest(origin,"items/"+rec.file,"PUT",token);
                req.ContentType="application/octet-stream";req.ContentLength=rec.size;
                req.Headers["X-Drift-Meta"]=Convert.ToBase64String(Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(rec)));
                req.Headers["X-Drift-SHA256"]=HomeHash(file);
                using(var input=File.OpenRead(file))using(var output=req.GetRequestStream())PipeBytes(input,output,rec.size);
                using(var response=HomeResponse(req))if(response.StatusCode==HttpStatusCode.Created)sent++;
            }
            return "Synced · "+received+" received · "+sent+" sent";
        }finally{try{using(var res=HomeResponse(HomeRequest(origin,"session","DELETE",token))){} }catch(WebException ex){if(ex.Response!=null)ex.Response.Close();}catch(IOException){}}
    }
}
