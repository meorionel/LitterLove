package dev.litterlove.lsposed;

public final class ReportConfigTest {
    public static void main(String[] args) {
        check("ws://192.168.31.105:3000/ws".equals(ReportConfig.normalize("192.168.31.105:3000")));
        check("wss://example.com/ws".equals(ReportConfig.normalize(" wss://example.com/ ")));
        check("wss://example.com/custom".equals(ReportConfig.normalize("wss://example.com/custom")));
        check("".equals(ReportConfig.normalize("")));
        for(String value:new String[]{"https://example.com", "ws://user:secret@example.com/ws", "ws://example.com/ws?apiKey=secret", "ws://example.com/#x", "ws://", "ws://example.com:99999"}) {
            boolean rejected=false;
            try { ReportConfig.normalize(value); } catch(IllegalArgumentException expected) { rejected=true; }
            check(rejected);
        }
        System.out.println("PASS: report address normalization and credential rejection");
    }
    private static void check(boolean value){if(!value)throw new AssertionError();}
}
