package dev.litterlove.lsposed;
import android.net.Uri;
public final class Contract {
    public static final String PACKAGE = "dev.litterlove.lsposed", TARGET = "com.mi.health", VERSION = "1.2.0";
    public static final String ACTION = PACKAGE + ".COLLECT", PERMISSION = PACKAGE + ".CONTROL";
    public static final Uri BRIDGE = Uri.parse("content://" + PACKAGE + ".bridge");
    public static final long INTERVAL = 60000, WINDOW = SamplePolicy.WINDOW;
    public static final String[] METRICS = {"bpm", "steps", "battery", "charging", "sleeping"};
    private Contract() {}
}
