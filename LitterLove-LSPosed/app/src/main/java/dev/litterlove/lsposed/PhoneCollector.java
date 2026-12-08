package dev.litterlove.lsposed;

import android.app.*;
import android.app.usage.*;
import android.content.*;
import android.content.pm.*;
import android.location.*;
import android.os.*;
import java.util.*;

/** Native phone collection; no additional Xposed scope or privileged system hooks. */
public final class PhoneCollector {
    private final Context context;
    private final LocationManager locations;
    private final Handler handler;
    private final PhonePolicy.Foreground foreground=new PhonePolicy.Foreground();
    private final Map<String,String> labels=new HashMap<>();
    private Location lastLocation;
    private volatile String locationError="";
    private volatile long windowStart;
    private long queriedUntil;
    private boolean closed;
    private final LocationListener listener=new LocationListener(){
        @Override public void onLocationChanged(Location l){accept(l);}
        @Override public void onProviderEnabled(String p){}
        @Override public void onProviderDisabled(String p){}
        @Override public void onStatusChanged(String p,int s,Bundle extras){}
    };
    public PhoneCollector(Context c,Handler h){context=c;handler=h;locations=(LocationManager)c.getSystemService(Context.LOCATION_SERVICE);}
    private long age(Location l){return (SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos())/1000000;}
    private boolean usable(Location l,long now){return l!=null&&l.hasAccuracy()&&PhonePolicy.usableLocation(l.getLatitude(),l.getLongitude(),l.getAccuracy(),l.getTime(),age(l),now);}
    private synchronized void accept(Location l){
        long now=System.currentTimeMillis();if(!usable(l,now))return;
        if(!usable(lastLocation,now)||l.getTime()>lastLocation.getTime()+30000||l.getTime()>=lastLocation.getTime()-30000&&l.getAccuracy()<=lastLocation.getAccuracy())lastLocation=new Location(l);
    }
    public synchronized void beginWindow(){
        if(closed)return;
        endWindow();windowStart=System.currentTimeMillis();locationError="";
        try{
        if(!PhonePermissions.location(context)||!PhonePermissions.background(context)||!locations.isLocationEnabled())return;
        for(String provider:locations.getAllProviders()){
            try{
                if(!locations.isProviderEnabled(provider))continue;
                accept(locations.getLastKnownLocation(provider));
                if(LocationManager.GPS_PROVIDER.equals(provider)||LocationManager.NETWORK_PROVIDER.equals(provider)||"fused".equals(provider))
                    locations.requestLocationUpdates(provider,1000,0,listener,handler.getLooper());
            }catch(RuntimeException e){locationError=e.getClass().getSimpleName();}
        }
        }catch(RuntimeException e){locationError=e.getClass().getSimpleName();}
    }
    public synchronized void endWindow(){try{locations.removeUpdates(listener);}catch(RuntimeException ignored){}}
    public synchronized void close(){closed=true;endWindow();}
    public ContentValues snapshot(){
        long now=System.currentTimeMillis();ContentValues row=new ContentValues();
        try{location(row,now);}catch(RuntimeException e){row.put("phone_location_status","error");}
        try{foreground(row,now);}catch(RuntimeException e){row.put("phone_foreground_status","error");}
        return row;
    }
    private void location(ContentValues row,long now){
        String status;
        if(!PhonePermissions.location(context))status="permission_required";
        else if(!PhonePermissions.background(context))status="background_required";
        else if(!locations.isLocationEnabled())status="disabled";
        else{
            Location l;synchronized(this){l=lastLocation==null?null:new Location(lastLocation);}
            if(usable(l,now)){
                row.put("phone_latitude",l.getLatitude());row.put("phone_longitude",l.getLongitude());row.put("phone_location_accuracy",l.getAccuracy());
                row.put("phone_location_at",l.getTime());row.put("phone_location_age_ms",age(l));row.put("phone_location_provider",l.getProvider());
                row.put("phone_location_mock",Build.VERSION.SDK_INT>=31?(l.isMock()?1:0):(l.isFromMockProvider()?1:0));
                status=l.getTime()>=windowStart?"fresh":"cached";
            }else status=locationError.isEmpty()?"timeout":"error";
        }
        row.put("phone_location_status",status);
    }
    private void foreground(ContentValues row,long now){
        boolean interactive=((PowerManager)context.getSystemService(Context.POWER_SERVICE)).isInteractive();
        boolean locked=((KeyguardManager)context.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked();
        row.put("phone_screen_interactive",interactive?1:0);row.put("phone_screen_locked",locked?1:0);row.put("phone_foreground_at",now);
        if(!PhonePermissions.usage(context)){foreground.clear();queriedUntil=0;row.put("phone_foreground_status","permission_required");return;}
        try{
            if(queriedUntil>now){queriedUntil=0;foreground.clear();}
            UsageStatsManager usage=(UsageStatsManager)context.getSystemService(Context.USAGE_STATS_SERVICE);
            long since=queriedUntil==0?now-86400000:Math.max(now-86400000,queriedUntil-5000);
            UsageEvents events=usage.queryEvents(since,now+1);
            if(events==null){foreground.clear();queriedUntil=0;row.put("phone_foreground_status","unavailable");return;}
            UsageEvents.Event e=new UsageEvents.Event();
            while(events.hasNextEvent()){
                events.getNextEvent(e);
                String activity=e.getClassName();
                foreground.accept(e.getEventType(),e.getPackageName(),activity,e.getTimeStamp());
            }
            queriedUntil=now;
            PhonePolicy.Foreground.Entry active=foreground.current();
            if(!interactive)row.put("phone_foreground_status","screen_off");
            else if(locked)row.put("phone_foreground_status","locked");
            else if(active==null)row.put("phone_foreground_status","unknown");
            else{
                row.put("phone_foreground_package",active.packageName);row.put("phone_foreground_label",label(active.packageName));
                row.put("phone_foreground_event_at",active.at);row.put("phone_foreground_status","ok");
            }
        }catch(RuntimeException e){foreground.clear();queriedUntil=0;row.put("phone_foreground_status","error");}
    }
    private String label(String pkg){
        if(labels.containsKey(pkg))return labels.get(pkg);
        String label=pkg;try{PackageManager pm=context.getPackageManager();label=String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkg,0)));}catch(PackageManager.NameNotFoundException ignored){}
        if(labels.size()>256)labels.clear();labels.put(pkg,label);return label;
    }
}
