using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

// Only a signed release record can supply the version and hashes. Neither the
// WebView nor the record can provide a URL, a local path or a command line.
sealed class Updates {
    const string Releases="https://github.com/HavocProtocol/Drift/releases/";
    const int MaxBytes=256*1024*1024;
    static readonly Version Current=Assembly.GetExecutingAssembly().GetName().Version;
    internal sealed class Release {
        internal Version Version;
        internal int Length;
        internal string Sha;
        internal bool IsNewer(Version installed){return Version.CompareTo(installed)>0;}
    }
    Release offer;
    string staged;
    volatile bool canceled;
    int busy;
    volatile HttpWebRequest pending;

    internal static Release Parse(byte[] data){
        string text=Encoding.ASCII.GetString(data);
        string[] lines=text.Split('\n');
        if(lines.Length!=8 || lines[0]!="Drift-v1" || data.Length>4096)
            throw new InvalidDataException();
        using(var source=new StreamReader(typeof(Updates).Assembly.GetManifestResourceStream("Drift.UpdateKey")))
        using(var rsa=new RSACryptoServiceProvider(new CspParameters(24))){
            rsa.PersistKeyInCsp=false;
            rsa.ImportParameters(new RSAParameters{Modulus=Convert.FromBase64String(source.ReadToEnd()),Exponent=new byte[]{1,0,1}});
            byte[] body=Encoding.ASCII.GetBytes(text.Substring(0,text.LastIndexOf('\n')+1));
            if(!rsa.VerifyData(body,"SHA256",Convert.FromBase64String(lines[7])))
                throw new InvalidDataException();
        }
        if(!Regex.IsMatch(lines[1],@"^\d{1,4}\.\d{1,4}\.\d{1,4}$") || int.Parse(lines[2])<1)
            throw new InvalidDataException();
        for(int i=3;i<=5;i+=2){
            int size=int.Parse(lines[i]);
            if(size<1 || size>MaxBytes || !Regex.IsMatch(lines[i+1],"^[a-f0-9]{64}$"))
                throw new InvalidDataException();
        }
        return new Release{Version=new Version(lines[1]+".0"),Length=int.Parse(lines[3]),Sha=lines[4]};
    }

    void Fetch(string url,Stream output,int limit){
        var uri=new Uri(url);
        var timer=Stopwatch.StartNew();
        for(int hop=0;hop<6;hop++){
            if(uri.Scheme!="https" || !uri.IsDefaultPort || uri.UserInfo!="" ||
              (uri.Host!="github.com" && uri.Host!="release-assets.githubusercontent.com" && uri.Host!="objects.githubusercontent.com"))
                throw new InvalidDataException();
            var req=(HttpWebRequest)WebRequest.Create(uri);
            req.AllowAutoRedirect=false;req.UserAgent="Drift/"+Current.ToString(3);
            req.Timeout=req.ReadWriteTimeout=15000;
            pending=req;
            if(canceled)throw new OperationCanceledException();
            using(var response=(HttpWebResponse)req.GetResponse()){
                if((int)response.StatusCode>=300 && (int)response.StatusCode<400){
                    uri=new Uri(uri,response.Headers["Location"]);continue;
                }
                if(response.StatusCode!=HttpStatusCode.OK || response.ContentLength>limit)
                    throw new InvalidDataException();
                using(var input=response.GetResponseStream()){
                    var buffer=new byte[65536];
                    int count,total=0;
                    while((count=input.Read(buffer,0,buffer.Length))>0){
                        total+=count;
                        if(canceled || total>limit || timer.Elapsed.TotalMinutes>15)throw new InvalidDataException();
                        output.Write(buffer,0,count);
                    }
                }
                return;
            }
        }
        throw new InvalidDataException();
    }

