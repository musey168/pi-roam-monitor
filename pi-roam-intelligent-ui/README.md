# Intelligent UI

Inline interactive answers for Pi Roam 1.10. Tested with 1.10.0. The main agent can call `intelligent_ui` without opening a side pane. A small prompt section suggests it when interaction helps; it does not force a card on every turn.

**Try:** “At $4.99/month and 100 new subscriptions a month, what does the first year look like with no churn? Let me adjust both assumptions and toggle a 15% fee.”

## Install

Use Plugins → Add plugin with this folder's **absolute path** to work locally. To install the whole collection, see [the repository guide](../README.md). Use one source per plugin. Disable Intelligent UI in Plugins to remove its tool and renderer. No server facet or external services.

## 中文

直接在对话中显示可操作的图表、计算器、比较表和清单。无需打开侧栏，也无需斜杠命令。可以试试：
- 假设每月新增 100 位订阅用户、月费 4.99 美元、无人流失，首年收入多少？我想自己调价格和人数，切换是否扣除 15% 渠道费。
- 用折线图展示这 5 周的下载量：32、41、29、53、67。
- 帮我列一个能勾选并统计进度的上架前检查清单。

本地开发时，在 Plugins → Add plugin 中填写这个子目录的绝对路径。不要同时从两个来源安装同名插件。启用后会为主对话提供工具和使用提示；停用后不再提供工具或渲染卡片。

**共享与提交**：滑块拖动时实时计算，松开时保存。点击右侧数值可精确输入，回车确认、Esc 取消；选中滑块后也可用方向键按该卡的步长微调。控件选择在本会话内共享，刷新后保留。能读取对话的人和本会话的 Agent 都可以读取状态，能发送消息的人可以修改。选择本身不发消息，也不会执行外部动作。点「带入对话」可以预览、补充问题或取消；确认「发送给 Pi」才发出消息。不要填写敏感信息。早期开发版中没有 ID 的卡片仍只在本地交互。

**渐进式图解**：试试「斜坡为什么省力？先给一个可以调水平距离的计算器，再在同一张卡里加示意图和推力曲线」。首批控件在第一次工具调用完成后显示。随后追加多个展示组件时，插件可以在模型还在生成下一项时预览前一项。整批校验通过后才会保存；控件和结构修改不提前生效。简单回答或一次返回全部内容的模型不一定有可见的中间过程。后续可以说「把标题改一下」或「再加一个指标」。模型只描述固定组件、数值公式与图形，不能提供可执行脚本。

## Card contract

The worker validates a direct, model-only call. Direct calls keep their arguments with the transcript; nested Code Mode calls can truncate them. The web facet registers a standalone tool item and revalidates those arguments. No DOM patching, generated JS, HTML, network requests, or formula evaluation via eval. Live state is stored in a persistent per-session worker document. Readers and the session agent can see it; people with Send permission can change it. Pointer drags compute locally and save on release. Click a value to enter a number (Enter accepts, Escape cancels); arrow keys on the range move by one configured step. Changes do not start an agent turn. **Discuss → Send to Pi** sends a previewed summary of visible controls and an optional question to the conversation. Hidden values remain readable. Do not collect secrets. Cards without an ID from early development builds still use local-only state.

```json
{
  "title": "Monthly revenue",
  "body": [
    {"type":"slider","id":"n","label":"Subscribers","min":10,"max":500,"step":10,"value":100},
    {"type":"toggle","id":"fee","label":"15% fee","value":true},
    {"type":"metric","label":"Revenue","prefix":"$","digits":2,"value":"n * 4.99 * (1 - fee * 0.15)"}
  ]
}
```

| Block type | Fields |
| --- | --- |
| stack, row, grid | body: nested blocks |
| text, heading, badge | text |
| metric | label, value (number or arithmetic expression) |
| slider | id, label, min, max, step (default 1), value |
| segmented | id, label, options (2–8 strings), value (index, default 0) |
| toggle | id, label, value (boolean, default false) |
| checklist | items: list of {id, label, value?} like toggles |
| line, bar | label, labels (strings), values (numbers or expressions), up to 180 pairs |
| table | headers (strings), rows (text or numeric cells) |
| plot | label, min, max, expr with horizontal variable x; optional follow: slider ID. The cursor tracks the nearest of 81 samples. |
| diagram | label, shapes (up to 64): kind, coords, optional text. On a 320×180 viewBox: line [x1,y1,x2,y2], rect [x,y,w,h], dot/circle [cx,cy,r], caption [x,y] with text. Coordinates accept formulas. |

Each block may use `when: ["controlId", 1]` to show it only at that value. Hiding an input does not clear its value. Metrics, sliders and charts accept `prefix`, `suffix`, `digits` (0–6). Use unique control IDs starting with an ASCII letter, followed by letters, digits or underscores. Arithmetic supports decimal numbers, control IDs, parentheses, + - * / and round(), abs(), sqrt(), sin(), cos() (radians); booleans are 0/1. Nonfinite results display as a dash. Uses JS numbers, not exact accounting math. At most 32,000 JSON characters, 48 blocks, five levels, 180 characters per formula.

## Update the same inline answer

The first call returns a session-local card ID and revision. Call `intelligent_ui_state` with just `card` to read the current spec, revision and control values. For incremental rendering, show working controls first. Then use the returned ID and revision to append to the card, for example:

```json
{
  "card": "ui-13",
  "revision": 1,
  "patch": [
    {"op":"append","block":{"key":"annual","type":"metric","label":"Annual revenue","prefix":"$","digits":2,"value":"12*n*4.99*(1-fee*0.15)"}}
  ]
}
```

- A block's optional unique `key` defaults to its control ID. Append at the root or pass a layout key. Use `{"op":"set","key":"annual","fields":{"label":"Yearly revenue"}}` to edit fields or `{"op":"remove","key":"annual"}` to delete a block. For a different structure use `replace: {title, body}` instead of patch.
- A batch of 1–16 operations is validated and published atomically. On a revision conflict, read again before editing. Each successful spec change increments the revision; ordinary control changes do not. Compatible IDs retain their selections. Reset restores the current spec's defaults.
- Keep each intermediate card valid. Limit: 64 controls per card. An initial card requires a complete tool call. For a sequence of top-level appends, the renderer previews validated output-only blocks as the next operation begins in the live conversation feed. Only a successful tool call persists a revision. No artificial delays or playback on reload. The renderer interprets only the listed primitives, not custom HTML or JavaScript.

## Development

Node 24. From the repository root run `npm test` (no dependencies required). With dev dependencies installed, run `npm run check` and `npm run test:harness` inside this workspace. The harness uses a temporary Pi and faux model. For manual checks see [sample cards](test/examples.mjs): vary both sliders, check fees, scrub the chart with arrow keys, switch markets, tick tasks, reset, then reopen the conversation.

Regression checks:
- Use macOS WebKit as well as Chromium. Drag from the thumb and from the track, reverse direction, and release outside the input. Expect several distinct values **before** release, one save, and no jump on reload. Do not use explicit pointer capture on the range: it steals WebKit's native thumb drag. Clicking the track or testing with keyboard arrows alone does not cover this.
- With a streaming provider, create the ramp controls from the examples, then append the three blocks in `explain` in one patch. Drag while the patch streams. The diagram and plot should appear before the revision changes, then stay visible with the same selected length.
