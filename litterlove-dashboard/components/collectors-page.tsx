"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Radio, RefreshCw, Smartphone } from "lucide-react";
import { useConnection } from "@/components/connection-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getData } from "@/lib/api";
import type { Collector } from "@/lib/types";

function timestamp(value: number | null) {
  return value === null ? "暂无分钟记录" : new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(value);
}

export function CollectorsPage() {
  const { connection } = useConnection();
  const [items, setItems] = useState<Collector[] | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!connection) return;
    setLoading(true);
    try {
      const data = await getData<{ items: Collector[] }>(connection, "/api/collectors", {}, signal);
      if (signal?.aborted) return;
      setItems(data.items);
      setUpdatedAt(Date.now());
      setError("");
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "设备状态读取失败。" );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [connection]);

  useEffect(() => {
    const controller = new AbortController();
    const initial = window.setTimeout(() => void refresh(controller.signal), 0);
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh(controller.signal);
    }, 10000);
    return () => { controller.abort(); window.clearTimeout(initial); window.clearInterval(timer); };
  }, [refresh]);

  if (!connection) return null;
  const online = items?.filter(item => item.connected).length ?? 0;
  return <div className="space-y-6">
    <div className="page-heading">
      <div>
        <span className="eyebrow">COLLECTOR CONNECTIONS</span>
        <h1>采集设备</h1>
        <p>查看已上报的采集端与当前上传连接。</p>
      </div>
      <Button variant="outline" className="h-9 bg-card" onClick={() => void refresh()} disabled={loading} aria-label="刷新设备状态">
        <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />刷新
      </Button>
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <Card><CardContent className="flex items-center gap-4">
        <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-primary"><Radio className="size-5" /></span>
        <div><p className="text-xs text-muted-foreground">当前已连接</p><p className="mt-1 text-2xl font-semibold tabular-nums">{items === null ? "—" : online}<span className="ml-1 text-xs font-normal text-muted-foreground">台</span></p></div>
      </CardContent></Card>
      <Card><CardContent className="flex items-center gap-4">
        <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><Smartphone className="size-5" /></span>
        <div><p className="text-xs text-muted-foreground">已记录采集端</p><p className="mt-1 text-2xl font-semibold tabular-nums">{items?.length ?? "—"}<span className="ml-1 text-xs font-normal text-muted-foreground">台</span></p></div>
      </CardContent></Card>
    </div>
    <p className="text-xs leading-6 text-muted-foreground">“已连接”表示该采集端的上传 WebSocket 当前在线。新版手机端连接时即报告 ID；旧客户端首次成功上报后才会显示在线。手环状态与上传连接分别判断。每 10 秒自动刷新。</p>
    {error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">{error}</div>}
    {items === null && loading ? <div className="grid gap-4"><Skeleton className="h-36 rounded-xl" /><Skeleton className="h-36 rounded-xl" /></div>
      : items?.length ? <div className="grid gap-4 xl:grid-cols-2">{items.map(item => <Card key={item.collector_id}>
        <CardHeader className="border-b">
          <div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary"><Smartphone className="size-4" /></span><h2 className="min-w-0 truncate text-sm font-semibold">{item.device_key || "未识别手环"}</h2></div><Badge variant={item.connected ? "default" : "secondary"}>{item.connected ? "已连接" : "未连接"}</Badge></div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div><p className="text-muted-foreground">采集端 ID</p><div className="mt-1 flex items-center gap-2"><code className="min-w-0 flex-1 break-all font-mono text-[11px]">{item.collector_id}</code><Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`复制采集端 ID ${item.collector_id}`} onClick={async () => { try { await navigator.clipboard.writeText(item.collector_id); setCopied(item.collector_id); } catch { setError("复制失败，请手动选择采集端 ID。"); } }}>{copied === item.collector_id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}</Button></div></div>
          <div className="flex items-center justify-between gap-3 border-t pt-3"><span className="text-muted-foreground">最近采样</span><span className="text-right tabular-nums">{timestamp(item.last_sample_at)}</span></div>
        </CardContent>
      </Card>)}</div> : items !== null ? <Card><CardContent className="py-10 text-center"><Smartphone className="mx-auto size-8 text-muted-foreground" /><p className="mt-3 text-sm font-medium">还没有采集端上报</p><p className="mt-2 text-xs text-muted-foreground">在手机中配置服务器地址和 API Key，开启采集后这里会显示设备。</p></CardContent></Card> : null}
    {updatedAt && <p className="text-right text-xs text-muted-foreground">最近更新 {timestamp(updatedAt)}</p>}
  </div>;
}
