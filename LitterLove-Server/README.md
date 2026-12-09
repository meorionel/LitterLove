# LitterLove Server

接收采集端通过原生 WebSocket 或 Socket.IO 上传的健康与手机状态数据，保存至 SQLite，并提供查询接口。LSPosed 插件使用 `/ws`，收到有效数据后控制台打印 `data.received`，包含采集端标识、分钟记录、睡眠片段与入库结果。

## 部署

### 环境要求

- Bun 1.3.13 或更高版本。
- 可持久保存数据的目录，运行账户需有读写权限。
- 对外提供服务时，使用支持 WebSocket 升级和 HTTP 长轮询的 HTTPS 反向代理。

### 安装与启动

1. 进入 `LitterLove-Server` 目录，执行 `bun install --frozen-lockfile` 安装依赖。
2. 将 `.env.example` 复制为 `.env`。
3. 按需修改监听地址、端口和数据库路径。
4. 执行 `bun run start` 启动服务。首次启动时，服务器自动生成 API Key、保存到 SQLite，并在标准输出打印 `API Key (first startup):` 后跟密钥；请保存此密钥供客户端使用。长期运行时，通过进程管理器配置自动重启与开机启动。
5. 配置反向代理，将 HTTP 接口、`/ws` 与 `/socket.io/` 转发至同一个服务实例，保留鉴权请求头并支持 WebSocket 升级。`wss://` 由 HTTPS 反向代理终止 TLS。
6. 携带 API Key 请求 `GET /`，确认服务返回成功状态。

所有启动命令均应在 `LitterLove-Server` 目录执行。容器部署时，将数据库所在目录挂载为持久卷。

### 一键 SSH 部署（PM2）

服务器需预先安装 Bun（1.3.13 或更高版本）、Node.js 和 PM2，并确保部署用户能通过 SSH 登录、能写入部署目录。本机需有 `bash`、`ssh` 和 `rsync`。脚本不会配置 Nginx。

```bash
cd LitterLove-Server
cp .deploy.env.example .deploy.env
# 编辑 .deploy.env 中的服务器 IP、用户和部署目录
# 编辑 .env 中的 HOST、PORT、DATABASE_PATH 等服务端配置
./deploy.sh
```

如需使用其他部署配置文件，可执行 `DEPLOY_CONFIG_FILE=/path/to/config ./deploy.sh`。`.deploy.env` 支持以下变量：

| 变量 | 说明 |
| --- | --- |
| `DEPLOY_HOST` | 必填，服务器 IP 或主机名 |
| `DEPLOY_USER` | 必填，SSH 登录用户，也是 PM2 运行用户 |
| `DEPLOY_DIR` | 必填，服务器上的绝对部署目录，不能是 `/` |
| `DEPLOY_PORT` | SSH 端口，默认 `22` |
| `DEPLOY_SSH_KEY` | 可选，SSH 私钥路径；省略时使用 SSH 默认身份 |
| `DEPLOY_PM2_NAME` | PM2 进程名，默认 `litterlove-server` |
| `DEPLOY_APP_ENV_FILE` | 要上传的服务端环境变量文件，默认本目录的 `.env` |

每次部署只同步 `src/`、`package.json`、`bun.lock` 和指定的服务端环境变量文件。脚本在服务器执行 `bun install --frozen-lockfile --production`，然后启动或重启 PM2 进程并执行 `pm2 save`。服务器上的 `data/` 和其他文件不会被同步或删除。使用默认相对数据库路径时，数据库保存在部署目录的 `data/` 中；如使用自定义路径，请确保该路径持久且部署用户可写。

首次部署后，要让 PM2 在服务器重启时自动恢复进程，需在服务器上以同一部署用户执行一次 `pm2 startup`，按它打印的命令完成系统服务安装，然后执行 `pm2 save`。首次启动生成的 API Key 可通过服务器上的 `pm2 logs litterlove-server` 查看（自定义进程名时替换名称）；日志含明文密钥，请限制访问权限。

