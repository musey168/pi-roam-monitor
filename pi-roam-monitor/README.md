# 监控

Pi Roam 插件（插件名 `musey.monitor`）：把一台 Mac 的本机健康、磁盘空间构成和阿里云百炼 Token Plan（配额、订阅、用量统计、工具用量），收进会话右侧的一个紧凑面板里。各数据源独立采样，任一失败就保留上次的值并标「数据过期」。

![监控面板](screenshots/overview.png)

## 打开方式

在任意 Pi Roam 会话的右侧面板里，点面板标签栏的 **「+」**，在菜单里选 **监控**。它会作为一个侧边标签和「文件」「终端」「更改」排在一起，不是独立的 App，切换应用里不会出现。

面板只在打开（显示）时采样：服务端在页面持有 `Monitor` 对象时，本机每 10 秒采一次、Token Plan 配额与用量每 5 分钟采一次、磁盘空间构成每 15 分钟采一次（结果缓存 15 分钟，重新打开面板不会重跑）；切到别的标签、关掉面板就不再采样（持有释放约 30 秒后停止）。数据不落盘。

## 功能

### 本机（每 10 秒）
- 主机名、macOS 版本、运行时间（小字紧凑排列）。
- CPU 使用率（进度条 + 数值 + 核数）。
- 内存（进度条 + 已用/总量 + 百分比）。
- GPU 活跃度与功耗。
- **磁盘**：按 macOS「储存空间」的样式显示启动磁盘——卷名、已使用/总容量、分段条（文稿 / 应用程序 / 开发者 / 废纸篓 / 系统数据 / macOS / 可用空间）与图例。容量与 macOS 卷大小取自 `diskutil apfs list`；文稿是主目录除 `Library`、`Applications`、`.Trash` 外的 `du` 合计，应用程序是 `/Applications` 与 `~/Applications`，开发者是 `~/Library/Developer`，废纸篓是 `~/.Trash`，系统数据是已用空间减去以上几类后的余量。

### 阿里云 Token Plan（合并为一块，每 5 分钟，带刷新按钮）
标题栏的刷新按钮会立即重采配额与用量。内容自上而下：
- **配额**：`bl usage token-plan --output json` 的本月已用百分比与进度条、重置时间。
- **订阅信息**：套餐档位（如 `pro`）、到期时间、剩余天数、是否自动续费。
- **用量统计**（控制台「用量详情」同款 console gateway 接口，复用 `bl` 的登录）：
  - 时间范围切换：近 7 天 / 近 30 天 / 本月 / 自定义日期；
  - 模型筛选：全部模型 / 指定模型；
  - 总 Token 数、缓存命中率（缓存 / 总输入 token），以及输入 / 输出 / 缓存输入 / 未缓存输入 / 图片 Token 的数字拆分；
  - 图表：按天 / 按小时，柱状图（堆叠 / 分组）或折线图，展示缓存输入 / 未缓存输入 / 输出；
  - 调用统计：调用次数、成功率、失败次数、平均耗时；
  - **工具用量**：最近 5 小时总次数与按小时堆叠柱图（代码解释器、图搜图、文搜图、网页抓取、网页搜索）。
- 控制台会话过期时自动通过 `bl` 续期并立即重试一次；失败保留上次值并标「数据过期」。

### 整体状态与阈值
面板顶部一条整体状态，取本机和 Token Plan 里最差的一级；任一数据源出错时至少为「警告」，并在对应块里显示「数据过期」及上次成功时间。

| 项目 | 警告（>） | 严重（>） |
| --- | --- | --- |
| CPU 使用率、内存使用率 | 85% | 95% |
| 磁盘使用率 | 90% | 95% |
| Token Plan 本月已用 | 85% | 95% |

阈值常量在 `health.ts`（`USAGE_WARN`、`USAGE_CRITICAL`、`DISK_WARN`、`DISK_CRITICAL`、`QUOTA_WARN`、`QUOTA_CRITICAL`）。

## 安装

要求：Pi Roam 1.10+（开发测试用 1.11.0）、Node ≥ 26.15.1、macOS。

```sh
# 1. 把插件合集装进 Pi（在 Pi Roam 的 Plugins 页添加仓库地址，或用命令行）
pi-roam plugin install git:github.com/musey168/pi-roam-plugins

# 2. 装依赖（Pi Roam 不会替你跑 npm）——在仓库目录里：
npm install --ignore-scripts

# 3. 让 Pi 应用/重启一次，页面加载新插件
```

只想要监控插件时，在 Plugins 页只启用它即可（合集里的另外两个是 Intelligent UI 和 T3 Thread）。本机开发时也可以直接装目录：`pi-roam plugin install /path/to/pi-roam-plugins`。

### 可选依赖（没有也能用，对应位置显示无数据）
- **GPU**：跑 `sudo -n /usr/bin/powermetrics`，需要一条免密 sudoers 规则（换成你的用户名）：
  ```sh
  echo '<user> ALL=(root) NOPASSWD: /usr/bin/powermetrics' | sudo tee /etc/sudoers.d/pi-monitor-powermetrics
  sudo chmod 440 /etc/sudoers.d/pi-monitor-powermetrics
  ```
- **阿里云 Token Plan**：装好阿里巴巴百炼 CLI `bl` 并完成 Console 授权：
  ```sh
  bl auth login --oauth --config token-plan
  ```
  插件会从 `~/.nvm/versions/node/*/bin/bl` 找，找不到再用 PATH 里的 `bl`。用量统计与订阅信息直接调用控制台网关接口（复用 `~/.bailian` 的登录）。磁盘空间构成使用 macOS 自带的 `diskutil` 与 `du`；`~/.Trash` 在未给 Pi 完全磁盘访问权限时会被系统拒绝，显示为 0。

## 数据与隐私

只读：不改任何系统设置，不保存凭据（用量统计只读取 `bl` 自己保存的 `~/.bailian` 登录），不落盘历史（趋势数据只在内存里）。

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

MIT © 2026 musey。见仓库根目录的 [LICENSE](../LICENSE)。
