## [Unreleased]

### Added

- 阿里云 Token Plan 用量统计块：近 7 天总 Token 数、缓存命中率（缓存/总输入 token）、每日堆叠柱图（缓存输入 / 未缓存输入 / 输出），以及最近 5 小时工具用量（总次数 + 按小时堆叠柱图，代码解释器、图搜图、文搜图、网页抓取、网页搜索）。数据取自控制台「用量详情」用的 console gateway 接口（`getModelStatistic`、`getModelMonitorDataWithOss`），复用 `bl` 的登录；会话过期时通过 `bl` 自动续期并重试，失败仍保留上次值并标「数据过期」（`usage.ts`、`server.ts`、`monitor-pane.tsx`）。

### Fixed

- 阿里云控制台会话过期时自动续期：阿里云的 Console 会话约 24 小时到期，`bl usage token-plan` 第一次遇到会报「Console session is not logged in or has expired.」，下一次调用才会用 OAuth 会话续上（`bl` 自己的提示就是重新执行命令）。现在采样遇到这个错误会立刻重试一次，不再让面板挂着「数据过期」等下一个 5 分钟周期；两次都失败才报错并说明自动续期失败（`proc.ts` 的 `isExpiredConsoleSession`、`withConsoleRenewal`，`server.ts` 的 `sampleTokenPlan`）。
- Token Plan 采样失败时，面板显示 `bl` 真正的错误（如 Console 登录过期，并附 `bl auth login --oauth` 提示），不再把 Node 的 `[UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental` 警告当成错误信息（`proc.ts` 的 `stderrDetail`）。

### Changed

- 界面改为 Pi Roam 会话右侧面板的侧边标签（`SessionParts` 的 `sidePart` 注册，标题「监控」，`MonitoringIcon`），不再是独立 App；切换应用里不再出现旧 app。
- 面板重做为窄栏紧凑布局：顶部整体健康与各块更新时间，下面「本机」和「阿里云 Token Plan」两块，随侧栏宽度自适应（拖宽后测量项与磁盘分两列）。
- 数据只在面板显示时采样（持有 `Monitor` 对象时本机 10 秒、Token Plan 5 分钟），失败仍保留上次值并标「数据过期」。

### Removed

- 全部 Codex 相关内容：工作树、最近会话、排队待办、任务看板、今日汇总；删掉 `codex-collector.ts` 及其解析、契约、文案与测试。

## [0.1.0]

### Added

- First version.

### Changed

- 从计数器脚手架改为监控插件：本机传感器（CPU / 内存 / 磁盘 / 网络 / GPU / 一小时趋势）、Codex 作业与任务看板（会话 / goals / 队列 / 工作树）、阿里云 Token Plan 用量，三块在同一页展示。
