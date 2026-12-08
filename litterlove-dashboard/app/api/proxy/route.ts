import { parseProxyRequest } from "@/lib/proxy";

export async function POST(request: Request) {
  const responseHeaders = { "Cache-Control": "no-store" };
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") ?? new URL(request.url).host;
  let sameOrigin = true;
  if (origin) {
    try {
      const source = new URL(origin);
      sameOrigin =
        ["http:", "https:"].includes(source.protocol) && source.host === host;
    } catch {
      sameOrigin = false;
    }
  }
  if (!sameOrigin) {
    return Response.json(
      { ok: false, error: { code: "FORBIDDEN", message: "不允许跨站请求。" } },
      { status: 403, headers: responseHeaders },
    );
  }
  let upstream;
  try {
    upstream = parseProxyRequest(await request.json());
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: {
          code: "INVALID_REQUEST",
          message: error instanceof Error ? error.message : "无效请求。",
        },
      },
      { status: 400, headers: responseHeaders },
    );
  }
  const start = performance.now();
  try {
    const response = await fetch(upstream.url, {
      method: "GET",
      headers: { "X-API-Key": upstream.apiKey, Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    const body = await response.text();
    try {
      JSON.parse(body);
    } catch {
      throw new Error("INVALID_RESPONSE");
    }
    return new Response(body, {
      status: response.status,
      headers: {
        ...responseHeaders,
        "Content-Type": "application/json",
        "X-Upstream-Duration-Ms": String(Math.round(performance.now() - start)),
      },
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return Response.json(
      {
        ok: false,
        error: {
          code: timeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE",
          message: timeout
            ? "服务响应超时，请稍后重试。"
            : "无法连接 LitterLove 服务，请检查服务地址与运行状态。",
        },
      },
      { status: timeout ? 504 : 502, headers: responseHeaders },
    );
  }
}
