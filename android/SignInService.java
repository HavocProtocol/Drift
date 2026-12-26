package studio.drift.remix;
import android.app.*;
import android.content.*;
import android.os.*;

// Android may freeze a cached app before the external browser reaches its loopback redirect.
public final class SignInService extends Service {
    private final Handler handler=new Handler(Looper.getMainLooper());
    private void finish(){stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();}
    @Override public int onStartCommand(Intent i,int flags,int startId){
        NotificationManager manager=getSystemService(NotificationManager.class);
        NotificationChannel channel=new NotificationChannel("drift.signin","Sign-in",NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);manager.createNotificationChannel(channel);
        Notification note=new Notification.Builder(this,"drift.signin")
            .setSmallIcon(PlaybackService.icon(this)).setContentTitle("Signing in to Drift")
            .setContentText("Finish in your browser or return to Drift to cancel.")
            .setContentIntent(PlaybackService.openApp(this)).setOngoing(true).setOnlyAlertOnce(true).build();
        startForeground(208,note);
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(this::finish,160000);
        return START_NOT_STICKY;
    }
    @Override public void onTimeout(int id){finish();}
    @Override public void onTimeout(int id,int type){finish();}
    @Override public void onDestroy(){handler.removeCallbacksAndMessages(null);super.onDestroy();}
    @Override public IBinder onBind(Intent i){return null;}
}
