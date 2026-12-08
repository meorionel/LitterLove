package dev.litterlove.lsposed;

import java.util.*;

/** Platform-independent rules for phone readings and activity lifecycle events. */
public final class PhonePolicy {
    public static final long LOCATION_MAX_AGE = 120000;
    public static boolean usableLocation(double latitude,double longitude,double accuracy,long at,long age,long now) {
        return Double.isFinite(latitude)&&Double.isFinite(longitude)&&Double.isFinite(accuracy)
            &&latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180&&accuracy>=0
            &&at>0&&at<=now+1000&&now-at<=LOCATION_MAX_AGE&&age>=0&&age<=LOCATION_MAX_AGE;
    }
    /** UsageEvents reports resumed activities, not exact window focus in split screen. */
    public static final class Foreground {
        private final LinkedHashMap<String,Entry> active=new LinkedHashMap<>();
        private final Set<String> sameTime=new HashSet<>();
        private long lastTime;
        public static final class Entry {
            public final String packageName;public final long at;
            Entry(String p,long t){packageName=p;at=t;}
        }
        public void accept(int type,String pkg,String activity,long at) {
            if(at<lastTime)return;
            if(at>lastTime){sameTime.clear();lastTime=at;}
            String key=(pkg==null?"":pkg)+"/"+(activity==null?"":activity);
            if(!sameTime.add(type+":"+key))return;
            if(type==16||type==17||type==26){active.clear();return;}
            if(pkg==null||pkg.isEmpty())return;
            if(type==1){active.remove(key);active.put(key,new Entry(pkg,at));while(active.size()>64)active.remove(active.keySet().iterator().next());}
            else if(type==2||type==23)active.remove(key);
        }
        public Entry current(){Entry last=null;for(Entry e:active.values())last=e;return last;}
        public void clear(){active.clear();sameTime.clear();lastTime=0;}
    }
    private PhonePolicy(){}
}
