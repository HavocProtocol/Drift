package studio.drift.remix;

import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.provider.Settings;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

final class Updates {
    static final int PERMISSION=61;
    private final Main host;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy=new AtomicBoolean();
    private volatile ReleaseInfo offer;
    private JSONObject permissionRequest;

    Updates(Main activity){
        host=activity;
        UpdateProvider.apk(host).delete();
        temp().delete();
    }
    private File temp(){return new File(host.getCacheDir(),"Drift-update.part.apk");}
    void stop(){io.shutdownNow();}
    private void finish(JSONObject m,Object value,String error){
        busy.set(false);host.reply(m,value,error);
    }
    private boolean active(){return !host.isDestroyed() && !host.isFinishing();}
    void request(JSONObject m){
        if(!active())return;
        if(!host.getPackageName().equals("studio.drift.remix")){
            finish(m,new JSONObject(java.util.Collections.singletonMap("disabled",true)),null);return;
        }
        if(!busy.compareAndSet(false,true)){host.reply(m,null,"An update is already in progress.");return;}
        if("checkUpdate".equals(m.optString("op"))){
            io.execute(()->check(m));return;
        }
        if(offer==null || !offer.version.equals(m.optString("name")) || host.render!=null){
            finish(m,null,"Check for updates again after finishing your mix.");return;
        }
        if(!host.getPackageManager().canRequestPackageInstalls()){
            try{
                permissionRequest=m;
                host.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:"+host.getPackageName())),PERMISSION);
            }catch(Exception e){
                permissionRequest=null;
                finish(m,null,"Allow Drift to install updates in Android settings, then try again.");
            }
        }else download(m);
    }
    void permissionResult(){
        JSONObject m=permissionRequest;permissionRequest=null;
        if(m==null)return;
        if(!host.getPackageManager().canRequestPackageInstalls()){
            finish(m,null,"Installation permission wasn’t granted. Nothing was installed.");return;
        }
        download(m);
    }
    private PackageInfo installed() throws Exception {
        return host.getPackageManager().getPackageInfo(host.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES);
    }
    private void check(JSONObject m){
        try(BufferedReader key=new BufferedReader(new InputStreamReader(host.getAssets().open("update-public.txt"),StandardCharsets.US_ASCII))){
            ReleaseInfo r=ReleaseInfo.latest(key.readLine());
            offer=r.newer(installed().getLongVersionCode())?r:null;
            JSONObject result=new JSONObject();
            if(offer!=null)result.put("version",r.version).put("size",r.size);
            finish(m,result,null);
        }catch(Exception e){finish(m,null,"Couldn’t verify the latest GitHub release. Check your connection and try again.");}
    }
    private void download(JSONObject m){
        final ReleaseInfo r=offer;
        io.execute(()->{
            File file=temp();
            try{
                r.download(file);
                PackageInfo app=installed();
                PackageInfo next=host.getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNING_CERTIFICATES);
                if(next==null || !app.packageName.equals(next.packageName) || !r.version.equals(next.versionName) ||
                   next.getLongVersionCode()!=r.code || !r.newer(app.getLongVersionCode()) ||
                   next.signingInfo==null || app.signingInfo==null ||
                   !Arrays.equals(next.signingInfo.getApkContentsSigners(),app.signingInfo.getApkContentsSigners()))
                    throw new IOException();
                if(!file.renameTo(UpdateProvider.apk(host)))throw new IOException();
                host.runOnUiThread(()->{
                    if(!active())return;
                    try{
                        if(!host.resumed || host.render!=null)throw new IOException();
                        Intent open=new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateProvider.uri(host),UpdateProvider.MIME)
                                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        host.startActivity(open);
                        finish(m,true,null);
                    }catch(Exception e){finish(m,null,"Keep Drift open and in the foreground to install the update.");}
                });
            }catch(Exception e){
                file.delete();
                finish(m,null,"The APK couldn’t be downloaded or verified. Please try again.");
            }
        });
    }
}
