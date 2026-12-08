package dev.litterlove.lsposed;
/** Pure rules shared by sampling and tests. Unknown is never replaced with zero/false. */
public final class SamplePolicy {
    public static final long WINDOW = 20000;
    private SamplePolicy() {}
    public static long bucket(long at) { return at / 60000L * 60000L; }
    public static Double fresh(String metric, Double value, long observedAt, long start, long now) {
        if (value == null || observedAt < start - 1000 || observedAt > start + WINDOW + 1000 || observedAt > now + 1000) return null;
        if (!Double.isFinite(value)) return null;
        if (metric.equals("bpm") && (value <= 10 || value > 250)) return null;
        if (metric.equals("steps") && (value < 0 || value != Math.rint(value))) return null;
        if (metric.equals("battery") && (value < 0 || value > 100)) return null;
        if ((metric.equals("charging") || metric.equals("sleeping")) && value != 0 && value != 1) return null;
        return value;
    }
    public static String status(boolean hooked, Boolean connected, Double bpm, Double steps, Double battery) {
        if (!hooked) return "hook_unavailable";
        if (Boolean.FALSE.equals(connected)) return "disconnected";
        if (bpm == null || steps == null || battery == null) return "partial";
        return "ok";
    }
}
