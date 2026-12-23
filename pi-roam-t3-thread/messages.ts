import { thread } from "./plugin.ts";

const en = {
  enableGh: "Enable PR details (gh)", disableGh: "Disable PR details (gh)",
  threads: "Threads", projects: "Projects", pinned: "Pinned", inbox: "Inbox", working: "Working",
  snoozed: "Snoozed", settled: "Settled", archived: "Archived", more: "More", restore: "Restore",
  snooze: "Snooze", settle: "Settle", wake: "Wake", undo: "Move to inbox", asking: "Waiting for you",
  half: "In 30 minutes", hour: "In 1 hour", tomorrow: "Tomorrow", monday: "Next Monday", forever: "Indefinitely",
  duration: "In…", date: "Another day…", custom: "Custom…", hours: "Hours", days: "Days", back: "Back",
  empty: "Nothing here", future: "Choose a future time", unavailable: "Not available", root: "Global",
};
const catalogs = {
  en,
  "zh-Hans": {
    enableGh: "启用 PR 详情 (gh)", disableGh: "关闭 PR 详情 (gh)",
    threads: "会话", projects: "项目", pinned: "已置顶", inbox: "待处理", working: "进行中",
    snoozed: "稍后处理", settled: "已处理", archived: "已归档", more: "加载更多", restore: "恢复",
    snooze: "稍后处理", settle: "完成", wake: "唤醒", undo: "移回待处理", asking: "等待你回答",
    half: "30 分钟后", hour: "1 小时后", tomorrow: "明天", monday: "下周一", forever: "手动唤醒",
    duration: "一段时间后…", date: "选择日期…", custom: "自定义时间…", hours: "小时", days: "天", back: "返回",
    empty: "暂无会话", future: "请选择未来的时间", unavailable: "不可用", root: "全局",
  },
  "zh-Hant": {
    enableGh: "啟用 PR 詳情 (gh)", disableGh: "關閉 PR 詳情 (gh)",
    threads: "對話", projects: "專案", pinned: "已釘選", inbox: "待處理", working: "進行中",
    snoozed: "稍後處理", settled: "已處理", archived: "已封存", more: "載入更多", restore: "還原",
    snooze: "稍後處理", settle: "完成", wake: "喚醒", undo: "移回待處理", asking: "等你回答",
    half: "30 分鐘後", hour: "1 小時後", tomorrow: "明天", monday: "下週一", forever: "手動喚醒",
    duration: "一段時間後…", date: "選擇日期…", custom: "自訂時間…", hours: "小時", days: "天", back: "返回",
    empty: "暫無對話", future: "請選擇未來的時間", unavailable: "無法使用", root: "全域",
  },
} satisfies Record<string, typeof en>;
export const messages = thread.messages(catalogs);
