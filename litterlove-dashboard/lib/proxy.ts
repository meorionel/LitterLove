import { normalizeConnection } from "./connection";
import { infoTypes, type EndpointPath } from "./types";

const paths: EndpointPath[] = [
  "/",
  "/api/collectors",
  "/api/samples",
  "/api/sleep-reports",
  ...infoTypes.map((type): EndpointPath => `/api/info/${type}`),
];
const infoQueryKeys = new Set(["collector_id", "device_key"]);
const noQueryKeys = new Set<string>();
const queryKeys = new Set([
  "collector_id",
  "device_key",
  "from",
  "to",
  "after",
  "limit",
]);

export function parseProxyRequest(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("请求必须是 JSON 对象。");
  const value = input as Record<string, unknown>;
  const connection = normalizeConnection(value);
  if (!paths.includes(value.path as EndpointPath))
    throw new Error("仅支持已记录的 HTTP 查询接口与数据字段。");
  const allowedQueryKeys = value.path === "/api/collectors" || value.path === "/"
    ? noQueryKeys
    : (value.path as string).startsWith("/api/info/") ? infoQueryKeys : queryKeys;
  const url = new URL(
    connection.baseUrl + (value.path === "/" ? "/" : value.path),
  );
  if (value.query !== undefined) {
    if (
      !value.query ||
      typeof value.query !== "object" ||
      Array.isArray(value.query)
    )
      throw new Error("查询参数必须是对象。");
    for (const [key, field] of Object.entries(value.query)) {
      if (
        !allowedQueryKeys.has(key) ||
        !["string", "number"].includes(typeof field) ||
        (typeof field === "number" && !Number.isFinite(field))
      ) {
        throw new Error(`不支持的查询参数：${key}`);
      }
      url.searchParams.set(key, String(field));
    }
  }
  return { url, apiKey: connection.apiKey };
}
