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
    private final ConcurrentMap<Integer,Home> transferring=new ConcurrentHashMap<>();
    private static JobInfo.Builder network(Context context,int id){
        JobInfo.Builder job=new JobInfo.Builder(id,new ComponentName(context,LibraryJob.class));
        Main current=activity;
        if(current!=null&&Home.wifiOnly(current.account))
            return job.setRequiredNetwork(new android.net.NetworkRequest.Builder()
                .addTransportType(android.net.NetworkCapabilities.TRANSPORT_WIFI)
                .addCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET).build());
        return job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
    }
    static void schedule(Context context){
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        JobInfo prior=scheduler.getPendingJob(PERIODIC),next=network(context,PERIODIC).setPeriodic(15*60000L).build();
        if(prior==null||!java.util.Objects.equals(prior.getRequiredNetwork(),next.getRequiredNetwork())){
            scheduler.schedule(next);
            if(scheduler.getPendingJob(RETRY)!=null)later(context);
        }
    }
    static void later(Context context){
        context.getSystemService(JobScheduler.class).schedule(network(context,RETRY).setMinimumLatency(10000L).build());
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
                    transferring.put(p.getJobId(),a.home);
                    a.home.run(true);
                    if(current!=null)current.runOnUiThread(()->{if(!current.isDestroyed())current.web.evaluateJavascript("window.driftResume?.()",null);});
                }
            }catch(Home.Removed removed){try{a.logout();}catch(Exception ignored){}}
            catch(Exception offline){retry=p.getJobId()==RETRY;}
            finally{
                if(a!=null)transferring.remove(p.getJobId(),a.home);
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
        Home home=transferring.remove(p.getJobId());
        if(home!=null)home.interruptTransfer();
        return true;
    }
}
