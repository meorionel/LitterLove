# LitterLove Server

Bun + TypeScript + Elysia 服务端。

```sh
bun install --frozen-lockfile
bun run dev
```

环境变量：`PORT` 默认 `3000`，`LOG_LEVEL` 默认 `info`（支持 `trace/debug/info/warn/error/fatal/silent`）。

日志通过 Pino 输出到标准输出，每行一个 JSON，包含 ISO 时间、级别和服务名。请求日志包含服务端生成的 `requestId`（响应头 `x-request-id`）、方法、路径、状态码与耗时；不记录查询参数、请求头或健康数据正文。日志可通过进程管理器收集或重定向到文件。内部错误仅记录分类，对外返回统一错误。

```sh
bun test
bun run typecheck
bun run start
```
