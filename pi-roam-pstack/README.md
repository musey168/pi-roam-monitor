# pstack 路由

给每个会话的提示词加一段常驻指令，替代 Cursor 的 Custom Mode：非平凡的编程任务（多文件改动、签名变更、设计取舍、原因不明的 bug、性能问题）先读并遵循 pstack 的 `poteto-mode` 技能，其余小事直接做。

## 前提

先把 pstack for Pi 装到 `~/.config/pi/skills/pstack-pi`（见 `musey168/pstack-pi` 仓库的 `docs/harness/pi.md`）：

```sh
ln -sfn ~/code.noindex/pstack-pi ~/.config/pi/skills/pstack-pi
```

并确认 Global 的 Skills 设置里「家目录技能」开关打开。

## 它做什么

- 在 worker 提示词里贡献一个名为 `pstack` 的文本段（没有工具、没有状态）。
- 指向 `~/.config/pi/skills/pstack-pi/skills/poteto-mode/SKILL.md`；用户点名的技能读同目录的 `<name>/SKILL.md`。
- 段落末尾写明：用户指令（AGENTS.md、直接要求）优先于本段。

不需要时在 Plugins 页把 `musey.pstack` 关掉即可。
