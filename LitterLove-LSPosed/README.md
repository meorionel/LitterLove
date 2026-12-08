# LitterLove-LSPosed

小米运动健康的 LSPosed / NPatch 模块与本机数据查看应用。每分钟发起一次采集，将读数写入模块自己的 SQLite 数据库，以 MD3 风格界面展示当前值、趋势和逐分钟记录。

## 已实现

- 心率、累计步数、电量、充电状态、设备睡眠状态及睡眠片段分别保存；未收到的字段为 `NULL`。
- 1.1.0 增加手机经纬度、定位精度／时间／来源，以及前台应用名称／包名／观测时间；与手环数据保存在同一条分钟记录中。概览显示手机信息，记录页与 CSV 包含新增字段。
- 每分钟查询电量并开启约 20 秒实时读数窗口，随后停止模块自己开启的实时流；收到运动健康已开启实时流的信号时复用它。
- 同时调用运动健康原生 `FitnessSyncer.syncDataAuto` 请求可用健康文件，睡眠片段经过解析 Hook 进入本机数据库。设备什么时候产生片段仍取决于固件。
- 独立 `:collector` 进程中的 `connectedDevice` 前台服务与数据桥，低打扰通知、暂停按钮、开机恢复和打开应用时恢复已启用的采集。采集期间持有 CPU 唤醒锁；暂停后释放。界面进程与采集进程通过 SQLite/WAL 共享状态，不依赖跨进程 SharedPreferences 缓存。
- 分钟时钟、跨进程请求和数据库写入分开执行；Android 14+ 显式请求不延迟控制广播。读数必须落在该次测量窗口内，晚到的请求不会把之后的读数补进更早的分钟；延迟写入会单独标记。
- 概览、趋势、记录、设置四个页面；浅色／深色主题、悬浮胶囊导航、滑动选中指示器、图表点选读数。
- 2 小时／24 小时／7 天趋势。图表按已有记录的时间范围缩放；缺失字段及时间空档不会连线或补零。7 天视图按 10 分钟聚合，心率和电量取均值，步数取累计最大值，二值状态显示该区间是否出现状态 1。
- CSV 导出全部分钟记录；在暂停采集后，可再次确认清空本机记录。
- 1.1.1 常驻通知收起显示心率、步数和电量，展开显示充电、睡眠、坐标及前台应用；每次落库后自动更新。未知字段显示空缺，旧记录标为上次读数，定位缓存单独标记。
- 普通应用不能查询数据库或向数据桥写入。桥接逐次检查调用 UID；控制广播要求模块签名权限。应用通过原生 WebSocket 连接用户配置的 Server。

## WebSocket 上报（1.2.0）

在「设置 → 数据上报 → 服务器连接」的独立页面中查看连接状态，并点击「服务器地址与 API Key」修改配置。可以输入 `ws://192.168.31.105:3000/ws`、`wss://你的域名/ws`，或只输入 `192.168.31.105:3000`（自动补齐 `ws://` 和 `/ws`）。修改后保存即生效，无需重新构建或重启采集；地址留空关闭上报。本次开发 APK 已预填提供的地址和 API Key，设置值优先于构建默认值。

采集开启期间保持原生连接，以 `X-API-Key` 请求头鉴权。分钟记录落库后约 2 秒内发送，包含手环、定位与前台应用字段，并补传本机历史记录和睡眠片段。每批最多 100 条分钟记录与 100 条睡眠片段。收到 Server 成功回执后才持久保存交付标记；20 秒未收到回执或断线会重连重试，退避最长 60 秒。睡眠片段的 `last_seen` 变化也会再次同步。暂停采集会停止上报和重连。

`collector_id` 在本机数据库中生成并持久保存。更换地址或 API Key 会使用独立交付标记，向新的目标重新补传；Server 按既有协议去重。清空本机数据会同时清理交付标记。设置显示连接状态、上次成功时间与错误类型。密钥不进入 WebView 快照、诊断导出或 URL。

「服务器连接」页面显示本机采集端 ID，并可复制；当前 API Key 默认遮盖，可点按显示或复制。密钥仍不进入周期性状态快照。

`ws://` 用于局域网明文连接；`wss://` 使用系统信任的证书并校验服务器域名，Server 端通过 HTTPS 反向代理提供 TLS。协议详见 [Server README](../LitterLove-Server/README.md)。

## 睡眠字段的含义

`sleeping` 只接受设备明确上报的睡眠／清醒字段。设备没有上报时保存 `NULL`、界面显示“状态未知”，不会根据未完成报告推断为正在睡。

睡眠片段另存 `bed`、`end`、`finished`、`first_seen`、`last_seen`。只有明确解析到有效完成字段时才记录；重复处理同组片段只更新 `last_seen`，不会刷新内容首次捕获时间。分钟记录包含当时可用的片段起止时间、完成标记与观测时间。不同设备的片段相互隔离。

此前 9 Pro 过夜测试已经确认：睡眠中能收到未完成片段，但醒来后完成标记可能延迟，夜间也可能存在采集空档。本版保留这一能力边界，没有把它包装成可靠的实时入睡／醒来检测。旧探针日志未自动导入正式数据库。

