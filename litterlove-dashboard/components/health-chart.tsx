"use client";

import { useId, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Activity, Heart, Moon } from "lucide-react";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { buildChartData, time } from "@/lib/health";
import type { Sample } from "@/lib/types";

const chartConfig = {
  bpm: { label: "心率", color: "var(--chart-1)" },
  steps: { label: "累计步数", color: "var(--chart-2)" },
  battery: { label: "电量", color: "var(--chart-3)" },
} satisfies ChartConfig;
type Metric = keyof typeof chartConfig;
const units = { bpm: "bpm", steps: "步", battery: "%" };

export function HealthChart({
  samples,
  from,
  to,
  range,
}: {
  samples: Sample[];
  from: number;
  to: number;
  range: string;
}) {
  const [metric, setMetric] = useState<Metric>("bpm");
  const gradientId = useId().replace(/:/g, "");
  const interval =
    range === "1h" ? 60000 : range === "24h" ? 15 * 60000 : 2 * 3600000;
  const data = useMemo(
    () => buildChartData(samples, from, to, interval),
    [samples, from, to, interval],
  );
  const hasReadings = data.some((point) => point[metric] !== null);
  const singleReading =
    data.filter((point) => point[metric] !== null).length === 1;
  return (
    <Card className="chart-card min-w-0">
      <CardHeader className="gap-5 border-b">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="section-title">日常健康趋势</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              留意每一次变化，了解自己的日常节奏
            </p>
          </div>
          <span className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <span
              className="size-2 rounded-full"
              style={{ background: chartConfig[metric].color }}
            />
            {chartConfig[metric].label} · {units[metric]}
          </span>
        </div>
        <Tabs
          value={metric}
          onValueChange={(value) => setMetric(value as Metric)}
        >
          <TabsList className="h-9">
            <TabsTrigger value="bpm" className="px-5">
              <Heart className="size-3.5" />
              心率
            </TabsTrigger>
            <TabsTrigger value="steps" className="px-5">
              步数
            </TabsTrigger>
            <TabsTrigger value="battery" className="px-5">
              电量
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>
      <CardContent className="pt-2">
        {hasReadings ? (
          <ChartContainer
            config={chartConfig}
            className="h-[280px] w-full aspect-auto sm:h-[300px]"
            aria-label={`${chartConfig[metric].label}面积趋势图`}
          >
            <AreaChart
              accessibilityLayer
              data={data}
              margin={{ top: 16, right: 8, left: -22, bottom: 0 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={`var(--color-${metric})`}
                    stopOpacity={0.26}
                  />
                  <stop
                    offset="95%"
                    stopColor={`var(--color-${metric})`}
                    stopOpacity={0.015}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 5" />
              <XAxis
                dataKey="time"
                axisLine={false}
                tickLine={false}
                tickMargin={12}
                minTickGap={48}
                tickFormatter={(value) => time(Number(value), range === "7d")}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tickMargin={10}
                width={62}
                domain={metric === "battery" ? [0, 100] : [0, "auto"]}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(_, payload) =>
                      time(Number(payload[0]?.payload.time), true)
                    }
                  />
                }
              />
              <Area
                dataKey={metric}
                type="monotone"
                fill={`url(#${gradientId})`}
                stroke={`var(--color-${metric})`}
                strokeWidth={2.25}
                connectNulls={false}
                dot={singleReading ? { r: 4, strokeWidth: 0 } : false}
                activeDot={{ r: 4, strokeWidth: 3, stroke: "var(--card)" }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="flex h-[280px] flex-col items-center justify-center gap-3 sm:h-[300px]">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-accent">
              <Activity className="size-5 text-primary" />
            </span>
            <p className="text-sm font-medium">
              此时段暂无{chartConfig[metric].label}读数
            </p>
            <p className="max-w-64 text-center text-xs leading-5 text-muted-foreground">
              采集端上报后，趋势会自动出现在这里。也可以切换时段查看更多记录。
            </p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[11px] text-muted-foreground">
          <span>
            每
            {range === "1h" ? "分钟" : range === "24h" ? " 15 分钟" : " 2 小时"}
            聚合 · 缺失数据保留为空
          </span>
          <span>{samples.length.toLocaleString("zh-CN")} 条分钟记录</span>
        </div>
      </CardContent>
    </Card>
  );
}

export function SleepEmpty() {
  return (
    <div className="flex flex-col items-center gap-2 py-9 text-center">
      <Moon className="mb-1 size-6 text-muted-foreground/60" />
      <p className="text-sm">还没有睡眠片段</p>
      <p className="text-xs text-muted-foreground">
        该时段的睡眠记录将在上报后显示。
      </p>
    </div>
  );
}