    internal object Check(){
#if TEST || PREVIEW
        return new {disabled=true};
#else
        if(Interlocked.Exchange(ref busy,1)!=0)throw new IOException("An update is already in progress.");
        try{
            using(var bytes=new MemoryStream()){
                Fetch(Releases+"latest/download/Drift.update",bytes,4096);
                Release r=Parse(bytes.ToArray());
                offer=r.IsNewer(Current)?r:null;
                return new {version=offer==null?null:r.Version.ToString(3),size=r.Length};
            }
        }catch{throw new IOException("Couldn’t verify the latest GitHub release. Check your connection and try again.");}
        finally{pending=null;Interlocked.Exchange(ref busy,0);}
#endif
    }

    internal static void Verify(Stream input,Release r){
        input.Position=0;
        using(var sha=SHA256.Create()){
            if(input.Length!=r.Length || BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant()!=r.Sha)
                throw new InvalidDataException("The update didn’t match the signed release.");
        }
    }
    internal async Task Download(string version){
        if(Interlocked.Exchange(ref busy,1)!=0)throw new IOException("An update is already in progress.");
        try{
            var r=offer;
            if(r==null || version!=r.Version.ToString(3))throw new InvalidDataException();
            staged=Application.ExecutablePath+"."+Guid.NewGuid().ToString("N")+".part";
            await Task.Run(()=>{
                using(var file=new FileStream(staged,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)){
                    for(int attempt=0;;attempt++){
                        try{
                            Fetch(Releases+"download/v"+version+"/Drift.exe",file,r.Length);
                            if(file.Length!=r.Length)throw new EndOfStreamException();
                            break;
                        }catch(Exception ex){
                            if(canceled||attempt!=0||!(ex is WebException||ex is IOException))throw;
                            file.SetLength(0);file.Position=0;
                            System.Threading.Thread.Sleep(1200);
                        }
                    }
                    file.Flush(true);Verify(file,r);
                }
                if(!r.Version.Equals(AssemblyName.GetAssemblyName(staged).Version))throw new InvalidDataException();
            });
        }catch(UnauthorizedAccessException){
            Clear();throw new IOException("Move Drift.exe to a writable folder and try again.");
        }catch{
            Clear();throw new IOException("The update couldn’t be downloaded or verified. Please try again.");
        }finally{pending=null;}
    }
    void Clear(){
        try{if(staged!=null)File.Delete(staged);}catch{}
        staged=null;Interlocked.Exchange(ref busy,0);
    }
    internal void Cancel(){
        canceled=true;
        var req=pending;if(req!=null)req.Abort();
        try{if(staged!=null)File.Delete(staged);}catch{}
    }
    // Replace on the same volume, retaining the last working EXE for recovery.
    internal static void ReplaceAndStart(string path,string file,Release r,Action launch){
        string backup=path+"."+Guid.NewGuid().ToString("N")+".previous";
        // ReplaceFile needs write access to the staging file. Close our handle
        // for the rename, then verify the installed bytes under a read lock.
        using(var input=File.OpenRead(file))Verify(input,r);
        File.Replace(file,path,backup);
        try{
            using(var installed=File.OpenRead(path)){
                Verify(installed,r);
                launch();
            }
        }catch{File.Replace(backup,path,null);throw;}
    }
    internal void Restart(){
        try{
            string path=Application.ExecutablePath;
            ReplaceAndStart(path,staged,offer,()=>{
                var start=new ProcessStartInfo(path,"--after-update "+Process.GetCurrentProcess().Id);
                start.UseShellExecute=false;
                start.WorkingDirectory=Path.GetDirectoryName(path);
                using(var child=Process.Start(start)){if(child==null)throw new IOException();}
            });
        }catch{
            Clear();throw new IOException("Drift couldn’t install the update. Close other copies and check folder permissions.");
        }
    }
    internal static void WaitForRestart(string[] args){
        int pid;
        if(args.Length==2 && args[0]=="--after-update" && int.TryParse(args[1],out pid)){
            try{using(var parent=Process.GetProcessById(pid))parent.WaitForExit(15000);}
            catch(ArgumentException){}
        }
    }
}
