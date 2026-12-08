package dev.litterlove.lsposed;
import android.content.*;
public final class BootReceiver extends BroadcastReceiver{
    @Override public void onReceive(Context c,Intent i){
        if(!Intent.ACTION_BOOT_COMPLETED.equals(i.getAction())&&!Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction()))return;
        Store store=Store.get(c);if(!store.enabled())return;
        try{c.startForegroundService(new Intent(c,CollectorService.class));}catch(RuntimeException e){store.meta("service_error","自动恢复失败，请打开应用重新开始："+e);}
    }
}
