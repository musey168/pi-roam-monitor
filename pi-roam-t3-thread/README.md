# T3 Thread

A cross-project inbox for Pi Roam's Coding sidebar. Switch back to **Projects** for the native project tree. Built and tested on Pi Roam 1.10.0. [中文说明](#中文说明)

![Threads in GitHub Light and GitHub Dark, with Chinese labels](./screenshots/sidebar.png)

## Using the sidebar

- **Pinned** shares Coding's pins. The always-open list below it is the **Inbox**: finished sessions, failures and questions waiting for you. **Working** appears when an agent is running.
- Hover a session or focus it with the keyboard for **Snooze** and **Settle**. On touchscreens the controls are visible. Use the native context menu or **…** for pinning, renaming, moving, sharing and archiving.
- **Snoozed**: choose 30 minutes, an hour, tomorrow or next Monday at 09:00, 1–24 hours, 1–14 calendar days, a date and hour, a custom local time, or indefinitely. A failure or question interrupts a snooze; a normal answer doesn't. A sleeping pin returns to Pinned on wake.
- **Settled**: settling unpins the session. New activity brings it back. You can't settle an active run or an unanswered question. Wake or undo at any time.
- **Archived** lists archived sessions, not entire projects. Use **Restore** where you have permission. The project tree still handles archived projects.
- Counts reflect loaded sessions. **+** indicates more pages; expand the section and press **More**. Personal marks follow you across devices. The selected tab, folds and PR details switch are local to your browser and account. An open Threads view processes wake-ups; this isn't a background notification service.

**New** tries to start in the project of your most recently created live session, not the most recently active one. On 1.10 the public list doesn't expose the creator. The plugin checks local maker roles (for owners also the session's fixed Agent) on demand. Manual changes to sharing can affect this estimate. It falls back to the sidebar root if no eligible project is found, access is lost or the lookup times out. It doesn't change the collapsed sidebar or command palette.

## GitHub pull requests

The worker watches new commits to the conversation, not your Git history. It recognizes `https://github.com/owner/repo/pull/123` links in people's messages, successful direct `gh pr create` calls and supported `gh pr` actions targeting a full URL. It doesn't scan old messages, look up branches, interpret complex shell commands or collect `gh pr list` / `view` output. Offline reports may be missed. The server keeps up to 32 canonical PR paths per session, without query parameters or message text. Session readers can see them. Deleting the session removes its links.

**Details are off by default.** To enable them, use **… beside New → Enable PR details (gh)**. With session Read and machine Use, the plugin runs `gh pr view <github.com URL> --json title,state,isDraft` on the session machine using its existing GitHub CLI login. This sends a request to GitHub. Titles and states are not persisted. Open PRs are checked every five minutes while displayed and refreshed on new reports. Hover a number for its title or expand a multi-PR badge. Without access, `gh` or a successful lookup, links still work.

## Installation and development

See the [collection instructions](../README.md). From a local checkout, `pi-roam plugin install ./pi-roam-t3-thread` installs just this plugin. Don't install two sources for the same plugin or enable multiple replacements of Coding's `RailView`. Disable T3 Thread to restore the default sidebar.

Run `npm test` in this directory. With the Pi Roam development dependencies installed, use `npm run check`, `npm run test:access` and `npm run test:live`. The live test uses an isolated Pi server, real selections and a worker with a faux model; it does not require a GitHub login.

Independent implementation inspired by the public feature descriptions and screenshots of [Threads](https://github.com/dbachelder/pi-roam-threads) and the T3 Code sidebar. No dependency on either project. Integration points to recheck on host updates: Coding's `pi.coding.pinned` mark name, `~new` route and rail spacing.

## 中文说明

**会话**按处理状态跨项目排列。置顶项下方没有标题的列表就是待处理区。下方是进行中、稍后处理、已处理和已归档。点击**项目**可切回原生项目树。悬停或用键盘聚焦会话行可见快捷操作，右键或点击行尾的 **…** 可置顶、重命名、移动或归档。

- **稍后处理**：可选半小时、一小时、明早或下周一 9 点、1–24 小时、1–14 天、指定日期和时间，或等你手动唤醒。失败或需要你回答时提前返回，普通回复不会打断。打开会话页时处理到期项，不发送后台通知。
- **完成**：移入已处理并取消置顶。有新消息时自动返回。进行中或正在等你回答时不可标记完成。归档和恢复使用 Pi Roam 自身的权限与数据。
- **新建**：优先定位到最近由你创建的未归档会话所在项目。1.10 没有公开创建者字段，插件根据直接授权信息判断；手工修改过权限时可能误判，找不到或无权新建时回到侧栏根位置。
- **PR 详情**：默认仅记录新的 GitHub PR 链接，最多每个会话 32 条，有会话读取权限的人可见。若需要标题和状态，在「新建」旁 **… → 启用 PR 详情 (gh)**。需要机器使用权限，并在会话所在机器安装、登录 GitHub CLI。插件只查询所识别的 PR，不保存标题和状态。

稍后处理和完成状态按个人账号同步。当前标签、折叠状态和 PR 详情开关保存在当前账号和设备上。停用插件可恢复原有侧栏。
