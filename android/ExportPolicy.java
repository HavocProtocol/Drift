package studio.drift.remix;

// Android 9 has no thermal status API. A missing battery reading is unknown,
// never an instruction to stop a job. Separate reasons preserve manual pause.
final class ExportPolicy {
    boolean user,hot,low;
    void sample(int thermal,int percent,boolean charging){
        hot=thermal>=3||(hot&&thermal>=2);
        low=!charging&&percent>=0&&percent<=(low?14:10);
    }
    boolean paused(){return user||hot||low;}
    String reason(){
        if(hot)return "Cooling down";
        if(low)return "Connect a charger";
        return user?"Paused":"";
    }
    static boolean stale(long idle,boolean paused,boolean finishing){
        return idle>=(paused?30:finishing?20:10)*60000L;
    }
}