## 手机坐标与前台应用

在「设置 → 手机数据权限」中授权定位，并进入系统应用权限将位置信息设为「始终允许」；随后允许「使用情况访问权限」。Android 11+ 需要在系统设置中单独授予后台定位，详见 [Android 官方说明](https://developer.android.com/develop/sensors-and-location/location/permissions/background)。只授权大致定位也能采集，但精度会由系统降低。手机定位开关必须开启。

手机信息通过模块自身的原生服务采集，NPatch 仍只需作用域 `com.mi.health`，无需 Root、系统作用域或无障碍权限。定位授权未完成时，已有手环采集仍会继续。

- 每分钟在 20 秒测量窗口请求系统 GPS／网络／融合定位，然后停止请求；没有有效新定位时，最多接受 120 秒内的系统定位缓存，并明确标记 `cached`、保存真实定位时间和年龄。更旧坐标留空，状态为超时。没有填零，也没有 IP 定位；启用上报时手机字段随分钟记录一起上传。
- 经纬度遵循 Android `Location` 坐标约定（WGS84），`phone_latitude` 为纬度、`phone_longitude` 为经度；`phone_location_accuracy` 单位为米，`phone_location_at` 为真实定位 Unix 毫秒，`phone_location_age_ms` 为单调时钟年龄。`phone_location_mock` 标识系统模拟位置。
- 前台应用以 [UsageEvents 的 Activity 恢复／暂停事件](https://developer.android.com/reference/android/app/usage/UsageEvents.Event)判断，记录采样时最近仍处于恢复状态的应用；不是累计使用时长统计。`phone_foreground_at` 是本次观测时间，`phone_foreground_event_at` 是对应恢复事件时间。分屏／画中画存在多个恢复 Activity 时采用最近恢复者，无法保证等于精确窗口焦点。
- 息屏、锁屏、无可判定活动、定位超时或权限未授权均有独立状态；锁屏／息屏时前台包名为空。每分钟只是一次快照，短于间隔的应用切换不保证逐次记录。
- SQLite 从 schema 1 升级到 2，原有健康记录保留，旧记录手机字段为 `NULL`。CSV 新增 `phone_*` 列，原有列不变。

## 安装与使用

1. 安装 `build/LitterLove-LSPosed.apk`。
2. 在 LSPosed 中启用模块，作用域选择 `com.mi.health`。使用 NPatch 时，在已修补的运动健康条目打开“模块作用域”，选择本模块并点“添加”保存。无需重新修补原应用。
3. 重启运动健康，确认手环正常连接。
4. 打开 LitterLove-LSPosed，点击“开始采集”，允许附近设备与通知权限。首条记录通常在约 20 秒后产生，之后按整分钟采集。
5. 允许运动健康和本应用在后台运行。OnePlus / ColorOS 上，分别进入两个应用的“应用详情 → 耗电管理 → 完全允许后台行为”，并确认“允许”；仅加入 Android 电池优化白名单不能代替厂商后台设置。设置页提供两个应用的入口。界面可以关闭，手机可以锁屏。暂停可使用首页按钮、设置开关或通知里的按钮。

每个分钟槽只保存一条记录。测量窗口没有收到的新心率／步数／电量／充电状态不会用上一分钟的值冒充；记录会显示“部分缺失”。如果运动健康被停止或没有加载模块，分钟记录显示“模块未响应”。后台被系统彻底停止、重启未恢复或手环断开时不能保证取得数据；数据空档会保留。设备重启后如运动健康未启动，需要先打开它。

新安装后数据库为空；它会积累之后实际采集的记录。暂停不会删除数据，重新开始也不会清空。导出按钮通过系统文件选择器保存 UTF-8 CSV，时间戳为 Unix 毫秒，睡眠片段起止为 Unix 秒，`NULL` 导出为空单元格。

## 版本与环境

- 模块：1.2.0，包名 `dev.litterlove.lsposed`，legacy Xposed API 82。
- 当前目标：运动健康 3.59.1，手环 9 Pro / 固件 3.1.175。
- 真机环境：NPatch 1.0.7 (741)，Vector API 102，Android 17 / API 37。
- 最低 Android 9 / API 28。传统 Root + LSPosed 通过相同 legacy 入口加载，但尚未在另一台 Root 手机实测；其他运动健康版本需要重新核对类签名。
- 界面采用 APK 内置的离线 WebView 页面；采集、权限、服务、数据库和系统导出由原生 Android 代码完成。无在线 CDN、远程脚本或分析统计；原生采集服务负责向配置的 Server 上报。

## 构建

使用 JDK 17+、Android SDK 35 平台和对应 Build Tools、Xposed API 82 编译期 JAR。没有 Gradle 在线解析依赖：

```sh
JAVA_HOME=/path/to/jdk \
ANDROID_JAR=/path/to/android-sdk/platforms/android-35/android.jar \
ANDROID_BUILD_TOOLS=/path/to/android-sdk/build-tools/35.0.0 \
XPOSED_API_JAR=/path/to/xposed-api-82.jar \
PYTHON=/path/to/python3 \
bash build.sh
```

本工作环境默认使用 `/tmp/litterlove-probe/tools` 的 SDK 缓存及本机 Nix JDK。首次构建会从 Maven Central 下载并校验 Java-WebSocket 1.6.0 与 SLF4J 2.0.13，之后使用 SDK 缓存。构建会运行纯 Java 的采样与地址规则测试、编译资源和代码、D8、zipalign，再签名并验证 APK。

构建默认上报配置读取被忽略的 `reporting.local.json`（`{"url":"ws://服务器:3000/ws","apiKey":"你的密钥"}`），也可用 `REPORT_URL` 和 `REPORT_API_KEY` 覆盖。未配置时默认关闭上报，仍可在应用中配置。密钥配置文件及生成的默认值不会进入 Git；默认值会随 APK 分发。

运行 `bash test-reporting.sh` 可用真实 Java 上报客户端与临时 Bun Server 联调，测试成功入库、断线丢失回执、失败回执重试、更换目标补传及停止连接。该测试仅替换 Android SQLite 存储边界；SQLite 迁移、交付标记持久化与快照排除密钥由 `test-on-device.sh` 中的独立数据库 instrumentation 覆盖，需要已连接的 Android 设备。

首次构建会在本地生成被忽略的 `signing.keystore`。后续更新必须保留同一密钥；这是本项目的本地开发签名。自有签名可通过 `SIGNING_KEYSTORE`、`SIGNING_ALIAS`、`SIGNING_STORE_PASSWORD` 指定。不要将密钥加入版本控制。

## 验证与诊断

2026-12-08 已在上述 NPatch 真机安装 1.0.0，安装包 SHA-256 与交付 APK 一致。应用退到后台后，14:18–14:21 连续四个整分钟均收到心率、步数、电量与充电状态，约在每分钟第 20 秒落库；暂停后服务及唤醒锁释放，恢复后重新采集成功。纯 Java 测试与独立 SQLite 真机测试通过。正式版尚未完成新的过夜验证，不能由这次短时测试推断全天后台可靠性。

1.0.0 证据：[验证报告](evidence/verification-1.0.0.json)、[真实分钟记录 CSV](evidence/final-samples.csv)、[概览截图](evidence/phone-overview.png)、[趋势截图](evidence/phone-trends.png)、[记录截图](evidence/phone-records.png)、[设置截图](evidence/phone-settings.png)。这些诊断文件包含本次测试手机的实际健康读数，未导入虚构记录。

1.1.0 已在同一手机升级安装，保留升级前 151 条记录，设置精确定位／始终允许及使用情况访问权限。真实 GPS 定位、切换至系统设置和桌面、息屏时清空前台包名均已验证；息屏状态也持续取得新定位。坐标新鲜度／应用切换规则测试，以及独立 SQLite 的旧版本迁移、手机字段和 CSV 测试通过。详细见 [1.1.0 验证报告](evidence/verification.json)、[新增字段 CSV](evidence/phone-final-samples.csv)、[手机信息真机截图](evidence/phone-info-native.png)。

`bash test-on-device.sh` 构建并运行签名一致的独立 instrumentation APK。测试数据库和偏好与正式采集完全分开，覆盖 v1 数据迁移、手机字段、真实 SQLite 写入／重启读回、空值、同分钟去重、重复睡眠片段时间、设备隔离、CSV 和清空保护；不会给正式数据库添加测试健康数据。

只读 ADB 诊断入口要求系统 `android.permission.DUMP`，普通应用无法调用。先打开本应用，再执行导出；必须确认广播返回 `result=-1` 和新文件路径后再拉取，避免把被系统延迟的广播误当成导出成功：

```sh
adb shell am start -n dev.litterlove.lsposed/.MainActivity
adb shell am broadcast -n dev.litterlove.lsposed/.SupportReceiver \
  -a dev.litterlove.lsposed.DIAGNOSTICS --es op snapshot
adb pull /sdcard/Android/data/dev.litterlove.lsposed/files/diagnostics/snapshot.json .

# 全量 CSV 的同一导出实现
adb shell am broadcast -n dev.litterlove.lsposed/.SupportReceiver \
  -a dev.litterlove.lsposed.DIAGNOSTICS --es op csv
adb pull /sdcard/Android/data/dev.litterlove.lsposed/files/diagnostics/samples.csv .
```

正式数据库位于模块私有目录的 `databases/litterlove.db`，不是运动健康数据库。`snapshot.json` 包含健康记录，仅在主动诊断导出时生成；需要时可在导出后删除模块外部文件目录中的诊断副本。未导出时不创建这份外部副本。

Android 11+ 的包可见性通过只向运动健康授予一个 `/link` URI 的访问来建立；健康数据库本身不通过该 URI 提供查询，所有 `call()` 仍校验调用 UID。参考 [Android 包可见性说明](https://developer.android.com/training/package-visibility/automatic)。

## 界面参考

参考 [YumeBox](https://github.com/YumeYucca/YumeBox) 的悬浮胶囊导航及选中指示器关系，使用本项目自行实现的 MD3 色彩、排版、圆角与交互，没有复制其业务代码或图片。图表与图标由本地 SVG 绘制。
