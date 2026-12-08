import java.lang.reflect.*;
import java.util.*;

public class XiaomiDecoderTest {
    static Method decode;
    static Map<?, ?> packet(String hex) throws Exception {
        byte[] bytes = HexFormat.of().parseHex(hex.replace(" ", ""));
        return (Map<?, ?>) decode.invoke(null, (Object) bytes);
    }
    static void value(Map<?, ?> m, String k, Object v) {
        if (!Objects.equals(m.get(k), v)) throw new AssertionError(k + ": expected " + v + ", got " + m);
    }
    static void missing(Map<?, ?> m, String k) {
        if (m.containsKey(k)) throw new AssertionError("Absent " + k + " must remain unknown: " + m);
    }
    public static void main(String[] args) throws Exception {
        try { decode = Class.forName("dev.litterlove.lsposed.XiaomiDecoder").getMethod("decode", byte[].class); }
        catch (ClassNotFoundException e) { throw new AssertionError("No decoder: real-time packets cannot yet be read", e); }
        // Hand-encoded proto2 Command(2,78) -> System.field48 -> BasicDeviceState.
        Map<?, ?> state = packet("08 02 10 4e 22 0b 82 03 08 08 00 10 53 18 01 20 00");
        value(state, "charging", false); value(state, "batteryPercent", 83L);
        value(state, "worn", true); value(state, "sleeping", false);
        // A sparse notification updates charging only, preserving the other unknown fields.
        Map<?, ?> change = packet("08 02 10 4f 22 05 8a 03 02 08 01");
        value(change, "charging", true); missing(change, "sleeping"); missing(change, "batteryPercent");
        value(packet("08 02 10 4f 22 05 8a 03 02 18 02"), "sleeping", false);
        missing(packet("08 02 10 4f 22 05 8a 03 02 18 00"), "sleeping");
        // Command(8,47) -> Health.field39 -> steps=1506 and heartRate=94.
        Map<?, ?> stats = packet("08 08 10 2f 52 08 ba 02 05 08 e2 0b 20 5e");
        value(stats, "steps", 1506L); value(stats, "heartRateRaw", 94L); value(stats, "bpm", 94L);
        missing(packet("08 08 10 2f 52 05 ba 02 02 20 00"), "bpm");
        // Historical report payloads and outbound start commands are not observations.
        if (!packet("08 08 10 02").isEmpty()) throw new AssertionError("History treated as live data");
        if (!packet("08 08 10 2d").isEmpty()) throw new AssertionError("Start request treated as a reading");
        missing(packet("08 02 10 4e 22 05 82 03 02 10 53"), "sleeping");
        // Captured on this Band 9 Pro during the physical charging test: state 1 -> 2.
        value(packet("08021001221212100a0e084b10011a080802108ea6dad806"), "charging", true);
        value(packet("08021001221212100a0e084d10021a08080210c4a6dad806"), "charging", false);
        value(packet("08021001221212100a0e084d10021a08080210c4a6dad806"), "batteryPercent", 77L);
        Map<?, ?> info = packet("08021002221b1a190a065345435245541205312e322e33220862616e643970726f");
        value(info, "firmware", "1.2.3"); value(info, "model", "band9pro"); missing(info, "serialNumber");
        try { packet("08 08 10 2f 52 ff"); throw new AssertionError("Truncated packet accepted"); }
        catch (InvocationTargetException e) {
            if (!(e.getCause() instanceof IllegalArgumentException)) throw e;
        }
        System.out.println("PASS: live state, sparse events, steps/BPM, absent/invalid values, history exclusion, malformed packets");
    }
}
