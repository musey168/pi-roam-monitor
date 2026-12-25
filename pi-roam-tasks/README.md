# 任务清单

会话里的协作任务清单：给 agent 的 `task_list` 工具、清爽的中文侧边面板，压缩上下文后自动带摘要。

## 来源

基于 [powerpack.tasks](https://github.com/shariqriazz/pi-roam-power-pack/tree/main/plugins/tasks)（MIT，作者 Shariq Riaz）改写：保留 `task_list` 工具、kind 工具、服务端不变量和压缩摘要，界面换成自写的简洁中文面板（状态圆点、优先级小点、顶部计数，去掉占位的成排按钮）。

## 功能

- **`task_list` 工具**：直接给模型用——省略 `tasks` 读取，传 `tasks`（稳定 id）整体替换本会话清单；待办未清时至少保留一项 `in_progress`。
- **kind 工具**：`musey__tasks__list__make / read / set_status / set_priority`，可指定某份清单。
- **页面**：
  - 会话右侧 **「+」→ 任务** 打开面板：顶部「已完成 n/m · 隐藏已完成 · 清空」，下面一行添加任务，条目左侧圆点点击循环 待办 → 进行中 → 已完成，右侧小点点击循环 高/中/低，× 删除；阻塞项显示橙色标记。
  - 会话顶部显示 `已完成 n/m` 胶囊，点击打开面板。
  - `Cmd+K` →「打开任务」；任务卡片在对话里显示「已更新/已读取任务清单」。
- **压缩保护**：有未完成任务时自动把精简清单附进上下文，完成后不再出现。

## 与 powerpack.tasks 的关系

两者插件名不同（`musey.tasks` vs `powerpack.tasks`），不要同时启用。启用本插件时把 `powerpack.tasks` 关掉；它的旧清单数据仍在原 kind 下不会丢失，但本插件看不到。
