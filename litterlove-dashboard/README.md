# LitterLove Dashboard

基于 Next.js 16、React 19、Tailwind CSS 4 和 shadcn/ui 的中文健康仪表盘，配合 `../LitterLove-Server` 使用。

## 本地运行

需要 Bun 1.3.13 或更高版本。

```sh
bun install --frozen-lockfile
cp .env.example .env.local
bun run dev
```

访问 http://localhost:3001。仪表盘默认使用 **3001** 端口，避免与默认使用 **3000** 端口的 LitterLove-Server 冲突。

首次进入需要填写：

- **服务地址**：首次连接由 `NEXT_PUBLIC_LITTERLOVE_SERVER_URL` 预填，未设置时需手动填写；示例配置为 `http://localhost:3000`。支持 HTTP、HTTPS 与反向代理路径前缀。该地址由 Next.js 服务端访问；容器环境下的 localhost 指向仪表盘容器，请设置容器间可访问的地址。已有浏览器连接配置优先于环境变量。
- **API Key**：从 LitterLove-Server 首次启动日志的 `API Key (first startup):` 后复制。密钥由服务端保存到 SQLite，不会在后续启动时重复打印。
- **设备标识**：可选，填写后按 `device_key` 精确筛选。

仪表盘默认查看所有采集端，无需填写采集端 ID，已有配置中的采集端限制也会自动忽略。保存前会调用健康检查与分钟记录查询验证连接。默认使用 `sessionStorage`，关闭标签页后需要重新配置；开启“记住此连接”后使用 `localStorage`。连接设置中可修改配置或清除两种存储。浏览器存储中的密钥可被同源脚本读取，请仅在可信的个人设备上记住连接。

`NEXT_PUBLIC_LITTERLOVE_SERVER_URL` 会在 `bun run build` 时写入浏览器代码。生产部署请在构建前设置该变量；修改变量后需要重新构建。它只预填地址，API Key 仍由用户输入。

## 页面

| 路径        | 功能                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `/`         | 健康概览：最新心率、累计步数、睡眠汇总、电量、设备状态、最近分钟记录与睡眠片段                                                    |
| `/collectors` | 采集设备：采集端 ID、最近设备与采样时间、当前上传连接状态；每 10 秒刷新 |
| `/api-docs` | 四类 HTTP 接口的参数说明、响应示例、真实请求调试、状态码、耗时、JSON、cURL 与本次调试记录；单项查询支持选择全部分钟记录字段；附原生 WebSocket 和 Socket.IO 协议说明 |
| `/settings` | 验证并更新连接信息，管理密钥保存方式，清除连接                                                                                    |

图表使用 [shadcn/ui Area Chart](https://ui.shadcn.com/charts/area) 的官方 Chart 组件与 Recharts，支持心率、步数和电量切换，以及最近 1 小时、24 小时、7 天时段。

### 实时与汇总口径

- 服务端不提供数据变更订阅，首页通过 **每 10 秒轮询** 更新。后台标签页停止定时查询；可暂停自动更新或手动刷新。请求取消、失败与重试均有相应处理，失败时保留上次成功数据并提示。
- 读取完整分页后再展示汇总，不把默认的前 100 条或单页 500 条当作全部数据。单次查询最多跟随 200 个分页游标，异常游标或超量会明确报错。
- 心率按时间桶计算平均值；步数与电量取时间桶内最新记录。缺失值保留为空，曲线不跨空值连线。
- 心率、累计步数、电量卡片和“此刻的状态”通过 `GET /api/info/:type` 读取最新数据，不受图表所选时段限制；图表、时段平均、最近上报和睡眠汇总继续使用分页历史查询。最新记录为空的字段显示“—”或“暂无数据”，不回退旧读数，数值 0 正常显示；累计步数**不跨记录相加**。未指定设备时，最新记录可能来自任一采集端的设备，建议按需设置设备标识。
- 睡眠时长是与所选时段相交的片段时长，裁剪到时段边界，同一来源与设备的重叠片段合并后再汇总，各来源分别累计。由于服务端按 `first_seen` 筛选睡眠记录，首页会读取截至当前时间的睡眠历史，再按 `bed` / `end` 计算相交区间；大量睡眠历史会增加查询开销。
- 所有日期按浏览器本地时区显示。API 查询参数 `from` / `to`、分钟记录 `bucket` 以及睡眠 `first_seen` / `last_seen` 的单位为 Unix **毫秒**；睡眠 `bed` / `end` 为 Unix **秒**。

### 接口转发

`POST /api/proxy` 是仪表盘内部的请求转发入口，只允许查询 LitterLove-Server 的 `GET /`、`GET /api/collectors`、`GET /api/info/:type`、`GET /api/samples` 和 `GET /api/sleep-reports`。单项接口仅允许已知分钟记录字段名及 `collector_id`、`device_key` 查询参数，不接受时间范围或分页参数。密钥通过 `X-API-Key` 请求头转发，不进入 URL，也不记录到日志。转发不跟随重定向，超时为 10 秒，响应禁止缓存。服务端需更新到支持 `/api/collectors` 和 `/api/info/:type` 的版本。

浏览器不直接访问后端，因此服务端无需添加 CORS。此应用需要 Next.js 服务端运行，不能作为纯静态站点导出。仪表盘允许配置其运行环境可访问的服务地址，部署时应限制仪表盘入口到可信用户，并按需限制服务器网络出口。

原生 WebSocket 与 Socket.IO 均要求握手请求头鉴权，浏览器无法为原生 WebSocket 设置该请求头，因此在线调试仅发送 HTTP 查询；数据上报继续使用原生采集端或 Bun / Node 客户端。

## 生产运行与检查

```sh
bun run test
bun run typecheck
bun run lint
bun run build
bun run start
```

生产服务默认监听 3001 端口。应用使用系统字体，不需要在构建期间下载外部字体。项目保留既有 Next.js Cache Components / Partial Prefetching 设置；需要浏览器恢复配置后才能显示的页面显式设置 `instant = false`。

shadcn/ui 的配置位于 `components.json`，生成的组件位于 `components/ui/`，主题变量位于 `app/globals.css`。新增组件可运行：

```sh
bunx --bun shadcn@latest add <component>
```
