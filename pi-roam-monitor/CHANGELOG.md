## [Unreleased]

### Fixed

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
