import type { Sample, SleepReport } from "./types";

export function summarize(samples: Sample[]) {
  const sorted = [...samples].sort((a, b) => a.bucket - b.bucket);
  const latest = sorted.at(-1) ?? null;
  const readings = sorted.flatMap((sample) =>
    typeof sample.bpm === "number" ? [sample.bpm] : [],
  );
  return {
    latest,
    count: sorted.length,
    averageBpm: readings.length
      ? Math.round(
          readings.reduce((sum, bpm) => sum + bpm, 0) / readings.length,
        )
      : null,
    minBpm: readings.length ? Math.min(...readings) : null,
    maxBpm: readings.length ? Math.max(...readings) : null,
    steps: latest?.steps ?? null,
    battery: latest?.battery ?? null,
  };
}

export function buildChartData(
  samples: Sample[],
  from: number,
  to: number,
  interval: number,
) {
  const bins = new Map<number, Sample[]>();
  for (const sample of samples) {
    if (sample.bucket < from || sample.bucket > to) continue;
    const time =
      from + Math.floor((sample.bucket - from) / interval) * interval;
    const rows = bins.get(time) ?? [];
    rows.push(sample);
    bins.set(time, rows);
  }
  const points: {
    time: number;
    bpm: number | null;
    steps: number | null;
    battery: number | null;
  }[] = [];
  for (let time = from; time <= to; time += interval) {
    const summary = summarize(bins.get(time) ?? []);
    points.push({
      time,
      bpm: summary.averageBpm,
      steps: summary.steps,
      battery: summary.battery,
    });
  }
  return points;
}

// Fragments are observations of intervals, not separate nights. Merge before summing.
function mergedSleepDuration(reports: SleepReport[], from: number, to: number) {
  const intervals = reports
    .map((report) => [
      Math.max(from, report.bed * 1000),
      Math.min(to, report.end * 1000),
    ])
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  let total = 0,
    start = 0,
    end = 0;
  for (const [nextStart, nextEnd] of intervals) {
    if (nextStart > end) {
      total += end - start;
      start = nextStart;
      end = nextEnd;
    } else end = Math.max(end, nextEnd);
  }
  return total + end - start;
}

export const number = (value: number | null | undefined) =>
  value == null ? "—" : value.toLocaleString("zh-CN");
export const time = (value: number, date = false) =>
  new Intl.DateTimeFormat("zh-CN", {
    ...(date ? { month: "2-digit", day: "2-digit" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
export function duration(ms: number) {
  const minutes = Math.floor(ms / 60000);
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
}
export const statuses: Record<Sample["status"], string> = {
  ok: "正常",
  partial: "部分数据",
  disconnected: "设备断开",
  hook_unavailable: "Hook 不可用",
  delayed: "延迟上报",
};

export function sleepDuration(
  reports: SleepReport[],
  from: number,
  to: number,
) {
  const groups = new Map<string, SleepReport[]>();
  for (const report of reports) {
    const key = JSON.stringify([report.collector_id, report.device_key]);
    const group = groups.get(key) ?? [];
    group.push(report);
    groups.set(key, group);
  }
  return [...groups.values()].reduce(
    (sum, group) => sum + mergedSleepDuration(group, from, to),
    0,
  );
}
