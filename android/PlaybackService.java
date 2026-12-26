package studio.drift.remix;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.media.*;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.*;
import java.lang.ref.WeakReference;
import org.json.JSONObject;

// The Web Audio deck remains the only renderer. All session callbacks run on the main thread.
public final class PlaybackService extends Service {
    private static final String CHANNEL="drift.playback";
    private static final int ID=207;
    private static WeakReference<Main> owner=new WeakReference<>(null);
    private static PlaybackService current;
    private static JSONObject latest;
    private static boolean starting;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private MediaSession session;
    private NotificationManager notifications;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private Bitmap artwork;
    private boolean foreground,hasFocus,resume,playing;
    private String title="";
    private long duration=-1;
    private final Runnable expire=()->{if(!playing)end();};

    static void update(Main app,JSONObject data){
        if(app.isDestroyed()||app.isFinishing())return;
        if(data.optBoolean("clear")){detach(app);return;}
        if(!data.optBoolean("playing")&&!starting&&current==null)return;
        latest=data;
        owner=new WeakReference<>(app);
        if(current!=null){current.publish(data);return;}
        if(starting)return;
        starting=true;
        try{app.startForegroundService(new Intent(app,PlaybackService.class));}
        catch(RuntimeException e){starting=false;latest=null;app.media("unavailable",0);}
    }
    static void detach(Main app){
        if(owner.get()!=app)return;
        latest=null;owner.clear();
        if(current!=null)current.end();
    }
    private void command(String op,long ms){
        Main app=owner.get();
        if(app==null||app.isDestroyed()){end();return;}
        app.media(op,ms);
    }
    private final BroadcastReceiver noisy=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            if(AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())){
                resume=false;
                if(playing)command("pause",0);
            }
        }
    };
    private void focusChanged(int change){
        if(change==AudioManager.AUDIOFOCUS_GAIN){
            if(resume&&!playing)command("play",0);
            resume=false;
        }else if(change<0){
            resume=change!=AudioManager.AUDIOFOCUS_LOSS&&(playing||resume);
            if(playing)command("pause",0);
            if(!resume)releaseFocus();
        }
    }
    private void releaseFocus(){
        if(hasFocus)audio.abandonAudioFocusRequest(focus);
        hasFocus=false;
    }
    @Override public void onCreate(){
        super.onCreate();
        notifications=getSystemService(NotificationManager.class);
        NotificationChannel ch=new NotificationChannel(CHANNEL,"Playback",NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);ch.setSound(null,null);notifications.createNotificationChannel(ch);
        audio=getSystemService(AudioManager.class);
        AudioAttributes attr=new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attr)
            .setOnAudioFocusChangeListener(this::focusChanged,handler).setWillPauseWhenDucked(true).build();
        session=new MediaSession(this,"Drift");
        session.setPlaybackToLocal(attr);
        session.setSessionActivity(openApp(this));
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){command("play",0);}
            @Override public void onPause(){resume=false;command("pause",0);}
            @Override public void onStop(){command("stop",0);end();}
            @Override public void onSeekTo(long pos){command("seek",pos);}
            @Override public void onRewind(){command("rewind",0);}
            @Override public void onFastForward(){command("forward",0);}
            @Override public void onSkipToPrevious(){command("previous",0);}
            @Override public void onSkipToNext(){command("next",0);}
            @Override public void onCustomAction(String action,Bundle extras){
                if("forward".equals(action)||"rewind".equals(action))command(action,0);
            }
        },handler);
        Drawable mark=getApplicationInfo().loadIcon(getPackageManager());
        artwork=Bitmap.createBitmap(320,320,Bitmap.Config.ARGB_8888);
        mark.setBounds(0,0,320,320);mark.draw(new Canvas(artwork));
        IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(noisy,filter,Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy,filter);
    }
    static int icon(Context ctx){return ctx.getResources().getIdentifier("drift_status","drawable",ctx.getPackageName());}
    static PendingIntent openApp(Context ctx){
        Intent open=new Intent(ctx,Main.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx,0,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
    }
    private PendingIntent action(String op){
        return PendingIntent.getService(this,0,new Intent(this,PlaybackService.class).setAction(op),PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification.Action button(String op,String label,int res){
        return new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this,res),label,action(op)).build();
    }
    private Notification card(){
        return new Notification.Builder(this,CHANNEL).setSmallIcon(icon(this)).setLargeIcon(artwork)
            .setContentTitle(title).setContentText("Drift").setContentIntent(openApp(this))
            .setColor(0xffbba1ff).setOnlyAlertOnce(true).setShowWhen(false).setOngoing(playing)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setCategory(Notification.CATEGORY_TRANSPORT)
            .setDeleteIntent(action("stop"))
            .addAction(button("rewind","Back 10 seconds",android.R.drawable.ic_media_rew))
            .addAction(playing?button("pause","Pause",android.R.drawable.ic_media_pause):button("play","Play",android.R.drawable.ic_media_play))
            .addAction(button("forward","Forward 10 seconds",android.R.drawable.ic_media_ff))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2))
            .build();
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        starting=false;
        if(owner.get()==null||latest==null){stopSelf();return START_NOT_STICKY;}
        current=this;
        String op=intent==null?null:intent.getAction();
        if(op==null)publish(latest);
        else if("stop".equals(op)){command("stop",0);end();}
        else if("play".equals(op)||"pause".equals(op)||"forward".equals(op)||"rewind".equals(op)){
            resume=false;command(op,0);
        }
        return START_NOT_STICKY;
    }
    private void publish(JSONObject data){
        boolean play=data.optBoolean("playing");
        String name=data.optString("title","Drift");
        long len=Math.max(0,data.optLong("duration"));
        boolean changed=!title.equals(name)||duration!=len;
        boolean refresh=changed||play!=playing;
        playing=play;title=name;duration=len;
        boolean previous=data.optBoolean("previous"),next=data.optBoolean("next");
        if(changed){
            session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST,"Drift").putLong(MediaMetadata.METADATA_KEY_DURATION,len)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,artwork).build());
        }
        long actions=PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|
            PlaybackState.ACTION_STOP|PlaybackState.ACTION_SEEK_TO|PlaybackState.ACTION_FAST_FORWARD|PlaybackState.ACTION_REWIND;
        if(previous)actions|=PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if(next)actions|=PlaybackState.ACTION_SKIP_TO_NEXT;
        PlaybackState.Builder state=new PlaybackState.Builder().setActions(actions)
            .setState(play?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED,
                Math.max(0,Math.min(len,data.optLong("position"))),play?1f:0f,SystemClock.elapsedRealtime());
        state.addCustomAction("rewind","Back 10 seconds",android.R.drawable.ic_media_rew);
        state.addCustomAction("forward","Forward 10 seconds",android.R.drawable.ic_media_ff);
        session.setPlaybackState(state.build());
        if(!session.isActive())session.setActive(true);
        if(!foreground){
            startForeground(ID,card());foreground=true;
        }else if(refresh)notifications.notify(ID,card());
        if(play){
            handler.removeCallbacks(expire);resume=false;
            if(!hasFocus){
                hasFocus=audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
                if(!hasFocus)command("pause",0);
            }
        }else{
            if(!resume)releaseFocus();
            handler.removeCallbacks(expire);handler.postDelayed(expire,120000);
        }
    }
    private void end(){
        if(current==this){current=null;latest=null;owner.clear();}
        handler.removeCallbacksAndMessages(null);resume=false;releaseFocus();
        session.setActive(false);stopForeground(STOP_FOREGROUND_REMOVE);foreground=false;stopSelf();
    }
    @Override public void onDestroy(){
        if(current==this){current=null;latest=null;owner.clear();}
        handler.removeCallbacksAndMessages(null);releaseFocus();unregisterReceiver(noisy);session.release();
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent i){return null;}
}