如果部署时报 `Permission denied (password)`，仅在本机配置私钥还不够，需将对应公钥加入服务器上 `DEPLOY_USER` 用户的 `~/.ssh/authorized_keys`，并确保 SSH 服务允许公钥认证。脚本指定 `DEPLOY_SSH_KEY` 时会只尝试该密钥，并在认证失败时停止，不会传输文件。

### 配置项

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 监听地址；仅供本机代理访问时可设为 `127.0.0.1` |
| `PORT` | `3000` | 监听端口，范围 1–65535 |
| `DATABASE_PATH` | `./data/litterlove.sqlite` | 相对启动目录或绝对路径，父目录自动创建 |
| `LOG_LEVEL` | `info` | 支持 `trace`、`debug`、`info`、`warn`、`error`、`fatal`、`silent` |

修改配置后重启服务。API Key 由服务器使用安全随机数生成，为 64 位十六进制字符串，无需配置环境变量；原有的 `API_KEY` 环境变量不再生效。后续启动从同一数据库读取密钥，不重新生成，也不再次打印，即使日志级别为 `silent`，首次生成时仍会打印。

升级已有数据库时会保留健康记录并生成服务端密钥，原先手动配置的密钥不再有效，需要使用首次启动输出的新密钥更新客户端。密钥随数据库一起持久保存，备份时一并保留；使用新的空数据库会生成新密钥。已保存的密钥损坏时服务拒绝启动，不会自动替换。

### 日志、备份与停止

日志输出至标准输出，格式为 `[hh:mm:ss] INFO <text>`，时间使用服务器本地时区，级别以大写显示，例如 `INFO`、`WARN`、`ERROR`。请求标识、路径、状态码和耗时等信息附在正文后，可由进程管理器收集；有效上传成功入库后，`data.received` 会打印经过校验的完整数据（包括健康、坐标、前台应用）；无效上传不打印正文，不记录查询参数、鉴权请求头或 API Key。`LOG_LEVEL` 高于 `info` 时不会打印这些数据。首次生成密钥的提示同样使用此格式，并包含明文密钥，请限制首次启动输出和数据库文件的访问权限。

备份运行中的数据库时使用 SQLite 备份工具；直接复制主文件可能遗漏 WAL 中的数据。也可以正常停止服务后备份数据库目录。恢复时先停止服务，恢复备份并确认目录权限，再重新启动。

通过 SIGINT 或 SIGTERM 正常停止服务。

## 使用方法

1. 为每个采集端生成稳定的 `collector_id` 并持久保存，重连、重启和补传时保持不变。
2. 使用 Socket.IO 4.x 客户端连接 `/socket.io/`，在传输请求头中携带 API Key。
3. 通过 `data:upload` 批量上传分钟记录与睡眠片段，并提供 acknowledgement（ack）回调。
4. 收到 `ok` 为 `true` 的回执后，再将该批数据标记为已上传。超时或断线时可重试同一批数据。
5. 通过 HTTP 或 Socket.IO 查询数据；有下一页时，将 `next_after` 作为下一次请求的 `after`。

当前使用共享密钥：持有 API Key 的客户端可以上传和查询全部采集端的数据。`collector_id` 只区分数据来源，不提供账户权限隔离。

## API 文档

### 鉴权

所有 HTTP 路径和方法、`/ws` 升级请求，以及 Socket.IO 的握手、轮询和升级请求，均要求以下请求头之一：

| 请求头 | 值 |
| --- | --- |
| `Authorization` | `Bearer <API_KEY>` |
| `X-API-Key` | `<API_KEY>` |

同时提供两种凭据时，密钥必须一致。不接受 URL 查询参数中的密钥。

Socket.IO 可以额外提供 `auth.apiKey`，但不能替代请求头；提供时也必须正确。连接后的业务事件同样受鉴权控制。浏览器原生 WebSocket API 无法设置自定义请求头，因此当前连接方式面向能设置传输请求头的原生采集端和 Bun/Node 客户端。

