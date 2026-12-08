package dev.litterlove.lsposed;
import java.lang.ref.WeakReference;
import java.util.*;
/** Identity-based provenance; Kotlin data objects change hashCode as parsing fills their fields. */
public final class FinishFlags {
    private static final class Mark {final WeakReference<Object> object;final boolean valid;Mark(Object o,boolean v){object=new WeakReference<>(o);valid=v;}}
    private final LinkedHashMap<Integer,Mark> marks=new LinkedHashMap<>();
    public synchronized void remember(Object object,boolean valid){
        marks.put(System.identityHashCode(object),new Mark(object,valid));
        while(marks.size()>256)marks.remove(marks.keySet().iterator().next());
    }
    public synchronized boolean takeValid(Object object){
        Mark mark=marks.remove(System.identityHashCode(object));return mark!=null&&mark.object.get()==object&&mark.valid;
    }
}
