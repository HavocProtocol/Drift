using System;
using System.IO;
using System.Diagnostics;
using System.Security.Cryptography;
[assembly:System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

static class UpdateTest {
    static void Assert(bool condition){if(!condition)throw new Exception("Update assertion failed");}
    static void Reject(Action test){
        try{test();}catch(InvalidDataException){return;}
        throw new Exception("Expected update rejection");
    }
    public static void Main(string[] args){
        var manifest=File.ReadAllBytes(args[0]);
        var release=Updates.Parse(manifest);
        var old=new Version("2.0.0.0");
        Assert(release.IsNewer(old) && !release.IsNewer(release.Version) && !release.IsNewer(new Version("22.0.0.0")));
        manifest[9]^=1;
        Reject(()=>Updates.Parse(manifest));
        using(var exe=File.OpenRead(args[1]))Updates.Verify(exe,release);
        using(var wrong=new MemoryStream(new byte[release.Length]))Reject(()=>Updates.Verify(wrong,release));
        var dir=Path.Combine(Path.GetTempPath(),"DriftUpdateTest-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        var path=Path.Combine(dir,"Drift.exe");
        var staging=path+".part";
        try{
            File.WriteAllText(path,"original");
            File.Copy(args[1],staging);
            bool failed=false;
            try{Updates.ReplaceAndStart(path,staging,release,()=>{throw new IOException("Test rollback");});}
            catch(IOException e){if(e.Message!="Test rollback")throw;failed=true;}
            Assert(failed && File.ReadAllText(path)=="original" && !File.Exists(staging));
            File.Copy(Path.Combine(Environment.SystemDirectory,"ping.exe"),path,true);
            File.Copy(args[1],staging);
            bool started=false;
            using(var running=Process.Start(new ProcessStartInfo(path,"127.0.0.1 -n 6"){UseShellExecute=false,CreateNoWindow=true})){
                try{
                    Updates.ReplaceAndStart(path,staging,release,()=>{started=!running.HasExited;});
                }finally{running.WaitForExit(10000);}
            }
            using(var file=File.OpenRead(path))Updates.Verify(file,release);
            Assert(started);
            Console.WriteLine("Windows signed record, version ordering, file integrity, replacement and rollback passed");
            if(args.Length>2){
                // This harness has version zero and runs from the isolated test directory.
                // Download the offer through the real client without installing or running it.
                var client=new Updates();
                try{
                    client.Check();
                    client.Download(release.Version.ToString(3)).GetAwaiter().GetResult();
                    Console.WriteLine("Windows verified live GitHub metadata and EXE download");
                }finally{client.Cancel();}
            }
        }finally{Directory.Delete(dir,true);}
    }
}
