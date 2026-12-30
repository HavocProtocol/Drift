package studio.drift.remix;
import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.provider.DocumentsContract;
import android.view.*;
import android.webkit.*;
import android.util.Base64;
import android.widget.FrameLayout;
import com.arthenica.ffmpegkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public class Main extends Activity {
    static final String ORIGIN="https://drift.local/";
    WebView web;
    ExecutorService worker=Executors.newSingleThreadExecutor(),jobs=LibraryJob.jobs;
    final Map<String,File> exposed=new ConcurrentHashMap<>();
    File tmp,pcm,frames,mixed,decoded;
    FileOutputStream pcmStream;
    RandomAccessFile frameStream;
    String vcodec;
    Uri saveAs; JSONObject pending,render;
    final List<Uri> queue=new ArrayList<>();
    volatile boolean cancel;
    Account account;
    RecentTrack recent;
    volatile boolean resumed;
    private Updates updates;
    private JSONObject deferredLogin;
    private JSONObject deferredZip,exportPermission;
    private volatile long encoderSession;
    private final Object exportGate=new Object();
    private boolean exportPaused,rendererGone;
    private static long lastRendererFailure;
    public void onCreate(Bundle state){
        super.onCreate(state);tmp=new File(getCacheDir(),"mix");tmp.mkdirs();
        File[] files=tmp.listFiles();if(files!=null)for(File f:files)f.delete();
        LibraryJob.activity=this;account=new Account(this);recent=new RecentTrack(this);updates=new Updates(this);web=new WebView(this);
        account.home.watchNetwork();
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xff101017);root.addView(web);
        // Keep the native mark visible while the first WebView surface is being prepared.
        android.widget.ImageView logo=new android.widget.ImageView(this);
        logo.setScaleType(android.widget.ImageView.ScaleType.CENTER);
        logo.setImageDrawable(getApplicationInfo().loadIcon(getPackageManager()));
        logo.setBackgroundColor(0xff101017);
        root.addView(logo,new FrameLayout.LayoutParams(-1,-1));
        root.setOnApplyWindowInsetsListener((v,insets)->{
            if(Build.VERSION.SDK_INT>=30){android.graphics.Insets i=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());v.setPadding(i.left,i.top,i.right,i.bottom);}
            return insets;
        });
        setContentView(root);web.setBackgroundColor(0xff101017);
        WebSettings cfg=web.getSettings();
        cfg.setJavaScriptEnabled(true);cfg.setDomStorageEnabled(true);cfg.setAllowContentAccess(false);
        cfg.setAllowFileAccess(false);cfg.setMediaPlaybackRequiresUserGesture(false);
        cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                rendererGone=true;
                root.removeView(view);
                stopExportEncoder();ExportService.end(Main.this);
                PlaybackService.detach(Main.this);
                long now=SystemClock.elapsedRealtime();
                boolean retry=lastRendererFailure==0||now-lastRendererFailure>60000;
                lastRendererFailure=now;
                if(!isFinishing()&&!isDestroyed()){
                    if(retry)recreate();
                    else new AlertDialog.Builder(Main.this).setTitle("Drift stopped twice")
                        .setMessage("Close other apps to free memory. Reopening uses the last saved session.")
                        .setPositiveButton("Reopen",(d,w)->recreate())
                        .setNegativeButton("Close",(d,w)->finish()).setCancelable(false).show();
                }
                return true;
            }
            @Override public void onPageCommitVisible(WebView view,String url){
                logo.animate().alpha(0f).setDuration(180).withEndAction(()->root.removeView(logo)).start();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();String path=u.getLastPathSegment();
                try{
                    if(!u.toString().startsWith(ORIGIN)||path==null||!path.matches("[a-zA-Z0-9._-]+"))throw new IOException();
                    File f=exposed.get(path);
                    InputStream stream=f==null?getAssets().open("ui/"+path):new FileInputStream(f);
                    String ext=path.substring(path.lastIndexOf('.')+1);
                    String type=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if(ext.equals("js"))type="application/javascript";
                    if(ext.equals("woff2"))type="font/woff2";
                    if(ext.equals("wav"))type="audio/wav";
                    if(type==null)type="application/octet-stream";
                    Map<String,String> headers=new HashMap<>();headers.put("Cache-Control","no-store");
                    int status=200;
                    if(f!=null){
                        long start=0,len=f.length();String range=r.getRequestHeaders().get("Range");
                        if(range!=null&&range.matches("bytes=[0-9]+-")){
                            start=Long.parseLong(range.substring(6,range.length()-1));
                            ((FileInputStream)stream).getChannel().position(start);status=206;
                            headers.put("Content-Range","bytes "+start+"-"+(len-1)+"/"+len);
                        }
                        headers.put("Content-Length",Long.toString(len-start));headers.put("Accept-Ranges","bytes");
                    }
                    return new WebResourceResponse(type,type.startsWith("text")||ext.equals("js")?"UTF-8":null,status,status==200?"OK":"Partial Content",headers,stream);
                }catch(Exception e){return new WebResourceResponse("text/plain","utf-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));}
            }
        });
        web.addJavascriptInterface(new Bridge(),"DriftHost");web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest request){
                String[] resources=request.getResources();
                Uri origin=request.getOrigin();
                if(!resumed||cameraRequest!=null||!"https".equals(origin.getScheme())||
                   !"drift.local".equals(origin.getHost())||(origin.getPort()!=-1&&origin.getPort()!=443)||
                   !(ORIGIN+"index.html").equals(web.getUrl())||resources.length!=1||
                   !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])){request.deny();return;}
                cameraRequest=request;
                if(checkSelfPermission(android.Manifest.permission.CAMERA)==android.content.pm.PackageManager.PERMISSION_GRANTED)answerCamera(true);
                else requestPermissions(new String[]{android.Manifest.permission.CAMERA},CAMERA_PERMISSION);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request){
                if(request==cameraRequest)cameraRequest=null;
            }
        });
        logo.postDelayed(()->{if(logo.getParent()==root)root.removeView(logo);},12000);
        web.loadUrl(ORIGIN+"index.html");
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(()=>{if(dialog.open){if(!locked)dialog.close();return true}if(viewName!=='studio'){navigate('studio');return true}if(document.body.classList.contains('focus')){$('expand').click();return true}return false})()",r->{if("false".equals(r))moveTaskToBack(true);});
    }
    @Override protected void onResume(){
        super.onResume();resumed=true;
        if(deferredZip!=null){
            JSONObject save=deferredZip;deferredZip=null;
            getSystemService(NotificationManager.class).cancel(281);picker(save,7);
        }
        // A browser approval can finish while the WebView is backgrounded.
        if(deferredLogin!=null){
            web.evaluateJavascript("window.deliver("+deferredLogin+");",null);
            deferredLogin=null;
        }
    }
    @Override protected void onPause(){
        resumed=false;
        if(!rendererGone&&web!=null)web.evaluateJavascript("window.saveBackground29?.()",null);
        super.onPause();
    }
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        if(!rendererGone&&web!=null&&level>=10&&level!=20)
            web.evaluateJavascript("window.pressure29?.()",null);
    }
    @Override protected void onDestroy(){
        account.home.stopWatching();
        stopExportEncoder();ExportService.end(this);
        if(deferredZip!=null)getSystemService(NotificationManager.class).cancel(281);
        answerCamera(false);cancel=true;account.cancelDiscord();PlaybackService.detach(this);
        updates.stop();worker.shutdownNow();if(LibraryJob.activity==this)LibraryJob.activity=null;web.destroy();super.onDestroy();
    }
    void transfer(boolean upload,long done,long length){
        runOnUiThread(()->{if(!isDestroyed()&&!isFinishing())web.evaluateJavascript("window.driftProgress?.("+upload+","+done+","+length+")",null);});
    }
    void media(String action,long position){
        if(!isDestroyed()&&!isFinishing())web.evaluateJavascript("window.driftTransport?.("+JSONObject.quote(action)+","+position+")",null);
    }
    void stopExportEncoder(){
        cancel=true;pauseExport(false);long session=encoderSession;
        if(session!=0)try{FFmpegKit.cancel(session);}catch(RuntimeException ignored){}
    }
    void pauseExport(boolean pause){
        synchronized(exportGate){
            exportPaused=pause;
            if(!pause)exportGate.notifyAll();
        }
    }
    void awaitExport()throws Exception{
        synchronized(exportGate){
            while(exportPaused&&!cancel)exportGate.wait();
            if(cancel)throw new IOException("Canceled");
        }
    }
    void exportEvent(String token,String command,String reason){
        if(command.equals("cancel")||command.equals("interrupt"))stopExportEncoder();
        if(command.equals("pause"))pauseExport(true);
        if(command.equals("resume")||command.equals("unavailable"))pauseExport(false);
        if(command.equals("unavailable")&&render!=null)web.setKeepScreenOn(true);
        if(command.equals("started"))web.setKeepScreenOn(false);
        if(!isDestroyed()&&!isFinishing())web.evaluateJavascript("window.driftExport28?.("+
            JSONObject.quote(token)+","+JSONObject.quote(command)+","+JSONObject.quote(reason)+")",null);
    }
    void exportBridge(JSONObject m){
        if(isDestroyed()||isFinishing())return;
        String op=m.optString("op");
        try{
            if(op.equals("exportStart")){
                boolean started=ExportService.start(this,m.optString("token"));
                reply(m,started,null);
            }else if(op.equals("exportAccess")){
                if(m.optBoolean("ask")&&resumed&&Build.VERSION.SDK_INT>=33&&
                    checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
                    if(exportPermission!=null){reply(m,false,null);return;}
                    exportPermission=m;requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},92);
                }else reply(m,ExportService.visible(this),null);
            }else ExportService.update(this,m);
        }catch(RuntimeException e){
            if(exportPermission==m)exportPermission=null;
            if(m.optInt("id")!=0)reply(m,false,null);
        }
    }
    void reply(JSONObject m,Object value,String error){
        try{
            JSONObject data=new JSONObject().put("id",m.optInt("id")).put("value",value==null?JSONObject.NULL:value).put("error",error);
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing())return;
                if(!resumed&&"discord".equals(m.optString("op")))deferredLogin=data;
                else web.evaluateJavascript("window.deliver("+data+");",null);
            });
        }catch(Exception ignored){}
    }
    String expose(File f){
        String key=uuid()+f.getName().substring(f.getName().lastIndexOf('.'));exposed.put(key,f);return ORIGIN+key;
    }
    static String uuid(){return UUID.randomUUID().toString().replace("-","");}
    static String suffix(String f){return f.substring(f.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);}
    File temp(String ext){return new File(tmp,uuid()+"."+ext);}
    String label(Uri u){
        try(Cursor c=getContentResolver().query(u,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){if(c!=null&&c.moveToFirst()&&c.getString(0)!=null)return c.getString(0);}
        return "Audio";
    }
    void copyUri(Uri src,File dest)throws Exception{
        try(InputStream stream=getContentResolver().openInputStream(src)){Files.copy(stream,dest.toPath());}
    }
    void export(File from,Uri to)throws Exception{
        try(OutputStream stream=getContentResolver().openOutputStream(to,"wt")){Files.copy(from.toPath(),stream);}
    }
    File projectPart,projectInput;
    String batchOwner,renderOwner;
    void checkRenderOwner()throws IOException{
        if((batchFile!=null&&!Objects.equals(account.owner,batchOwner))||
           (render!=null&&!Objects.equals(account.owner,renderOwner)))
            throw new IOException("Export stopped because the active account changed.");
    }
    File cacheDir(){
        String owner=account.owner;
        return new File(new File(getCacheDir(),"export-checkpoints"),owner==null?"guest":owner);
    }
    File checkpoint(String key)throws IOException{
        if(!key.matches("[a-f0-9]{32}"))throw new IOException("Unknown checkpoint");
        File dir=cacheDir();dir.mkdirs();return new File(dir,key+".part");
    }
    long storedBytes(boolean clear){
        // 2.6 caches predate owner directories. Never offer them for reuse.
        File[] legacy=cacheDir().getParentFile().listFiles();
        if(legacy!=null)for(File f:legacy)if(f.isFile()&&f.getName().matches("[a-f0-9]{32}\\.part")&&
            System.currentTimeMillis()-f.lastModified()>604800000L)f.delete();
        long total=0;File[] files=cacheDir().listFiles();
        if(files!=null)for(File f:files){
            if(journal!=null&&(f.equals(journal.file)||f.equals(journal.index)))continue;
            if(clear||System.currentTimeMillis()-f.lastModified()>604800000L)f.delete();else total+=f.length();
        }
        return total;
    }
    static byte[] fileDigest(File file)throws Exception{
        java.security.MessageDigest sha=java.security.MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(file)){
            byte[] b=new byte[65536];int n;
            while((n=in.read(b))>0)sha.update(b,0,n);
        }
        return sha.digest();
    }
    // FFmpeg reads the original byte stream directly. The 44-byte records
    // verify complete frame ranges without a second copy of the video.
    static final class FrameJournal {
        final File file,index;
        final int total,interval;
        int end;
        long offset;
        private java.security.MessageDigest incoming;
        private long received;
        FrameJournal(File path,int fps,int count)throws IOException{
            if((fps!=24&&fps!=30&&fps!=60)||count<=0||count>2410*fps)throw new IOException("Invalid frame count.");
            total=count;interval=fps*8;file=path;index=new File(path+".idx.part");
        }
        static byte[] digest(RandomAccessFile data,long length,java.util.function.BooleanSupplier stop)throws Exception{
            java.security.MessageDigest sha=java.security.MessageDigest.getInstance("SHA-256");
            byte[] block=new byte[65536];
            while(length>0){
                if(stop.getAsBoolean())throw new IOException("Export canceled.");
                int n=data.read(block,0,(int)Math.min(block.length,length));
                if(n<=0)throw new EOFException();
                sha.update(block,0,n);length-=n;
            }
            return sha.digest();
        }
        RandomAccessFile open(java.util.function.BooleanSupplier stop)throws Exception{
            RandomAccessFile data=new RandomAccessFile(file,"rw");
            try(RandomAccessFile idx=new RandomAccessFile(index,"rw")){
                long valid=0;
                while(end<total&&idx.length()-idx.getFilePointer()>=44){
                    int frame=idx.readInt();long next=idx.readLong();
                    if(frame!=Math.min(total,end+interval)||next<=offset||next>data.length())break;
                    byte[] expected=new byte[32];idx.readFully(expected);
                    if(!Arrays.equals(expected,digest(data,next-offset,stop)))break;
                    end=frame;offset=next;valid=idx.getFilePointer();
                }
                idx.setLength(valid);data.setLength(offset);data.seek(offset);return data;
            }catch(Exception e){data.close();throw e;}
        }
        // Hash new bytes during the bridge write. Only recovery needs to reread
        // the video, which can be several gigabytes on the JPEG fallback.
        void append(RandomAccessFile data,byte[] bytes)throws Exception{
            if(incoming==null)incoming=java.security.MessageDigest.getInstance("SHA-256");
            data.write(bytes);incoming.update(bytes);received+=bytes.length;
        }
        void seal(RandomAccessFile data,int frame,java.util.function.BooleanSupplier stop)throws Exception{
            long next=data.getFilePointer();
            if(end>=total||frame!=Math.min(total,end+interval)||next<=offset)throw new IOException("Incomplete video segment.");
            if(stop.getAsBoolean())throw new IOException("Export canceled.");
            data.getFD().sync();
            byte[] hash;
            if(incoming!=null&&received==next-offset)hash=incoming.digest();
            else{data.seek(offset);hash=digest(data,next-offset,stop);}
            received=0;incoming=null;
            try(RandomAccessFile idx=new RandomAccessFile(index,"rw")){
                idx.seek(idx.length());idx.writeInt(frame);idx.writeLong(next);idx.write(hash);idx.getFD().sync();
            }
            end=frame;offset=next;
        }
        boolean complete(RandomAccessFile data)throws IOException{return end==total&&data.length()==offset;}
    }
    FrameJournal journal;
    int resumeFrames(JSONObject m)throws Exception{
        checkRenderOwner();
        String key=m.getString("file"),codec=m.getString("codec");
        if(render==null||!render.optString("format").equals("mp4")||frameStream!=null||cancel||
            !key.matches("[a-f0-9]{64}")||!codec.matches("h264|mjpeg"))throw new IOException("Invalid video checkpoint.");
        File dir=cacheDir();dir.mkdirs();
        FrameJournal j=new FrameJournal(new File(dir,key+"."+codec+".part"),m.getInt("fps"),m.getInt("totalFrames"));
        frameStream=j.open(()->cancel);
        journal=j;frames=j.file;vcodec=codec;
        return j.end;
    }
    void clearFrames(boolean keep){
        if(keep&&journal!=null&&frameStream!=null)try{frameStream.setLength(journal.offset);}catch(IOException ignored){}
        if(frameStream!=null)try{frameStream.close();}catch(IOException ignored){}
        if(journal==null||!keep||journal.end==0){
            if(frames!=null)frames.delete();
            if(journal!=null)journal.index.delete();
        }
        frameStream=null;frames=null;journal=null;
    }
    void appendOutput(File source,String name,String ext)throws Exception{
        if(batch==null||batchCount>=50||!ext.matches("mp3|wav|flac|m4a|mp4"))throw new IOException("Invalid batch");
        name=name.replaceAll("[^\\p{L}\\p{N} ._()-]","-");
        String label=String.format(Locale.ROOT,"%02d - ",++batchCount)+name.substring(0,Math.min(60,name.length()))+"."+ext;
        batch.putNextEntry(new java.util.zip.ZipEntry(label));Files.copy(source.toPath(),batch);batch.closeEntry();
    }
    String decodedStamp,decodedUrl;
    // Retain at most one privately staged file between adjacent playback windows.
    // Providers without a reliable modification stamp are always read again.
    File windowSource28;
    String windowStamp28;
    void releaseWindow28(){
        if(windowSource28!=null)windowSource28.delete();
        windowSource28=null;windowStamp28=null;
    }
    void clearDecoded(){
        if(decoded!=null){exposed.entrySet().removeIf(x->x.getValue().equals(decoded));decoded.delete();}
        decoded=null;decodedStamp=null;
    }
    String audioStamp(Uri u){
        try(Cursor c=getContentResolver().query(u,new String[]{"_size","last_modified"},null,null,null)){
            if(c!=null&&c.moveToFirst()&&c.getLong(1)>0)return u.toString()+":"+c.getLong(0)+":"+c.getLong(1);
        }catch(Exception ignored){}
        return null;
    }
    File batchFile;
    java.util.zip.ZipOutputStream batch;
    int batchCount;
    void clearBatch(){
        if(batch!=null)try{batch.close();}catch(Exception ignored){}
        if(batchFile!=null)batchFile.delete();
        batch=null;batchFile=null;batchCount=0;
    }
    String readPreset(Uri src,int kind)throws Exception{
        int size=kind==8?256000:kind==9?2097152:16384;
        try(InputStream input=getContentResolver().openInputStream(src)){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] block=new byte[4096];int n;
            while((n=input.read(block))!=-1){
                if(out.size()+n>size)throw new IOException("Selected file is too large.");
                out.write(block,0,n);
            }
            return kind==9?android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP):new String(out.toByteArray(),StandardCharsets.UTF_8);
        }
    }
    private static final int CAMERA_PERMISSION=91;
    private PermissionRequest cameraRequest;
    private void answerCamera(boolean granted){
        PermissionRequest request=cameraRequest;cameraRequest=null;
        if(request==null)return;
        if(granted&&(ORIGIN+"index.html").equals(web.getUrl())&&!isFinishing())
            request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else request.deny();
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] result){
        super.onRequestPermissionsResult(code,permissions,result);
        if(code==92&&exportPermission!=null){
            reply(exportPermission,ExportService.visible(this),null);exportPermission=null;
        }
        if(code==CAMERA_PERMISSION)answerCamera(result.length==1&&result[0]==android.content.pm.PackageManager.PERMISSION_GRANTED);
    }
    void picker(JSONObject m,int kind){
        runOnUiThread(()->{
            if(kind==7){
                // Do not launch an activity from a background service. The
                // chooser waits for the user and needs no CPU wake lock.
                ExportService.end(this);
                if(!resumed){
                    deferredZip=m;
                    NotificationManager nm=getSystemService(NotificationManager.class);
                    if(nm.areNotificationsEnabled()){
                        nm.createNotificationChannel(new NotificationChannel("exports","Exports",NotificationManager.IMPORTANCE_DEFAULT));
                        nm.notify(281,new Notification.Builder(this,"exports").setContentTitle("Drift export ready")
                            .setContentText("Tap to save your ZIP").setContentIntent(PlaybackService.openApp(this))
                            .setSmallIcon(PlaybackService.icon(this)).setAutoCancel(true).build());
                    }
                    return;
                }
            }
            if(pending!=null){reply(m,null,"A picker is already open.");return;}
            pending=m;
            Intent it=new Intent(kind==27?Intent.ACTION_OPEN_DOCUMENT_TREE:kind<3||kind==5||kind==8||kind==9||kind==11?Intent.ACTION_OPEN_DOCUMENT:Intent.ACTION_CREATE_DOCUMENT);
            if(kind!=27)it.addCategory(Intent.CATEGORY_OPENABLE);
            if(kind==1){
                it.setType("*/*");it.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"audio/*","video/*"});it.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                it.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            }
            else if(kind==27)it.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            else if(kind==2)it.setType("mp4".equals(m.optString("format"))?"video/mp4":"image/*");
            else if(kind==8||kind==9||kind==11)it.setType("*/*");
            else if(kind==12){it.setType("application/octet-stream");it.putExtra(Intent.EXTRA_TITLE,"Drift."+m.optString("format"));}
            else if(kind==10){it.setType("image/jpeg");it.putExtra(Intent.EXTRA_TITLE,"Drift.jpg");}
            else if(kind==5){it.setType("*/*");it.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","application/octet-stream"});}
            else if(kind==6){it.setType("application/json");it.putExtra(Intent.EXTRA_TITLE,"Drift preset.json");}
            else if(kind==7){it.setType("application/zip");it.putExtra(Intent.EXTRA_TITLE,"Drift mixes.zip");}
            else {
                String ext=kind==4?suffix(m.optString("file")):m.optString("format");
                it.setType(ext.equals("mp4")?"video/mp4":ext.equals("m4a")?"audio/mp4":ext.equals("mp3")?"audio/mpeg":"audio/"+ext);
                it.putExtra(Intent.EXTRA_TITLE,m.optString("name")+" - Drift."+ext);
            }
            try{startActivityForResult(it,kind);}catch(Exception e){pending=null;reply(m,null,"No file manager available.");}
        });
    }
    JSONObject enqueue(Uri uri)throws Exception{
        if(uri==null||!"content".equals(uri.getScheme()))throw new IOException("Choose a readable audio or video file.");
        String n=label(uri);
        JSONObject item=new JSONObject().put("name",n.replaceFirst("\\.[^.]*$",""))
            .put("format",n.contains(".")?suffix(n).toUpperCase(Locale.ROOT):"Audio").put("key",queue.size());
        queue.add(uri);return item;
    }
    JSONArray folderTracks(Uri tree)throws Exception{
        if(tree==null||!"content".equals(tree.getScheme()))throw new IOException("Choose a readable folder.");
        String root=DocumentsContract.getTreeDocumentId(tree);
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,root);
        JSONArray entries=new JSONArray();
        String[] cols={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_MIME_TYPE};
        try(Cursor rows=getContentResolver().query(children,cols,null,null,null)){
            if(rows==null)throw new IOException("Cannot open this folder.");
            while(entries.length()<50&&rows.moveToNext()){
                String type=rows.getString(1);
                if(type==null||(!type.startsWith("audio/")&&!type.startsWith("video/")))continue;
                entries.put(enqueue(DocumentsContract.buildDocumentUriUsingTree(tree,rows.getString(0))));
            }
        }
        return entries;
    }
    @Override protected void onActivityResult(int k,int status,Intent intent){
        super.onActivityResult(k,status,intent);
        if(k==Updates.PERMISSION){updates.permissionResult();return;}
        JSONObject m=pending;pending=null;if(m==null)return;
        if(status!=RESULT_OK||intent==null){if(k==7)worker.execute(this::clearBatch);reply(m,k==27?new JSONArray():null,null);return;}
        worker.execute(()->{
            try{
                Uri u=intent.getData();
                if(k==27){reply(m,folderTracks(u),null);return;}
                if(k==1){
                    JSONArray list=new JSONArray();ClipData clip=intent.getClipData();
                    for(int i=0;i<(clip==null?1:clip.getItemCount());i++){
                        list.put(enqueue(clip==null?u:clip.getItemAt(i).getUri()));
                    }
                    reply(m,list,null);
                }else if(k==2){
                    String e=suffix(label(u));if(!e.matches("mp4".equals(m.optString("format"))?"mp4":"png|gif|jpe?g|webp"))throw new IOException("Unsupported visual format.");
                    File f=temp(e);copyUri(u,f);reply(m,new JSONObject().put("url",expose(f)),null);
                }else if(k==3){startMix(m,u);reply(m,true,null);}
                else if(k==5||k==8||k==9)reply(m,readPreset(u,k),null);
                else if(k==11){
                    if(projectInput!=null){
                        exposed.entrySet().removeIf(x->x.getValue().equals(projectInput));
                        projectInput.delete();
                    }
                    projectInput=temp("bin");
                    try(InputStream in=getContentResolver().openInputStream(u);OutputStream out=new FileOutputStream(projectInput)){
                        byte[] b=new byte[65536];int n,total=0;
                        while((n=in.read(b))>0){
                            if((total+=n)>268435456)throw new IOException("Project exceeds 256 MB.");
                            out.write(b,0,n);
                        }
                    }
                    reply(m,expose(projectInput),null);
                }else if(k==12){
                    try{export(projectPart,u);}finally{projectPart.delete();projectPart=null;}
                    reply(m,true,null);
                }
                else if(k==10){
                    byte[] bytes=android.util.Base64.decode(m.getString("data"),android.util.Base64.DEFAULT);
                    if(bytes.length<4||bytes.length>2097152||bytes[0]!=(byte)255||bytes[1]!=(byte)216)throw new IOException("Invalid JPEG.");
                    try(OutputStream out=getContentResolver().openOutputStream(u,"wt")){out.write(bytes);}
                    reply(m,true,null);
                }
                else if(k==6){
                    byte[] bytes=m.getString("data").getBytes(StandardCharsets.UTF_8);
                    if(bytes.length>16384)throw new IOException("Invalid preset size.");
                    try(OutputStream out=getContentResolver().openOutputStream(u,"wt")){out.write(bytes);}
                    reply(m,true,null);
                }else if(k==7){
                    try{checkRenderOwner();export(batchFile,u);}finally{clearBatch();}
                    reply(m,true,null);
                }else{export(account.file(m.getString("file")),u);reply(m,true,null);}
            }catch(Exception e){reply(m,null,e.toString());}
        });
    }
    void ff(String... args)throws IOException{
        List<String> cmd=new ArrayList<>(Arrays.asList("-hide_banner","-loglevel","error","-nostdin","-n"));
        cmd.addAll(Arrays.asList(args));
        final double duration=render==null||pcm==null?0:pcm.length()/176.4;
        FFmpegSession s=FFmpegSession.create(cmd.toArray(new String[0]),null,null,statistics->{
            if(duration<=0||encoderSession!=statistics.getSessionId())return;
            final double fraction=statistics.getTime()/duration;
            runOnUiThread(()->{
                if(encoderSession==statistics.getSessionId())ExportService.encoded(this,fraction);
            });
        });
        encoderSession=s.getSessionId();
        try{
            if((render!=null||batch!=null)&&cancel)throw new IOException("Canceled");
            FFmpegKitConfig.ffmpegExecute(s);
        }finally{encoderSession=0;}
        if(!ReturnCode.isSuccess(s.getReturnCode())){
            String msg=s.getAllLogsAsString();throw new IOException("Could not process this file. "+msg.substring(0,Math.min(290,msg.length())));
        }
    }
    void startMix(JSONObject m,Uri destination)throws Exception{
        if(render!=null)throw new IOException("Export already active.");
        checkRenderOwner();renderOwner=account.owner;
        if(m.optBoolean("inside")){
            account.folder();
            if(!m.optString("format").matches("mp3|mp4"))throw new IOException("Invalid library format");
        }
        if(!m.getString("format").matches("mp3|mp4|flac|wav|m4a"))throw new IOException("Invalid format");
        cancel=false;render=m;saveAs=destination;
        pcm=temp("pcm");pcmStream=new FileOutputStream(pcm);frames=null;frameStream=null;
        runOnUiThread(()->web.setKeepScreenOn(!ExportService.running(this)));
    }
    void cleanup(){
        try{if(pcmStream!=null)pcmStream.close();}catch(Exception ignored){}
        clearFrames(true);
        if(pcm!=null)pcm.delete();if(mixed!=null)mixed.delete();
        pcmStream=null;pcm=null;mixed=null;render=null;
        boolean single=batchFile==null;
        runOnUiThread(()->{web.setKeepScreenOn(false);if(single)ExportService.end(this);});
    }
    String finish(JSONObject m)throws Exception{
        checkRenderOwner();
        if(cancel||render==null)throw new IOException("Canceled");
        if(journal!=null&&!journal.complete(frameStream))throw new IOException("Video segments are incomplete.");
        String ext=render.getString("format");
        int fps=m.optInt("fps",30),audio=m.optInt("audioKbps",ext.equals("mp3")?320:256);
        if(fps!=24&&fps!=60)fps=30;
        if(audio!=128&&audio!=192&&audio!=256&&audio!=320)audio=256;
        int bitrate=Math.max(500,Math.min(60000,m.optInt("videoKbps",5500)));
        pcmStream.close();if(frameStream!=null)frameStream.close();mixed=temp(ext);
        List<String> args=new ArrayList<>(Arrays.asList("-f","s16le","-ar","44100","-ac","2","-i",pcm.getPath()));
        if(ext.equals("mp4")){
            if(frames==null)throw new IOException("Video is missing.");
            Collections.addAll(args,"-r",Integer.toString(fps),"-f",vcodec,"-i",frames.getPath(),"-map","1:v","-map","0:a","-c:v");
            if(vcodec.equals("h264"))args.add("copy");
            else Collections.addAll(args,"libx264","-preset","ultrafast","-b:v",bitrate+"k","-pix_fmt","yuv420p");
            Collections.addAll(args,"-c:a","aac","-b:a",audio+"k","-movflags","+faststart");
        }else if(ext.equals("mp3"))Collections.addAll(args,"-c:a","libmp3lame","-b:a",audio+"k");
        else if(ext.equals("m4a"))Collections.addAll(args,"-c:a","aac","-b:a",audio+"k");
        else Collections.addAll(args,"-c:a",ext.equals("wav")?"pcm_s16le":"flac");
        args.add(mixed.getPath());ff(args.toArray(new String[0]));
        checkRenderOwner();
        if(cancel)throw new IOException("Canceled");
        if(batch==null)runOnUiThread(()->ExportService.committing(this));
        if(batch!=null){
            if(!m.optString("file").isEmpty()){
                File copy=checkpoint(m.getString("file"));
                Files.copy(mixed.toPath(),copy.toPath());
                Files.write(new File(copy+".sha.part").toPath(),fileDigest(copy));
            }
            appendOutput(mixed,render.getString("name"),ext);
        }else if(saveAs!=null)export(mixed,saveAs);
        else{
            File out=new File(account.folder(),uuid()+"."+ext);
            Files.move(mixed.toPath(),out.toPath());
            account.meta(out,new JSONObject().put("name",render.getString("name")).put("file",out.getName()).put("visual",m.optInt("visual")).put("size",out.length()).put("seconds",pcm.length()/176400.0).put("format",ext).put("created",System.currentTimeMillis()));
        }
        if(batch==null&&saveAs==null)LibraryJob.later(this);clearFrames(false);cleanup();return "Saved";
    }
    class Bridge{
        @JavascriptInterface public void send(String s){
            final JSONObject m;try{m=new JSONObject(s);}catch(Exception e){return;}
            final String op=m.optString("op");
            if(op.equals("checkUpdate") || op.equals("installUpdate")){runOnUiThread(()->updates.request(m));return;}
            if(op.equals("mediaState")){runOnUiThread(()->PlaybackService.update(Main.this,m));return;}
            if(op.equals("mediaStateClear")){runOnUiThread(()->PlaybackService.detach(Main.this));return;}
            if(op.equals("cancelDiscord")){reply(m,account.cancelDiscord(),null);return;}
            if(op.equals("exportStart")||op.equals("exportProgress")||op.equals("exportStop")||op.equals("exportAccess")){
                runOnUiThread(()->exportBridge(m));return;
            }
            if(op.equals("abort")){
                stopExportEncoder();
                runOnUiThread(()->{ExportService.end(Main.this);deferredZip=null;getSystemService(NotificationManager.class).cancel(281);});
            }
            boolean editTransfer=op.equals("homeTransfers")&&!m.optString("data").equals("read")&&!m.optString("data").equals("wifi");
            (editTransfer||op.equals("workspace")||op.equals("session")||op.equals("logout")||op.equals("sync")||op.equals("discord")||op.equals("homeLink")||op.equals("homeSync")?jobs:worker).execute(()->{
                try{
                    Object v=null;
                    switch(op){
                        case "readProject":picker(m,11);return;
                        case "startProject":
                            if(projectPart!=null)projectPart.delete();
                            projectPart=temp("bin");v=true;break;
                        case "projectPart":
                            byte[] part26=Base64.decode(m.getString("data"),Base64.DEFAULT);
                            if(projectPart.length()+part26.length>268435456)throw new IOException("File exceeds 256 MB.");
                            try(OutputStream out=new FileOutputStream(projectPart,true)){out.write(part26);}
                            v=true;break;
                        case "finishProject":
                            if(!m.getString("format").matches("drift|srt|lrc|json"))throw new IOException("Unsupported file type.");
                            picker(m,12);return;
                        case "open":picker(m,1);return;
                        case "openFolder":picker(m,27);return;
                        case "discordInvite":{
                            String invite=m.optString("data","");
                            if(!invite.matches("https://discord\\.gg/[a-zA-Z0-9-]{2,64}"))throw new IOException("This Discord invite is unavailable.");
                            startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(invite)).addCategory(Intent.CATEGORY_BROWSABLE));v=true;break;
                        }
                        case "picture":picker(m,2);return;
                        case "readLyrics":picker(m,8);return;
                        case "readFont":picker(m,9);return;
                        case "thumbnail":picker(m,10);return;
                        case "readPreset":picker(m,5);return;
                        case "writePreset":picker(m,6);return;
                        case "batchBegin":
                            if(render!=null||batchFile!=null)throw new IOException("Export already active.");
                            cancel=false;
                            batchOwner=account.owner;batchFile=temp("zip");
                            batch=new java.util.zip.ZipOutputStream(new BufferedOutputStream(new FileOutputStream(batchFile)));
                            batch.setLevel(0);v=true;break;
                        case "batchEnd":
                            checkRenderOwner();
                            if(batch==null||batchCount==0||render!=null)throw new IOException("No completed batch.");
                            batch.close();batch=null;picker(m,7);return;
                        case "copy":picker(m,4);return;
                        case "saveQueue":
                            v=recent.saveQueue(queue,new JSONArray(m.getString("data")));break;
                        case "readQueue":{
                            JSONArray list=recent.readQueue(),out=new JSONArray();
                            for(int i=0;i<list.length();i++){
                                String address=list.optString(i);
                                try{out.put(address.isEmpty()?JSONObject.NULL:enqueue(Uri.parse(address)));}
                                catch(Exception missing){out.put(JSONObject.NULL);}
                            }
                            v=out;break;
                        }
                        case "tagBytes":{
                            try(InputStream in=getContentResolver().openInputStream(queue.get(m.getInt("key")))){
                                byte[] bytes=new byte[1572864];int count=0,n;
                                while(count<bytes.length&&(n=in.read(bytes,count,bytes.length-count))>0)count+=n;
                                v=android.util.Base64.encodeToString(bytes,0,count,android.util.Base64.NO_WRAP);
                            }
                            break;
                        }
                        case "lastTrack":
                            Uri saved=recent.read();
                            if(saved!=null){
                                try{v=enqueue(saved);}
                                catch(Exception inaccessible){recent.select(null);throw new IOException("The last track is unavailable.");}
                            }
                            break;
                        case "rememberTrack":
                            int key=m.optInt("key",-1);
                            v=recent.select(key<0?null:queue.get(key));break;
                        case "resources":{
                            ActivityManager.MemoryInfo mem=new ActivityManager.MemoryInfo();
                            ((ActivityManager)getSystemService(ACTIVITY_SERVICE)).getMemoryInfo(mem);
                            v=new JSONObject().put("available",mem.availMem/1048576).put("space",tmp.getUsableSpace()/1048576)
                              .put("cache",decoded==null?0:decoded.length()/1048576.0).put("saved",storedBytes(false)/1048576.0);
                            break;}
                        case "resumeExport":{
                            checkRenderOwner();
                            File cached=checkpoint(m.getString("file")),sha=new File(cached+".sha.part");
                            boolean valid=cached.isFile()&&sha.length()==32&&Arrays.equals(Files.readAllBytes(sha.toPath()),fileDigest(cached));
                            if(valid)appendOutput(cached,m.getString("name"),m.getString("format"));v=valid;break;}
                        case "releaseRecording":releaseWindow28();break;
                        case "cleanCache":releaseWindow28();clearDecoded();break;
                        case "clearExports":if(batchFile==null&&render==null)storedBytes(true);break;
                        case "forgetExport":{
                            File cached=checkpoint(m.getString("file"));cached.delete();new File(cached+".sha.part").delete();break;}
                        case "resumeFrames":v=resumeFrames(m);break;
                        case "saveFrames":
                            checkRenderOwner();
                            if(journal==null||frameStream==null||cancel)throw new IOException("No active video checkpoint.");
                            journal.seal(frameStream,m.getInt("endFrame"),()->cancel);v=true;break;
                        case "resetFrames":clearFrames(false);break;
                        case "exportNotice":{
                            NotificationManager nm=getSystemService(NotificationManager.class);
                            if(nm.areNotificationsEnabled()){
                                nm.createNotificationChannel(new NotificationChannel("exports","Exports",NotificationManager.IMPORTANCE_DEFAULT));
                                nm.notify(264,new Notification.Builder(Main.this,"exports").setContentTitle("Drift").setContentText("Export complete")
                                    .setSmallIcon(android.R.drawable.stat_sys_download_done).setAutoCancel(true).build());
                            }break;}
                        case "decode":
                            Uri u=queue.get(m.getInt("key"));
                            String stamp26=audioStamp(u);
                            int fromMs=m.optInt("fromMs",0),spanMs=m.optInt("spanMs",0);
                            if(fromMs<0||fromMs>86400000||spanMs<0||spanMs>600000||(spanMs==0?fromMs!=0:spanMs<100))
                                throw new IOException("Choose a valid section within 10 minutes.");
                            boolean stream28=m.optBoolean("window28",false)&&spanMs>=15000&&spanMs<=120000&&stamp26!=null;
                            if(!stream28||!stamp26.equals(windowStamp28)||windowSource28==null||!windowSource28.isFile())releaseWindow28();
                            String inputStamp28=stamp26;
                            if(stamp26!=null)stamp26+=":"+fromMs+":"+spanMs;
                            if(stamp26!=null&&stamp26.equals(decodedStamp)&&decoded!=null&&decoded.exists()){v=decodedUrl;break;}
                            File src=windowSource28==null?temp("src"):windowSource28,wav=temp("wav");
                            try{
                                if(windowSource28==null){
                                    copyUri(u,src);
                                    if(stream28){windowSource28=src;windowStamp28=inputStamp28;}
                                }
                                if(spanMs==0)ff("-protocol_whitelist","file,pipe","-i",src.getPath(),"-map","0:a:0","-vn","-t","601","-ar","44100","-ac","2","-c:a","pcm_s16le",wav.getPath());
                                else{
                                    int earlier=Math.max(0,fromMs/1000-1);
                                    long firstSample=((fromMs-earlier*1000)*44100L+500)/1000;
                                    long endSample=firstSample+(spanMs*44100L+500)/1000;
                                    String trim="aresample=44100,atrim=start_sample="+firstSample+":end_sample="+endSample+",asetpts=PTS-STARTPTS";
                                    ff("-protocol_whitelist","file,pipe","-ss",Integer.toString(earlier),"-i",src.getPath(),"-map","0:a:0","-af",trim,"-vn","-t",Double.toString(spanMs/1000.0),"-ar","44100","-ac","2","-c:a","pcm_s16le",wav.getPath());
                                    if(wav.length()<8900)throw new IOException("Choose an earlier start in this recording.");
                                }
                            }
                            catch(Exception e){releaseWindow28();wav.delete();throw e;}
                            finally{if(src!=windowSource28)src.delete();}
                            if(wav.length()>105841000L){wav.delete();throw new IOException("Choose a track up to 10 minutes for mobile.");}
                            clearDecoded();
                            decoded=wav;decodedStamp=stamp26;v=decodedUrl=expose(wav);break;
                        case "freeSpace":v=Main.this.getCacheDir().getUsableSpace();break;
                        case "target":if(!m.optBoolean("inside")&&batch==null){picker(m,3);return;}startMix(m,null);v=true;break;
                        case "pcm":awaitExport();pcmStream.write(Base64.decode(m.getString("data"),Base64.DEFAULT));break;
                        case "frame":
                            awaitExport();
                            if(render==null||!render.optString("format").equals("mp4")||cancel)throw new IOException("No active video.");
                            if(frameStream==null){vcodec="h264".equals(m.optString("codec"))?"h264":"mjpeg";frames=temp("raw");frameStream=new RandomAccessFile(frames,"rw");}
                            if(!vcodec.equals(m.optString("codec")))throw new IOException("Video codec changed during export.");
                            byte[] frameBytes=Base64.decode(m.getString("data"),Base64.DEFAULT);
                            if(journal!=null)journal.append(frameStream,frameBytes);else frameStream.write(frameBytes);break;
                        case "abort":cleanup();clearBatch();break;
                        case "finish":v=finish(m);break;
                        case "session":v=account.restore();if(v!=null)LibraryJob.schedule(Main.this);break;
                        case "announcement":
                            if(account.home.origin!=null)v=Home.json(account.home.request("notice","GET",null));
                            break;
                        case "discordShare":{
                            String link=m.getString("data"),prefix=account.home.origin+"/share/";
                            if(!link.startsWith(prefix)||!link.substring(prefix.length()).matches("[a-f0-9]{32}"))throw new IOException("Invalid link.");
                            runOnUiThread(()->{
                                Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,link).setPackage("com.discord");
                                try{startActivity(share);}catch(ActivityNotFoundException missing){startActivity(Intent.createChooser(share.setPackage(null),"Share Drift link"));}
                            });v=true;break;
                        }
                        case "workspace":v=account.home.workspace(m.getString("data"),m.getString("file"));break;
                        case "auth":throw new IOException("Email and password sign-in is temporarily unavailable.");
                        case "discord":v=account.discord(m.getString("client"));LibraryJob.schedule(Main.this);break;
                        case "logout":account.logout();exposed.entrySet().removeIf(x->x.getValue().getParentFile().getParentFile().equals(account.root));break;
                        case "list":v=account.list(account.folder());break;
                        case "view":v=expose(account.file(m.getString("file")));break;
                        case "sync":v=account.sync(m);break;
                        case "homeLink":case "homeSync":v=account.home.run(op.equals("homeSync"));break;
                        case "homeTransfers":v=account.home.transfers(m);break;
                        case "forget":account.forget();break;
                    }
                    if(m.optInt("id")!=0)reply(m,v,null);
                }catch(Throwable e){
                    if(e instanceof Home.Removed)try{account.logout();}catch(Exception ignored){}
                    if(op.equals("finish"))cleanup();
                    if(op.equals("discord")&&!(e instanceof IOException))reply(m,null,"Discord sign-in was interrupted. Please try again.");
                    else if(op.equals("decode")&&!(e instanceof IOException&&
                            ("Choose a track up to 10 minutes for mobile.".equals(e.getMessage())||
                             "Choose an earlier start in this recording.".equals(e.getMessage()))))
                        reply(m,null,"Cannot open this track. Check the file and its permissions.");
                    else reply(m,null,e.getMessage()==null?e.toString():e.getMessage());
                }
            });
        }
    }
}
