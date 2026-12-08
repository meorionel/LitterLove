package dev.litterlove.lsposed;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;

/** No public queries or exports. Only the selected host UID may supply observations. */
public final class BridgeProvider extends ContentProvider {
    private void authorize() {
        if (Binder.getCallingUid()==android.os.Process.myUid()) return;
        String[] packages=getContext().getPackageManager().getPackagesForUid(Binder.getCallingUid());
        if(packages!=null)for(String p:packages)if(Contract.TARGET.equals(p))return;
        throw new SecurityException("Caller is not the authorized Mi Fitness host");
    }
    @Override public boolean onCreate(){return true;}
    @Override public Bundle call(String method,String arg,Bundle extras){
        authorize();Store db=Store.get(getContext());Bundle answer=new Bundle();
        if(extras!=null && extras.size()>30)throw new IllegalArgumentException("Oversized message");
        switch(method){
            case "config":answer.putBoolean("enabled",db.enabled());answer.putString("version",Contract.VERSION);break;
            case "hook":if(extras!=null)db.hook(extras);break;
            case "live":if(extras!=null)db.live(extras);break;
            case "sleep":if(extras!=null)db.sleep(extras);break;
            default:throw new IllegalArgumentException("Unknown bridge method");
        }
        return answer;
    }
    private RuntimeException blocked(){authorize();return new UnsupportedOperationException("Use the private app database interface");}
    @Override public Cursor query(Uri u,String[]p,String s,String[]a,String o){throw blocked();}
    @Override public Uri insert(Uri u,ContentValues v){throw blocked();}
    @Override public int update(Uri u,ContentValues v,String s,String[]a){throw blocked();}
    @Override public int delete(Uri u,String s,String[]a){throw blocked();}
    @Override public String getType(Uri u){authorize();return "vnd.android.cursor.item/vnd.litterlove.bridge";}
}
