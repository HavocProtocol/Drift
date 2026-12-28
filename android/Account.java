package studio.drift.remix;
import android.content.*;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.file.Files;
import java.security.*;
import java.security.cert.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.PBEKeySpec;
import javax.net.ssl.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;
class Account {
    final Main app;
    final Context context;
    final SharedPreferences prefs;
    final File root;
    volatile String owner,user;
    volatile Socket active;
    final Home home;
    Account(Context a){context=a;app=a instanceof Main?(Main)a:null;prefs=a.getSharedPreferences("drift",0);root=new File(a.getFilesDir(),"library");root.mkdirs();home=new Home(this);}
    static byte[] random(int n){byte[] b=new byte[n];new SecureRandom().nextBytes(b);return b;}
    static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.US,"%02x",x&255));return s.toString();}
    static byte[] digest(byte[] b)throws Exception{return MessageDigest.getInstance("SHA-256").digest(b);}
    static String id(String s)throws Exception{return hex(digest(s.getBytes(UTF_8)));}
    static String url64(byte[] b){return Base64.encodeToString(b,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);}
    private JSONObject saved;
    private static final String SIGNIN="discord-session-v1";
    private SecretKey deviceKey()throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(SIGNIN))return (SecretKey)ks.getKey(SIGNIN,null);
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new android.security.keystore.KeyGenParameterSpec.Builder(SIGNIN,
            android.security.keystore.KeyProperties.PURPOSE_ENCRYPT|android.security.keystore.KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
        return gen.generateKey();
    }
    private void persist(JSONObject state)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,deviceKey());
        String record=url64(cipher.getIV())+"."+url64(cipher.doFinal(state.toString().getBytes(UTF_8)));
        if(!prefs.edit().putString(SIGNIN,record).commit())throw new IOException("Could not remember this sign-in.");
    }
    private void activate(JSONObject state)throws Exception{
        user=state.getString("user");owner=state.getString("owner");saved=state;
        home.credential=home.origin==null?null:state.getString("access");
    }
    JSONObject restore()throws Exception{
        String value=prefs.getString(SIGNIN,null);
        if(owner!=null||value==null)return session();
        try{
            String[] parts=value.split("\\.");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,deviceKey(),new javax.crypto.spec.GCMParameterSpec(128,Base64.decode(parts[0],Base64.URL_SAFE)));
            JSONObject data=new JSONObject(new String(cipher.doFinal(Base64.decode(parts[1],Base64.URL_SAFE)),UTF_8));
            if(data.getString("owner").matches("[a-f0-9]{64}")&&data.getString("origin").equals(String.valueOf(home.origin))&&
               (data.getLong("until")>System.currentTimeMillis()||!data.optString("refresh").isEmpty()))activate(data);
        }catch(Exception unavailable){return null;}
        return session();
    }
    private void tokens(JSONObject state,JSONObject result)throws Exception{
        state.put("access",result.getString("access_token")).put("until",System.currentTimeMillis()+1000L*result.getLong("expires_in"));
        if(result.has("refresh_token"))state.put("refresh",result.getString("refresh_token"));
        persist(state);activate(state);
    }
    // Only the jobs executor refreshes credentials or changes accounts.
    void renew(boolean force)throws Exception{
        if(saved==null||(!force&&saved.getLong("until")>System.currentTimeMillis()+60000))return;
        String refresh=saved.optString("refresh");
        if(refresh.isEmpty())throw new IOException("Your session expired. Sign in again.");
        JSONObject result=api("oauth2/token","client_id="+Uri.encode(saved.getString("client"))+
            "&grant_type=refresh_token&refresh_token="+Uri.encode(refresh),null);
        tokens(saved,result);home.invalidate();
    }
    JSONObject session()throws Exception{return owner==null?null:new JSONObject().put("name",user).put("space",owner.substring(0,32)).put("home",home.credential==null?null:home.origin);}
    JSONObject login(JSONObject m)throws Exception{
        String mail=m.getString("email").trim().toLowerCase(Locale.ROOT),pw=m.getString("password");
        if(mail.length()>150||!mail.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")||pw.length()<12||pw.length()>128)throw new IOException("Use an email and a password of 12 to 128 characters.");
        String key=id("mail:"+mail);String record=prefs.getString(key,null);
        if(m.getBoolean("create")&&record!=null)throw new IOException("Account already exists here. Sign in.");
        if(!m.getBoolean("create")&&record==null)throw new IOException("Set up this email on this phone first with Create account.");
        byte[] salt=record==null?random(24):Base64.decode(record.split(":")[0],Base64.URL_SAFE);
        PBEKeySpec spec=new PBEKeySpec(pw.toCharArray(),salt,600000,256);
        byte[] derived=SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();spec.clearPassword();
        if(record==null)prefs.edit().putString(key,url64(salt)+":"+url64(derived)).commit();
        else if(!MessageDigest.isEqual(derived,Base64.decode(record.split(":")[1],Base64.URL_SAFE)))throw new IOException("Incorrect email or password.");
        user=mail;owner=key;return session();
    }
    void logout()throws Exception{
        if(!prefs.edit().remove(SIGNIN).commit())throw new IOException("Could not clear saved sign-in.");
        LibraryJob.cancel(context);saved=null;home.signOut();home.credential=null;owner=null;user=null;Socket s=active;if(s!=null)s.close();}
    void forget()throws Exception{prefs.edit().remove("link."+owner).apply();Socket s=active;if(s!=null)s.close();}
    File folder()throws IOException{
        String account=owner;if(account==null)throw new IOException("Sign in first.");
        File f=new File(root,account);f.mkdirs();return f;
    }
    static boolean valid(String s){return s.matches("[0-9a-f]{32}\\.(mp3|mp4)");}
    File file(String name)throws IOException{
        if(!valid(name))throw new IOException("Invalid file name.");
        return new File(folder(),name);
    }
    JSONArray list(File dir)throws Exception{
        ArrayList<JSONObject> records=new ArrayList<>();
        for(File f:dir.listFiles()){
            if(!f.getName().endsWith(".meta"))continue;
            try{
                JSONObject rec=new JSONObject(new String(Files.readAllBytes(f.toPath()),UTF_8));
                String key=rec.getString("file");
                if(!valid(key)||!f.getName().equals(key+".meta"))continue;
                File entry=new File(dir,key);if(entry.isFile())records.add(rec.put("size",entry.length()));
            }catch(Exception ignored){}
        }
        records.sort((a,b)->Long.compare(b.optLong("created"),a.optLong("created")));return new JSONArray(records);
    }
    void meta(File f,JSONObject rec)throws Exception{
        File part=new File(f.getPath()+".partial");
        Files.write(part.toPath(),rec.toString().getBytes(UTF_8));Files.move(part.toPath(),new File(f.getPath()+".meta").toPath());
    }
    private volatile DiscordCallback pendingLogin;
    private volatile boolean canceled;
    private volatile HttpsURLConnection exchange;
    boolean cancelDiscord(){
        DiscordCallback login=pendingLogin;
        if(login==null)return false;
        canceled=true;login.close();
        HttpsURLConnection current=exchange;
        if(current!=null)new Thread(current::disconnect,"Close sign-in").start();
        return true;
    }
    private void checkLogin()throws IOException{
        if(canceled||(app!=null&&app.isDestroyed())||Thread.currentThread().isInterrupted())throw new IOException("Discord sign-in canceled.");
    }
    JSONObject api(String path,String form,String bearer)throws IOException{
        checkLogin();
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://discord.com/api/"+path).openConnection();
        exchange=c;
        try{
            checkLogin();
            c.setConnectTimeout(9000);c.setReadTimeout(12000);c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setRequestProperty("User-Agent","Drift/2.0");
            if(bearer!=null)c.setRequestProperty("Authorization","Bearer "+bearer);
            if(form!=null){
                c.setDoOutput(true);c.setRequestMethod("POST");
                c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");
                try(OutputStream os=c.getOutputStream()){os.write(form.getBytes(UTF_8));}
            }
            int status=c.getResponseCode();
            if((status==400||status==401)&&form!=null&&form.contains("grant_type=refresh_token")){
                prefs.edit().remove(SIGNIN).commit();
                throw new java.net.ProtocolException("Your session expired. Sign in again.");
            }
            if(status!=200)throw new IOException();
            try(BufferedReader r=new BufferedReader(new InputStreamReader(c.getInputStream(),UTF_8))){
                StringBuilder b=new StringBuilder();String line;
                while((line=r.readLine())!=null)b.append(line);
                return new JSONObject(b.toString());
            }
        }catch(java.net.ProtocolException expired){throw expired;}
        catch(Exception error){
            checkLogin();throw new IOException("Discord could not finish sign-in. Check your connection and try again.");
        }finally{exchange=null;c.disconnect();}
    }
    private void launchBrowser(String url,DiscordCallback login){
        app.runOnUiThread(()->{
            if(canceled||app.isFinishing()||app.isDestroyed()||pendingLogin!=login){login.close();return;}
            try{
                // Resolve a generic web page first so an installed Discord app cannot take over the callback.
                android.content.pm.PackageManager pm=app.getPackageManager();
                Intent probe=new Intent(Intent.ACTION_VIEW,Uri.parse("https://example.invalid/")).addCategory(Intent.CATEGORY_BROWSABLE);
                android.content.pm.ResolveInfo preferred=pm.resolveActivity(probe,android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
                List<Intent> browsers=new ArrayList<>();
                for(android.content.pm.ResolveInfo candidate:pm.queryIntentActivities(probe,android.content.pm.PackageManager.MATCH_DEFAULT_ONLY)){
                    String pkg=candidate.activityInfo.packageName;
                    Intent open=new Intent(Intent.ACTION_VIEW,Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(pkg);
                    if(preferred!=null&&pkg.equals(preferred.activityInfo.packageName)){browsers.clear();browsers.add(open);break;}
                    browsers.add(open);
                }
                if(browsers.isEmpty())throw new ActivityNotFoundException();
                Intent open=browsers.remove(0);
                if(!browsers.isEmpty())open=Intent.createChooser(open,"Open in a browser")
                    .putExtra(Intent.EXTRA_INITIAL_INTENTS,browsers.toArray(new Intent[0]));
                app.startForegroundService(new Intent(app,SignInService.class));
                app.startActivity(open);
            }catch(RuntimeException unavailable){login.browserFailed();}
        });
    }
    JSONObject discord(String client)throws Exception{
        if(!client.matches("[1-9][0-9]{14,20}"))throw new IOException("Discord sign-in is unavailable in this build.");
        String state=url64(random(24)),verifier=url64(random(48)),challenge=url64(digest(verifier.getBytes(UTF_8)));
        String cb=Uri.encode("http://127.0.0.1:43827/callback");
        String link="https://discord.com/oauth2/authorize?response_type=code&scope=identify&client_id="+client+"&redirect_uri="+cb+"&state="+state+"&code_challenge_method=S256&code_challenge="+challenge;
        canceled=false;
        try(DiscordCallback listener=new DiscordCallback(DiscordCallback.PORT,state,app.getPackageName())){
            pendingLogin=listener;
            launchBrowser(link,listener);
            String code=listener.await(110000);
            listener.close();
            checkLogin();
            String body="client_id="+client+"&code="+Uri.encode(code)+"&grant_type=authorization_code&redirect_uri="+cb+"&code_verifier="+verifier;
            JSONObject result=api("oauth2/token",body,null);
            String token=result.getString("access_token");
            JSONObject profile=api("v10/users/@me",null,token);
            String username="@"+profile.getString("username"),identity=id("discord:"+profile.getString("id"));
            checkLogin();
            home.invalidate();
            tokens(new JSONObject().put("client",client).put("origin",String.valueOf(home.origin)).put("user",username).put("owner",identity),result);
            return session();
        }catch(BindException busy){throw new IOException("Another sign-in is active. Close it and try again.");}
        catch(JSONException invalid){throw new IOException("Discord returned an incomplete profile. Please try again.");}
        finally{pendingLogin=null;app.stopService(new Intent(app,SignInService.class));}
    }
    static void send(DataOutputStream out,JSONObject o)throws Exception{
        byte[] b=o.toString().getBytes(UTF_8);out.writeInt(b.length);out.write(b);out.flush();
    }
    static JSONObject receive(DataInputStream in)throws Exception{
        int size=in.readInt();if(size<1||size>2097152)throw new IOException("Invalid library response");
        byte[] b=new byte[size];in.readFully(b);JSONObject o=new JSONObject(new String(b,UTF_8));
        if(o.has("error"))throw new IOException(o.getString("error"));return o;
    }
    static void stream(InputStream in,OutputStream out,long bytes)throws Exception{
        byte[] b=new byte[65536];
        while(bytes>0){int n=in.read(b,0,(int)Math.min(bytes,b.length));if(n<0)throw new EOFException();out.write(b,0,n);bytes-=n;}
        out.flush();
    }
    String sync(JSONObject m)throws Exception{
        String host=m.getString("host"),pin=m.getString("pin"),key=owner;File dir=folder();
        String combo=pin.isEmpty()?prefs.getString("link."+key,""):pin;
        if(!combo.matches("[0-9a-f]{40}|[0-9a-f]{88}"))throw new IOException("Enter the full code from the Windows app.");
        if(!host.matches("(\\d{1,3}\\.){3}\\d{1,3}")||!InetAddress.getByName(host).isSiteLocalAddress())throw new IOException("Use your PC's local IPv4 address.");
        final String fingerprint=combo.substring(0,24);
        X509TrustManager trust=new X509TrustManager(){
            public void checkServerTrusted(X509Certificate[] chain,String type)throws CertificateException{
                try{
                    if(chain==null||chain.length!=1)throw new CertificateException();
                    chain[0].checkValidity();chain[0].verify(chain[0].getPublicKey());
                    if(!hex(digest(chain[0].getEncoded())).startsWith(fingerprint))throw new CertificateException();
                }catch(Exception bad){throw new CertificateException("PC identity mismatch. Check the code.");}
            }
            public void checkClientTrusted(X509Certificate[] x,String t)throws CertificateException{throw new CertificateException();}
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
        };
        SSLContext ctx=SSLContext.getInstance("TLSv1.2");ctx.init(null,new TrustManager[]{trust},new SecureRandom());
        int incoming=0,outgoing=0;
        try(SSLSocket socket=(SSLSocket)ctx.getSocketFactory().createSocket()){
            active=socket;socket.connect(new InetSocketAddress(host,43829),7000);socket.setSoTimeout(24000);
            socket.setEnabledProtocols(new String[]{"TLSv1.2"});socket.startHandshake();
            DataInputStream in=new DataInputStream(new BufferedInputStream(socket.getInputStream(),65536));
            DataOutputStream out=new DataOutputStream(new BufferedOutputStream(socket.getOutputStream(),65536));
            send(out,new JSONObject().put("op","hello").put("owner",key).put("token",combo.substring(24)));
            JSONObject response=receive(in);String token=response.getString("token");
            if(!token.matches("[0-9a-f]{64}"))throw new IOException("Pair again from the PC.");
            prefs.edit().putString("link."+key,fingerprint+token).commit();
            JSONArray remote=response.getJSONArray("items"),local=list(dir);
            Set<String> existing=new HashSet<>();
            for(int i=0;i<remote.length();i++){
                JSONObject item=remote.getJSONObject(i);String name=item.getString("file");
                if(!valid(name)||!key.equals(owner))throw new IOException("Invalid session or mix.");
                existing.add(name);File f=new File(dir,name);if(f.exists())continue;
                send(out,new JSONObject().put("op","get").put("file",name));
                JSONObject meta=receive(in);long length=meta.getLong("size");
                if(!name.equals(meta.getString("file"))||length<1||length>4294967296L||length>dir.getUsableSpace())throw new IOException("Mix is too large or invalid.");
                File temp=new File(dir,Main.uuid()+".download");
                try{
                    try(FileOutputStream fs=new FileOutputStream(temp)){stream(in,fs,length);}
                    Files.move(temp.toPath(),f.toPath());meta(f,meta);incoming++;
                }finally{temp.delete();}
            }
            for(int i=0;i<local.length();i++){
                JSONObject item=local.getJSONObject(i);String name=item.getString("file");
                if(existing.contains(name))continue;
                if(!key.equals(owner))throw new IOException("Sign in again.");
                send(out,new JSONObject().put("op","put").put("item",item));if(!receive(in).getBoolean("needed"))continue;
                try(FileInputStream fs=new FileInputStream(new File(dir,name))){stream(fs,out,item.getLong("size"));}
                if(receive(in).getBoolean("ok"))outgoing++;
            }
            send(out,new JSONObject().put("op","end"));
        }finally{active=null;}
        return "Synced · "+incoming+" received · "+outgoing+" sent";
    }
}
