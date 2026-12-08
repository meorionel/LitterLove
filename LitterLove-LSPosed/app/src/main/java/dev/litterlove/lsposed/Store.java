package dev.litterlove.lsposed;

import android.content.*;
import android.database.Cursor;
import android.database.sqlite.*;
import android.os.Bundle;
import org.json.*;
import java.io.*;
import java.util.*;

/** App-owned SQLite database. Hook processes only reach it through the checked provider. */
public final class Store extends SQLiteOpenHelper implements ReportClient.Storage {
    private static final String[] PHONE_COLUMNS={"phone_latitude REAL","phone_longitude REAL","phone_location_accuracy REAL","phone_location_at INTEGER","phone_location_age_ms INTEGER","phone_location_provider TEXT","phone_location_mock INTEGER","phone_location_status TEXT","phone_foreground_package TEXT","phone_foreground_label TEXT","phone_foreground_at INTEGER","phone_foreground_event_at INTEGER","phone_foreground_status TEXT","phone_screen_interactive INTEGER","phone_screen_locked INTEGER"};
    private static Store instance;
    private final Context context;
    public static synchronized Store get(Context c) {
        if (instance == null) instance = new Store(c.getApplicationContext(), "litterlove.db");
        return instance;
    }
    public Store(Context c, String name) { super(c, name, null, 3); context = c; setWriteAheadLoggingEnabled(true); }
    @Override public void onConfigure(SQLiteDatabase db) { db.setForeignKeyConstraintsEnabled(true); }
    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE meta (name TEXT PRIMARY KEY, value TEXT)");
        db.execSQL("CREATE TABLE observations (name TEXT PRIMARY KEY, value REAL NOT NULL, observed_at INTEGER NOT NULL)");
        db.execSQL("CREATE TABLE sleep_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, device_key TEXT NOT NULL, bed INTEGER, end INTEGER, finished INTEGER, bytes INTEGER, first_seen INTEGER, last_seen INTEGER, UNIQUE(device_key,bed,end,finished,bytes))");
        db.execSQL("CREATE TABLE samples (bucket INTEGER PRIMARY KEY, captured_at INTEGER NOT NULL, device_key TEXT, bpm REAL, bpm_at INTEGER, steps REAL, steps_at INTEGER, battery REAL, battery_at INTEGER, charging REAL, charging_at INTEGER, sleeping REAL, sleeping_at INTEGER, sleep_start INTEGER, sleep_end INTEGER, sleep_finished INTEGER, sleep_observed_at INTEGER, connected INTEGER, status TEXT NOT NULL)");
        db.execSQL("CREATE INDEX sleep_reports_seen ON sleep_reports(first_seen)");
        addPhoneColumns(db);
        addReportReceipts(db);
    }
    private void addPhoneColumns(SQLiteDatabase db){for(String column:PHONE_COLUMNS)db.execSQL("ALTER TABLE samples ADD COLUMN "+column);}
    private void addReportReceipts(SQLiteDatabase db){db.execSQL("CREATE TABLE report_receipts (destination TEXT NOT NULL,kind TEXT NOT NULL,row_key INTEGER NOT NULL,revision INTEGER NOT NULL,PRIMARY KEY(destination,kind,row_key))");}
    @Override public void onUpgrade(SQLiteDatabase db, int old, int next) {
        if(old<1||next!=3)throw new IllegalStateException("Missing migration " + old + " -> " + next);
        if(old<2)addPhoneColumns(db);
        if(old<3)addReportReceipts(db);
    }
    public synchronized String reportUrl(){String url=meta("report_url");return url.isEmpty()&&meta("report_configured").isEmpty()?ReportingDefaults.URL:url;}
    public synchronized String reportApiKey(){return meta("report_configured").isEmpty()?ReportingDefaults.API_KEY:meta("report_api_key");}
    public synchronized String collectorId(){
        String id=meta("collector_id");
        if(id.isEmpty()){id=UUID.randomUUID().toString();meta("collector_id",id);}
        return id;
    }
    public synchronized void reportSettings(String address,String key){
        String url=ReportConfig.normalize(address);
        if(!url.isEmpty()&&(key.length()<32||key.length()>4096||java.util.regex.Pattern.compile("\\s").matcher(key).find()))throw new IllegalArgumentException("API Key 需要 32–4096 个无空白字符");
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        try{meta("report_url",url);meta("report_api_key",key);meta("report_configured",1);meta("report_status",url.isEmpty()?"已关闭上报":"等待连接");meta("report_error","");db.setTransactionSuccessful();}finally{db.endTransaction();}
    }
    public synchronized JSONObject pendingReport(String destination)throws JSONException {
        String collector=collectorId();
        JSONArray samples=new JSONArray(),reports=new JSONArray();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT s.* FROM samples s LEFT JOIN report_receipts r ON r.destination=? AND r.kind='sample' AND r.row_key=s.bucket WHERE r.row_key IS NULL ORDER BY s.bucket LIMIT 100",new String[]{destination})){while(c.moveToNext())samples.put(object(c));}
        try(Cursor c=getReadableDatabase().rawQuery("SELECT s.* FROM sleep_reports s LEFT JOIN report_receipts r ON r.destination=? AND r.kind='sleep' AND r.row_key=s.id WHERE r.row_key IS NULL OR r.revision<s.last_seen ORDER BY s.last_seen,s.id LIMIT 100",new String[]{destination})){while(c.moveToNext())reports.put(object(c));}
        return new JSONObject().put("version",1).put("collector_id",collector).put("samples",samples).put("sleep_reports",reports);
    }
    public synchronized void acknowledgeReport(String destination,JSONObject batch)throws JSONException {
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        try{
            for(String kind:new String[]{"sample","sleep"}){
                JSONArray rows=batch.getJSONArray(kind.equals("sample")?"samples":"sleep_reports");
                for(int i=0;i<rows.length();i++){
                    JSONObject row=rows.getJSONObject(i);ContentValues receipt=new ContentValues();
                    receipt.put("destination",destination);receipt.put("kind",kind);receipt.put("row_key",row.getLong(kind.equals("sample")?"bucket":"id"));receipt.put("revision",row.getLong(kind.equals("sample")?"captured_at":"last_seen"));
                    db.insertWithOnConflict("report_receipts",null,receipt,SQLiteDatabase.CONFLICT_REPLACE);
                }
            }
            meta("report_last_success",System.currentTimeMillis());db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    public synchronized boolean enabled() {
        if(meta("enabled").isEmpty()){
            ContentValues legacy=new ContentValues();legacy.put("name","enabled");legacy.put("value",context.getSharedPreferences("collector",0).getBoolean("enabled",false)?"1":"0");
            getWritableDatabase().insertWithOnConflict("meta",null,legacy,SQLiteDatabase.CONFLICT_IGNORE);
        }
        return "1".equals(meta("enabled"));
    }
    public synchronized void enabled(boolean enabled) {
        meta("enabled",enabled?1:0);
        context.getSharedPreferences("collector", 0).edit().putBoolean("enabled", enabled).commit();
    }
    public synchronized void meta(String name, Object value) {
        ContentValues row = new ContentValues(); row.put("name", name); row.put("value", String.valueOf(value));
        getWritableDatabase().insertWithOnConflict("meta", null, row, SQLiteDatabase.CONFLICT_REPLACE);
    }
    public synchronized String meta(String name) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT value FROM meta WHERE name=?", new String[]{name})) { return c.moveToFirst() ? c.getString(0) : ""; }
    }
    public synchronized long metaLong(String name) { try { return Long.parseLong(meta(name)); } catch (NumberFormatException e) { return 0; } }
    private boolean deviceMatches(Bundle data, boolean selection) {
        String key = data.getString("device", ""), active = meta("device");
        if (key.isEmpty()) return false;
        if (active.isEmpty() || (selection && !key.equals(active))) {
            if (!active.isEmpty()) getWritableDatabase().delete("observations", null, null);
            meta("device", key); return true;
        }
        return key.equals(active);
    }
    public synchronized void hook(Bundle data) {
        if (data.getBoolean("selected", false)) deviceMatches(data, true);
        meta("hook_seen", System.currentTimeMillis());
        for (String key : new String[]{"version", "hostVersion", "model", "firmware", "process", "healthSync"}) if (data.containsKey(key)) meta(key, data.getString(key, ""));
        if (data.containsKey("connected")) { meta("connected", data.getBoolean("connected") ? 1 : 0); meta("connection_seen", System.currentTimeMillis()); }
        if (data.containsKey("error")) meta("error", data.getString("error"));
        if (data.containsKey("request")) meta("hook_request", data.getLong("request"));
    }
    public synchronized void live(Bundle data) {
        if (!enabled() || !deviceMatches(data, false)) return;
        long now = System.currentTimeMillis(), at = data.getLong("at");
        if (at < now - 120000 || at > now + 1000) return;
        SQLiteDatabase db = getWritableDatabase(); db.beginTransaction();
        try {
            meta("packet_seen",at);
            for (String metric : Contract.METRICS) if (data.containsKey(metric)) {
                double value = data.getDouble(metric);
                if (SamplePolicy.fresh(metric, value, at, at, now) == null) continue;
                try (Cursor old = db.rawQuery("SELECT observed_at FROM observations WHERE name=?", new String[]{metric})) {
                    if (old.moveToFirst() && old.getLong(0) > at) continue;
                }
                ContentValues row = new ContentValues(); row.put("name", metric); row.put("value", value); row.put("observed_at", at);
                db.insertWithOnConflict("observations", null, row, SQLiteDatabase.CONFLICT_REPLACE);
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }
    public synchronized void sleep(Bundle data) {
        if (!enabled() || !deviceMatches(data, false)) return;
        long bed = data.getLong("bed"), end = data.getLong("end"), at = data.getLong("at");
        int finish = data.getInt("finished", -1), bytes = data.getInt("bytes", 0);
        if (bed <= 0 || end < bed || (finish != 0 && finish != 1) || at <= 0 || at > System.currentTimeMillis() + 1000) return;
        SQLiteDatabase db = getWritableDatabase();
        // Duplicate processing updates last_seen only, never the content's first-observed time.
        String device=meta("device");ContentValues row=new ContentValues();row.put("device_key",device);row.put("bed",bed);row.put("end",end);row.put("finished",finish);row.put("bytes",bytes);row.put("first_seen",at);row.put("last_seen",at);
        db.insertWithOnConflict("sleep_reports",null,row,SQLiteDatabase.CONFLICT_IGNORE);
        db.execSQL("UPDATE sleep_reports SET last_seen=MAX(last_seen,?) WHERE device_key=? AND bed=? AND end=? AND finished=? AND bytes=?",new Object[]{at,device,bed,end,finish,bytes});
    }
    public synchronized void sample(long slot, long requestedAt) {
        sample(slot,requestedAt,null);
    }
    public synchronized void sample(long slot, long requestedAt,ContentValues phone) {
        long now = System.currentTimeMillis(); SQLiteDatabase db = getWritableDatabase();
        ContentValues row = new ContentValues(); row.put("bucket", SamplePolicy.bucket(slot)); row.put("captured_at", now); row.put("device_key", meta("device"));
        if(phone!=null)for(String column:PHONE_COLUMNS){String key=column.split(" ")[0];if(phone.containsKey(key))row.put(key,phone.getAsString(key));}
        Map<String,Double> values = new HashMap<>();
        for (String metric : Contract.METRICS) {
            Double value = null; long at = 0;
            try (Cursor c = db.rawQuery("SELECT value, observed_at FROM observations WHERE name=?", new String[]{metric})) {
                if (c.moveToFirst()) { at = c.getLong(1); value = SamplePolicy.fresh(metric, c.getDouble(0), at, requestedAt, now); }
            }
            if (value == null) { row.putNull(metric); row.putNull(metric + "_at"); }
            else { row.put(metric, value); row.put(metric + "_at", at); }
            values.put(metric, value);
        }
        String device = meta("device");
        // Report times remain visible even when sleeping is unknown; reports are not state inference.
        try (Cursor c = db.rawQuery("SELECT bed,end,finished,first_seen FROM sleep_reports WHERE device_key=? ORDER BY first_seen DESC,id DESC LIMIT 1", new String[]{device})) {
            if (c.moveToFirst()) { row.put("sleep_start", c.getLong(0)); row.put("sleep_end", c.getLong(1)); row.put("sleep_finished", c.getInt(2)); row.put("sleep_observed_at", c.getLong(3)); }
        }
        boolean hooked = now - metaLong("hook_seen") <= 90000 || now - metaLong("packet_seen") <= 90000;
        Boolean connected = null;
        if (now - metaLong("connection_seen") <= 90000 && !meta("connected").isEmpty()) connected = metaLong("connected") == 1;
        if (connected == null) row.putNull("connected"); else row.put("connected", connected ? 1 : 0);
        row.put("status", now-requestedAt>Contract.WINDOW+5000?"delayed":SamplePolicy.status(hooked, connected, values.get("bpm"), values.get("steps"), values.get("battery")));
        // A service restart in the same minute must not erase a successful row with a partial attempt.
        db.insertWithOnConflict("samples", null, row, SQLiteDatabase.CONFLICT_IGNORE);
        meta("last_sample", now);
    }
    private JSONObject object(Cursor c) throws JSONException {
        JSONObject row = new JSONObject();
        for (int i = 0; i < c.getColumnCount(); i++) {
            Object value = JSONObject.NULL;
            if (!c.isNull(i)) switch (c.getType(i)) {
                case Cursor.FIELD_TYPE_INTEGER: value = c.getLong(i); break;
                case Cursor.FIELD_TYPE_FLOAT: value = c.getDouble(i); break;
                default: value = c.getString(i);
            }
            row.put(c.getColumnName(i), value);
        }
        return row;
    }
    public synchronized JSONObject latestSample() throws JSONException {
        try(Cursor c=getReadableDatabase().rawQuery("SELECT * FROM samples ORDER BY bucket DESC LIMIT 1",null)){return c.moveToFirst()?object(c):null;}
    }
    public synchronized JSONObject snapshot(int hours) throws JSONException {
        hours = hours == 168 ? 168 : hours == 2 ? 2 : 24;
        SQLiteDatabase db = getReadableDatabase(); long now = System.currentTimeMillis();
        JSONObject out = new JSONObject(), metadata = new JSONObject();
        try (Cursor c = db.rawQuery("SELECT name,value FROM meta WHERE name!='report_api_key'", null)) { while (c.moveToNext()) metadata.put(c.getString(0), c.getString(1)); }
        metadata.put("report_url",reportUrl());
        metadata.put("collector_id",collectorId());
        metadata.put("report_key_configured",!reportApiKey().isEmpty());
        out.put("meta", metadata); out.put("enabled", enabled()); out.put("now", now); out.put("version", Contract.VERSION);
        out.put("phonePermissions",PhonePermissions.snapshot(context));
        try (Cursor c = db.rawQuery("SELECT * FROM samples ORDER BY bucket DESC LIMIT 1", null)) { out.put("latest", c.moveToFirst() ? object(c) : JSONObject.NULL); }
        try (Cursor c = db.rawQuery("SELECT * FROM sleep_reports WHERE device_key=? ORDER BY first_seen DESC,id DESC LIMIT 1", new String[]{meta("device")})) { out.put("sleepReport", c.moveToFirst() ? object(c) : JSONObject.NULL); }
        try (Cursor c = db.rawQuery("SELECT COUNT(*) AS count,MIN(bucket) AS first,MAX(bucket) AS last FROM samples", null)) { c.moveToFirst(); out.put("storage", object(c)); }
        Calendar start = Calendar.getInstance(); start.set(Calendar.HOUR_OF_DAY,0); start.set(Calendar.MINUTE,0); start.set(Calendar.SECOND,0); start.set(Calendar.MILLISECOND,0);
        try (Cursor c = db.rawQuery("SELECT COUNT(*) AS records,ROUND(AVG(bpm)) AS heartAverage,MIN(bpm) AS heartMin,MAX(bpm) AS heartMax FROM samples WHERE bucket>=?", new String[]{String.valueOf(start.getTimeInMillis())})) { c.moveToFirst(); out.put("today", object(c)); }
        long bin = hours == 168 ? 600000 : 60000;
        JSONArray history = new JSONArray();
        try (Cursor c = db.rawQuery("SELECT bucket / ? * ? AS bucket,AVG(bpm) AS bpm,MAX(steps) AS steps,AVG(battery) AS battery,MAX(charging) AS charging,MAX(sleeping) AS sleeping,COUNT(*) AS points FROM samples WHERE bucket>=? GROUP BY bucket / ? ORDER BY bucket / ?", new String[]{""+bin,""+bin,""+(now-hours*3600000L),""+bin,""+bin})) {
            while(c.moveToNext()) history.put(object(c));
        }
        JSONArray records = new JSONArray();
        try (Cursor c = db.rawQuery("SELECT * FROM samples ORDER BY bucket DESC LIMIT 180", null)) { while(c.moveToNext()) records.put(object(c)); }
        out.put("history", history); out.put("records",records); out.put("binMs",bin); out.put("rangeHours",hours);
        File file=context.getDatabasePath(getDatabaseName());
        out.put("databaseBytes",file.length()+new File(file.getPath()+"-wal").length()+new File(file.getPath()+"-shm").length());
        return out;
    }
    public synchronized void exportCsv(OutputStream stream) throws IOException {
        try (Writer writer = new OutputStreamWriter(stream, "UTF-8"); Cursor c = getReadableDatabase().rawQuery("SELECT * FROM samples ORDER BY bucket", null)) {
            writer.write('\uFEFF'); writer.write(String.join(",",c.getColumnNames())); writer.write("\r\n");
            while(c.moveToNext()) {
                for(int i=0;i<c.getColumnCount();i++) { if(i>0)writer.write(','); if(!c.isNull(i))writer.write("\""+c.getString(i).replace("\"","\"\"")+"\""); }
                writer.write("\r\n");
            }
        }
    }
    public synchronized void clear() {
        if (enabled()) throw new IllegalStateException("请先暂停采集，再清空记录");
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        try { for(String table:new String[]{"samples","sleep_reports","observations","report_receipts"})db.delete(table,null,null); meta("last_sample",0);db.setTransactionSuccessful(); } finally {db.endTransaction();}
    }
}
