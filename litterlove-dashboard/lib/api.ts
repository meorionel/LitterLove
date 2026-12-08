import type {
  ApiResponse,
  Connection,
  EndpointPath,
  InfoReading,
  PageResult,
  Query,
  Sample,
} from "./types";

const currentInfoTypes = [
  "bpm",
  "steps",
  "battery",
  "charging",
  "connected",
  "sleeping",
  "status",
  "phone_screen_interactive",
  "phone_foreground_label",
  "phone_foreground_package",
] as const;
export type CurrentInfo = {
  [K in (typeof currentInfoTypes)[number]]: InfoReading<Sample[K]> | null;
};

export async function getCurrentInfo(
  connection: Connection,
  signal?: AbortSignal,
): Promise<CurrentInfo> {
  const query: Query = connection.deviceKey
    ? { device_key: connection.deviceKey }
    : {};
  const entries = await Promise.all(
    currentInfoTypes.map(
      async (type) =>
        [
          type,
          await getData<InfoReading<Sample[typeof type]> | null>(
            connection,
            `/api/info/${type}`,
            query,
            signal,
          ),
        ] as const,
    ),
  );
  return Object.fromEntries(entries) as CurrentInfo;
}

export async function callApi<T>(
  connection: Connection,
  path: EndpointPath,
  query: Query = {},
  signal?: AbortSignal,
) {
  const start = performance.now();
  const response = await fetch("/api/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal,
    body: JSON.stringify({
      baseUrl: connection.baseUrl,
      apiKey: connection.apiKey,
      path,
      query,
    }),
  });
  const body = (await response.json()) as ApiResponse<T>;
  return {
    body,
    status: response.status,
    duration: Math.round(performance.now() - start),
  };
}

export async function getData<T>(
  connection: Connection,
  path: EndpointPath,
  query: Query = {},
  signal?: AbortSignal,
): Promise<T> {
  const result = await callApi<T>(connection, path, query, signal);
  if (!result.body.ok) {
    if (result.status === 401)
      throw new Error("API Key 无效或已更换，请前往连接设置更新。");
    throw new Error(
      result.body.error?.message ?? `请求失败（HTTP ${result.status}）。`,
    );
  }
  return result.body.data;
}

export async function getAllPages<T>(
  connection: Connection,
  path: EndpointPath,
  query: Query,
  signal?: AbortSignal,
) {
  const items: T[] = [];
  let after: number | null = null;
  const cursors = new Set<number>();
  do {
    const page: PageResult<T> = await getData(
      connection,
      path,
      { ...query, limit: 500, ...(after !== null ? { after } : {}) },
      signal,
    );
    if (!Array.isArray(page.items))
      throw new Error("服务返回了无效的数据格式。");
    items.push(...page.items);
    after = page.next_after;
    if (after !== null) {
      if (cursors.has(after) || cursors.size >= 200)
        throw new Error("分页游标异常或数据量过大，请缩短查询时段。");
      cursors.add(after);
    }
  } while (after !== null);
  return items;
}
