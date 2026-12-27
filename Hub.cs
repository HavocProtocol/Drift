using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Linq;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Web.Script.Serialization;
class Packet {
    public string op{get;set;} public string token{get;set;} public string owner{get;set;}
    public string file{get;set;} public Entry item{get;set;}
}
partial class Studio{
    TcpListener listener;
    TcpClient connected;
    string linkSecret;
    X509Certificate2 cert;
    static string Fingerprint(X509Certificate2 c){return Hex(Hash(c.RawData)).Substring(0,24);}
    X509Certificate2 LoadCertificate(){
        Directory.CreateDirectory(BaseFolder);
        var path=Path.Combine(BaseFolder,"host.dat");var scope=DataProtectionScope.CurrentUser;
        if(!File.Exists(path)){
            using(var rsa=new RSACng(2048)){
                var req=new CertificateRequest("CN=Drift Sync",rsa,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1);
                req.CertificateExtensions.Add(new X509BasicConstraintsExtension(false,false,0,true));
                req.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature|X509KeyUsageFlags.KeyEncipherment,true));
                using(var c=req.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1),DateTimeOffset.UtcNow.AddYears(5))){
                    File.WriteAllBytes(path,ProtectedData.Protect(c.Export(X509ContentType.Pfx),null,scope));
                }
            }
        }
        return new X509Certificate2(ProtectedData.Unprotect(File.ReadAllBytes(path),null,scope),(string)null,X509KeyStorageFlags.UserKeySet);
    }
    void StopHub(){
        var old=listener;listener=null;if(old!=null)old.Stop();linkSecret=null;
        if(connected!=null)connected.Close();
    }
    static bool Private(IPAddress ip){
        var b=ip.GetAddressBytes();return b.Length==4&&(b[0]==10||b[0]==192&&b[1]==168||b[0]==172&&b[1]>=16&&b[1]<=31);
    }
    async Task<object> ToggleHub(bool enabled){
        StopHub();string folder=Vault();if(!enabled){Delete(Path.Combine(folder,"paired.key"));return null;}
        if(cert==null)cert=await Task.Run(()=>LoadCertificate());
#if TEST
        var ip=IPAddress.Loopback;
#else
        var ip=NetworkInterface.GetAllNetworkInterfaces().Where(n=>n.OperationalStatus==OperationalStatus.Up)
            .OrderByDescending(n=>n.GetIPProperties().GatewayAddresses.Count)
            .SelectMany(n=>n.GetIPProperties().UnicastAddresses).Select(x=>x.Address).FirstOrDefault(Private);
        if(ip==null)throw new Exception("Connect your PC to a private Wi-Fi or Ethernet network.");
#endif
        var server=new TcpListener(ip,43829);server.Start(3);listener=server;
        linkSecret=Hex(RandomBytes(8));var display=Fingerprint(cert)+linkSecret;
        Task loop=AcceptConnections(server,folder,identity);
        return new{host=ip.ToString(),pin=string.Join("-",Enumerable.Range(0,10).Select(i=>display.Substring(i*4,4)))};
    }
    async Task AcceptConnections(TcpListener server,string root,string owner){
        while(listener==server&&!closing){
            try{
                using(var client=await server.AcceptTcpClientAsync()){
                    connected=client;
                    bool received=await Task.Run(()=>Exchange(client,root,owner,server));
                    if(!closing&&listener==server)Send(new{command="refresh",received,paired=linkSecret==null});
                }
            }catch(Exception){if(listener!=server)return;}
            finally{connected=null;}
        }
    }
    static void WritePacket(Stream s,object packet){
        var data=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(packet));
        var size=BitConverter.GetBytes(IPAddress.HostToNetworkOrder(data.Length));s.Write(size,0,4);s.Write(data,0,data.Length);s.Flush();
    }
    static void PipeBytes(Stream s,Stream d,long length){
        var buf=new byte[65536];
        while(length>0){int n=s.Read(buf,0,(int)Math.Min(length,buf.Length));if(n<=0)throw new EndOfStreamException();d.Write(buf,0,n);length-=n;}
    }
    static Packet ReadPacket(Stream s){
        using(var data=new MemoryStream()){
            PipeBytes(s,data,4);int n=IPAddress.NetworkToHostOrder(BitConverter.ToInt32(data.ToArray(),0));
            if(n<=0||n>8192)throw new IOException();data.SetLength(0);PipeBytes(s,data,n);
            return new JavaScriptSerializer().Deserialize<Packet>(Encoding.UTF8.GetString(data.ToArray()));
        }
    }
    bool Exchange(TcpClient client,string folder,string owner,TcpListener server){
        bool received=false;
        client.ReceiveTimeout=12000;client.SendTimeout=20000;
        using(var tls=new SslStream(client.GetStream(),false)){
            tls.AuthenticateAsServer(cert,false,SslProtocols.Tls12,false);
            var hello=ReadPacket(tls);
            var keyfile=Path.Combine(folder,"paired.key");
            var fresh=Equal(linkSecret,hello.token);
            if(listener!=server||hello.op!="hello"||!Equal(hello.owner,owner)||(!fresh&&(!File.Exists(keyfile)||!Equal(File.ReadAllText(keyfile),AccountId(hello.token??""))))){
                WritePacket(tls,new{error="Use the same signed-in identity and a current pairing code."});return false;
            }
            var token=hello.token;
            if(fresh){
                token=Hex(RandomBytes(32));File.WriteAllText(keyfile,AccountId(token));linkSecret=null;
            }
            var items=ReadList(folder);WritePacket(tls,new{items,token});
            while(listener==server){
                var m=ReadPacket(tls);if(m.op=="end")break;
                if(m.op=="get"){
                    var item=items.First(x=>x.file==m.file);
                    WritePacket(tls,item);
                    using(var input=File.OpenRead(Path.Combine(folder,item.file)))PipeBytes(input,tls,item.size);
                    tls.Flush();
                }else if(m.op=="put"){
                    var item=m.item;item.Validate();var dest=Path.Combine(folder,item.file);
                    bool needed=!File.Exists(dest);WritePacket(tls,new{needed});
                    if(!needed)continue;
                    var tmp=Path.Combine(folder,TempName("download"));
                    try{
                        using(var f=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write))PipeBytes(tls,f,item.size);
                        lock(libraryMove){
                            if(!File.Exists(dest)){File.Move(tmp,dest);WriteMeta(dest,item);received=true;}
                        }
                        WritePacket(tls,new{ok=true});
                    }finally{Delete(tmp);}
                }else break;
            }
        }
        return received;
    }
}
