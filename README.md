# 监控 · Pi Roam 插件

一个 Pi Roam 插件（插件名 `musey.monitor`）：一页看三块实时数据——这台 Mac 的本机健康、Codex 的作业与任务看板、阿里云百炼 Token Plan 用量。三块各自独立采样，任一失败保留上次的值并标「数据过期」。

![监控页面](screenshots/overview.png)

## 功能

### 本机（这一台 Mac，每 10 秒）
主机名、macOS 版本、运行时间、内网 IP、CPU 使用率与核数、Load（1/5/15）、内存（进度条）、交换分区、各挂载点磁盘（进度条）、网络上下行速率、GPU 活跃度与功耗；最近 1 小时的 CPU / 内存趋势线。

### Codex 作业与任务（每 10 秒）
- **任务看板**：`~/.codex/goals_1.sqlite` 的 `thread_goals`，按 进行中 / 已暂停 / 已阻塞 / 受限 / 已完成 分列，阻塞类标红，显示目标、已用/预算 Token、用时。
- **今日汇总**：今日会话数、今日 Token（输入/输出/缓存）、失败/阻塞数、运行中数量。
- **最近会话**：最近 100 个 rollout 文件（时间、目录、来源、模型、Token、状态、计划进度）。
- **排队待办**：`~/.codex/queue_1.sqlite` 的 `queued_items`。
- **工作树**：最近会话所在仓库的 `git worktree` 列表（路径、分支/HEAD、是否 dirty），按仓库去重。

### 阿里云 Token Plan（每 5 分钟）
`bl usage token-plan --output json`：本月已用百分比（进度条）、重置时间、是否有配额数据。

### 健康与阈值
| 项目 | 警告（>） | 严重（>） |
| --- | --- | --- |
| CPU 使用率、内存使用率 | 85% | 95% |
| 磁盘使用率 | 90% | 95% |
| Token Plan 本月已用 | 85% | 95% |

整体状态取三块里最差的一级；任一数据源出错时至少为「警告」并显示「数据过期」。阈值常量在 `health.ts`（`USAGE_WARN`、`USAGE_CRITICAL`、`DISK_WARN`、`DISK_CRITICAL`、`QUOTA_WARN`、`QUOTA_CRITICAL`）。

## 安装

要求：Pi Roam 1.10+（开发测试用 1.11.0）、Node ≥ 26.15.1、macOS。

```sh
# 1. 把插件装进 Pi（在 Pi Roam 的 Plugins 页添加，或用它的命令行）
pi-roam plugin install git:github.com/musey168/pi-roam-monitor

# 2. 装依赖（Pi Roam 不会替你跑 npm）——在插件目录里：
npm install --ignore-scripts

# 3. 让 Pi 应用/重启一次，页面加载新插件
```

本机开发时也可以直接装目录：`pi-roam plugin install /path/to/pi-roam-monitor`。

### 可选依赖（没有也能用，对应块显示无数据）
- **GPU**：跑 `sudo -n /usr/bin/powermetrics`，需要一条免密 sudoers 规则（换成你的用户名）：
  ```sh
  echo '<user> ALL=(root) NOPASSWD: /usr/bin/powermetrics' | sudo tee /etc/sudoers.d/pi-monitor-powermetrics
  sudo chmod 440 /etc/sudoers.d/pi-monitor-powermetrics
  ```
- **阿里云 Token Plan**：装好阿里巴巴百炼 CLI `bl` 并完成 Console 授权：
  ```sh
  bl auth login --oauth --config token-plan
  ```
  插件会从 `~/.nvm/versions/node/*/bin/bl` 找，找不到再用 PATH 里的 `bl`。
- **Codex**：读 `~/.codex` 下的会话与 sqlite（只读）；没有 Codex 数据就显示空。

## 打开页面

- 在 Pi Roam 里按 **⌘K** → 搜「监控」（Switch app），或从角落按钮的菜单进 **Home**，在应用磁贴里点「监控」。
- 或者直接开地址：`http://127.0.0.1:8799/?app=musey.monitor.app`（端口以本机 Pi 为准）。

页面开着时服务端每 10 秒（Token Plan 5 分钟）推一次快照，页面自动刷新；页面关掉就不采样，不落盘。

## 数据与隐私

只读：不修改 `~/.codex` 任何文件，不保存凭据，不落盘历史（趋势是内存里 1 小时的环形缓冲，重启 Pi 后重新累积）。

## 开发与测试

```sh
export PATH=$HOME/.nvm/versions/node/v26.15.1/bin:$PATH
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

## 许可证

MIT © 2026 musey。见 [LICENSE](LICENSE)。
