"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Battery,
  BatteryCharging,
  Clock3,
  Footprints,
  Heart,
  Moon,
  Radio,
  RefreshCw,
  Smartphone,
  Unplug,
  Wifi,
} from "lucide-react";
import { useConnection } from "./connection-provider";
import { HealthChart, SleepEmpty } from "./health-chart";
import { getAllPages, getCurrentInfo, type CurrentInfo } from "@/lib/api";
import {
  duration,
  number,
  sleepDuration,
  statuses,
  summarize,
  time,
} from "@/lib/health";
import type { Connection, Sample, SleepReport } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

const ranges = {
  "1h": { label: "最近 1 小时", ms: 3600000 },
  "24h": { label: "最近 24 小时", ms: 86400000 },
  "7d": { label: "最近 7 天", ms: 604800000 },
};
type Range = keyof typeof ranges;
type Snapshot = {
  info: CurrentInfo;
  samples: Sample[];
  sleeps: SleepReport[];
  from: number;
  to: number;
  updatedAt: number;
};

function useHealthData(connection: Connection, range: Range, auto: boolean) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      setLoading(true);
      const to = Date.now();
      const from = Math.floor((to - ranges[range].ms) / 60000) * 60000;
      const query = {
        ...(connection.deviceKey ? { device_key: connection.deviceKey } : {}),
      };
      try {
        const [info, samples, reports] = await Promise.all([
          getCurrentInfo(connection, controller.signal),
          getAllPages<Sample>(
            connection,
            "/api/samples",
            { ...query, from, to },
            controller.signal,
          ),
          // Sleep is filtered by first_seen on the server, not bed. Fetch older
          // observations too, then select fragments overlapping this window.
          getAllPages<SleepReport>(
            connection,
            "/api/sleep-reports",
            { ...query, to },
            controller.signal,
          ),
        ]);
        if (!cancelled) {
          setData({
            info,
            samples,
            sleeps: reports.filter(
              (row) => row.end * 1000 >= from && row.bed * 1000 <= to,
            ),
            from,
            to,
            updatedAt: Date.now(),
          });
          setError("");
        }
      } catch (error) {
        if (!cancelled)
          setError(
            error instanceof Error ? error.message : "数据同步失败，请重试。",
          );
      } finally {
        if (!cancelled) setLoading(false);
        inFlight = false;
      }
    }
    void load();
    const timer = auto
      ? window.setInterval(() => {
          if (document.visibilityState === "visible") void load();
        }, 10000)
      : undefined;
    return () => {
      cancelled = true;
      controller.abort();
      if (timer) window.clearInterval(timer);
    };
  }, [connection, range, auto, revision]);
  return {
    data,
    error,
    loading,
    refresh: () => setRevision((value) => value + 1),
  };
}

function Metric({
  icon: Icon,
  label,
  value,
  unit,
  note,
  featured = false,
}: {
  icon: typeof Heart;
  label: string;
  value: string;
  unit?: string;
  note: string;
  featured?: boolean;
}) {
  return (
    <Card className={cn("metric-card", featured && "metric-featured")}>
      <CardContent>
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">{label}</span>
          <span
            className={cn(
              "metric-icon",
              featured && "bg-primary/10 text-primary",
            )}
          >
            <Icon className="size-4" />
          </span>
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <span className="metric-value">{value}</span>
          {unit && (
            <span className="text-xs text-muted-foreground">{unit}</span>
          )}
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
          {note}
        </p>
      </CardContent>
    </Card>
  );
}