### 响应格式

| 字段 | 说明 |
| --- | --- |
| `ok` | 是否成功 |
| `data` | 成功时返回的业务数据 |
| `error.code` | 失败时返回的错误码 |
| `error.message` | 失败时返回的错误说明 |

Socket.IO 业务结果通过 ack 返回。三个业务事件均必须提供 ack 回调；缺少时服务端发送 `protocol:error`，错误码为 `ACK_REQUIRED`，不执行数据写入。

### HTTP 接口

| 方法与路径 | 请求参数 | 成功时的 `data` |
| --- | --- | --- |
| `GET /` | 无 | `service` 为 `litterlove-server`，`status` 为 `ok` |
| `GET /api/collectors` | 无 | `items`：采集端 ID、最近分钟记录的设备标识与采样时间、当前上传连接状态 |
| `GET /api/info/:type` | 可选 `collector_id`、`device_key` | 最新分钟记录中的单个字段及记录来源，见下文 |
| `GET /api/samples` | 查询参数，见下表 | 分钟记录列表 `items` 和分页游标 `next_after` |
| `GET /api/sleep-reports` | 查询参数，见下表 | 睡眠片段列表 `items` 和分页游标 `next_after` |

上传通过 `/ws` 或 Socket.IO 提供，没有 HTTP 上传接口。

`/api/collectors` 列出曾上报分钟记录或睡眠片段的采集端，以及当前已通过握手 ID 或有效上传识别的 WebSocket 连接。`connected` 在连接断开或服务重启后变为 `false`；旧客户端未上传首批数据时无法识别采集端。`last_sample_at` 来自最近分钟记录的采集时间，可能因补传而早于当前时间；只有睡眠片段时为 `null`。此接口不接受查询参数。

### 单项数据查询

`GET /api/info/bpm` 单独查询心率，`GET /api/info/steps` 查询步数，`GET /api/info/battery` 查询电量。`type` 支持下方“分钟记录字段”表中的全部字段名，区分大小写；未知类型返回 HTTP 400（`INVALID_REQUEST`）。请求需携带 API Key。

默认查询所有采集端，可通过 `?collector_id=phone-a&device_key=band-a` 精确筛选，两个条件均可单独使用。不接受其他查询参数。

按 `bucket`、`captured_at` 从新到旧选取一条记录；两者相同时选取最后入库的记录。历史补传不会覆盖时间更新的记录。仅返回指定字段和来源信息，例如：

```json
{"ok":true,"data":{"type":"bpm","value":72,"collector_id":"phone-a","device_key":"band-a","bucket":1800000000000,"captured_at":1800000020000}}
```

`bucket` 和 `captured_at` 是记录的分钟时间和采集时间，单位为 Unix 毫秒；需要读数本身的观测时间时可单独查询对应的 `*_at` 字段。最新记录的目标字段为空时 `value` 为 `null`，不回退至旧记录，数值 `0` 正常返回。没有匹配记录时返回 `{"ok":true,"data":null}`。

### 原生 WebSocket（LSPosed 使用）

连接 `ws://<host>:3000/ws` 或反向代理提供的 `wss://<host>/ws`，升级请求携带 `X-API-Key`。建议同时携带 `X-Collector-ID`，服务端可在连接建立后立即显示在线状态；未携带时仍可上传，首次成功上传后才会识别在线采集端。这与 `/socket.io/` 是两个不同协议的入口，原生 WebSocket 客户端不能直接连接 Socket.IO 路径。

每个文本消息直接发送下方的上传批次 JSON，无需事件名或 Socket.IO 包装。服务端校验并提交 SQLite 后，发送一个 JSON 回执，例如：

```json
{"ok":true,"data":{"samples":{"received":1,"inserted":1,"duplicates":0},"sleep_reports":{"received":0}}}
```

