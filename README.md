# Pi Roam Plugins

A small collection of independent plugins for [Pi Roam](https://pi.dev/roam): local Mac & Aliyun Token Plan monitoring, interactive UI cards, and a cross-project session inbox. Install the repository once; each plugin can be enabled or disabled on its own in **Plugins**. [中文说明](#中文说明)

## [监控 · Monitor](./pi-roam-monitor/) · `musey.monitor`

A compact tab in the session's right-hand pane (next to Files, Terminal and Changes): this Mac's health (CPU, load, memory, swap, disks, network, GPU, 1-hour CPU/memory trend) and the AliCloud Bailian Token Plan usage. Thresholds colour the overall health bar; each source samples while the tab is open and keeps its last value on failure.

## [Intelligent UI](./pi-roam-intelligent-ui/) · `xingkaixin.intelligent-ui`

Interactive charts, calculators, comparison tables and checklists right in the conversation. Sliders and choices compute locally and save in the session without another model call; Pi can revise the original card, add diagrams and plot functions.

## [T3 Thread](./pi-roam-t3-thread/) · `xingkaixin.t3-thread`

Switch the Coding sidebar between a cross-project session inbox and the native project tree. Shows what is waiting for you (pending, working, pinned), with snooze / wake-up, settle, archive & restore, and links to GitHub pull requests.

## Install

### In the app

1. As the Pi owner open **Plugins → Add plugin**.
2. Paste `https://github.com/musey168/pi-roam-plugins` and click **Look up**.
3. Check the source and plugin names in the preview, then **Install**, and enable the plugins you want under **Yours**.

### From the CLI

```sh
pi-roam plugin install git:github.com/musey168/pi-roam-plugins
```

Pi Roam does not run `npm` for you: after installing or updating, run `npm install --ignore-scripts` in the repository folder (Node ≥ 26.15.1 is required by `pi-roam plugin check`; the Monitor plugin also needs Node ≥ 26.15.1 to run).

## Versions and updates

Each plugin has its own version in its folder's `plugin.json` and `package.json`. The GitHub source follows the default branch; check for updates in Plugins and update the source to fetch the latest commit.

## 中文说明

**[监控 · Monitor](./pi-roam-monitor/README.md)**：会话右侧面板的一个标签（与「文件」「终端」「更改」同级）。两个模块：本机健康状况（CPU、负载、内存、交换分区、各挂载点磁盘、网络上下行、GPU 活跃度与功耗、最近 1 小时 CPU/内存趋势）和阿里云百炼 Token Plan 本月用量（百分比、进度条、重置时间）。顶部一条整体健康状态，超阈值变色；面板打开时采样，失败保留上次值并标过期。需要 GPU 数据时配置免密 `sudo -n /usr/bin/powermetrics`，Token Plan 需要 `bl auth login --oauth --config token-plan`，详见插件 README。

**[Intelligent UI](./pi-roam-intelligent-ui/README.md)**：让 Pi 在回答里直接给出可操作的卡片——图表、计算器、对比表、勾选清单。滑块和选项在本地实时联动，选择保存在当前会话里，不会再次调用模型；Pi 还可以在原卡片上补充示意图和函数曲线。启用后会为主对话提供 `intelligent_ui` 工具和一段使用提示。

**[T3 Thread](./pi-roam-t3-thread/README.md)**：把 Coding 侧栏在「会话」和「项目」之间切换——「会话」视图跨项目汇总待处理（完成、失败、在问你）、进行中、已置顶的会话，支持打盹/定时唤醒、标记完成、归档与恢复，以及显示会话关联的 GitHub PR 链接；「项目」视图保留 Pi Roam 原生项目树。

### 来源与许可

- 本仓库的「监控」插件：MIT © 2026 musey。
- **Intelligent UI** 与 **T3 Thread** 的代码复用自 [xingkaixin/pi-roam-plugins](https://github.com/xingkaixin/pi-roam-plugins)（MIT © 2026 xingkaixin，见各自目录下的 `LICENSE`）。这里只收录这两个插件；原仓库的 **Theme & Fonts**（GitHub Light / GitHub Dark 配色）和 **IME Fix** 没有收录。插件名仍保留 `xingkaixin.intelligent-ui` / `xingkaixin.t3-thread`，请不要同时从两个仓库安装同名插件。

## Development

```sh
export PATH=$HOME/.nvm/versions/node/v26.15.1/bin:$PATH
npm install --ignore-scripts
npm test                       # 三个插件的测试
cd pi-roam-monitor && npm run format && npm run check && npm test && npm run test:page
cd ../pi-roam-intelligent-ui && npm run check && npm test
cd ../pi-roam-t3-thread && npm run check && npm test
```

## License

MIT © 2026 musey; see [LICENSE](LICENSE). Intelligent UI and T3 Thread: MIT © 2026 xingkaixin, see their `LICENSE` files.
