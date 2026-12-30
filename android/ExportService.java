package studio.drift.remix;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.lang.ref.WeakReference;
import org.json.JSONObject;

// One user-initiated export owns one foreground session. Renderer and FFmpeg
// callbacks can outlive an individual segment. Ignore stale jobs and actions.
// All session and service state below is confined to Android's main thread.
public final class ExportService extends Service {
    private static final String CHANNEL="drift.processing";
    private static final int ID=280;
    private static Session active;
    private static ExportService current;
    private static final class Session {
        final WeakReference<Main> owner;
        final String token;
        final ExportPolicy policy=new ExportPolicy();
        long changed=SystemClock.elapsedRealtime();
        int percent;
        String phase="Preparing";
        boolean pausable=true,cancellable=true;
        Session(Main app,String token){owner=new WeakReference<>(app);this.token=token;}
        boolean paused(){return pausable&&policy.paused();}
        void tell(String command,String reason){
            Main app=owner.get();
            if(app!=null&&!app.isDestroyed())app.exportEvent(token,command,reason);
        }
    }
    private final Handler handler=new Handler(Looper.getMainLooper());
    private NotificationManager notifications;
    private PowerManager power;
    private PowerManager.WakeLock lock;
    private long renewAt,lastCard;
    private boolean foreground;

