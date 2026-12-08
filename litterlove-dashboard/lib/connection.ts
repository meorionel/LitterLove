import type { Connection } from "./types";

export function normalizeConnection(input: unknown): Connection {
  if (!input || typeof input !== "object") throw new Error("请填写连接信息。");
  const value = input as Record<string, unknown>;
  if (typeof value.baseUrl !== "string") throw new Error("请输入服务地址。");
  let url: URL;
  try {
    url = new URL(value.baseUrl.trim());
  } catch {
    throw new Error("请输入完整的 HTTP 或 HTTPS 服务地址。");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "服务地址仅支持 HTTP / HTTPS，不能包含账号、查询参数或锚点。",
    );
  }
  const apiKey = typeof value.apiKey === "string" ? value.apiKey.trim() : "";
  if (apiKey.length < 32 || apiKey.length > 4096 || /\s/.test(apiKey))
    throw new Error(
      "API Key 应为 32–4096 位且不含空白，请从服务端启动日志复制。",
    );
  const deviceKey =
    typeof value.deviceKey === "string" ? value.deviceKey.trim() : "";
  if (deviceKey.length > 256) throw new Error("设备标识最多 256 个字符。");
  return {
    baseUrl: url.toString().replace(/\/+$/, ""),
    apiKey,
    ...(deviceKey ? { deviceKey } : {}),
    remember: value.remember === true,
  };
}
