"use client";

import { useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  Braces,
  Check,
  ChevronRight,
  Clock3,
  Code2,
  Copy,
  FileJson,
  KeyRound,
  LoaderCircle,
  Play,
  Radio,
  Terminal,
} from "lucide-react";
import { useConnection } from "./connection-provider";
import { callApi } from "@/lib/api";
import {
  infoTypes,
  type Connection,
  type EndpointPath,
  type InfoType,
  type Query,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const endpoints: {
  path: EndpointPath;
  title: string;
  description: string;
  icon: typeof Radio;
}[] = [
  {
    path: "/",
    title: "服务健康检查",
    description: "验证 API Key，检查服务是否正常运行。",
    icon: Radio,
  },
  {
    path: "/api/info/bpm",
    title: "单项最新数据",
    description:
      "按字段查询最新心率、步数、电量或设备状态，附带来源和记录时间。",
    icon: Braces,
  },
  {
    path: "/api/samples",
    title: "分钟记录",
    description: "查询心率、步数、电量以及手机状态。",
    icon: Braces,
  },
  {
    path: "/api/sleep-reports",
    title: "睡眠片段",
    description: "查询采集端上报的睡眠观测片段。",
    icon: Clock3,
  },
];
const parameters = [
  {
    key: "collector_id",
    type: "string",
    required: false,
    description: "选填，留空查询所有采集端；填写后精确筛选。",
    placeholder: "全部采集端",
  },
  {
    key: "device_key",
    type: "string",
    description: "精确筛选设备，最多 256 个字符。",
    placeholder: "不限制设备",
  },
  {
    key: "from",
    type: "integer",
    description: "起始时间，包含边界，Unix 毫秒。",
    placeholder: "不限制起始时间",
  },
  {
    key: "to",
    type: "integer",
    description: "结束时间，包含边界，不早于 from。",
    placeholder: "不限制结束时间",
  },
  {
    key: "after",
    type: "integer",
    description: "上一页的 next_after，翻页时保持其他条件。",
    placeholder: "首页留空",
  },
  {
    key: "limit",
    type: "integer",
    description: "每页 1–500 条，默认 100。",
    placeholder: "100",
  },
];
const infoExampleValues: Partial<Record<InfoType, string | number>> = {
  bpm: 72,
  steps: 3200,
  battery: 85,
  charging: 0,
  connected: 1,
  sleeping: 0,
  status: "ok",
  device_key: "your-device-key",
  phone_screen_interactive: 1,
  phone_foreground_label: "示例应用",
  phone_foreground_package: "com.example.app",
  bucket: 1764547200000,
  captured_at: 1764547205000,
};
const examples: Partial<Record<EndpointPath, unknown>> = {
  "/": { ok: true, data: { service: "litterlove-server", status: "ok" } },
  "/api/samples": {
    ok: true,
    data: {
      items: [
        {
          collector_id: "your-collector-id",
          bucket: 1764547200000,
          captured_at: 1764547205000,
          status: "ok",
          device_key: "your-device-key",
          bpm: 72,
          steps: 3200,
          battery: 85,
          charging: 0,
          sleeping: 0,
          connected: 1,
        },
      ],
      next_after: null,
    },
  },
  "/api/sleep-reports": {
    ok: true,
    data: {
      items: [
        {
          id: 1,
          collector_id: "your-collector-id",
          device_key: "your-device-key",
          bed: 1764525600,
          end: 1764547200,
          finished: 1,
          bytes: 128,
          first_seen: 1764547200000,
          last_seen: 1764547260000,
        },
      ],
      next_after: null,
    },
  },
};

type Result = {
  status: number;
  duration: number;
  body: unknown;
  path: EndpointPath;
  at: string;
};

function Explorer({ connection }: { connection: Connection }) {
  const [path, setPath] = useState<EndpointPath>("/api/samples");
  const isInfo = path.startsWith("/api/info/");
  const infoType = path.slice("/api/info/".length) as InfoType;
  const endpoint = endpoints.find(
    (item) => item.path === (isInfo ? "/api/info/bpm" : path),
  )!;
  const activeParameters = isInfo ? parameters.slice(0, 2) : parameters;
  const example = isInfo
    ? {
        ok: true,
        data: {
          type: infoType,
          value: infoExampleValues[infoType] ?? null,
          collector_id: "your-collector-id",
          device_key: "your-device-key",
          bucket: 1764547200000,
          captured_at: 1764547205000,
        },
      }
    : examples[path];
  const [query, setQuery] = useState<Query>({
    device_key: connection.deviceKey ?? "",
    from: "",
    to: "",
    after: "",
    limit: 100,
  });
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const activeQuery =
    path === "/"
      ? {}
      : Object.fromEntries(
          Object.entries(query).filter(
            ([key, value]) =>
              value !== "" &&
              activeParameters.some((parameter) => parameter.key === key),
          ),
        );
  const url = new URL(connection.baseUrl + path);
  Object.entries(activeQuery).forEach(([key, value]) =>
    url.searchParams.set(key, String(value)),
  );
  const quote = (text: string) => "'" + text.replace(/'/g, "'\"'\"'") + "'";
  const curl = `curl ${quote(url.toString())} \\\n  -H 'X-API-Key: <API_KEY>'`;

  async function copy(value: string, kind: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(""), 2000);
    } catch {
      setError("无法访问剪贴板，请手动选择并复制代码。");
    }
  }
  async function send(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await callApi(
        connection,
        path,
        activeQuery,
        AbortSignal.timeout(15000),
      );
      const next = {
        ...response,
        path,
        at: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
      };
      setResult(next);
      setHistory((previous) => [next, ...previous].slice(0, 5));
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "请求未能发送，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }

  function selectEndpoint(next: EndpointPath) {
    setPath(next);
    setResult(null);
    setError("");
  }

  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <span className="eyebrow">DEVELOPER WORKSPACE</span>
          <h1>API 接口</h1>
          <p>从接口说明到真实响应，让连接更简单。</p>
        </div>
        <Badge
          variant="outline"
          className="w-fit gap-1.5 bg-card px-3 py-1.5 font-normal"
        >
          <KeyRound className="size-3" />
          API Key 已配置
        </Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {endpoints.map(({ path: itemPath, title, description, icon: Icon }) => (
          <button
            type="button"
            key={itemPath}
            disabled={busy}
            onClick={() => selectEndpoint(itemPath)}
            aria-pressed={endpoint.path === itemPath}
            className={cn(
              "endpoint-card",
              endpoint.path === itemPath && "endpoint-card-active",
            )}
          >
            <span className="flex items-center justify-between">
              <Icon className="size-4 text-muted-foreground" />
              <span className="method-badge">GET</span>
            </span>
            <span className="mt-4 block text-sm font-medium">{title}</span>
            <code className="mt-1.5 block text-[11px] text-muted-foreground">
              {itemPath === "/api/info/bpm" ? "/api/info/:type" : itemPath}
            </code>
            <span className="mt-3 block text-xs leading-5 text-muted-foreground">
              {description}
            </span>
          </button>
        ))}
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Card className="min-w-0">
          <CardHeader className="border-b">
            <div className="flex items-center gap-2">
              <FileJson className="size-4 text-primary" />
              <h2 className="section-title">接口说明</h2>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="method-badge">GET</span>
                <code className="break-all text-xs">{path}</code>
              </div>
              <h3 className="mt-4 text-lg font-medium">{endpoint.title}</h3>
              <p className="mt-2 text-xs leading-6 text-muted-foreground">
                {endpoint.description}
              </p>
            </div>
            <div>
              <h3 className="mb-3 text-xs font-medium">请求鉴权</h3>
              <div className="rounded-lg border bg-muted/40 p-3 font-mono text-[11px] leading-6">
                <span className="text-muted-foreground">X-API-Key:</span>{" "}
                &lt;API_KEY&gt;
                <br />
                <span className="text-muted-foreground">
                  或 Authorization:
                </span>{" "}
                Bearer &lt;API_KEY&gt;
              </div>
              <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                两种请求头选其一；同时提供时，密钥必须一致。
              </p>
            </div>
            {path !== "/" && (
              <div>
                <h3 className="mb-3 text-xs font-medium">查询参数</h3>
                <div className="divide-y">
                  {activeParameters.map((item) => (
                    <div key={item.key} className="py-3 first:pt-0">
                      <div className="flex items-center gap-2">
                        <code className="text-xs">{item.key}</code>
                        <span className="text-[10px] text-muted-foreground">
                          {item.type}
                        </span>
                        {item.required && (
                          <span className="text-[10px] text-primary">必填</span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="rounded-lg bg-accent p-3 text-[11px] leading-5 text-accent-foreground">
                  {isInfo
                    ? "type 为分钟记录字段名，区分大小写。返回最新记录的字段值，不回退到旧读数；空值为 value: null，无匹配记录为 data: null，未知类型返回 400。bucket / captured_at 的单位为 Unix 毫秒。此接口不分页。"
                    : path === "/api/samples"
                      ? "全局查询按唯一记录游标分页，指定 collector_id 时按 bucket 分页；from / to 筛选 bucket。"
                      : "按服务端 id 升序分页，from / to 筛选 first_seen。睡眠 bed / end 的单位为秒。"}{" "}
                  {!isInfo && "next_after 为 null 时表示最后一页。"}
                </p>
              </div>
            )}
            <details className="group border-t pt-4">
              <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-medium">
                响应示例
                <span className="text-[10px] font-normal text-muted-foreground">
                  示例数据{" "}
                  <ChevronRight className="inline size-3 group-open:rotate-90" />
                </span>
              </summary>
              <pre className="code-block mt-4 max-h-80 overflow-auto">
                {JSON.stringify(example, null, 2)}
              </pre>
            </details>
          </CardContent>
        </Card>
        <div className="min-w-0 space-y-5">
          <Card className="min-w-0">
            <CardHeader className="border-b">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal className="size-4 text-primary" />
                  <h2 className="section-title">在线调试</h2>
                </div>
                <Badge variant="secondary" className="text-[10px] font-normal">
                  真实请求
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                使用当前连接发送查询，直接查看服务端响应。
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={send} className="space-y-5">
                {isInfo && (
                  <div className="space-y-2">
                    <label id="info-type-label" className="text-xs font-medium">
                      数据字段（type）
                    </label>
                    <Select
                      value={infoType}
                      disabled={busy}
                      items={infoTypes.map((value) => ({
                        value,
                        label: value,
                      }))}
                      onValueChange={(value) => {
                        if (value)
                          selectEndpoint(`/api/info/${value as InfoType}`);
                      }}
                    >
                      <SelectTrigger
                        aria-labelledby="info-type-label"
                        className="w-full font-mono text-xs"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {infoTypes.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3">
                  <span className="method-badge">GET</span>
                  <code
                    className="min-w-0 flex-1 truncate text-[11px]"
                    title={url.toString()}
                  >
                    {url.origin}
                    {url.pathname}
                  </code>
                </div>
                {path !== "/" && (
                  <div className="space-y-3">
                    {activeParameters.map((item) => (
                      <div
                        key={item.key}
                        className="grid grid-cols-[108px_minmax(0,1fr)] items-center gap-2"
                      >
                        <label
                          htmlFor={`query-${item.key}`}
                          className="font-mono text-[11px]"
                        >
                          {item.key}
                          {item.required && (
                            <span className="ml-1 text-primary">*</span>
                          )}
                        </label>
                        <Input
                          id={`query-${item.key}`}
                          required={item.required}
                          value={query[item.key] ?? ""}
                          onChange={(event) =>
                            setQuery((previous) => ({
                              ...previous,
                              [item.key]: event.target.value,
                            }))
                          }
                          placeholder={item.placeholder}
                          className="h-9 min-w-0 font-mono text-xs"
                          disabled={busy}
                        />
                      </div>
                    ))}
                  </div>
                )}
                <Button type="submit" className="h-10 w-full" disabled={busy}>
                  {busy ? (
                    <>
                      <LoaderCircle className="animate-spin" />
                      请求中…
                    </>
                  ) : (
                    <>
                      <Play className="size-3.5" />
                      发送请求
                      <ArrowRight className="ml-auto size-4" />
                    </>
                  )}
                </Button>
              </form>
              {error && (
                <p
                  role="alert"
                  className="mt-4 rounded-lg bg-destructive/5 p-3 text-xs text-destructive"
                >
                  {error}
                </p>
              )}
              <Tabs defaultValue="response" className="mt-6 gap-4">
                <TabsList
                  variant="line"
                  className="w-full justify-start border-b"
                >
                  <TabsTrigger value="response" className="flex-none px-3">
                    响应结果
                  </TabsTrigger>
                  <TabsTrigger value="curl" className="flex-none px-3">
                    cURL
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="response">
                  {result ? (
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <Badge
                            variant="secondary"
                            className={
                              result.status < 400
                                ? "bg-emerald-50 font-mono text-emerald-700"
                                : "bg-red-50 font-mono text-red-700"
                            }
                          >
                            HTTP {result.status}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground">
                            {result.duration} ms
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            copy(
                              JSON.stringify(result.body, null, 2),
                              "response",
                            )
                          }
                          aria-label="复制响应"
                        >
                          {copied === "response" ? <Check /> : <Copy />}复制
                        </Button>
                      </div>
                      <pre
                        className="code-block max-h-[420px] overflow-auto"
                        aria-label="API 响应"
                      >
                        {JSON.stringify(result.body, null, 2)}
                      </pre>
                      {path !== "/" &&
                        !!(
                          result.body &&
                          typeof result.body === "object" &&
                          "ok" in result.body &&
                          result.body.ok &&
                          "data" in result.body &&
                          result.body.data &&
                          typeof result.body.data === "object" &&
                          "next_after" in result.body.data &&
                          result.body.data.next_after != null
                        ) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            onClick={() => {
                              const body = result.body as {
                                data: { next_after: number };
                              };
                              setQuery((previous) => ({
                                ...previous,
                                after: body.data.next_after,
                              }));
                              setResult(null);
                            }}
                          >
                            <ArrowDownRight />
                            填入下一页游标
                          </Button>
                        )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-5 py-12 text-center">
                      <Code2 className="size-7 text-muted-foreground/50" />
                      <p className="text-xs text-muted-foreground">
                        {busy
                          ? "正在等待服务端响应…"
                          : "发送请求后，响应会显示在这里。"}
                      </p>
                    </div>
                  )}
                </TabsContent>
                <TabsContent value="curl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] text-muted-foreground">
                      运行前将 &lt;API_KEY&gt; 替换为你的密钥
                    </span>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => copy(curl, "curl")}
                      aria-label="复制 cURL"
                    >
                      {copied === "curl" ? <Check /> : <Copy />}复制
                    </Button>
                  </div>
                  <pre className="code-block overflow-auto whitespace-pre-wrap break-all">
                    {curl}
                  </pre>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
          {history.length > 0 && (
            <Card className="min-w-0">
              <CardHeader className="border-b">
                <h2 className="section-title">本次调试记录</h2>
              </CardHeader>
              <CardContent className="px-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">时间 / 接口</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="pr-4 text-right">耗时</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((item, i) => (
                      <TableRow key={`${item.at}-${i}`}>
                        <TableCell className="pl-4">
                          <div className="text-[10px] text-muted-foreground">
                            {item.at}
                          </div>
                          <code className="mt-1 block text-[11px]">
                            {item.path}
                          </code>
                        </TableCell>
                        <TableCell
                          className={cn(
                            "font-mono text-xs",
                            item.status < 400
                              ? "text-emerald-700"
                              : "text-destructive",
                          )}
                        >
                          {item.status}
                        </TableCell>
                        <TableCell className="pr-4 text-right font-mono text-[11px] text-muted-foreground">
                          {item.duration} ms
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <Card>
        <CardHeader className="border-b">
          <div className="flex items-center gap-2">
            <Radio className="size-4 text-primary" />
            <h2 className="section-title">数据上报与 Socket.IO</h2>
            <Badge
              variant="outline"
              className="ml-auto text-[10px] font-normal"
            >
              协议说明
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6 text-xs md:grid-cols-2">
          <div>
            <h3 className="font-medium">原生 WebSocket · /ws</h3>
            <p className="mt-2 leading-6 text-muted-foreground">
              LSPosed 使用此入口。握手携带 X-API-Key，直接发送上传批次
              JSON，等待服务端确认后再标记已上传。此入口仅用于上报。
            </p>
            <pre className="code-block mt-3 overflow-auto">
              {
                '{\n  "version": 1,\n  "collector_id": "your-collector-id",\n  "samples": [{\n    "bucket": 1764547200000,\n    "captured_at": 1764547205000,\n    "status": "ok",\n    "bpm": 72\n  }]\n}'
              }
            </pre>
          </div>
          <div>
            <h3 className="font-medium">Socket.IO 4.x · /socket.io/</h3>
            <div className="mt-3 divide-y">
              {[
                ["data:upload", "上传分钟记录与睡眠片段"],
                ["samples:list", "查询分钟记录"],
                ["sleep-reports:list", "查询睡眠片段"],
              ].map(([event, text]) => (
                <div key={event} className="py-3 first:pt-0">
                  <code className="text-[11px]">{event}</code>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {text} · 必须提供 ack 回调
                  </p>
                </div>
              ))}
            </div>
            <p className="mt-4 rounded-lg bg-muted/60 p-3 text-[11px] leading-6 text-muted-foreground">
              服务端要求握手请求头携带密钥；浏览器原生 WebSocket
              无法设置该请求头。上方在线调试通过 Next.js 转发 HTTP
              请求。数据上报请使用原生采集端或 Bun / Node 客户端。
            </p>
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-x-6 gap-y-2 px-1 text-[11px] text-muted-foreground">
        <span>常见响应</span>
        <span>
          <b className="font-mono font-medium text-emerald-700">200</b> 成功
        </span>
        <span>
          <b className="font-mono font-medium text-foreground">400</b> 参数错误
        </span>
        <span>
          <b className="font-mono font-medium text-foreground">401</b> 密钥无效
        </span>
        <span>
          <b className="font-mono font-medium text-foreground">404</b>{" "}
          接口不存在
        </span>
        <span>
          <b className="font-mono font-medium text-foreground">500</b>{" "}
          服务端错误
        </span>
      </div>
    </div>
  );
}

export function ApiExplorer() {
  const { connection } = useConnection();
  if (!connection) return null;
  return (
    <Explorer
      key={`${connection.baseUrl}:${connection.apiKey}:${connection.deviceKey}`}
      connection={connection}
    />
  );
}
