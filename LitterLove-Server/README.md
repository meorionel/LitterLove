# LitterLove Server

Bun + TypeScript + Elysia 服务端。

```sh
bun install --frozen-lockfile
cp .env.example .env
# 将随机生成的密钥填入 .env 的 API_KEY 后启动
bun run dev
```

环境变量：`PORT` 默认 `3000`，`LOG_LEVEL` 默认 `info`（支持 `trace/debug/info/warn/error/fatal/silent`）。

`API_KEY` 必填，至少 32 个无空白字符；缺少或无效时拒绝启动。可运行 `bun -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'` 生成。
所有 HTTP 路径与方法均需携带 `Authorization: Bearer <API_KEY>` 或 `X-API-Key: <API_KEY>`；冲突凭据返回 401。不接受 URL 查询参数中的密钥。密钥经 SHA-256 后使用固定长度恒定时间比较。生产环境通过 HTTPS 反向代理访问。

日志通过 Pino 输出到标准输出，每行一个 JSON，包含 ISO 时间、级别和服务名。请求日志包含服务端生成的 `requestId`（响应头 `x-request-id`）、方法、路径、状态码与耗时；不记录查询参数、请求头或健康数据正文。日志可通过进程管理器收集或重定向到文件。内部错误仅记录分类，对外返回统一错误。

```sh
bun test
bun run typecheck
bun run start
```
