# LitterLove Server

Bun + TypeScript + Elysia 服务端，通过 Socket.IO 接受采集端数据并保存到 SQLite。只实现 Server，LSPosed 目前仍只在手机本地采集，尚未接入上传。

要求 Bun 1.3.13+。安装与运行：

```sh
bun install --frozen-lockfile
cp .env.example .env
# 将随机生成的密钥填入 .env 的 API_KEY 后启动
bun run dev
```

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `API_KEY` | 无，必填 | 32–4096 个无空白字符 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `3000` | 1–65535 |
| `DATABASE_PATH` | `./data/litterlove.sqlite` | 相对启动目录的路径，父目录自动创建 |
| `LOG_LEVEL` | `info` | `trace/debug/info/warn/error/fatal/silent` |

`API_KEY` 缺少或无效时拒绝启动。可运行 `bun -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'` 生成。
所有 HTTP 路径与方法均需携带 `Authorization: Bearer <API_KEY>` 或 `X-API-Key: <API_KEY>`；冲突凭据返回 401。不接受 URL 查询参数中的密钥。密钥经 SHA-256 后使用固定长度恒定时间比较。生产环境通过 HTTPS 反向代理访问。

这是共享密钥服务：持有密钥的客户端可以上传及读取全部采集端的数据。`collector_id` 用于区分数据来源，不是账户权限边界。

## MVC 结构

- `src/models/`：SQLite 建表、版本迁移、事务、去重及查询。
- `src/controllers/`：上传及查询逻辑、HTTP 路由、Socket.IO 事件处理。
- `src/views/response.ts`：JSON 成功／错误响应。
- `src/validation/`：上传与查询协议校验。
- `src/middleware/`：API Key 鉴权。
- `src/lib/`：结构化日志。
- `src/server.ts`：组合 Elysia、Socket.IO 官方 Bun 引擎和数据库。
- `src/index.ts`：配置、启动与信号退出。

## Socket.IO 协议 v1

连接路径 `/socket.io/`，使用 Socket.IO 4.x 客户端。服务端将 WebSocket、轮询、升级、心跳与连接状态交给 `socket.io` 和 `@socket.io/bun-engine` 管理。

**每一次传输请求都必须携带 API Key 请求头**，连接后每个事件还会检查鉴权。可额外传 `auth.apiKey`，但它不能替代请求头，传入时也必须正确。原生 Android 和 Bun/Node 客户端可设置请求头；浏览器原生 WebSocket API 不支持自定义请求头，因此本协议当前面向原生采集端。API Key 不放进 URL。

三个业务事件都要求 acknowledgement 回调；未提供时返回 `protocol:error`，错误码 `ACK_REQUIRED`，不写数据库。

| 事件 | 请求 | 成功响应的 `data` |
| --- | --- | --- |
| `data:upload` | 下述上传批次 | `samples: {received, inserted, duplicates}`、`sleep_reports: {received}` |
| `samples:list` | 查询条件 | `{items, next_after}` |
| `sleep-reports:list` | 查询条件 | `{items, next_after}` |

使用服务端测试依赖中的 `socket.io-client` 演示：

```ts
import { io } from "socket.io-client";

const socket = io("http://127.0.0.1:3000", {
  extraHeaders: { "x-api-key": process.env.API_KEY! },
});
socket.on("connect", async () => {
  const result = await socket.timeout(5000).emitWithAck("data:upload", {
    version: 1,
    collector_id: "phone-installation-uuid", // 安装时生成并持久保存，重连时不更换
    samples: [{
      bucket: 1800000000000,
      captured_at: 1800000020000,
      device_key: "band-device-key",
      bpm: 72,
      sleeping: null,
      status: "partial",
    }],
    sleep_reports: [],
  });
  // 仅 result.ok === true 表示事务已提交；超时或断线时可重试同批数据。
  console.log(result);
});
```

上传顶层字段为 `version: 1`、`collector_id`（非空，最多 128 字符）、`samples` 和 `sleep_reports`。两个数组可省略，单个数组最多 500 条，但批次不能全空；单个传输消息最多 1,000,000 字节。超出传输限制会断开连接，批次不会写入。顶层未知字段拒绝；记录内未知字段忽略，不作为新增字段保存。

`samples` 与 LSPosed 的 `samples` 表字段对应（见 [validation/data.ts](src/validation/data.ts)）：

