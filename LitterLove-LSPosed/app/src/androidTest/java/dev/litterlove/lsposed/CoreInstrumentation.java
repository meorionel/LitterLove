package dev.litterlove.lsposed;
import android.app.Instrumentation;
import android.content.*;
import android.os.Bundle;
import org.json.*;
import java.io.*;

/** Uses an isolated DB/preferences; never seeds or clears the user's production database. */
public final class CoreInstrumentation extends Instrumentation {
    private static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    @Override public void onStart(){
        Bundle result=new Bundle();Store db=null;Context target=getTargetContext();
        Context isolated=new ContextWrapper(target){@Override public android.content.SharedPreferences getSharedPreferences(String n,int m){return super.getSharedPreferences("core-tests-"+n,m);}};
        String name="litterlove-core-tests.db";target.deleteDatabase(name);
        try{
            migration(isolated);
            db=new Store(isolated,name);db.enabled(true);long now=System.currentTimeMillis(),slot=SamplePolicy.bucket(now);
            Store second=new Store(isolated,name);db.enabled(false);check(!second.enabled(),"independent helpers see paused state");second.enabled(true);check(db.enabled(),"independent helpers see resumed state");second.close();
            Bundle hook=new Bundle();hook.putString("device","test-device-a");hook.putBoolean("selected",true);hook.putBoolean("connected",true);hook.putLong("request",slot);db.hook(hook);
            Bundle live=new Bundle();live.putString("device","test-device-a");live.putLong("at",now);live.putDouble("bpm",73);live.putDouble("steps",1234);live.putDouble("battery",77);live.putDouble("charging",0);db.live(live);
            Bundle sleep=new Bundle();sleep.putString("device","test-device-a");sleep.putLong("bed",now/1000-3600);sleep.putLong("end",now/1000-60);sleep.putLong("at",now-20000);sleep.putInt("finished",0);sleep.putInt("bytes",500);db.sleep(sleep);
            sleep.putLong("at",now-1000);db.sleep(sleep);
            ContentValues phone=new ContentValues();phone.put("phone_latitude",0.0);phone.put("phone_longitude",120.125);phone.put("phone_location_accuracy",8.5);phone.put("phone_location_at",now);phone.put("phone_location_status","fresh");phone.put("phone_foreground_package","test.app");phone.put("phone_foreground_label","测试应用");phone.put("phone_foreground_status","ok");phone.put("phone_foreground_at",now);phone.put("phone_screen_locked",0);
            db.sample(slot,now,phone);JSONObject snap=db.snapshot(24),latest=snap.getJSONObject("latest");
            check(latest.getDouble("phone_latitude")==0&&latest.getDouble("phone_longitude")==120.125,"phone coordinates including zero persist");
            check(latest.getString("phone_foreground_package").equals("test.app"),"foreground package persists");
            check(latest.getInt("steps")==1234&&latest.getInt("bpm")==73,"actual sample values");
            check(latest.getInt("charging")==0,"explicit not-charging");
            check(latest.isNull("sleeping"),"unfinished report must not imply sleeping");
            check(snap.getJSONObject("sleepReport").getLong("first_seen")==now-20000,"duplicate sleep processing must not refresh content timestamp");
            db.sample(slot,now+60000);check(db.snapshot(24).getJSONObject("latest").getInt("bpm")==73,"same-minute retry must not erase good row");
            db.sample(slot+60000,now+60000);latest=db.snapshot(24).getJSONObject("latest");check(latest.isNull("bpm")&&latest.isNull("steps"),"stale readings must become null");
            check(latest.isNull("phone_latitude")&&latest.isNull("phone_foreground_package"),"missing phone data never carried forward");
            sleep.putInt("finished",1);sleep.putLong("at",now);db.sleep(sleep);check(db.snapshot(24).getJSONObject("sleepReport").getInt("finished")==1,"finished report update");
            ByteArrayOutputStream csv=new ByteArrayOutputStream();db.exportCsv(csv);String export=csv.toString("UTF-8");check(export.contains("bpm_at")&&export.contains("sleep_finished")&&export.contains("phone_location_accuracy")&&export.contains("phone_foreground_package")&&export.contains("test.app")&&export.split("\r\n").length==3,"full CSV columns/rows");
            db.close();db=new Store(isolated,name);check(db.snapshot(24).getJSONObject("storage").getInt("count")==2,"SQLite persistence after reopen");
            String reportKey="instrumentation-key-01234567890123456789";
            db.reportSettings("192.168.31.105:3000",reportKey);
            check(db.reportUrl().equals("ws://192.168.31.105:3000/ws"),"editable report address persists and normalizes");
            check(!db.snapshot(24).toString().contains(reportKey),"snapshot must not expose report API key");
            JSONObject pending=db.pendingReport("destination-a");String collector=pending.getString("collector_id");
            check(db.snapshot(24).getJSONObject("meta").getString("collector_id").equals(collector),"visible collector ID matches upload identity");
            check(pending.getJSONArray("samples").length()==2&&pending.getJSONArray("sleep_reports").length()==2,"pending includes full local history");
            check(db.pendingReport("destination-a").getJSONArray("samples").length()==2,"reading a batch does not mark it uploaded");
            db.acknowledgeReport("destination-a",pending);
            check(db.pendingReport("destination-a").getJSONArray("samples").length()==0&&db.pendingReport("destination-a").getJSONArray("sleep_reports").length()==0,"success acknowledgement marks only batch rows delivered");
            sleep.putLong("at",now+1);db.sleep(sleep);
            db.acknowledgeReport("destination-a",pending);
            check(db.pendingReport("destination-a").getJSONArray("sleep_reports").length()==1,"new sleep revision survives an old batch acknowledgement");
            check(db.pendingReport("destination-b").getJSONArray("samples").length()==2,"new destination receives full history");
            db.close();db=new Store(isolated,name);
            check(collector.equals(db.pendingReport("destination-a").getString("collector_id"))&&db.pendingReport("destination-a").getJSONArray("samples").length()==0,"collector identity and receipts survive process restart");
            hook.putString("device","test-device-b");db.hook(hook);check(db.snapshot(24).isNull("sleepReport"),"sleep reports isolated by device");
            boolean rejected=false;try{db.clear();}catch(IllegalStateException expected){rejected=true;}check(rejected,"cannot clear while collection enabled");
            db.enabled(false);db.clear();check(db.snapshot(24).getJSONObject("storage").getInt("count")==0,"explicit clear while paused");
            check(db.pendingReport("destination-a").getJSONArray("sleep_reports").length()==0,"clear removes reporting queue");
            result.putString("stream","PASS: SQLite v1 migration, phone coordinates/apps, values, nulls, sleep provenance, duplicate suppression, device isolation, CSV, persistence, clear protection, report receipts, destination replay and credential exclusion\n");finish(-1,result);
        }catch(Throwable e){result.putString("stream","FAIL: "+e+"\n");finish(0,result);}finally{if(db!=null)db.close();target.deleteDatabase(name);isolated.getSharedPreferences("collector",0).edit().clear().commit();}
    }
    private void migration(Context context)throws Exception{
        String name="litterlove-v1-migration-tests.db";context.deleteDatabase(name);
        android.database.sqlite.SQLiteDatabase old=context.openOrCreateDatabase(name,0,null);
        try{
            old.execSQL("CREATE TABLE meta (name TEXT PRIMARY KEY,value TEXT)");
            old.execSQL("CREATE TABLE observations (name TEXT PRIMARY KEY,value REAL NOT NULL,observed_at INTEGER NOT NULL)");
            old.execSQL("CREATE TABLE sleep_reports (id INTEGER PRIMARY KEY AUTOINCREMENT,device_key TEXT NOT NULL,bed INTEGER,end INTEGER,finished INTEGER,bytes INTEGER,first_seen INTEGER,last_seen INTEGER,UNIQUE(device_key,bed,end,finished,bytes))");
            old.execSQL("CREATE TABLE samples (bucket INTEGER PRIMARY KEY,captured_at INTEGER NOT NULL,device_key TEXT,bpm REAL,bpm_at INTEGER,steps REAL,steps_at INTEGER,battery REAL,battery_at INTEGER,charging REAL,charging_at INTEGER,sleeping REAL,sleeping_at INTEGER,sleep_start INTEGER,sleep_end INTEGER,sleep_finished INTEGER,sleep_observed_at INTEGER,connected INTEGER,status TEXT NOT NULL)");
            old.execSQL("INSERT INTO samples(bucket,captured_at,bpm,steps,status) VALUES(60000,80000,72,900,'ok')");
            old.execSQL("INSERT INTO meta(name,value) VALUES('enabled','1')");old.setVersion(1);
        }finally{old.close();}
        Store upgraded=new Store(context,name);
        try{
            JSONObject snap=upgraded.snapshot(24),row=snap.getJSONObject("latest");
            check(snap.getJSONObject("storage").getInt("count")==1&&row.getInt("bpm")==72&&row.getInt("steps")==900,"migration preserves v1 health history");
            check(upgraded.enabled()&&row.has("phone_latitude")&&row.isNull("phone_latitude")&&row.isNull("phone_foreground_package"),"migration preserves enable state; old phone fields null");
        }finally{upgraded.close();context.deleteDatabase(name);}
    }
}
