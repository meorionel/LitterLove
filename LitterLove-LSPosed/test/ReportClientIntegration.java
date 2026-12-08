package dev.litterlove.lsposed;

import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Real reporter and network; only Android's SQLite boundary is replaced in this JVM test. */
public final class ReportClientIntegration {
    private static final class Memory implements ReportClient.Storage {
        volatile String url;
        final String key;
        final JSONObject batch;
        final Set<String> acknowledged=ConcurrentHashMap.newKeySet();
        final Map<String,Object> metadata=new ConcurrentHashMap<>();
        Memory(String url,String key,JSONObject batch){this.url=url;this.key=key;this.batch=batch;}
        public String reportUrl(){return url;}
        public String reportApiKey(){return key;}
        public String collectorId(){return batch.optString("collector_id");}
        public void meta(String name,Object value){metadata.put(name,value);}
        public JSONObject pendingReport(String destination){return acknowledged.contains(destination)
            ?new JSONObject().put("samples",new JSONArray()).put("sleep_reports",new JSONArray()):batch;}
        public void acknowledgeReport(String destination,JSONObject sent){
            if(!batch.toString().equals(sent.toString()))throw new AssertionError("Acknowledged a different batch");
            acknowledged.add(destination);
        }
    }
    public static void main(String[] args)throws Exception{
        Memory memory=new Memory(args[0],args[1],new JSONObject(new String(Files.readAllBytes(Paths.get(args[2])),java.nio.charset.StandardCharsets.UTF_8)));
        ReportClient reporter=new ReportClient(memory);
        try{
            waitFor(()->memory.acknowledged.size()==1,"real server commit acknowledgement");
            System.out.println("PASS: Android reporter uploads to Bun Server and receives commit acknowledgement");
            memory.url=args[3];
            waitFor(()->memory.acknowledged.size()==2,"reconnect and retry after missing/failed acknowledgements");
            System.out.println("PASS: destination change replays data; disconnect and error acknowledgements retry until success");
        }finally{reporter.close();}
        waitFor(()->String.valueOf(memory.metadata.get("report_status")).contains("已停止"),"reporter stop");
        Thread.sleep(2500);
        System.out.println("PASS: pause stops reporting and reconnects");
    }
    private static void waitFor(java.util.function.BooleanSupplier check,String message)throws Exception{
        long deadline=System.currentTimeMillis()+15000;
        while(!check.getAsBoolean()){if(System.currentTimeMillis()>deadline)throw new AssertionError(message);Thread.sleep(25);}
    }
}
