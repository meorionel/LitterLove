package dev.litterlove.lsposed;

import java.util.*;
import java.nio.charset.StandardCharsets;

/** Decodes only current-state and realtime packets; never recorded health data. */
public final class XiaomiDecoder {
    private XiaomiDecoder() {}

    public static Map<String, Object> decode(byte[] data) {
        Map<Integer, Object> command = fields(data);
        long type = number(command, 1, -1), subtype = number(command, 2, -1);
        Map<String, Object> out = new LinkedHashMap<>();
        if (type == 2 && (subtype == 78 || subtype == 79 || subtype == 1 || subtype == 2)) {
            Map<Integer, Object> system = nested(command, 4);
            if (subtype == 2) {
                Map<Integer, Object> info = nested(system, 3);
                text(out, "firmware", info, 2); text(out, "model", info, 4);
            } else if (subtype == 78) {
                Map<Integer, Object> state = nested(system, 48);
                bool(out, "charging", state, 1);
                copy(out, "batteryPercent", state, 2);
                bool(out, "worn", state, 3);
                bool(out, "sleeping", state, 4);
            } else if (subtype == 79) {
                Map<Integer, Object> state = nested(system, 49);
                enumBool(out, "charging", state, 1);
                enumBool(out, "worn", state, 2);
                enumBool(out, "sleeping", state, 3);
            } else {
                Map<Integer, Object> battery = nested(nested(system, 2), 1);
                copy(out, "batteryPercent", battery, 1);
                copy(out, "batteryStateRaw", battery, 2);
                // Verified against plugged/unplugged notifications on the tested Band 9 Pro.
                enumBool(out, "charging", battery, 2);
            }
        } else if (type == 8 && subtype == 47) {
            Map<Integer, Object> stats = nested(nested(command, 10), 39);
            copy(out, "steps", stats, 1);
            copy(out, "heartRateRaw", stats, 4);
            long hr = number(stats, 4, -1);
            if (hr > 10 && hr <= 250) out.put("bpm", hr);
        }
        if (!out.isEmpty()) {
            out.put("type", type); out.put("command", subtype);
        }
        return out;
    }

    public static Map<String, Object> header(byte[] data) {
        Map<Integer, Object> packet = fields(data);
        Map<String, Object> out = new LinkedHashMap<>();
        copy(out, "type", packet, 1); copy(out, "command", packet, 2);
        copy(out, "status", packet, 100);
        if (packet.containsKey(4)) out.put("systemFields", new TreeSet<>(nested(packet, 4).keySet()).toString());
        return out;
    }

    private static void text(Map<String, Object> out, String key, Map<Integer, Object> src, int field) {
        Object value = src.get(field);
        if (value instanceof byte[]) out.put(key, new String((byte[]) value, StandardCharsets.UTF_8));
    }

    public static byte[] request(int type, int command) {
        if (type < 1 || type > 127 || command < 0 || command > 127)
            throw new IllegalArgumentException("Unsupported command");
        return new byte[] {8, (byte) type, 16, (byte) command};
    }

    private static void copy(Map<String, Object> out, String key, Map<Integer, Object> src, int field) {
        Object value = src.get(field);
        if (value instanceof Long) out.put(key, value);
    }
    private static void bool(Map<String, Object> out, String key, Map<Integer, Object> src, int field) {
        long value = number(src, field, -1);
        if (value == 0 || value == 1) out.put(key, value == 1);
    }
    private static void enumBool(Map<String, Object> out, String key, Map<Integer, Object> src, int field) {
        long value = number(src, field, -1);
        if (value == 1 || value == 2) out.put(key, value == 1);
    }
    private static long number(Map<Integer, Object> src, int field, long fallback) {
        Object value = src.get(field); return value instanceof Long ? (Long) value : fallback;
    }
    private static Map<Integer, Object> nested(Map<Integer, Object> src, int field) {
        Object value = src.get(field);
        return value instanceof byte[] ? fields((byte[]) value) : Collections.emptyMap();
    }
    private static Map<Integer, Object> fields(byte[] bytes) {
        if (bytes == null || bytes.length > 65536) throw new IllegalArgumentException("Invalid packet size");
        Cursor c = new Cursor(bytes); Map<Integer, Object> out = new HashMap<>();
        while (c.at < bytes.length) {
            long tag = c.varint(); int field = (int) (tag >>> 3), wire = (int) (tag & 7);
            if (field <= 0) throw new IllegalArgumentException("Invalid field");
            if (wire == 0) out.put(field, c.varint());
            else if (wire == 2) {
                long n = c.varint();
                if (n < 0 || n > bytes.length - c.at) throw new IllegalArgumentException("Truncated payload");
                out.put(field, Arrays.copyOfRange(bytes, c.at, c.at + (int) n)); c.at += (int) n;
            } else if (wire == 1 || wire == 5) {
                int n = wire == 1 ? 8 : 4;
                if (n > bytes.length - c.at) throw new IllegalArgumentException("Truncated fixed field");
                c.at += n;
            } else throw new IllegalArgumentException("Unsupported wire type");
        }
        return out;
    }
    private static final class Cursor {
        final byte[] data; int at;
        Cursor(byte[] data) { this.data = data; }
        long varint() {
            long value = 0;
            for (int shift = 0; shift < 64; shift += 7) {
                if (at == data.length) throw new IllegalArgumentException("Truncated varint");
                int b = data[at++] & 255; value |= (long) (b & 127) << shift;
                if ((b & 128) == 0) return value;
            }
            throw new IllegalArgumentException("Oversized varint");
        }
    }
}
