package dev.litterlove.lsposed;

import android.app.*;
import android.content.*;
import android.os.*;
import de.robv.android.xposed.*;
import de.robv.android.xposed.callbacks.XC_LoadPackage;
import java.lang.reflect.*;
import java.security.MessageDigest;
import java.util.*;

/** Legacy API 82 entry point, works with LSPosed and the verified NPatch legacy adapter. */
public final class HookEntry implements IXposedHookLoadPackage {
    private Context context;
    private ClassLoader loader;
    private String process;
    private Handler worker;
    private Class<?> packetClass;
    private Method parse;
    private boolean initialized, receiverReady, liveOwned, externalLive;
    private volatile boolean enabled;
    private boolean healthSyncInFlight;
    private long streamGeneration, lastObservationAt;
    private Map<String,Object> previous;
    private final Set<Object> callbacks=Collections.synchronizedSet(new HashSet<>());
    private final ThreadLocal<Boolean> sending=new ThreadLocal<>();
    private final FinishFlags finishFlags=new FinishFlags();

    @Override public void handleLoadPackage(XC_LoadPackage.LoadPackageParam p){
        if(!Contract.TARGET.equals(p.packageName))return;
        process=p.processName;loader=p.classLoader;
        XposedBridge.log("LitterLove-LSPosed "+Contract.VERSION+" loaded in "+process);
        XC_MethodHook attach=new XC_MethodHook(){@Override protected void afterHookedMethod(MethodHookParam p){ initialize((Context)p.args[0]); }};
        XposedHelpers.findAndHookMethod(Application.class,"attach",Context.class,attach);
        XposedHelpers.findAndHookMethod(Instrumentation.class,"callApplicationOnCreate",Application.class,new XC_MethodHook(){
            @Override protected void afterHookedMethod(MethodHookParam p){initialize((Application)p.args[0]);}
        });
    }
    private synchronized void initialize(Context c){
        if(initialized)return;
        context=c;loader=c.getClassLoader();
        HandlerThread thread=new HandlerThread("LitterLove-Host");thread.start();worker=new Handler(thread.getLooper());
        try{
            installPackets();installSleep();
            if(Contract.TARGET.equals(process)){
                BroadcastReceiver receiver=new BroadcastReceiver(){@Override public void onReceive(Context ctx,Intent intent){
                    String op=intent.getStringExtra("op");long request=intent.getLongExtra("request",0);
                    worker.post(()->{if("collect".equals(op))collect(request);else if("stop".equals(op)){enabled=false;stopLive();}});
                }};
                if(Build.VERSION.SDK_INT>=33)context.registerReceiver(receiver,new IntentFilter(Contract.ACTION),Contract.PERMISSION,null,Context.RECEIVER_EXPORTED);
                else context.registerReceiver(receiver,new IntentFilter(Contract.ACTION),Contract.PERMISSION,null);
                receiverReady=true;
            }
            initialized=true;
            worker.postDelayed(new Runnable(){@Override public void run(){
                Bundle config=bridge("config",new Bundle());enabled=config!=null&&config.getBoolean("enabled");
                if(Contract.TARGET.equals(process))heartbeat(0);
                worker.postDelayed(this,60000);
            }},10000);
            XposedBridge.log("LitterLove-LSPosed "+Contract.VERSION+" hooks ready in "+process);
        }catch(Throwable e){error("initialize",e);}
    }
    private void installPackets()throws Exception{
        Class<?> impl=loader.loadClass("com.xiaomi.fitness.device.contact.DeviceContactImpl");
        for(Method m:impl.getDeclaredMethods()){
            Class<?>[] t=m.getParameterTypes();
            if(m.getName().equals("call")&&t.length==5&&t[0]==String.class&&t[2]==boolean.class)packetClass=t[1];
        }
        if(packetClass==null)throw new NoSuchMethodException("Packet call");
        for(Method m:packetClass.getDeclaredMethods())if(Modifier.isStatic(m.getModifiers())&&m.getReturnType()==packetClass&&Arrays.equals(m.getParameterTypes(),new Class<?>[]{byte[].class})){m.setAccessible(true);parse=m;break;}
        if(parse==null)throw new NoSuchMethodException("Packet parse");
        for(Method m:impl.getDeclaredMethods())if(m.getName().equals("call")&&m.getParameterTypes().length==5&&m.getParameterTypes()[1]==packetClass){
            XposedBridge.hookMethod(m,new XC_MethodHook(){@Override protected void beforeHookedMethod(MethodHookParam p){
                if(Boolean.TRUE.equals(sending.get()))return;
                try{
                    int type=XposedHelpers.getIntField(p.args[1],"e"),command=XposedHelpers.getIntField(p.args[1],"f");
                    if(type==8&&command==45)externalLive=true;
                    else if(type==8&&command==46)externalLive=false;
                }catch(Throwable ignored){}
            }});
        }
        Class<?> adapter=loader.loadClass("com.xiaomi.fitness.device.contact.DeviceDataHandlerAdapter");
        for(String name:new String[]{"handleRawInternal","handlePacketInternal"})XposedBridge.hookAllMethods(adapter,name,new XC_MethodHook(){
            @Override protected void beforeHookedMethod(MethodHookParam p){
                if(!enabled||p.args.length!=3||!(p.args[2] instanceof byte[]))return;
                try{
                    Map<String,Object> decoded=XiaomiDecoder.decode((byte[])p.args[2]);
                    if(decoded.isEmpty())return;
                    long at=System.currentTimeMillis();
                    synchronized(HookEntry.this){if(decoded.equals(previous)&&at-lastObservationAt<250)return;previous=decoded;lastObservationAt=at;}
                    Bundle data=new Bundle();data.putString("device",deviceKey(String.valueOf(p.args[0])));data.putLong("at",at);
                    for(String key:new String[]{"bpm","steps","batteryPercent","charging","sleeping"}){
                        Object value=decoded.get(key);String metric=key.equals("batteryPercent")?"battery":key;
                        if(value instanceof Boolean)data.putDouble(metric,(Boolean)value?1:0);else if(value instanceof Number)data.putDouble(metric,((Number)value).doubleValue());
                    }
                    worker.post(()->bridge("live",data));
                }catch(IllegalArgumentException ignored){}catch(Throwable e){error("decode",e);}
            }
        });
    }
    private void installSleep()throws Exception{
        Class<?> recorder=loader.loadClass("com.xiaomi.fit.fitness.device.mi.parse.utils.MiParsedDataRecorder");
        int count=0;
        for(Method m:recorder.getDeclaredMethods())if(m.getName().equals("recordSleepSegment")&&m.getParameterTypes().length==4){
            XposedBridge.hookMethod(m,new XC_MethodHook(){@Override protected void beforeHookedMethod(MethodHookParam p){
                if(!enabled||p.args[1]==null||p.args[2]==null)return;
                try{
                    Object data=p.args[2];
                    Bundle row=new Bundle();row.putLong("at",System.currentTimeMillis());
                    Object bed=XposedHelpers.callMethod(data,"getDeviceBedTime"),end=XposedHelpers.callMethod(data,"getDeviceWakeupTime");
                    if(!(bed instanceof Number)||!(end instanceof Number))return;
                    row.putLong("bed",((Number)bed).longValue());row.putLong("end",((Number)end).longValue());
                    row.putInt("bytes",((Number)XposedHelpers.callMethod(data,"getSleepSrcDataLen")).intValue());
                    // False may be a default if the wire flag was absent. Record explicit provenance below.
                    row.putInt("finished",Boolean.TRUE.equals(XposedHelpers.callMethod(data,"isSleepFinish"))?1:0);
                    if(!finishFlags.takeValid(data))return;
                    worker.post(()->{try{Object dev=device();if(dev!=null){row.putString("device",deviceKey((String)XposedHelpers.callMethod(dev,"getDid")));bridge("sleep",row);}}catch(Throwable e){error("sleep",e);}});
                }catch(Throwable e){error("sleep_capture",e);}
            }});count++;
        }
        if(count==0)throw new NoSuchMethodException("Sleep recorder");
        Class<?> parser=loader.loadClass("com.xiaomi.fit.fitness.parser.daily.AllDaySleepParser");
        XposedBridge.hookAllMethods(parser,"setSleepReportData",new XC_MethodHook(){@Override protected void afterHookedMethod(MethodHookParam p){
            if(p.hasThrowable()||p.args[0]==null)return;
            try{
                Object item=p.args[0];Object value=XposedHelpers.callMethod(item,"getValue");
                if(Integer.valueOf(-1).equals(XposedHelpers.callMethod(item,"getType"))&&Boolean.TRUE.equals(XposedHelpers.callMethod(item,"getValid"))&&value instanceof Number){
                    int raw=((Number)value).intValue();finishFlags.remember(p.args[1],raw==0||raw==1);
                }
            }catch(Throwable e){error("sleep_flag",e);}
        }});
    }
    private void collect(long request){
        try{
            Bundle config=bridge("config",new Bundle());enabled=config!=null&&config.getBoolean("enabled");
            heartbeat(request);if(!enabled)return;
            Object dev=device();if(dev==null||!Boolean.TRUE.equals(XposedHelpers.callMethod(dev,"isDeviceConnected")))return;
            send(2,1,true);
            if(!externalLive&&!liveOwned){send(8,45,false);liveOwned=true;}
            long generation=++streamGeneration;
            worker.postDelayed(()->{if(generation==streamGeneration)stopLive();},Contract.WINDOW-1000);
            syncHealth(dev);
        }catch(Throwable e){error("collect",e);stopLive();}
    }
    private void syncHealth(Object dev){
        if(healthSyncInFlight)return;
        try{
            Object syncer=instance("com.xiaomi.fit.fitness.sync.export.api.FitnessSyncer","com.xiaomi.fit.fitness.sync.export.di.FitnessSyncExtKt");
            Class<?> cb=loader.loadClass("com.xiaomi.fitness.device.contact.export.DeviceSyncCallback");
            Object callback=Proxy.newProxyInstance(loader,new Class<?>[]{cb},(proxy,method,args)->{
                if(method.getDeclaringClass()==Object.class){if(method.getName().equals("hashCode"))return System.identityHashCode(proxy);if(method.getName().equals("equals"))return proxy==args[0];return "LitterLoveHealthSync";}
                worker.post(()->{healthSyncInFlight=false;callbacks.remove(proxy);Bundle status=new Bundle();status.putString("healthSync",method.getName().equals("onSyncSuccess")?"success":"error");bridge("hook",status);});return null;
            });
            callbacks.add(callback);healthSyncInFlight=true;
            XposedHelpers.callMethod(syncer,"syncDataAuto",XposedHelpers.callMethod(dev,"getDid"),callback);
            worker.postDelayed(()->{if(callbacks.remove(callback))healthSyncInFlight=false;},45000);
        }catch(Throwable e){healthSyncInFlight=false;error("health_sync",e);}
    }
    private void stopLive(){
        streamGeneration++;
        if(liveOwned){liveOwned=false;if(!externalLive)try{send(8,46,false);}catch(Throwable e){error("stop_stream",e);}}
    }
    private void heartbeat(long request){
        Bundle status=new Bundle();status.putString("version",Contract.VERSION);status.putString("process",process);
        if(request>0)status.putLong("request",request);
        try{
            status.putString("hostVersion",context.getPackageManager().getPackageInfo(Contract.TARGET,0).versionName);
            Object dev=device();
            if(dev!=null){
                status.putString("device",deviceKey((String)XposedHelpers.callMethod(dev,"getDid")));status.putBoolean("selected",true);
                status.putBoolean("connected",Boolean.TRUE.equals(XposedHelpers.callMethod(dev,"isDeviceConnected")));
                Object info=XposedHelpers.callMethod(dev,"getDeviceInfo");
                status.putString("model",String.valueOf(XposedHelpers.callMethod(info,"getModel")));
                status.putString("firmware",String.valueOf(XposedHelpers.callMethod(info,"getFirmwareVersion")));
            }else status.putBoolean("connected",false);
        }catch(Throwable e){status.putString("error",cause(e).toString());}
        bridge("hook",status);
    }
    private Object instance(String type,String ext)throws Exception{
        Class<?> api=loader.loadClass(type);
        for(Field f:api.getDeclaredFields())if(Modifier.isStatic(f.getModifiers())&&f.getType().getName().endsWith("$Companion")){
            f.setAccessible(true);Object companion=f.get(null);return loader.loadClass(ext).getMethod("getInstance",companion.getClass()).invoke(null,companion);
        }
        throw new IllegalStateException("Missing companion: "+type);
    }
    private Object device()throws Exception{
        return XposedHelpers.callMethod(instance("com.xiaomi.fitness.device.manager.export.WearableDeviceManager","com.xiaomi.fitness.device.manager.export.DeviceManagerExtKt"),"getCurrentDeviceModel");
    }
    private void send(int type,int command,boolean reply)throws Exception{
        Object dev=device();if(dev==null)throw new IllegalStateException("No selected wearable");
        Object contact=instance("com.xiaomi.fitness.device.contact.export.DeviceContact","com.xiaomi.fitness.device.contact.export.DeviceSyncExtKt");
        Class<?> cb=loader.loadClass("com.xiaomi.fitness.device.contact.export.OnSyncCallback");
        Object callback=Proxy.newProxyInstance(loader,new Class<?>[]{cb},(proxy,method,args)->{
            if(method.getDeclaringClass()==Object.class){if(method.getName().equals("hashCode"))return System.identityHashCode(proxy);if(method.getName().equals("equals"))return proxy==args[0];return "LitterLoveCallback";}
            if(method.getName().equals("onError")){Bundle error=new Bundle();error.putString("error","Command "+type+"/"+command+" failed: "+args[2]);worker.post(()->bridge("hook",error));}
            callbacks.remove(proxy);return null;
        });
        if(reply)callbacks.add(callback);
        Object packet=parse.invoke(null,(Object)XiaomiDecoder.request(type,command));
        try{sending.set(true);contact.getClass().getMethod("call",String.class,packetClass,boolean.class,cb,int.class).invoke(contact,XposedHelpers.callMethod(dev,"getDid"),packet,reply,reply?callback:null,6000);}
        finally{sending.remove();if(reply)worker.postDelayed(()->callbacks.remove(callback),15000);}
    }
    private Bundle bridge(String method,Bundle data){
        try{return context.getContentResolver().call(Contract.BRIDGE,method,null,data);}catch(Throwable e){XposedBridge.log("LitterLove bridge "+method+": "+cause(e));return null;}
    }
    private static String deviceKey(String did){
        try{byte[] hash=MessageDigest.getInstance("SHA-256").digest(did.getBytes("UTF-8"));StringBuilder s=new StringBuilder();for(byte b:hash)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}catch(Exception e){throw new IllegalStateException(e);}
    }
    private static Throwable cause(Throwable e){while(e instanceof InvocationTargetException&&e.getCause()!=null)e=e.getCause();return e;}
    private void error(String stage,Throwable e){XposedBridge.log("LitterLove "+stage+": "+cause(e));if(worker!=null)worker.post(()->{Bundle row=new Bundle();row.putString("error",stage+": "+cause(e));bridge("hook",row);});}
}
