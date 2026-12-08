package dev.litterlove.lsposed;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.*;
import org.json.*;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.drafts.Draft_6455;
import org.java_websocket.handshake.ServerHandshake;

/** One in-flight batch; receipt bookkeeping only after a successful server commit. */
public final class ReportClient implements AutoCloseable {
    public interface Storage {
        String reportUrl();
        String reportApiKey();
        String collectorId();
        void meta(String name,Object value);
        JSONObject pendingReport(String destination)throws JSONException;
        void acknowledgeReport(String destination,JSONObject batch)throws JSONException;
    }
    private final Storage store;
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private volatile boolean stopped;
    private WebSocketClient socket;
    private String address="",key="",destination="";
    private JSONObject pending;
    private long sentAt,nextConnect;
    private int backoff=1;

    public ReportClient(Storage store){this.store=store;worker.scheduleWithFixedDelay(this::tick,0,2,TimeUnit.SECONDS);}
    private void enqueue(Runnable action){if(!stopped)try{worker.execute(()->{if(!stopped)action.run();});}catch(RejectedExecutionException ignored){}}
    private void tick(){
        if(stopped)return;
        try{
            String url,apiKey;
            synchronized(store){url=store.reportUrl();apiKey=store.reportApiKey();}
            if(!url.equals(address)||!apiKey.equals(key)){
                disconnect();address=url;key=apiKey;nextConnect=0;backoff=1;
                byte[] hash=MessageDigest.getInstance("SHA-256").digest((url+"\n"+apiKey).getBytes(StandardCharsets.UTF_8));
                StringBuilder id=new StringBuilder();for(byte b:hash)id.append(String.format(java.util.Locale.ROOT,"%02x",b&255));destination=id.toString();
            }
            if(address.isEmpty()||key.isEmpty()){store.meta("report_status",address.isEmpty()?"已关闭上报":"请配置 API Key");return;}
            long now=System.currentTimeMillis();
            if(socket==null){if(now>=nextConnect)connect();return;}
            if(!socket.isOpen())return;
            if(pending!=null){if(now-sentAt>20000)retry("回执超时");return;}
            JSONObject batch=store.pendingReport(destination);
            if(batch.getJSONArray("samples").length()+batch.getJSONArray("sleep_reports").length()==0)return;
            pending=batch;sentAt=now;socket.send(batch.toString());store.meta("report_status","正在上报");
        }catch(Exception e){retry("上报失败（"+e.getClass().getSimpleName()+"）");}
    }
    private void connect()throws Exception{
        store.meta("report_status","正在连接");
        Map<String,String> headers=new HashMap<>();headers.put("X-API-Key",key);headers.put("X-Collector-ID",store.collectorId());
        WebSocketClient client=new WebSocketClient(new URI(address),new Draft_6455(),headers,10000){
            @Override public void onOpen(ServerHandshake handshake){enqueue(()->{if(socket==this){store.meta("report_status","已连接");tick();}});}
            @Override public void onMessage(String message){enqueue(()->{if(socket==this)acknowledge(message);});}
            @Override public void onClose(int code,String reason,boolean remote){enqueue(()->{if(socket==this)retry("连接已断开（"+code+"）");});}
            @Override public void onError(Exception error){enqueue(()->{if(socket==this)retry("连接失败（"+error.getClass().getSimpleName()+"）");});}
        };
        socket=client;client.setConnectionLostTimeout(30);client.connect();
        // Bound DNS/TCP/TLS handshakes as well as established-connection acknowledgements.
        worker.schedule(()->{if(!stopped&&socket==client&&!client.isOpen())retry("连接超时");},20,TimeUnit.SECONDS);
    }
    private void acknowledge(String message){
        if(pending==null)return;
        try{
            JSONObject ack=new JSONObject(message);
            if(!ack.getBoolean("ok")){retry("服务端拒绝："+ack.getJSONObject("error").optString("code","UNKNOWN"));return;}
            store.acknowledgeReport(destination,pending);pending=null;backoff=1;
            store.meta("report_error","");store.meta("report_status","已连接 · 上报成功");tick();
        }catch(Exception e){retry("无效回执（"+e.getClass().getSimpleName()+"）");}
    }
    private void retry(String error){
        disconnect();nextConnect=System.currentTimeMillis()+backoff*1000L;backoff=Math.min(60,backoff*2);
        store.meta("report_status","等待重连");store.meta("report_error",error);
    }
    private void disconnect(){WebSocketClient old=socket;socket=null;pending=null;if(old!=null)old.close();}
    @Override public synchronized void close(){
        if(stopped)return;
        stopped=true;worker.execute(()->{try{disconnect();store.meta("report_status","采集暂停 · 上报已停止");}finally{worker.shutdownNow();}});
    }
}