function DashboardContent({
  connection,
  range,
  setRange,
}: {
  connection: Connection;
  range: Range;
  setRange: (value: Range) => void;
}) {
  const [auto, setAuto] = useState(true);
  const { data, error, loading, refresh } = useHealthData(
    connection,
    range,
    auto,
  );
  const summary = summarize(data?.samples ?? []);
  const info = data?.info;
  const latest = info?.status;
  const fresh =
    !!latest && !!data && data.updatedAt - latest.captured_at < 5 * 60000;
  const totalSleep = data ? sleepDuration(data.sleeps, data.from, data.to) : 0;
  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <span className="eyebrow">EVERY LITTLE MOMENT</span>
          <h1>健康概览</h1>
          <p>日常的每一份变化，都值得被好好看见。</p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={range}
            onValueChange={(value) => {
              if (value) setRange(value as Range);
            }}
            items={Object.entries(ranges).map(([value, item]) => ({
              value,
              label: item.label,
            }))}
          >
            <SelectTrigger className="h-9 w-36 bg-card" aria-label="查询时段">
              <Clock3 className="size-3.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(ranges).map(([value, item]) => (
                <SelectItem value={value} key={value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            className="h-9 bg-card"
            onClick={refresh}
            disabled={loading}
            aria-label="刷新数据"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            <span className="hidden sm:inline">刷新</span>
          </Button>
        </div>
      </div>
      <div className="sync-bar">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={cn(
              "flex items-center gap-1.5 text-xs font-medium",
              error ? "text-destructive" : "text-emerald-700",
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                error ? "bg-destructive" : "bg-emerald-600",
              )}
            />
            {error ? "同步失败" : data ? "服务连接正常" : "正在连接服务"}
          </span>
          <span className="hidden h-3 w-px bg-border sm:block" />
          <span className="text-[11px] text-muted-foreground">
            {data ? `上次同步 ${time(data.updatedAt)}` : "正在获取健康数据…"}
            {loading && data ? " · 更新中" : ""}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label
            htmlFor="auto-refresh"
            className="text-[11px] text-muted-foreground"
          >
            {auto ? "每 10 秒更新" : "自动更新已暂停"}
          </label>
          <Switch
            id="auto-refresh"
            size="sm"
            checked={auto}
            onCheckedChange={setAuto}
          />
        </div>
      </div>
      {error && (
        <Alert variant="destructive">
          <Unplug />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              {error}
              {data ? " 当前显示上次成功同步的数据。" : ""}
            </span>
            <Button variant="outline" size="sm" onClick={refresh}>
              重试
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!data && loading ? (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-40 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-[400px] rounded-xl" />
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Metric
              icon={Heart}
              label="最新心率"
              value={number(info?.bpm?.value)}
              unit="bpm"
              note={
                info?.bpm?.value == null
                  ? "等待采集端上报心率"
                  : `${summary.averageBpm == null ? "所选时段暂无心率记录" : `时段平均 ${summary.averageBpm} bpm`} · ${time(info.bpm.captured_at, true)}`
              }
              featured
            />
            <Metric
              icon={Footprints}
              label="最新累计步数"
              value={number(info?.steps?.value)}
              unit="步"
              note={
                info?.steps
                  ? `最新记录 · ${time(info.steps.bucket, true)}`
                  : "步数是累计值，不跨记录相加"
              }
            />
            <Metric
              icon={Moon}
              label="时段内睡眠"
              value={
                data?.sleeps.length ? (totalSleep / 3600000).toFixed(1) : "—"
              }
              unit="小时"
              note={
                data?.sleeps.length
                  ? `${data.sleeps.length} 个片段 · 重叠时段已合并`
                  : "等待采集端上报睡眠片段"
              }
            />
            <Metric
              icon={info?.charging?.value === 1 ? BatteryCharging : Battery}
              label="手环电量"
              value={number(info?.battery?.value)}
              unit="%"
              note={
                info?.charging?.value === 1
                  ? "设备正在充电"
                  : info?.charging?.value === 0
                    ? "当前未充电"
                    : "充电状态暂无数据"
              }
            />
          </div>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_288px]">
            {data ? (
              <HealthChart
                samples={data.samples}
                from={data.from}
                to={data.to}
                range={range}
              />
            ) : (
              <Card className="flex h-[420px] items-center justify-center p-8 text-center text-muted-foreground">
                暂时无法获取趋势数据，请重试。
              </Card>
            )}
            <Card className="device-card">
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <h2 className="section-title">此刻的状态</h2>
                  <Radio className="size-4 text-muted-foreground" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-3 py-1">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-accent">
                    <Smartphone className="size-5 text-primary" />
                  </span>
                  <div className="min-w-0">
                    <p
                      className="truncate text-sm font-medium"
                      title={
                        latest?.device_key ?? connection.deviceKey ?? "采集设备"
                      }
                    >
                      {latest?.device_key || connection.deviceKey || "采集设备"}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {latest
                        ? fresh
                          ? "最近 5 分钟内有上报"
                          : "最近记录较早"
                        : "等待首次上报"}
                    </p>
                  </div>
                </div>
                <div className="mt-5 divide-y text-xs">
                  <StatusRow
                    icon={Wifi}
                    label="手环连接"
                    value={
                      info?.connected?.value === 1
                        ? "已连接"
                        : info?.connected?.value === 0
                          ? "已断开"
                          : "暂无数据"
                    }
                  />
                  <StatusRow
                    icon={Moon}
                    label="睡眠状态"
                    value={
                      info?.sleeping?.value === 1
                        ? "睡眠中"
                        : info?.sleeping?.value === 0
                          ? "清醒"
                          : "暂无数据"
                    }
                  />
                  <StatusRow
                    icon={Smartphone}
                    label="手机屏幕"
                    value={
                      info?.phone_screen_interactive?.value === 1
                        ? "亮屏"
                        : info?.phone_screen_interactive?.value === 0
                          ? "息屏"
                          : "暂无数据"
                    }
                  />
                  <StatusRow
                    icon={Activity}
                    label="采集状态"
                    value={latest ? statuses[latest.value] : "等待上报"}
                  />
                </div>
                <div className="mt-4 rounded-lg bg-muted/70 p-3">
                  <p className="text-[11px] text-muted-foreground">
                    手机前台应用
                  </p>
                  <p
                    className="mt-1.5 truncate text-xs"
                    title={info?.phone_foreground_package?.value ?? undefined}
                  >
                    {info?.phone_foreground_label?.value ||
                      info?.phone_foreground_package?.value ||
                      "暂无数据"}
                  </p>
                </div>
                {latest && (
                  <p className="mt-4 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Clock3 className="size-3" />
                    读数时间 {time(latest.captured_at, true)}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
            <Card className="min-w-0">
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <h2 className="section-title">最近上报</h2>
                  <Badge variant="secondary" className="font-normal">
                    {summary.count} 条记录
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  所选时段最新的 6 条分钟记录
                </p>
              </CardHeader>
              <CardContent className="px-0">
                {data?.samples.length ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-5">时间</TableHead>
                        <TableHead>心率</TableHead>
                        <TableHead>累计步数</TableHead>
                        <TableHead className="pr-5 text-right">状态</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...data.samples]
                        .sort((a, b) => b.bucket - a.bucket)
                        .slice(0, 6)
                        .map((row) => (
                          <TableRow key={`${row.collector_id}-${row.bucket}`}>
                            <TableCell className="pl-5 font-mono text-[11px] text-muted-foreground">
                              {time(row.bucket, range === "7d")}
                            </TableCell>
                            <TableCell className="tabular-nums">
                              {number(row.bpm)}
                              <span className="ml-1 text-[10px] text-muted-foreground">
                                bpm
                              </span>
                            </TableCell>
                            <TableCell className="tabular-nums">
                              {number(row.steps)}
                            </TableCell>
                            <TableCell className="pr-5 text-right">
                              <Badge
                                variant="secondary"
                                className={cn(
                                  "text-[10px] font-normal",
                                  row.status === "ok"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-amber-50 text-amber-800",
                                )}
                              >
                                {statuses[row.status]}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="px-6 py-10 text-center">
                    <Activity className="mx-auto mb-3 size-6 text-muted-foreground/60" />
                    <p className="text-sm">此时段还没有分钟记录</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      当前时段暂无数据，可切换时段或检查设备是否已上报。
                    </p>
                    <Link
                      href="/settings"
                      className="mt-4 inline-flex items-center gap-1 text-xs text-primary"
                    >
                      检查连接设置
                      <ArrowRight className="size-3" />
                    </Link>
                  </div>
                )}
              </CardContent>
            </Card>
            <Card className="min-w-0">
              <CardHeader className="border-b">
                <div className="flex items-center justify-between">
                  <h2 className="section-title">睡眠片段</h2>
                  <Moon className="size-4 text-muted-foreground" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  与所选时段相交的最近 4 个片段
                </p>
              </CardHeader>
              <CardContent>
                {data?.sleeps.length ? (
                  <div className="divide-y">
                    {[...data.sleeps]
                      .sort((a, b) => b.bed - a.bed)
                      .slice(0, 4)
                      .map((row) => (
                        <div
                          key={row.id}
                          className="flex items-center gap-3 py-4 first:pt-1"
                        >
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
                            <Moon className="size-4 text-muted-foreground" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs tabular-nums">
                              {time(row.bed * 1000, true)} —{" "}
                              {time(row.end * 1000)}
                            </p>
                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                              {duration((row.end - row.bed) * 1000)}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className="text-[10px] font-normal"
                          >
                            {row.finished === 1 ? "已完成" : "进行中"}
                          </Badge>
                        </div>
                      ))}
                  </div>
                ) : (
                  <SleepEmpty />
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function StatusRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Heart;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-3.5">
      <span className="flex items-center gap-2 text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </span>
      <span>{value}</span>
    </div>
  );
}

export function Dashboard() {
  const { connection } = useConnection();
  const [range, setRange] = useState<Range>("24h");
  if (!connection) return null;
  return (
    <DashboardContent
      key={`${connection.baseUrl}:${connection.apiKey}:${connection.deviceKey}:${range}`}
      connection={connection}
      range={range}
      setRange={setRange}
    />
  );
}
