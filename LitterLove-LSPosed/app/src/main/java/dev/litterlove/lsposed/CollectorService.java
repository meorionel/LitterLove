package dev.litterlove.lsposed;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import java.util.concurrent.*;
import java.util.Locale;
import org.json.JSONObject;

/** One app-owned foreground collector; bounded measurement window per wall-clock minute. */
public final class CollectorService extends Service {
    public static final String STOP="stop", ONCE="once";
    private Handler handler;
    private HandlerThread thread;
    private PhoneCollector phone;
    private ReportClient reporter;
    private PowerManager.WakeLock lock;
    private boolean ticking;
    private volatile boolean destroyed;
    private boolean linked;
    private final ExecutorService requests=Executors.newSingleThreadExecutor();
    private final ExecutorService database=Executors.newSingleThreadExecutor();
    private final Runnable tick=new Runnable(){@Override public void run(){
        if(!Store.get(CollectorService.this).enabled())return;
        long delay=Contract.INTERVAL-System.currentTimeMillis()%Contract.INTERVAL;
        handler.postDelayed(this,delay);
        collect();
    }};
    @Override public IBinder onBind(Intent i){return null;}
    @Override public void onCreate(){
        super.onCreate();thread=new HandlerThread("LitterLove-Collector");thread.start();handler=new Handler(thread.getLooper());
        phone=new PhoneCollector(this,handler);
        ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(new NotificationChannel("collection","手环数据采集",NotificationManager.IMPORTANCE_LOW));
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent!=null&&STOP.equals(intent.getAction())){Store.get(this).enabled(false);stopSelf();return START_NOT_STICKY;}
        if(!Store.get(this).enabled()){stopSelf();return START_NOT_STICKY;}
        try{
            Notification n=notification();
            if(Build.VERSION.SDK_INT>=29){
                int types=ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
                if(PhonePermissions.location(this)&&PhonePermissions.background(this))types|=ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
                try{startForeground(1,n,types);}catch(SecurityException e){
                    if((types&ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)==0)throw e;
                    startForeground(1,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
                }
            }else startForeground(1,n);
            if(lock==null){lock=((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"LitterLove:MinuteCollector");lock.setReferenceCounted(false);lock.acquire();}
            if(!ticking){ticking=true;handler.post(tick);}
            else if(intent!=null&&ONCE.equals(intent.getAction()))handler.post(this::collect);
            Store.get(this).meta("service_seen",System.currentTimeMillis());
            if(reporter==null)reporter=new ReportClient(Store.get(this));
            return START_STICKY;
        }catch(RuntimeException e){Store.get(this).meta("service_error",e.toString());Store.get(this).enabled(false);stopSelf();return START_NOT_STICKY;}
    }
    private void collect(){
        if(destroyed)return;
        try{
        Store store=Store.get(this);long at=System.currentTimeMillis(),slot=SamplePolicy.bucket(at);
        phone.beginWindow();
        handler.postDelayed(()->{
            if(destroyed)return;
            phone.endWindow();
            try{database.execute(()->{if(!store.enabled()||destroyed)return;try{store.sample(slot,at,phone.snapshot());store.meta("collecting_until",0);updateNotification();}catch(Throwable e){store.meta("service_error",e.toString());}});}
            catch(RejectedExecutionException ignored){ /* The user paused while the deadline fired. */ }
        },Contract.WINDOW);
        database.execute(()->{if(destroyed)return;store.meta("service_seen",at);store.meta("collecting_until",at+Contract.WINDOW);store.meta("request_started",at);});
        requests.execute(()->{
            if(destroyed||!store.enabled()||System.currentTimeMillis()-at>15000)return;
            try{
                // Establish visibility once; slow cross-process calls never block the minute clock.
                if(!linked){grantUriPermission(Contract.TARGET,Contract.BRIDGE.buildUpon().appendPath("link").build(),Intent.FLAG_GRANT_WRITE_URI_PERMISSION);linked=true;}
                if(!destroyed&&store.enabled())send("collect",slot);
            }catch(RuntimeException e){store.meta("service_error",e.toString());}
        });
        }catch(RejectedExecutionException ignored){ /* Service was stopped between scheduling steps. */ }
    }
    private void send(String op,long slot){
        Intent command=new Intent(Contract.ACTION).setPackage(Contract.TARGET).putExtra("op",op).putExtra("request",slot);
        command.addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        if(Build.VERSION.SDK_INT>=34)sendBroadcast(command,null,BroadcastOptions.makeBasic().setDeferralPolicy(BroadcastOptions.DEFERRAL_POLICY_NONE).toBundle());
        else sendBroadcast(command);
    }
    private Notification notification(){
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,CollectorService.class).setAction(STOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        String brief="等待首次采样",detail=brief,title="LitterLove · 每分钟采集";long at=System.currentTimeMillis();
        try{
            JSONObject r=Store.get(this).latestSample();
            if(r!=null){
                at=r.optLong("captured_at",at);if(System.currentTimeMillis()-at>120000)title="LitterLove · 上次读数";
                brief="心率 "+reading(r,"bpm")+" · "+reading(r,"steps")+" 步 · 电量 "+reading(r,"battery")+"%";
                String charging=r.isNull("charging")?"充电未知":r.optInt("charging")==1?"充电中":"未充电";
                String sleep=r.isNull("sleeping")?"睡眠未知":r.optInt("sleeping")==1?"睡眠":"清醒";
                String location=r.isNull("phone_latitude")||r.isNull("phone_longitude")?"定位未获取":String.format(Locale.ROOT,"定位%s %.4f, %.4f","cached".equals(r.optString("phone_location_status"))?"(缓存)":"",r.optDouble("phone_latitude"),r.optDouble("phone_longitude"));
                String app=r.optString("phone_foreground_label","");
                if(app.isEmpty())app=r.optString("phone_foreground_package","");
                if(app.isEmpty()||app.equals("null")){String s=r.optString("phone_foreground_status");app="screen_off".equals(s)?"息屏":"locked".equals(s)?"锁屏":"前台未知";}
                detail=brief+"\n"+charging+" · "+sleep+"\n"+location+" · "+app;
            }
        }catch(Exception ignored){ /* Keep the foreground notification available if storage is busy. */ }
        return new Notification.Builder(this,"collection").setSmallIcon(getResources().getIdentifier("ic_launcher","drawable",getPackageName()))
            .setContentTitle(title).setContentText(brief).setStyle(new Notification.BigTextStyle().bigText(detail)).setWhen(at).setShowWhen(true)
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).addAction(new Notification.Action.Builder(null,"暂停采集",stop).build()).build();
    }
    private String reading(JSONObject row,String key){return row.isNull(key)?"—":String.format(Locale.ROOT,"%.0f",row.optDouble(key));}
    private void updateNotification(){
        Notification current=notification();
        new Handler(getMainLooper()).post(()->{if(!destroyed&&Store.get(this).enabled())((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).notify(1,current);});
    }
    @Override public void onDestroy(){
        destroyed=true;
        if(reporter!=null)reporter.close();
        if(phone!=null)phone.close();
        if(handler!=null)handler.removeCallbacksAndMessages(null);
        requests.shutdownNow();database.shutdownNow();
        send("stop",0);
        if(lock!=null&&lock.isHeld())lock.release();
        if(thread!=null)thread.quitSafely();
        revokeUriPermission(Contract.TARGET,Contract.BRIDGE.buildUpon().appendPath("link").build(),Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        Store.get(this).meta("collecting_until",0);Store.get(this).meta("service_stopped",System.currentTimeMillis());
        stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();
    }
}