| 字段 | 格式与单位 |
| --- | --- |
| `bucket` | 必填，正整数 Unix 毫秒，必须整分钟对齐 |
| `captured_at` | 必填，正整数 Unix 毫秒，不早于 `bucket` |
| `status` | 必填，`ok / partial / disconnected / hook_unavailable / delayed` |
| `device_key` | 字符串或 `null`，允许未识别设备时为空字符串 |
| `bpm / steps / battery` | 心率大于 10 且不超过 250；累计步数非负整数；电量 0–100 |
| `charging / sleeping / connected / sleep_finished` | `0 / 1 / null`；不推断缺失的睡眠状态 |
| `bpm_at / steps_at / battery_at / charging_at / sleeping_at / sleep_observed_at` | Unix 毫秒 |
| `sleep_start / sleep_end` | Unix 秒，起止顺序有效 |
| `phone_latitude / phone_longitude` | WGS84 纬度／经度，范围 ±90／±180 |
| `phone_location_accuracy / phone_location_age_ms` | 非负米数／非负整数毫秒 |
| `phone_location_at / phone_foreground_at / phone_foreground_event_at` | Unix 毫秒 |
| `phone_location_provider / phone_location_status` | 来源／状态字符串 |
| `phone_foreground_package / phone_foreground_label / phone_foreground_status` | 包名／名称／状态字符串 |
| `phone_location_mock / phone_screen_interactive / phone_screen_locked` | `0 / 1 / null` |

除必填项外，省略或明确 `null` 的字段保存为 SQL `NULL`；数值不做字符串转换，不补零或沿用旧值。字符串最长 512 字符，`device_key` 最长 256。时间戳与整数必须在 JavaScript 安全整数范围内。历史补传没有时效限制。

`sleep_reports` 每条必须包含 `device_key`（非空）、`bed`、`end`、`finished`、`bytes`、`first_seen`、`last_seen`。`bed/end` 为正整数 Unix 秒，`first_seen/last_seen` 为正整数 Unix 毫秒；`end >= bed`、`last_seen >= first_seen`，`finished` 为 0 或 1，`bytes` 为非负整数。Android 本地 `id` 忽略，由服务器生成自己的 ID。

整批先校验，然后在一个 SQLite 事务中写入两张表；任一校验或写入失败，整批不保存。分钟记录按 `(collector_id, bucket)` 去重，首条记录保留，重复记录计入 `duplicates`。睡眠片段按 `(collector_id, device_key, bed, end, finished, bytes)` 去重，合并最早 `first_seen` 和最晚 `last_seen`；`sleep_reports.received` 为本批处理数量，不代表新增数量。

## 查询和响应

HTTP 查询与 Socket.IO 查询使用相同条件和数据层，均需鉴权：

| HTTP 接口 | 功能 |
| --- | --- |
| `GET /` | 服务状态 |
| `GET /api/samples` | 分钟记录 |
| `GET /api/sleep-reports` | 睡眠片段 |

查询条件：`collector_id` 必填，`device_key` 可选；`from/to` 是包含边界的 Unix 毫秒，分别筛选分钟 `bucket` 或片段 `first_seen`；`limit` 默认 100、最大 500；`after` 为上一页的 `next_after`。按游标升序分页，分钟游标为 `bucket`，睡眠片段游标为服务端 `id`；无下一页返回 `next_after: null`。翻页时保持其他条件不变。实时补传或片段更新后，需要重新查询相关时间范围，不把分页当成变更订阅。

成功响应统一为 `{ok: true, data: ...}`；错误为 `{ok: false, error: {code, message}}`。业务错误码为 `UNAUTHORIZED`、`INVALID_REQUEST`、`NOT_FOUND`、`INTERNAL_ERROR`、`ACK_REQUIRED`。HTTP 对应 401、400、404、500；Socket.IO 拒绝连接时产生 `connect_error`，业务错误通过 ack 返回。底层传输格式错误和传输大小限制由 Socket.IO 引擎处理。

## 日志与存储

日志通过 Pino 输出到标准输出，每行一个 JSON，包含 ISO 时间、级别和服务名。请求日志包含服务端生成的 `requestId`（响应头 `x-request-id`）、方法、路径、状态码与耗时；不记录查询参数、请求头或健康数据正文。日志可通过进程管理器收集或重定向到文件。内部错误仅记录分类，对外返回统一错误。

数据库使用 WAL、`synchronous=FULL`、参数化 SQL 与 schema 版本迁移。数据库和 `.env` 已加入 Git 忽略规则。备份运行中的库时使用 SQLite backup 工具；仅复制主文件会遗漏 WAL 中的数据。服务收到 SIGINT/SIGTERM 后关闭 Socket.IO、停止监听并关闭 SQLite。针对 Bun 1.3.x 的 [stop Promise 问题](https://github.com/oven-sh/bun/issues/36223)，关闭流程发起强制停止后不等待该 Promise，避免退出挂住；测试覆盖同端口重启和数据读回。

## 验证

```sh
bun test
bun run typecheck
bun run start
```

测试使用临时 SQLite 数据库和本机随机端口，不接触正式数据。覆盖日志脱敏、全路径鉴权、真实 Socket.IO WebSocket／轮询／升级、非法数据与超大消息、重试去重、空值与字段读回、查询分页、整批回滚、断线重连及同端口重启。当前插件没有上传实现，因此尚未验证真实 Android 上传联调。