失败时返回 `{"ok":false,"error":{"code":"INVALID_REQUEST","message":"Invalid request data"}}`，错误格式与现有接口相同。二进制消息或非法 JSON 返回 `INVALID_REQUEST`，连接保持可用；超大消息会断开连接。

客户端每次只保留一个等待回执的批次；收到成功回执后再标记已上传，断线或回执超时则重新发送同一批数据，依靠已有去重规则避免重复入库。未携带密钥或密钥无效时升级返回 HTTP 401；正确鉴权但未请求升级时返回 HTTP 426。此入口只提供上报，查询继续使用 HTTP 或 Socket.IO。

### Socket.IO 事件

连接路径为 `/socket.io/`，协议版本为 1，使用 Socket.IO 4.x 客户端，支持 WebSocket、HTTP 长轮询及连接升级。

| 事件 | 请求内容 | 成功时的 `data` |
| --- | --- | --- |
| `data:upload` | 上传批次，见下表 | `samples.received`、`samples.inserted`、`samples.duplicates`、`sleep_reports.received` |
| `samples:list` | 查询条件对象 | 分钟记录列表 `items` 和分页游标 `next_after` |
| `sleep-reports:list` | 查询条件对象 | 睡眠片段列表 `items` 和分页游标 `next_after` |

### 上传批次

| 字段 | 必填 | 类型与限制 |
| --- | --- | --- |
| `version` | 是 | 整数，固定为 1 |
| `collector_id` | 是 | 非空字符串，去除首尾空白后最多 128 字符 |
| `samples` | 否 | 分钟记录数组，最多 500 条，省略时为空数组 |
| `sleep_reports` | 否 | 睡眠片段数组，最多 500 条，省略时为空数组 |

两个数组不能同时为空。单个传输消息最多 1,000,000 字节，超限会断开连接。顶层未知字段会被拒绝；记录内的未知字段会被忽略。

整批先校验再保存，任一记录校验或写入失败，整批不保存。成功回执表示数据已提交。历史补传没有时效限制。

分钟记录以 `collector_id` 和 `bucket` 去重，保留首条记录。回执中的 `received` 为本批分钟记录数，`inserted` 为新增数，`duplicates` 为重复数。

睡眠片段以 `collector_id`、`device_key`、`bed`、`end`、`finished`、`bytes` 去重，合并最早的 `first_seen` 和最晚的 `last_seen`。`sleep_reports.received` 为本批处理数，不代表新增数。客户端本地片段 `id` 不会作为服务端 ID 保存。

### 分钟记录字段

| 字段 | 必填 | 类型、单位与限制 |
| --- | --- | --- |
| `bucket` | 是 | 正整数 Unix 毫秒，必须整分钟对齐 |
| `captured_at` | 是 | 正整数 Unix 毫秒，不早于 `bucket` |
| `status` | 是 | `ok`、`partial`、`disconnected`、`hook_unavailable` 或 `delayed` |
| `device_key` | 否 | 设备标识，最多 256 字符，允许空字符串或 `null` |
| `bpm` | 否 | 心率，大于 10 且不超过 250 |
| `steps` | 否 | 累计步数，非负整数 |
| `battery` | 否 | 电量，范围 0–100 |
| `charging`、`sleeping`、`connected` | 否 | 0、1 或 `null` |
| `bpm_at`、`steps_at`、`battery_at`、`charging_at`、`sleeping_at` | 否 | 对应读数的正整数 Unix 毫秒时间戳 |
| `sleep_start`、`sleep_end` | 否 | 正整数 Unix 秒；同时提供时结束时间不得早于开始时间 |
| `sleep_finished` | 否 | 0、1 或 `null` |
| `sleep_observed_at` | 否 | 正整数 Unix 毫秒 |
| `phone_latitude` | 否 | WGS84 纬度，范围 −90 至 90 |
| `phone_longitude` | 否 | WGS84 经度，范围 −180 至 180 |
| `phone_location_accuracy` | 否 | 定位精度，非负数，单位为米 |
| `phone_location_age_ms` | 否 | 定位年龄，非负整数毫秒 |
| `phone_location_at` | 否 | 定位时间，正整数 Unix 毫秒 |
| `phone_location_provider`、`phone_location_status` | 否 | 定位来源与状态字符串 |
| `phone_foreground_package`、`phone_foreground_label`、`phone_foreground_status` | 否 | 前台应用包名、名称与状态字符串 |
| `phone_foreground_at`、`phone_foreground_event_at` | 否 | 正整数 Unix 毫秒 |
| `phone_location_mock`、`phone_screen_interactive`、`phone_screen_locked` | 否 | 0、1 或 `null` |

