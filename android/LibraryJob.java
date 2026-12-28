package studio.drift.remix;

import android.app.job.*;
import android.content.*;
import java.util.concurrent.*;

// A foreground activity and scheduled work share the same executor, including
// token rotation. No music permissions or persistent service are needed.
public final class LibraryJob extends JobService {
    static final ExecutorService jobs=Executors.newSingleThreadExecutor();
    static volatile Main activity;
    private static final int PERIODIC=22001, RETRY=22002;
    private final ConcurrentMap<Integer,FutureTask<Void>> running=new ConcurrentHashMap<>();
    static void schedule(Context context){
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler.getPendingJob(PERIODIC)==null)
            scheduler.schedule(new JobInfo.Builder(PERIODIC,new ComponentName(context,LibraryJob.class))
                .setPeriodic(15*60000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }
    static void later(Context context){
        context.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(RETRY,new ComponentName(context,LibraryJob.class))
            .setMinimumLatency(10000L).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }
    static void cancel(Context context){
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        scheduler.cancel(PERIODIC);scheduler.cancel(RETRY);
    }
    @Override public boolean onStartJob(JobParameters p){
        FutureTask<Void> work=new FutureTask<>(()->{
            boolean retry=false;
            Main current=activity;
            Account a=current==null?new Account(this):current.account;
            try{
                if(a!=null&&a.restore()!=null&&a.home.origin!=null&&(current==null||!current.resumed)){
                    a.home.run(true);
                    if(current!=null)current.runOnUiThread(()->{if(!current.isDestroyed())current.web.evaluateJavascript("window.driftResume?.()",null);});
                }
            }catch(Home.Removed removed){try{a.logout();}catch(Exception ignored){}}
            catch(Exception offline){retry=p.getJobId()==RETRY;}
            finally{
                running.remove(p.getJobId());
                if(!Thread.currentThread().isInterrupted())jobFinished(p,retry);
            }
        },null);
        running.put(p.getJobId(),work);
        jobs.execute(work);
        return true;
    }
    @Override public boolean onStopJob(JobParameters p){
        Future<?> work=running.remove(p.getJobId());
        if(work!=null)work.cancel(true);
        return true;
    }
}
