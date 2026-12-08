package dev.litterlove.lsposed;

import android.Manifest;
import android.app.AppOpsManager;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.os.*;
import org.json.*;

public final class PhonePermissions {
    public static boolean location(Context c){return granted(c,Manifest.permission.ACCESS_FINE_LOCATION)||granted(c,Manifest.permission.ACCESS_COARSE_LOCATION);}
    public static boolean precise(Context c){return granted(c,Manifest.permission.ACCESS_FINE_LOCATION);}
    public static boolean background(Context c){return Build.VERSION.SDK_INT<29||granted(c,Manifest.permission.ACCESS_BACKGROUND_LOCATION);}
    private static boolean granted(Context c,String p){return c.checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED;}
    public static boolean usage(Context c){
        AppOpsManager ops=(AppOpsManager)c.getSystemService(Context.APP_OPS_SERVICE);
        int mode=ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,android.os.Process.myUid(),c.getPackageName());
        return mode==AppOpsManager.MODE_ALLOWED;
    }
    public static JSONObject snapshot(Context c)throws JSONException{
        return new JSONObject().put("location",location(c)).put("precise",precise(c)).put("backgroundLocation",background(c))
            .put("locationEnabled",((LocationManager)c.getSystemService(Context.LOCATION_SERVICE)).isLocationEnabled()).put("usage",usage(c));
    }
    private PhonePermissions(){}
}
