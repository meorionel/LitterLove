package dev.litterlove.lsposed;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.text.InputType;
import android.view.*;
import android.content.res.Configuration;
import org.json.JSONObject;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;

/** Native storage/lifecycle with an offline-only, bundled Material 3 interface. */
public final class MainActivity extends Activity {
    private WebView web;
    private FrameLayout root;
    private boolean startAfterPermission;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    @Override public void onCreate(Bundle state){
        super.onCreate(state);getWindow().setStatusBarColor(Color.rgb(245,248,244));getWindow().setNavigationBarColor(Color.rgb(245,248,244));
        web=new WebView(this);web.setBackgroundColor(Color.rgb(245,248,244));
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setDomStorageEnabled(false);settings.setSupportZoom(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                Uri u=request.getUrl();
                if(!"https".equals(u.getScheme())||!"litterlove.local".equals(u.getHost()))return blocked();
                String path=u.getPath();if(path==null||path.contains(".."))return blocked();
                if(path.equals("/"))path="/index.html";
                try{return new WebResourceResponse(path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":"text/html","UTF-8",getAssets().open("ui"+path));}
                catch(IOException e){return blocked();}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
        });
        web.addJavascriptInterface(new UiBridge(),"LitterLoveNative");
        root=new FrameLayout(this);root.setBackgroundColor(Color.rgb(245,248,244));root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        root.setOnApplyWindowInsetsListener((view,insets)->{view.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());return insets.consumeSystemWindowInsets();});
        setContentView(root);applyTheme();root.requestApplyInsets();web.loadUrl("https://litterlove.local/index.html");
    }
    private WebResourceResponse blocked(){return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    public final class UiBridge{
        @JavascriptInterface public String reportApiKey(){return Store.get(MainActivity.this).reportApiKey();}
        @JavascriptInterface public void copyReportValue(String kind){runOnUiThread(()->{
            String value="collector_id".equals(kind)?Store.get(MainActivity.this).collectorId():"api_key".equals(kind)?Store.get(MainActivity.this).reportApiKey():"";
            if(value.isEmpty()){toast("没有可复制的内容");return;}
            ((android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText(kind,value));
            toast("已复制"+("collector_id".equals(kind)?"采集端 ID":"API Key"));
        });}
        @JavascriptInterface public String snapshot(int hours){
            try{return Store.get(MainActivity.this).snapshot(hours).put("dark",isDark()).put("batteryUnrestricted",((PowerManager)getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName())).toString();}catch(Throwable e){return "{\"error\":"+JSONObject.quote(e.toString())+"}";}
        }
        @JavascriptInterface public void action(String action){runOnUiThread(()->{
            switch(action){
                case "start":startCollection();break;
                case "stop":Store.get(MainActivity.this).enabled(false);stopService(new Intent(MainActivity.this,CollectorService.class));refresh();break;
                case "once":if(Store.get(MainActivity.this).enabled())startForegroundService(new Intent(MainActivity.this,CollectorService.class).setAction(CollectorService.ONCE));else startCollection();break;
                case "openHost":openPackage(Contract.TARGET);break;
                case "manager":openManager();break;
                case "locationPermission":requestPhoneLocation();break;
                case "reportSettings":showReportSettings();break;
                case "locationSettings":startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));break;
                case "usagePermission":
                    try{startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS,Uri.parse("package:"+getPackageName())));}
                    catch(ActivityNotFoundException e){startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));}break;
                case "batterySettings":
                    if(!((PowerManager)getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()))startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,Uri.parse("package:"+getPackageName())));
                    else startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));break;
                case "hostSettings":startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+Contract.TARGET)).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP));break;
                case "export":Intent out=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("text/csv").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"LitterLove-"+new SimpleDateFormat("yyyyMMdd-HHmm",Locale.ROOT).format(new Date())+".csv");startActivityForResult(out,42);break;
                case "clear":new AlertDialog.Builder(MainActivity.this).setTitle("清空本机记录？").setMessage("此操作会删除本机的全部采样和睡眠片段。请先导出需要保留的记录。").setNegativeButton("取消",null).setPositiveButton("清空",(d,w)->io.execute(()->{try{Store.get(MainActivity.this).clear();toast("记录已清空");refresh();}catch(Exception e){toast(e.getMessage());}})).show();break;
                default:toast("不支持的操作");
            }
        });}
    }
    private void showReportSettings(){
        Store store=Store.get(this);
        LinearLayout fields=new LinearLayout(this);fields.setOrientation(LinearLayout.VERTICAL);
        int padding=(int)(24*getResources().getDisplayMetrics().density);fields.setPadding(padding,0,padding,0);
        EditText address=new EditText(this);address.setSingleLine(true);address.setHint("ws://服务器:3000/ws");address.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_URI);address.setText(store.reportUrl());fields.addView(address);
        EditText key=new EditText(this);key.setSingleLine(true);key.setHint("API Key");key.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);key.setText(store.reportApiKey());fields.addView(key);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("WebSocket 上报").setMessage("采集期间自动上报全部本机记录，包含健康、定位与前台应用。地址留空可关闭上报。更换服务器会重新补传。")
            .setView(fields).setNegativeButton("取消",null).setPositiveButton("保存",null).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            try{store.reportSettings(address.getText().toString(),key.getText().toString());dialog.dismiss();refresh();toast("上报配置已保存");}
            catch(IllegalArgumentException e){address.setError(e.getMessage());}
        }));dialog.show();
    }
    private void startCollection(){
        List<String> permissions=new ArrayList<>();
        if(Build.VERSION.SDK_INT>=31&&checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)permissions.add(Manifest.permission.BLUETOOTH_CONNECT);
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)permissions.add(Manifest.permission.POST_NOTIFICATIONS);
        if(!permissions.isEmpty()){startAfterPermission=true;requestPermissions(permissions.toArray(new String[0]),11);return;}
        Store.get(this).enabled(true);Store.get(this).meta("service_error","");
        try{startForegroundService(new Intent(this,CollectorService.class));}catch(RuntimeException e){Store.get(this).enabled(false);toast("采集服务启动失败："+e.getMessage());}
        refresh();
    }
    private void requestPhoneLocation(){
        if(!PhonePermissions.location(this)){requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},12);return;}
        if(!PhonePermissions.background(this)){
            new AlertDialog.Builder(this).setTitle("允许后台定位")
                .setMessage("每分钟记录手机坐标需要后台定位。请在接下来的应用设置中，进入「权限 → 位置信息」，选择「始终允许」。也可以稍后设置，手环数据会继续采集。")
                .setNegativeButton("稍后",null).setPositiveButton("打开设置",(d,w)->startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())))).show();
        }else startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
        super.onRequestPermissionsResult(code,permissions,grants);
        if(code==12){if(PhonePermissions.location(this))requestPhoneLocation();else toast("定位未授权，手环数据仍会继续采集");refresh();return;}
        if(code==11&&startAfterPermission){startAfterPermission=false;
            if(Build.VERSION.SDK_INT>=31&&checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED){toast("需要允许附近设备权限才能运行手环采集服务");return;}
            Store.get(this).enabled(true);try{startForegroundService(new Intent(this,CollectorService.class));}catch(RuntimeException e){Store.get(this).enabled(false);toast(e.getMessage());}refresh();
        }
    }
    private void openPackage(String pkg){Intent launch=getPackageManager().getLaunchIntentForPackage(pkg);if(launch==null)toast("未找到应用："+pkg);else startActivity(launch);}
    private void openManager(){for(String pkg:new String[]{"top.nkbe.npatch","org.lsposed.npatch","org.lsposed.lspatch","org.lsposed.manager"})if(getPackageManager().getLaunchIntentForPackage(pkg)!=null){openPackage(pkg);return;}toast("请在 NPatch / LSPosed 中启用模块，并勾选小米运动健康");}
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==42&&result==RESULT_OK&&data!=null&&data.getData()!=null){Uri uri=data.getData();io.execute(()->{
            try{OutputStream out=getContentResolver().openOutputStream(uri,"wt");if(out==null)throw new IOException("无法打开文件");Store.get(this).exportCsv(out);toast("CSV 已保存");}catch(Exception e){toast("导出失败："+e.getMessage());}
        });}
    }
    private void toast(String text){runOnUiThread(()->Toast.makeText(this,text,Toast.LENGTH_LONG).show());}
    private boolean isDark(){return (getResources().getConfiguration().uiMode&Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;}
    private void applyTheme(){
        int color=isDark()?Color.rgb(18,26,22):Color.rgb(245,248,244);
        getWindow().setStatusBarColor(color);getWindow().setNavigationBarColor(color);if(root!=null)root.setBackgroundColor(color);if(web!=null)web.setBackgroundColor(color);
        if(Build.VERSION.SDK_INT>=30&&getWindow().getInsetsController()!=null){int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;getWindow().getInsetsController().setSystemBarsAppearance(isDark()?0:mask,mask);}
    }
    @Override public void onConfigurationChanged(Configuration config){super.onConfigurationChanged(config);applyTheme();refresh();}
    private void refresh(){runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.refreshData&&window.refreshData()",null);});}
    @Override protected void onResume(){super.onResume();if(Store.get(this).enabled())try{startForegroundService(new Intent(this,CollectorService.class));}catch(RuntimeException e){Store.get(this).meta("service_error",e.toString());}refresh();}
    @Override public void onBackPressed(){if(web!=null)web.evaluateJavascript("window.goHome&&window.goHome()",value->{if("false".equals(value))finish();});else super.onBackPressed();}
    @Override protected void onDestroy(){if(web!=null){web.removeJavascriptInterface("LitterLoveNative");web.destroy();web=null;}io.shutdown();super.onDestroy();}
}
