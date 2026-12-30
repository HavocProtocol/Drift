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
    private volatile HttpsURLConnection libraryRequest;
    private android.net.ConnectivityManager.NetworkCallback networkWatch;
    void interruptTransfer(){
        final HttpsURLConnection current=libraryRequest;
        if(current!=null)new Thread(()->{
            try{current.disconnect();}catch(RuntimeException ignored){}
        },"Close interrupted library transfer").start();
    }
    void watchNetwork(){
        android.net.ConnectivityManager manager=account.context.getSystemService(android.net.ConnectivityManager.class);
        networkWatch=new android.net.ConnectivityManager.NetworkCallback(){
            private android.net.Network route=manager.getActiveNetwork();
            private void notifyApp(){
                interruptTransfer();
                Main app=account.app;
                app.runOnUiThread(()->{
                    if(app.isDestroyed()||app.isFinishing()||account.owner==null)return;
                    app.web.evaluateJavascript("window.driftNetworkChanged?.()",null);
                    if(!app.resumed&&credential!=null)LibraryJob.later(app);
                });
            }
            @Override public void onAvailable(android.net.Network network){
                if(!network.equals(route)){route=network;notifyApp();}
            }
            @Override public void onLost(android.net.Network network){
                if(network.equals(route)){route=null;notifyApp();}
            }
        };
        try{manager.registerDefaultNetworkCallback(networkWatch);}
        catch(RuntimeException ignored){networkWatch=null;} // WebView reconnect and scheduled checks remain active.
    }
    void stopWatching(){
        if(networkWatch==null)return;
        try{account.context.getSystemService(android.net.ConnectivityManager.class).unregisterNetworkCallback(networkWatch);}
        catch(IllegalArgumentException ignored){}
        networkWatch=null;
    }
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
        if(studio&&!data.startsWith("#{\"op\":\"hub\""))requireNetwork();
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
    static boolean wifiOnly(Account a){
        return a!=null&&a.owner!=null&&new File(new File(a.root,a.owner),".wifi-only").isFile();
    }
    boolean paused(){
        if(!wifiOnly(account))return false;
        android.net.ConnectivityManager manager=account.context.getSystemService(android.net.ConnectivityManager.class);
        android.net.NetworkCapabilities caps=manager.getNetworkCapabilities(manager.getActiveNetwork());
        return caps==null||!caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI)
            ||caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_CELLULAR);
    }
    void requireNetwork()throws IOException{
        if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
        if(paused())throw new IOException("Waiting for Wi-Fi.");
    }
    // Keep pending records and a bounded history within this account's private folder.
    static final class Journal {
        final File path;
        final JSONObject data,rows,online,restoring;
        Journal(File dir)throws Exception{
            path=new File(dir,".transfers.json");
            data=path.isFile()?new JSONObject(new String(Files.readAllBytes(path.toPath()),UTF_8)):new JSONObject();
            rows=data.has("rows")?data.getJSONObject("rows"):new JSONObject();
            online=data.has("online")?data.getJSONObject("online"):new JSONObject();
            restoring=data.has("restoring")?data.getJSONObject("restoring"):new JSONObject();
            data.put("rows",rows).put("online",online).put("restoring",restoring);
        }
        static JSONArray values(JSONObject obj)throws Exception{
            JSONArray array=new JSONArray();
            for(java.util.Iterator<String> it=obj.keys();it.hasNext();)array.put(obj.getJSONObject(it.next()));
            return array;
        }
        void save()throws Exception{
            java.util.ArrayList<JSONObject> history=new java.util.ArrayList<>();
            for(java.util.Iterator<String> it=rows.keys();it.hasNext();){
                JSONObject rec=rows.getJSONObject(it.next());
                if("complete".equals(rec.optString("state")))history.add(rec);
            }
            if(history.size()>60){
                history.sort((a,b)->Long.compare(b.optLong("updated"),a.optLong("updated")));
                for(int i=60;i<history.size();i++)rows.remove(history.get(i).getString("file"));
            }
            File part=new File(path+".new");
            Files.write(part.toPath(),data.toString().getBytes(UTF_8));
            Files.move(part.toPath(),path.toPath(),java.nio.file.StandardCopyOption.ATOMIC_MOVE,java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        }
        JSONObject queue(JSONObject rec,boolean upload)throws Exception{
            String name=rec.getString("file");
            JSONObject row=rows.optJSONObject(name);
            if(row==null||"complete".equals(row.optString("state"))||row.optBoolean("upload")!=upload||row.optLong("size")!=rec.getLong("size")){
                row=new JSONObject().put("file",name).put("name",rec.getString("name")).put("size",rec.getLong("size"))
                    .put("upload",upload).put("state","queued").put("done",0).put("updated",System.currentTimeMillis());
                rows.put(name,row);
            }
            return row;
        }
        void finish(JSONObject row)throws Exception{
            row.put("state","complete").put("done",row.getLong("size")).put("updated",System.currentTimeMillis())
                .put("retry",0).put("network",false).remove("error");
        }
        void failed(JSONObject row,String reason)throws Exception{
            long now=System.currentTimeMillis();
            int attempts=row.optInt("attempts")+1;
            int[] delays={3000,8000,20000,45000,120000,300000};
            row.put("state","waiting").put("error",reason).put("updated",now).put("attempts",attempts)
                .put("retry",now+delays[Math.min(5,attempts-1)]);
        }
    }
    JSONObject transfers(JSONObject m)throws Exception{
        String owner=account.owner;
        if(owner==null||credential==null||!owner.substring(0,32).equals(m.getString("name")))throw new IOException("Sign in with Discord first.");
        File dir=new File(account.root,owner);dir.mkdirs();
        Journal journal=new Journal(dir);
        String action=m.getString("data"),copy=null;
        if("wifi".equals(action)){
            File flag=new File(dir,".wifi-only");
            if(m.getBoolean("enabled"))Files.write(flag.toPath(),new byte[]{1});else Files.deleteIfExists(flag.toPath());
            LibraryJob.schedule(account.context);
        }else if("prepare".equals(action)||"reconnect".equals(action)){
            boolean changed=false;
            for(java.util.Iterator<String> it=journal.rows.keys();it.hasNext();){
                String name=it.next();
                JSONObject row=journal.rows.getJSONObject(name);
                if("active".equals(row.optString("state"))&&Account.valid(name)){
                    if(!row.optBoolean("upload"))row.put("done",Math.min(row.optLong("size"),new File(dir,name+".download").length()));
                    row.put("state","waiting").put("retry",0).put("error","Interrupted. Will resume automatically.");changed=true;
                }
                if("reconnect".equals(action)&&row.optBoolean("network")&&row.optLong("retry")>0){row.put("retry",0);changed=true;}
            }
            JSONArray records=account.list(dir);
            for(int i=0;i<records.length();i++){
                JSONObject rec=records.getJSONObject(i);
                if(rec.optLong("created")<=journal.data.optLong("observed")||journal.rows.has(rec.getString("file")))continue;
                journal.queue(rec,true);changed=true;
            }
            if(changed)journal.save();
        }else if(!"read".equals(action)){
            String name=m.getString("file");
            if(!Account.valid(name))throw new IOException("Invalid mix.");
            File file=new File(dir,name);
            if("offline".equals(action)){
                if(!file.exists()&&journal.online.has(name)){
                    journal.restoring.put(name,true);journal.queue(journal.online.getJSONObject(name),false);
                }else{journal.online.remove(name);journal.restoring.remove(name);}
            }else if("online".equals(action)&&journal.restoring.remove(name)!=null){
                Files.deleteIfExists(new File(file+".download").toPath());journal.rows.remove(name);
            }
            else{
                if(!file.isFile())throw new IOException("Make this mix available offline first.");
                JSONObject rec=new JSONObject(new String(Files.readAllBytes(new File(file+".meta").toPath()),UTF_8));
                rec.put("size",file.length());
                if("online".equals(action))journal.online.put(name,rec);
                else if("copy".equals(action)||("split".equals(action)&&journal.rows.has(name)&&"conflict".equals(journal.rows.getJSONObject(name).optString("state")))){
                    copy=Main.uuid()+name.substring(32);
                    File target=new File(dir,copy);
                    Files.copy(file.toPath(),target.toPath());account.meta(target,rec.put("file",copy));
                    if("split".equals(action)&&hash(target).equals(hash(file))){
                        Files.delete(file.toPath());Files.deleteIfExists(new File(file+".meta").toPath());checked.remove(file);
                        journal.rows.remove(name);journal.online.remove(name);
                    }
                }else throw new IOException("Invalid library action.");
            }
            journal.save();
        }
        if(!owner.equals(account.owner))throw new IOException("Signed out.");
        return new JSONObject().put("wifi",wifiOnly(account)).put("paused",paused()).put("lastMedia",journal.data.optLong("lastMedia")).put("rows",Journal.values(journal.rows))
            .put("online",Journal.values(journal.online)).put("restoring",journal.restoring.names()).put("copy",copy);
    }
    void progress(InputStream in,OutputStream out,long start,long end,JSONObject row,Journal journal)throws Exception{
        byte[] b=new byte[65536];long done=start,tick=0,size=row.getLong("size");
        boolean upload=row.getBoolean("upload");
        while(done<end){
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
            int n=in.read(b,0,(int)Math.min(end-done,b.length));if(n<0)throw new EOFException();
            out.write(b,0,n);done+=n;
            long now=android.os.SystemClock.elapsedRealtime();
            if(now-tick>=300||done==end){
                tick=now;requireNetwork();
                if(!upload&&System.currentTimeMillis()-row.optLong("updated")>1500){
                    row.put("done",done).put("updated",System.currentTimeMillis());journal.save();
                }
                if(account.app!=null)account.app.transfer(upload,done,size);
            }
        }
        out.flush();
    }
    String run(boolean sync)throws Exception{
        if(sync)requireNetwork();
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
        requireNetwork();
        Journal journal=new Journal(dir);
        JSONObject index;
        try{index=json(libraryRequest=request("items","GET",token));}finally{libraryRequest=null;}
        JSONArray gone=index.optJSONArray("deleted");
        HashSet<String> removed=new HashSet<>();
        boolean dirty=false;
        for(int i=0;gone!=null&&i<gone.length();i++){
            JSONObject old=gone.getJSONObject(i);String name=old.getString("file");
            if(!Account.valid(name)||!owner.equals(account.owner))throw new IOException("Invalid removal.");
            File path=new File(dir,name);removed.add(name);
            dirty|=journal.online.remove(name)!=null;dirty|=journal.rows.remove(name)!=null;
            dirty|=journal.restoring.remove(name)!=null;
            Files.deleteIfExists(new File(path+".download").toPath());
            if(path.isFile()&&hash(path).equals(old.getString("sha256"))){
                Files.delete(path.toPath());Files.deleteIfExists(new File(path+".meta").toPath());checked.remove(path);dirty=true;
            }
        }
        JSONArray remote=index.getJSONArray("items"),local=account.list(dir),pending=new JSONArray();
        HashSet<String> existing=new HashSet<>();
        HashMap<String,String> sources=new HashMap<>();
        HashMap<String,File> copies=new HashMap<>();
        for(int i=0;i<remote.length();i++){
            JSONObject rec=remote.getJSONObject(i);validate(rec);
            String name=rec.getString("file"),digest=rec.getString("sha256");
            if(!existing.add(name))throw new IOException("Duplicate file in index.");
            sources.put(digest+rec.getString("format"),name);
        }
        for(int i=0;i<local.length();i++){
            JSONObject rec=local.getJSONObject(i);String name=rec.getString("file");
            if(rec.optLong("created")>journal.data.optLong("observed")){journal.data.put("observed",rec.getLong("created"));dirty=true;}
            if(existing.contains(name)||removed.contains(name))continue;
            pending.put(rec);journal.queue(rec,true);
        }
        for(int i=0;i<remote.length();i++){
            if(!owner.equals(account.owner)||credential!=auth)throw new IOException("Signed out.");
            JSONObject rec=remote.getJSONObject(i);
            String name=rec.getString("file"),digest=rec.getString("sha256");
            File file=new File(dir,name);
            if(file.exists()){
                if(file.length()!=rec.getLong("size")||!checkFile(file).equals(digest)){
                    journal.queue(rec,false).put("state","conflict").put("error","Different mixes share one ID. Both copies were kept.");
                    dirty=true;continue;
                }
                JSONObject row=journal.rows.optJSONObject(name);
                if(row!=null&&!"complete".equals(row.optString("state"))){journal.finish(row);dirty=true;}
                if(journal.restoring.remove(name)!=null){journal.online.remove(name);dirty=true;}
                if(journal.online.has(name)){
                    if(!hash(file).equals(digest))continue;
                    Files.delete(file.toPath());Files.deleteIfExists(new File(file+".meta").toPath());checked.remove(file);
                    dirty=true;
                }else{
                    if(!new File(file+".meta").exists())account.meta(file,rec);
                    copies.put(digest+rec.getString("format"),file);
                }
            }else if(!journal.online.has(name)||journal.restoring.has(name)){
                pending.put(rec);journal.queue(rec,false);
            }
        }
        if(dirty||pending.length()>0)journal.save();
        for(int i=0;i<pending.length();i++){
            if(!owner.equals(account.owner)||credential!=auth)throw new IOException("Signed out.");
            requireNetwork();
            JSONObject rec=pending.getJSONObject(i);
            String name=rec.getString("file"),format=rec.getString("format");
            File file=new File(dir,name),tmp=new File(file+".download");
            JSONObject row=journal.rows.getJSONObject(name);
            long size=rec.getLong("size"),now=System.currentTimeMillis(),retry=row.optLong("retry");
            if(retry>now&&retry<=now+300000L)continue;
            row.put("state","active").put("updated",now).put("retry",0).put("network",false).remove("error");
            journal.save();
            try{
                if(row.getBoolean("upload")){
                    if(size>index.getLong("maximum")){journal.failed(row,"Mix exceeds the server file limit.");continue;}
                    String digest=checkFile(file);
                    boolean modern=index.optInt("transferVersion")>=1;
                    JSONArray parts=index.optJSONArray("partial");
                    long offset=0;
                    for(int j=0;modern&&parts!=null&&j<parts.length();j++){
                        JSONObject p=parts.getJSONObject(j);
                        long done=p.optLong("done");
                        if(name.equals(p.optString("file"))&&size==p.optLong("size")&&digest.equals(p.optString("sha256"))&&done>0&&done<size)offset=done;
                    }
                    row.put("done",offset).put("resumed",offset);
                    String source=modern&&offset==0?sources.get(digest+format):null;
                    try(FileInputStream in=new FileInputStream(file)){
                        in.getChannel().position(offset);
                        while(offset<size){
                            requireNetwork();
                            long count=source!=null?0:Math.min(size-offset,modern?4194304L:size);
                            HttpsURLConnection c=libraryRequest=request("items/"+name,"PUT",token);
                            try{
                                c.setDoOutput(true);c.setFixedLengthStreamingMode(count);
                                c.setRequestProperty("Content-Type","application/octet-stream");
                                c.setRequestProperty("X-Drift-SHA256",digest);
                                c.setRequestProperty("X-Drift-Meta",Base64.encodeToString(rec.toString().getBytes(UTF_8),Base64.NO_WRAP));
                                if(modern){
                                    c.setRequestProperty("X-Drift-Size",Long.toString(size));
                                    c.setRequestProperty("X-Drift-Offset",Long.toString(offset));
                                    if(source!=null)c.setRequestProperty("X-Drift-Source",source);
                                }
                                try(OutputStream out=c.getOutputStream()){
                                    if(count>0)progress(in,out,offset,offset+count,row,journal);
                                }
                                int status=check(c);
                                if(status==201)sent++;
                                if(status==202&&count>0&&offset+count<size){
                                    offset+=count;row.put("done",offset).put("updated",System.currentTimeMillis());journal.save();continue;
                                }
                                if(status!=200&&status!=201)throw new IOException("Upload incomplete.");
                                break;
                            }finally{c.disconnect();}
                        }
                    }
                    sources.put(digest+format,name);copies.put(digest+format,file);
                }else{
                    String digest=rec.getString("sha256");
                    File existingCopy=copies.get(digest+format);
                    long start=tmp.length();
                    if(start>size){Files.delete(tmp.toPath());start=0;}
                    row.put("done",start).put("resumed",start);
                    if(size-start+16777216L>dir.getUsableSpace()){
                        journal.failed(row,"Not enough storage on this device.");continue;
                    }
                    if(start==0&&existingCopy!=null)Files.copy(existingCopy.toPath(),tmp.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                    else if(start<size){
                        HttpsURLConnection c=libraryRequest=request("items/"+name,"GET",token);
                        try{
                            if(start>0&&index.optInt("transferVersion")>=1)c.setRequestProperty("Range","bytes="+start+"-");
                            int status=check(c);
                            if(status==200){start=0;row.put("done",0).put("resumed",0);}
                            else if(status!=206||!("bytes "+start+"-"+(size-1)+"/"+size).equals(c.getHeaderField("Content-Range")))
                                throw new IOException("Invalid transfer range.");
                            if(c.getContentLengthLong()!=size-start)throw new IOException("Size mismatch.");
                            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(tmp,start>0)){
                                progress(in,out,start,size,row,journal);
                            }
                        }finally{c.disconnect();}
                    }
                    if(!owner.equals(account.owner)||auth!=credential)throw new IOException("Signed out.");
                    if(!hash(tmp).equals(digest)){
                        Files.delete(tmp.toPath());row.put("done",0);journal.failed(row,"Checksum mismatch. Download will restart.");continue;
                    }
                    Files.move(tmp.toPath(),file.toPath());
                    if(!new File(file+".meta").exists())account.meta(file,rec);
                    journal.restoring.remove(name);journal.online.remove(name);
                    copies.put(digest+format,file);received++;
                }
                journal.finish(row);
            }catch(IOException e){
                if(!row.optBoolean("upload"))row.put("done",tmp.length());
                String reason=e.getMessage();
                if("Drift Home storage or file limit reached.".equals(reason)||"Another transfer or a conflicting recording prevented sync.".equals(reason)){
                    journal.failed(row,reason);continue;
                }
                row.put("network",true);
                journal.failed(row,paused()?"Waiting for Wi-Fi.":e instanceof Unauthorized?"Renewing your sign-in.":
                    e instanceof SocketTimeoutException?"Connection timed out.":"Transfer interrupted. Check storage and connection.");
                throw e;
            }finally{libraryRequest=null;journal.save();}
        }
        boolean complete=true;
        for(java.util.Iterator<String> it=journal.rows.keys();it.hasNext();){
            if(!"complete".equals(journal.rows.getJSONObject(it.next()).optString("state"))){complete=false;break;}
        }
        if(complete&&owner.equals(account.owner)){journal.data.put("lastMedia",System.currentTimeMillis());journal.save();}
        return "Synced · "+received+" received · "+sent+" sent";
    }
}
