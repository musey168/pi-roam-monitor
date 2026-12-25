# pi-roam-plugins

musey 的 Pi Roam 插件合集：六个独立插件，安装一次、按需启用/停用。

![Intelligent UI 交互卡片（左）与监控面板（右）](screenshots/intelligent-ui-demo.png)

截图：左侧是 Intelligent UI 的交互卡片（滑块、开关、指标、函数曲线、示意图），右侧是监控面板。

## 插件列表

| 目录 | 插件名 | 名称 | 作用 |
| --- | --- | --- | --- |
| [pi-roam-monitor](./pi-roam-monitor/) | `musey.monitor` | 监控 | 会话右侧面板的本机健康 + 阿里云百炼 Token Plan 用量 |
| [pi-roam-intelligent-ui](./pi-roam-intelligent-ui/) | `xingkaixin.intelligent-ui` | Intelligent UI | 对话内可交互的图表、计算器、对比表、勾选清单 |
| [pi-roam-t3-thread](./pi-roam-t3-thread/) | `xingkaixin.t3-thread` | T3 Thread | 侧栏「会话 / 项目」切换：跨项目会话收件箱 |
| [pi-roam-pstack](./pi-roam-pstack/) | `musey.pstack` | pstack 路由 | 常驻提示段：非平凡编程任务先读并遵循 pstack 的 `poteto-mode` 技能（替代 Cursor Custom Mode） |
| [pi-roam-zh](./pi-roam-zh/) | `musey.zh` | 中文语言包 | 已装社区插件（Automations 等）的界面简体中文翻译 |
| [pi-roam-tasks](./pi-roam-tasks/) | `musey.tasks` | 任务清单 | 会话协作任务清单：`task_list` 工具 + 清爽中文侧边面板（基于 powerpack.tasks 改写） |

## 环境要求

- Pi Roam 1.10+（开发与测试基于运行环境 1.10.0、npm 版 1.11.0）
- Node.js ≥ 26.15.1（`pi-roam plugin check` 与监控插件需要；开发测试用 `$HOME/.nvm/versions/node/v26.15.1/bin`）
- macOS（监控插件的本机数据来自 macOS 命令）

## 安装

### 应用内

1. 用 Pi 所有者账号打开 **Plugins → Add plugin**。
2. 填入 `https://github.com/musey168/pi-roam-plugins`，点 **Look up**。
3. 在预览里核对来源和插件名，点 **Install**。
4. 在 **Yours** 下按需启用插件。

### 命令行

```sh
pi-roam plugin install git:github.com/musey168/pi-roam-plugins
# Pi Roam 不会替你跑 npm：在仓库目录执行
npm install --ignore-scripts
```

只想要其中某个插件时，在 Plugins 页只启用它即可。更新：在 Plugins 里对来源点更新拉到最新提交，再执行一次 `npm install --ignore-scripts`。

## 使用

### 监控（`musey.monitor`）

- 入口：任意会话右侧面板标签栏的 **「+」→ 监控**（与「文件」「终端」「更改」同级）。
- 本机：主机名、macOS 版本、运行时间、内网 IP、CPU、Load、内存（进度条）、交换分区、磁盘（进度条）、网络、GPU、最近 1 小时 CPU/内存趋势。
- 阿里云 Token Plan：本月已用（进度条）、重置时间、配额数据。
- 面板可见时采样（本机 10 秒、Token Plan 5 分钟）；失败保留上次值并标「数据过期」；顶部整体健康状态按阈值变色。
- 可选依赖：GPU 需要免密 `sudo -n /usr/bin/powermetrics`；Token Plan 需要 `bl auth login --oauth --config token-plan`。详见 [插件 README](./pi-roam-monitor/README.md)。

### Intelligent UI（`xingkaixin.intelligent-ui`）

- 让 Pi 在回答里直接画可交互卡片（滑块、选项、图表、对比表、清单），本地实时联动，选择保存在当前会话，不再调用模型。
- 启用后自动生效（为主对话提供 `intelligent_ui` 工具与提示），无需额外操作。详见 [插件 README](./pi-roam-intelligent-ui/README.md)。

