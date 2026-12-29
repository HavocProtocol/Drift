package studio.drift.remix;

import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.file.Files;
import java.security.*;
import java.util.HashSet;
import java.util.HashMap;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

// Uses only the HTTPS origin bundled with the app. JS never sees an access token.
final class Home {
    final Account account;
    final String origin;
    volatile String credential;
    private String session;
    private long expires;
    private final HashMap<File,String> checked=new HashMap<>();
    void invalidate(){session=null;expires=0;}
    void signOut(){
        final String old=session;
        invalidate();checked.clear();
        if(old!=null)new Thread(()->{try{json(request("session","DELETE",old));}catch(Exception ignored){}},"End Drift session").start();
    }
    private String checkFile(File file)throws Exception{
        String stamp=file.length()+"-"+file.lastModified()+"-",previous=checked.get(file);
        if(previous!=null&&previous.startsWith(stamp))return previous.substring(stamp.length());
        String value=hash(file);checked.put(file,stamp+value);return value;
    }
    private static class Unauthorized extends IOException {}

    Home(Account a){
        account=a;
        String s=null;
        try(BufferedReader r=new BufferedReader(new InputStreamReader(a.context.getAssets().open("ui/home-origin.txt"),UTF_8))){
            String value=r.readLine().trim();
            if(value.matches("https://[a-z0-9][a-z0-9.-]*[a-z0-9](:[0-9]{1,5})?")&&new URL(value).getPort()<=65535)s=value;
        }catch(Exception ignored){}
        origin=s;
    }
    HttpsURLConnection request(String path,String method,String token)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(origin+"/v1/"+path).openConnection();
        c.setConnectTimeout(15000);c.setReadTimeout("session".equals(path)?15000:60000);
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);
        c.setRequestMethod(method);
        if(token==null){c.setConnectTimeout(6000);c.setReadTimeout(6000);return c;}
        c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Accept-Encoding","identity");
        c.setRequestProperty("User-Agent","Drift/2.0");
        String device=account.context.getSharedPreferences("drift-device",0).getString("id","");
        if(device.matches("[a-f0-9]{32}"))c.setRequestProperty("X-Drift-Device","Android/"+device);
        c.setRequestProperty("X-Drift-Version",account.context.getPackageManager().getPackageInfo(account.context.getPackageName(),0).versionName);
        if("POST".equals(method)&&path.equals("session")){c.setDoOutput(true);c.setFixedLengthStreamingMode(0);c.getOutputStream().close();}
        return c;
    }
    static int check(HttpsURLConnection c)throws IOException{
        int status=c.getResponseCode();
        if(status==503)throw new IOException("Drift Home is under maintenance or temporarily unavailable.");
        if(status==403)throw new IOException("Account suspended. Contact the administrator.");
        if(status==410)throw new Removed();
        if(status==401)throw new Unauthorized();
        if(status==413||status==507)throw new IOException("Drift Home storage or file limit reached.");
        if(status==409)throw new IOException("Another transfer or a conflicting recording prevented sync.");
        if(status/100!=2)throw new IOException("Drift Home is unavailable. Try again.");
        return status;
    }
    static JSONObject json(HttpsURLConnection c)throws Exception{
        try{
            check(c);
            try(InputStream in=c.getInputStream();ByteArrayOutputStream data=new ByteArrayOutputStream()){
                byte[] buffer=new byte[16384];int n;
                while((n=in.read(buffer))!=-1){
                    if(n+data.size()>8388608)throw new IOException("Drift Home response is too large.");
                    data.write(buffer,0,n);
                }
                return new JSONObject(new String(data.toByteArray(),UTF_8));
            }
        }finally{c.disconnect();}
    }
    static String hash(File f)throws Exception{
        MessageDigest d=MessageDigest.getInstance("SHA-256");
        try(InputStream stream=new FileInputStream(f)){
            byte[] buf=new byte[65536];int n;
            while((n=stream.read(buf))!=-1)d.update(buf,0,n);
        }
        return Account.hex(d.digest());
    }
    static void validate(JSONObject rec)throws Exception{
        String file=rec.getString("file");
        if(!Account.valid(file)||!file.substring(33).equals(rec.getString("format"))||
          rec.getInt("visual")<0||rec.getInt("visual")>7||rec.getString("name").length()>260||
          rec.getLong("size")<=0||rec.getLong("size")>4294967296L||
          !(rec.getDouble("seconds")>0&&rec.getDouble("seconds")<=2500)||
          !rec.getString("sha256").matches("[a-f0-9]{64}"))throw new IOException("Invalid mix metadata.");
    }
    static class Removed extends IOException{Removed(){super("Account removed. Sign in again.");}}
    JSONObject workspace(String data,String device)throws Exception{
        boolean studio=data.startsWith("#");
        if(!device.matches("[a-f0-9]{32}")||data.length()>(studio?264001:6000))throw new IOException("Invalid action.");
        android.content.SharedPreferences prefs=account.context.getSharedPreferences("drift-device",0);
        if(!device.equals(prefs.getString("id","")))prefs.edit().putString("id",device).apply();
        run(false);
        HttpsURLConnection c=request("workspace","POST",session);
        c.setRequestProperty("X-Drift-Device","Android/"+device);
        c.setDoOutput(true);
        if(studio){
            byte[] bytes=data.substring(1).getBytes(UTF_8);
            c.setRequestProperty("X-Drift-Project","1");c.setRequestProperty("Content-Type","application/json");
            c.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out=c.getOutputStream()){out.write(bytes);}
        }else{
            c.setRequestProperty("X-Drift-Change",Base64.encodeToString(data.getBytes(UTF_8),Base64.NO_WRAP));
            c.setFixedLengthStreamingMode(0);c.getOutputStream().close();
        }
        return json(c);
    }
    void progress(InputStream in,OutputStream out,long size,boolean upload)throws Exception{
        byte[] b=new byte[65536];long done=0,tick=0;
        while(done<size){
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
            int n=in.read(b,0,(int)Math.min(size-done,b.length));if(n<0)throw new EOFException();
            out.write(b,0,n);done+=n;
            long now=android.os.SystemClock.elapsedRealtime();
            if(account.app!=null&&(now-tick>=300||done==size)){tick=now;account.app.transfer(upload,done,size);}
        }
        out.flush();
    }
    String run(boolean sync)throws Exception{
        account.renew(false);
        try{return transfer(sync);}
        catch(Unauthorized denied){
            if(session==null)account.renew(true);
            invalidate();
            try{return transfer(sync);}
            catch(Unauthorized expired){invalidate();throw new IOException("Your session expired. Sign in again.");}
        }
    }
    private String transfer(boolean sync)throws Exception{
        final String auth=credential,owner=account.owner;
        if(origin==null||owner==null||auth==null)throw new IOException("Sign in with Discord first.");
        File dir=sync?account.folder():null;
        if(session==null||expires<=System.currentTimeMillis()+60000){
            invalidate();
            JSONObject login=json(request("session","POST",auth));
            String key=login.getString("session");
            if(!key.matches("[a-zA-Z0-9_-]{43}"))throw new IOException("Invalid Drift Home response.");
            expires=login.getLong("expires");session=key;
        }
        String token=session;
        if(!sync)return "Account connected.";
        int sent=0,received=0;
        JSONObject index=json(request("items","GET",token));
        JSONArray gone=index.optJSONArray("deleted");
        HashSet<String> removed=new HashSet<>();
        for(int i=0;gone!=null&&i<gone.length();i++){
            JSONObject old=gone.getJSONObject(i);String name=old.getString("file");
            if(!Account.valid(name)||!owner.equals(account.owner))throw new IOException("Invalid removal.");
            File path=new File(dir,name);removed.add(name);
            if(path.isFile()&&hash(path).equals(old.getString("sha256"))){
                Files.delete(path.toPath());Files.deleteIfExists(new File(path+".meta").toPath());checked.remove(path);
            }
        }
        JSONArray remote=index.getJSONArray("items"),local=account.list(dir);
        HashSet<String> existing=new HashSet<>();
        for(int i=0;i<remote.length();i++){
            if(!owner.equals(account.owner)||credential!=auth)throw new IOException("Signed out.");
            JSONObject rec=remote.getJSONObject(i);validate(rec);
            String name=rec.getString("file"),digest=rec.getString("sha256");
            if(!existing.add(name))throw new IOException("Duplicate file in index.");
        }
        boolean tooLarge=false;
        for(int i=0;i<local.length();i++){
            if(!owner.equals(account.owner)||credential!=auth)throw new IOException("Signed out.");
            JSONObject rec=local.getJSONObject(i);String name=rec.getString("file");
            if(existing.contains(name)||removed.contains(name))continue;
            File file=new File(dir,name);
            if(file.length()>index.getLong("maximum")){tooLarge=true;continue;}
            HttpsURLConnection c=request("items/"+name,"PUT",token);
            try{
                c.setDoOutput(true);c.setFixedLengthStreamingMode(file.length());
                c.setRequestProperty("Content-Type","application/octet-stream");
                c.setRequestProperty("X-Drift-SHA256",checkFile(file));
                c.setRequestProperty("X-Drift-Meta",Base64.encodeToString(rec.toString().getBytes(UTF_8),Base64.NO_WRAP));
                try(InputStream in=new FileInputStream(file);OutputStream out=c.getOutputStream()){
                    progress(in,out,file.length(),true);
                }
                if(check(c)==201)sent++;
            }finally{c.disconnect();}
        }
        for(int i=0;i<remote.length();i++){
            if(!owner.equals(account.owner)||credential!=auth)throw new IOException("Signed out.");
            JSONObject rec=remote.getJSONObject(i);
            String name=rec.getString("file"),digest=rec.getString("sha256");
            File file=new File(dir,name);long size=rec.getLong("size");
            if(file.exists()){
                if(file.length()!=size||!checkFile(file).equals(digest))throw new IOException("Different mixes share one ID. Both copies were kept.");
                if(!new File(file.getPath()+".meta").exists())account.meta(file,rec);
                continue;
            }
            if(size+16777216L>dir.getUsableSpace())throw new IOException("Not enough storage.");
            File tmp=new File(dir,Main.uuid()+".download");
            HttpsURLConnection c=request("items/"+name,"GET",token);
            try{
                check(c);
                if(c.getContentLengthLong()!=size)throw new IOException("Size mismatch.");
                try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(tmp)){
                    progress(in,out,size,false);
                }
                if(!owner.equals(account.owner)||auth!=credential||!hash(tmp).equals(digest))throw new IOException("Transfer interrupted or corrupt.");
                Files.move(tmp.toPath(),file.toPath());account.meta(file,rec);received++;
            }finally{c.disconnect();tmp.delete();}
        }
        if(tooLarge)throw new IOException("A mix exceeds the Drift Home file limit.");
        return "Synced · "+received+" received · "+sent+" sent";
    }
}
