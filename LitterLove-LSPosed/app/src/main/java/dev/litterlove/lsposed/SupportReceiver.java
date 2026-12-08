package dev.litterlove.lsposed;
import android.content.*;
import android.os.Bundle;
import java.io.*;
/** Read-only ADB support export, gated by the platform DUMP permission. No collection controls. */
public final class SupportReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){
        PendingResult pending=goAsync();String op=intent.getStringExtra("op");
        new Thread(()->{
            try{
                File root=context.getExternalFilesDir("diagnostics");if(root==null)throw new IOException("Storage unavailable");root.mkdirs();
                File target=new File(root,"csv".equals(op)?"samples.csv":"snapshot.json"),temp=new File(root,target.getName()+".tmp");
                Store store=Store.get(context);
                if("csv".equals(op))store.exportCsv(new FileOutputStream(temp));
                else try(FileOutputStream out=new FileOutputStream(temp)){out.write(store.snapshot(24).toString().getBytes("UTF-8"));}
                if(!temp.renameTo(target))throw new IOException("Export rename failed");
                pending.setResultCode(-1);pending.setResultData(target.getAbsolutePath());
            }catch(Throwable e){pending.setResultCode(0);pending.setResultData(e.toString());}finally{pending.finish();}
        },"LitterLove-Support").start();
    }
}