    static boolean start(Main app,String token){
        if(!token.matches("[a-f0-9]{32}")||!app.resumed||app.isDestroyed()||app.isFinishing()||active!=null)return false;
        active=new Session(app,token);
        try{
            app.startForegroundService(new Intent(app,ExportService.class).setAction(token+".start"));
            return true;
        }catch(RuntimeException e){active=null;return false;}
    }
    static boolean visible(Context context){
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        NotificationChannel ch=nm.getNotificationChannel(CHANNEL);
        return nm.areNotificationsEnabled()&&(ch==null||ch.getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }
    static boolean running(Main app){return active!=null&&active.owner.get()==app;}
    static void end(Main app){
        if(!running(app))return;
        app.pauseExport(false);
        active=null;
        if(current!=null)current.finishService();
        else app.stopService(new Intent(app,ExportService.class));
    }
    static void update(Main app,JSONObject m){
        if(!running(app)||!active.token.equals(m.optString("token")))return;
        if(m.optString("op").equals("exportStop")){end(app);return;}
        if(m.has("userPause")){
            if(active.pausable)active.policy.user=m.optBoolean("userPause");
            refresh(true);
            return;
        }
        if(!m.has("percent"))return;
        active.percent=Math.max(0,Math.min(99,m.optInt("percent")));
        // Only fixed phase names appear on the lock screen.
        switch(m.optInt("phase")){
            case 1:active.phase="Rendering audio";break;
            case 2:active.phase="Rendering video";break;
            case 3:active.phase="Encoding";break;
            case 4:active.phase="Saving";break;
            default:active.phase="Preparing";
        }
        boolean change=active.pausable!=m.optBoolean("pausable")||active.cancellable!=m.optBoolean("cancellable");
        active.pausable=m.optBoolean("pausable");active.cancellable=m.optBoolean("cancellable");
        if(!active.paused())active.changed=SystemClock.elapsedRealtime();
        refresh(change);
    }
    static void encoded(Main app,double progress){
        if(!running(app)||active.pausable)return;
        active.changed=SystemClock.elapsedRealtime();
        // The JS manager maps per-output progress to the entire queue.
        active.tell("encoded",Integer.toString(Math.max(92,Math.min(99,92+(int)(progress*7)))));
    }
    static void committing(Main app){
        if(!running(app))return;
        active.cancellable=false;active.pausable=false;active.phase="Saving";
        active.tell("saving","");refresh(true);
    }
    private static void refresh(boolean event){
        if(event){
            active.changed=SystemClock.elapsedRealtime();
            active.tell(active.paused()?"pause":"resume",active.paused()?active.policy.reason():"");
        }
        if(current!=null)current.publish(event);
    }
    private void interrupt(String why){
        if(active!=null)active.tell("interrupt",why);
        active=null;finishService();
    }
    private final Runnable pulse=new Runnable(){
        public void run(){
            Session job=active;
            if(job==null||job.owner.get()==null){active=null;finishService();return;}
            long now=SystemClock.elapsedRealtime();
            if(ExportPolicy.stale(now-job.changed,job.paused(),!job.pausable)){
                interrupt("Export stopped after inactivity. Reopen the same mix to recover saved progress.");return;
            }
            int thermal;
            String previous=job.policy.reason();
            try{
                BatteryManager battery=getSystemService(BatteryManager.class);
                int percent=battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                thermal=Build.VERSION.SDK_INT>=29?power.getCurrentThermalStatus():0;
                job.policy.sample(thermal,percent,battery.isCharging());
            }catch(RuntimeException e){unavailable();return;}
            if(thermal>=4&&!job.pausable&&job.cancellable){
                interrupt("Device too hot. Let it cool before resuming the export.");return;
            }
            refresh(!previous.equals(job.policy.reason()));
            if(foreground)handler.postDelayed(this,15000);
        }
    };
    private void managePower(boolean work){
        long now=SystemClock.elapsedRealtime();
        if(work&&(!lock.isHeld()||now>=renewAt)){
            lock.acquire(120000L);renewAt=now+60000L;
        }else if(!work&&lock.isHeld())lock.release();
    }
    private PendingIntent action(String command){
        Intent i=new Intent(this,ExportService.class).setAction(active.token+"."+command);
        return PendingIntent.getService(this,0,i,PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification card(){
        Session job=active;
        String phase=job.paused()?job.policy.reason():job.phase;
        Notification.Builder b=new Notification.Builder(this,CHANNEL)
            .setContentTitle("Drift export · "+job.percent+"%").setContentText(phase)
            .setSmallIcon(PlaybackService.icon(this)).setContentIntent(PlaybackService.openApp(this))
            .setColor(0xffbba1ff).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
            .setCategory(Notification.CATEGORY_PROGRESS).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setProgress(100,job.percent,false);
        if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        if(job.pausable&&!job.policy.low&&!job.policy.hot){
            boolean resume=job.paused();
            b.addAction(resume?android.R.drawable.ic_media_play:android.R.drawable.ic_media_pause,
                resume?"Resume":"Pause",action(resume?"resume":"pause"));
        }
        if(job.cancellable)b.addAction(android.R.drawable.ic_delete,"Cancel",action("cancel"));
        return b.build();
    }
    private void publish(boolean force){
        if(active==null||!foreground)return;
        try{
            managePower(!active.paused());
            long now=SystemClock.elapsedRealtime();
            if(force||now-lastCard>=1000){lastCard=now;notifications.notify(ID,card());}
        }catch(RuntimeException limit){unavailable();}
    }
    private void unavailable(){
        if(active!=null)active.tell("unavailable","");
        active=null;finishService();
    }
    @Override public void onCreate(){
        super.onCreate();
        notifications=getSystemService(NotificationManager.class);
        NotificationChannel channel=new NotificationChannel(CHANNEL,"Export progress",NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);channel.setSound(null,null);notifications.createNotificationChannel(channel);
        power=getSystemService(PowerManager.class);
        lock=power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"Drift:Export");
        lock.setReferenceCounted(false);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        String op=intent==null?null:intent.getAction();
        if(active==null||active.owner.get()==null){stopSelf();return START_NOT_STICKY;}
        if(op==null||!op.startsWith(active.token+"."))return START_NOT_STICKY;
        String command=op.substring(active.token.length()+1);
        if(command.equals("start")){
            current=this;
            try{
                if(Build.VERSION.SDK_INT>=35)startForeground(ID,card(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING);
                else if(Build.VERSION.SDK_INT>=29)startForeground(ID,card(),ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                else startForeground(ID,card());
                foreground=true;handler.removeCallbacks(pulse);pulse.run();
                if(active!=null)active.tell("started",visible(this)?"visible":"hidden");
            }catch(RuntimeException limit){unavailable();}
        }else if(command.equals("cancel")&&active.cancellable){
            active.tell("cancel","");active=null;finishService();
        }else if(active.pausable&&(command.equals("pause")||command.equals("resume"))){
            active.policy.user=command.equals("pause");refresh(true);
        }
        return START_NOT_STICKY;
    }
    @Override public void onTimeout(int id,int type){
        interrupt("Android stopped background processing. Reopen the same mix to recover saved progress.");
    }
    private void finishService(){
        handler.removeCallbacksAndMessages(null);managePower(false);
        if(current==this)current=null;
        if(foreground){stopForeground(STOP_FOREGROUND_REMOVE);foreground=false;}
        stopSelf();
    }
    @Override public void onDestroy(){
        handler.removeCallbacksAndMessages(null);managePower(false);
        if(current==this){current=null;if(active!=null)active.tell("unavailable","");active=null;}
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i){return null;}
}
