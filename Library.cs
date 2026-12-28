using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using System.Windows.Forms;
class Entry{
    public string file{get;set;} public string name{get;set;} public string format{get;set;}
    public int visual{get;set;} public long created{get;set;} public double seconds{get;set;}
    public long size{get;set;}
    public static bool Valid(string f){return f!=null&&Regex.IsMatch(f,@"\A[a-f0-9]{32}\.(mp3|mp4)\z");}
    public void Validate(){
        if(!Valid(file)||format!=Path.GetExtension(file).Substring(1)||name==null||name.Length>260||size<1||size>4294967296L||seconds<=0||seconds>2500||visual<0||visual>7)throw new IOException("Invalid recording.");
    }
}
partial class Studio{
    NotifyIcon tray;bool hideToTray,isMini,wasMax;
    Rectangle savedRect;Size minimum;
    void InitTray(){
        tray=new NotifyIcon(){Icon=Icon,Text="Drift",Visible=false};
        var menu=new ContextMenuStrip();
        menu.Items.Add("Open Drift",null,(s,e)=>{Reveal();if(isMini)Mini(false);});
        menu.Items.Add("Play / Pause",null,(s,e)=>Send(new{command="toggle"}));
        menu.Items.Add("Mini player",null,(s,e)=>{Reveal();Mini(true);});
        menu.Items.Add("Quit Drift",null,(s,e)=>Close());
        tray.ContextMenuStrip=menu;tray.DoubleClick+=(s,e)=>Reveal();
    }
    void Reveal(){Show();if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;Activate();view.Focus();}
    void Mini(bool on){
        if(isMini==on||target!=null)return;
        if(on){
            wasMax=WindowState==FormWindowState.Maximized;
            WindowState=FormWindowState.Normal;savedRect=Bounds;minimum=MinimumSize;
            isMini=true;MinimumSize=Size.Empty;Padding=Padding.Empty;
            var area=Screen.FromControl(this).WorkingArea;
            var scale=GetDpiForSystem()/96.0;int w=(int)(396*scale),h=(int)(132*scale);
            Bounds=new Rectangle(area.Right-w-20,area.Bottom-h-20,w,h);
            TopMost=true;tray.Visible=true;
        }else{
            isMini=false;TopMost=false;MinimumSize=minimum;Bounds=savedRect;
            if(wasMax)WindowState=FormWindowState.Maximized;tray.Visible=hideToTray;
        }
        Send(new{command="mini",enabled=on});
    }
    string identity,username;
    string BaseFolder{
        get{
#if TEST
            return Path.Combine(Environment.CurrentDirectory,"QA-Library");
#else
            return Path.Combine(App.Home,"Library");
#endif
        }
    }
    static string Hex(byte[] bytes){return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();}
    static byte[] RandomBytes(int n){var bytes=new byte[n];using(var r=RandomNumberGenerator.Create())r.GetBytes(bytes);return bytes;}
    static byte[] Hash(byte[] b){using(var sha=SHA256.Create())return sha.ComputeHash(b);}
    static string AccountId(string s){return Hex(Hash(Encoding.UTF8.GetBytes(s)));}
    static bool Equal(string a,string b){
        if(a==null||b==null||a.Length!=b.Length)return false;
        int different=0;for(int i=0;i<a.Length;i++)different|=a[i]^b[i];return different==0;
    }
    // Only the native host handles credentials. The library itself contains no OAuth data.
    sealed class Remembered {
        public string owner, name, client, origin, access, refresh;
        public long until;
    }
    Remembered loginState;
    string SessionFile { get {return Path.Combine(App.Home,"discord.dpapi");} }
    void Persist(Remembered state){
        string tmp=SessionFile+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            var bytes=Encoding.UTF8.GetBytes(json.Serialize(state));
            File.WriteAllBytes(tmp,ProtectedData.Protect(bytes,null,DataProtectionScope.CurrentUser));
            if(File.Exists(SessionFile))File.Replace(tmp,SessionFile,null);else File.Move(tmp,SessionFile);
        }finally{Delete(tmp);}
    }
    void UseSession(Remembered state){
        StopHub();loginState=state;identity=state.owner;username=state.name;
        homeBearer=HomeOrigin==null?null:state.access;homeSession=null;
        checkedFiles.Clear();
    }
    void RestoreLogin(){
        if(identity!=null||!File.Exists(SessionFile))return;
        try{
            var bytes=ProtectedData.Unprotect(File.ReadAllBytes(SessionFile),null,DataProtectionScope.CurrentUser);
            var state=json.Deserialize<Remembered>(Encoding.UTF8.GetString(bytes));
            if(state.origin==HomeOrigin&&Regex.IsMatch(state.owner,@"\A[a-f0-9]{64}\z")&&
               Regex.IsMatch(state.client,@"\A[1-9][0-9]{14,20}\z")&&!string.IsNullOrEmpty(state.access)
               &&(state.until>NowMs()||!string.IsNullOrEmpty(state.refresh)))UseSession(state);
        }catch(CryptographicException){}catch(IOException){}catch(ArgumentException){}
    }
    void ForgetLogin(){
        if(File.Exists(SessionFile))File.Delete(SessionFile);
        StopHub();loginState=null;identity=null;username=homeBearer=null;
        EndHomeSession();checkedFiles.Clear();
    }
    static long NowMs(){return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();}
    static void SetTokens(Remembered state,Dictionary<string,object> data){
        state.access=(string)data["access_token"];
        state.until=NowMs()+Convert.ToInt64(data["expires_in"])*1000L;
        if(data.ContainsKey("refresh_token"))state.refresh=(string)data["refresh_token"];
    }
    async Task RenewLogin(){
        var state=loginState;
        if(state==null||state.until>NowMs()+60000)return;
        if(string.IsNullOrEmpty(state.refresh))throw new IOException("Your session expired. Please sign in again.");
        using(var net=new WebClient()){
            var values=new System.Collections.Specialized.NameValueCollection{
                {"client_id",state.client},{"refresh_token",state.refresh},{"grant_type","refresh_token"}};
            net.Headers["User-Agent"]="Drift/2.0";
            byte[] response;
            try{response=await net.UploadValuesTaskAsync(new Uri("https://discord.com/api/oauth2/token"),"POST",values);}
            catch(WebException e){
                using(var r=e.Response as HttpWebResponse){
                    if(r!=null&&((int)r.StatusCode==400||(int)r.StatusCode==401)){
                        if(File.Exists(SessionFile))File.Delete(SessionFile);
                        throw new IOException("Your session expired. Please sign in again.");
                    }
                    throw new IOException("Discord is unavailable.");
                }
            }
            if(loginState!=state)throw new IOException("Signed out.");
            SetTokens(state,json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(response)));
            homeBearer=state.access;homeSession=null;Persist(state);
        }
    }
    object Logged(){if(identity==null)return null;return new{name=username,space=identity.Substring(0,32),home=homeBearer==null?null:HomeOrigin};}
    string Vault(){
        if(identity==null)throw new Exception("Sign in to access your library.");
        string root=Path.Combine(BaseFolder,identity);Directory.CreateDirectory(root);return root;
    }
    async Task<object> Authenticate(MessageData m){
        string address=m.email.Trim().ToLowerInvariant();
        if(address.Length>150||!Regex.IsMatch(address,@"\A[^\s@]+@[^\s@]+\.[^\s@]+\z")||m.password.Length<12||m.password.Length>128)
            throw new Exception("Enter an email and a password of 12 to 128 characters.");
        string id=AccountId("mail:"+address);
        Directory.CreateDirectory(BaseFolder);
        var auth=Path.Combine(BaseFolder,id+".account");
        await Task.Run(()=>{
            var exists=File.Exists(auth);
            if(m.create&&exists)throw new Exception("That account is already set up on this PC. Sign in instead.");
            if(!m.create&&!exists)throw new Exception("Set up this email on this PC first with Create account.");
            var stored=exists?File.ReadAllLines(auth):null;
            byte[] salt=exists?Convert.FromBase64String(stored[0]):RandomBytes(24);
            string key;
            using(var derive=new Rfc2898DeriveBytes(m.password,salt,600000,HashAlgorithmName.SHA256))key=Convert.ToBase64String(derive.GetBytes(32));
            if(!exists){
                using(var writer=new StreamWriter(new FileStream(auth,FileMode.CreateNew,FileAccess.Write))){
                    writer.WriteLine(Convert.ToBase64String(salt));writer.WriteLine(key);
                }
            }else if(!Equal(stored[1],key))throw new Exception("Email or password did not match.");
        });
        StopHub();identity=id;username=address;return Logged();
    }
    static string Url64(byte[] b){return Convert.ToBase64String(b).TrimEnd('=').Replace('+','-').Replace('/','_');}
    TaskCompletionSource<bool> discordCancel;
    async Task<object> Discord(string client){
        if(!Regex.IsMatch(client??"",@"\A[1-9][0-9]{14,20}\z"))throw new Exception("Discord sign-in is unavailable in this build.");
        const string callback="http://127.0.0.1:43827/callback";
        string state=Url64(RandomBytes(24)),verifier=Url64(RandomBytes(48)),challenge=Url64(Hash(Encoding.ASCII.GetBytes(verifier)));
        string url="https://discord.com/oauth2/authorize?response_type=code&scope=identify&client_id="+client+"&redirect_uri="+Uri.EscapeDataString(callback)+"&state="+state+"&code_challenge_method=S256&code_challenge="+challenge;
        if(discordCancel!=null)throw new Exception("Discord sign-in is already running.");
        var listener=new TcpListener(IPAddress.Loopback,43827);listener.Start();
        var cancel=discordCancel=new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        string code=null;
        try{
            Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
            var expire=Task.Delay(TimeSpan.FromMinutes(10));
            while(code==null){
                var wait=listener.AcceptTcpClientAsync();
                var ready=await Task.WhenAny(wait,expire,cancel.Task);
                if(ready==cancel.Task)throw new Exception("Discord sign-in canceled.");
                if(ready==expire)throw new Exception("Discord sign-in timed out. Please try again.");
                using(var socket=await wait){
                    socket.ReceiveTimeout=5000;
                    var stream=socket.GetStream();
                    var read=new StreamReader(stream,Encoding.ASCII).ReadLineAsync();
                    if(await Task.WhenAny(read,Task.Delay(5000))!=read)continue;
                    var head=(await read??"").Split(' ');if(head.Length<2||!head[1].StartsWith("/callback?"))continue;
                    var q=HttpUtility.ParseQueryString(head[1].Substring(10));
                    if(!Equal(q["state"],state))continue;
                    if(cancel.Task.IsCompleted)throw new Exception("Discord sign-in canceled.");
                    var reply=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\nReturn to Drift to finish signing in.");
                    await stream.WriteAsync(reply,0,reply.Length);
                    code=q["code"];if(string.IsNullOrEmpty(code))throw new Exception("Discord access was declined.");
                }
            }
        }finally{discordCancel=null;listener.Stop();}
        using(var net=new WebClient()){
            net.Headers["User-Agent"]="Drift/2.0";net.Encoding=Encoding.UTF8;
            var values=new System.Collections.Specialized.NameValueCollection{
                {"client_id",client},{"code",code},{"grant_type","authorization_code"},{"redirect_uri",callback},{"code_verifier",verifier}};
            var res=await net.UploadValuesTaskAsync(new Uri("https://discord.com/api/oauth2/token"),"POST",values);
            var data=json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(res));
            net.Headers[HttpRequestHeader.Authorization]="Bearer "+data["access_token"];
            var user=json.Deserialize<Dictionary<string,object>>(await net.DownloadStringTaskAsync("https://discord.com/api/v10/users/@me"));
            var saved=new Remembered{owner=AccountId("discord:"+user["id"]),name="@"+user["username"],client=client,origin=HomeOrigin};
            SetTokens(saved,data);Persist(saved);UseSession(saved);
            Reveal();return Logged();
        }
    }
    static Entry[] ReadList(string folder){
        var entries=new List<Entry>();var ser=new JavaScriptSerializer();
        foreach(string f in Directory.GetFiles(folder,"*.meta")){
            try{
                var item=ser.Deserialize<Entry>(File.ReadAllText(f));
                if(!Entry.Valid(item.file)||Path.GetFileName(f)!=item.file+".meta")continue;
                item.size=new FileInfo(Path.Combine(folder,item.file)).Length;item.Validate();entries.Add(item);
            }catch{}
        }
        return entries.OrderByDescending(x=>x.created).ToArray();
    }
    static void WriteMeta(string file,Entry item){
        item.size=new FileInfo(file).Length;item.Validate();
        File.WriteAllText(file+".partial",new JavaScriptSerializer().Serialize(item),new UTF8Encoding(false));
        File.Move(file+".partial",file+".meta");
    }
    string Stage(string src){
        string dest=Path.Combine(session,TempName(Path.GetExtension(src).Substring(1)));
        File.Copy(src,dest);return dest;
    }
    string PickSaved(string name){
        if(!Entry.Valid(name))throw new IOException("Invalid file.");
        string f=Path.Combine(Vault(),name);if(!File.Exists(f+".meta"))throw new IOException("Mix unavailable.");return f;
    }
    string ViewFile(string name){return Expose(Stage(PickSaved(name)));}
    bool CopyFile(string file,string name){
        var source=PickSaved(file);string suffix=Path.GetExtension(source);
        string clean=new string(name.Where(c=>!Path.GetInvalidFileNameChars().Contains(c)).Take(110).ToArray());
        using(var d=new SaveFileDialog{Title="Export a copy",FileName=clean+" - Drift"+suffix,Filter="Media file|*"+suffix,OverwritePrompt=true}){
            if(d.ShowDialog(this)!=DialogResult.OK)return false;
            if(!d.FileName.EndsWith(suffix,StringComparison.OrdinalIgnoreCase)||paths.Contains(d.FileName,StringComparer.OrdinalIgnoreCase)||d.FileName.StartsWith(BaseFolder+"\\",StringComparison.OrdinalIgnoreCase))throw new Exception("Choose another output name with the same extension.");
            File.Copy(source,d.FileName,true);return true;
        }
    }
}
