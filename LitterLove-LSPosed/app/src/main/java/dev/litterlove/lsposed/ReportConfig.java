package dev.litterlove.lsposed;

import java.net.URI;

/** Shared address rules for the native settings dialog and collector process. */
public final class ReportConfig {
    public static String normalize(String value) {
        String text=value.trim();
        if(text.isEmpty())return "";
        if(!text.contains("://"))text="ws://"+text;
        try {
            URI uri=new URI(text);
            if(!("ws".equals(uri.getScheme())||"wss".equals(uri.getScheme()))||uri.getHost()==null
                ||uri.getUserInfo()!=null||uri.getRawQuery()!=null||uri.getFragment()!=null
                ||uri.getPort()==0||uri.getPort()>65535)throw new IllegalArgumentException();
            if(uri.getRawPath()==null||uri.getRawPath().isEmpty()||"/".equals(uri.getRawPath()))text=text.replaceAll("/+$", "")+"/ws";
            return text;
        } catch(Exception e) { throw new IllegalArgumentException("请输入有效的 ws:// 或 wss:// 地址，不要包含账号、查询参数或片段"); }
    }
}
