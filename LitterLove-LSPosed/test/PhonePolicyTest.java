package dev.litterlove.lsposed;
public final class PhonePolicyTest {
    private static void check(boolean ok,String why){if(!ok)throw new AssertionError(why);}
    public static void main(String[] args){
        long now=1000000;
        check(PhonePolicy.usableLocation(0,0,10,now,0,now),"zero coordinates valid");
        check(!PhonePolicy.usableLocation(91,120,10,now,0,now),"invalid latitude");
        check(!PhonePolicy.usableLocation(30,181,10,now,0,now),"invalid longitude");
        check(!PhonePolicy.usableLocation(30,120,Double.NaN,now,0,now),"invalid accuracy");
        check(!PhonePolicy.usableLocation(30,120,10,now-120001,120001,now),"stale cache rejected");
        check(!PhonePolicy.usableLocation(30,120,10,now,120001,now),"monotonic age prevents reused stale fix");
        check(!PhonePolicy.usableLocation(30,120,10,now+10000,0,now),"future fix rejected");
        PhonePolicy.Foreground f=new PhonePolicy.Foreground();
        f.accept(1,"app.a","Main#1",1);check(f.current().packageName.equals("app.a"),"resumed app");
        f.accept(1,"app.b","Main#2",2);f.accept(2,"app.a","Main#1",2);check(f.current().packageName.equals("app.b"),"late old-app pause must not clear new app");
        f.accept(1,"app.b","Details#3",3);f.accept(2,"app.b","Main#2",4);check(f.current().packageName.equals("app.b"),"same app activity transitions");
        f.accept(1,"app.a","Main#1",1);check(f.current().at==3,"overlap queries cannot rewind current state");
        f.accept(17,null,null,5);check(f.current()==null,"lock clears stale foreground");
        f.accept(1,"app.a","Main#1",6);f.accept(16,null,null,7);check(f.current()==null,"screen off clears foreground");
        f.accept(1,"app.a","Main#1",8);f.accept(23,"app.a","Main#1",9);check(f.current()==null,"stopped activity not current");
        f.accept(1,"app.a","Main#1",10);f.accept(1,"app.a","Main#1",10);f.accept(2,"app.a","Main#1",11);check(f.current()==null,"overlapping event replay does not resurrect paused app");
        System.out.println("PASS: coordinates, freshness, monotonic age, app switching, activity transitions, overlapping events, lock and screen off");
    }
}