可选字段省略或传入 `null` 时保存为空值，不补零、不沿用旧读数，也不根据睡眠片段推断睡眠状态。除设备标识外，字符串最多 512 字符。数值字段不接受数字字符串；所有数值必须有限，整数不得超过 JavaScript 安全整数范围。

查询返回的分钟记录包含上述字段和 `collector_id`。

### 睡眠片段字段

| 字段 | 必填 | 类型、单位与限制 |
| --- | --- | --- |
| `device_key` | 是 | 非空字符串，最多 256 字符 |
| `bed` | 是 | 开始时间，正整数 Unix 秒 |
| `end` | 是 | 结束时间，正整数 Unix 秒，不早于 `bed` |
| `finished` | 是 | 完成标记，0 或 1 |
| `bytes` | 是 | 原始片段字节数，非负安全整数 |
| `first_seen` | 是 | 首次观测时间，正整数 Unix 毫秒 |
| `last_seen` | 是 | 最后观测时间，正整数 Unix 毫秒，不早于 `first_seen` |

查询返回的睡眠片段包含上述字段、`collector_id` 和服务端生成的 `id`。

### 查询条件与分页

HTTP 接口通过 URL 查询参数传递条件，Socket.IO 事件通过对象传递相同字段。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `collector_id` | 否 | 留空查询所有采集端；填写时去除首尾空白后为 1–128 字符 |
| `device_key` | 否 | 精确筛选设备，最多 256 字符 |
| `from` | 否 | 起始时间，包含边界，非负安全整数 Unix 毫秒 |
| `to` | 否 | 结束时间，包含边界，不早于 `from` |
| `after` | 否 | 上一页返回的非负整数游标 |
| `limit` | 否 | 每页条数，默认 100，范围 1–500 |

分钟记录的时间筛选字段为 `bucket`；指定 `collector_id` 时升序游标为 `bucket`，不指定时按 SQLite 唯一记录游标升序分页（可覆盖同一分钟的多个采集端，不保证按时间排序）；睡眠片段按 `first_seen` 筛选时间，按服务端 `id` 升序分页。未知查询字段会被拒绝。

响应的 `items` 为记录数组；存在下一页时，`next_after` 为本页最后一条记录的游标，否则为 `null`。翻页时保持其他查询条件不变。查询无匹配记录时返回空数组。

实时补传或睡眠片段更新后，需要重新查询对应时间范围；分页接口不提供变更订阅。

### 错误码

| 错误码 | HTTP 状态 | 含义 |
| --- | --- | --- |
| `UNAUTHORIZED` | 401 | 密钥缺失、错误或凭据冲突 |
| `INVALID_REQUEST` | 400 | 字段、格式、范围或批次数量不符合要求 |
| `NOT_FOUND` | 404 | 接口不存在 |
| `INTERNAL_ERROR` | 500 | 服务端处理或存储失败，可稍后重试 |
| `ACK_REQUIRED` | 不适用 | Socket.IO 业务事件缺少 ack 回调 |

Socket.IO 连接被拒绝时，客户端收到 `connect_error`；已连接后的业务错误通过 ack 返回。底层传输格式错误和消息大小限制由 Socket.IO 引擎处理，可能直接断开连接。
