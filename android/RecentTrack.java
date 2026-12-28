package studio.drift.remix;

import android.content.*;
import android.net.Uri;
import static android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION;

import java.util.*;
import org.json.*;

// Keep read-only SAF grants for the remembered queue. The WebView receives queue indices, never provider addresses.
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
    private Set<String> saved(){
        return prefs.getStringSet("queueGrants",Collections.emptySet());
    }
    JSONArray readQueue()throws Exception{
        return new JSONArray(prefs.getString("queueItems","[]"));
    }
    boolean saveQueue(List<Uri> queue,JSONArray order)throws Exception{
        if(order.length()>50)return false;
        Set<String> old=saved(),next=new HashSet<>();
        JSONArray items=new JSONArray();
        for(int i=0;i<order.length();i++){
            int k=order.optInt(i,-1);
            Uri u=k>=0&&k<queue.size()?queue.get(k):null;
            String item="";
            if(u!=null&&"content".equals(u.getScheme())){
                try{
                    resolver.takePersistableUriPermission(u,FLAG_GRANT_READ_URI_PERMISSION);
                    item=u.toString();next.add(item);
                }catch(RuntimeException ignored){}
            }
            items.put(item);
        }
        boolean ok=prefs.edit().putString("queueItems",items.toString()).putStringSet("queueGrants",next).commit();
        for(String uri:(ok?old:next)){
            if(!(ok?next:old).contains(uri)&&!Uri.parse(uri).equals(read()))release(Uri.parse(uri));
        }
        return ok;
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
            if(selected!=null&&!saved().contains(selected.toString()))release(selected);
            return false;
        }
        if(previous!=null&&!previous.equals(selected)&&!saved().contains(previous.toString()))release(previous);
        return selected!=null;
    }
    private void release(Uri uri){
        try{resolver.releasePersistableUriPermission(uri,FLAG_GRANT_READ_URI_PERMISSION);}
        catch(RuntimeException ignored){}
    }
}
