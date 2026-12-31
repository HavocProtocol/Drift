using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Pipes;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:AssemblyTitle("Drift")]
[assembly:AssemblyDescription("Drift audio and video remix studio")]
[assembly:AssemblyProduct("Drift")]
[assembly:AssemblyVersion("2.9.1.0")]
// build.ps1 invokes csc directly. Without an explicit target, HTTPS uses legacy TLS defaults.
[assembly:System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8")]

static class App {
    public static string Home, Root;
    [STAThread] static void Main(string[] args) {
        try {
            Updates.WaitForRestart(args);
#if TEST
            Home=Path.Combine(Environment.CurrentDirectory,"qa-runtime");
#elif PREVIEW
            Home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Drift-Preview-2.6");
#else
            Home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Drift");
#endif
            Directory.CreateDirectory(Home);
            var asm=Assembly.GetExecutingAssembly();
            Root=Path.Combine(Home,"app-"+asm.ManifestModule.ModuleVersionId.ToString("N").Substring(0,12));
            if(!Directory.Exists(Root)) {
                string tmp=Root+"-"+Guid.NewGuid().ToString("N");
                using(var pack=new ZipArchive(asm.GetManifestResourceStream("Drift.zip"),ZipArchiveMode.Read))
                    pack.ExtractToDirectory(tmp);
                try { Directory.Move(tmp,Root); }
                catch(IOException){ if(!Directory.Exists(Root))throw;Directory.Delete(tmp,true); }
            }
            AppDomain.CurrentDomain.AssemblyResolve+=(s,e)=>{
                var n=new AssemblyName(e.Name).Name;
                if(n!="Microsoft.Web.WebView2.Core"&&n!="Microsoft.Web.WebView2.WinForms")return null;
                return Assembly.LoadFrom(Path.Combine(Root,n+".dll"));
            };
            Run();
        }catch(Exception ex){Error(ex);}
    }
    public static void Error(Exception ex){
#if TEST
        File.AppendAllText("native.log",ex.ToString());
#else
        MessageBox.Show("Drift could not start.\r\n"+ex.GetBaseException().Message,"Drift",MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
    }
    [MethodImpl(MethodImplOptions.NoInlining)] static void Run(){
        CoreWebView2Environment.SetLoaderDllFolderPath(Root);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Studio());
    }
}

class MessageData {
    public string email {get;set;} public string password {get;set;} public string client {get;set;}
    public string file {get;set;} public string codec {get;set;} public bool create {get;set;}
    public bool enabled {get;set;} public bool inside {get;set;}
    public int id {get;set;}
    public string op {get;set;}
    public string name {get;set;}
    public string format {get;set;}
    public string data {get;set;}
    public int byteCount {get;set;}
    public int key {get;set;}
    public int visual {get;set;}
    public int height {get;set;}
    public int fps {get;set;}
    public int totalFrames {get;set;}
    public int endFrame {get;set;}
    public int audioKbps {get;set;}
    public int videoKbps {get;set;}
    public double seconds {get;set;}
    public int fromMs {get;set;}
    public int spanMs {get;set;}
    public bool spectrum {get;set;}
}
partial class Studio:Form {
    readonly WebView2 view=new WebView2();
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=8388608};
    readonly string session=Path.Combine(Path.GetTempPath(),"Drift-"+Guid.NewGuid().ToString("N"));
    readonly List<string> paths=new List<string>();
    const string Origin="https://drift.local/";
    readonly string[] audioExt=".mp3 .wav .flac .m4a .aac .ogg .opus .wma .aiff .aif .mp4 .webm .mkv .mov .m4v .mka .amr .3gp .alac .wv .m4b".Split(' ');
    string currentWav,picture,target,kind,completed,part,pcmPath;
    FileStream pcm;
    volatile Process encoder;
    volatile bool aborted;
    bool closing,ready;
    readonly Updates updates=new Updates();
    int edge;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int a,ref int v,int size);
    [DllImport("user32.dll")] static extern uint GetDpiForSystem();
    public Studio(){
        Directory.CreateDirectory(session);
        Text="Drift";BackColor=Color.FromArgb(14,14,19);
#if PREVIEW
        Text="Drift Preview";
#endif
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition=FormStartPosition.CenterScreen;AutoScaleMode=AutoScaleMode.None;
        double ratio=GetDpiForSystem()/96.0;
        var area=Screen.PrimaryScreen.WorkingArea;
        edge=Math.Max(4,(int)Math.Round(5*ratio));
        MinimumSize=new Size((int)(900*ratio)+2*edge,(int)(600*ratio)+2*edge);
        Size=new Size(Math.Min(area.Width,(int)(1390*ratio)),Math.Min(area.Height,(int)(865*ratio)));
        view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;view.AllowExternalDrop=true;
        Padding=new Padding(edge);
        Controls.Add(view);InitTray();
#if !TEST
        var check=new System.Windows.Forms.Timer(){Interval=45000};
        check.Tick+=(s,e)=>{if(!closing&&(!Visible||WindowState==FormWindowState.Minimized)&&homeBearer!=null&&!homeWorking)Send(new{command="background"});};
        check.Start();FormClosed+=(s,e)=>check.Dispose();
        System.Net.NetworkInformation.NetworkAddressChangedEventHandler networkChanged=(s,e)=>{
            if(closing||!IsHandleCreated)return;
            var activeRequest=libraryRequest;
            if(activeRequest!=null)activeRequest.Abort();
            try{BeginInvoke((Action)(()=>{
                if(ready&&!closing&&view.CoreWebView2!=null)view.CoreWebView2.ExecuteScriptAsync("window.driftNetworkChanged?.()");
            }));}catch(InvalidOperationException){}
        };
        System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged+=networkChanged;
        FormClosed+=(s,e)=>System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged-=networkChanged;
#endif
        int dark=1;DwmSetWindowAttribute(Handle,20,ref dark,4);
        Shown+=async (s,e)=>{try{await OpenWeb();}catch(Exception ex){App.Error(ex);Close();}};
        Resize+=(s,e)=>{
            if(WindowState==FormWindowState.Minimized){ if(hideToTray&&!closing)BeginInvoke((Action)Hide);return; }
            bool max=WindowState==FormWindowState.Maximized;
            Padding=new Padding(max||isMini?0:edge);
            if(ready)Send(new{maximized=max});
        };
        FormClosing+=(s,e)=>{
            if(target!=null&&MessageBox.Show(this,"Cancel the current export and close Drift?","Drift",
               MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){e.Cancel=true;return;}
            closing=true;StopPresence();updates.Cancel();StopHub();tray.Visible=false;tray.Dispose();Abort();
        };
        FormClosed+=(s,e)=>{view.Dispose();if(mediaBuffer!=null)mediaBuffer.Dispose();try{Directory.Delete(session,true);}catch{}};
    }
    protected override void WndProc(ref Message m){
        if(isMini&&m.Msg==0xA3){m.Result=IntPtr.Zero;return;}
        if(m.Msg==0x83&&m.WParam!=IntPtr.Zero){
            if(WindowState==FormWindowState.Maximized){
                var r=Screen.FromHandle(m.HWnd).WorkingArea;
                Marshal.WriteInt32(m.LParam,0,r.Left);Marshal.WriteInt32(m.LParam,4,r.Top);
                Marshal.WriteInt32(m.LParam,8,r.Right);Marshal.WriteInt32(m.LParam,12,r.Bottom);
            }
            m.Result=IntPtr.Zero;return;
        }
        if(m.Msg==0x84&&WindowState==FormWindowState.Normal&&!isMini){
            var p=PointToClient(new Point((int)m.LParam));int d=edge+1;
            int x=p.X<d?0:p.X>=ClientSize.Width-d?2:1,y=p.Y<d?0:p.Y>=ClientSize.Height-d?2:1;
            int[] zones={13,12,14,10,1,11,16,15,17};m.Result=(IntPtr)zones[x+3*y];return;
        }
        base.WndProc(ref m);
    }
    async Task OpenWeb(){
        #if TEST
        // Verify a cold install with the bundled bytes before allocating the
        // browser processes. Keep startup pressure out of playback timings.
        var cold=Stopwatch.StartNew();
        await Task.Run(()=>BundledFFmpeg());
        File.AppendAllText("encoder-test.log","Encoder ready in "+cold.ElapsedMilliseconds+" ms\n");
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Environment.CurrentDirectory,"qa-profile"),new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --mute-audio"));
#else
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(App.Home,"Studio"),new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required"));
#endif
        await view.EnsureCoreWebView2Async(env);
        var web=view.CoreWebView2;
        foreach(string f in Directory.GetFiles(Path.Combine(App.Root,"ui"))) File.Copy(f,Path.Combine(session,Path.GetFileName(f)));
        web.SetVirtualHostNameToFolderMapping("drift.local",session,CoreWebView2HostResourceAccessKind.Deny);
        var settings=web.Settings;
        settings.AreDevToolsEnabled=false;settings.AreDefaultContextMenusEnabled=false;
        settings.IsStatusBarEnabled=false;settings.IsZoomControlEnabled=false;
        settings.AreBrowserAcceleratorKeysEnabled=false;settings.IsNonClientRegionSupportEnabled=true;
        web.NavigationStarting+=(s,e)=>{if(e.Uri!=Origin+"index.html")e.Cancel=true;};
        web.NewWindowRequested+=(s,e)=>e.Handled=true;
        web.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
        web.WebMessageReceived+=OnMessage;
#if !TEST
        DateTime lastFailure=DateTime.MinValue;
        web.ProcessFailed+=(s,e)=>{
            if(closing||e.ProcessFailedKind!=CoreWebView2ProcessFailedKind.RenderProcessExited)return;
            Abort();
            if(mediaBuffer!=null){mediaBuffer.Dispose();mediaBuffer=null;mediaScratch=null;}
            if((DateTime.UtcNow-lastFailure).TotalSeconds<60&&MessageBox.Show(this,
                "Drift stopped twice. Try reopening the last saved session?","Drift",MessageBoxButtons.YesNo)!=DialogResult.Yes){
                Close();return;
            }
            lastFailure=DateTime.UtcNow;
            web.Reload();
        };
#endif
#if TEST
        web.NavigationCompleted+=async (s,e)=>{try{await SelfTest();}catch(Exception ex){App.Error(ex);Abort();Close();}};
#endif
        web.Navigate(Origin+"index.html");ready=true;
    }
    void Send(object o){if(!closing&&view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(o));}
    string Expose(string path){
        return Origin+Path.GetFileName(path);
    }
    // Resolve on the media worker, never while opening the studio. Share one validated
    // encoder between builds, outside the directory served by WebView2.
    const string EncoderHash="ed8f66cb877087a96f5bbb40a2944f0e764f2ad8870d5cb647360d912e62bc07";
    static readonly object encoderGate=new object();
    static DateTime verifiedEncoderWrite;
    static bool EncoderMatches(string path){
        if(!File.Exists(path))return false;
        using(var stream=File.OpenRead(path))
        using(var sha=System.Security.Cryptography.SHA256.Create())
            return Hex(sha.ComputeHash(stream))==EncoderHash;
    }
    static string BundledFFmpeg(){
        lock(encoderGate){
            string folder=Path.Combine(App.Home,"encoders","ffmpeg-"+EncoderHash.Substring(0,16));
            string exe=Path.Combine(folder,"ffmpeg.exe");
            try{
                var file=new FileInfo(exe);
                if(file.Exists && verifiedEncoderWrite!=default(DateTime) && file.LastWriteTimeUtc==verifiedEncoderWrite)return exe;
                if(!EncoderMatches(exe)){
                    Directory.CreateDirectory(folder);
                    using(var zip=new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("Drift.FFmpeg.zip"),ZipArchiveMode.Read)){
                        foreach(string name in new[]{"LICENSE","README.txt","ffmpeg.exe"}){
                            var path=Path.Combine(folder,name);
                            string tmp=Path.Combine(folder,TempName(".tmp"));
                            try{
                                zip.GetEntry(name).ExtractToFile(tmp);
                                if(name=="ffmpeg.exe"&&!EncoderMatches(tmp))throw new InvalidDataException("The bundled encoder failed its integrity check. Get a new copy of Drift.");
                                // A second instance can finish unpacking while we are writing.
                                try{
                                    if(File.Exists(path))File.Replace(tmp,path,null);
                                    else File.Move(tmp,path);
                                }catch(IOException){
                                    if(name=="ffmpeg.exe"?!EncoderMatches(path):!File.Exists(path))throw;
                                }
                            }finally{Delete(tmp);}
                        }
                    }
                }
                verifiedEncoderWrite=File.GetLastWriteTimeUtc(exe);
                return exe;
            }catch(UnauthorizedAccessException){
                throw new IOException("Windows blocked Drift from unpacking its media encoder. Check access to the local Drift folder.");
            }catch(IOException){
                throw new IOException("Drift could not prepare its media encoder. Check free disk space and access to the local Drift folder, then retry.");
            }
        }
    }
    static string Quote(string s){return "\""+s.Replace("\"","")+"\"";}
    static void Delete(string s){if(s!=null)try{File.Delete(s);}catch{}}
    static string TempName(string ext){return Guid.NewGuid().ToString("N")+"."+ext;}
    string RunFF(string args,double seconds){
        var ffmpeg=BundledFFmpeg();
        var start=new ProcessStartInfo(ffmpeg,"-hide_banner -loglevel error -nostdin -n -progress pipe:1 "+args);
        start.CreateNoWindow=true;start.UseShellExecute=false;start.RedirectStandardError=true;start.RedirectStandardOutput=true;
        start.WorkingDirectory=session;
        using(var p=new Process{StartInfo=start}){
            p.Start();encoder=p;
            if(aborted||closing){try{p.Kill();}catch{}}
            var errors=p.StandardError.ReadToEndAsync();string line;
            while((line=p.StandardOutput.ReadLine())!=null){
                long n;
                if(seconds>0&&line.StartsWith("out_time_us=")&&long.TryParse(line.Substring(12),out n)&&!closing){
                    double f=Math.Min(1,Math.Max(0,n/1000000.0/seconds));
                    BeginInvoke((Action)(()=>Send(new{progress=f})));
                }
            }
            p.WaitForExit();encoder=null;
            var msg=errors.Result.Trim();
            if(aborted||closing)throw new Exception("Canceled.");
            if(p.ExitCode!=0)throw new Exception(msg.Length>0?msg.Substring(0,Math.Min(msg.Length,430)):"FFmpeg could not process this file.");
            return msg;
        }
    }
    object AddPaths(IEnumerable<string> files){
        var list=new List<object>();
        foreach(string src in files){
            string ext=Path.GetExtension(src).ToLowerInvariant();if(!audioExt.Contains(ext)||!File.Exists(src))continue;
            var pos=paths.Count;paths.Add(src);
            list.Add(new {key=pos,name=Path.GetFileNameWithoutExtension(src),format=ext.Substring(1).ToUpperInvariant()});
        }
        if(list.Count==0)throw new Exception("Drop a local audio file, such as MP3, WAV, M4A or FLAC.");
        return list;
    }
    string QueuePath {get{return Path.Combine(App.Home,"queue.bin");}}
    bool SaveQueue(string data){
        int[] order=json.Deserialize<int[]>(data);
        if(order.Length>50)return false;
        if(order.Length==0){File.Delete(QueuePath);return true;}
        string[] files=order.Select(k=>k>=0&&k<paths.Count?paths[k]:"").ToArray();
        byte[] encrypted=System.Security.Cryptography.ProtectedData.Protect(
            Encoding.UTF8.GetBytes(json.Serialize(files)),null,System.Security.Cryptography.DataProtectionScope.CurrentUser);
        Directory.CreateDirectory(App.Home);
        File.WriteAllBytes(QueuePath+".tmp",encrypted);
        if(File.Exists(QueuePath))File.Replace(QueuePath+".tmp",QueuePath,null);
        else File.Move(QueuePath+".tmp",QueuePath);
        return true;
    }
    object ReadQueue(){
        if(!File.Exists(QueuePath))return null;
        var data=System.Security.Cryptography.ProtectedData.Unprotect(
            File.ReadAllBytes(QueuePath),null,System.Security.Cryptography.DataProtectionScope.CurrentUser);
        var items=new List<object>();
        foreach(var file in json.Deserialize<string[]>(Encoding.UTF8.GetString(data)).Take(50)){
            object t=null;
            if(!String.IsNullOrEmpty(file)&&!file.StartsWith(@"\\")&&File.Exists(file))
                try{t=((List<object>)AddPaths(new[]{file}))[0];}catch{}
            items.Add(t);
        }
        return items;
    }
    object OpenTracks(){
        using(var dlg=new OpenFileDialog{Title="Open tracks",Multiselect=true,Filter="Audio and video|"+string.Join(";",audioExt.Select(x=>"*"+x))}){
            if(dlg.ShowDialog(this)==DialogResult.OK)return AddPaths(dlg.FileNames);
        }
        return null;
    }
    object FolderTracks(){
        using(var dlg=new FolderBrowserDialog{Description="Choose a folder containing the missing audio",ShowNewFolderButton=false}){
            if(dlg.ShowDialog(this)!=DialogResult.OK)return new object[0];
            var files=Directory.EnumerateFiles(dlg.SelectedPath)
                .Where(p=>audioExt.Contains(Path.GetExtension(p).ToLowerInvariant())&&
                    (File.GetAttributes(p)&(FileAttributes.ReparsePoint|FileAttributes.Hidden))==0).Take(50).ToArray();
            return files.Length==0?new object[0]:AddPaths(files);
        }
    }
    object Picture(bool video){
        using(var dlg=new OpenFileDialog{Title="Choose a visual",Filter=video?"MP4 video|*.mp4":"Images and GIFs|*.jpg;*.jpeg;*.png;*.webp;*.gif"}){
            if(dlg.ShowDialog(this)!=DialogResult.OK)return null;
            string ext=Path.GetExtension(dlg.FileName).ToLowerInvariant();
            if(video?ext!=".mp4":!new[]{".jpg",".jpeg",".png",".webp",".gif"}.Contains(ext))throw new Exception("Unsupported visual format.");
            var dest=Path.Combine(session,TempName(ext.Substring(1)));File.Copy(dlg.FileName,dest);
            picture=dest;return new {url=Expose(dest)};
        }
    }
    string projectPart,projectInput;
    async Task<object> ProjectFile(MessageData m){
        if(m.op=="readProject"){
            using(var d=new OpenFileDialog{Filter="Drift project|*.drift"}){
                if(d.ShowDialog(this)!=DialogResult.OK)return null;
                if(new FileInfo(d.FileName).Length>268435456)throw new IOException("Project exceeds 256 MB.");
                Delete(projectInput);projectInput=Path.Combine(session,TempName("bin"));
                await Task.Run(()=>File.Copy(d.FileName,projectInput));
                return Expose(projectInput);
            }
        }
        if(m.op=="startProject"){
            Delete(projectPart);projectPart=Path.Combine(session,TempName("bin"));
            using(File.Create(projectPart)){}return true;
        }
        if(projectPart==null)throw new IOException("No export in progress.");
        if(m.op=="projectPart"){
            byte[] bytes=Convert.FromBase64String(m.data);
            using(var f=new FileStream(projectPart,FileMode.Append)){
                if(f.Length+bytes.Length>268435456)throw new IOException("File exceeds 256 MB.");
                f.Write(bytes,0,bytes.Length);
            }
            return true;
        }
        string tmp=projectPart;projectPart=null;
        try{
            if(!new[]{"drift","srt","lrc","json"}.Contains(m.format))throw new IOException("Unsupported file type.");
            using(var d=new SaveFileDialog{FileName="Drift."+m.format,Filter="Drift|*."+m.format,OverwritePrompt=true}){
                if(d.ShowDialog(this)!=DialogResult.OK)return false;
                if(!Path.GetExtension(d.FileName).Equals("."+m.format,StringComparison.OrdinalIgnoreCase))throw new IOException("Keep the file extension.");
                await Task.Run(()=>File.Copy(tmp,d.FileName,true));return true;
            }
        }finally{Delete(tmp);}
    }
    object CreatorFile(MessageData m){
        if(m.op=="thumbnail"){
            byte[] jpeg=Convert.FromBase64String(m.data);
            if(jpeg.Length<4||jpeg.Length>2097152||jpeg[0]!=255||jpeg[1]!=216)throw new IOException("Invalid thumbnail.");
            using(var d=new SaveFileDialog{Title="Save thumbnail",Filter="JPEG|*.jpg",DefaultExt="jpg",FileName="Drift.jpg",OverwritePrompt=true}){
                if(d.ShowDialog(this)!=DialogResult.OK)return false;
                if(!Path.GetExtension(d.FileName).Equals(".jpg",StringComparison.OrdinalIgnoreCase))throw new IOException("Use a JPG file.");
                File.WriteAllBytes(d.FileName,jpeg);return true;
            }
        }
        bool font=m.op=="readFont";
        using(var d=new OpenFileDialog{Filter=font?"Font|*.ttf;*.otf;*.woff2":"Timed text|*.srt;*.lrc;*.txt"}){
            if(d.ShowDialog(this)!=DialogResult.OK)return null;
            string ext=Path.GetExtension(d.FileName).ToLowerInvariant();
            if(!(font?new[]{".otf",".ttf",".woff2"}:new[]{".txt",".lrc",".srt"}).Contains(ext)||
                new FileInfo(d.FileName).Length>(font?2097152:256000))throw new IOException("Unsupported file type or size.");
            return font?Convert.ToBase64String(File.ReadAllBytes(d.FileName)):File.ReadAllText(d.FileName,Encoding.UTF8);
        }
    }
    object PresetFile(bool write,string data){
        using(FileDialog picker=write?(FileDialog)new SaveFileDialog{FileName="Drift preset.json",OverwritePrompt=true}:new OpenFileDialog()){
            picker.Filter="Drift preset|*.json";picker.DefaultExt="json";picker.AddExtension=true;
            if(picker.ShowDialog(this)!=DialogResult.OK)return null;
            if(!String.Equals(Path.GetExtension(picker.FileName),".json",StringComparison.OrdinalIgnoreCase))throw new IOException("Choose a JSON file.");
            if(write){
                if(data==null||Encoding.UTF8.GetByteCount(data)>16384)throw new IOException("Invalid preset size.");
                File.WriteAllText(picker.FileName,data,new UTF8Encoding(false));return true;
            }
            using(var input=File.OpenRead(picker.FileName)){
                if(input.Length>16384)throw new IOException("Preset limit is 16 KB.");
                using(var reader=new StreamReader(input,Encoding.UTF8))return reader.ReadToEnd();
            }
        }
    }
    readonly List<KeyValuePair<string,string>> batchFiles=new List<KeyValuePair<string,string>>();
    bool batching;
    string batchOwner,renderOwner;
    void CheckRenderOwner(){
        if((batching&&identity!=batchOwner)||(target!=null&&identity!=renderOwner))
            throw new IOException("Export stopped because the active account changed.");
    }
    void ClearBatch(){
        batching=false;
        foreach(var pair in batchFiles)Delete(pair.Key);
        batchFiles.Clear();
    }
    async Task<bool> SaveBatch(){
        CheckRenderOwner();
        if(!batching||target!=null||batchFiles.Count==0)throw new IOException("No completed batch.");
        var files=batchFiles.ToArray();
        try{
#if TEST
            var output=Path.GetFullPath("batch.zip");
#else
            string output;
            using(var dlg=new SaveFileDialog{FileName="Drift mixes.zip",Filter="ZIP archive|*.zip",DefaultExt="zip",OverwritePrompt=true}){
                if(dlg.ShowDialog(this)!=DialogResult.OK)return false;
                output=dlg.FileName;
            }
#endif
            if(!String.Equals(Path.GetExtension(output),".zip",StringComparison.OrdinalIgnoreCase))throw new IOException("Choose a ZIP file.");
            var partFile=Path.Combine(Path.GetDirectoryName(output),TempName("zip"));
            try{
                await Task.Run(()=>{
                    using(var archive=ZipFile.Open(partFile,ZipArchiveMode.Create))
                        foreach(var pair in files){
                            if(closing||!batching)throw new IOException("Export canceled.");
                            archive.CreateEntryFromFile(pair.Key,pair.Value,CompressionLevel.NoCompression);
                        }
                });
                CheckRenderOwner();
                if(!batching||closing)throw new IOException("Export canceled.");
                if(File.Exists(output))File.Replace(partFile,output,null);else File.Move(partFile,output);
                completed=output;return true;
            }finally{Delete(partFile);}
        }finally{ClearBatch();}
    }
    string decodedStamp;
    [StructLayout(LayoutKind.Sequential)]
    struct MemoryLoad {
        public uint length,load;
        public ulong total,free,page,pageFree,virt,virtFree,extended;
    }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MemoryLoad status);
    string RecoveryDir {get{return Path.Combine(App.Home,"export-cache",identity??"guest");}}
    string RecoveryPath(string id){
        if(!System.Text.RegularExpressions.Regex.IsMatch(id??"",@"\A[0-9a-f]{32}\z"))throw new IOException("Unknown checkpoint.");
        Directory.CreateDirectory(RecoveryDir);return Path.Combine(RecoveryDir,id+".part");
    }
    long SavedExports(bool clear){
        // 2.6 caches predate owner directories. Never offer them for reuse.
        var legacy=Directory.GetParent(RecoveryDir);
        if(legacy.Exists)foreach(var f in legacy.EnumerateFiles("*.part")){
            if(f.LastWriteTimeUtc<DateTime.UtcNow.AddDays(-7)&&
                System.Text.RegularExpressions.Regex.IsMatch(f.Name,@"\A[a-f0-9]{32}\.part\z"))Delete(f.FullName);
        }
        if(!Directory.Exists(RecoveryDir))return 0;
        long size=0;
        foreach(var f in new DirectoryInfo(RecoveryDir).EnumerateFiles("*.part")){
            if(journal!=null&&(f.FullName==journal.PathName||f.FullName==journal.Index))continue;
            if(clear||f.LastWriteTimeUtc<DateTime.UtcNow.AddDays(-7))Delete(f.FullName);else size+=f.Length;
        }
        return size;
    }
    object Resources(){
        var mem=new MemoryLoad{length=(uint)Marshal.SizeOf(typeof(MemoryLoad))};
        GlobalMemoryStatusEx(ref mem);
        return new{available=mem.free/1048576,cache=File.Exists(currentWav)?new FileInfo(currentWav).Length/1048576.0:0,
            saved=SavedExports(false)/1048576.0,space=new DriveInfo(Path.GetPathRoot(session)).AvailableFreeSpace/1048576};
    }
    async Task<bool> ResumeExport(MessageData m){
        CheckRenderOwner();
        if(!batching||target!=null||batchFiles.Count>=50||!new[]{"mp3","wav","mp4","m4a","webm","flac"}.Contains(m.format))return false;
        var path=RecoveryPath(m.file);if(!File.Exists(path))return false;
        var safe=new string(m.name.Where(c=>!Path.GetInvalidFileNameChars().Contains(c)).Take(100).ToArray());
        string copy=Path.Combine(session,TempName(m.format));
        if(!await Task.Run(()=>VerifiedCopy(path,copy)))return false;
        CheckRenderOwner();
        if(!batching){Delete(copy);return false;}
        batchFiles.Add(new KeyValuePair<string,string>(copy,(batchFiles.Count+1).ToString("D2")+" - "+safe+"."+m.format));return true;
    }
    async Task<string> Decode(int key,int fromMs,int spanMs){
        if(fromMs<0||fromMs>86400000||spanMs<0||spanMs>1200000||(spanMs==0?fromMs!=0:spanMs<100))
            throw new IOException("Choose a valid section within 20 minutes.");
        // Pre-roll from a whole second for resampler history, then trim exact
        // 44.1 kHz samples. A raw seek into 48 kHz material alters the first frames.
        int earlier=Math.Max(0,fromMs/1000-1);
        long start=((fromMs-earlier*1000)*44100L+500)/1000;
        long end=start+(spanMs*44100L+500)/1000;
        string seek=spanMs==0?"":" -ss "+earlier;
        string trim=spanMs==0?"":" -af aresample=44100,atrim=start_sample="+start+":end_sample="+end+",asetpts=PTS-STARTPTS";
        string length=spanMs==0?"1201":(spanMs/1000.0).ToString("0.000",System.Globalization.CultureInfo.InvariantCulture);
        var input=paths[key];string dest=Path.Combine(session,TempName("wav"));aborted=false;
        var stat=new FileInfo(input);string stamp=key+"-"+stat.Length+"-"+stat.LastWriteTimeUtc.Ticks+"-"+fromMs+"-"+spanMs;
        if(decodedStamp==stamp&&File.Exists(currentWav))return Expose(currentWav);
        try{
            await Task.Run(()=>RunFF("-protocol_whitelist file,pipe"+seek+" -i "+Quote(input)+" -map 0:a:0"+trim+" -t "+length+" -vn -ar 44100 -ac 2 -c:a pcm_s16le "+Quote(dest),0));
            if(spanMs!=0&&new FileInfo(dest).Length<8900)throw new IOException("The section starts beyond the recording. Choose an earlier start.");
            if(new FileInfo(dest).Length>211681000L)throw new Exception("Choose a track up to 20 minutes long. Longer tracks are not truncated.");
        }catch{Delete(dest);throw;}
        Delete(currentWav);decodedStamp=stamp;currentWav=dest;return Expose(dest);
    }
    bool ChooseTarget(string name,string format,bool inside){
        if(!new[]{"mp3","wav","flac","mp4","m4a","webm"}.Contains(format))throw new Exception("Unsupported output format.");
        if(target!=null)throw new Exception("Another export is running.");
        string safe=new string(name.Where(c=>!Path.GetInvalidFileNameChars().Contains(c)).Take(115).ToArray());
        toLibrary=inside;mixName=name;
        if(batching){
            if(inside||batchFiles.Count>=50)throw new IOException("Invalid batch.");
            mixName=safe;
            return SetTarget(Path.Combine(session,TempName(format)),format);
        }
        if(inside){
            if(format!="mp3"&&format!="mp4")throw new Exception("Choose MP3 or MP4.");
            return SetTarget(Path.Combine(Vault(),TempName(format)),format);
        }
        using(var dlg=new SaveFileDialog{Title="Export mix",OverwritePrompt=true,AddExtension=true,DefaultExt=format,
            Filter=format.ToUpperInvariant()+"|*."+format,FileName=safe+" - Drift."+format}){
#if TEST
            var file=Path.GetFullPath((format=="mp4"&&File.Exists("output.mp4")?(File.Exists("extra.mp4")?"quality":"extra"):"output")+"."+format);
#else
            if(dlg.ShowDialog(this)!=DialogResult.OK)return false;
            var file=dlg.FileName;
#endif
            if(!string.Equals(Path.GetExtension(file),"."+format,StringComparison.OrdinalIgnoreCase))throw new Exception("Use the ."+format+" extension for this format.");
            if(paths.Contains(file,StringComparer.OrdinalIgnoreCase))throw new Exception("Choose another name so your original stays intact.");
            return SetTarget(file,format);
        }
    }
    bool SetTarget(string file,string format){
            CheckRenderOwner();renderOwner=identity;
            OfferMediaBuffer();
            target=file;kind=format;aborted=false;
            pcmPath=Path.Combine(session,TempName("pcm"));
            pcm=File.Create(pcmPath);
            part=Path.Combine(Path.GetDirectoryName(file),".drift-"+TempName(format));
            return true;
    }
    FileStream frames;
    // One bounded WebView2 transfer area, reused only after the previous write is acknowledged.
    const int MediaCapacity=512*1024;
    CoreWebView2SharedBuffer mediaBuffer;
    byte[] mediaScratch;
    void OfferMediaBuffer(){
        if(mediaBuffer!=null)return;
        try{
            var web=view.CoreWebView2;
            mediaBuffer=web.Environment.CreateSharedBuffer(MediaCapacity);
            mediaScratch=new byte[64*1024];
            web.PostSharedBufferToScript(mediaBuffer,CoreWebView2SharedBufferAccess.ReadWrite,"{\"purpose\":\"drift-export\"}");
        }catch(Exception){
            if(mediaBuffer!=null)mediaBuffer.Dispose();
            mediaBuffer=null;mediaScratch=null; // Older runtimes retain the encoded message path.
        }
    }
    void WriteMedia(FileStream dest,MessageData m){
        if(m.byteCount==0){
            var bytes=Convert.FromBase64String(m.data);
            dest.Write(bytes,0,bytes.Length);
            return;
        }
        if(mediaBuffer==null||m.byteCount<0||m.byteCount>MediaCapacity)throw new IOException("Invalid export block.");
        for(int offset=0;offset<m.byteCount;offset+=mediaScratch.Length){
            int size=Math.Min(mediaScratch.Length,m.byteCount-offset);
            Marshal.Copy(IntPtr.Add(mediaBuffer.Buffer,offset),mediaScratch,0,size);
            dest.Write(mediaScratch,0,size);
        }
    }
    string videoPath,videoCodec,mixName;
    bool toLibrary;
    // Frame bytes stay in their native demuxer format. The journal consists of
    // fixed-length (end frame, byte offset, SHA-256) records. Only a contiguous
    // verified prefix is reusable after a crash, cancellation or cache eviction.
    sealed class FrameJournal {
        public readonly string PathName;
        readonly int total,interval;
        public int End;
        long offset;
        public FrameJournal(string path,int fps,int count){
            if((fps!=24&&fps!=30&&fps!=60)||count<=0||count>2410*fps)throw new IOException("Invalid frame count.");
            PathName=path;total=count;interval=fps*8;
        }
        public string Index {get{return PathName+".idx.part";}}
        static byte[] Digest(FileStream data,long length,Func<bool> stop){
            using(var sha=System.Security.Cryptography.SHA256.Create()){
                byte[] block=new byte[65536];
                while(length>0){
                    if(stop())throw new IOException("Export canceled.");
                    int n=data.Read(block,0,(int)Math.Min(block.Length,length));
                    if(n==0)throw new EndOfStreamException();
                    sha.TransformBlock(block,0,n,null,0);length-=n;
                }
                sha.TransformFinalBlock(block,0,0);return sha.Hash;
            }
        }
        public FileStream Open(Func<bool> stop){
            var data=new FileStream(PathName,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None,65536);
            try{
                using(var idx=new FileStream(Index,FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None))
                using(var reader=new BinaryReader(idx)){
                    long valid=0;
                    while(End<total&&idx.Length-idx.Position>=44){
                        int end=reader.ReadInt32();long next=reader.ReadInt64();
                        if(end!=Math.Min(total,End+interval)||next<=offset||next>data.Length)break;
                        if(!reader.ReadBytes(32).SequenceEqual(Digest(data,next-offset,stop)))break;
                        End=end;offset=next;valid=idx.Position;
                    }
                    idx.SetLength(valid);
                }
                data.SetLength(offset);data.Position=offset;
                return data;
            }catch{data.Dispose();throw;}
        }
        public void Seal(FileStream data,int end,Func<bool> stop){
            long next=data.Position;
            if(End>=total||end!=Math.Min(total,End+interval)||next<=offset)throw new IOException("Incomplete video segment.");
            data.Flush(true);data.Position=offset;
            var hash=Digest(data,next-offset,stop);
            using(var idx=new FileStream(Index,FileMode.Append,FileAccess.Write))
            using(var writer=new BinaryWriter(idx)){
                writer.Write(end);writer.Write(next);writer.Write(hash);writer.Flush();idx.Flush(true);
            }
            offset=next;End=end;
        }
        public bool Complete(FileStream data){return End==total&&data.Length==offset;}
        public void Trim(FileStream data){data.SetLength(offset);}
    }
    FrameJournal journal;
    async Task<int> ResumeFrames(MessageData m){
        CheckRenderOwner();
        if(pcm==null||frames!=null||aborted||(kind!="mp4"&&kind!="webm")||
            (m.codec!="mjpeg"&&m.codec!="h264")||!System.Text.RegularExpressions.Regex.IsMatch(m.file??"",@"\A[a-f0-9]{64}\z"))
            throw new IOException("Invalid video checkpoint.");
        Directory.CreateDirectory(RecoveryDir);
        var j=new FrameJournal(Path.Combine(RecoveryDir,m.file+"."+m.codec+".part"),m.fps,m.totalFrames);
        var active=pcm;
        var data=await Task.Run(()=>j.Open(()=>aborted||closing));
        if(active!=pcm||aborted||closing||identity!=renderOwner){data.Dispose();throw new IOException("Export canceled.");}
        journal=j;frames=data;videoCodec=m.codec;videoPath=j.PathName;
        return j.End;
    }
    void ClearFrames(bool keep){
        if(keep&&journal!=null&&frames!=null)try{journal.Trim(frames);}catch(IOException){}
        if(frames!=null){frames.Dispose();frames=null;}
        if(journal==null||!keep||journal.End==0){
            Delete(videoPath);
            if(journal!=null)Delete(journal.Index);
        }
        journal=null;videoPath=null;
    }
    static string FileDigest(string path){
        using(var stream=File.OpenRead(path))
        using(var sha=System.Security.Cryptography.SHA256.Create())return Hex(sha.ComputeHash(stream));
    }
    static bool VerifiedCopy(string path,string copy){
        if(!File.Exists(path+".sha.part")||new FileInfo(path+".sha.part").Length!=64)return false;
        File.Copy(path,copy);
        if(FileDigest(copy)==File.ReadAllText(path+".sha.part"))return true;
        Delete(copy);return false;
    }
    void Frame(MessageData m){
        if(pcm==null||(kind!="mp4"&&kind!="webm")||aborted)throw new Exception("No video render in progress.");
        if(frames==null){
            videoPath=Path.Combine(session,TempName("raw"));frames=File.Create(videoPath);
            videoCodec=m.codec=="h264"?"h264":"mjpeg";
        }
        if(videoCodec!=m.codec)throw new IOException("Video codec changed during export.");
        WriteMedia(frames,m);
    }
    string VideoArgs(MessageData m){
        if(frames==null)throw new Exception("Missing video frames.");
        if(journal!=null&&!journal.Complete(frames))throw new IOException("Video segments are incomplete.");
        frames.Dispose();frames=null;
        int fps=m.fps==60||m.fps==24?m.fps:30;
        int rate=Math.Max(500,Math.Min(60000,m.videoKbps));
        string audio=AudioRate(m,256);
        string input="-r "+fps+" -f "+videoCodec+" -i "+Quote(videoPath)+" -map 1:v -map 0:a -c:v ";
        if(kind=="webm")return input+"libvpx-vp9 -row-mt 1 -threads 3 -deadline realtime -cpu-used 6 -pix_fmt yuv420p -b:v "+rate+"k -c:a libopus -b:a "+audio;
        return input+(videoCodec=="h264"?"copy":"libx264 -threads 4 -preset veryfast -pix_fmt yuv420p "+(m.videoKbps>0?"-b:v "+rate+"k":"-crf 18"))+
         " -c:a aac -b:a "+audio+"-movflags +faststart ";
    }
    static string AudioRate(MessageData m,int fallback){
        return (new[]{128,192,256,320}.Contains(m.audioKbps)?m.audioKbps:fallback)+"k ";
    }
    async Task<string> Finish(MessageData m){
        CheckRenderOwner();
        if(pcm==null||aborted||m.format!=kind)throw new Exception("The export is no longer active.");
        double seconds=pcm.Length/176400.0;pcm.Dispose();pcm=null;
        double maxDuration=toLibrary||batching||kind=="mp4"||kind=="webm"?2410:7200;
        if(seconds<=0||seconds>maxDuration)throw new Exception("The render length is invalid.");m.seconds=seconds;
        string args="-f s16le -ar 44100 -ac 2 -i "+Quote(pcmPath)+" ";
        switch(kind){
            case "mp3": args+="-c:a libmp3lame -b:a "+AudioRate(m,320);break;
            case "m4a":args+="-c:a aac -b:a "+AudioRate(m,256);break;
            case "wav": args+="-c:a pcm_s16le ";break;
            case "flac":args+="-c:a flac ";break;
            case "webm":case "mp4":args+=VideoArgs(m);break;
        }
        args+=Quote(part);
        await Task.Run(()=>RunFF(args,(kind=="mp4"||kind=="webm")?seconds:0));
        if(aborted||closing)throw new Exception("Canceled.");
        CheckRenderOwner();
        if(File.Exists(target))File.Replace(part,target,null);else File.Move(part,target);
        completed=target;target=null;part=null;Delete(pcmPath);pcmPath=null;ClearFrames(false);
        if(toLibrary)WriteMeta(completed,new Entry{file=Path.GetFileName(completed),name=mixName,created=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),seconds=seconds,visual=m.visual,format=kind});
        if(batching){
            if(!String.IsNullOrEmpty(m.file)){
                string cache=RecoveryPath(m.file),output=completed;
                await Task.Run(()=>{File.Copy(output,cache);File.WriteAllText(cache+".sha.part",FileDigest(cache));});
                if(!batching||aborted)throw new IOException("Export canceled.");
                CheckRenderOwner();
            }
            string label=(batchFiles.Count+1).ToString("D2")+" - "+mixName+"."+kind;
            batchFiles.Add(new KeyValuePair<string,string>(completed,label));
            return "Staged";
        }
        return completed;
    }
    void Abort(){
        ClearBatch();
        aborted=true;
        var p=encoder;if(p!=null)try{p.Kill();p.WaitForExit(1500);}catch{}
        if(pcm!=null){pcm.Dispose();pcm=null;}
        ClearFrames(true);Delete(pcmPath);Delete(part);pcmPath=part=target=null;
    }
    // Discord's local RPC pipe is opt-in. Never send filenames, account details or tokens.
    NamedPipeClientStream presence;
    int presenceGeneration;
    void StopPresence(){
        presenceGeneration++;
        var old=presence;presence=null;
        if(old!=null)old.Dispose();
    }
    static async Task WriteRpc(Stream pipe,int op,byte[] data){
        byte[] frame=new byte[8+data.Length];
        BitConverter.GetBytes(op).CopyTo(frame,0);
        BitConverter.GetBytes(data.Length).CopyTo(frame,4);
        data.CopyTo(frame,8);
        await pipe.WriteAsync(frame,0,frame.Length).ConfigureAwait(false);
    }
    static async Task<byte[]> ReadRpc(Stream pipe,int n){
        if(n<0||n>65536)throw new IOException();
        byte[] bytes=new byte[n];
        for(int done=0;done<n;){
            int count=await pipe.ReadAsync(bytes,done,n-done).ConfigureAwait(false);
            if(count==0)throw new EndOfStreamException();
            done+=count;
        }
        return bytes;
    }
    static async Task<string> RpcEvent(Stream pipe){
        while(true){
            var header=await ReadRpc(pipe,8).ConfigureAwait(false);
            int op=BitConverter.ToInt32(header,0);
            var data=await ReadRpc(pipe,BitConverter.ToInt32(header,4)).ConfigureAwait(false);
            if(op==3){await WriteRpc(pipe,4,data).ConfigureAwait(false);continue;}
            if(op!=1)throw new IOException();
            return Encoding.UTF8.GetString(data);
        }
    }
    async Task<bool> Presence(bool on,string client){
        StopPresence();
        int gen=presenceGeneration;
        if(!on)return true;
        if(!System.Text.RegularExpressions.Regex.IsMatch(client??"",@"\A[1-9][0-9]{14,20}\z"))return false;
        for(int i=0;i<10&&gen==presenceGeneration&&!closing;i++){
            var pipe=new NamedPipeClientStream(".","discord-ipc-"+i,PipeDirection.InOut,PipeOptions.Asynchronous,System.Security.Principal.TokenImpersonationLevel.Identification);
            presence=pipe;
            try{
                using(var timeout=new System.Threading.Timer(_=>pipe.Dispose(),null,4000,System.Threading.Timeout.Infinite)){
                    await Task.Run(()=>pipe.Connect(80));
                    await WriteRpc(pipe,0,Encoding.UTF8.GetBytes(json.Serialize(new{v=1,client_id=client})));
                    var ready=json.Deserialize<Dictionary<string,object>>(await RpcEvent(pipe));
                    if(!ready.ContainsKey("evt")||!object.Equals(ready["evt"],"READY"))throw new IOException();
                    var nonce=Guid.NewGuid().ToString("N");
                    var payload=new{cmd="SET_ACTIVITY",nonce,args=new{pid=Process.GetCurrentProcess().Id,activity=new{details="Remixing in Drift",state="In the studio"}}};
                    await WriteRpc(pipe,1,Encoding.UTF8.GetBytes(json.Serialize(payload)));
                    var ack=json.Deserialize<Dictionary<string,object>>(await RpcEvent(pipe));
                    if(!ack.ContainsKey("nonce")||!object.Equals(ack["nonce"],nonce)||(ack.ContainsKey("evt")&&object.Equals(ack["evt"],"ERROR")))throw new IOException();
                }
                if(gen!=presenceGeneration)return false;
                KeepPresence(pipe,gen);return true;
            }catch(Exception){pipe.Dispose();if(presence==pipe)presence=null;}
        }
        return false;
    }
    async void KeepPresence(NamedPipeClientStream pipe,int gen){
        try{while(gen==presenceGeneration)await RpcEvent(pipe);}
        catch(Exception){if(gen==presenceGeneration)StopPresence();}
    }
    async void OnMessage(object sender,CoreWebView2WebMessageReceivedEventArgs e){
        if(e.Source!=Origin+"index.html"||closing)return;
        MessageData m=null;
        try{
            m=json.Deserialize<MessageData>(e.WebMessageAsJson);
            object v=null;
            if(m.op=="open"||m.op=="picture"||m.op=="target"||m.op=="close"||m.op=="copy"||m.op=="batchEnd"||m.op=="readPreset"||m.op=="writePreset"||m.op=="readLyrics"||m.op=="readFont"||m.op=="thumbnail")await Task.Yield();
            switch(m.op){
                case "min":WindowState=FormWindowState.Minimized;return;
                case "max":WindowState=WindowState==FormWindowState.Maximized?FormWindowState.Normal:FormWindowState.Maximized;return;
                case "close":Close();return;
                case "checkUpdate":
                    v=await Task.Run(()=>updates.Check());break;
                case "installUpdate":
                    if(target!=null||encoder!=null||homeWorking||discordCancel!=null)
                        throw new IOException("Finish the current task before updating.");
                    await updates.Download(m.name);
                    if(closing)return;
                    if(target!=null||encoder!=null||homeWorking||discordCancel!=null){
                        updates.Cancel();throw new IOException("Finish the current task before restarting.");
                    }
                    updates.Restart();
                    Close();return;
                case "saveQueue":v=SaveQueue(m.data);break;
                case "readQueue":v=ReadQueue();break;
                case "tagBytes":
                    using(var reader=new BinaryReader(File.OpenRead(paths[m.key])))
                        v=Convert.ToBase64String(reader.ReadBytes(1572864));
                    break;
                case "readProject":case "startProject":case "projectPart":case "finishProject":
                    await Task.Yield();v=await ProjectFile(m);break;
                case "open":v=OpenTracks();break;
                case "openFolder":v=FolderTracks();break;
                case "discordInvite":
                    if(!System.Text.RegularExpressions.Regex.IsMatch(m.data??"",@"\Ahttps://discord\.gg/[a-zA-Z0-9-]{2,64}\z"))
                        throw new Exception("This Discord invite is unavailable.");
                    Process.Start(new ProcessStartInfo(m.data){UseShellExecute=true});v=true;break;
                case "drop":v=AddPaths(e.AdditionalObjects.OfType<CoreWebView2File>().Select(x=>x.Path));break;
                case "readFont":case "readLyrics":case "thumbnail":v=CreatorFile(m);break;
                case "picture":v=Picture(m.format=="mp4");break;
                case "readPreset":case "writePreset":v=PresetFile(m.op=="writePreset",m.data);break;
                case "resources":v=Resources();break;
                case "cleanCache":Delete(currentWav);currentWav=decodedStamp=null;break;
                case "clearExports":if(!batching&&target==null)SavedExports(true);break;
                case "resumeExport":v=await ResumeExport(m);break;
                case "forgetExport":{var cache=RecoveryPath(m.file);Delete(cache);Delete(cache+".sha.part");break;}
                case "exportNotice":if(tray.Visible)tray.ShowBalloonTip(3000,"Drift","Export complete",ToolTipIcon.Info);return;
                case "resumeFrames":v=await ResumeFrames(m);break;
                case "saveFrames":{
                    CheckRenderOwner();
                    var active=journal;var stream=frames;
                    if(active==null||stream==null||aborted)throw new IOException("No active video checkpoint.");
                    await Task.Run(()=>active.Seal(stream,m.endFrame,()=>aborted||closing));
                    v=true;break;
                }
                case "resetFrames":ClearFrames(false);break;
                case "batchBegin":
                    if(target!=null||batching)throw new IOException("An export is running.");
                    batchOwner=identity;batching=true;v=true;break;
                case "batchEnd":v=await SaveBatch();break;
                case "decode":v=await Decode(m.key,m.fromMs,m.spanMs);break;
                case "freeSpace":v=new DriveInfo(Path.GetPathRoot(session)).AvailableFreeSpace;break;
                case "target":v=ChooseTarget(m.name,m.format,m.inside);break;
                case "frame":Frame(m);break;
                case "tray":hideToTray=m.enabled;tray.Visible=hideToTray||isMini;break;
                case "mini":Mini(true);break;
                case "restore":Mini(false);break;
                case "session":RestoreLogin();v=Logged();break;
                // Keep local account files intact while email access is paused.
                case "auth":throw new InvalidOperationException("Email and password sign-in is temporarily unavailable.");
                case "announcement":
#if !TEST
                    if(HomeOrigin!=null)v=await Task.Run(()=>{try{return HomeJson<object>(HomeRequest(HomeOrigin,"notice","GET",null));}
                        catch(System.Net.WebException ex){if(ex.Response!=null)ex.Response.Close();return null;}});
#endif
                    break;
                case "presence":v=await Presence(m.enabled,m.client);break;
                case "discord":v=await Discord(m.client);break;
                case "cancelDiscord":v=discordCancel!=null && discordCancel.TrySetResult(true);break;
                case "workspace":v=await HomeAction(false,m.data??"",m.file);break;
                case "homeTransfers":v=await HomeTransfers(m);break;
                case "homeLink":case "homeSync":v=await HomeAction(m.op=="homeSync");break;
                case "logout":if(homeWorking)throw new IOException("Wait for Drift Home to finish.");ForgetLogin();break;
                case "list":v=ReadList(Vault());break;
                case "view":v=ViewFile(m.file);break;
                case "copy":v=CopyFile(m.file,m.name);break;
                case "hub":v=await ToggleHub(m.enabled);break;
                case "pcm":
                    if(pcm==null||aborted)throw new Exception("Export canceled.");
                    WriteMedia(pcm,m);break;
                case "finish":v=await Finish(m);break;
                case "abort":Abort();return;
                case "reveal":if(completed!=null&&File.Exists(completed))Process.Start("explorer.exe","/select,"+Quote(completed));return;
            }
            Send(new{id=m.id,value=v});
        }catch(Exception ex){if(m!=null)Send(new{id=m.id,error=ex.GetBaseException().Message});}
    }
