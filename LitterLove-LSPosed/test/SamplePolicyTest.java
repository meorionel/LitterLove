package dev.litterlove.lsposed;
public final class SamplePolicyTest {
    private static void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
    public static void main(String[] args){
        long start=1000000,now=start+20000;
        check(SamplePolicy.bucket(1796644145285L)==1796644140000L,"wall clock minute alignment");
        check(SamplePolicy.fresh("bpm",73.,start+1000,start,now)==73.,"fresh actual heart rate");
        check(SamplePolicy.fresh("bpm",73.,start-60000,start,now)==null,"old heart rate must not become a new sample");
        check(SamplePolicy.fresh("bpm",73.,start+120000,start,start+120000)==null,"late transport must not put a later reading into an earlier minute");
        check(SamplePolicy.fresh("steps",null,start,start,now)==null,"unknown steps must remain null");
        check(SamplePolicy.fresh("charging",0.,start,start,now)==0.,"explicit false is a valid observation");
        check(SamplePolicy.fresh("battery",0.,start,start,now)==0.,"zero battery is not missing");
        check(SamplePolicy.fresh("battery",101.,start,start,now)==null,"invalid battery rejected");
        check(SamplePolicy.fresh("bpm",Double.NaN,start,start,now)==null,"NaN rejected");
        check(SamplePolicy.fresh("sleeping",null,start,start,now)==null,"no sleep report infers live sleeping");
        check(SamplePolicy.fresh("sleeping",2.,start,start,now)==null,"invalid state rejected");
        check(SamplePolicy.status(false,true,73.,100.,80.).equals("hook_unavailable"),"require current request acknowledgement");
        check(SamplePolicy.status(true,false,null,null,null).equals("disconnected"),"disconnected status");
        check(SamplePolicy.status(true,true,null,100.,80.).equals("partial"),"missing heart rate remains visible");
        class MutableKey{int value=1;@Override public int hashCode(){return value;}}
        MutableKey key=new MutableKey();FinishFlags flags=new FinishFlags();flags.remember(key,true);key.value=2;
        check(flags.takeValid(key),"completion provenance must survive mutable Kotlin data hashCode");
        check(!flags.takeValid(key),"provenance must be consumed once");flags.remember(key,false);check(!flags.takeValid(key),"invalid wire flag rejected");
        System.out.println("PASS: minute alignment, freshness, nulls, explicit false, invalid values and connection states");
    }
}