### T3 Thread（`xingkaixin.t3-thread`）

- 侧栏顶部切换 **会话 / 项目**：「会话」跨项目汇总进行中、稍后处理、已处理、已归档的会话；支持打盹/唤醒、标记完成、归档与恢复，以及会话关联的 GitHub PR 链接。
- 启用后自动生效。详见 [插件 README](./pi-roam-t3-thread/README.md)。

### 任务清单（`musey.tasks`）

- 给 agent 的 `task_list` 工具（直接读/替换本会话清单，压缩后仍带摘要），以及中文侧边面板：顶部计数、「隐藏已完成 / 清空」、一行添加，条目用圆点切换状态、小点切换优先级、× 删除。
- 基于 [powerpack.tasks](https://github.com/shariqriazz/pi-roam-power-pack/tree/main/plugins/tasks)（MIT）改写。启用本插件时请关掉 `powerpack.tasks`，两者不要同时开。详见 [插件 README](./pi-roam-tasks/README.md)。

### 中文语言包（`musey.zh`）

- 把已装社区插件里人看到的界面文字翻成简体中文：`superdao.automations`（自动化），以及插件页上社区插件的标题和描述。
- 只翻页面文字；提示词、工具说明、日志保持英文。启用后自动生效，界面语言选「简体中文」或跟随浏览器。详见 [插件 README](./pi-roam-zh/README.md)。

### pstack 路由（`musey.pstack`）

- 给每个会话的提示词加一段 `pstack` 常驻指令：多文件/签名变更、设计取舍、原因不明的 bug、性能问题先读 `~/.config/pi/skills/pstack-pi/skills/poteto-mode/SKILL.md`；小事直接做；用户指令优先。
- 依赖本机装有 pstack for Pi（`musey168/pstack-pi`，软链到 `~/.config/pi/skills/pstack-pi`）且 Global 的 Skills 设置打开「家目录技能」。启用后自动生效。详见 [插件 README](./pi-roam-pstack/README.md)。

## 仓库结构

```text
pi-roam-plugins/
├── package.json            workspaces + chord.plugins
├── LICENSE
├── README.md
├── pi-roam-monitor/        监控插件
├── pi-roam-intelligent-ui/ Intelligent UI 插件
├── pi-roam-t3-thread/      T3 Thread 插件
├── pi-roam-pstack/         pstack 路由插件
├── pi-roam-zh/             中文语言包插件
└── pi-roam-tasks/          任务清单插件（改写自 powerpack.tasks）
```

## 开发与测试

```sh
export PATH=$HOME/.nvm/versions/node/v26.15.1/bin:$PATH
npm install --ignore-scripts
npm test                       # 各插件的测试

cd pi-roam-monitor && npm run format && npm run check && npm test && npm run test:page
cd ../pi-roam-intelligent-ui && npm run check && npm test
cd ../pi-roam-t3-thread && npm run check && npm test
```

## 版本

每个插件独立维护版本，改动某个插件时同步改它的 `plugin.json` 与 `package.json` 的 `version`；未改动的插件保持原版本。

## 来源

- 监控插件、pstack 路由插件、中文语言包：本仓库原创。
- 任务清单：基于 [shariqriazz/pi-roam-power-pack](https://github.com/shariqriazz/pi-roam-power-pack) 的 `tasks` 插件（MIT，版权归原作者 Shariq Riaz）改写 UI 并汉化，插件名为 `musey.tasks`。
- Intelligent UI、T3 Thread：复用自 [xingkaixin/pi-roam-plugins](https://github.com/xingkaixin/pi-roam-plugins)（MIT，版权归原作者 xingkaixin）。本仓库不含原仓库的 Theme & Fonts（GitHub Light / GitHub Dark 配色）与 IME Fix。插件名保留 `xingkaixin.*`，请勿同时从两个仓库安装同名插件。

## License

MIT © 2026 musey。见 [LICENSE](LICENSE)。