#if TEST
    async Task WaitForCheck(string expression,string description,int limit=45000){
        var timer=Stopwatch.StartNew();
        do{
            if(await view.CoreWebView2.ExecuteScriptAsync(expression)=="true")return;
            await Task.Delay(100);
        }while(timer.ElapsedMilliseconds<limit);
        if(description=="WAV import"){
            var state=await view.CoreWebView2.ExecuteScriptAsync("JSON.stringify({index,loading,locked,seconds:deck.length,dialog:dialog.open})");
            File.AppendAllText("native.log","Import state "+state+"\n");
        }
        throw new Exception("Windows test timed out: "+description);
    }
    async Task SelfTest(){
        if(File.Exists("benchmark.flag")){await Benchmark();return;}
        var testState=new Remembered{owner=AccountId("qa-session"),name="QA",client="10000000000000000",origin=HomeOrigin,
            access=Url64(RandomBytes(32)),until=NowMs()+3600000};
        Persist(testState);
        if(Encoding.UTF8.GetString(File.ReadAllBytes(SessionFile)).Contains(testState.access))throw new Exception("Unprotected session");
        RestoreLogin();
        if(identity!=testState.owner||loginState.access!=testState.access)throw new Exception("Session restore failed");
        ForgetLogin();RestoreLogin();
        if(Logged()!=null||File.Exists(SessionFile))throw new Exception("Logout failed");
        File.AppendAllText("native.log","Isolated DPAPI session restore and logout passed\n");
        if(System.Net.ServicePointManager.SecurityProtocol!=System.Net.SecurityProtocolType.SystemDefault)
            throw new Exception("Drift must use Windows TLS defaults for Discord HTTPS.");
        var web=view.CoreWebView2;
        await Task.Delay(890);
        using(var f=File.Create("intro.png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
        await Task.Delay(1960);
        await WaitForCheck("!loading && deck.length > 1 && !document.getElementById('splash') && beatMap.hits.length>0","studio initialization");
        using(var f=File.Create("native.png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
        paths.Add(Path.GetFullPath("sample.wav"));
        File.AppendAllText("native.log",await web.ExecuteScriptAsync("JSON.stringify([deck.length,inner.innerText,window.innerWidth,window.innerHeight])")+"\n");
        await web.ExecuteScriptAsync("addTracks([{key:0,name:'Test',format:'WAV'}])");
        await WaitForCheck("!loading && (index===1 || dialog.open)","WAV import",90000);
        if(await web.ExecuteScriptAsync("index===1 && Math.abs(deck.length-5)<0.05")!="true"){
            throw new Exception("QA WAV import did not load the five-second fixture.");
        }
        if(!BundledFFmpeg().StartsWith(Path.Combine(App.Home,"encoders")+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
            throw new Exception("Unexpected encoder location.");
        File.AppendAllText("native.log","WAV imported with bundled FFmpeg\n");
        await web.ExecuteScriptAsync(@"window.clipTest=null;(async()=>{
          const full=deck.buf.getChannelData(0);
          const part=await decodeTrack(media27.section(queue[index],1250,1500));
          const x=part.getChannelData(0);
          window.clipTest=x.length===66150&&x.every((v,i)=>v===full[i+55125]);
        })().catch(()=>window.clipTest=false)");
        await WaitForCheck("window.clipTest!==null","Bounded import");
        if(await web.ExecuteScriptAsync("window.clipTest")!="true")throw new Exception("Excerpt changed source samples.");
        File.AppendAllText("native.log","Bounded 1.5 second source import passed\n");
        paths.Add(Path.GetFullPath("long.wav"));
        await web.ExecuteScriptAsync(@"window.longResult29=null;(async()=>{
          const t={key:1,name:'Long'},raw=await decodeTrack(t),ref=raw.getChannelData(0);
          const info=await recording29.scan(t,()=>{},()=>{});
          if(info.frames!==raw.length||info.lengths.length!==2)throw Error('duration');
          let frames=0;
          const parts=recording29.trim([[0,info.frames]],SR,2*SR,true);
          await recording29.process(t,info,parts,0,()=>{},(part,at)=>{
            if(!part.getChannelData(0).every((x,i)=>x===ref[i+at+(i+at>=SR?SR:0)]))throw Error('samples');
            frames+=part.length;
          });
          window.longResult29=frames===ref.length-SR;
        })().catch(()=>window.longResult29=false)");
        await WaitForCheck("window.longResult29!==null","Full recording edit",90000);
        paths.RemoveAt(1);
        if(await web.ExecuteScriptAsync("window.longResult29")!="true")throw new Exception("Recording edit changed source samples.");
        File.AppendAllText("native.log","Recording scan, cut and exact boundary passed\n");
        await web.ExecuteScriptAsync(@"window.stemResult28=null;(async()=>{
          const b=deck.buf,a=clip25(0,b,0),m=mixer26();
          a.to=.5;
          m.lanes[0].chain.eq=true;m.lanes[0].chain.bands[2].db=-4;
          window.stemResult28=!!await audio28.stems([a,{...a,lane:1,start:.25,reverse28:true}],[b],m,()=>{});
        })().catch(()=>window.stemResult28=false)");
        await WaitForCheck("window.stemResult28!==null","Aligned WAV stems",60000);
        if(await web.ExecuteScriptAsync("window.stemResult28")!="true")throw new Exception("Stem export failed");
        File.Move("batch.zip","stems.zip");
        using(var stems=ZipFile.OpenRead("stems.zip")){
            if(stems.Entries.Count!=2||stems.Entries.Any(e=>!e.Name.EndsWith(".wav")||e.Length<132300)||
               stems.Entries[0].Length!=stems.Entries[1].Length)throw new Exception("Invalid WAV stems");
        }
        File.AppendAllText("native.log","Aligned two-layer WAV ZIP passed\n");
        File.AppendAllText("native.log",await web.ExecuteScriptAsync("JSON.stringify([deck.length,inner.innerText])")+"\n");
        if(await web.ExecuteScriptAsync("index")!="1"){Close();return;}
        await web.ExecuteScriptAsync("volume(0);$('play').click()");
        await WaitForCheck("deck.time>0.2 && deck.ctx.state==='running' && Math.max(...bins)>0","playback and spectrum");
        File.AppendAllText("native.log",await web.ExecuteScriptAsync("JSON.stringify([deck.time, Math.max(...bins),deck.ctx.state])")+"\n");
        await web.ExecuteScriptAsync("deck.pause();volume(75);transport()");
        await Task.Delay(100);
        picture=Path.GetFullPath("test-visual.gif");
        await web.ExecuteScriptAsync("window.testCustom=false;useCustom('"+Expose(Stage(picture))+"').then(()=>window.testCustom=true)");
        await WaitForCheck("window.testCustom && visual===7","GIF import");
        foreach(var fmt in new[]{"wav","mp3","flac","mp4"}){
            await web.ExecuteScriptAsync("window.testDone=false;format='"+fmt+"'; exportDialog(); if($('quality'))$('quality').value='1080'; $('render').onclick().then(()=>window.testDone=true)");
            await WaitForCheck("window.testDone && !!$('done')",fmt+" export",480000);
            File.AppendAllText("native.log",await web.ExecuteScriptAsync("inner.innerText")+"\n");
            await web.ExecuteScriptAsync("dialog.close()");
        }
        await web.ExecuteScriptAsync("changeArt(2);window.testDone=false;format='mp4';exportDialog();$('render').onclick().then(()=>window.testDone=true)");
        await WaitForCheck("window.testDone && !!$('done')","720p export",480000);
        File.AppendAllText("native.log",await web.ExecuteScriptAsync("inner.innerText")+"\n");
        await web.ExecuteScriptAsync("dialog.close()");
        // Exercise the actual picker-free guest batch path, including a looping MP4 visual.
        paths.Add(Path.GetFullPath("short.wav"));
        await web.ExecuteScriptAsync("window.testCustom=false;useCustom('"+Expose(Stage(Path.GetFullPath("loop.mp4")))+"',true).then(()=>window.testCustom=true)");
        await WaitForCheck("window.testCustom && custom.video?.muted","MP4 background");
        await web.ExecuteScriptAsync("window.testDone=false;(async()=>{queue.push({key:1,name:'Short',format:'WAV'});setParams({...neutral,warmth:12,eq:[0,0,0,0,3,0,0,0,0,0]});await applyEdit({start:.1,end:.55,cuts:[[.2,.35]],fadeIn:.03,fadeOut:.05});format='mp4';showQueue();$('batchOpen').click();$('orientation').value='portrait';$('orientation').onchange();await $('render').onclick();window.testDone=!dialog.open&&!locked&&index===1&&Math.abs(deck.length-.3)<.001})()");
        await WaitForCheck("window.testDone","Portrait batch export",480000);
        foreach(var kind25 in new[]{"m4a","webm","mp4"}){
            await web.ExecuteScriptAsync("window.testDone=false;(async()=>{changeArt(0);v25.lyrics=lyrics25('[00:00.00] Test');format='"+kind25+"';exportDialog();if($('fps'))$('fps').value=format==='mp4'?'60':'24';$('audioKbps').value='192';await $('render').onclick();window.testDone=!!$('done');v25.lyrics=[];dialog.close()})()");
            await WaitForCheck("window.testDone",kind25+" creator export",180000);
            if(kind25=="mp4")File.Move("quality.mp4","fast.mp4");
        }
        foreach(var quality in new[]{1440,2160}){
            await web.ExecuteScriptAsync("window.testDone=false;(async()=>{await applyEdit({start:0,end:.1,cuts:[],fadeIn:0,fadeOut:0});format='mp4';exportDialog();$('quality').value='"+quality+"';await $('render').onclick();window.testDone=!!$('done');dialog.close()})()");
            await WaitForCheck("window.testDone || !!$('ok')","High resolution export "+quality,120000);
            if(await web.ExecuteScriptAsync("window.testDone")!="true")throw new Exception("High resolution export failed "+quality);
            File.Move("quality.mp4","quality-"+quality+".mp4");
        }
        await web.ExecuteScriptAsync("window.testDone=false;(async()=>{queue.pop();await applyEdit(null);setParams(presets[0].p);changeArt(2);window.testDone=true})()");
        await WaitForCheck("window.testDone && deck.length>4.99","Restore source");
        File.AppendAllText("native.log","MP4 background, edited audio and portrait batch passed\n");
        // Interrupt after a durable boundary, then use the actual native writer,
        // compositor, project fingerprint and FFmpeg muxer on the retry.
        await web.ExecuteScriptAsync(@"window.segmentResult=null;(async()=>{
          const send=request,mode=hardwareMode;
          const buf=new AudioBuffer({length:11*44100,numberOfChannels:2,sampleRate:44100});
          const options={fps:24,start:0,end:11,size:[320,180]};
          let stopped=false,at=0;
          try{
            hardwareMode='software';format='mp4';
            request=async(op,data,extra)=>{
              const value=await send(op,data,extra);
              if(op==='saveFrames'&&!stopped){stopped=true;throw Error('qa stop')}
              if(op==='resumeFrames')at=value;
              return value;
            };
            for(let attempt=0;attempt<2;attempt++){
              await request('target',{name:'Verify recovery',format:'mp4'});
              try{
                const seconds=await renderTrack(buf,neutral,'mp4',180,false,()=>{},()=>{},options.size,queue[index],options);
                if(!stopped||at!==192)throw Error('Missing boundary');
                await request('finish',{format:'mp4',seconds,...options});
              }catch(e){
                post('abort');
                if(attempt||e.message!=='qa stop')throw e;
              }
            }
            window.segmentResult='ok';
          }catch(e){window.segmentResult=e.message}
          finally{request=send;hardwareMode=mode}
        })()");
        await WaitForCheck("window.segmentResult!==null","Video segment recovery",150000);
        if(await web.ExecuteScriptAsync("window.segmentResult==='ok'")!="true")
            throw new Exception("Segment recovery failed "+await web.ExecuteScriptAsync("window.segmentResult"));
        File.Move("quality.mp4","resumed.mp4");
        File.AppendAllText("native.log","Resumed 11-second video at frame 192\n");
        await web.ExecuteScriptAsync("window.authPaused=false;request('auth',{}).catch(e=>window.authPaused=e.message.includes('temporarily unavailable'))");
        await WaitForCheck("window.authPaused","email sign-in pause");
        // Exercise storage only inside the isolated test build, never via the public bridge.
        var login=new MessageData{email="qa@example.invalid",password=Url64(RandomBytes(24)),create=true};
        bool rejected=false;
        try{ChooseTarget("Guest","mp3",true);}catch(Exception){rejected=true;}
        if(!rejected)throw new Exception("Guest wrote to Library");
        await Authenticate(login);
        identity=username=null;
        login.create=false;
        await Authenticate(login);
        string folder=Vault();
        await web.ExecuteScriptAsync("window.testDone=false;request('session').then(async user=>{account=user;signed();format='mp3';exportDialog(true);await $('render').onclick();window.testDone=true})");
        await WaitForCheck("window.testDone && !!document.querySelector('[data-view]')","library save",120000);
        if(ReadList(folder).Length!=1)throw new Exception("Saving in the Library failed");
        string localServer=Environment.GetEnvironmentVariable("DRIFT_QA_HOME");
        if(localServer!=null){
            if(!System.Text.RegularExpressions.Regex.IsMatch(localServer,@"\Ahttp://127\.0\.0\.1:[0-9]{4,5}\z"))throw new Exception("Expected a loopback QA service.");
            var second=Path.Combine(folder,Guid.NewGuid().ToString("N")+".mp3");
            var rec=ReadList(folder).Single();
            File.Copy(Path.Combine(folder,rec.file),second);rec.file=Path.GetFileName(second);rec.created++;
            await Task.Run(()=>RunHome(localServer,"fixture",folder,()=>true));
            WriteMeta(second,rec);
            await Task.Run(()=>RunHome(localServer,"fixture",folder,()=>true));
            string other=Path.Combine(BaseFolder,"other-device");Directory.CreateDirectory(other);
            await Task.Run(()=>RunHome(localServer,"fixture",other,()=>true));
            if(ReadList(other).Length!=2||ReadList(other).Any(x=>HomeHash(Path.Combine(other,x.file))!=HomeHash(Path.Combine(folder,x.file))))throw new Exception("Account library transfer failed");
            homeSession=null;
            File.AppendAllText("native.log","Two consecutive saves and second-device downloads match\n");
        }
        await web.ExecuteScriptAsync("document.querySelector('[data-view]').click()");
        await WaitForCheck("!!$('record') && $('record').currentTime>0.15 && !$('record').paused","saved mix playback");
        await web.ExecuteScriptAsync("navigate('studio');dialog.close();");
        File.AppendAllText("native.log","Guest blocked, email bridge disabled, isolated account storage and MP3 library save passed\n");
        var pin=await ToggleHub(true);
        await web.ExecuteScriptAsync("hub="+json.Serialize(pin)+";pair()");
        await Task.Delay(600);
        var scan=await web.ExecuteScriptAsync("(()=>{const img=document.querySelector('.qrBox img');const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;let g=c.getContext('2d');g.drawImage(img,0,0);return jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data==='DRIFT2 '+hub.host+' '+hub.pin.replaceAll('-','')})()");
        if(scan!="true")throw new Exception("Pairing QR did not decode.");
        await web.ExecuteScriptAsync("dialog.close()");
        File.AppendAllText("native.log","Library and TLS host ready. QR round trip passed\n");
        Mini(true);
        await WaitForCheck("mini && document.body.classList.contains('mini')","mini player");
        if(!TopMost||!tray.Visible)throw new Exception("Mini player window state failed");
        await Task.Delay(600);
        using(var f=File.Create("mini.png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
        Mini(false);
        await WaitForCheck("!mini","studio restore");
        if(TopMost)throw new Exception("Studio stayed on top");
        await web.ExecuteScriptAsync("request('tray',{enabled:true})");
        await Task.Delay(300);
        if(!hideToTray||!tray.Visible)throw new Exception("Tray enable failed");
        WindowState=FormWindowState.Minimized;
        await Task.Delay(450);
        if(Visible)throw new Exception("Tray minimize failed");
        Reveal();
        if(!Visible||WindowState==FormWindowState.Minimized)throw new Exception("Tray restore failed");
        File.AppendAllText("native.log","Library playback, topmost mini player, tray minimize and restore passed\n");
        if(!SaveQueue("[-1,0]")||((List<object>)ReadQueue()).Count!=2)throw new Exception("Queue bookmarks");
        if(!SaveQueue("[]")||File.Exists(QueuePath))throw new Exception("Queue opt-out");
        File.AppendAllText("native.log","Protected queue round trip and opt-out passed\n");
        if(File.Exists("test.sync"))File.WriteAllText("pair.json",json.Serialize(pin));
        for(int i=0;File.Exists("test.sync")&&i<750;i++){if(File.Exists("stop.sync"))break;await Task.Delay(1000);}
        Delete("pair.json");
        File.AppendAllText("native.log","Windows tests complete\n");
        Abort();Close();
    }
#endif
}
