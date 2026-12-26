package studio.drift.remix;

import android.content.*;
import android.net.Uri;
import static android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION;

// Keep one read-only SAF grant. The WebView receives queue indices, never provider addresses.
final class RecentTrack {
    private static final String KEY="lastTrack";
    private final SharedPreferences prefs;
    private final ContentResolver resolver;
    RecentTrack(Context context){
        prefs=context.getSharedPreferences("drift",Context.MODE_PRIVATE);
        resolver=context.getContentResolver();
    }
    Uri read(){
        String saved=prefs.getString(KEY,null);
        return saved==null?null:Uri.parse(saved);
    }
    boolean select(Uri selected){
        Uri previous=read();
        if(selected!=null&&selected.equals(previous))return true;
        if(selected!=null&&"content".equals(selected.getScheme())){
            try{
                resolver.takePersistableUriPermission(selected,FLAG_GRANT_READ_URI_PERMISSION);
            }catch(RuntimeException unavailable){selected=null;}
        }else selected=null;
        SharedPreferences.Editor edit=prefs.edit();
        if(selected==null)edit.remove(KEY);else edit.putString(KEY,selected.toString());
        if(!edit.commit()){
            if(selected!=null)release(selected);
            return false;
        }
        if(previous!=null&&!previous.equals(selected))release(previous);
        return selected!=null;
    }
    private void release(Uri uri){
        try{resolver.releasePersistableUriPermission(uri,FLAG_GRANT_READ_URI_PERMISSION);}
        catch(RuntimeException ignored){}
    }
}
